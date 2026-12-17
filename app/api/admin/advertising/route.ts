import { getAdminAccess } from "@/lib/supabase/auth-server";
import { AdvertisingInputError, input, readJson, sameOrigin, string } from "@/lib/advertising/input";
import { adminAction } from "@/lib/advertising/admin";

export const maxDuration = 60;
const errors: Record<string, string> = {
  advertising_capacity: "希望月に空き枠がありません。予約済みの枠をご確認ください。",
  instagram_capacity: "指定月のInstagram受付上限に達しています。",
  campaign_unavailable: "キャンペーンの対象、期限または募集上限をご確認ください。",
  invalid_contract_transition: "現在の状態からは変更できません。",
  approval_requirements: "全額入金と審査完了を確認してください。",
  creative_required: "有効な広告素材を審査してください。",
  invalid_payment: "契約状態、入金額、残額を確認してください。",
  invalid_hold: "将来の仮押さえ期限を指定してください。",
};
export async function POST(request: Request) {
  if (!sameOrigin(request)) return Response.json({ error: "送信元を確認してください。" }, { status: 403 });
  const access = await getAdminAccess();
  if (!access.ok) return Response.json({ error: "管理者認証が必要です。" }, { status: 401 });
  try {
    const body = await readJson(request, 35000);
    const target = await adminAction(access.user.id, string(body.action, 40), input(body.data));
    return Response.json({ id: target });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    const friendly = error instanceof AdvertisingInputError ? message : errors[message];
    return Response.json({ error: friendly || "操作を完了できませんでした。入力内容と最新の状態を確認してください。" }, { status: friendly ? 400 : 409 });
  }
}
