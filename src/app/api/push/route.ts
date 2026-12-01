import { connection } from "next/server";
import { z } from "zod";
import { requireUser } from "@/lib/server/auth";
import { handle } from "@/lib/server/http";
import { langOf } from "@/lib/server/lang";
import { TOKEN_RE, deviceCount, pushEnabled, registerDevice, unregisterDevice } from "@/lib/server/push";
import { limitPerMinute } from "@/lib/server/rate-limit";

/** Whether notifications can be sent at all, and how many of the account's phones accept them. */
export async function GET(req: Request) {
  await connection();
  return handle(async () => {
    const user = await requireUser(req.headers);
    return Response.json({ enabled: pushEnabled(), devices: await deviceCount(user.id) });
  });
}

const Device = z.object({ token: z.string().regex(TOKEN_RE), platform: z.enum(["ios", "android"]).default("ios") });

/** The phone's token, sent by the app once the person allowed notifications, then at each launch. */
export async function POST(req: Request) {
  return handle(async () => {
    const user = await requireUser(req.headers);
    await limitPerMinute(user.id, "push-device", 10);
    const { token, platform } = Device.parse(await req.json());
    await registerDevice(user.id, token, platform, langOf(req));
    return Response.json({ ok: true });
  });
}

/** "Turn off on this phone", or signing out in the app. */
export async function DELETE(req: Request) {
  return handle(async () => {
    const user = await requireUser(req.headers);
    const { token } = Device.pick({ token: true }).parse(await req.json());
    await unregisterDevice(user.id, token);
    return Response.json({ ok: true });
  });
}
