"use client";

import Link from "next/link";
import Script from "next/script";
import { Instagram } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { deadline, inquiryEstimate, inquiryPlanIds, inquiryTotalLabel, jstDay, planDetails, planMonths, quotePrice, webKind, yen, type Follower, type InquirySelection, type Plan, type PlanId } from "@/lib/advertising/model";
import { AdvertisingPlanPreview } from "./advertising-plan-preview";

const categories = [["web", "Web広告"], ["instagram", "Instagram広告"]] as const;
const field = "min-h-11 w-full rounded-xl border border-pink/25 bg-white px-3 py-2 text-ink";
const link = "inline-flex min-h-11 items-center rounded-full bg-[#a43a63] px-5 text-sm font-bold text-white hover:bg-[#883052]";
const box = "rounded-2xl border border-pink/15 bg-white p-4 sm:p-5";
type Available = { month: string; shop: number; banner: number };
type Turnstile = { render: (node: HTMLElement, options: Record<string, unknown>) => string; reset: (id: string) => void; remove: (id: string) => void };

export function AdvertisingOffers({ plans, follower, availability, industries, siteKey, accepting, afterAvailability }: {
  plans: Plan[]; follower: Follower | null; availability: Available[]; industries: string[]; siteKey: string; accepting: boolean;
  afterAvailability: ReactNode;
}) {
  const [category, setCategory] = useState<typeof categories[number][0]>("web");
  const [selected, setSelected] = useState<InquirySelection[]>([]);
  const [targetMonth, setTargetMonth] = useState(availability[0]?.month ?? "");
  const [receipt, setReceipt] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [script, setScript] = useState(false);
  const [token, setToken] = useState("");
  const widget = useRef<HTMLDivElement>(null);
  const formSection = useRef<HTMLElement>(null);
  const handle = useRef<string | null>(null);
  const key = useRef<string | null>(null);
  const sending = useRef(false);
  const available = availability.find((item) => item.month === targetMonth);
  const estimate = inquiryEstimate(plans, selected, follower);
  const widgetApi = () => (window as unknown as { turnstile?: Turnstile }).turnstile;

  useEffect(() => {
    if (!script || !widget.current || !siteKey || receipt) return;
    const api = widgetApi();
    if (!api) return;
    const instance = api.render(widget.current, {
      sitekey: siteKey, action: "advertising_inquiry", size: "flexible", callback: setToken,
      "expired-callback": () => setToken(""), "error-callback": () => { setToken(""); setError("本人確認を読み込めません。再読み込みしてお試しください。"); },
    });
    handle.current = instance;
    return () => { api.remove(instance); handle.current = null; };
  }, [script, siteKey, receipt]);

  function choose(plan: PlanId, duration = 1) {
    setSelected((current) => [...current.filter((item) => item.plan !== plan), { plan, months: duration, start_month: webKind(plan) ? current.find((item) => item.plan === plan)?.start_month ?? targetMonth : null }]);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (sending.current || !token || !selected.length) return;
    sending.current = true;
    setBusy(true); setError("");
    const fields = Object.fromEntries(new FormData(event.currentTarget));
    key.current ??= crypto.randomUUID();
    try {
      const response = await fetch("/api/advertising/inquiry", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...fields, id: key.current, selections: selected, token, consent: fields.consent === "on" }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error);
      setReceipt(result.number);
      formSection.current?.focus();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "送信できませんでした。");
      if (handle.current) widgetApi()?.reset(handle.current);
      setToken("");
    } finally { sending.current = false; setBusy(false); }
  }

  return <>
    <section id="plans" className="scroll-mt-24">
      <h2 className="text-2xl font-black">広告掲載・PRプラン</h2>
      <div role="group" aria-label="広告プランの種類" className="mt-3 grid w-full max-w-[520px] grid-cols-2 gap-1.5 sm:gap-2">
        {categories.map(([key, label]) => <button key={key} type="button" aria-pressed={key === category} onClick={() => setCategory(key)}
          className={"min-h-11 rounded-full border px-1 py-1.5 text-xs font-bold leading-tight focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#a43a63] focus-visible:ring-offset-2 sm:px-3 sm:text-sm " + (key === category ? "border-[#a43a63] bg-[#a43a63] text-white" : "border-pink/20 bg-white text-ink hover:bg-[#fff2f7]")}>{label}</button>)}
      </div>
      {category !== "web" && <p className="mt-3 text-sm leading-7">
        {follower ? "料金算定の基準 " + follower.count.toLocaleString("ja-JP") + "人（" + jstDay(new Date(follower.acquired_at)) + "取得" + (Date.now() - Date.parse(follower.acquired_at) > 7 * 86400000 ? "・参考価格" : "") + "）" : "フォロワー数は正式見積もり時に確認します。"}
        {" "}すべて税込。現地訪問・撮影・交通費・体験費等は個別にお見積もりします。
      </p>}
      <p className="mt-3 text-sm text-ink/75">掲載イメージは、架空の店舗を例にしています。</p>
      <p className="mt-2 text-sm font-bold text-[#a43a63]">全プランにInstagramストーリーズでのPRが含まれます。Web広告とInstagram広告を自由に組み合わせてご相談いただけます。</p>
      <div className="mt-4 grid gap-3 md:grid-cols-2">
        {inquiryPlanIds.filter((id) => planDetails[id][1] === category).map((id) => {
          const [name, , content, place, metrics] = planDetails[id];
          const durations = planMonths(id);
          const base = quotePrice(plans, id, 1, follower);
          const rate = plans.find((row) => row.id === id)?.follower_half_yen;
          const isSponsor = id === "shop" || id === "banner";
          const annual = isSponsor ? quotePrice(plans, id, 12, follower) : null;
          const monthsLabel = webKind(id) ? (durations.length > 1 ? durations.join("・") + "か月" : "1か月") : id === "ig-story" ? "24時間" : id.startsWith("ig-") && id !== "ig-visit" ? "フィード・リールは原則6か月以上、ストーリーズは24時間" : "個別にご相談";
          return <article key={id} className={box + " min-w-0"}>
            <h3 className="text-lg font-black">{name}</h3>
            <p className="mt-1 text-xl font-black text-[#a43a63]">{base ? (webKind(id) ? "月額" : "") + yen(base.total) + (id.startsWith("article-") ? "〜" : "") + "（税込）" : "お見積もり"}</p>
            {rate != null && <p className="text-xs">Instagram分の基本料金はフォロワー数 × {rate / 2}円です。</p>}
            <p className="mt-2 text-sm leading-6">{content}</p>
            <dl className="my-3 grid grid-cols-[4rem_1fr] gap-1.5 text-sm"><dt className="font-bold">掲載場所</dt><dd>{place}</dd><dt className="font-bold">掲載期間</dt><dd>{monthsLabel}</dd><dt className="font-bold">効果測定</dt><dd>{metrics}</dd></dl>
            {isSponsor && <div className="mb-4 rounded-xl border border-pink/25 bg-[#fff0f5] p-3">
              <div className="flex items-center gap-2">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white text-[#a43a63]"><Instagram className="h-5 w-5" aria-hidden /></span>
                <p className="flex flex-wrap gap-x-1 text-xs font-bold text-[#a43a63]"><span className="whitespace-nowrap">スポンサー限定特典</span><span className="whitespace-nowrap">追加料金なし</span></p>
              </div>
              <h4 className="mt-2 flex flex-wrap gap-x-1 font-black leading-relaxed"><span className="whitespace-nowrap">Instagramストーリーズで</span><span className="whitespace-nowrap">月1回ご紹介</span></h4>
              <p className="mt-2 text-sm leading-relaxed">掲載期間中、毎月1回、提供いただいた写真や広告素材を使用して1枚程度の店舗・サービス紹介を投稿します。リンクやメンションを掲載し、投稿日は運営者が調整します。</p>
            </div>}
            {!isSponsor && <div className="mb-4 rounded-xl border border-pink/25 bg-[#fff0f5] p-3"><h4 className="flex flex-wrap items-center gap-2 font-black text-[#a43a63]"><Instagram className="h-5 w-5 shrink-0" aria-hidden /><span>ストーリーズPR付き</span></h4><p className="mt-1 text-sm leading-relaxed">{id.startsWith("article-") ? "記事公開に合わせて" : "投稿に合わせて"}Instagramストーリーズでも1回ご紹介します。</p></div>}
            {isSponsor && base && <div className="mb-4 rounded-xl border border-pink/20 bg-[#fff8fa] p-3">
              <h4 className="font-black text-[#a43a63]">長期契約でお得に掲載</h4>
              {annual && annual.discount > 0 && <div className="mt-1 text-sm font-bold"><p className="flex flex-wrap gap-x-1"><span className="whitespace-nowrap">12か月契約なら</span><span className="whitespace-nowrap">年間{yen(annual.discount)}お得！</span></p>{annual.discount === base.total * 2 && <p className="mt-0.5">（2か月分無料相当）</p>}</div>}
              <p className="mt-1 text-xs leading-relaxed"><span className="inline-block whitespace-nowrap">税込・契約期間分を一括前払い。</span><span className="inline-block whitespace-nowrap">月額換算は1円単位</span><span className="inline-block whitespace-nowrap">（四捨五入）です。</span></p>
              <div className="mt-3 space-y-2">
                {durations.map((duration) => {
                  const price = quotePrice(plans, id, duration, follower);
                  if (!price) return null;
                  const savings = price.discount > 0;
                  return <a key={duration} href="#inquiry" onClick={() => choose(id, duration)} aria-label={`${duration}か月プラン ${yen(price.total)}で相談`} className={`block rounded-lg border p-3 focus-visible:ring-2 focus-visible:ring-[#a43a63] ${duration === 12 && savings ? "border-[#a43a63] bg-white" : "border-pink/15 bg-white"}`}>
                    <div className="flex flex-wrap items-center justify-between gap-1.5"><span className="font-bold">{duration}か月</span>{savings && <span className="rounded-full bg-[#fff0f5] px-2 py-1 text-xs font-bold text-[#a43a63]">{yen(price.discount)}お得（約{Math.round(price.discount / price.standalone * 100)}%OFF）</span>}</div>
                    <div className="mt-1 flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1"><span className="text-sm">月額換算 <strong className="text-lg text-[#a43a63]">{price.total % duration ? "約" : ""}{yen(Math.round(price.total / duration))}</strong></span><span className="text-sm font-bold">総額 {yen(price.total)}</span></div>
                    <span className="mt-1 block text-right text-xs font-bold text-[#a43a63] underline underline-offset-2">この期間で相談する →</span>
                  </a>;
                })}
              </div>
            </div>}
            <AdvertisingPlanPreview plan={id} />
            {(!isSponsor || !base) && <div className="flex flex-wrap gap-x-3 gap-y-1">
              {durations.map((duration) => {
                const price = quotePrice(plans, id, duration, follower);
                return <a key={duration} href="#inquiry" onClick={() => choose(id, duration)} className="inline-flex min-h-11 flex-col justify-center text-sm font-bold text-[#a43a63] underline underline-offset-4">
                  {durations.length > 1 ? duration + "か月で相談" + (price ? " " + yen(price.total) : "") : "このプランについて相談する"}
                </a>;
              })}
            </div>}
          </article>;
        })}
      </div>
    </section>
    <section id="availability" className="scroll-mt-24">
      <h2 className="text-2xl font-black">広告枠の空き状況</h2>
      {available ? <>
        <label className="mt-4 block max-w-xs text-sm font-bold">掲載希望月
          <select className={field + " mt-1"} value={targetMonth} onChange={(event) => setTargetMonth(event.target.value)}>
            {availability.map(({ month }) => <option key={month} value={month}>{month.slice(0, 7).replace("-", "年")}月</option>)}
          </select>
        </label>
        <div className="mt-3 grid gap-3 sm:grid-cols-2" aria-live="polite">
          {(["shop", "banner"] as const).map((type) => <div key={type} className={box}><p className="font-bold">{planDetails[type][0]}</p>
            <p className="mt-1 font-bold text-[#a43a63]">{available[type] > 0 ? "残り " + available[type] + "枠" : "満枠"}</p>
            <p className="text-sm">{type === "shop" ? "全6枠" : "全3枠"}{available[type] <= 0 ? "・翌月以降をご確認ください。" : ""}</p></div>)}
        </div>
        <p className="mt-3 text-sm">申し込み・更新回答期限 {deadline(available.month, 20)}。期限後の掲載はご相談ください。</p>
      </> : <p className="mt-3 text-sm">空き状況を確認できません。時間をおいてご確認ください。</p>}
    </section>
    {afterAvailability}
    <section id="inquiry" ref={formSection} tabIndex={-1} className="scroll-mt-24 rounded-3xl bg-[#fff0f5] p-4 sm:p-7">
      <h2 className="text-2xl font-black">広告掲載のお問い合わせ</h2>
      {receipt !== null ? <div className="mt-4" role="status"><p className="font-bold">お問い合わせを受け付けました（受付番号 {receipt}）。</p><p className="mt-2 text-sm">メールでご連絡します。正式契約と掲載枠の確保は、条件の合意と掲載承認を経て行います。</p></div> :
        !accepting ? <p className="mt-3 text-sm">現在、フォームからの受付を停止しています。</p> :
        <form onSubmit={submit} className="mt-4 grid gap-4 sm:grid-cols-2">
          <Script id="advertising-turnstile" src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit" strategy="lazyOnload" onReady={() => setScript(true)} onError={() => setError("本人確認を読み込めませんでした。")} />
          {([["name", "会社名・店舗名", "text", 100, true, "organization"], ["contact", "担当者名", "text", 80, true, "name"], ["email", "メールアドレス", "email", 254, true, "email"], ["phone", "電話番号（任意）", "tel", 35, false, "tel"], ["website", "WebサイトURL（任意）", "url", 1000, false, "url"], ["instagram", "Instagram URL（任意）", "url", 1000, false, "off"]] as const).map(([name, label, type, max, required, auto]) =>
            <label key={name} className="text-sm font-bold">{label}<input name={name} type={type} maxLength={max} required={required} autoComplete={auto} className={field + " mt-1"} /></label>)}
          <label className="text-sm font-bold">業種<select name="industry" required defaultValue="" className={field + " mt-1"}><option value="" disabled>選択してください</option>{industries.map((industry) => <option key={industry}>{industry}</option>)}</select></label>
          <fieldset className="min-w-0 space-y-3 sm:col-span-2"><legend className="text-sm font-bold">希望広告プラン（複数選択可）</legend>
            {categories.map(([group, label]) => <div key={group} className="rounded-xl border border-pink/20 bg-white p-3"><h3 className="font-bold">{label}</h3>
              {inquiryPlanIds.filter((id) => planDetails[id][1] === group).map((id) => {
                const item = selected.find((entry) => entry.plan === id);
                return <div key={id} className="mt-2 border-t border-pink/10 pt-2">
                  <label className="flex min-h-11 items-center gap-2 text-sm font-bold"><input type="checkbox" checked={Boolean(item)} onChange={(event) => event.target.checked ? choose(id) : setSelected((current) => current.filter((entry) => entry.plan !== id))} />{planDetails[id][0]}</label>
                  {item && webKind(id) && <div className="grid gap-2 pb-2 sm:grid-cols-2">
                    <label className="text-sm">希望掲載開始月<select required value={item.start_month ?? ""} onChange={(event) => setSelected((current) => current.map((entry) => entry.plan === id ? { ...entry, start_month: event.target.value } : entry))} className={field + " mt-1"}>{availability.map(({ month }) => <option key={month} value={month}>{month.slice(0, 7)}</option>)}</select></label>
                    <label className="text-sm">希望契約期間<select value={item.months} onChange={(event) => setSelected((current) => current.map((entry) => entry.plan === id ? { ...entry, months: Number(event.target.value) } : entry))} className={field + " mt-1"}>{planMonths(id).map((duration) => <option key={duration} value={duration}>{duration}か月</option>)}</select></label>
                  </div>}
                </div>;
              })}
            </div>)}
          </fieldset>
          {!!selected.length && <div aria-live="polite" className="rounded-xl border border-pink/25 bg-white p-4 sm:col-span-2"><h3 className="font-black">選択内容と概算料金（税込）</h3><ul className="mt-2 space-y-2 text-sm">{estimate.items.map((item) => <li key={item.plan} className="flex flex-wrap justify-between gap-x-3"><span>{planDetails[item.plan][0]}{item.start_month && `（${item.start_month.slice(0, 7)}から${item.months}か月）`}<span className="block text-xs text-ink/75">ストーリーズ{item.storyPosts}回付き</span></span><strong>{item.total === null ? "個別見積もり" : yen(item.total) + (item.plan.startsWith("article-") ? "〜" : "")}</strong></li>)}</ul><p className="mt-3 border-t border-pink/20 pt-3 font-black text-[#a43a63]">概算合計 {inquiryTotalLabel(estimate)}</p><p className="mt-1 text-xs">正式な料金・制作内容・複数プランの割引は個別にご相談ください。</p></div>}
          <label hidden>ウェブサイト確認<input name="website_check" autoComplete="off" tabIndex={-1} /></label>
          <label className="text-sm font-bold sm:col-span-2">お問い合わせ内容<textarea name="message" required maxLength={2500} rows={5} className={field + " mt-1"} /></label>
          <label className="flex items-start gap-2 text-sm sm:col-span-2"><input name="consent" type="checkbox" required className="mt-1" /><span><Link href="/privacy" className="font-bold underline">プライバシーポリシー</Link>に同意する</span></label>
          <div ref={widget} className="max-w-[320px] sm:col-span-2" />
          {error && <p role="alert" className="text-sm text-red-800 sm:col-span-2">{error}</p>}
          <div><button disabled={!token || busy || !selected.length} type="submit" className={link + " disabled:cursor-not-allowed disabled:opacity-50"}>{busy ? "送信中…" : "問い合わせを送信する"}</button></div>
        </form>}
    </section>
  </>;
}
