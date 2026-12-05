import "server-only";
import { INTERVAL_MS } from "../types";
import { indicatorTier, lockedIndicatorsIn, type Strategy } from "../strategy/schema";
import { INDICATOR_LABELS } from "../strategy/describe";
import type { PoolClient } from "pg";
import { PACK_BY_ID, PLANS, earliestStart, historyMonths, type CreditKind, type PackId, type Plan, type PlanId } from "../plans";
import { translate, type Lang } from "../i18n";
import { query, queryOne, transaction } from "./db";
import type { SessionUser } from "./auth";
import { UserError } from "./errors";

export { PLANS, type Plan, type PlanId };

/** AI translations per minute, whatever the plan: a scripted loop must not drain the API key. */
const AI_PER_MINUTE = 5;
/** AI translations a day for the whole site: a crowd of new accounts, each with its free quota, can't run up the bill. */
const AI_DAILY_CAP = Number(process.env.AI_DAILY_CAP) > 0 ? Number(process.env.AI_DAILY_CAP) : 200;

/** AI translations a day for one account: a single account can't use up the whole site's daily cap. */
const AI_USER_DAILY_CAP = Number(process.env.AI_USER_DAILY_CAP) > 0 ? Number(process.env.AI_USER_DAILY_CAP) : 40;

/** Journal screenshots read per minute, whatever the plan. */
const CAPTURES_PER_MINUTE = 10;
/** A day for one account, even on a plan without a monthly limit: a script can't run up the bill. */
const CAPTURE_USER_DAILY_CAP = Number(process.env.CAPTURE_USER_DAILY_CAP) > 0 ? Number(process.env.CAPTURE_USER_DAILY_CAP) : 150;
/** A day for the whole site. */
const CAPTURE_DAILY_CAP = Number(process.env.CAPTURE_DAILY_CAP) > 0 ? Number(process.env.CAPTURE_DAILY_CAP) : 1500;

export class QuotaError extends UserError {
  /** The recharge that would lift this limit, offered next to the message. */
  readonly recharge?: PackId;
  /** The same message without the offer, for the phone app: nothing can be bought from inside it. */
  readonly plain?: string;

  constructor(text: string, values: readonly unknown[] = [], { recharge, plain }: { recharge?: PackId; plain?: string } = {}) {
    super(text, values);
    this.recharge = recharge;
    this.plain = plain;
  }

  inApp(lang: Lang) {
    return translate(lang, this.plain ?? this.text, this.values);
  }
}

const listOf = (name: string) =>
  (process.env[name] ?? "")
    .split(",")
    .map((e) => e.trim())
    .filter(Boolean);

/**
 * The site's administrators: an account listed by id in ADMIN_USER_IDS, or one whose address is in
 * ADMIN_EMAILS and confirmed. An unconfirmed address proves nothing: whoever registered it first would be admin.
 */
export function isAdmin(user: Pick<SessionUser, "id" | "email" | "emailVerified">) {
  if (listOf("ADMIN_USER_IDS").includes(user.id)) return true;
  return user.emailVerified && listOf("ADMIN_EMAILS").some((e) => e.toLowerCase() === user.email.toLowerCase());
}

export async function planOf(user: SessionUser): Promise<Plan> {
  if (isAdmin(user)) return PLANS.pro;
  const row = await queryOne<{ plan: PlanId }>("SELECT plan FROM plans WHERE user_id = $1", [user.id]);
  return PLANS[row?.plan ?? "free"] ?? PLANS.free;
}

function monthStart() {
  const d = new Date();
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1));
}

export interface Usage {
  plan: Plan;
  backtests: number;
  ai: number;
  activeJobs: number;
  resetsAt: string;
  /** Recharge credits left, used once the monthly quota is spent. */
  credits: Record<CreditKind, number>;
}

type Runner = <T extends Record<string, unknown>>(text: string, params: unknown[]) => Promise<T[]>;

export async function usageOf(user: SessionUser, run: Runner = query): Promise<Usage> {
  const plan = await planOf(user);
  const since = monthStart();
  const [row] = await run<{ backtests: string; ai: string; active: string; credit_ai: string; credit_backtest: string; credit_capture: string }>(
    `SELECT
       (SELECT count(*) FROM jobs WHERE user_id = $1 AND kind IN ('backtest', 'walkforward') AND created_at >= $2 AND status <> 'failed') AS backtests,
       (SELECT count(*) FROM usage_events WHERE user_id = $1 AND kind = 'ai' AND created_at >= $2) AS ai,
       (SELECT count(*) FROM jobs WHERE user_id = $1 AND status IN ('queued', 'running')) AS active,
       (SELECT coalesce(sum(delta), 0) FROM credit_ledger WHERE user_id = $1 AND kind = 'ai') AS credit_ai,
       (SELECT coalesce(sum(delta), 0) FROM credit_ledger WHERE user_id = $1 AND kind = 'backtest') AS credit_backtest,
       (SELECT coalesce(sum(delta), 0) FROM credit_ledger WHERE user_id = $1 AND kind = 'capture') AS credit_capture`,
    [user.id, since],
  );
  const next = new Date(since);
  next.setUTCMonth(next.getUTCMonth() + 1);
  return {
    plan,
    backtests: Number(row.backtests),
    ai: Number(row.ai),
    activeJobs: Number(row.active),
    resetsAt: next.toISOString(),
    credits: {
      ai: Math.max(0, Number(row.credit_ai)),
      backtest: Math.max(0, Number(row.credit_backtest)),
      capture: Math.max(0, Number(row.credit_capture ?? 0)),
    },
  };
}

/**
 * Runs `fn` while holding a per-user lock, so two requests sent at the same
 * moment can't both pass a quota check before either is recorded.
 */
export async function withUserLock<T>(user: SessionUser, fn: (run: Runner, client: PoolClient) => Promise<T>): Promise<T> {
  return transaction(async (client) => {
    await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [user.id]);
    const run: Runner = async (text, params) => (await client.query(text, params)).rows;
    return fn(run, client);
  });
}

/**
 * The message of a spent monthly quota. A subscriber is offered the recharge that lifts it; recharges are
 * for subscribers only, so the free offer is pointed to the Trader offer instead.
 */
function quotaSpent(text: string, plain: string, count: number, u: Usage, recharge: PackId) {
  if (u.plan.id === "free") {
    return new QuotaError(`${plain} Passe à l'offre Trader pour en avoir bien plus chaque mois.`, [count, u.plan.label, u.resetsAt], { plain });
  }
  const p = PACK_BY_ID[recharge];
  return new QuotaError(text, [count, u.plan.label, u.resetsAt, p.label, p.price], { recharge, plain });
}

/** Throws when the strategy reads an indicator the plan doesn't include, naming the offer that opens it. */
export function checkIndicators(plan: Plan, strategy: Pick<Strategy, "direction" | "entryLong" | "entryShort" | "exitLong" | "exitShort">) {
  const [first] = lockedIndicatorsIn(strategy, plan.indicatorTier);
  if (!first) return;
  if (indicatorTier(first) === 1) {
    throw new QuotaError("L'indicateur {0:t} est réservé aux offres payantes. Passe à l'offre Trader pour tester cette stratégie.", [INDICATOR_LABELS[first]], {
      plain: "L'indicateur {0:t} est réservé aux offres payantes.",
    });
  }
  throw new QuotaError("L'indicateur {0:t} est réservé aux offres Avancé et Pro. Passe à l'offre Avancé pour tester cette stratégie.", [INDICATOR_LABELS[first]], {
    plain: "L'indicateur {0:t} est réservé aux offres Avancé et Pro.",
  });
}

/**
 * Throws when the plan can't run this test whatever the moment: its timeframe, its indicators, how far back it
 * starts. The checks that depend on the moment (tests already running, the month's quota) are in checkBacktestAllowed.
 */
export function checkPlanLimits(plan: Plan, strategy: Strategy, start?: number) {
  const interval = strategy.interval;
  if (INTERVAL_MS[interval] < INTERVAL_MS[plan.minInterval]) {
    throw new QuotaError("L'offre {0:t} teste à partir de l'unité {1}. Passe à l'offre Trader pour le scalp en {2}.", [plan.label, plan.minInterval, interval], {
      plain: "L'offre {0:t} teste à partir de l'unité {1}.",
    });
  }
  checkIndicators(plan, strategy);
  const earliest = earliestStart(plan);
  if (start !== undefined && earliest !== null && start < earliest) {
    throw new QuotaError("L'offre {0:t} teste les {1} derniers mois. Passe à l'offre Trader pour tout l'historique.", [plan.label, historyMonths(plan)], {
      plain: "L'offre {0:t} teste les {1} derniers mois.",
    });
  }
}

/**
 * Throws a QuotaError with a message for the user when a new backtest isn't
 * allowed. Past the monthly quota, a recharge credit pays for it: `useCredit`
 * then tells the caller to record it with spendCredit once the job exists.
 */
export async function checkBacktestAllowed(user: SessionUser, strategy: Strategy, run: Runner = query, start?: number): Promise<{ useCredit: boolean }> {
  const u = await usageOf(user, run);
  checkPlanLimits(u.plan, strategy, start);
  if (u.activeJobs >= u.plan.concurrentJobs) {
    throw new QuotaError(u.activeJobs > 1 ? "{0} backtests sont déjà en cours : attends qu'ils se terminent." : "1 backtest est déjà en cours : attends qu'il se termine.", [u.activeJobs]);
  }
  if (u.backtests < u.plan.backtestsPerMonth) return { useCredit: false };
  if (u.credits.backtest > 0) return { useCredit: true };
  throw quotaSpent("Tu as utilisé tes {0} backtests du mois (offre {1:t}). Ils reviennent le {2:date}, ou recharge tout de suite : {3:t} pour {4:euros}.", "Tu as utilisé tes {0} backtests du mois (offre {1:t}). Ils reviennent le {2:date}.", u.plan.backtestsPerMonth, u, "bt200");
}

/** Records the use of one recharge credit (`reason` names what it paid for). */
export async function spendCredit(run: Runner, userId: string, kind: CreditKind, reason: string) {
  await run("INSERT INTO credit_ledger (user_id, kind, delta, reason) VALUES ($1, $2, -1, $3)", [userId, kind, reason]);
}

/** Adds a pack's credits, or a manual grant from an admin. */
export async function grantCredits(userId: string, credits: Partial<Record<CreditKind, number>>, reason: string) {
  for (const [kind, n] of Object.entries(credits)) {
    if (n && n > 0) await query("INSERT INTO credit_ledger (user_id, kind, delta, reason) VALUES ($1, $2, $3, $4)", [userId, kind, n, reason]);
  }
}

/** Gives back the credit a failed backtest used, once. */
export async function refundBacktestCredit(jobId: string) {
  await query(
    `INSERT INTO credit_ledger (user_id, kind, delta, reason)
     SELECT user_id, 'backtest', 1, 'refund:' || $1 FROM credit_ledger WHERE reason = 'job:' || $1 AND delta < 0
     ON CONFLICT DO NOTHING`,
    [jobId],
  );
}

/** Checks the AI quotas and records the use. Returns the event's id, to attach the tokens once the call is done. */
export async function consumeAi(user: SessionUser): Promise<string> {
  return withUserLock(user, async (run) => {
    const u = await usageOf(user, run);
    const useCredit = u.ai >= u.plan.aiPerMonth;
    if (useCredit && u.credits.ai === 0) throw quotaSpent("Tu as utilisé tes {0} traductions par l'IA du mois (offre {1:t}). Elles reviennent le {2:date}, ou recharge tout de suite : {3:t} pour {4:euros}.", "Tu as utilisé tes {0} traductions par l'IA du mois (offre {1:t}). Elles reviennent le {2:date}.", u.plan.aiPerMonth, u, "ai20");
    const [recent] = await run<{ n: string }>("SELECT count(*) AS n FROM usage_events WHERE user_id = $1 AND kind = 'ai' AND created_at > now() - interval '1 minute'", [user.id]);
    if (Number(recent.n) >= AI_PER_MINUTE) throw new QuotaError("Trop de traductions d'affilée : attends une minute.");
    const [mine] = await run<{ n: string }>("SELECT count(*) AS n FROM usage_events WHERE user_id = $1 AND kind = 'ai' AND created_at > now() - interval '1 day'", [user.id]);
    if (Number(mine.n) >= AI_USER_DAILY_CAP) throw new QuotaError("Tu as atteint la limite de {0} traductions par l'IA sur 24 heures : réessaie demain, ou utilise le constructeur manuel.", [AI_USER_DAILY_CAP]);
    // The site-wide count runs under its own lock, so accounts translating at the same moment can't all slip under the cap.
    await run("SELECT pg_advisory_xact_lock(hashtext('ai:daily'))", []);
    const [today] = await run<{ n: string }>("SELECT count(*) AS n FROM usage_events WHERE kind = 'ai' AND created_at > now() - interval '1 day'", []);
    if (Number(today.n) >= AI_DAILY_CAP) throw new QuotaError("Les traductions par l'IA sont très demandées aujourd'hui : réessaie demain, ou utilise le constructeur manuel.");
    const [row] = await run<{ id: string }>("INSERT INTO usage_events (user_id, kind) VALUES ($1, 'ai') RETURNING id", [user.id]);
    if (useCredit) await spendCredit(run, user.id, "ai", `ai:${row.id}`);
    return row.id;
  });
}

/** Journal screenshots read this month, and the plan's monthly limit (null: none). */
export async function captureUsage(user: SessionUser, run: Runner = query): Promise<{ used: number; limit: number | null; resetsAt: string }> {
  const plan = await planOf(user);
  const since = monthStart();
  const [row] = await run<{ n: string }>("SELECT count(*) AS n FROM usage_events WHERE user_id = $1 AND kind = 'journal-capture' AND created_at >= $2", [user.id, since]);
  const next = new Date(since);
  next.setUTCMonth(next.getUTCMonth() + 1);
  return { used: Number(row.n), limit: plan.journalCaptures, resetsAt: next.toISOString() };
}

/** Checks the screenshot quotas and records the use. Returns the event's id, to attach the tokens once the AI has read it. */
export async function consumeJournalCapture(user: SessionUser): Promise<string> {
  return withUserLock(user, async (run) => {
    const plan = await planOf(user);
    const u = await captureUsage(user, run);
    // Past the monthly limit, a recharge credit pays for the read.
    const useCredit = u.limit !== null && u.used >= u.limit;
    if (useCredit && (await usageOf(user, run)).credits.capture === 0) {
      const text = "Tu as utilisé tes {0} lectures par l'IA du journal ce mois-ci (offre {1:t}). Elles reviennent le {2:date} ; la saisie à la main reste ouverte.";
      if (plan.id === "free") throw new QuotaError(text, [u.limit, plan.label, u.resetsAt]);
      const p = PACK_BY_ID.cap50;
      throw new QuotaError(`${text} Ou recharge tout de suite : {3:t} pour {4:euros}.`, [u.limit, plan.label, u.resetsAt, p.label, p.price], { recharge: "cap50", plain: text });
    }
    const [recent] = await run<{ n: string }>("SELECT count(*) AS n FROM usage_events WHERE user_id = $1 AND kind = 'journal-capture' AND created_at > now() - interval '1 minute'", [user.id]);
    if (Number(recent.n) >= CAPTURES_PER_MINUTE) throw new QuotaError("Trop de lectures par l'IA d'affilée : attends une minute.");
    const [mine] = await run<{ n: string }>("SELECT count(*) AS n FROM usage_events WHERE user_id = $1 AND kind = 'journal-capture' AND created_at > now() - interval '1 day'", [user.id]);
    if (Number(mine.n) >= CAPTURE_USER_DAILY_CAP) throw new QuotaError("Tu as atteint la limite de {0} lectures par l'IA sur 24 heures : réessaie demain, ou note le trade à la main.", [CAPTURE_USER_DAILY_CAP]);
    await run("SELECT pg_advisory_xact_lock(hashtext('journal-capture:daily'))", []);
    const [today] = await run<{ n: string }>("SELECT count(*) AS n FROM usage_events WHERE kind = 'journal-capture' AND created_at > now() - interval '1 day'", []);
    if (Number(today.n) >= CAPTURE_DAILY_CAP) throw new QuotaError("La lecture des captures est très demandée aujourd'hui : réessaie demain, ou note le trade à la main.");
    const [row] = await run<{ id: string }>("INSERT INTO usage_events (user_id, kind) VALUES ($1, 'journal-capture') RETURNING id", [user.id]);
    if (useCredit) await spendCredit(run, user.id, "capture", `capture:${row.id}`);
    return row.id;
  });
}

export interface AiUsage {
  inputTokens: number;
  outputTokens: number;
  /** The model that answered last (a fallback model can stand in). */
  model: string | null;
}

/** Stores what an AI translation consumed, so the cost per user can be followed. */
export async function recordAiUsage(eventId: string, usage: AiUsage) {
  if (!usage.model) return;
  await query("UPDATE usage_events SET input_tokens = $2, output_tokens = $3, model = $4 WHERE id = $1", [eventId, usage.inputTokens, usage.outputTokens, usage.model]);
}
