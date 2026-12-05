import { requireUser } from "@/lib/server/auth";
import { batchView } from "@/lib/server/batch-view";
import { handle } from "@/lib/server/http";
import { requestT } from "@/lib/server/lang";
import { getBatch } from "@/lib/server/mcp-plans";

/** A batch the account's AI launched, for its page (/lots/<id>): its tests ranked, and what is still running. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const user = await requireUser(req.headers);
    const batch = await getBatch(user.id, (await params).id);
    if (!batch) return Response.json({ error: (await requestT())("Lot introuvable : il n'existe pas ou n'est plus gardé (90 jours).") }, { status: 404 });
    return Response.json(batchView(batch));
  });
}
