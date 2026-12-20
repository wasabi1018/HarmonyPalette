import { after } from "next/server";
import { AdvertisingInputError, email, escapeHtml, externalUrl, id, input, month, number, readJson, sameOrigin, string } from "@/lib/advertising/input";
import { addMonths, inquiryEstimate, inquiryItemLabel, inquiryPlanIds, inquiryTotalLabel, isPlan, jstMonth, planMonths, webKind, yen } from "@/lib/advertising/model";
import { adDb, checked, emailFingerprint, readPricing, requestFingerprint } from "@/lib/advertising/repository";
import { mailEnvelope, mailHtml, processMail } from "@/lib/advertising/mail";
import { customerMail } from "@/lib/advertising/mail-template";
import { siteUrl } from "@/lib/site-config";
import { requestOrigin } from "@/lib/analytics/request";

export const runtime = "nodejs";
export const maxDuration = 30;

export async function POST(request: Request) {
  if (!sameOrigin(request)) return Response.json({ error: "送信元を確認してください。" }, { status: 403 });
  try {
    const body = await readJson(request, 18000);
    const inquiry = id(body.id);
    const address = email(body.email);
    if (body.consent !== true || body.website_check) throw new AdvertisingInputError("入力内容と同意欄を確認してください。");
    const secret = process.env.TURNSTILE_SECRET_KEY;
    const env = mailEnvelope();
    if (!secret || !process.env.RESEND_API_KEY) throw new Error("inquiry_integration_unconfigured");
    const db = adDb();
    const allowed = checked(await db.rpc("advertising_rate", { scope_: "inquiry", key_: requestFingerprint(request), seconds_: 3600, limit_: 8 }));
    if (!allowed) return Response.json({ error: "時間をおいて再度送信してください。" }, { status: 429 });
    const existing = checked(await db.from("advertising_inquiries").select("number").eq("id", inquiry).eq("email", address).limit(1));
    if (existing.length) return Response.json({ number: existing[0].number });
    const raw = body.selections === undefined ? [body] : body.selections;
    if (!Array.isArray(raw) || !raw.length || raw.length > inquiryPlanIds.length) throw new AdvertisingInputError("広告プランを選択してください。");
    const selections = raw.map((entry) => {
      const item = input(entry);
      const plan = string(item.plan, 40);
      if (!isPlan(plan) || !inquiryPlanIds.includes(plan)) throw new AdvertisingInputError("広告プランを選択してください。");
      const months = webKind(plan) ? number(item.months, 1, 12) : 1;
      if (!planMonths(plan).includes(months)) throw new AdvertisingInputError("契約期間を選択してください。");
      const start_month = webKind(plan) ? month(item.start_month) : null;
      if (start_month && (start_month < addMonths(jstMonth(), 1) || start_month > addMonths(jstMonth(), 6))) throw new AdvertisingInputError("掲載開始月を選択してください。");
      return { plan, months, start_month };
    });
    if (new Set(selections.map((item) => item.plan)).size !== selections.length) throw new AdvertisingInputError("同じプランは1回ずつ選択してください。");
    const industry = string(body.industry, 40);
    const [pricing, category] = await Promise.all([
      readPricing(), db.from("advertising_categories").select("id").eq("name", industry).eq("enabled", true).limit(1),
    ]);
    if (!checked(category).length) throw new AdvertisingInputError("業種を選択してください。");
    const first = selections[0];
    const estimate = inquiryEstimate(pricing.plans, selections, pricing.follower);
    const planSummary = estimate.items.map((item) => inquiryItemLabel(item) + " ／ " + (item.total === null ? "個別見積もり" : yen(item.total))).join("\n");
    const totalLabel = inquiryTotalLabel(estimate);
    const values = {
      id: inquiry, name: string(body.name, 100), contact: string(body.contact, 80), email: address,
      phone: string(body.phone, 35, false) || null, website: externalUrl(body.website), instagram: externalUrl(body.instagram, true),
      industry, plan_id: first.plan, start_month: first.start_month, months: first.start_month ? first.months : null, message: string(body.message, 2500),
      estimate,
    };
    const token = string(body.token, 2048);
    const verify = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST", redirect: "error", signal: AbortSignal.timeout(4500),
      body: new URLSearchParams({ secret, response: token }),
    });
    const verdict = await verify.json() as { success?: boolean; hostname?: string; action?: string };
    if (!verify.ok || !verdict.success || verdict.hostname !== new URL(requestOrigin(request)).hostname || verdict.action !== "advertising_inquiry") {
      throw new AdvertisingInputError("本人確認をやり直してください。");
    }
    if (!checked(await db.rpc("advertising_rate", { scope_: "inquiry-email", key_: emailFingerprint(address), seconds_: 3600, limit_: 4 }))) {
      return Response.json({ error: "時間をおいて再度送信してください。" }, { status: 429 });
    }
    const fields: [string, unknown][] = [
      ["問い合わせ番号", "[[HP_INQUIRY_NUMBER]]"], ["受付日時", new Intl.DateTimeFormat("ja-JP", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Tokyo" }).format(new Date())],
      ["会社名・店舗名", values.name], ["担当者名", values.contact], ["メールアドレス", address], ["希望プラン・掲載期間", planSummary],
      ["業種", industry],
      ...([["電話番号", values.phone], ["Webサイト", values.website], ["Instagram", values.instagram]] as [string, unknown][]).filter(([, value]) => Boolean(value)),
      ["概算料金", totalLabel], ["基準フォロワー数", values.estimate.follower ?? "対象外・取得待ち"],
      ["問い合わせ内容", values.message],
    ];
    const jobs = [
      { kind: "inquiry-notice", recipient: env.owner, reply_to: address, subject: "【Harmony Palette】広告掲載のお問い合わせ（受付番号 [[HP_INQUIRY_NUMBER]]）", html: mailHtml("広告掲載のお問い合わせ", fields, '<p>管理画面で詳細を確認してください。このメールに返信すると問い合わせ者に返信できます。</p><p><a href="'+escapeHtml(siteUrl("/admin/advertising"))+'">広告管理を開く</a></p>') },
      { kind: "inquiry-receipt", recipient: address, reply_to: env.reply, subject: "【Harmony Palette】広告掲載のお問い合わせを受け付けました（受付番号 [[HP_INQUIRY_NUMBER]]）", html: customerMail("お問い合わせ受付", values.name + "\n" + values.contact + " 様", "このたびは、Harmony Paletteの広告掲載にお問い合わせいただき、ありがとうございます。以下の内容でお問い合わせを受け付けました。", [["受付番号", "[[HP_INQUIRY_NUMBER]]"], ["ご希望のプラン・掲載期間", planSummary], ["概算料金", totalLabel]], { closing: "運営者が内容を確認し、掲載条件やお見積もりについてメールでご連絡いたします。\nこの時点では契約は成立せず、掲載枠も確保されません。\n追加のご相談や内容の変更は、このメールにご返信ください。\nどうぞよろしくお願いいたします。" }) },
    ];
    const received = checked(await db.rpc("advertising_submit", { inquiry: values, emails: jobs }));
    after(async () => { try { await processMail(inquiry); } catch { console.error("Advertising inquiry email deferred to cron."); } });
    return Response.json({ number: received }, { status: 201 });
  } catch (error) {
    if (error instanceof AdvertisingInputError) return Response.json({ error: error.message }, { status: 400 });
    return Response.json({ error: "現在、受付できません。時間をおいて再度お試しください。" }, { status: 503 });
  }
}
