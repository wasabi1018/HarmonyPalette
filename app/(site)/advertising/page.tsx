import type { Metadata } from "next";
import Link from "next/link";
import { ChevronDown, ChevronRight, ClipboardCheck, FileText, Megaphone, Send } from "lucide-react";
import { AdvertisingOffers } from "@/components/advertising/advertising-offers";
import { AdvertisingReportOverview } from "@/components/advertising/advertising-report-overview";
import { addMonths, jstDay, jstMonth, metricLabels, planDetails, yen } from "@/lib/advertising/model";
import { readPublicAdvertising } from "@/lib/advertising/repository";

const title = "広告掲載・スポンサー募集";
const description = "ハーモニーランドへの来園者に届くHarmony PaletteのWeb広告・Instagram PR。掲載プランと空き枠をご案内します。";
export const metadata: Metadata = { title, description, alternates: { canonical: "/advertising" }, openGraph: { title, description, url: "/advertising", images: ["/logo-hero.png"] } };
export const dynamic = "force-dynamic";
const shell = "mx-auto max-w-[1080px] px-4 sm:px-6";
const button = "inline-flex min-h-12 items-center rounded-full bg-[#a43a63] px-6 text-sm font-bold text-white hover:bg-[#873252]";

const publishingSteps = [
  { title: "お申し込み", timing: "前月20日まで", description: "フォームから掲載希望のプランと時期をお知らせください。", Icon: Send },
  { title: "お見積もり・ご入金", timing: "前月25日まで", description: "メールで掲載条件とお見積もりをご確認いただき、ご入金と広告素材の提出をお願いします。", Icon: FileText },
  { title: "素材確認・掲載準備", timing: "前月26日〜月末", description: "運営者が素材の内容や権利を確認し、掲載を準備します。", Icon: ClipboardCheck },
  { title: "掲載開始", timing: "契約月の1日", description: "ご契約の掲載枠でWeb広告の表示を開始します。", Icon: Megaphone },
] as const;

const faq = [
  ["個人経営の店舗でも申し込めますか？", "はい。個人経営の店舗や事業者からもご相談いただけます。掲載前に内容を確認します。"],
  ["広告料金はいくらですか？", "Web広告は月額制で、プラン一覧に税込料金を掲載しています。取材を伴う制作は個別にお見積もりします。"],
  ["1か月だけ掲載できますか？", "はい。店舗紹介とバナーは1か月からお申し込みいただけます。"],
  ["ストーリーズPRはプランに含まれますか？", "はい。店舗紹介・バナースポンサーは掲載期間中に毎月1回、Web PR記事・フィード・リール・体験型PRは記事や投稿に合わせて1回ご紹介します。ストーリーズ単体での募集は終了しました。"],
  ["いつから掲載できますか？", "合意・入金・素材審査が済んだ月の翌月1日以降を目安に、空き枠と準備日程を確認してご案内します。"],
  ["月途中から掲載できますか？", "原則として毎月1日からの暦月契約です。日割りには対応していません。"],
  ["広告画像がなくても申し込めますか？", "はい。写真と文言からテンプレートバナーを制作する方法もあります。撮影が必要な場合は個別見積もりです。"],
  ["広告掲載の効果は確認できますか？", "Webのスポンサー広告は表示回数、クリック数、CTRをメールでご報告します。Instagramは取得できるInsightsをご報告します。"],
  ["どのようなユーザーに広告が届きますか？", "来園予定の方、子連れのご家族、キャラクターファン、遠方からの旅行者などです。"],
  ["InstagramだけのPRは可能ですか？", "はい。フィード、リール、現地体験・取材型PRをご相談いただけます。いずれもストーリーズPRを含みます。"],
  ["Web広告とInstagramを組み合わせられますか？", "はい。お問い合わせフォームでは希望プランを複数選択できます。Web広告の掲載期間もプランごとに指定できます。"],
  ["InstagramのPR料金はどのように決まりますか？", "正式見積もり時点のフォロワー数とプランの単価で計算します。見積もりは14日間有効です。"],
  ["支払い方法は何ですか？", "原則として契約期間分を銀行振込で前払いしていただきます。振込手数料は広告主負担です。"],
  ["契約は自動更新されますか？", "自動更新はありません。終了月にお送りするメールにご返信ください。"],
  ["契約期間中に素材を変更できますか？", "Web広告は月1回まで無料を基本とし、変更後の素材も掲載前に確認します。"],
  ["予約数や来店数は保証されますか？", "表示回数、クリック、予約や来店などの成果は保証していません。"],
  ["キャンセルできますか？", "入金後は掲載開始前でも広告主都合によるキャンセルはできず、返金も行いません。運営者側の事情による掲載不能や法令上必要な場合は、契約条件に従って対応します。"],
  ["写真や動画を二次利用できますか？", "二次利用は別途契約です。利用媒体・期間・範囲をご相談ください。"],
];

export default async function AdvertisingPage() {
  const data = await readPublicAdvertising();
  const enabled = data?.settings.enabled === true;
  const shopAmount = data?.plans.find((plan) => plan.id === "shop")?.amounts["1"];
  const siteKey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY || "";
  const accepting = Boolean(enabled && data?.settings.inquiry_enabled && siteKey && process.env.TURNSTILE_SECRET_KEY && process.env.AD_SIGNING_SECRET && process.env.RESEND_API_KEY && process.env.AD_FROM_EMAIL && process.env.AD_CONTACT_EMAIL);
  const months = Array.from({ length: 6 }, (_, index) => addMonths(jstMonth(), index - 6)).reverse();
  const metrics = enabled ? data.metrics : [];
  const latestMonth = months.find((month) => metrics.some((metric) => metric.month === month));
  const primaryMetrics = ["ga_views", "ga_users", "ig_reach", "ig_views", "search_clicks", "search_impressions"];
  const monthLabel = (month: string) => `${month.slice(0, 4)}年${Number(month.slice(5, 7))}月`;
  const metricCards = metrics.flatMap((item) => {
    if (item.month !== latestMonth || !primaryMetrics.includes(item.metric) || typeof item.value !== "number") return [];
    return [{
      id: item.id,
      label: metricLabels[item.metric],
      value: item.value,
      unit: item.metric === "ga_views" ? "PV" : "",
      period: monthLabel(item.month) + (item.provisional ? "・暫定" : ""),
    }];
  });
  if (enabled && data.follower) {
    const day = jstDay(new Date(data.follower.acquired_at));
    metricCards.splice(metricCards[0]?.unit === "PV" ? 1 : 0, 0, {
      id: "instagram-followers",
      label: "Instagramフォロワー",
      value: data.follower.count,
      unit: "人",
      period: `${monthLabel(day)}${Number(day.slice(8, 10))}日時点`,
    });
  }
  return <>
    <section className="border-b border-pink/10 bg-gradient-to-br from-[#fff0f5] via-[#fff8f4] to-[#f3effb]">
      <div className={shell + " py-12 sm:py-20"}>
        <p className="mb-3 text-sm font-bold text-[#a43a63]">Harmony Paletteの広告掲載・PR</p>
        <h1 className="max-w-[960px] text-balance text-[clamp(28px,4.4vw,46px)] font-black leading-tight text-ink">
          <span className="md:block">ハーモニーランドを訪れる方々に、</span><span className="md:block">お店やサービスの魅力を届けませんか？</span>
        </h1>
        <p className="mt-4 max-w-2xl leading-8 text-ink/80">Harmony Paletteは、ハーモニーランドへの来園者に特化した情報メディアです。WebサイトとInstagramを通じて、旅行やお出かけを計画する方々へ広告を届けます。</p>
        {enabled && <div className="mt-6 flex flex-wrap items-center gap-4"><a href="#inquiry" className={button}>掲載について相談する</a>{shopAmount !== undefined && <p className="font-bold text-[#a43a63]">月額{yen(shopAmount)}（税込）から</p>}</div>}
      </div>
    </section>
    <div className={shell + " space-y-10 py-10 leading-7 text-ink sm:space-y-14"}>
      <section>
        <h2 className="text-2xl font-black">Harmony Paletteについて</h2>
        <p className="mt-3 max-w-3xl">夫婦で運営する非公式メディアです。来園の予定づくりに役立つスケジュール、混雑予想、攻略記事を届けています。周辺の宿泊先や飲食店を探す方に、お出かけの計画を立てる段階でお店やサービスをご案内できます。</p>
        <h3 className="mt-5 text-lg font-black">主な読者</h3>
        <ul className="mt-2 flex flex-wrap gap-2">{["来園を計画している方", "子連れのご家族", "サンリオキャラクターのファン", "遠方からの旅行者", "周辺の宿泊・飲食・観光施設を探している方"].map((label) => <li key={label} className="rounded-full bg-[#fff0f5] px-3 py-1 text-sm">{label}</li>)}</ul>
      </section>
      {enabled ? <>
        <section>
          <h2 className="text-2xl font-black">数字で見る Harmony Palette</h2>
          {metricCards.length > 0 && (
            <dl className="mt-4 grid grid-cols-[repeat(auto-fit,minmax(min(100%,9rem),1fr))] gap-3 sm:grid-cols-2">
              {metricCards.map(({ id, label, value, unit, period }) => (
                <div key={id} className="grid grid-rows-subgrid row-span-2 gap-y-2 rounded-2xl border border-pink/20 bg-[#fff6f9] p-3 sm:p-5">
                  <dt className="text-sm font-bold leading-snug">{label}</dt>
                  <dd>
                    <span className="block break-words text-[clamp(1.5rem,6vw,2.25rem)] font-black leading-tight tabular-nums text-[#923550]">
                      {value.toLocaleString("ja-JP")}{unit && <span className="ml-1 text-sm font-bold">{unit}</span>}
                    </span>
                    <span className="mt-1 block text-xs leading-snug text-ink/75">{period}</span>
                  </dd>
                </div>
              ))}
            </dl>
          )}
          {latestMonth ? (
            <details className="group mt-3 rounded-2xl border border-pink/20 bg-white">
              <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 rounded-2xl px-4 py-2 text-sm font-bold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#923550] [&::-webkit-details-marker]:hidden">
                過去6か月の実績
                <ChevronDown aria-hidden="true" size={18} className="shrink-0 text-[#923550] group-open:rotate-180" />
              </summary>
              <div className="grid gap-3 border-t border-pink/15 p-3">
              {months.filter((month) => metrics.some((metric) => metric.month === month)).map((month) => <div key={month} className="rounded-xl bg-[#fff6f9] p-4">
                <h3 className="font-bold">{monthLabel(month)}</h3><dl className="grid gap-1 sm:grid-cols-2">{metrics.filter((item) => item.month === month).map((item) => <div key={item.id}><dt className="font-bold">{metricLabels[item.metric]}</dt><dd className="text-sm">{typeof item.value === "number" ? item.value.toLocaleString("ja-JP") : Object.entries(item.value).map(([name, value]) => name + " " + value.toLocaleString("ja-JP")).join("、")}<span className="ml-2 text-xs">取得 {jstDay(new Date(item.acquired_at))}{item.provisional ? "・暫定" : ""}{item.source === "instagram" && item.method === "api" && typeof item.value === "object" ? "・Metaの前月集計" : ""}</span></dd></div>)}</dl>
              </div>)}
              </div>
            </details>
          ) : <p className="mt-3">確認済みの月間実績は準備中です。</p>}
        </section>
        <AdvertisingOffers plans={data.plans} follower={data.follower} availability={data.availability} industries={data.categories} siteKey={siteKey} accepting={accepting}
        afterAvailability={<>
        <section id="publishing-flow" className="scroll-mt-24">
          <h2 className="text-2xl font-black">掲載までの流れ</h2>
          <p className="mt-2 text-sm text-ink/80">Web広告の掲載日から逆算した目安です。</p>
          <ol className="mt-4 grid gap-x-6 gap-y-8 lg:grid-cols-4">
            {publishingSteps.map(({ title, timing, description, Icon }, index) => (
              <li key={title} className="relative flex min-w-0 gap-3 rounded-2xl border border-pink/20 bg-[#fff6f9] p-4 lg:flex-col">
                <div className="grid size-11 shrink-0 place-items-center rounded-full bg-white text-[#923550]">
                  <Icon size={21} aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-bold text-[#923550]">{timing}</p>
                  <h3 className="text-base font-black leading-6">{title}</h3>
                  <p className="mt-1 text-sm leading-6">{description}</p>
                </div>
                {index < publishingSteps.length - 1 && <>
                  <ChevronDown aria-hidden="true" size={20} className="absolute -bottom-7 left-6 text-[#923550] lg:hidden" />
                  <ChevronRight aria-hidden="true" size={20} className="absolute -right-[23px] top-1/2 hidden -translate-y-1/2 text-[#923550] lg:block" />
                </>}
              </li>
            ))}
          </ol>
          <p className="mt-3 text-sm">Web広告の契約は満了時に終了し、更新はメールでご相談いただけます。</p>
          <p className="mt-2 text-sm">Instagramは原則として提供素材を使用し、公開前の修正1回を含みます。正確な情報や体験に基づき、PR表記と必要なタイアップラベルを利用します。公開後の修正は事実誤認などに限り、投稿素材の二次利用は別途合意します。</p>
        </section>
        <AdvertisingReportOverview />
        {data.campaigns.length > 0 && <section className="rounded-2xl bg-[#fff3e9] p-5"><h2 className="text-2xl font-black">初期スポンサー募集</h2>
          {data.campaigns.map((campaign) => <p key={campaign.id} className="mt-2">{planDetails[campaign.plan_id][0]} {campaign.first_month_only ? "初月" : "月額"}{yen(Math.max(0, (data.plans.find((plan) => plan.id === campaign.plan_id)?.amounts["1"] ?? 0) - campaign.discount))}（税込）。{campaign.ends_on}まで、限定{campaign.capacity}件。{campaign.new_only ? "新規広告主が対象です。" : ""}</p>)}</section>}
        <section><h2 className="text-2xl font-black">よくある質問</h2><div className="mt-3 divide-y divide-pink/15 border-y border-pink/15">
          {faq.map(([question, answer]) => <details key={question} className="py-3"><summary className="cursor-pointer font-bold">{question}</summary><p className="mt-2 text-sm">{answer}</p></details>)}</div></section>
        <Link className="inline-flex min-h-11 items-center font-bold text-[#a43a63] underline" href="/advertising/terms">広告掲載規約・掲載条件</Link>
        </>} />
      </> : <p role="status" className="rounded-xl border border-pink/15 p-4">現在、広告掲載の受付状況を表示できません。</p>}
    </div>
  </>;
}
