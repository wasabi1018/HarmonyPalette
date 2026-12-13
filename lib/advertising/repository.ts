import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { unstable_cache } from "next/cache";
import { getSupabaseAdminClient } from "@/lib/supabase/server";
import { addMonths, jstDay, jstMonth, type Campaign, type Creative, type Follower, type MediaMetric, type Placement, type Plan } from "./model";

export function adDb() {
  const client = getSupabaseAdminClient();
  if (!client) throw new Error("advertising_database_unconfigured");
  return client;
}
export function checked<T>(result: { data: T; error: { message: string } | null }): Exclude<T, null> {
  if (result.error) throw new Error(result.error.message);
  if (result.data === null) throw new Error("広告データが見つかりません。");
  return result.data as Exclude<T, null>;
}

export async function readPricing() {
  const db = adDb();
  const [plans, follower] = await Promise.all([
    db.from("advertising_plans").select("*").abortSignal(AbortSignal.timeout(2500)),
    db.from("advertising_follower_snapshots").select("count,acquired_at,source").order("acquired_at", { ascending: false }).limit(1).abortSignal(AbortSignal.timeout(2500)),
  ]);
  return { plans: checked(plans) as Plan[], follower: (checked(follower)[0] ?? null) as Follower | null };
}

export async function readAvailability(first = addMonths(jstMonth(), 1), count = 6) {
  const db = adDb();
  return checked(await db.rpc("advertising_availability", { first_month: first, month_count: count }).abortSignal(AbortSignal.timeout(2500))) as { month: string; shop: number; banner: number }[];
}

export async function readPublicAdvertising() {
  try {
    const db = adDb();
    const day = jstDay();
    const [settings, pricing, availability, metrics, campaigns, categories] = await Promise.all([
      db.from("advertising_settings").select("enabled,inquiry_enabled,terms_approved_at").eq("id", 1).abortSignal(AbortSignal.timeout(2500)).single(),
      readPricing(), readAvailability(),
      db.rpc("advertising_public_metrics", { first_month: addMonths(jstMonth(), -6) }).abortSignal(AbortSignal.timeout(2500)),
      db.from("advertising_campaigns").select("*").eq("enabled", true).lte("starts_on", day).gte("ends_on", day).limit(30).abortSignal(AbortSignal.timeout(2500)),
      db.from("advertising_categories").select("name").eq("enabled", true).order("sort_order").abortSignal(AbortSignal.timeout(2500)),
    ]);
    return {
      settings: checked(settings), ...pricing, availability, metrics: checked(metrics) as MediaMetric[],
      campaigns: checked(campaigns) as Campaign[], categories: checked(categories).map((row) => row.name as string),
    };
  } catch { return null; }
}

export const advertisingCacheTag = "advertising-public";
type LiveRow = { placement: Placement; recruitment: boolean; seconds: number; ad: Creative | null };
const readLive = unstable_cache(async (positions: Placement[]) => {
  const rows = await adDb().rpc("advertising_live", { positions }).abortSignal(AbortSignal.timeout(1400));
  return checked(rows) as LiveRow[];
}, ["advertising-live-v1"], { revalidate: 30, tags: [advertisingCacheTag] });

export async function readPlacements(...placements: Placement[]) {
  let rows: LiveRow[] = [];
  try { rows = await readLive(placements); } catch { /* existing content remains available */ }
  return placements.map((placement) => {
    const selected = rows.filter((row) => row.placement === placement);
    return {
      placement, intervalMs: (selected[0]?.seconds ?? 5) * 1000, recruitment: selected[0]?.recruitment ?? false,
      ads: selected.flatMap(({ ad }) => ad && (!ad.expiresAt || Date.parse(ad.expiresAt) > Date.now()) ? [
        { ...ad, image: "/api/advertising/images/" + ad.id, token: eventToken(ad.id, placement) },
      ] : []),
    };
  });
}
export type PublicPlacement = Awaited<ReturnType<typeof readPlacements>>[number];

function key() { return process.env.AD_SIGNING_SECRET || ""; }
export function eventToken(id: string, placement: Placement) {
  if (!key()) return undefined;
  return createHmac("sha256", key()).update("event:" + id + ":" + placement).digest("base64url");
}
export function validToken(token: string, id: string, placement: Placement) {
  const expected = eventToken(id, placement);
  return Boolean(expected && token.length === expected.length && timingSafeEqual(Buffer.from(token), Buffer.from(expected)));
}
export function requestFingerprint(request: Request) {
  if (!key()) throw new Error("advertising_signing_unconfigured");
  const address = request.headers.get("x-vercel-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  return createHmac("sha256", key()).update("limit:" + jstDay() + ":" + address).digest("hex");
}
export function emailFingerprint(address: string) {
  if (!key()) throw new Error("advertising_signing_unconfigured");
  return createHmac("sha256", key()).update("inquiry-address:" + jstDay() + ":" + address).digest("hex");
}
