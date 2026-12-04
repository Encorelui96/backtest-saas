import { handle } from "@/lib/server/http";
import { exchange, OAuthError, OPEN_CORS } from "@/lib/server/oauth";
import { QuotaError } from "@/lib/server/quotas";
import { limitVisitor } from "@/lib/server/rate-limit";

/** The token endpoint: a one-time code (with its PKCE verifier) or a refresh token, for an access token. Form-encoded as OAuth says; JSON accepted too. */
export async function POST(req: Request) {
  return handle(async () => {
    try {
      await limitVisitor(req.headers, "oauth-token", 30);
      const raw = (await req.text()).slice(0, 10_000);
      const params: Record<string, unknown> = (req.headers.get("content-type") ?? "").includes("application/json")
        ? (JSON.parse(raw || "{}") as Record<string, unknown>)
        : Object.fromEntries(new URLSearchParams(raw));
      return Response.json(await exchange(params), { headers: { ...OPEN_CORS, "Cache-Control": "no-store", Pragma: "no-cache" } });
    } catch (e) {
      if (e instanceof OAuthError) return e.json();
      if (e instanceof SyntaxError) return new OAuthError("invalid_request", "The body is not valid JSON.").json();
      if (e instanceof QuotaError) return new OAuthError("slow_down", "Too many requests: wait a minute.", 429).json();
      throw e;
    }
  });
}

export function OPTIONS() {
  return new Response(null, { status: 204, headers: OPEN_CORS });
}
