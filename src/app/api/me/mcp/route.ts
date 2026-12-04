import { connection, type NextRequest } from "next/server";
import { requireUser } from "@/lib/server/auth";
import { handle } from "@/lib/server/http";
import { listConnections, mcpUrl, revokeConnection } from "@/lib/server/oauth";
import { planOf } from "@/lib/server/quotas";

/** Mon compte's "Connecte ton IA" card: the MCP address, whether the plan allows it, and the AIs connected. */
export async function GET(req: NextRequest) {
  await connection();
  return handle(async () => {
    const user = await requireUser(req.headers);
    const plan = await planOf(user);
    return Response.json({ url: mcpUrl(), allowed: plan.mcp, connections: await listConnections(user.id) });
  });
}

/** Disconnects one AI: its tokens stop working at once. */
export async function DELETE(req: NextRequest) {
  return handle(async () => {
    const user = await requireUser(req.headers);
    const id = req.nextUrl.searchParams.get("id") ?? "";
    return Response.json({ ok: await revokeConnection(user.id, id) });
  });
}
