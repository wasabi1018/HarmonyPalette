import "server-only";
import { addDays, addMonths, jstDay, jstMonth, planDetails, positionLabels, quotePrice, yen, type PlanId, type Placement } from "./model";
import { escapeHtml } from "./input";
import { adDb, checked, readPricing } from "./repository";
import { mailEnvelope, mailHtml, processMail } from "./mail";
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
  const fields: [string, unknown][] = [
    ["広告主", c.advertiser.name], ["契約番号", c.number], ["集計期間", from + " 〜 " + to], ["契約期間", c.start_month + " 〜 " + end],
    ["掲載日数", result.days], ["表示回数", result.impressions], ["クリック数", result.clicks], ["CTR", result.ctr.toFixed(2) + "%"],
    ["掲載位置別（表示／クリック）", Object.entries(result.byPosition).map(([position, values]) => positionLabels[position as Placement] + " " + values.impressions + "／" + values.clicks).join("\n")],
  ];
  if (report.kind !== "first") fields.push(["日別（表示／クリック）", Object.entries(result.daily).sort(([a], [b]) => a.localeCompare(b)).map(([day, values]) => day + " " + values.impressions + "／" + values.clicks).join("\n")]);
  if (report.kind === "final" && c.start_month < report.month) {
    const previous = addMonths(report.month, -1);
    const prev = checked(await db.from("advertising_reports").select("data").eq("contract_id", c.id).eq("kind", "final").eq("period", previous).limit(1))[0]?.data;
    if (prev) fields.push(["前月比", "表示 " + (result.impressions - prev.impressions) + " ／ クリック " + (result.clicks - prev.clicks)]);
  }
  let renewal = false;
  if (report.kind === "mid" && end.slice(0, 7) === report.month.slice(0, 7) && c.state === "approved" && today <= end) {
    renewal = true;
    const next = quotePrice(price.plans, c.kind, 1, price.follower);
    fields.push(["更新のご案内", (next ? "翌月のWeb広告月額 " + yen(next.total) + "（税込）。" : "") + "ご希望の場合は契約番号 " + c.number + "を添え、" + end.slice(0, 7) + "-20までにこのメールにご返信ください。"]);
  }
  const { reply } = mailEnvelope();
  verify(await db.rpc("advertising_save_report", {
    contract: c.id, type_: report.kind, period_: report.month, data_: { ...result, renewal, from, to, end },
    mail: { recipient: c.advertiser.email, reply_to: reply, subject: "【Harmony Palette】" + label + (renewal ? "・更新のご案内" : ""), html: mailHtml(label, fields) },
  }));
}

async function scheduleWeb(now: Date, settings: { payment_reminder_day: number; creative_reminder_day: number }) {
  const db = adDb();
  const today = jstDay(now);
  const month = jstMonth(now);
  const previous = addMonths(month, -1);
  const next = addMonths(month, 1);
  const contracts = checked(await db.from("advertising_contracts").select("*,advertiser:advertisers(name,email)")
    .gt("ends_at", previous + "T00:00:00+09:00").lte("start_month", next).in("state", ["approved", "agreed", "cancelled"]).limit(300)) as unknown as Contract[];
  const series = reportDates(now);
  const pricing = await readPricing();
  const live = checked(await db.rpc("advertising_live", { positions: ["home-schedule", "home-latest", "crowd-calendar", "article-end"] })) as { ad: { id: string } | null }[];
  const ids = live.flatMap((row) => row.ad ? [row.ad.id] : []);
  const published = ids.length ? checked(await db.from("advertising_creatives").select("contract_id").in("id", ids)) : [];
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
      await queue(c, "started", c.start_month, c.advertiser.email, "広告掲載開始", mailHtml("広告掲載開始", [["広告主", c.advertiser.name], ["契約番号", c.number], ["プラン", planDetails[c.plan_id][0]], ["契約開始日", c.start_month]]));
    }
    if (c.state === "agreed" && !c.stopped) {
      const reminders: [string, string, string, number, boolean][] = [
        ["payment-reminder", "入金のご案内", c.payment_due, settings.payment_reminder_day, c.paid < c.total],
        ["creative-reminder", "広告素材提出のご案内", c.creative_due, settings.creative_reminder_day, !c.reviewed_at && !submissions.has(c.id)],
      ];
      for (const [kind, label, due, day, pending] of reminders) {
        if (!pending || today >= due || today.slice(0, 7) !== due.slice(0, 7) || Number(today.slice(-2)) < day) continue;
        await queue(c, kind, due, c.advertiser.email, label, mailHtml(label, [["契約番号", c.number], ["期限", due], ["ご案内", "本メールと行き違いの場合はご容赦ください。"]]));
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
    if (!actual.insights_confirmed || !Object.keys(actual.insights).length) {
      if (story && hours < 27) continue;
      if (sendMail) await queue(null, "instagram-review", project.id, mailEnvelope().owner, "Instagram PR結果の確認", mailHtml("Instagram PR結果の確認", [["契約番号", c.number], ["投稿形式", project.format]], '<a href="' + escapeHtml(siteUrl("/admin/advertising")) + '">広告管理を開く</a>'));
      continue;
    }
    const labels: Record<string, string> = { views:"閲覧数", reach:"リーチ", likes:"いいね", comments:"コメント", saved:"保存", shares:"シェア", link_clicks:"リンククリック", navigation:"ナビゲーション", total_interactions:"インタラクション" };
    const fields: [string, unknown][] = [["契約番号", c.number], ["投稿", project.post_url || project.format],
      ["取得日時", actual.insights_at ? new Intl.DateTimeFormat("ja-JP", { timeZone: "Asia/Tokyo", dateStyle: "medium", timeStyle: "short" }).format(new Date(actual.insights_at)) : "確認時点"],
      ...Object.entries(actual.insights).map(([metric, value]): [string, unknown] => [labels[metric] ?? metric, value])];
    const { reply } = mailEnvelope();
    verify(await db.rpc("advertising_save_report", { contract: c.id, type_: "instagram-" + project.format, period_: project.report_on, data_: actual.insights,
      mail: { recipient: c.advertiser.email, reply_to: reply, subject: "【Harmony Palette】Instagram PRレポート", html: mailHtml("Instagram PRレポート", fields) } }));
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
  await queue(null, "operator-error", jstDay(now), mailEnvelope().owner, "広告事業のエラー通知", mailHtml("広告事業のエラー通知",
    [["API・定期処理", checked(jobs).length], ["メールの失敗", checked(mail).length], ["日次送信枠", dailyUsed + "／" + limits.daily_mail_limit],
      ["月次送信枠", monthlyUsed + "／" + limits.monthly_mail_limit]], '<a href="' + escapeHtml(siteUrl("/admin/advertising")) + '">広告管理を開く</a>'));
}

export async function runAdvertisingCron(now = new Date()) {
  const db = adDb();
  const settings = checked(await db.from("advertising_settings").select("enabled,mail_enabled,media_enabled,payment_reminder_day,creative_reminder_day,daily_mail_limit,monthly_mail_limit").eq("id", 1).single());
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
