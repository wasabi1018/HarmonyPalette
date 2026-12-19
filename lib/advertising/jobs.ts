import "server-only";
import { addDays, addMonths, jstDay, jstMonth, planDetails, positionLabels, quotePrice, shopDescriptionMaxLength, yen, type PlanId, type Placement } from "./model";
import { escapeHtml } from "./input";
import { adDb, checked, readPricing } from "./repository";
import { mailEnvelope, mailHtml, processMail } from "./mail";
import { confirmedBankFields, customerMail, type MailField } from "./mail-template";
import { collectMedia, collectProject } from "./media";
import { reportDates, summarize, type WebReport } from "./schedule";
import { siteUrl } from "@/lib/site-config";

type Contract = {
  id: string; number: number; state: string; stopped: boolean; total: number; paid: number; kind: "shop" | "banner" | null;
  start_month: string; months: number; payment_due: string; creative_due: string; reviewed_at: string | null; approved_at: string | null;
  public_since: string | null; started_at: string; ends_at: string; plan_id: PlanId; advertiser: { email: string; name: string };
};
function verify(error: { error: unknown }) { if (error.error) throw new Error("advertising_write_failed"); }

async function dailyEffect(key: string, kind: string, job: () => Promise<void>) {
  const db = adDb();
  const until = new Date(Date.now() + 120000).toISOString();
  if (!checked(await db.rpc("advertising_claim_job", { key_: key, kind_: kind, until_: until }))) return false;
  try {
    await job();
    verify(await db.from("advertising_job_logs").update({ finished_at: new Date().toISOString(), ok: true }).eq("key", key).eq("finished_at", until));
  } catch (error) {
    verify(await db.from("advertising_job_logs").update({ finished_at: new Date().toISOString(), ok: false, error: "広告処理が失敗しました。" }).eq("key", key).eq("finished_at", until));
    throw error;
  }
  return true;
}

async function queue(contract: Contract | null, kind: string, period: string, recipient: string, subject: string, html: string) {
  verify(await adDb().from("advertising_email_jobs").upsert({
    job_key: kind + ":" + (contract?.id ?? "owner") + ":" + period,
    kind, contract_id: contract?.id ?? null, recipient, subject: "【Harmony Palette】" + subject, html,
  }, { onConflict: "job_key", ignoreDuplicates: true }));
}

function contractFields(c: Contract): MailField[] {
  return [["契約番号", c.number], ["掲載プラン", planDetails[c.plan_id][0]]];
}

function requiredMaterials(c: Contract) {
  const materials: string[] = [];
  if (c.kind === "shop") materials.push("店舗写真（800×600px推奨）、店舗名、紹介文（最大" + shopDescriptionMaxLength + "文字・表示最大3行）、カテゴリ、リンク先URL、任意の特典");
  if (c.kind === "banner") materials.push("完成バナー（1200×400px推奨）とリンク先URL、または写真・店舗名・キャッチコピー・サブコピー・リンク先URL");
  if (!c.kind || c.plan_id.startsWith("set-")) materials.push("Instagramや記事制作について個別に合意した素材");
  return materials.join("\n") + "\n画像形式はJPEG、PNG、WebPです。掲載に必要な利用許諾もご確認ください。";
}

async function paymentBank(c: Contract, fallbackIssuer: unknown) {
  const rows = checked(await adDb().from("advertising_documents").select("snapshot")
    .eq("contract_id", c.id).eq("kind", "invoice").order("number", { ascending: false }).limit(1));
  if (rows.length) return confirmedBankFields(rows[0].snapshot?.issuer);
  return confirmedBankFields(fallbackIssuer);
}

const positionPaths: Record<Placement, string> = {
  "home-schedule": "/", "home-latest": "/", "crowd-calendar": "/crowd-forecast", "article-end": "/articles",
};
async function report(c: Contract, report: WebReport, today: string, price: Awaited<ReturnType<typeof readPricing>>) {
  if (!c.kind || !c.public_since || c.start_month > report.through || Date.parse(c.ends_at) <= Date.parse(report.from + "T00:00:00+09:00") ||
      jstDay(new Date(c.public_since)) > report.through || (report.kind === "first" && c.start_month !== report.month)) return;
  const db = adDb();
  const already = checked(await db.from("advertising_reports").select("id").eq("contract_id", c.id).eq("kind", report.kind).eq("period", report.month).limit(1));
  if (already.length) return;
  const from = report.from;
  const to = report.through;
  const [a, b] = await Promise.all([
    db.from("advertising_daily_stats").select("day,impressions,clicks,placement_id").eq("contract_id", c.id).gte("day", from).lte("day", to).range(0, 999),
    db.from("advertising_delivery_days").select("day,placement_id").eq("contract_id", c.id).gte("day", from).lte("day", to),
  ]);
  const result = summarize(checked(a), checked(b));
  if (result.days === 0) return;
  const label = report.kind === "first" ? "初回簡易レポート" : report.kind === "mid" ? "中間レポート" : "確定レポート";
  const end = addDays(addMonths(c.start_month, c.months), -1);
  const fields: MailField[] = [
    ...contractFields(c), ["集計期間", from + " 〜 " + to], ["契約期間", c.start_month + " 〜 " + end], ["掲載日数", result.days + "日"],
  ];
  const sections: { title: string; fields?: MailField[]; text?: string }[] = [
    { title: "掲載場所別の実績（表示回数／クリック数）", fields: Object.entries(result.byPosition).map(([position, values]) => [positionLabels[position as Placement] ?? position, values.impressions.toLocaleString("ja-JP") + "回／" + values.clicks.toLocaleString("ja-JP") + "回"]) },
  ];
  if (report.kind !== "first") sections.push({ title: "日別実績（表示回数／クリック数）", fields: Object.entries(result.daily).sort(([a], [b]) => a.localeCompare(b)).map(([day, values]) => [day, values.impressions.toLocaleString("ja-JP") + "回／" + values.clicks.toLocaleString("ja-JP") + "回"]) });
  if (report.kind === "final" && c.start_month < report.month) {
    const previous = addMonths(report.month, -1);
    const prev = checked(await db.from("advertising_reports").select("data").eq("contract_id", c.id).eq("kind", "final").eq("period", previous).limit(1))[0]?.data;
    if (prev) sections.push({ title: "前月との比較", fields: [["表示回数の増減", (result.impressions - prev.impressions).toLocaleString("ja-JP") + "回"], ["クリック数の増減", (result.clicks - prev.clicks).toLocaleString("ja-JP") + "回"]] });
  }
  let renewal = false;
  if (report.kind === "mid" && end.slice(0, 7) === report.month.slice(0, 7) && c.state === "approved" && today <= end) {
    renewal = true;
    const next = quotePrice(price.plans, c.kind, 1, price.follower);
    sections.push({ title: "来月以降のご掲載について", fields: [["現在の掲載終了日", end], ["翌月のWeb広告料金", next ? yen(next.total) + "（税込）" : "個別にご案内"], ["更新回答期限", end.slice(0, 7) + "-20"]], text: "契約は自動更新されません。継続をご希望の場合は「更新希望」と契約番号を添えて期限までにこのメールにご返信ください。期間や素材の変更もご相談いただけます。" });
  }
  sections.push({ title: "計測方法", text: "表示回数は、広告の50%以上が1秒以上連続して表示中のタブで見えた場合に、同一ページ表示・同一広告・同一掲載位置につき1回計測します。CTRは広告表示に対するクリックの割合です。" + (result.impressions === 0 ? " 今回の表示回数は0回です。" : "") });
  const intro = report.kind === "first" ? "掲載開始後1週間の広告掲載結果をご報告いたします。" : report.kind === "mid" ? "今月前半の広告掲載結果をご報告いたします。" : "先月の広告掲載結果がまとまりましたので、ご報告いたします。";
  const html = customerMail(label, c.advertiser.name + " 御中", "いつもお世話になっております。Harmony Palette運営です。\n" + intro, fields, {
    metrics: [["表示回数", result.impressions.toLocaleString("ja-JP") + "回"], ["クリック数", result.clicks.toLocaleString("ja-JP") + "回"], ["クリック率（CTR）", result.ctr.toFixed(2) + "%"]],
    sections, closing: (report.kind === "final" && report.through >= end ? "契約期間中のご掲載、誠にありがとうございました。" : "ご掲載いただき、誠にありがとうございます。") + "\nレポートに関するご不明点は、このメールにご返信ください。",
  });
  const { reply } = mailEnvelope();
  verify(await db.rpc("advertising_save_report", {
    contract: c.id, type_: report.kind, period_: report.month, data_: { ...result, renewal, from, to, end },
    mail: { recipient: c.advertiser.email, reply_to: reply, subject: "【Harmony Palette】" + report.month.slice(0, 7) + " " + label + (renewal ? "・更新のご案内" : "") + "（契約番号 " + c.number + "）", html },
  }));
}

async function scheduleWeb(now: Date, settings: { payment_reminder_day: number; creative_reminder_day: number; issuer?: unknown }) {
  const db = adDb();
  const today = jstDay(now);
  const month = jstMonth(now);
  const previous = addMonths(month, -1);
  const next = addMonths(month, 1);
  const contracts = checked(await db.from("advertising_contracts").select("*,advertiser:advertisers(name,email)")
    .gt("ends_at", previous + "T00:00:00+09:00").lte("start_month", next).in("state", ["approved", "agreed", "cancelled"]).limit(300)) as unknown as Contract[];
  const series = reportDates(now);
  const pricing = await readPricing();
  const live = checked(await db.rpc("advertising_live", { positions: ["home-schedule", "home-latest", "crowd-calendar", "article-end"] })) as { placement?: Placement; ad: { id: string } | null }[];
  const ids = live.flatMap((row) => row.ad ? [row.ad.id] : []);
  const published = ids.length ? checked(await db.from("advertising_creatives").select("id,contract_id").in("id", ids)) : [];
  const upcoming = contracts.filter((c) => c.state === "agreed" && !c.stopped).map((c) => c.id);
  const submissions = new Set<string>();
  if (upcoming.length) {
    const [creative, projects] = await Promise.all([
      db.from("advertising_creatives").select("contract_id").in("contract_id", upcoming),
      db.from("instagram_pr_projects").select("contract_id").in("contract_id", upcoming).eq("assets_ready", true),
    ]);
    for (const row of [...checked(creative), ...checked(projects)]) submissions.add(row.contract_id);
  }
  for (const c of contracts) {
    if (c.public_since && c.state === "approved" && c.start_month === month && published.some((row) => row.contract_id === c.id)) {
      const contractAds = new Set(published.filter(row => row.contract_id === c.id).map(row => row.id));
      const placements = [...new Set(live.flatMap(row => row.placement && row.ad && contractAds.has(row.ad.id) ? [row.placement] : []))];
      const fields: MailField[] = [...contractFields(c), ["掲載期間", c.start_month + " 〜 " + addDays(addMonths(c.start_month, c.months), -1)]];
      for (const placement of placements) fields.push([positionLabels[placement], siteUrl(positionPaths[placement])]);
      await queue(c, "started", c.start_month, c.advertiser.email, "広告掲載を開始しました（契約番号 " + c.number + "）", customerMail("広告掲載開始", c.advertiser.name + " 御中", "いつもお世話になっております。Harmony Palette運営です。ご契約いただいた広告の掲載を開始いたしました。", fields, { closing: "掲載期間中は、表示回数・クリック数などを集計し、定期的にメールでご報告いたします。\nこのたびのご掲載、誠にありがとうございます。ご不明点はこのメールにご返信ください。" }));
    }
    if (c.state === "agreed" && !c.stopped) {
      const reminders: [string, string, string, number, boolean][] = [
        ["payment-reminder", "入金のご案内", c.payment_due, settings.payment_reminder_day, c.paid < c.total],
        ["creative-reminder", "広告素材提出のご案内", c.creative_due, settings.creative_reminder_day, !c.reviewed_at && !submissions.has(c.id)],
      ];
      for (const [kind, label, due, day, pending] of reminders) {
        if (!pending || today >= due || today.slice(0, 7) !== due.slice(0, 7) || Number(today.slice(-2)) < day) continue;
        if (kind === "payment-reminder") {
          const bank = await paymentBank(c, settings.issuer);
          if (!bank) {
            await queue(null, "payment-review", c.id + ":" + due, mailEnvelope().owner, "要確認・入金案内の振込先（契約番号 " + c.number + "）", mailHtml("入金案内の振込先確認", [...contractFields(c), ["お支払い期限", due]], '<p>振込先が未確認です。広告管理画面で発行済み請求書と発行者情報を確認してください。</p><a href="' + escapeHtml(siteUrl("/admin/advertising")) + '">広告管理を開く</a>'));
            continue;
          }
          await queue(c, kind, due, c.advertiser.email, "広告掲載料金のお支払い期限のご案内（契約番号 " + c.number + "）", customerMail(label, c.advertiser.name + " 御中", "このたびは、Harmony Paletteの広告掲載をお申し込みいただき、ありがとうございます。掲載に向けたお支払い期限をご案内いたします。", [...contractFields(c), ["お支払い期限", due], ["お支払い予定額", yen(c.total - c.paid) + "（税込）"]], { sections: [{ title: "お振込先", fields: bank, text: "上記口座へ期限までにお振り込みをお願いいたします。振込手数料は広告主様のご負担となります。" }], closing: "ご入金済みの場合は、行き違いのご案内となりますのでご容赦ください。お手続きに関するご不明点は、このメールにてご相談ください。" }));
        } else {
          await queue(c, kind, due, c.advertiser.email, "広告素材のご提出期限のご案内（契約番号 " + c.number + "）", customerMail(label, c.advertiser.name + " 御中", "広告掲載に向けた素材のご提出期限が近づいております。", [...contractFields(c), ["ご提出期限", due]], { sections: [{ title: "必要な素材", text: requiredMaterials(c) + "\nこのメールへの返信で素材をお送りください。" }], closing: "素材をご提出済みの場合は、行き違いのご案内となりますのでご容赦ください。画像制作やご準備についてお困りのことがありましたら、お気軽にご相談ください。" }));
        }
      }
    }
    for (const period of series) await report(c, period, today, pricing);
  }
}

async function scheduleInstagram(now: Date, sendMail: boolean, pullMetrics: boolean) {
  const db = adDb();
  const rows = checked(await db.from("instagram_pr_projects").select("*, contract:advertising_contracts(*,advertiser:advertisers(name,email))")
    .not("posted_at", "is", null).gte("posted_at", new Date(+now - 45 * 86400000).toISOString()).limit(100));
  for (const project of rows) {
    const c = project.contract as Contract;
    if (c.state !== "approved" || c.stopped || !project.content_approved) continue;
    const today = jstDay(now);
    const hours = (+now - Date.parse(project.posted_at)) / 3600000;
    const story = project.format === "story";
    if (pullMetrics && !project.insights_confirmed && project.media_id && process.env.AD_INSTAGRAM_ACCOUNT_ID &&
        (story ? hours >= 22 && hours <= 48 : project.report_on && today >= project.report_on)) {
      await dailyEffect("instagram-project-pull:" + project.id + ":" + today + (story ? ":" + now.getUTCHours() : ""), "instagram-project-pull", () => collectProject(project.id, fetch, true, !story || hours >= 23));
    }
    if (!sendMail || !project.report_on || project.report_on > today || (story && hours < 24)) continue;
    const actual = project.insights_confirmed ? project : checked(await db.from("instagram_pr_projects").select("insights,insights_at,insights_confirmed").eq("id", project.id).single());
    const availableInsights = Object.entries(actual.insights ?? {}).filter(([, value]) => value !== null && value !== undefined && value !== "");
    if (!actual.insights_confirmed || !availableInsights.length) {
      if (story && hours < 27) continue;
      if (sendMail) await queue(null, "instagram-review", project.id, mailEnvelope().owner, "要確認・Instagram PRレポート（契約番号 " + c.number + "）", mailHtml("Instagram PR結果の確認", [...contractFields(c), ["広告主", c.advertiser.name], ["投稿形式", project.format], ["投稿URL", project.post_url || "未登録"], ["報告予定日", project.report_on]], '<p>報告する実績が未確認です。広告管理画面からインサイトを確認または入力してください。</p><a href="' + escapeHtml(siteUrl("/admin/advertising")) + '">広告管理を開く</a>'));
      continue;
    }
    const labels: Record<string, string> = { views:"閲覧数", reach:"リーチ", likes:"いいね", comments:"コメント", saved:"保存", shares:"シェア", link_clicks:"リンククリック", navigation:"ナビゲーション", total_interactions:"インタラクション" };
    const fields: MailField[] = [...contractFields(c), ["投稿形式", project.format], ...(project.post_url ? [["投稿URL", project.post_url] as MailField] : []),
      ["投稿・掲載日", jstDay(new Date(project.posted_at))],
      ["取得日時", actual.insights_at ? new Intl.DateTimeFormat("ja-JP", { timeZone: "Asia/Tokyo", dateStyle: "medium", timeStyle: "short" }).format(new Date(actual.insights_at)) : "確認時点"],
    ];
    const insights: MailField[] = availableInsights.map(([metric, value]) => [labels[metric] ?? metric, value]);
    const { reply } = mailEnvelope();
    verify(await db.rpc("advertising_save_report", { contract: c.id, type_: "instagram-" + project.format, period_: project.report_on, data_: actual.insights,
      mail: { recipient: c.advertiser.email, reply_to: reply, subject: "【Harmony Palette】Instagram PRの掲載結果をご報告します（契約番号 " + c.number + "）", html: customerMail("Instagram PRレポート", c.advertiser.name + " 御中", "このたびはHarmony PaletteのInstagram PRをご利用いただき、ありがとうございました。投稿の掲載結果をご報告いたします。", fields, { sections: [{ title: "確認済みのインサイト", fields: insights }], closing: "今回のPRが、お店やサービスの魅力を知っていただく機会になりましたら幸いです。今後のPRについてのご相談は、このメールにご返信ください。" }) } }));
  }
}

async function notifyErrors(now: Date, limits: { daily_mail_limit: number; monthly_mail_limit: number }) {
  const db = adDb();
  const since = new Date(+now - 3 * 86400000).toISOString();
  const utcMonth = now.toISOString().slice(0, 7) + "-01";
  const utcDay = now.toISOString().slice(0, 10);
  const [jobs, mail, daily, monthly] = await Promise.all([
    db.from("advertising_job_logs").select("kind").eq("ok", false).gte("started_at", since).limit(80),
    db.from("advertising_email_jobs").select("id").in("status", ["failed", "uncertain"]).neq("kind", "operator-error").gte("first_sent_at", since).limit(80),
    db.from("advertising_email_jobs").select("id", { count: "exact", head: true }).gte("first_sent_at", utcDay + "T00:00:00Z"),
    db.from("advertising_email_jobs").select("id", { count: "exact", head: true }).gte("first_sent_at", utcMonth + "T00:00:00Z"),
  ]);
  const dailyUsed = daily.count ?? 0;
  const monthlyUsed = monthly.count ?? 0;
  if (checked(jobs).length < 2 && !checked(mail).length && dailyUsed < limits.daily_mail_limit * .8 && monthlyUsed < limits.monthly_mail_limit * .8) return;
  await queue(null, "operator-error", jstDay(now), mailEnvelope().owner, "広告事業の処理状況をご確認ください", mailHtml("広告事業のエラー通知",
    [["API・定期処理", checked(jobs).length], ["メールの失敗", checked(mail).length], ["日次送信枠", dailyUsed + "／" + limits.daily_mail_limit],
      ["月次送信枠", monthlyUsed + "／" + limits.monthly_mail_limit]], '<p>広告管理画面の「メール・エラー」で対象処理と再試行状況をご確認ください。</p><a href="' + escapeHtml(siteUrl("/admin/advertising")) + '">広告管理を開く</a>'));
}

export async function runAdvertisingCron(now = new Date()) {
  const db = adDb();
  const settings = checked(await db.from("advertising_settings").select("enabled,mail_enabled,media_enabled,payment_reminder_day,creative_reminder_day,daily_mail_limit,monthly_mail_limit,issuer").eq("id", 1).single());
  const hour = now.toISOString().slice(0, 13);
  const day = jstDay(now);
  return dailyEffect("hour:" + hour, "hour", async () => {
    const hourJst = (now.getUTCHours() + 9) % 24;
    if (hourJst >= 1) await dailyEffect("cleanup:" + day, "cleanup", async () => verify(await db.rpc("advertising_cleanup")));
    if (!settings.enabled) return;
    verify(await db.rpc("advertising_observe_live"));
    const ownerMail = settings.mail_enabled && Boolean(process.env.RESEND_API_KEY && process.env.AD_CONTACT_EMAIL && process.env.AD_FROM_EMAIL);
    const work: Promise<unknown>[] = [];
    if (settings.media_enabled && hourJst >= 9) {
      const date = Number(day.slice(-2));
      const target = date <= 7 ? addMonths(jstMonth(now), -1) : jstMonth(now);
      work.push(dailyEffect("media:" + day, "media", () => collectMedia(target)));
    }
    if (ownerMail) work.push(dailyEffect("reports:" + day + ":" + (hourJst >= 6 ? "day" : "night"), "reports", () => scheduleWeb(now, settings)));
    if (settings.media_enabled || ownerMail) work.push(scheduleInstagram(now, ownerMail, settings.media_enabled));
    const settled = await Promise.allSettled(work);
    if (ownerMail) {
      await notifyErrors(now, settings);
      await processMail();
    }
    if (settled.some((item) => item.status === "rejected")) throw new Error("scheduled_task_failed");
  });
}
