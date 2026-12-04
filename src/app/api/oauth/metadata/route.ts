import { connection } from "next/server";
import { OPEN_CORS, serverMetadata } from "@/lib/server/oauth";

/** /.well-known/oauth-authorization-server (rewritten here by proxy.ts): how an AI signs in to Backtest Lab. */
export async function GET() {
  await connection();
  return Response.json(serverMetadata(), { headers: { ...OPEN_CORS, "Cache-Control": "public, max-age=3600" } });
}

export function OPTIONS() {
  return new Response(null, { status: 204, headers: OPEN_CORS });
}
