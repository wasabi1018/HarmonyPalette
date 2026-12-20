"use client";

import Link from "next/link";
import { ArrowRight, ChevronLeft, ChevronRight, Megaphone, Pause, Play } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { shuffled, type Creative, type Placement } from "@/lib/advertising/model";
import styles from "./shop-sponsor.module.css";

type Event = { id: string; placement: Placement; token: string; type: "click" | "impression"; click?: string };
type Tracking = ReturnType<typeof makeTracking>;
function makeTracking(placement: Placement) {
  let view: string;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const seen = new Set<string>();
  const pending: Event[] = [];
  function flush(exit = false) {
    clearTimeout(timer);
    if (!pending.length) return;
    const events = pending.splice(0, 30);
    const body = JSON.stringify({ view, events });
    if (exit && navigator.sendBeacon?.("/api/advertising/events", new Blob([body], { type: "application/json" }))) return;
    const send = () => fetch("/api/advertising/events", { method: "POST", body, headers: { "Content-Type": "application/json" }, keepalive: true });
    void send().then((res) => { if (res.status >= 500) return send(); }).catch(() => send().catch(() => undefined));
    if (pending.length) flush(exit);
  }
  return {
    flush,
    send(ad: Creative, type: Event["type"]) {
      if (!ad.token || !globalThis.crypto?.randomUUID) return;
      if (type === "impression") {
        if (seen.has(ad.id)) return;
        seen.add(ad.id);
      }
      view ??= crypto.randomUUID();
      pending.push({ id: ad.id, placement, token: ad.token, type, ...(type === "click" ? { click: crypto.randomUUID() } : {}) });
      if (type === "click") flush(true);
      else { clearTimeout(timer); timer = setTimeout(() => flush(), 450); }
    },
  };
}

function useTracking(placement?: Placement, preview?: boolean) {
  const [tracking] = useState(() => placement && !preview ? makeTracking(placement) : undefined);
  useEffect(() => {
    if (!tracking) return;
    const flush = () => tracking.flush(true);
    window.addEventListener("pagehide", flush);
    return () => { window.removeEventListener("pagehide", flush); flush(); };
  }, [tracking]);
  return tracking;
}

function useImpression(ad: Creative, tracking: Tracking | undefined, active: boolean) {
  const ref = useRef<HTMLAnchorElement>(null);
  useEffect(() => {
    const element = ref.current;
    if (!active || !tracking || !element || !window.IntersectionObserver) return;
    let visible = false;
    let timer: ReturnType<typeof setTimeout>;
    const check = () => {
      clearTimeout(timer);
      if (visible && document.visibilityState === "visible") timer = setTimeout(() => {
        if (visible && document.visibilityState === "visible") tracking.send(ad, "impression");
      }, 1000);
    };
    const observer = new IntersectionObserver(([entry]) => {
      const next = entry.isIntersecting && entry.intersectionRatio >= 0.5;
      if (next !== visible) { visible = next; check(); }
    }, { threshold: [0.5] });
    observer.observe(element);
    document.addEventListener("visibilitychange", check);
    return () => { observer.disconnect(); clearTimeout(timer); document.removeEventListener("visibilitychange", check); };
  }, [active, ad, tracking]);
  return ref;
}

function AdImage({ ad, className }: { ad: Creative; className: string }) {
  return ad.image ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={ad.image} alt={ad.alt} loading="lazy" decoding="async" className={className} />
  ) : <span aria-hidden className={className + " block bg-gradient-to-br from-[#ffe6ed] to-[#e8e2fb]"} />;
}

function textOnColor(hex: string) {
  const channels = (hex.match(/^#([\da-f]{2})([\da-f]{2})([\da-f]{2})$/i)?.slice(1) ?? ["ff", "f0", "f5"])
    .map((part) => parseInt(part, 16) / 255)
    .map((value) => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
  const [red, green, blue] = channels;
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue > 0.179 ? "#201a23" : "#ffffff";
}

function AdLink({ ad, active = true, tracking }: { ad: Creative; active?: boolean; tracking?: Tracking }) {
  const ref = useImpression(ad, tracking, active);
  const shop = ad.mode === "shop";
  return (
    <a ref={ref} href={ad.href || undefined} tabIndex={active && ad.href ? undefined : -1} aria-hidden={!active || undefined}
      target={ad.href ? "_blank" : undefined} rel="sponsored nofollow noopener noreferrer"
      onClick={() => active && tracking?.send(ad, "click")} onAuxClick={(event) => { if (active && event.button === 1) tracking?.send(ad, "click"); }}
      className={"block overflow-hidden rounded-xl border border-pink/15 bg-white text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-pink " + (shop ? "flex h-full flex-col" : "")}>
      {shop ? <>
        <div className="relative aspect-[4/3] overflow-hidden">
          <AdImage ad={ad} className="h-full w-full object-cover" />
          {ad.category && <span className="absolute left-2 top-2 max-w-[calc(100%-1rem)] truncate rounded-md bg-white/95 px-1.5 py-0.5 text-[11px] font-bold leading-4 text-[#923550]">{ad.category}</span>}
        </div>
        <div className="flex flex-1 flex-col px-2.5 py-2">
          <p className="line-clamp-2 break-words text-sm font-black leading-5">{ad.name}</p>
          <p className="mt-1 line-clamp-3 min-h-[3rem] break-words text-xs leading-4">{ad.description}</p>
          {ad.offer && <p className="break-words text-xs font-bold text-[#a43a63]">{ad.offer}</p>}
          <p className="mt-auto pt-1.5 text-xs font-bold text-[#a43a63]">詳しく見る →</p>
        </div>
      </> : ad.mode === "template" ?
        <div className="grid aspect-[3/1] grid-cols-[38%_62%] overflow-hidden" style={{ backgroundColor: ad.color, color: textOnColor(ad.color) }}>
          <AdImage ad={ad} className="h-full min-h-0 w-full object-cover" />
          <div className="flex min-w-0 flex-col justify-center gap-0.5 px-2 sm:gap-1 sm:px-5">
            <p className="truncate text-[10px] font-bold sm:text-sm">{ad.name}</p>
            <p className="line-clamp-2 text-[clamp(12px,3vw,26px)] font-black leading-tight">{ad.description}</p>
            <p className="truncate text-[10px] sm:text-sm">{ad.subcopy}</p>
          </div>
        </div>
        : <AdImage ad={ad} className="aspect-[3/1] w-full object-cover" />}
    </a>
  );
}

function OrderedSlot({ ads, current, placement, intervalMs = 5000, preview, playablePreview, tracking }: {
  ads: Creative[]; current: Creative[]; placement: Placement; intervalMs?: number; preview?: boolean; playablePreview?: boolean; tracking?: Tracking;
}) {
  // Server rendering and hydration start from the same data. Shuffle once after mount.
  const firstOrder = useRef(ads.map((ad) => ad.id));
  const [order, setOrder] = useState(firstOrder.current);
  useEffect(() => { if (!preview) setOrder(shuffled(firstOrder.current)); }, [preview]);
  const ordered = order.flatMap((id) => current.find((ad) => ad.id === id) ?? []);
  if (placement === "home-schedule") {
    return (
      <section aria-label="周辺のおすすめスポット（広告）" className="mx-auto w-full min-w-0 max-w-[1200px] px-4 py-5 sm:px-6 lg:px-8">
        <div className="mb-2 flex items-center justify-between gap-3">
          <h2 className="text-lg font-black text-ink">周辺のおすすめスポット</h2>
          <span className="shrink-0 text-xs text-ink/70">広告／PR</span>
        </div>
        <div className={styles.shopGridContainer}>
          <ul className={styles.shopGrid + (preview && ordered.length === 1 ? " " + styles.singleShopPreview : "")} aria-label="広告店舗">
            {ordered.map((ad) => <li key={ad.id} className="min-w-0"><AdLink ad={ad} tracking={tracking} /></li>)}
          </ul>
        </div>
      </section>
    );
  }
  return <Banner key={current.map((ad) => ad.id).join(",")} ads={ordered} intervalMs={intervalMs} tracking={tracking} preview={preview} playablePreview={playablePreview} />;
}

function Banner({ ads, intervalMs, tracking, preview, playablePreview }: { ads: Creative[]; intervalMs: number; tracking?: Tracking; preview?: boolean; playablePreview?: boolean }) {
  const [index, setIndex] = useState(1);
  const [paused, setPaused] = useState(false);
  const [hover, setHover] = useState(false);
  const [focused, setFocused] = useState(false);
  const [touching, setTouching] = useState(false);
  const [visible, setVisible] = useState(false);
  const [tab, setTab] = useState(false);
  const [reduced, setReduced] = useState(true);
  const [animate, setAnimate] = useState(false);
  const region = useRef<HTMLDivElement>(null);
  const touch = useRef<number | null>(null);
  const suppressClick = useRef(false);
  const size = ads.length;
  const multiple = size > 1;
  const canAutoplay = !preview || playablePreview;
  const liveIndex = (index - 1 + size) % size;
  useEffect(() => {
    const el = region.current;
    if (!el || !multiple) return;
    const observer = window.IntersectionObserver ? new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting)) : null;
    observer?.observe(el);
    const mq = matchMedia("(prefers-reduced-motion: reduce)");
    const visibility = () => setTab(document.visibilityState === "visible");
    const motion = () => setReduced(mq.matches);
    visibility();
    motion();
    document.addEventListener("visibilitychange", visibility);
    mq.addEventListener("change", motion);
    return () => { observer?.disconnect(); document.removeEventListener("visibilitychange", visibility); mq.removeEventListener("change", motion); };
  }, [multiple]);
  useEffect(() => {
    if (index > 0 && index <= size) return;
    const timer = setTimeout(() => { setAnimate(false); setIndex(index === 0 ? size : 1); }, reduced ? 0 : 420);
    return () => clearTimeout(timer);
  }, [index, reduced, size]);
  useEffect(() => {
    if (!multiple || paused || hover || focused || touching || !visible || !tab || reduced || !canAutoplay || index < 1 || index > size) return;
    const timer = setTimeout(() => { setAnimate(true); setIndex(index + 1); }, intervalMs);
    return () => clearTimeout(timer);
  }, [canAutoplay, multiple, paused, hover, focused, touching, visible, tab, reduced, index, size, intervalMs]);
  function move(next: number) {
    if (index < 1 || index > size) return;
    setAnimate(!reduced);
    setIndex(next);
  }
  return (
    <section aria-label="スポンサーバナー" className="mx-auto w-full min-w-0 max-w-[776px] px-4 py-5 sm:px-6">
      <p className="mb-1 text-right text-xs text-ink/70">広告／PR</p>
      <div ref={region} className="overflow-hidden rounded-xl" style={{ touchAction: "pan-y" }}
        onPointerEnter={(event) => { if (event.pointerType === "mouse" && matchMedia("(hover: hover)").matches) setHover(true); }}
        onFocus={() => setFocused(true)} onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false); }}
        onPointerDown={(event) => { if (multiple) { touch.current = event.clientX; suppressClick.current = false; setTouching(true); } }}
        onPointerLeave={() => { setHover(false); touch.current = null; setTouching(false); }}
        onPointerCancel={() => { touch.current = null; setTouching(false); }}
        onPointerUp={(event) => {
          const delta = touch.current === null ? 0 : event.clientX - touch.current;
          touch.current = null;
          setTouching(false);
          if (Math.abs(delta) > 40) { suppressClick.current = true; move(index + (delta < 0 ? 1 : -1)); }
        }}
        onClickCapture={(event) => { if (suppressClick.current && event.detail > 0) { event.preventDefault(); event.stopPropagation(); suppressClick.current = false; } }}>
        {multiple ? (
          <div className="flex" style={{ transform: "translateX(-" + index * 100 + "%)", transition: animate && !reduced ? "transform 400ms ease" : undefined }}>
            {[ads[size - 1], ...ads, ads[0]].map((ad, item) => (
              <div key={ad.id + ":" + item} className="w-full shrink-0" inert={item !== index}>
                <AdLink ad={ad} active={item === index} tracking={item === 0 || item > size ? undefined : tracking} />
              </div>
            ))}
          </div>
        ) : <AdLink ad={ads[0]} tracking={tracking} />}
      </div>
      {multiple && <div className="flex items-center justify-center gap-1 text-ink"
        onPointerEnter={(event) => { if (!preview && event.pointerType === "mouse" && matchMedia("(hover: hover)").matches) setHover(true); }}
        onPointerLeave={() => setHover(false)}>
        <button type="button" aria-label="前の広告" onClick={() => move(index - 1)} className="grid size-11 place-items-center"><ChevronLeft size={20} /></button>
        {ads.map((ad, item) => (
          <button key={ad.id} type="button" aria-label={String(item + 1) + "番目の広告"} aria-current={liveIndex === item || undefined} onClick={() => move(item + 1)} className="grid h-11 w-8 place-items-center">
            <span className={"size-2.5 rounded-full " + (liveIndex === item ? "bg-[#a43a63]" : "bg-ink/25")} />
          </button>
        ))}
        <button type="button" aria-label="次の広告" onClick={() => move(index + 1)} className="grid size-11 place-items-center"><ChevronRight size={20} /></button>
        {canAutoplay && <button type="button" aria-label={paused ? (preview ? "自動切り替えを再生" : "自動切り替えを再開") : "自動切り替えを一時停止"} disabled={reduced} onClick={() => setPaused(!paused)} className={"grid size-11 place-items-center " + (reduced ? "invisible" : "")}>{paused ? <Play size={17} /> : <Pause size={17} />}</button>}
      </div>}
    </section>
  );
}

function RecruitmentBanner() {
  return <section aria-label="広告掲載のご案内" className="mx-auto w-full min-w-0 max-w-[776px] px-4 py-5 sm:px-6">
    <Link href="/advertising" className="group relative isolate flex aspect-[3/1] min-h-[108px] w-full items-center gap-3 overflow-hidden rounded-2xl border border-[#e9b3ca] bg-gradient-to-br from-[#fff8f4] via-[#fff0f5] to-[#f1e6fa] px-3 py-2.5 text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#a43a63] sm:gap-6 sm:px-7">
      <div aria-hidden="true" className="relative flex aspect-square w-[22%] max-w-[116px] shrink-0 items-center justify-center rounded-full border border-white/90 bg-white/80 text-[#a43a63] shadow-sm">
        <Megaphone className="h-[58%] w-[58%] -rotate-12" strokeWidth={1.6} />
        <span className="absolute -right-0.5 top-1.5 h-2 w-2 rounded-full bg-[#e9a63e] sm:h-3 sm:w-3" />
        <span className="absolute bottom-1 left-1 h-2 w-2 rounded-full bg-[#ad97c7]" />
      </div>
      <div className="min-w-0 flex-1">
        <p className="text-[11px] font-bold text-[#a43a63] sm:text-sm">Harmony Palette</p>
        <h2 className="mt-0.5 flex flex-wrap text-[clamp(16px,4.7vw,29px)] font-black leading-tight text-[#913354]"><span className="whitespace-nowrap">広告掲載・</span><span className="whitespace-nowrap">スポンサー募集</span></h2>
        <p className="mt-1 text-[11px] leading-snug sm:text-sm">お店やサービスを来園予定の方へ</p>
        <span className="mt-1.5 inline-flex items-center gap-1 rounded-full bg-[#a43a63] px-2.5 py-1 text-[11px] font-bold text-white group-hover:bg-[#873252] sm:px-4 sm:text-sm">掲載プランを見る<ArrowRight className="h-3.5 w-3.5" aria-hidden /></span>
      </div>
    </Link>
  </section>;
}

export function SponsorSlot({ ads, placement, intervalMs, preview, playablePreview, recruitment, fallback }: {
  ads: Creative[]; placement: Placement; intervalMs?: number; preview?: boolean; playablePreview?: boolean; recruitment?: boolean; fallback?: React.ReactNode;
}) {
  const tracking = useTracking(placement, preview);
  const [clock, setClock] = useState(0);
  useEffect(() => {
    if (preview || !ads.some((ad) => ad.expiresAt)) return;
    let timer: ReturnType<typeof setTimeout>;
    const update = () => {
      clearTimeout(timer);
      const now = Date.now();
      setClock(now);
      const next = Math.min(...ads.flatMap((ad) => {
        const expires = ad.expiresAt ? Date.parse(ad.expiresAt) : 0;
        return expires > now ? [expires] : [];
      }));
      if (Number.isFinite(next)) timer = setTimeout(update, Math.min(next - now + 10, 86400000));
    };
    update();
    document.addEventListener("visibilitychange", update);
    return () => { clearTimeout(timer); document.removeEventListener("visibilitychange", update); };
  }, [ads, preview]);
  const current = !preview && clock ? ads.filter((ad) => !ad.expiresAt || Date.parse(ad.expiresAt) > clock) : ads;
  if (!current.length) return recruitment && placement !== "home-schedule" && !preview ? <RecruitmentBanner /> : fallback ?? null;
  return <OrderedSlot key={ads.map((ad) => ad.id).join(",")} ads={ads} current={current} placement={placement} intervalMs={intervalMs} preview={preview} playablePreview={playablePreview} tracking={tracking} />;
}
