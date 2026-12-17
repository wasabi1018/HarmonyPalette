import { createHash } from "node:crypto";
import { id, input, readJson, sameOrigin, string } from "@/lib/advertising/input";
import { positions, type Placement } from "@/lib/advertising/model";
import { adDb, checked, requestFingerprint, validToken } from "@/lib/advertising/repository";

export async function POST(request: Request) {
  if (!sameOrigin(request)) return new Response(null, { status: 403 });
  try {
    const body = await readJson(request, 12000);
    const view = id(body.view);
    if (!Array.isArray(body.events) || body.events.length < 1 || body.events.length > 30) return new Response(null, { status: 400 });
    const events = body.events.map((value: unknown) => {
      const item = input(value);
      const creative = id(item.id);
      const placement = string(item.placement, 32) as Placement;
      const type = item.type;
      if (!positions.includes(placement) || (type !== "impression" && type !== "click") || !validToken(string(item.token, 43), creative, placement)) throw new Error("Invalid event");
      const click = type === "click" ? id(item.click) : "";
      return {
        creative_id: creative, placement, event_type: type,
        event_id: createHash("sha256").update([view, creative, placement, type, click].join(":")).digest("hex"),
      };
    });
    const db = adDb();
    const allowed = checked(await db.rpc("advertising_rate", { scope_: "events", key_: requestFingerprint(request), seconds_: 60, limit_: 120 }));
    if (!allowed) return new Response(null, { status: 429 });
    checked(await db.rpc("advertising_record", { events }));
    return new Response(null, { status: 204 });
  } catch { return new Response(null, { status: 400 }); }
}
