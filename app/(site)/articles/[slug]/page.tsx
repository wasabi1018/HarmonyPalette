import { HotelGuideCta } from "@/components/hotels/hotel-guide-cta";
import type { Metadata } from "next";
import { Suspense } from "react";
import { unstable_cache } from "next/cache";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ArrowRight, BookCopy, BookOpen } from "lucide-react";
import { ArticlePreview } from "@/components/admin/article-preview";
import { normalizeArticleImageCredit } from "@/lib/articles/image-credit";
import { ArticleViewTracker } from "@/components/article-view-tracker";
import { OfficialNotice } from "@/components/official-notice";
import { RakutenBanner } from "@/components/rakuten-banner";
import { RakutenPrSection } from "@/components/rakuten-pr-section";
import { ArticleRakutenBody } from "@/components/article-rakuten-body";
import { SponsorSlot } from "@/components/advertising/sponsor-slots";
import { readPlacements } from "@/lib/advertising/repository";
import { getPublicRakutenPrPlacement } from "@/lib/rakuten-pr-data";
import { getPublicArticleRakutenPr } from "@/lib/rakuten-article-data";
import { getPublicArticleRakutenBanner } from "@/lib/rakuten-article-banner-data";
import {
  getPublishedArticle,
  listRelatedArticles,
} from "@/lib/articles/repository";
import { prepareArticleContent } from "@/lib/articles/publishing";
import { datedArticleStatus } from "@/lib/articles/freshness";
import { publicArticleImageUrl } from "@/lib/articles/media-url";
import { getPublishedArticleSeriesContext } from "@/lib/articles/series-repository";
import {
  PUBLIC_ARTICLE_CACHE_REVALIDATE_SECONDS,
  PUBLIC_CACHE_TAGS,
} from "@/lib/public-cache";
import {
  SITE_NAME,
  SITE_AUTHOR_DESCRIPTION,
  SITE_AUTHOR_NAME,
  SITE_ORGANIZATION_ID,
  SITE_URL,
  SITE_WEBSITE_ID,
  siteUrl,
} from "@/lib/site-config";

export const revalidate = 86_400;

const loadPublishedArticle = unstable_cache(
  (slug: string) => getPublishedArticle(slug),
  ["published-article-detail-v1"],
  {
    revalidate: PUBLIC_ARTICLE_CACHE_REVALIDATE_SECONDS,
    tags: [PUBLIC_CACHE_TAGS.articles],
  },
);

const loadArticleSupportingData = unstable_cache(
  async (articleId: string, tagIds: string[]) => {
    const [relatedArticles, seriesContext] = await Promise.all([
      listRelatedArticles(articleId, tagIds, 3),
      getPublishedArticleSeriesContext(articleId),
    ]);
    return { relatedArticles, seriesContext };
  },
  ["published-article-supporting-data-v1"],
  {
    revalidate: PUBLIC_ARTICLE_CACHE_REVALIDATE_SECONDS,
    tags: [PUBLIC_CACHE_TAGS.articles],
  },
);

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const article = await loadPublishedArticle(slug);
  if (!article) return { title: "記事が見つかりません", robots: { index: false, follow: false } };
  const title = article.seoTitle || article.title;
  const description = article.seoDescription || article.excerpt || `${article.title}の記事です。`;
  const url = `/articles/${article.slug}`;
  const coverImageUrl = publicArticleImageUrl(article.coverImageUrl);
  return {
    title,
    description,
    robots: { index: true, follow: true },
    alternates: {
      canonical: url,
      types: {
        "application/rss+xml": "/articles/feed.xml",
        "application/feed+json": "/articles/feed.json",
      },
    },
    openGraph: {
      type: "article",
      title,
      description,
      url,
      publishedTime: article.publishedAt || undefined,
      modifiedTime: article.updatedAt,
      tags: article.tags.map((tag) => tag.name),
      images: coverImageUrl ? [coverImageUrl] : undefined,
    },
    twitter: {
      card: article.coverImageUrl ? "summary_large_image" : "summary",
      title,
      description,
      images: coverImageUrl ? [coverImageUrl] : undefined,
    },
  };
}

export default async function ArticleDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const article = await loadPublishedArticle(slug);
  if (!article) notFound();
  const { relatedArticles, seriesContext } = await loadArticleSupportingData(
    article.id,
    article.tags.map((tag) => tag.id),
  );
  const articleUrl = siteUrl(`/articles/${article.slug}`);
  const coverImageUrl = publicArticleImageUrl(article.coverImageUrl);
  const preparedContent = prepareArticleContent(article.contentHtml, article.title);
  const [topBanner, inlineProducts, sharedProducts, sponsorship] = await Promise.all([
    getPublicArticleRakutenBanner(article), getPublicArticleRakutenPr(article), getPublicRakutenPrPlacement("home-pickup"),
    article.guide ? readPlacements("article-end") : [],
  ]);
  const datedStatus = datedArticleStatus(article.slug);
  const datedContentNotice = datedStatus
    ? datedStatus.isPast
      ? `この記事は${datedStatus.year}年${datedStatus.month}月時点の記録です。現在の来園情報としては使用せず、最新記事と公式サイトをご確認ください。`
      : `この記事は${datedStatus.year}年${datedStatus.month}月の月間情報です。終了した日程を含む場合があります。来園前に最新の予定と公式サイトをご確認ください。`
    : undefined;
  const listingPath = article.guide ? "/guides" : "/articles";
  const listingUrl = siteUrl(listingPath);
  const listingName = article.guide ? "攻略ガイド" : "記事";
  const breadcrumbItems = [
    { name: "ホーム", url: siteUrl("/") },
    { name: listingName, url: listingUrl },
    ...(seriesContext ? [{
      name: seriesContext.series.title,
      url: siteUrl(`/articles/series/${seriesContext.series.slug}`),
    }] : []),
    { name: article.title, url: articleUrl },
  ];
  const structuredData = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Article",
        "@id": `${articleUrl}#article`,
        headline: article.seoTitle || article.title,
        description: article.seoDescription || article.excerpt,
        image: coverImageUrl ? [siteUrl(coverImageUrl)] : undefined,
        datePublished: article.publishedAt,
        dateModified: article.updatedAt,
        mainEntityOfPage: {
          "@type": "WebPage",
          "@id": articleUrl,
        },
        url: articleUrl,
        inLanguage: "ja-JP",
        author: {
          "@type": "Organization",
          "@id": SITE_ORGANIZATION_ID,
          name: SITE_AUTHOR_NAME,
          url: siteUrl("/about"),
        },
        publisher: {
          "@type": "Organization",
          "@id": SITE_ORGANIZATION_ID,
          name: SITE_NAME,
          url: SITE_URL,
          logo: {
            "@type": "ImageObject",
            url: siteUrl("/logo-hero.png"),
            width: 2172,
            height: 724,
          },
        },
        isPartOf: seriesContext ? {
          "@type": "CreativeWorkSeries",
          name: seriesContext.series.title,
          url: siteUrl(`/articles/series/${seriesContext.series.slug}`),
        } : { "@id": SITE_WEBSITE_ID },
        keywords: article.tags.map((tag) => tag.name).join(", "),
      },
      {
        "@type": "BreadcrumbList",
        "@id": `${articleUrl}#breadcrumb`,
        itemListElement: breadcrumbItems.map((item, index) => ({
          "@type": "ListItem",
          position: index + 1,
          name: item.name,
          item: item.url,
        })),
      },
    ],
  };

  return (
    <>
      <Suspense fallback={null}><ArticleViewTracker slug={article.slug} /></Suspense>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(structuredData).replace(/</g, "\\u003c"),
        }}
      />
      <ArticlePreview
        title={article.title}
        disclosure={article.travel?.disclosure}
        excerpt={article.excerpt}
        coverImageUrl={coverImageUrl}
        coverImageCredit={normalizeArticleImageCredit(article.contentJson.coverImageCredit)}
        contentHtml={preparedContent.html}
        tags={article.tags}
        publishedAt={article.publishedAt || article.updatedAt}
        updatedAt={article.updatedAt}
        headings={preparedContent.headings}
        readingTimeMinutes={preparedContent.readingTimeMinutes}
        articleUrl={articleUrl}
        authorName={SITE_AUTHOR_NAME}
        authorHref="/about"
        authorDescription={SITE_AUTHOR_DESCRIPTION}
        datedContentNotice={datedContentNotice}
        topContent={<>{article.guide && <nav aria-label="攻略ガイドの案内" className="mb-5 flex flex-wrap gap-3"><Link href="/guides" className="inline-flex min-h-11 items-center rounded-xl border border-pink/20 bg-white px-4 text-[13px] font-bold text-pink">攻略ガイド一覧に戻る</Link><Link href="/daily-schedule" className="inline-flex min-h-11 items-center rounded-xl border border-pink/20 bg-white px-4 text-[13px] font-bold text-pink">スケジュールを見る</Link></nav>}{topBanner && <RakutenBanner banner={topBanner} />}</>}
        bodyContent={<ArticleRakutenBody html={preparedContent.html} promotion={inlineProducts} />}
        endContent={sponsorship[0] ? (
          <SponsorSlot {...sponsorship[0]} fallback={sharedProducts ? <RakutenPrSection placement={sharedProducts} twoColumns className="" /> : undefined} />
        ) : sharedProducts ? <RakutenPrSection placement={sharedProducts} twoColumns className="" /> : undefined}
      />
      {article.travel?.showHotelGuide && <HotelGuideCta source="article" />}
      <div className="article-print-hidden mx-auto max-w-[920px] px-4 pb-12 sm:px-7">
        {seriesContext && (
          <section className="mb-10 rounded-[24px] border border-pink/15 bg-white p-5 shadow-soft sm:p-6">
            <div className="flex items-start gap-3">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-pink/[0.08] text-pink">
                <BookCopy size={18} aria-hidden="true" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-[9px] font-black tracking-[0.14em] text-pink">
                  SERIES {seriesContext.seriesOrder ? `#${seriesContext.seriesOrder}` : ""}
                </p>
                <Link
                  href={`/articles/series/${seriesContext.series.slug}`}
                  className="mt-1 inline-flex font-display text-[21px] font-semibold text-ink hover:text-pink"
                >
                  {seriesContext.series.title}
                </Link>
                {seriesContext.series.description && (
                  <p className="mt-2 text-[11px] font-bold leading-5 text-ink/45">
                    {seriesContext.series.description}
                  </p>
                )}
              </div>
            </div>
            {(seriesContext.previous || seriesContext.next) && (
              <div className="mt-5 grid gap-2 border-t border-pink/10 pt-4 sm:grid-cols-2">
                {seriesContext.previous ? (
                  <Link
                    href={`/articles/${seriesContext.previous.article.slug}`}
                    className="rounded-xl border border-ink/[0.07] px-3 py-3 text-[10px] font-black leading-5 text-ink/55 hover:border-pink/20 hover:text-pink"
                  >
                    <span className="block text-[8px] text-ink/30">← 前の記事</span>
                    {seriesContext.previous.article.title}
                  </Link>
                ) : <span />}
                {seriesContext.next && (
                  <Link
                    href={`/articles/${seriesContext.next.article.slug}`}
                    className="rounded-xl border border-ink/[0.07] px-3 py-3 text-right text-[10px] font-black leading-5 text-ink/55 hover:border-pink/20 hover:text-pink"
                  >
                    <span className="block text-[8px] text-ink/30">次の記事 →</span>
                    {seriesContext.next.article.title}
                  </Link>
                )}
              </div>
            )}
          </section>
        )}
        {relatedArticles.length > 0 && (
          <section className="mb-10 border-t border-pink/10 pt-9">
            <p className="text-[9px] font-black tracking-[0.16em] text-pink">RELATED ARTICLES</p>
            <h2 className="mt-2 font-display text-[24px] font-semibold text-ink">あわせて読みたい記事</h2>
            <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {relatedArticles.map((related) => (
                <Link
                  key={related.id}
                  href={`/articles/${related.slug}`}
                  className="group overflow-hidden rounded-2xl border border-pink/10 bg-white shadow-soft transition hover:-translate-y-0.5 hover:border-pink/25"
                >
                  <div className="aspect-[16/9] overflow-hidden bg-pink/[0.05]">
                    {related.coverImageUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={publicArticleImageUrl(related.coverImageUrl)}
                        alt={`${related.title}のアイキャッチ画像`}
                        loading="lazy"
                        className="h-full w-full object-cover transition duration-500 group-hover:scale-[1.03]"
                      />
                    ) : (
                      <span className="grid h-full place-items-center text-pink/35"><BookOpen size={24} /></span>
                    )}
                  </div>
                  <span className="block p-4">
                    <strong className="line-clamp-2 block text-[12px] font-black leading-6 text-ink group-hover:text-pink">
                      {related.title}
                    </strong>
                    <span className="mt-3 inline-flex items-center gap-1 text-[9px] font-black text-pink">
                      続きを読む
                      <ArrowRight size={11} />
                    </span>
                  </span>
                </Link>
              ))}
            </div>
          </section>
        )}
        <OfficialNotice />
        <Link
          href={listingPath}
          className="mt-7 inline-flex items-center gap-2 text-[12px] font-black text-pink hover:underline"
        >
          <ArrowLeft size={15} />
          {listingName}一覧へ戻る
        </Link>
      </div>
    </>
  );
}
