// Turns on Push Notifications for the app's identifier (fr.backtestlab.app) in the Apple Developer
// account, through the App Store Connect API, with the same key as the TestFlight upload. The
// provisioning profile made at export then allows aps-environment. Does nothing if it is already on.
// Env: ASC_KEY_ID, ASC_ISSUER_ID, ASC_PRIVATE_KEY (text of the .p8), BUNDLE_ID.
import { createPrivateKey, sign } from "node:crypto";

const { ASC_KEY_ID, ASC_ISSUER_ID, ASC_PRIVATE_KEY } = process.env;
const BUNDLE_ID = process.env.BUNDLE_ID ?? "fr.backtestlab.app";
if (!ASC_KEY_ID || !ASC_ISSUER_ID || !ASC_PRIVATE_KEY) throw new Error("ASC_KEY_ID, ASC_ISSUER_ID and ASC_PRIVATE_KEY are required");

const b64 = (x) => Buffer.from(x).toString("base64url");
const now = Math.floor(Date.now() / 1000);
const head = b64(JSON.stringify({ alg: "ES256", kid: ASC_KEY_ID, typ: "JWT" }));
const claims = b64(JSON.stringify({ iss: ASC_ISSUER_ID, iat: now, exp: now + 15 * 60, aud: "appstoreconnect-v1" }));
const key = createPrivateKey(ASC_PRIVATE_KEY.replace(/\\n/g, "\n"));
const jwt = `${head}.${claims}.${b64(sign("sha256", Buffer.from(`${head}.${claims}`), { key, dsaEncoding: "ieee-p1363" }))}`;

async function api(path, init = {}) {
  const res = await fetch(`https://api.appstoreconnect.apple.com${path}`, {
    ...init,
    headers: { authorization: `Bearer ${jwt}`, "content-type": "application/json" },
  });
  const body = await res.json().catch(() => ({}));
  return { status: res.status, body };
}

const found = await api(`/v1/bundleIds?filter[identifier]=${encodeURIComponent(BUNDLE_ID)}&limit=20`);
if (found.status !== 200) throw new Error(`bundleIds: ${found.status} ${JSON.stringify(found.body)}`);
const bundle = found.body.data?.find((b) => b.attributes?.identifier === BUNDLE_ID);
if (!bundle) throw new Error(`${BUNDLE_ID} not found in the Apple Developer account`);

const caps = await api(`/v1/bundleIds/${bundle.id}/bundleIdCapabilities`);
if (caps.status !== 200) throw new Error(`bundleIdCapabilities: ${caps.status} ${JSON.stringify(caps.body)}`);
if (caps.body.data?.some((c) => c.attributes?.capabilityType === "PUSH_NOTIFICATIONS")) {
  console.log(`${BUNDLE_ID}: Push Notifications already on`);
} else {
  const added = await api("/v1/bundleIdCapabilities", {
    method: "POST",
    body: JSON.stringify({
      data: {
        type: "bundleIdCapabilities",
        attributes: { capabilityType: "PUSH_NOTIFICATIONS" },
        relationships: { bundleId: { data: { type: "bundleIds", id: bundle.id } } },
      },
    }),
  });
  if (added.status !== 201 && added.status !== 409) throw new Error(`enable push: ${added.status} ${JSON.stringify(added.body)}`);
  console.log(`${BUNDLE_ID}: Push Notifications turned on (${added.status})`);
}
