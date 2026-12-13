import type { Metadata } from "next";
import Link from "next/link";
import { SponsorSlot } from "@/components/advertising/sponsor-slots";
import { AdvertisingOffers } from "@/components/advertising/advertising-offers";
import { addMonths, jstDay, jstMonth, metricLabels, planDetails, yen, type Creative } from "@/lib/advertising/model";
import { readPublicAdvertising } from "@/lib/advertising/repository";

const title = "広告掲載・スポンサー募集";
const description = "ハーモニーランドへの来園者に届くHarmony PaletteのWeb広告・Instagram PR。掲載プランと空き枠をご案内します。";
export const metadata: Metadata = { title, description, alternates: { canonical: "/advertising" }, openGraph: { title, description, url: "/advertising", images: ["/logo-hero.png"] } };
export const dynamic = "force-dynamic";
const shell = "mx-auto max-w-[1080px] px-4 sm:px-6";
const button = "inline-flex min-h-12 items-center rounded-full bg-[#a43a63] px-6 text-sm font-bold text-white hover:bg-[#873252]";

const faq = [
  ["個人経営の店舗でも申し込めますか？", "はい。個人経営の店舗や事業者からもご相談いただけます。掲載前に内容を確認します。"],
  ["広告料金はいくらですか？", "Web広告は月額制で、プラン一覧に税込料金を掲載しています。取材を伴う制作は個別にお見積もりします。"],
  ["1か月だけ掲載できますか？", "はい。店舗紹介とバナーは1か月からお申し込みいただけます。"],
  ["いつから掲載できますか？", "合意・入金・素材審査が済んだ月の翌月1日以降を目安に、空き枠と準備日程を確認してご案内します。"],
  ["月途中から掲載できますか？", "原則として毎月1日からの暦月契約です。日割りには対応していません。"],
  ["広告画像がなくても申し込めますか？", "はい。写真と文言からテンプレートバナーを制作する方法もあります。撮影が必要な場合は個別見積もりです。"],
  ["広告掲載の効果は確認できますか？", "Webのスポンサー広告は表示回数、クリック数、CTRをメールでご報告します。Instagramは取得できるInsightsをご報告します。"],
  ["どのようなユーザーに広告が届きますか？", "来園予定の方、子連れのご家族、キャラクターファン、遠方からの旅行者などです。"],
  ["InstagramだけのPRは可能ですか？", "はい。ストーリーズ、フィード、リールなどをご相談いただけます。"],
  ["Web広告とInstagramを組み合わせられますか？", "はい。Web広告を1か月または3か月掲載するセットがあり、体験型の組み合わせも個別にご相談いただけます。"],
  ["InstagramのPR料金はどのように決まりますか？", "正式見積もり時点のフォロワー数とプランの単価で計算します。見積もりは14日間有効です。"],
  ["支払い方法は何ですか？", "原則として契約期間分を銀行振込で前払いしていただきます。振込手数料は広告主負担です。"],
  ["契約は自動更新されますか？", "自動更新はありません。終了月にお送りするメールにご返信ください。"],
  ["契約期間中に素材を変更できますか？", "Web広告は月1回まで無料を基本とし、変更後の素材も掲載前に確認します。"],
  ["予約数や来店数は保証されますか？", "表示回数、クリック、予約や来店などの成果は保証していません。"],
  ["キャンセルできますか？", "キャンセルの可否と費用は、正式契約前にご案内します。掲載開始後の広告主都合の取消は、原則として返金対象外です。"],
  ["写真や動画を二次利用できますか？", "二次利用は別途契約です。利用媒体・期間・範囲をご相談ください。"],
];

const example: Creative = { id: "sample-shop", mode: "shop", name: "ひなたの森カフェ", category: "カフェ・飲食店", description: "お出かけの途中に。家族で楽しめるランチと季節のおやつ。", subcopy: "", alt: "カフェのフレンチトーストのイメージ", offer: "サンプル特典付き", credit: "", color: "#fff0f5", href: "", image: "/advertising/sample-cafe.webp" };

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
          <h2 className="text-2xl font-black">数字で見るHarmony Palette</h2>
          {data.follower && <p className="mt-3">Instagramフォロワー <strong>{data.follower.count.toLocaleString("ja-JP")}人</strong>（{jstDay(new Date(data.follower.acquired_at))}時点）</p>}
          {latestMonth ? <>
            <h3 className="mt-3 font-bold">{latestMonth.slice(0, 7)}の媒体実績</h3>
            <dl className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{metrics.filter((item) => item.month === latestMonth && primaryMetrics.includes(item.metric) && typeof item.value === "number").map((item) => <div key={item.id} className="rounded-xl border border-pink/15 p-3">
              <dt className="text-sm">{metricLabels[item.metric]}</dt><dd className="text-xl font-black">{Number(item.value).toLocaleString("ja-JP")}</dd><dd className="text-xs">取得日 {jstDay(new Date(item.acquired_at))}{item.provisional ? "・暫定" : ""}</dd></div>)}</dl>
            <details className="mt-4"><summary className="cursor-pointer font-bold">過去6か月の実績</summary>
              {months.filter((month) => metrics.some((metric) => metric.month === month)).map((month) => <div key={month} className="mt-3 rounded-xl bg-[#fff6f9] p-4">
                <h4 className="font-bold">{month.slice(0, 7)}</h4><dl className="grid gap-1 sm:grid-cols-2">{metrics.filter((item) => item.month === month).map((item) => <div key={item.id}><dt className="font-bold">{metricLabels[item.metric]}</dt><dd className="text-sm">{typeof item.value === "number" ? item.value.toLocaleString("ja-JP") : Object.entries(item.value).map(([name, value]) => name + " " + value.toLocaleString("ja-JP")).join("、")}<span className="ml-2 text-xs">取得 {jstDay(new Date(item.acquired_at))}{item.provisional ? "・暫定" : ""}{item.source === "instagram" && item.method === "api" && typeof item.value === "object" ? "・Metaの前月集計" : ""}</span></dd></div>)}</dl>
              </div>)}
            </details>
          </> : <p className="mt-3">確認済みの月間実績は準備中です。</p>}
        </section>
        <AdvertisingOffers plans={data.plans} follower={data.follower} availability={data.availability} industries={data.categories} siteKey={siteKey} accepting={accepting}
          samples={<section id="samples" className="scroll-mt-24">
          <h2 className="text-2xl font-black">広告の掲載イメージ</h2>
          <p className="mt-2 text-sm">架空の店舗とイメージ写真を使ったサンプルです。Web PR記事は記事冒頭にPR表記を表示します。</p>
          <div className="mt-3 rounded-2xl border border-pink/15 bg-[#fffbfd]"><SponsorSlot placement="home-schedule" ads={[example, { ...example, id: "sample-inn", name: "月灯りの宿", category: "ホテル・旅館", alt: "緑を望む和室のイメージ", image: "/advertising/sample-inn.webp", description: "旅の夜は畳の客室で。ご家族でゆったり過ごせます。", offer: "" }]} preview />
          <SponsorSlot placement="home-latest" ads={[{ ...example, id: "sample-banner", mode: "template", description: "旅の途中に、ほっとひと息", subcopy: "季節のランチとおやつ" }]} preview /></div>
        </section>}
        afterAvailability={<>
        <section>
          <h2 className="text-2xl font-black">掲載までの流れ</h2>
          <ol className="mt-3 list-decimal space-y-1 pl-6">
            <li>前月20日までを目安に、掲載希望をフォームからお送りください。</li>
            <li>メールで掲載条件と見積もりを確認し、通常は前月25日までに入金と素材提出をお願いします。</li>
            <li>運営者が素材の権利・内容を確認し、26日から月末に掲載を準備します。</li>
            <li>Web広告は契約月の1日から掲載します。契約は満了時に終了し、更新はメールでご相談いただけます。</li>
          </ol>
          <p className="mt-3 text-sm">Instagramは原則として提供素材を使用し、公開前の修正1回を含みます。正確な情報や体験に基づき、PR表記と必要なタイアップラベルを利用します。公開後の修正は事実誤認などに限り、投稿素材の二次利用は別途合意します。</p>
        </section>
        <section>
          <h2 className="text-2xl font-black">広告効果レポート</h2>
          <p className="mt-3">広告の50%以上が表示中のタブで1秒以上見えた場合に、同じページ表示の広告・掲載位置ごとに1回を計上します。クリック数とCTR（クリック数÷表示回数）を併記し、初回8日、毎月15日、翌月1日のレポートをメールでお届けします。</p>
        </section>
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
