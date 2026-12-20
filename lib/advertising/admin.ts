import "server-only";
import { revalidatePath, revalidateTag } from "next/cache";
import { randomUUID } from "node:crypto";
import { AdvertisingInputError, date, email, externalUrl, id, input, instant, month, number, string, type Input } from "./input";
import { addDays, deadline, includedStoryPosts, inquiryPlanIds, isPlan, jstDay, jstMonth, metricLabels, planMonths, quotePrice, spreadAmount, webKind, type Campaign } from "./model";
import { adDb, advertisingCacheTag, checked, readPricing } from "./repository";
import { issueDocument, parseIssuer, queueDocument } from "./documents";
import { collectMedia, collectProject } from "./media";
import { mailEnvelope, mailHtml, processMail } from "./mail";
import { siteUrl } from "@/lib/site-config";

export async function audit(actor: string, action: string, entityId: string | null) {
  const result = await adDb().from("advertising_audit_logs").insert({ actor, action, entity: action.split("-")[0], entity_id: entityId });
  if (result.error) console.error("Advertising audit write failed.");
}
const optional = (value: unknown, max: number) => string(value, max, false) || null;
const optionalId = (value: unknown) => value ? id(value) : null;
const optionalDate = (value: unknown) => value ? date(value) : null;
const optionalInstant = (value: unknown) => value ? instant(value) : null;
const checkedWrite = (result: { error: { message: string } | null }) => { if (result.error) throw new Error(result.error.message); };

async function createContract(data: Input) {
  const db = adDb();
  const plan = string(data.plan, 40);
  if (!isPlan(plan) || !inquiryPlanIds.includes(plan)) throw new AdvertisingInputError("広告プランを選択してください。");
  const advertiser = id(data.advertiser);
  const start = month(data.start);
  const months = number(data.months, 1, 12);
  if (!planMonths(plan).includes(months)) throw new AdvertisingInputError("契約期間を確認してください。");
  const renewal = optionalId(data.renewal);
  if (renewal) {
    const previous = checked(await db.from("advertising_contracts").select("advertiser_id,ends_at").eq("id", renewal).single());
    if (previous.advertiser_id !== advertiser || Date.parse(previous.ends_at) > Date.parse(start + "T00:00:00+09:00")) throw new AdvertisingInputError("更新元契約と開始月を確認してください。");
  }
  const campaignId = optionalId(data.campaign);
  let campaign: Campaign | undefined;
  if (campaignId) {
    campaign = checked(await db.from("advertising_campaigns").select("*").eq("id", campaignId).single()) as Campaign;
    if ((plan !== "shop" && plan !== "banner") || campaign.plan_id !== plan || !campaign.enabled || campaign.starts_on > jstDay() || campaign.ends_on < jstDay() || (months !== 1 && !campaign.stackable))
      throw new AdvertisingInputError("キャンペーンの適用条件を確認してください。");
  }
  const [{ plans, follower }, setting] = await Promise.all([
    readPricing(), db.from("advertising_settings").select("issuer").eq("id", 1).single(),
  ]);
  const estimate = quotePrice(plans, plan, months, follower, campaign);
  const override = data.web !== "" && data.web != null || data.instagram !== "" && data.instagram != null || data.article !== "" && data.article != null;
  if (override && campaign) throw new AdvertisingInputError("個別金額でキャンペーンを適用する場合は通常プランから見積もってください。");
  if (!estimate && !override) throw new AdvertisingInputError("媒体実績を登録するか、内訳金額を入力してください。");
  const amount = (value: unknown, fallback: number) => value === "" || value == null ? fallback : number(value, 0, 100000000);
  const web = amount(data.web, estimate?.web ?? 0);
  const instagram = amount(data.instagram, estimate?.instagram ?? 0);
  const article = amount(data.article, estimate?.article ?? 0);
  if ((!webKind(plan) && web) || (!(plan.startsWith("ig-") || plan.startsWith("set-")) && instagram) ||
      (!(plan.startsWith("article-") || plan === "set-experience") && article) || web + instagram + article <= 0) {
    throw new AdvertisingInputError("プランに対応する売上内訳を入力してください。");
  }
  const discount = override ? amount(data.discount, 0) : estimate?.discount ?? 0;
  const taxMode = checked(setting).issuer?.taxMode;
  const round = taxMode === "ceil" ? Math.ceil : taxMode === "floor" ? Math.floor : Math.round;
  const articleId = optionalId(data.article_id);
  if (articleId && !plan.startsWith("article-") && plan !== "set-experience") throw new AdvertisingInputError("記事IDはPR記事を含む契約で指定してください。");
  if (articleId) {
    const metadata = checked(await db.from("article_travel_metadata").select("disclosure").eq("article_id", articleId).single());
    if (!(metadata.disclosure as string)?.trim()) throw new AdvertisingInputError("既存の記事編集でPR表記と広告主情報を追加してください。");
  }
  const requestId = id(data.request_id);
  checkedWrite(await db.from("advertising_contracts").upsert({
    id: requestId, advertiser_id: advertiser, plan_id: plan, campaign_id: campaignId, renewal_of: renewal, article_id: articleId,
    start_month: start, months, payment_due: optionalDate(data.payment_due) ?? deadline(start, 25), creative_due: optionalDate(data.creative_due) ?? deadline(start, 25),
    web_amount: web, instagram_amount: instagram, article_amount: article, notes: optional(data.notes, 2000),
    terms_snapshot: { ...estimate, ...(plan.startsWith("ig-") || plan.startsWith("set-") ? { follower: estimate?.follower ?? follower?.count ?? null } : {}),
      web, instagram, article, total: web + instagram + article, monthlyWeb: override ? spreadAmount(web, months) : estimate?.monthlyWeb,
      discount, storyPosts: includedStoryPosts(plan, months), taxRate: 10, taxIncluded: true, taxAmount: taxMode ? round((web + instagram + article) * 10 / 110) : null, campaign, override: Boolean(override), quotedOn: jstDay() },
  }, { onConflict: "id", ignoreDuplicates: true }));
  return requestId;
}

async function editContract(data: Input) {
  const db = adDb();
  const contract = id(data.id);
  const action = string(data.transition, 32, false);
  const values: Input = { stopped: data.stopped === true, update_expected: data.update_expected === true, notes: optional(data.notes, 2000) };
  if (action) {
    if (!["held", "draft", "agreed", "approved", "cancelled"].includes(action)) throw new AdvertisingInputError("契約状態を確認してください。");
    values.state = action;
    values.hold_until = action === "held" ? instant(data.hold_until) : null;
    if (action === "held" && Date.parse(values.hold_until as string) > Date.now() + 30 * 86400000) throw new AdvertisingInputError("仮押さえの期限は30日以内です。");
  }
  if (data.reviewed === true) {
    const row = checked(await db.from("advertising_contracts").select("reviewed_at").eq("id", contract).single());
    values.reviewed_at = row.reviewed_at ?? new Date().toISOString();
  }
  checked(await db.from("advertising_contracts").update(values).eq("id", contract).eq("updated_at", string(data.version, 45)).select("id").single());
  return contract;
}

export const settingsFlags = {
  enabled: "広告事業全体", shop_enabled: "店舗紹介の公開", banner_enabled: "バナーの公開",
  mail_enabled: "自動メール", media_enabled: "媒体実績の自動取得", inquiry_enabled: "問い合わせ受付",
} as const;
export const settingsNumbers = {
  slide_seconds: ["バナー切り替え秒数", 3, 30], instagram_capacity: ["月間Instagram受付上限", 0, 30],
  payment_reminder_day: ["入金リマインド（日）", 1, 24], creative_reminder_day: ["素材リマインド（日）", 1, 24],
  daily_mail_limit: ["日次メール新規送信上限", 1, 100], monthly_mail_limit: ["月次メール新規送信上限", 1, 3000],
  inquiry_retention_days: ["未成約問い合わせの保管日数", 30, 3650],
} as const;

export async function adminAction(actor: string, action: string, data: Input) {
  const db = adDb();
  let target: string | null = null;
  switch (action) {
    case "advertiser-save": {
      target = data.id ? id(data.id) : id(data.request_id);
      checkedWrite(await db.from("advertisers").upsert({
        id: target, name: string(data.name, 100), contact: string(data.contact, 80), email: email(data.email), phone: optional(data.phone, 35),
        website: externalUrl(data.website), instagram: externalUrl(data.instagram, true), address: optional(data.address, 150),
        industry: optional(data.industry, 40), notes: optional(data.notes, 2000),
      }));
      break;
    }
    case "inquiry-convert":
      target = checked(await db.rpc("advertising_convert_inquiry", { inquiry: id(data.id) })) as string;
      break;
    case "inquiry-link": {
      target = id(data.id);
      checked(await db.from("advertising_inquiries").update({ advertiser_id: id(data.advertiser) }).eq("id", target).select("id").single());
      break;
    }
    case "contract-create":
      target = await createContract(data);
      break;
    case "contract-edit":
      target = await editContract(data);
      break;
    case "payment-add": {
      target = id(data.contract);
      const received = date(data.received);
      if (received > jstDay()) throw new AdvertisingInputError("入金日を確認してください。");
      checkedWrite(await db.from("advertising_payments").upsert({
        id: id(data.request_id), contract_id: target, amount: number(data.amount, 1, 100000000), received_on: received, notes: optional(data.notes, 300),
      }, { onConflict: "id", ignoreDuplicates: true }));
      break;
    }
    case "creative-review":
      target = id(data.id);
      checkedWrite(await db.rpc("advertising_approve_creative", { creative: target }));
      break;
    case "creative-stop":
      target = id(data.id);
      checked(await db.from("advertising_creatives").update({ stopped: data.stopped === true }).eq("id", target).select("id").single());
      break;
    case "category-save":
      target = data.id ? id(data.id) : id(data.request_id);
      checkedWrite(await db.from("advertising_categories").upsert({ id: target, name: string(data.name, 40), enabled: data.enabled === true, sort_order: number(data.order, 0, 10000) }));
      break;
    case "placement-save": {
      target = string(data.id, 40);
      checked(await db.from("advertising_placements").update({ enabled: data.enabled === true, show_recruitment: data.show_recruitment === true }).eq("id", target).select("id").single());
      break;
    }
    case "settings-save": {
      const values = Object.fromEntries([
        ...Object.keys(settingsFlags).map((key) => [key, data[key] === true]),
        ...Object.entries(settingsNumbers).map(([key, [, min, max]]) => [key, number(data[key], min, max)]),
      ]);
      checkedWrite(await db.from("advertising_settings").update({ ...values, updated_at: new Date().toISOString() }).eq("id", 1));
      break;
    }
    case "terms-save": {
      const text = optional(data.body, 12000);
      if (data.publish === true && !text) throw new AdvertisingInputError("確認済み規約を入力してください。");
      checkedWrite(await db.from("advertising_settings").update({ terms_body: text, terms_approved_at: data.publish === true ? new Date().toISOString() : null }).eq("id", 1));
      break;
    }
    case "issuer-save":
      checkedWrite(await db.from("advertising_settings").update({ issuer: parseIssuer(data) }).eq("id", 1));
      break;
    case "plan-save": {
      const plan = string(data.id, 40);
      if (!isPlan(plan)) throw new AdvertisingInputError("プランを選択してください。");
      const web = plan === "shop" || plan === "banner";
      const amounts = web || plan.startsWith("article-") ? Object.fromEntries(planMonths(plan).map((duration) => [duration, number(data["p" + duration], 1, 10000000)])) : {};
      const values = { amounts, follower_half_yen: data.follower_half_yen === "" || data.follower_half_yen == null ? null : number(data.follower_half_yen, 1, 100), first_web_amount: data.first_web_amount === "" || data.first_web_amount == null ? null : number(data.first_web_amount, 0, 10000000) };
      checked(await db.from("advertising_plans").update(values).eq("id", plan).select("id").single());
      target = plan;
      break;
    }
    case "campaign-save": {
      target = data.id ? id(data.id) : id(data.request_id);
      const plan = string(data.plan, 12);
      const from = date(data.start);
      const until = date(data.end);
      if (!["shop", "banner"].includes(plan) || until < from) throw new AdvertisingInputError("対象プランとキャンペーン期間を確認してください。");
      const { plans } = await readPricing();
      checkedWrite(await db.from("advertising_campaigns").upsert({
        id: target, plan_id: plan, starts_on: from, ends_on: until, enabled: data.enabled === true, capacity: number(data.capacity, 1, 1000),
        discount: number(data.discount, 1, (plans.find((item) => item.id === plan)?.amounts["1"] ?? 1) - 1),
        new_only: data.new_only === true, first_month_only: data.first_month_only === true, stackable: data.stackable === true,
      }));
      break;
    }
    case "followers-add":
      checkedWrite(await db.from("advertising_follower_snapshots").insert({ count: number(data.count, 0, 100000000), source: "manual", acquired_at: new Date().toISOString() }));
      break;
    case "media-fetch":
      await collectMedia(data.month ? month(data.month) : jstMonth(), true);
      break;
    case "metric-save": {
      const metric = string(data.metric, 24);
      if (!Object.hasOwn(metricLabels, metric)) throw new AdvertisingInputError("指標を選択してください。");
      const period = month(data.month);
      const raw = data.value;
      let value: number | Record<string, number>;
      if (/(age|gender|region)$/.test(metric)) {
        const entries = Object.entries(input(JSON.parse(string(raw, 3000))));
        if (!entries.length || entries.length > 30) throw new AdvertisingInputError("属性データを確認してください。");
        value = Object.fromEntries(entries.map(([key, value]) => [string(key, 60), number(value, 0, 100000000)]));
      } else {
        value = raw === "" || raw == null ? NaN : Number(raw);
        if (!Number.isFinite(value) || value < 0 || value > 1000000000) throw new AdvertisingInputError("実績値を確認してください。");
      }
      const end = new Date(period + "T00:00:00Z"); end.setUTCMonth(end.getUTCMonth() + 1, 0);
      target = checked(await db.from("advertising_media_metrics").insert({
        month: period, metric, value, source: metric.startsWith("ga_") ? "ga4" : metric.startsWith("ig_") ? "instagram" : "search-console",
        method: "manual", period_start: period, period_end: end.toISOString().slice(0, 10), published: true, hidden: data.hidden === true, provisional: data.provisional === true,
      }).select("id").single()).id;
      break;
    }
    case "metric-visibility": {
      const row = checked(await db.from("advertising_media_metrics").select("month,metric,value,source,period_start,period_end,provisional").eq("id", id(data.id)).single());
      target = checked(await db.from("advertising_media_metrics").insert({ ...row, method: "manual", published: true, hidden: data.hidden === true }).select("id").single()).id;
      break;
    }
    case "project-save": {
      const contract = id(data.contract);
      const c = checked(await db.from("advertising_contracts").select("instagram,plan_id").eq("id", contract).single());
      const format = string(data.format, 10);
      if (!c.instagram || !["story", "feed", "reel"].includes(format)) throw new AdvertisingInputError("Instagram契約と投稿形式を確認してください。");
      const posted = optionalInstant(data.posted_at);
      const mediaId = optional(data.media_id, 36);
      if (mediaId && !/^\d+$/.test(mediaId)) throw new AdvertisingInputError("公式の投稿IDを入力してください。");
      const link = externalUrl(data.post_url, true);
      const raw = optional(data.insights, 3000);
      const metrics = raw ? input(JSON.parse(raw)) : {};
      const insights = Object.fromEntries(Object.entries(metrics).map(([key, val]) => {
        if (!["views","reach","likes","comments","saved","shares","link_clicks","navigation","total_interactions"].includes(key)) throw new AdvertisingInputError("指標名を確認してください。");
        return [key, number(val, 0, 1000000000)];
      }));
      if (data.insights_confirmed === true && (!posted || !Object.keys(insights).length)) throw new AdvertisingInputError("投稿日時と確認済みの数値を入力してください。");
      target = checked(await db.from("instagram_pr_projects").upsert({
        contract_id: contract, format, assets_ready: data.assets_ready === true, content_approved: data.content_approved === true,
        shoot_on: optionalDate(data.shoot_on), scheduled_on: optionalDate(data.scheduled_on), posted_at: posted, media_id: mediaId, post_url: link,
        revision_count: number(data.revision_count || 0, 0, 100), insights, insights_confirmed: data.insights_confirmed === true,
        insights_at: Object.keys(insights).length ? new Date().toISOString() : null,
        report_on: optionalDate(data.report_on) ?? (posted ? addDays(jstDay(new Date(posted)), format === "story" ? 1 : 14) : null),
      }, { onConflict: "contract_id,format" }).select("id").single()).id;
      break;
    }
    case "project-fetch":
      target = id(data.id);
      await collectProject(target);
      break;
    case "document-issue":
      if (data.confirm !== true) throw new AdvertisingInputError("発行を確認してください。");
      target = await issueDocument({ contract: id(data.contract), kind: string(data.kind, 20), replaces: optionalId(data.replaces) ?? undefined, correction: optional(data.correction, 350) ?? undefined, requestId: id(data.request_id) });
      break;
    case "document-send":
      if (data.confirm !== true) throw new AdvertisingInputError("送付を確認してください。");
      target = id(data.id);
      await queueDocument(target, email(data.recipient));
      break;
    case "mail-retry": {
      target = id(data.id);
      const job = checked(await db.from("advertising_email_jobs").select("status,first_sent_at,error").eq("id", target).single());
      const definitelyRejected = job.status === "failed" && /^resend_http_4(00|01|02|03|04|13|22)$/.test(job.error ?? "");
      const stillIdempotent = job.first_sent_at && Date.now() - Date.parse(job.first_sent_at) < 22 * 3600000;
      if (data.confirm !== true || !["failed", "uncertain"].includes(job.status) || (!stillIdempotent && !definitelyRejected)) throw new AdvertisingInputError("送信結果とResendの履歴を確認してください。再送できないジョブです。");
      checked(await db.from("advertising_email_jobs").update({
        status: "pending", due_at: new Date().toISOString(), ...(definitelyRejected && !stillIdempotent ? { first_sent_at: null, payload: null, attempts: 0 } : {}),
      }).eq("id", target).eq("status", job.status).select("id").single());
      break;
    }
    case "mail-test": {
      if (data.confirm !== true) throw new AdvertisingInputError("運営者宛てテスト送信を確認してください。");
      const env = mailEnvelope();
      const token = randomUUID();
      target = checked(await db.from("advertising_email_jobs").insert({
        job_key: "owner-test:" + token, kind: "owner-test", recipient: env.owner, reply_to: env.reply,
        subject: "【Harmony Palette】運営者向けテストメール",
        html: mailHtml("テストメール", [["管理画面", siteUrl("/admin/advertising")]]),
      }).select("id").single()).id;
      await processMail();
      break;
    }
    default: throw new AdvertisingInputError("操作を選択してください。");
  }
  await audit(actor, action, target);
  if (["contract-edit", "creative-review", "creative-stop", "placement-save", "settings-save", "category-save"].includes(action)) {
    revalidateTag(advertisingCacheTag);
    revalidatePath("/");
    revalidatePath("/crowd-forecast");
    revalidatePath("/articles/[slug]", "page");
  }
  return target;
}
