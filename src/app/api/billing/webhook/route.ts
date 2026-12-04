import { handleEvent, verifySignature, type StripeEvent } from "@/lib/server/stripe";

/**
 * Stripe's events: a paid recharge, a subscription made, renewed, changed or ended. The signature proves
 * they come from Stripe; an error answers 500 so that Stripe sends the event again later.
 */
/** Stripe's events weigh a few kB; anything far bigger isn't one, and is refused before it is read or hashed. */
const MAX_BYTES = 1_000_000;

export async function POST(req: Request) {
  if (Number(req.headers.get("content-length") ?? 0) > MAX_BYTES) return Response.json({ error: "too large" }, { status: 413 });
  // An unsigned request costs nothing more than this check: the body is only read once a signature is there.
  if (!req.headers.get("stripe-signature")) return Response.json({ error: "bad signature" }, { status: 400 });
  const secret = process.env.STRIPE_WEBHOOK_SECRET?.trim();
  if (!secret) return Response.json({ error: "webhook not configured" }, { status: 503 });
  const raw = await req.text();
  if (raw.length > MAX_BYTES) return Response.json({ error: "too large" }, { status: 413 });
  if (!verifySignature(raw, req.headers.get("stripe-signature"), secret)) return Response.json({ error: "bad signature" }, { status: 400 });
  let event: StripeEvent;
  try {
    event = JSON.parse(raw) as StripeEvent;
  } catch {
    return Response.json({ error: "bad payload" }, { status: 400 });
  }
  try {
    await handleEvent(event);
  } catch (e) {
    console.error(`[stripe] événement ${event.id} (${event.type}) :`, e);
    return Response.json({ error: "retry" }, { status: 500 });
  }
  return Response.json({ received: true });
}
