import { connection } from "next/server";
import { OPEN_CORS, resourceMetadata } from "@/lib/server/oauth";

/** /.well-known/oauth-protected-resource[/api/mcp] (rewritten here by proxy.ts): the MCP server and who hands out its tokens. */
export async function GET() {
  await connection();
  return Response.json(resourceMetadata(), { headers: { ...OPEN_CORS, "Cache-Control": "public, max-age=3600" } });
}

export function OPTIONS() {
  return new Response(null, { status: 204, headers: OPEN_CORS });
}
