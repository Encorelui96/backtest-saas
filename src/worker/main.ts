import { BacktestPayload, claimNext, failJob, finishJob, reportProgress, type Job } from "../lib/server/jobs";
import { UserError, computeBacktest, saveBacktest } from "../lib/server/backtests";
import { notifyFailed, notifyFinished } from "../lib/server/backtest-notice";
import { pool } from "../lib/server/db";
import { housekeepingTick } from "../lib/server/housekeeping";
import { accountDeletionTick } from "../lib/server/account-deletion";
import { advanceBatch, pumpBatches } from "../lib/server/mcp-batch";
import { journalRemindersTick } from "../lib/server/journal-reminders";
import { runWalkForwardJob } from "../lib/server/walk-forward";
import { alertAdmins, watchMemory } from "../lib/server/admin-alert";
import { startTelegram } from "./telegram";

/**
 * The calculation process. It runs apart from the web server (on Render, the
 * worker service of render.yaml, `npm run worker`), so a heavy backtest never slows the
 * site down. Several workers can run at once.
 */

const IDLE_MS = 1000;
let stopping = false;

async function runBacktestJob(job: Job) {
  const payload = BacktestPayload.parse(job.payload);
  let lastSave = 0;
  const onProgress = async (share: number, label: string) => {
    // Saving every step would hammer the database; twice a second is plenty for a progress bar.
    if (Date.now() - lastSave < 500 && share < 1) return;
    lastSave = Date.now();
    await reportProgress(job.id, share, label);
  };
  const { strategy, report, summary } = await computeBacktest(payload.strategy, payload.config, onProgress);
  const id = await saveBacktest(job.userId, payload.strategyId, strategy, payload.config, summary, report);
  await finishJob(job.id, id);
  // A test of an AI's batch sends nothing of its own: its batch moves on, and sends one e-mail at its end.
  if (payload.batch) await moveBatch(payload.batch);
  else await notifyFinished(job, payload, id, summary);
}

/** Queues the next tests of the batch and, if that was its last, sends its e-mail; a failure here never fails the test. */
async function moveBatch(id: string) {
  await advanceBatch(id).catch((e) => {
    console.error(`[worker] lot ${id} bloqué`, e);
    alertAdmins("worker", `lot ${id}`, e);
  });
}

/** A walk-forward of a stored backtest (Pro plan): no e-mail at the end, the report's page follows it. */
async function runWalkForward(job: Job) {
  let lastSave = 0;
  const id = await runWalkForwardJob(job, async (share, label) => {
    if (Date.now() - lastSave < 500 && share < 1) return;
    lastSave = Date.now();
    await reportProgress(job.id, share, label);
  });
  await finishJob(job.id, id);
}

async function loop() {
  console.log("[worker] prêt");
  while (!stopping) {
    // The AI's batches move on even when the queue never empties (every 30 s at most).
    await pumpBatches().catch((e) => console.error("[worker] lots", e));
    const job = await claimNext().catch((e) => {
      console.error("[worker] file inaccessible", e);
      alertAdmins("worker", "file", e);
      return null;
    });
    watchMemory("worker");
    if (!job) {
      // Idle: the daily purge of old reports and jobs runs here, never while a test waits.
      await housekeepingTick();
      // Accounts whose deletion date has come (« Supprimer mon compte »), within the hour.
      await accountDeletionTick().catch((e) => console.error("[worker] suppressions de comptes", e));
      // The journal's Monday e-mail leaves from the alerts worker; a single worker ("all") sends it here.
      if (role === "all") await journalRemindersTick();
      await new Promise((r) => setTimeout(r, IDLE_MS));
      continue;
    }
    const t0 = Date.now();
    try {
      if (job.kind === "backtest") await runBacktestJob(job);
      else if (job.kind === "walkforward") await runWalkForward(job);
      else throw new Error(`Type de tâche inconnu : ${job.kind}`);
      console.log(`[worker] ${job.id} terminé en ${((Date.now() - t0) / 1000).toFixed(1)} s`);
    } catch (e) {
      const ref = job.id;
      console.error(`[worker] ${ref} en échec`, e);
      // Stored as text and values, so the page shows it in its own language.
      const error = e instanceof UserError ? { text: e.text, values: e.values } : { text: "Le calcul a échoué (réf. {0}).", values: [ref] };
      // An error meant for the user (no data, wrong period) is not a breakdown; anything else is.
      if (!(e instanceof UserError)) alertAdmins("worker", ref, e);
      await failJob(job.id, JSON.stringify(error)).catch(() => {});
      const payload = BacktestPayload.safeParse(job.payload);
      if (payload.success && payload.data.batch) await moveBatch(payload.data.batch);
      else if (payload.success) await notifyFailed(job, payload.data, error);
    }
  }
}

for (const sig of ["SIGINT", "SIGTERM"]) {
  process.on(sig, () => {
    // Finish the current job, then exit: Render waits before killing on redeploy (30 s by default).
    stopping = true;
  });
}

/**
 * WORKER_ROLE picks what this process does. "all" (the default, one service):
 * the backtest queue, the bot and the alerts together. To keep the alerts
 * apart from the heavy calculations, run two services: one with "compute",
 * one with "alerts" (see render.yaml). Several "alerts" processes are safe:
 * a Postgres lock keeps a single bot reader.
 */
const role = process.env.WORKER_ROLE ?? "all";
if (!["all", "compute", "alerts"].includes(role)) throw new Error(`WORKER_ROLE inconnu : ${role} (all, compute ou alerts)`);
const telegramDone = role === "compute" ? Promise.resolve() : startTelegram(() => stopping);
const computeDone = role === "alerts" ? idle() : loop();
Promise.all([computeDone, telegramDone]).finally(() => pool().end());

/** An "alerts" process has no queue to read: it waits for the stop signal. */
async function idle() {
  console.log("[worker] rôle alertes : pas de calcul ici");
  while (!stopping) {
    await journalRemindersTick();
    await new Promise((r) => setTimeout(r, IDLE_MS));
  }
}
