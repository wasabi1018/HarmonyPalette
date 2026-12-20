import Image from "next/image";
import { Images, Link2, Play, Shuffle } from "lucide-react";
import { useState } from "react";
import { shopDescriptionMaxLength, type Creative, type PlanId } from "@/lib/advertising/model";
import { SponsorSlot } from "./sponsor-slots";

const formatsByPlan = {
  shop: ["shop"],
  banner: ["banner"],
  "article-material": ["article-material", "story"],
  "article-visit": ["article-visit", "story"],
  "ig-story": ["story"],
  "ig-feed": ["feed", "story"],
  "ig-reel": ["reel", "story"],
  "ig-feed-story": ["feed", "story"],
  "ig-reel-story": ["reel", "story"],
  "ig-visit": ["visit", "story"],
  "set-light": ["story", "shop"],
  "set-standard": ["feed", "banner"],
  "set-reel": ["reel", "banner"],
  "set-experience": ["visit", "story", "article-visit", "banner"],
} as const satisfies Record<PlanId, readonly string[]>;

const cafe = {
  id: "sample-shop", mode: "shop", name: "ひなたの森カフェ", category: "カフェ・飲食店",
  description: "家族で楽しめるランチとおやつ。", subcopy: "",
  alt: "カフェのフレンチトーストのイメージ", offer: "サンプル特典付き", credit: "", color: "#fff0f5", href: "",
  image: "/advertising/sample-cafe.webp",
} satisfies Creative;
const inn = {
  ...cafe, id: "sample-inn", name: "月灯りの宿", category: "ホテル・旅館",
  alt: "緑を望む和室のイメージ", image: "/advertising/sample-inn.webp",
  description: "和室で家族とゆったり過ごせる宿。", offer: "",
} satisfies Creative;
const cafeBanner: Creative = {
  ...cafe, id: "sample-banner", mode: "template", description: "旅の途中に、ほっとひと息", subcopy: "季節のランチとおやつ",
};
const innBanner: Creative = {
  ...inn, id: "sample-banner-inn", mode: "template", description: "家族でくつろぐ、畳の宿", subcopy: "月灯りの宿で過ごす休日", color: "#f1eee5",
};
const shopSamples: Creative[] = [
  cafe,
  inn,
  { ...cafe, id: "sample-kitchen", name: "こもれびキッチン", description: "季節の食材を使った和食ランチ。", image: "/advertising/sample-kitchen.webp", alt: "和食ランチのイメージ", offer: "" },
  { ...inn, id: "sample-cottage", name: "森の休日コテージ", category: "貸別荘・民泊", description: "家族でのんびり過ごす貸切のお宿。", image: "/advertising/sample-cottage.webp", alt: "緑に囲まれた貸別荘のイメージ" },
  { ...cafe, id: "sample-sweets", name: "おやつ時間", description: "散策の合間に季節のスイーツを。", image: "/advertising/sample-sweets.webp", alt: "いちごのショートケーキのイメージ", offer: "" },
  { ...inn, id: "sample-ryokan", name: "やすらぎ旅館", description: "旅の疲れを癒やす和の空間。", image: "/advertising/sample-ryokan.webp", alt: "露天風呂のイメージ" },
];
const bannerSamples = [cafeBanner, innBanner];

const instagram = {
  story: { label: "Instagram ストーリーズ", headline: "お出かけの途中にカフェ休憩", ad: cafe, Icon: Link2, detail: "写真や動画と一緒に、店舗ページへのリンクを案内。" },
  feed: { label: "Instagram フィード", headline: "子連れランチに、ひなたの森カフェ", ad: cafe, Icon: Images, detail: "1枚目でお店を紹介し、次の画像で席やメニューを案内。" },
  reel: { label: "Instagram リール", headline: "旅の途中に、季節のおやつ", ad: cafe, Icon: Play, detail: "縦型動画で、料理やお店の雰囲気をテロップ付きで紹介。" },
  visit: { label: "Instagram 現地取材リールの例", headline: "月灯りの宿を訪ねました", ad: inn, Icon: Play, detail: "現地で撮影した客室や、家族で過ごせる館内を紹介。" },
} as const;

type InstagramFormat = keyof typeof instagram;
type PreviewFormat = typeof formatsByPlan[PlanId][number];

function InstagramSample({ format }: { format: InstagramFormat }) {
  const { label, headline, ad, Icon, detail } = instagram[format];
  return <figure className="rounded-xl bg-white p-3">
    <figcaption className="mb-2 text-xs font-bold text-[#923550]">{label}</figcaption>
    <div className="flex items-center gap-3">
      <div className={"relative w-[84px] shrink-0 overflow-hidden rounded-lg bg-[#f3eaf1] " + (format === "feed" ? "aspect-[4/5]" : "aspect-[9/16]")}>
        <Image src={ad.image} alt={ad.alt} fill sizes="84px" unoptimized className="object-cover" />
        <span className="absolute left-1 top-1 rounded bg-white px-1 text-[10px] font-black leading-4 text-ink">PR</span>
        <span aria-hidden="true" className="absolute bottom-1 right-1 grid size-6 place-items-center rounded-full bg-white text-ink"><Icon size={13} /></span>
      </div>
      <div className="min-w-0">
        <p className="text-sm font-black leading-5">{headline}</p>
        <p className="mt-1 text-xs leading-5 text-ink/75">{detail}</p>
      </div>
    </div>
  </figure>;
}

function ArticleSample({ visit }: { visit: boolean }) {
  const ad = visit ? inn : cafe;
  return <figure className="rounded-xl bg-white p-3">
    <figcaption className="mb-2 text-xs font-bold text-[#923550]">Web PR記事</figcaption>
    <div className="rounded-lg border border-pink/15 p-3">
      <p className="text-xs font-bold text-[#923550]">PR記事</p>
      <p className="mt-1 text-sm font-black leading-5">{visit ? "取材レポート｜月灯りの宿で過ごす家族旅" : "お出かけの途中に、ひなたの森カフェでひと休み"}</p>
      <div className="relative mt-2 aspect-[3/1] overflow-hidden rounded-md bg-[#f3eaf1]">
        <Image src={ad.image} alt={ad.alt} fill sizes="(max-width: 767px) 75vw, 400px" unoptimized className="object-cover" />
      </div>
      <p className="mt-2 text-xs leading-5 text-ink/75">{visit ? "現地で撮影した客室や、子連れでの過ごし方をご紹介。" : "提供いただいた写真と素材をもとに、お店のメニューやアクセスをご紹介。"}</p>
    </div>
  </figure>;
}

function SponsorSample({ format }: { format: "shop" | "banner" }) {
  const [reversed, setReversed] = useState(false);
  const shop = format === "shop";
  const samples = shop ? shopSamples : bannerSamples;
  const ads = reversed ? [...samples].reverse() : samples;
  return <figure className="min-w-0 rounded-xl bg-white">
    <figcaption className="px-3 pt-3 text-xs font-bold text-[#923550]">{shop ? "Web 店舗紹介カード" : "Web スポンサーバナー"}</figcaption>
    <p className="mx-3 mt-2 text-xs leading-5 text-ink/80">
      {shop
        ? "ページを開くたびに店舗カードの表示順を抽選します。スマートフォンでは2列で、最大6店舗をまとめて掲載します。"
        : "ページを開くたびに最初のバナーと表示順を抽選します。複数のバナーは順番に自動で切り替わります。"}
    </p>
    {shop && <p className="mx-3 mt-1 text-xs font-bold leading-5 text-[#923550]">紹介文は新規登録時に最大{shopDescriptionMaxLength}文字、表示は最大3行です。</p>}
    <div className="mx-3 mt-2 flex flex-col items-start gap-1">
      <button type="button" onClick={() => setReversed((current) => !current)} className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-pink/30 px-2.5 text-xs font-bold text-[#923550] hover:bg-[#fff2f7]">
        <Shuffle size={14} aria-hidden="true" />別の表示順を試す
      </button>
      <p className="min-h-10 text-xs leading-5 text-ink/75" aria-live="polite">先頭の例　{ads[0].name}</p>
    </div>
    <SponsorSlot placement={shop ? "home-schedule" : "home-latest"} ads={ads} preview playablePreview={!shop} />
    {!shop && <p className="mx-3 pb-3 text-xs leading-5 text-ink/75">掲載イメージは約5秒ごとに切り替わります。矢印・スワイプでの切り替えや一時停止もできます。</p>}
  </figure>;
}

function Sample({ format }: { format: PreviewFormat }) {
  if (format === "shop" || format === "banner") return <SponsorSample format={format} />;
  if (format === "article-material" || format === "article-visit") return <ArticleSample visit={format === "article-visit"} />;
  return <InstagramSample format={format} />;
}

export function AdvertisingPlanPreview({ plan }: { plan: PlanId }) {
  const formats = formatsByPlan[plan];
  const instagramPair = plan === "ig-feed" || plan === "ig-reel" || plan === "ig-visit" || plan === "ig-feed-story" || plan === "ig-reel-story";
  return <div className="my-4 min-w-0 rounded-xl border border-pink/15 bg-[#fff6f9] p-2.5 sm:p-3">
    <p className="mb-2 px-0.5 text-sm font-black">掲載イメージ</p>
    <div className={"grid min-w-0 gap-2 " + (instagramPair ? "sm:grid-cols-2 md:grid-cols-1 lg:grid-cols-2" : "")}>
      {formats.map((format) => <Sample key={format} format={format} />)}
    </div>
  </div>;
}
