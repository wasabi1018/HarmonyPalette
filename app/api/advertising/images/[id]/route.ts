import { getAdminAccess } from "@/lib/supabase/auth-server";
import { positions } from "@/lib/advertising/model";
import { adDb, checked } from "@/lib/advertising/repository";
import { uuidPattern } from "@/lib/advertising/input";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!uuidPattern.test(id)) return new Response(null, { status: 404 });
  try {
    const db = adDb();
    const preview = new URL(request.url).searchParams.get("preview") === "1";
    if (preview) {
      if (!(await getAdminAccess()).ok) return new Response(null, { status: 404 });
    } else {
      const ads = checked(await db.rpc("advertising_live", { positions: [...positions] })) as { ad: { id: string } | null }[];
      if (!ads.some((row) => row.ad?.id === id)) return new Response(null, { status: 404 });
    }
    const row = checked(await db.from("advertising_creatives").select("image_path").eq("id", id).single());
    const file = checked(await db.storage.from("advertising-images").download(row.image_path));
    return new Response(file, { headers: { "Content-Type": "image/webp", "X-Content-Type-Options": "nosniff", "Cache-Control": preview ? "private, no-store" : "public, max-age=15, s-maxage=30" } });
  } catch { return new Response(null, { status: 404 }); }
}
