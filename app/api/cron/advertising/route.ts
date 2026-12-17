import { createHash, timingSafeEqual } from "node:crypto";
import { runAdvertisingCron } from "@/lib/advertising/jobs";

export const maxDuration = 60;
export const dynamic = "force-dynamic";
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  const hash = (value: string) => createHash("sha256").update(value).digest();
  if (!secret || !timingSafeEqual(hash(request.headers.get("authorization") || ""), hash("Bearer " + secret))) return Response.json({ ok: false }, { status: 401 });
  try {
    const ran = await runAdvertisingCron();
    return Response.json({ ok: true, ran });
  } catch {
    return Response.json({ ok: false }, { status: 503 });
  }
}
