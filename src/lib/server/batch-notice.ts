import "server-only";
import { Resend } from "resend";
import { batchEmail, summarizeBatch } from "../batch-email";
import { localePath, translate } from "../i18n";
import { SITE_URL } from "../site";
import { queryOne } from "./db";
import type { McpPlan } from "./mcp-plans";
import { pushToUser } from "./push";

const siteUrl = () => (process.env.SITE_HOST ? `https://${process.env.SITE_HOST}` : SITE_URL);

/**
 * The end of a batch an AI launched (mcp-batch.ts settle): one e-mail with its ranking and one notification on
 * the person's phones, in the batch's language. Its tests send neither (worker). The e-mail has its own setting
 * in Mon compte (batch_emails), apart from the end of a long test.
 */
export async function notifyBatchOver(plan: McpPlan) {
  const summary = summarizeBatch(plan.tests);
  await pushToUser(plan.userId, () => ({
    title: translate(plan.lang, "Ton lot de backtests est terminé"),
    body: translate(plan.lang, "{0} sur {1} terminés : le classement est prêt.", [summary.done.length, summary.total]),
    url: localePath(plan.lang, `/lots/${plan.id}`),
  })).catch((e) => console.error(`[lots] ${plan.id} : notification non envoyée`, e));

  const key = process.env.RESEND_API_KEY;
  const from = process.env.EMAIL_FROM;
  if (!key || !from) return;
  const user = await queryOne<{ email: string; batch_emails: boolean | null }>(
    `SELECT u.email, s.batch_emails FROM "user" u LEFT JOIN user_settings s ON s.user_id = u.id WHERE u.id = $1`,
    [plan.userId],
  );
  if (!user || user.batch_emails === false) return;
  const { error } = await new Resend(key).emails.send({ from, to: user.email, ...batchEmail(summary, plan.id, plan.lang, siteUrl()) });
  if (error) throw new Error(error.message);
}
