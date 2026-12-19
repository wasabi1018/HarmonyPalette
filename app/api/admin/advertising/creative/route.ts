import { getAdminAccess } from "@/lib/supabase/auth-server";
import { adDb, checked } from "@/lib/advertising/repository";
import { AdvertisingInputError, externalUrl, id, instant, sameOrigin, string } from "@/lib/advertising/input";
import { audit } from "@/lib/advertising/admin";
import { creativeImageTypes, maxCreativeImageBytes } from "@/lib/advertising/creative-image";
import { shopDescriptionMaxLength } from "@/lib/advertising/model";
import { createHash } from "node:crypto";
import sharp from "sharp";

export async function POST(request: Request) {
  if (!sameOrigin(request)) return Response.json({ error: "送信元を確認してください。" }, { status: 403 });
  const access = await getAdminAccess();
  if (!access.ok) return Response.json({ error: "管理者認証が必要です。" }, { status: 401 });
  const size = Number(request.headers.get("content-length"));
  if (!size || size > maxCreativeImageBytes + 16384) return Response.json({ error: "画像は3MB以下にしてください。" }, { status: 413 });
  try {
    const body = await request.formData();
    const creative = id(body.get("request_id"));
    const contract = id(body.get("contract"));
    const mode = string(body.get("mode"), 12);
    const url = externalUrl(body.get("link"));
    const db = adDb();
    const c = checked(await db.from("advertising_contracts").select("kind,state").eq("id", contract).single());
    if (!url || !c.kind || c.state === "cancelled" || (c.kind === "shop" ? mode !== "shop" : !["image", "template"].includes(mode))) throw new AdvertisingInputError("契約に対応する素材形式とリンク先を確認してください。");
    const photo = body.get("image");
    if (!(photo instanceof File) || !photo.size || photo.size > maxCreativeImageBytes || !creativeImageTypes.includes(photo.type)) throw new AdvertisingInputError("JPEG・PNG・WebPの画像を3MB以下で指定してください。");
    const asset = sharp(Buffer.from(await photo.arrayBuffer()), { limitInputPixels: 16000000, failOn: "error" });
    const metadata = await asset.metadata();
    if (!metadata.format || !["jpeg", "png", "webp"].includes(metadata.format) || (metadata.pages ?? 1) > 1) throw new AdvertisingInputError("静止画を指定してください。");
    const category = mode === "shop" ? id(body.get("category")) : null;
    const starts = body.get("starts") ? instant(body.get("starts")) : null;
    const ends = body.get("ends") ? instant(body.get("ends")) : null;
    const image = await asset.rotate().resize(mode === "image" ? 1200 : 800, mode === "image" ? 400 : 600, { fit: "cover" }).webp({ quality: 76 }).toBuffer();
    if (image.length > 524288) throw new AdvertisingInputError("圧縮後の画像が大きすぎます。");
    const digest = createHash("sha256").update(image).digest("hex").slice(0, 16);
    const path = contract + "/" + creative + "-" + digest + ".webp";
    const values = {
      id: creative, contract_id: contract, mode, image_path: path, category_id: category, name: string(body.get("name"), mode === "shop" ? 20 : 40),
      description: string(body.get("description"), mode === "shop" ? shopDescriptionMaxLength : 40, mode !== "image"), subcopy: string(body.get("subcopy"), 50, false),
      offer: string(body.get("offer"), 40, false), alt: string(body.get("alt"), 100), credit: string(body.get("credit"), 100, false),
      licensed: body.get("licensed") === "on", starts_at: starts, ends_at: ends, link_url: url,
      color: /^#[a-f\d]{6}$/i.test(String(body.get("color"))) ? String(body.get("color")) : "#fff0f5",
    };
    if (starts && ends && Date.parse(ends) <= Date.parse(starts)) throw new AdvertisingInputError("素材の掲載期間を確認してください。");
    const existing = checked(await db.from("advertising_creatives").select("id").eq("id", creative).limit(1));
    if (existing.length) return Response.json({ id: creative });
    const stored = await db.storage.from("advertising-images").upload(path, image, { contentType: "image/webp", cacheControl: "0" });
    if (stored.error && !/already exists|duplicate/i.test(stored.error.message)) throw new Error("image_store_failed");
    const saved = await db.from("advertising_creatives").upsert(values, { onConflict: "id", ignoreDuplicates: true });
    if (saved.error) throw new Error("image_metadata_store_failed");
    await audit(access.user.id, "creative-upload", creative);
    return Response.json({ id: creative }, { status: 201 });
  } catch (error) {
    return Response.json({ error: error instanceof AdvertisingInputError ? error.message : "広告画像を登録できませんでした。" }, { status: 400 });
  }
}
