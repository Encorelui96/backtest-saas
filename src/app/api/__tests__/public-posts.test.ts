import { beforeEach, describe, expect, it, vi } from "vitest";

const handleEvent = vi.fn();
const verifySignature = vi.fn(() => false);
vi.mock("@/lib/server/stripe", () => ({ handleEvent, verifySignature }));

const { POST: webhook } = await import("../billing/webhook/route");
const { POST: cspReport } = await import("../csp-report/route");

const post = (url: string, body: string, headers: Record<string, string> = {}) => new Request(`http://localhost${url}`, { method: "POST", body, headers });

describe("the two routes anyone can post to", () => {
  beforeEach(() => {
    process.env.STRIPE_WEBHOOK_SECRET = "whsec_test";
    handleEvent.mockClear();
    verifySignature.mockClear();
  });

  it("refuses a webhook call without a signature before reading it", async () => {
    const res = await webhook(post("/api/billing/webhook", "{}"));
    expect(res.status).toBe(400);
    expect(verifySignature).not.toHaveBeenCalled();
  });

  it("refuses a webhook body far bigger than an event, unread", async () => {
    const res = await webhook(post("/api/billing/webhook", "x", { "stripe-signature": "t=1,v1=ab", "content-length": "5000000" }));
    expect(res.status).toBe(413);
    expect(verifySignature).not.toHaveBeenCalled();
  });

  it("acts on no event whose signature is wrong", async () => {
    const res = await webhook(post("/api/billing/webhook", JSON.stringify({ id: "evt_1", type: "customer.subscription.updated" }), { "stripe-signature": "t=1,v1=ab" }));
    expect(res.status).toBe(400);
    expect(handleEvent).not.toHaveBeenCalled();
  });

  it("refuses a policy report over 10 kB, unread", async () => {
    const res = await cspReport(post("/api/csp-report", "{}", { "content-length": "3000000" }));
    expect(res.status).toBe(413);
  });
});
