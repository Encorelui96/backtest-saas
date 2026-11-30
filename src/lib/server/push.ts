import "server-only";
import { createPrivateKey, sign, type KeyObject } from "node:crypto";
import { connect, type ClientHttp2Session } from "node:http2";
import { hasLang, type Lang } from "@/lib/i18n";
import { query, queryOne } from "./db";

/**
 * Notifications on the iPhone app, through Apple's push service (APNs).
 *
 * The app asks the phone for permission, then sends its device token to /api/push: it is
 * kept in push_devices until Apple says it is gone or the person signs out on that phone.
 * Sending needs an APNs key from the Apple Developer account, in three variables:
 * APNS_KEY_ID, APNS_TEAM_ID and APNS_PRIVATE_KEY (the text of the .p8 file). Without them,
 * tokens are still saved and nothing is sent: the rest of the service doesn't notice.
 */

/** The app's bundle identifier (mobile/capacitor.config.json). */
const TOPIC = process.env.APNS_TOPIC ?? "fr.backtestlab.app";
/** TestFlight and App Store builds use the production service; Xcode debug builds would need api.sandbox.push.apple.com. */
const HOST = process.env.APNS_HOST ?? "api.push.apple.com";

export const pushEnabled = () => Boolean(process.env.APNS_KEY_ID && process.env.APNS_TEAM_ID && process.env.APNS_PRIVATE_KEY);

export interface PushMessage {
  title: string;
  body: string;
  /** Path opened when the notification is tapped, e.g. /backtests/abc. */
  url?: string;
}

/* ---------- The devices ---------- */

/** A token is Apple's address for the app on one phone: 64 hexadecimal characters today, maybe longer later. */
export const TOKEN_RE = /^[0-9a-f]{64,200}$/i;

/** Saves the phone's token for this account. A phone that changes account moves with it. */
export async function registerDevice(userId: string, token: string, platform: "ios" | "android", lang: Lang) {
  await query(
    `INSERT INTO push_devices (token, user_id, platform, lang) VALUES ($1, $2, $3, $4)
     ON CONFLICT (token) DO UPDATE SET user_id = $2, platform = $3, lang = $4, last_seen_at = now()`,
    [token.toLowerCase(), userId, platform, lang],
  );
}

export async function unregisterDevice(userId: string, token: string) {
  await query("DELETE FROM push_devices WHERE token = $1 AND user_id = $2", [token.toLowerCase(), userId]);
}

export async function deviceCount(userId: string): Promise<number> {
  const row = await queryOne<{ n: string }>("SELECT count(*) AS n FROM push_devices WHERE user_id = $1", [userId]);
  return Number(row?.n ?? 0);
}

/* ---------- Sending ---------- */

let signingKey: KeyObject | null = null;
let providerToken: { jwt: string; at: number } | null = null;

const base64url = (s: string | Buffer) => Buffer.from(s).toString("base64url");

/**
 * The .p8 key as OpenSSL wants it, however it was pasted in the host's settings: on one line, with
 * "\\n" for line breaks, with spaces around, or as it is in the file.
 */
export function pemOf(raw: string): string {
  const body = raw
    .replace(/\\n/g, "\n")
    .replace(/-----(BEGIN|END)[A-Z ]*-----/g, "")
    .replace(/\s+/g, "");
  return `-----BEGIN PRIVATE KEY-----\n${(body.match(/.{1,64}/g) ?? []).join("\n")}\n-----END PRIVATE KEY-----\n`;
}

/** Apple's provider token: a JWT signed with the .p8 key, valid an hour, reused for 50 minutes. */
function authToken(now = Date.now()) {
  if (providerToken && now - providerToken.at < 50 * 60_000) return providerToken.jwt;
  signingKey ??= createPrivateKey(pemOf(process.env.APNS_PRIVATE_KEY!));
  const head = base64url(JSON.stringify({ alg: "ES256", kid: process.env.APNS_KEY_ID }));
  const claims = base64url(JSON.stringify({ iss: process.env.APNS_TEAM_ID, iat: Math.floor(now / 1000) }));
  const signature = sign("sha256", Buffer.from(`${head}.${claims}`), { key: signingKey, dsaEncoding: "ieee-p1363" });
  providerToken = { jwt: `${head}.${claims}.${base64url(signature)}`, at: now };
  return providerToken.jwt;
}

/** What Apple answers for one notification: its status and, on a refusal, the reason. */
function deliverOne(session: ClientHttp2Session, token: string, message: PushMessage): Promise<{ status: number; reason?: string }> {
  return new Promise((resolve) => {
    const payload = JSON.stringify({ aps: { alert: { title: message.title, body: message.body }, sound: "default" }, url: message.url });
    const req = session.request({
      ":method": "POST",
      ":path": `/3/device/${token}`,
      authorization: `bearer ${authToken()}`,
      "apns-topic": TOPIC,
      "apns-push-type": "alert",
      "apns-priority": "10",
      "content-type": "application/json",
    });
    let status = 0;
    let body = "";
    req.setEncoding("utf8");
    req.setTimeout(10_000, () => req.close());
    req.on("response", (headers) => (status = Number(headers[":status"] ?? 0)));
    req.on("data", (chunk: string) => (body += chunk));
    req.on("error", () => resolve({ status: 0, reason: "network" }));
    req.on("close", () => {
      let reason: string | undefined;
      try {
        reason = body ? (JSON.parse(body) as { reason?: string }).reason : undefined;
      } catch {
        // Not JSON: the status alone says enough.
      }
      resolve({ status, reason });
    });
    req.end(payload);
  });
}

/** Apple's answers that mean the token will never work again: the app was removed, or the token isn't this app's. */
const GONE = new Set(["BadDeviceToken", "Unregistered", "DeviceTokenNotForTopic", "ExpiredToken"]);

/**
 * Sends a notification to each of the account's phones, in each phone's language. Never throws:
 * a notification that can't leave must not stop a backtest or an alert. Returns how many Apple accepted.
 */
export async function pushToUser(userId: string, message: (lang: Lang) => PushMessage): Promise<number> {
  if (!pushEnabled()) return 0;
  let devices: { token: string; lang: string }[];
  try {
    devices = await query<{ token: string; lang: string }>("SELECT token, lang FROM push_devices WHERE user_id = $1 AND platform = 'ios'", [userId]);
  } catch (e) {
    console.error("[push] appareils illisibles", e);
    return 0;
  }
  if (!devices.length) return 0;
  let session: ClientHttp2Session | null = null;
  let accepted = 0;
  try {
    session = connect(`https://${HOST}`);
    session.on("error", (e) => console.error("[push] connexion à Apple", e));
    for (const d of devices) {
      const { status, reason } = await deliverOne(session, d.token, message(hasLang(d.lang) ? d.lang : "fr"));
      if (status === 200) accepted++;
      else if (status === 410 || (status === 400 && reason && GONE.has(reason))) await query("DELETE FROM push_devices WHERE token = $1", [d.token]);
      else console.error(`[push] refusé par Apple : ${status} ${reason ?? ""}`);
    }
  } catch (e) {
    console.error("[push] envoi impossible", e);
  } finally {
    session?.close();
  }
  return accepted;
}
