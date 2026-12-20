import type { Metadata } from "next";
import Link from "next/link";
import { AdminAdForm, CreativeUpload } from "@/components/advertising/admin-form";
import { AdminOperationsGuide } from "@/components/advertising/admin-operations-guide";
import { inquiryItemLabel, inquiryPlanIds, inquiryTotalLabel, type InquiryEstimateItem } from "@/lib/advertising/model";
import { Flag, LargeField, Panel, SelectField, TextField } from "@/components/advertising/admin-fields";
import { SponsorSlot } from "@/components/advertising/sponsor-slots";
import { settingsFlags, settingsNumbers } from "@/lib/advertising/admin";
import { documentNames } from "@/lib/advertising/documents";
import { addMonths, jstDay, jstMonth, metricLabels, planDetails, planMonths, positionLabels, spreadAmount, yen, type Campaign, type Creative, type Follower, type MediaMetric, type Placement, type PlanId } from "@/lib/advertising/model";
import { adDb, checked, readAvailability, readPricing } from "@/lib/advertising/repository";

export const metadata: Metadata = { title: "広告事業" };
const grid = "sm:grid-cols-2";
const tabs = [["dashboard", "売上・空き枠"], ["guide", "運用ガイド"], ["inquiries", "問い合わせ・広告主"], ["contracts", "契約・入金・素材"], ["projects", "Instagram PR"], ["documents", "書類"], ["media", "媒体実績"], ["mail", "メール・エラー"], ["settings", "設定"]] as const;
const states: Record<string, string> = { draft: "見積もり中", held: "仮押さえ", agreed: "合意済み", approved: "承認済み", cancelled: "キャンセル" };
const formats = [["story", "ストーリーズ"], ["feed", "フィード"], ["reel", "リール"]] as const;
const plans = (Object.entries(planDetails) as [PlanId, typeof planDetails[PlanId]][]).map(([key, detail]) => [key, detail[0]] as const);
const contractPlans = new Map(plans);
const contractLabel = (item: { number: number; plan_id: PlanId; start_month: string }) => "#" + item.number + " " + contractPlans.get(item.plan_id) + " " + item.start_month.slice(0, 7);
type ContractRow = {
  id: string; number: number; advertiser_id: string; plan_id: PlanId; start_month: string; ends_at: string; months: number;
  state: string; paid: number; total: number; kind: string | null; web_amount: number; instagram_amount: number; article_amount: number;
  payment_due: string; creative_due: string; hold_until: string | null; updated_at: string; approved_at: string | null;
  reviewed_at: string | null; stopped: boolean; update_expected: boolean; notes: string | null; terms_snapshot: { discount?: number; follower?: number | null; monthlyWeb?: number[]; storyPosts?: number };
};
type Advertiser = { id: string; name: string; contact: string; email: string; phone: string | null; website: string | null; instagram: string | null; address: string | null; industry: string | null; notes: string | null };
type Project = { id: string; contract_id: string; format: string; assets_ready: boolean; content_approved: boolean; shoot_on: string | null; scheduled_on: string | null; posted_at: string | null; post_url: string | null; media_id: string | null; revision_count: number; report_on: string | null; insights: object; insights_confirmed: boolean };
type Asset = { id: string; contract_id: string; mode: Creative["mode"]; name: string; description: string; subcopy: string; offer: string; alt: string; credit: string; color: string; category: { name: string } | null; status: string; licensed: boolean; stopped: boolean; starts_at: string | null; ends_at: string | null };
const root = "/admin/advertising";
type Tables = {
  advertisers: Advertiser;
  advertising_contracts: ContractRow;
  advertising_creatives: Asset;
  advertising_inquiries: { id: string; advertiser_id: string | null; number: number; name: string; contact: string; email: string; phone: string | null; plan_id: PlanId; industry: string; start_month: string | null; months: number | null; estimate: { total?: number | null; subtotal?: number; items?: InquiryEstimateItem[] }; message: string; created_at: string };
  advertising_payments: { id: string; contract_id: string; received_on: string; amount: number; notes: string | null };
  advertising_campaigns: Campaign;
  advertising_categories: { id: string; name: string; sort_order: number; enabled: boolean };
  advertising_reports: { id: string; contract_id: string; kind: string; period: string; data: unknown };
  advertising_documents: { id: string; number: number; kind: keyof typeof documentNames; replaces: string | null; correction: string | null; issued_at: string; snapshot: { advertiser: { name: string; email: string }; total: number } };
  advertising_follower_snapshots: Follower & { id: string };
  advertising_media_metrics: MediaMetric;
  advertising_placements: { id: Placement; kind: "shop" | "banner"; enabled: boolean; show_recruitment: boolean };
  advertising_email_jobs: { id: string; kind: string; recipient: string; status: string; sent_at: string | null; attempts: number; error: string | null; message_id: string | null; contract_id: string | null; due_at: string };
  advertising_email_logs: { id: number; job_id: string; created_at: string; outcome: string; code: string | null };
  advertising_job_logs: { key: string; kind: string; started_at: string; ok: boolean | null; error: string | null };
  advertising_audit_logs: { id: number; actor: string | null; action: string; entity_id: string | null; created_at: string };
  instagram_pr_projects: Project;
};
const dbList = async <T extends keyof Tables>(table: T, select = "*", order = "created_at") =>
  checked(await adDb().from(table).select(select).order(order, { ascending: false }).limit(150)) as unknown as Tables[T][];
const hidden = (name: string, value: string) => <input type="hidden" name={name} value={value} />;

function AdvertiserFields({ advertiser }: { advertiser?: Advertiser }) {
  return <>
    {advertiser && hidden("id", advertiser.id)}
    <TextField name="name" label="会社・店舗名" value={advertiser?.name} required max={100} />
    <TextField name="contact" label="担当者" value={advertiser?.contact} required max={80} />
    <TextField name="email" label="メールアドレス" type="email" value={advertiser?.email} required />
    <TextField name="phone" label="電話番号" type="tel" value={advertiser?.phone} />
    <TextField name="website" label="Webサイト" type="url" value={advertiser?.website} />
    <TextField name="instagram" label="Instagram" type="url" value={advertiser?.instagram} />
    <TextField name="industry" label="業種" value={advertiser?.industry} />
    <TextField name="address" label="住所" value={advertiser?.address} />
    <LargeField name="notes" label="メモ" value={advertiser?.notes} />
  </>;
}

async function Dashboard() {
  const db = adDb();
  const current = jstMonth();
  const next = addMonths(current, 1);
  const [raw, availability, live, payments, mail, jobs] = await Promise.all([
    db.from("advertising_contracts").select("*").in("state", ["agreed", "approved"]).lt("start_month", addMonths(next, 1)).gt("ends_at", addMonths(current, -5) + "T00:00:00+09:00").limit(500),
    readAvailability(current, 7), db.rpc("advertising_live", { positions: ["home-schedule","home-latest","crowd-calendar","article-end"] }),
    db.from("advertising_payments").select("amount").gte("received_on", current).lt("received_on", next),
    db.from("advertising_email_jobs").select("id", { count: "exact", head: true }).in("status", ["failed","uncertain"]),
    db.from("advertising_job_logs").select("id:key", { count: "exact", head: true }).eq("ok", false),
  ]);
  const contracts = checked(raw) as ContractRow[];
  const sales = (month: string) => contracts.reduce((result, c) => {
    if (month < c.start_month || month >= addMonths(c.start_month, c.months)) return result;
    const allocation = c.terms_snapshot.monthlyWeb ?? spreadAmount(c.web_amount, c.months);
    const index = allocation.findIndex((_, index) => addMonths(c.start_month, index) === month);
    result.web += allocation[index] ?? 0;
    if (month === c.start_month) { result.instagram += c.instagram_amount; result.article += c.article_amount; }
    return result;
  }, { web: 0, instagram: 0, article: 0 });
  const data = sales(current);
  const sum = (value: typeof data) => value.web + value.instagram + value.article;
  const chart = Array.from({ length: 6 }, (_, index) => ({ month: addMonths(current, index - 5), value: sum(sales(addMonths(current, index - 5))) }));
  const max = Math.max(1, ...chart.map((row) => row.value));
  const items: [string, string | number][] = [
    ["今月のWeb広告売上", yen(data.web)], ["今月のInstagram PR売上", yen(data.instagram)],
    ["今月のWeb PR記事売上", yen(data.article)], ["今月の合計売上", yen(sum(data))], ["今月の実入金額", yen(checked(payments).reduce((n, row) => n + row.amount, 0))],
    ["表示対象契約の未入金残高", yen(contracts.reduce((total, row) => total + row.total - row.paid, 0))], ["翌月確定売上", yen(sum(sales(next)))],
    ["掲載中スポンサー数", new Set((checked(live) as { ad: { id: string } | null }[]).flatMap(({ ad }) => ad ? [ad.id] : [])).size],
    ["今月で終了する契約", contracts.filter((row) => addMonths(row.start_month, row.months) === next).length],
    ["審査・素材確認待ち", contracts.filter((row) => row.state === "agreed" && !row.reviewed_at).length],
    ["メール送信エラー", mail.count ?? "取得不可"], ["API・定期処理エラー", jobs.count ?? "取得不可"],
  ];
  return <>
    <p className="text-sm">売上は合意済み契約の内訳です。Web分は掲載月へ配分し、制作分は契約の実施予定月へ計上します。</p>
    <dl className="grid grid-cols-2 gap-2 md:grid-cols-3 xl:grid-cols-4">{items.map(([title, value]) => <div key={title} className="rounded-xl border border-pink/15 bg-white p-3"><dt className="text-xs font-bold">{title}</dt><dd className="text-lg font-black tabular-nums">{value}</dd></div>)}</dl>
    <Panel title="月別売上" open>{chart.map((row) => <div key={row.month} className="grid grid-cols-[4rem_1fr_6rem] items-center gap-2 text-sm"><span>{row.month.slice(0, 7)}</span><span aria-hidden className="h-3 rounded-full bg-[#fff0f5]"><span className="block h-full rounded-full bg-[#a43a63]" style={{ width: row.value / max * 100 + "%" }} /></span><span className="text-right">{yen(row.value)}</span></div>)}</Panel>
    <Panel title="広告枠の残数（今月〜6か月先）" open>{availability.map((row) => <p key={row.month} className="text-sm">{row.month.slice(0, 7)}　店舗 {row.shop}／6・バナー {row.banner}／3</p>)}</Panel>
  </>;
}

async function Inquiries() {
  const [inquiries, advertisers, contracts, payments] = await Promise.all([
    dbList("advertising_inquiries"), dbList("advertisers"), dbList("advertising_contracts"), dbList("advertising_payments"),
  ]);
  const people = advertisers;
  const options = people.map((item) => [item.id, item.name] as const);
  return <>
    <h2 className="text-lg font-black">問い合わせ</h2>
    {inquiries.length === 0 && <p className="text-sm">問い合わせはありません。</p>}
    {inquiries.map((item) => <Panel key={item.id} title={"#" + item.number + " " + item.name + " ／ " + (item.estimate?.items?.length ? item.estimate.items.length + "プラン" : contractPlans.get(item.plan_id as PlanId))}>
      <p className="break-words text-sm">{jstDay(new Date(item.created_at))} ／ {item.contact} ／ {item.email} {item.phone}</p>
      {item.estimate?.items?.length ? <div className="space-y-1 text-sm"><p>{item.industry}</p><ul>{item.estimate.items.map((selection) => <li key={selection.plan}>{inquiryItemLabel(selection)} ／ {selection.total === null ? "個別見積もり" : yen(selection.total)}</li>)}</ul><p className="font-bold">概算合計 {inquiryTotalLabel(item.estimate)}</p></div> : <p className="text-sm">{item.industry} ／ {item.start_month ?? "日程個別調整"} {item.months ? item.months + "か月" : ""} ／ {item.estimate?.total != null ? yen(item.estimate.total) : "個別見積もり"}</p>}
      <p className="whitespace-pre-wrap break-words text-sm">{item.message}</p>
      {item.email && <a className="text-sm font-bold underline" href={"mailto:" + encodeURIComponent(item.email)}>メールで返信</a>}
      {item.advertiser_id ? <p className="text-sm">広告主に紐付け済み</p> : item.email && <>
        <AdminAdForm action="inquiry-convert" label="新しい広告主に登録">{hidden("id", item.id)}</AdminAdForm>
        <AdminAdForm action="inquiry-link" label="既存広告主に紐付け">{hidden("id", item.id)}<SelectField name="advertiser" label="広告主" options={options} empty="選択してください" required /></AdminAdForm>
      </>}
    </Panel>)}
    <h2 className="text-lg font-black">広告主台帳</h2>
    <Panel title="広告主を追加"><AdminAdForm action="advertiser-save" className={grid}><AdvertiserFields /></AdminAdForm></Panel>
    {people.map((person) => <Panel key={person.id} title={person.name}>
      <p className="break-all text-xs">ID {person.id}</p>
      <AdminAdForm action="advertiser-save" className={grid}><AdvertiserFields advertiser={person} /></AdminAdForm>
      <p className="text-sm">問い合わせ {inquiries.filter((item) => item.advertiser_id === person.id).map((item) => "#" + item.number).join("、") || "なし"}</p>
      <ul className="text-sm">{contracts.filter((item) => item.advertiser_id === person.id).map((item) => (
        <li key={item.id}>{contractLabel(item)}・{states[item.state]}・入金 {payments.filter((payment) => payment.contract_id === item.id).map((payment) => payment.received_on + " " + yen(payment.amount)).join("、") || "なし"}</li>
      ))}</ul>
    </Panel>)}
  </>;
}

function ShowCreative({ asset }: { asset: Asset }) {
  const ad: Creative = { id: asset.id, mode: asset.mode, name: asset.name, description: asset.description, subcopy: asset.subcopy, offer: asset.offer, alt: asset.alt, credit: asset.credit, color: asset.color, category: asset.category?.name ?? null, href: "", image: "/api/advertising/images/" + asset.id + "?preview=1" };
  return <Panel title={asset.name + " ／ " + ({ draft: "下書き", approved: "審査済み", archived: "過去の素材" }[asset.status] || asset.status)}>
    <p className="text-sm">提供元 {asset.credit || "未入力"} ／ 利用許諾 {asset.licensed ? "確認済み" : "未確認"} ／ {asset.stopped ? "停止中" : "停止なし"}</p>
    {asset.starts_at && <p className="text-sm">適用開始 {asset.starts_at}</p>}
    {asset.ends_at && <p className="text-sm">適用終了 {asset.ends_at}</p>}
    <div className="max-w-[360px]"><SponsorSlot ads={[ad]} placement={ad.mode === "shop" ? "home-schedule" : "home-latest"} preview /></div>
    <SponsorSlot ads={[ad]} placement={ad.mode === "shop" ? "home-schedule" : "home-latest"} preview />
    {asset.status === "draft" && asset.licensed && <AdminAdForm action="creative-review" label="審査承認・既存素材と交代">{hidden("id", asset.id)}</AdminAdForm>}
    {asset.status === "approved" && <AdminAdForm action="creative-stop" label="停止設定を保存">{hidden("id", asset.id)}<Flag name="stopped" label="この広告素材を停止" value={asset.stopped} /></AdminAdForm>}
  </Panel>;
}

async function Contracts() {
  const db = adDb();
  const [raw, advertisers, assets, payments, campaigns, categories, reports] = await Promise.all([
    dbList("advertising_contracts"), dbList("advertisers"), dbList("advertising_creatives", "*,category:advertising_categories(name)"),
    dbList("advertising_payments"), dbList("advertising_campaigns", "*", "starts_on"),
    db.from("advertising_categories").select("id,name").eq("enabled", true).order("sort_order"), dbList("advertising_reports"),
  ]);
  const rows = raw;
  const today = jstDay();
  return <>
    <Panel title="見積もり・契約を新規登録" open>
      <AdminAdForm action="contract-create" label="見積もり中の契約を登録" className={grid}>
        <SelectField name="advertiser" label="広告主" required empty="選択してください" options={advertisers.map((item) => [item.id, item.name])} />
        <SelectField name="plan" label="プラン" required value="shop" options={plans.filter(([key]) => inquiryPlanIds.includes(key))} />
        <TextField name="start" type="month" label="掲載・実施開始月" required value={addMonths(jstMonth(), 1).slice(0, 7)} />
        <SelectField name="months" label="契約期間" value={1} options={[[1,"1か月"],[3,"3か月"],[6,"6か月"],[12,"12か月"]]} />
        <SelectField name="renewal" label="更新元契約" empty="新規" options={rows.map((item) => [item.id, contractLabel(item)])} />
        <SelectField name="campaign" label="キャンペーン" empty="適用なし" options={campaigns.filter((item) => item.enabled && item.starts_on <= today && item.ends_on >= today).map((item) => [item.id, contractPlans.get(item.plan_id as PlanId) + " " + yen(item.discount) + "割引"])} />
        <TextField name="payment_due" type="date" label="入金期限（空欄で前月25日）" />
        <TextField name="creative_due" type="date" label="素材期限（空欄で前月25日）" />
        <TextField name="article_id" label="既存PR記事ID（任意）" />
        <TextField name="web" type="number" min={0} label="Web分・個別金額（任意）" />
        <TextField name="instagram" type="number" min={0} label="Instagram分・個別金額（任意）" />
        <TextField name="article" type="number" min={0} label="PR記事分・個別金額（任意）" />
        <TextField name="discount" type="number" min={0} label="個別金額のうち値引き額（任意）" />
        <LargeField name="notes" label="備考" />
      </AdminAdForm>
    </Panel>
    {rows.map((row) => {
      const end = jstDay(new Date(Date.parse(row.ends_at) - 1000));
      const transitions: Record<string, readonly (readonly [string, string])[]> = {
        draft: [["held","仮押さえ"],["agreed","合意を記録"],["cancelled","キャンセル"]],
        held: [["draft","仮押さえを解除"],["held","仮押さえ期限を変更"],["agreed","合意を記録"],["cancelled","キャンセル"]],
        agreed: [["approved","掲載を承認"],["cancelled","キャンセル"]], approved: [["cancelled","キャンセル"]], cancelled: [],
      };
      const label = row.state === "approved" && end < today ? "契約終了" : row.state === "approved" && row.start_month <= today && !row.stopped ? "掲載期間中" : states[row.state];
      return <Panel key={row.id} title={contractLabel(row) + " ／ " + (advertisers.find((person) => person.id === row.advertiser_id)?.name ?? "") + " ／ " + label}>
        <p className="break-all text-xs">ID {row.id}</p>
        <p className="text-sm">{row.start_month} 〜 {end} ／ 総額 {yen(row.total)}（Web {yen(row.web_amount)}・Instagram {yen(row.instagram_amount)}・記事 {yen(row.article_amount)}）</p>
        {Boolean(row.terms_snapshot.storyPosts) && <p className="text-sm font-bold text-[#a43a63]">ストーリーズPR 合計{row.terms_snapshot.storyPosts}回付き</p>}
        <p className="text-sm">入金 {yen(row.paid)} ／ 期限 {row.payment_due} ／ 素材期限 {row.creative_due} ／ 審査 {row.reviewed_at ? "済" : "待ち"}{row.stopped && " ／ 停止中"}{row.hold_until && " ／ 仮押さえ期限 " + row.hold_until}</p>
        {row.terms_snapshot.follower != null && <p className="text-sm">見積もり時 {row.terms_snapshot.follower.toLocaleString("ja-JP")}人 ／ 割引 {yen(row.terms_snapshot.discount ?? 0)}</p>}
        <AdminAdForm key={row.updated_at} action="contract-edit" label="契約の操作を確定" className={grid}>
          {hidden("id", row.id)}{hidden("version", row.updated_at)}
          <SelectField name="transition" label="状態を変更" empty="現在の状態を維持" options={transitions[row.state] ?? []} />
          <TextField name="hold_until" label="仮押さえ期限（JST・ISO 8601）" placeholder="2027-01-20T23:59:00+09:00" />
          <Flag name="reviewed" label="素材・提供内容の審査完了を記録" value={Boolean(row.reviewed_at)} /><Flag name="stopped" label="契約の広告を停止" value={row.stopped} />
          <Flag name="update_expected" label="更新の意向あり" value={row.update_expected} />
          <LargeField name="notes" label="備考" value={row.notes} />
        </AdminAdForm>
        <Panel title="入金履歴・登録">
          {payments.filter((payment) => payment.contract_id === row.id).map((payment) => <p key={payment.id} className="text-sm">{payment.received_on}　{yen(payment.amount)}　{payment.notes}</p>)}
          {["agreed","approved"].includes(row.state) && row.paid < row.total && <AdminAdForm action="payment-add" label="入金を記録" className={grid}>
            {hidden("contract", row.id)}<TextField name="received" type="date" label="入金日" value={today} required />
            <TextField name="amount" type="number" label="金額（円）" min={1} max={row.total - row.paid} required /><TextField name="notes" label="入金メモ" />
          </AdminAdForm>}
        </Panel>
        {row.kind && <>
          <Panel title="新しい素材を追加"><CreativeUpload contract={row.id} shop={row.kind === "shop"} categories={checked(categories)} /></Panel>
          {assets.filter((item) => item.contract_id === row.id).map((asset) => <ShowCreative key={asset.id} asset={asset} />)}
        </>}
        {reports.filter((item) => item.contract_id === row.id).map((report) => (
          <Panel key={report.id} title={"レポート " + report.period + " ／ " + report.kind}><pre className="whitespace-pre-wrap break-all text-xs">{JSON.stringify(report.data, null, 2)}</pre></Panel>
        ))}
      </Panel>;
    })}
  </>;
}

function ProjectFields({ item, contracts }: { item?: Project; contracts: readonly (readonly [string, string])[] }) {
  const posted = item?.posted_at ? new Date(item.posted_at).toISOString().replace(".000Z", "Z") : "";
  return <>
    <SelectField name="contract" label="Instagram契約" required empty="選択してください" value={item?.contract_id} options={contracts} />
    <SelectField name="format" label="形式" value={item?.format || "story"} options={formats} />
    <TextField name="shoot_on" label="撮影予定日" type="date" value={item?.shoot_on} /><TextField name="scheduled_on" label="投稿予定日" type="date" value={item?.scheduled_on} />
    <TextField name="posted_at" label="投稿日時（ISO 8601）" value={posted} placeholder="2027-01-08T10:00:00+09:00" />
    <TextField name="post_url" label="投稿URL" type="url" value={item?.post_url} /><TextField name="media_id" label="公式メディアID" value={item?.media_id} />
    <TextField name="revision_count" label="修正回数" type="number" min={0} value={item?.revision_count ?? 0} />
    <TextField name="report_on" label="報告予定日（自動で翌日・14日後）" type="date" value={item?.report_on} />
    <Flag name="assets_ready" label="素材提供済み" value={item?.assets_ready} />
    <Flag name="content_approved" label="投稿内容を承認した" value={item?.content_approved} />
    <LargeField name="insights" label="取得できた指標（JSON）" value={item ? JSON.stringify(item.insights, null, 2) : undefined} />
    <p className="text-xs sm:col-span-full">指標のキーは views、reach、likes、comments、saved、shares、link_clicks、navigation、total_interactions です。</p>
    <Flag name="insights_confirmed" label="送信用の指標を確認した" value={item?.insights_confirmed} />
  </>;
}
async function Projects() {
  const [contracts, rows, mail] = await Promise.all([
    adDb().from("advertising_contracts").select("*").eq("instagram", true).order("created_at", { ascending: false }).limit(150), dbList("instagram_pr_projects"),
    adDb().from("advertising_email_jobs").select("contract_id,kind,status").like("kind", "instagram-%").limit(200),
  ]);
  const list = (checked(contracts) as ContractRow[]).map((row) => [row.id, contractLabel(row)] as const);
  return <>
    <Panel title="Instagram PR案件を登録"><AdminAdForm action="project-save" className={grid}><ProjectFields contracts={list} /></AdminAdForm></Panel>
    {rows.map((item) => <Panel key={item.id} title={(list.find(([id]) => id === item.contract_id)?.[1] ?? "") + " ／ " + formats.find(([key]) => key === item.format)?.[1]}>
      <p className="text-sm">レポート送信 {checked(mail).find((job) => job.contract_id === item.contract_id && job.kind === "instagram-" + item.format)?.status ?? "未作成"}</p>
      <AdminAdForm key={JSON.stringify(item)} action="project-save" className={grid}><ProjectFields item={item} contracts={list} /></AdminAdForm>
      <AdminAdForm action="project-fetch" label="公式Insightsを今すぐ取得">{hidden("id", item.id)}</AdminAdForm>
    </Panel>)}
  </>;
}

async function Documents() {
  const [contracts, docs, jobs] = await Promise.all([dbList("advertising_contracts"), dbList("advertising_documents", "*", "issued_at"),
    adDb().from("advertising_email_jobs").select("document_id,status,sent_at").eq("kind", "document").limit(200)]);
  const contractOptions = contracts.map((row) => [row.id, contractLabel(row)] as const);
  return <>
    <Panel title="見積書・請求書・領収書を発行" open>
      <AdminAdForm action="document-issue" label="書類を正式発行" className={grid}>
        <SelectField name="contract" label="契約" required empty="選択してください" options={contractOptions} />
        <SelectField name="kind" label="書類種別" options={Object.entries(documentNames)} value="quote" />
        <SelectField name="replaces" label="再発行・訂正元" empty="新規発行" options={docs.map((item) => [item.id, "#" + item.number + " " + documentNames[item.kind as keyof typeof documentNames]])} />
        <TextField name="correction" label="訂正理由（再発行の場合は空欄）" max={350} />
        <Flag name="confirm" label="書類の種別・宛先・金額を確認した" />
      </AdminAdForm>
    </Panel>
    {docs.map((item) => {
      const send = checked(jobs).find((job) => job.document_id === item.id);
      return <Panel key={item.id} title={"#" + item.number + " " + documentNames[item.kind as keyof typeof documentNames] + " ／ " + item.snapshot.advertiser.name}>
        <p className="text-sm">{jstDay(new Date(item.issued_at))} ／ {yen(item.snapshot.total)} ／ 送信 {send?.status ?? "未送付"}</p>
        {item.replaces && <p className="text-sm">再発行・訂正元 #{docs.find((doc) => doc.id === item.replaces)?.number ?? item.replaces} {item.correction}</p>}
        <a className="inline-flex min-h-11 items-center text-sm font-bold underline" href={"/api/admin/advertising/documents/" + item.id}>PDFをダウンロード</a>
        {!send && <AdminAdForm action="document-send" label="確認した宛先へ送付キューを登録" className={grid}>
          {hidden("id", item.id)}<TextField name="recipient" label={"発行時の宛先を入力（" + item.snapshot.advertiser.email + "）"} type="email" required />
          <Flag name="confirm" label="PDFを確認し、この広告主への送付を承認する" />
        </AdminAdForm>}
      </Panel>;
    })}
  </>;
}

async function Media() {
  const [pricing, metrics, jobs, followers] = await Promise.all([
    readPricing(), dbList("advertising_media_metrics", "*", "acquired_at"),
    adDb().from("advertising_job_logs").select("*").in("kind", ["media-ga4","media-search-console","media-instagram","instagram-followers","instagram-project"]).order("started_at", { ascending: false }).limit(60),
    dbList("advertising_follower_snapshots", "*", "acquired_at"),
  ]);
  return <>
    <Panel title="媒体実績の取得・手動更新" open>
      <ul className="text-sm"><li>GA4 {process.env.AD_GA4_PROPERTY_ID ? "設定あり" : "未設定"}</li><li>Search Console {process.env.AD_SEARCH_CONSOLE_SITE ? "設定あり" : "未設定"}</li><li>Instagram Insights {process.env.AD_INSTAGRAM_ACCOUNT_ID ? "設定あり" : "未設定"}</li></ul>
      <p className="text-sm">最新のフォロワー {pricing.follower ? pricing.follower.count.toLocaleString("ja-JP") + "人／" + jstDay(new Date(pricing.follower.acquired_at)) : "取得待ち"}</p>
      <AdminAdForm action="media-fetch" label="指定月の実績と最新フォロワーを取得"><TextField name="month" label="対象月" type="month" value={addMonths(jstMonth(), -1).slice(0, 7)} /></AdminAdForm>
      <AdminAdForm action="followers-add" label="フォロワー数を手動登録"><TextField name="count" label="フォロワー数" type="number" min={0} max={100000000} required /></AdminAdForm>
      <AdminAdForm action="metric-save" label="手動実績を登録" className={grid}>
        <TextField name="month" label="対象月" type="month" required value={addMonths(jstMonth(), -1).slice(0, 7)} />
        <SelectField name="metric" label="指標" value="ga_views" options={Object.entries(metricLabels)} />
        <TextField name="value" label="数値または属性別件数のJSON" required max={3000} />
        <Flag name="provisional" label="暫定値" /><Flag name="hidden" label="公開しない" />
      </AdminAdForm>
    </Panel>
    <Panel title="取得履歴・エラー" open>{checked(jobs).map((item) => <p key={item.key} className="break-all text-sm">{item.started_at}　{item.kind}　{item.ok ? "成功" : item.error ?? "実行中"}</p>)}</Panel>
    <Panel title="フォロワー更新履歴">{followers.map((item) => <p key={item.id} className="text-sm">{item.acquired_at}　{item.source}　{Number(item.count).toLocaleString("ja-JP")}人</p>)}</Panel>
    <Panel title="媒体実績と公開履歴">{metrics.map((item) => <Panel key={item.id} title={item.month + " " + metricLabels[item.metric] + " ／ " + (item.hidden ? "非公開" : item.published ? "公開記録あり" : "取得済み")}>
      <p className="break-all text-sm">{JSON.stringify(item.value)} ／ {item.method} ／ 取得 {item.acquired_at}</p>
      <AdminAdForm action="metric-visibility" label="公開設定を記録">{hidden("id", item.id)}<Flag name="hidden" label="この月・指標を非公開" value={item.hidden} /></AdminAdForm>
    </Panel>)}</Panel>
  </>;
}

async function Mail() {
  const db = adDb();
  const [rows, jobs, settings, attempts, audit] = await Promise.all([
    dbList("advertising_email_jobs", "id,kind,recipient,status,sent_at,attempts,error,message_id,contract_id,due_at", "due_at"),
    dbList("advertising_job_logs", "*", "started_at"),
    db.from("advertising_settings").select("daily_mail_limit,monthly_mail_limit,mail_enabled").eq("id", 1).single(),
    dbList("advertising_email_logs"), dbList("advertising_audit_logs"),
  ]);
  const config = checked(settings);
  const utc = new Date().toISOString().slice(0, 7) + "-01T00:00:00Z";
  const used = await db.from("advertising_email_jobs").select("id", { count: "exact", head: true }).gte("first_sent_at", utc);
  return <>
    <p className="text-sm">今月の新規送信枠 {used.count ?? "取得不可"}／{config.monthly_mail_limit}（UTC）。自動送信 {config.mail_enabled ? "有効" : "停止中"}。</p>
    <AdminAdForm action="mail-test" label="運営者にテストメールを送信"><Flag name="confirm" label="設定済み運営者メールへの送信を承認する" /></AdminAdForm>
    <Panel title="送信キュー・履歴" open>{rows.map((item) => <Panel key={item.id} title={item.kind + " ／ " + item.status + " ／ " + item.recipient}>
      <p className="break-all text-sm">送信日時 {item.sent_at ?? "未送信"} ／ 試行 {item.attempts}回 ／ ID {item.message_id ?? "未発行"}</p>
      <p className="break-all text-sm">契約 {item.contract_id ?? "なし"} ／ エラー {item.error ?? "なし"}</p>
      {attempts.filter((entry) => entry.job_id === item.id).map((entry) => <p key={entry.id} className="text-xs">{entry.created_at}　{entry.outcome}　{entry.code}</p>)}
      {["failed","uncertain"].includes(item.status) && item.recipient && <AdminAdForm action="mail-retry" label="安全条件を確認して再送を予約">
        {hidden("id", item.id)}<Flag name="confirm" label="送信状況をResendで確認した" /></AdminAdForm>}
    </Panel>)}</Panel>
    <Panel title="定期処理・APIエラー">{jobs.filter((item) => item.ok === false).map((item) => <p key={item.key} className="break-all text-sm">{item.started_at}　{item.kind}　{item.error}</p>)}</Panel>
    <Panel title="操作履歴">{audit.map((item) => <p key={item.id} className="break-all text-sm">{item.created_at}　{item.action}　{item.entity_id}　{item.actor}</p>)}</Panel>
  </>;
}

async function Settings() {
  const db = adDb();
  const [setting, pricing, placements, categories, campaigns] = await Promise.all([
    db.from("advertising_settings").select("*").eq("id", 1).single(), readPricing(),
    dbList("advertising_placements", "*", "id"), dbList("advertising_categories", "*", "sort_order"), dbList("advertising_campaigns", "*", "starts_on"),
  ]);
  const s = checked(setting);
  const issuer = s.issuer ?? {};
  return <>
    <Panel title="停止スイッチと自動処理" open><AdminAdForm action="settings-save" className={grid}>
      {Object.entries(settingsFlags).map(([key, label]) => <Flag key={key} name={key} label={label + "を有効化"} value={s[key]} />)}
      {Object.entries(settingsNumbers).map(([key, [label, min, max]]) => <TextField key={key} name={key} label={label} type="number" min={min} max={max} value={s[key]} required />)}
    </AdminAdForm></Panel>
    <Panel title="広告掲載位置">{placements.map((row) => <AdminAdForm key={row.id} action="placement-save" className={grid} label="掲載位置を保存">
      {hidden("id", row.id)}<p className="text-sm font-bold sm:col-span-full">{positionLabels[row.id as keyof typeof positionLabels]}</p>
      <Flag name="enabled" label="有効" value={row.enabled} />{row.kind === "banner" && <Flag name="show_recruitment" label="空き時に募集案内を表示" value={row.show_recruitment} />}
    </AdminAdForm>)}</Panel>
    <Panel title="業種・店舗カテゴリ">{[...categories, { id: "", name: "", sort_order: 100, enabled: true }].map((row) =>
      <AdminAdForm key={row.id || "new"} action="category-save" className={grid} label={row.id ? "カテゴリを更新" : "カテゴリを新規追加"}>
        {row.id && hidden("id", row.id)}<TextField name="name" label="カテゴリ名" value={row.name} required />
        <TextField name="order" label="表示順" type="number" value={row.sort_order} required /><Flag name="enabled" label="選択肢として表示" value={row.enabled} />
      </AdminAdForm>)}</Panel>
    <Panel title="プラン料金と単価">{pricing.plans.filter((item) => inquiryPlanIds.includes(item.id)).map((item) => <Panel key={item.id} title={contractPlans.get(item.id) || item.id}>
      <AdminAdForm action="plan-save" className={grid}>{hidden("id", item.id)}
        {Object.keys(item.amounts).length > 0 && planMonths(item.id).map((months) => <TextField key={months} name={"p" + months} label={months + "か月・件の税込料金"} type="number" min={1} value={item.amounts[months]} required />)}
        {item.follower_half_yen !== null && <TextField name="follower_half_yen" label="1フォロワーあたりの単価（0.5円単位）" type="number" min={1} max={100} value={item.follower_half_yen} required />}
        {item.first_web_amount !== null && <TextField name="first_web_amount" label="セットの初月Web料金" type="number" min={0} value={item.first_web_amount} required />}
        {!Object.keys(item.amounts).length && item.follower_half_yen === null && <p className="text-sm">個別見積もりのプランです。</p>}
      </AdminAdForm>
    </Panel>)}</Panel>
    <Panel title="初期スポンサーキャンペーン">
      {[...campaigns, { id: "", plan_id: "shop", starts_on: jstDay(), ends_on: jstDay(), capacity: 6, discount: 1100, enabled: false, new_only: true, first_month_only: true, stackable: false }].map((item) =>
        <Panel key={item.id || "new"} title={item.id ? (contractPlans.get(item.plan_id as PlanId) || item.plan_id) + " ／ " + (item.enabled ? "有効" : "停止") : "キャンペーンを追加"}>
          <AdminAdForm action="campaign-save" className={grid}>
            {item.id && hidden("id", item.id)}
            <SelectField name="plan" label="対象プラン" value={item.plan_id} options={plans.filter(([id]) => id === "shop" || id === "banner")} />
            <TextField name="start" label="開始日" type="date" value={item.starts_on} required /><TextField name="end" label="終了日" type="date" value={item.ends_on} required />
            <TextField name="capacity" label="上限" type="number" min={1} value={item.capacity} required /><TextField name="discount" label="値引き額" type="number" min={1} value={item.discount} required />
            <Flag name="enabled" label="募集を有効化" value={item.enabled} /><Flag name="new_only" label="新規広告主限定" value={item.new_only} />
            <Flag name="first_month_only" label="割引は初月限定" value={item.first_month_only} /><Flag name="stackable" label="長期契約割引と併用" value={item.stackable} />
          </AdminAdForm>
        </Panel>)}
    </Panel>
    <Panel title="書類発行者情報・振込先"><AdminAdForm action="issuer-save" className={grid}>
      {([["business","発行者表示名（屋号可）"],["issuer","担当者名（任意）"],["address","住所（任意）"],["email","連絡先メール"],["phone","電話（任意）"],["bank","銀行"],["branch","支店"],["accountType","口座種別"],["account","口座番号"],["accountName","口座名義（銀行の登録名）"],["registration","インボイス登録番号"]] as const).map(([key,label]) =>
        <TextField key={key} name={key} label={label} value={issuer[key]} />)}
      <SelectField name="taxMode" label="税込額から税額を算出する際の端数処理" value={issuer.taxMode} empty="未確定" options={[["round","四捨五入"],["floor","切り捨て"],["ceil","切り上げ"]]} />
      <Flag name="registered" label="適格請求書発行事業者として登録済み" value={issuer.registered} />
      <Flag name="confirmed" label="正式な発行者情報と税務条件の確認が完了した" value={issuer.confirmed} />
    </AdminAdForm></Panel>
    <Panel title="広告掲載規約"><p className="text-sm">運営者が確認した版の本文を入力してください。公開を選択した時点で募集ページから閲覧できます。</p><AdminAdForm action="terms-save" label="規約の状態を保存">
      <LargeField name="body" label="規約本文" value={s.terms_body} max={12000} rows={12} /><Flag name="publish" label="正式な規約として公開する" value={Boolean(s.terms_approved_at)} />
    </AdminAdForm></Panel>
  </>;
}

export default async function AdvertisingAdminPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const { tab } = await searchParams;
  const display = tabs.find(([key]) => key === tab)?.[0] || "dashboard";
  const panes = { dashboard: Dashboard, guide: AdminOperationsGuide, inquiries: Inquiries, contracts: Contracts, projects: Projects, documents: Documents, media: Media, mail: Mail, settings: Settings };
  let content;
  try { content = await panes[display](); }
  catch { content = <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-900">広告データを読み込めませんでした。マイグレーションとサーバーの接続設定を確認してください。</p>; }
  return <div className="mx-auto w-full min-w-0 max-w-5xl space-y-4 px-3 py-5 sm:px-6">
    <h1 className="text-2xl font-black text-ink">広告事業</h1>
    <nav aria-label="広告事業の管理メニュー" className="flex flex-wrap gap-2">{tabs.map(([key, label]) =>
      <Link key={key} href={root + "?tab=" + key} aria-current={key === display ? "page" : undefined}
        className={"inline-flex min-h-11 items-center rounded-full border px-3 text-sm font-bold " + (key === display ? "border-[#a43a63] bg-[#a43a63] text-white" : "border-pink/20 bg-white text-ink")}>{label}</Link>)}</nav>
    <div className="space-y-4 text-ink">{content}</div>
  </div>;
}
