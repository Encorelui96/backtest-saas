import { handle } from "@/lib/server/http";
import { OAuthError, OPEN_CORS, registerClient } from "@/lib/server/oauth";
import { QuotaError } from "@/lib/server/quotas";
import { limitVisitor } from "@/lib/server/rate-limit";

/** Dynamic client registration (RFC 7591): an AI registers itself before sending its user to the "Autoriser" page. Needs no account. */
export async function POST(req: Request) {
  return handle(async () => {
    try {
      await limitVisitor(req.headers, "oauth-register", 10);
      const body = await req.json().catch(() => null);
      return Response.json(await registerClient(body), { status: 201, headers: { ...OPEN_CORS, "Cache-Control": "no-store" } });
    } catch (e) {
      if (e instanceof OAuthError) return e.json();
      if (e instanceof QuotaError) return new OAuthError("slow_down", "Too many registrations: wait a minute.", 429).json();
      throw e;
    }
  });
}

export function OPTIONS() {
  return new Response(null, { status: 204, headers: OPEN_CORS });
}
