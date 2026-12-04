import { handle } from "@/lib/server/http";
import { langOf } from "@/lib/server/lang";
import { handleMessage } from "@/lib/server/mcp";
import { bearerOf, OPEN_CORS, resourceMetadataUrl, userOfToken } from "@/lib/server/oauth";
import { limitPerMinute } from "@/lib/server/rate-limit";

/**
 * The MCP server's address (lib/server/mcp.ts): JSON-RPC over POST, with the access token of an AI the user
 * connected (lib/server/oauth.ts). Without a valid token, the 401 tells the AI where to sign in.
 */

const MAX_BYTES = 300_000;

function unauthorized(invalid: boolean) {
  const challenge = `Bearer resource_metadata="${resourceMetadataUrl()}"${invalid ? ', error="invalid_token"' : ""}`;
  return Response.json(
    { error: "invalid_token", error_description: invalid ? "The access token is unknown, expired or disconnected." : "Sign in with OAuth to use Backtest Lab." },
    { status: 401, headers: { ...OPEN_CORS, "WWW-Authenticate": challenge } },
  );
}

export async function POST(req: Request) {
  return handle(async () => {
    const token = bearerOf(req.headers);
    const user = token ? await userOfToken(token) : null;
    if (!user) return unauthorized(Boolean(token));
    if (Number(req.headers.get("content-length") ?? 0) > MAX_BYTES) return Response.json({ error: "too large" }, { status: 413, headers: OPEN_CORS });
    await limitPerMinute(user.id, "mcp", 120, "Trop de demandes d'affilée : attends une minute.");
    let body: unknown;
    try {
      const raw = await req.text();
      if (raw.length > MAX_BYTES) return Response.json({ error: "too large" }, { status: 413, headers: OPEN_CORS });
      body = JSON.parse(raw);
    } catch {
      return Response.json({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } }, { status: 400, headers: OPEN_CORS });
    }
    const ctx = { user, lang: langOf(req) };
    const messages = Array.isArray(body) ? body.slice(0, 20) : [body];
    const answers = (await Promise.all(messages.map((m) => handleMessage(m, ctx)))).filter((a) => a !== null);
    // Only notifications (or answers from the client): accepted, nothing to say back.
    if (answers.length === 0) return new Response(null, { status: 202, headers: OPEN_CORS });
    return Response.json(Array.isArray(body) ? answers : answers[0], { headers: OPEN_CORS });
  });
}

/** No event stream from the server, and no session to close: the client only POSTs. */
function notAllowed() {
  return new Response(null, { status: 405, headers: { ...OPEN_CORS, Allow: "POST, OPTIONS" } });
}
export const GET = notAllowed;
export const DELETE = notAllowed;

export function OPTIONS() {
  return new Response(null, { status: 204, headers: OPEN_CORS });
}
