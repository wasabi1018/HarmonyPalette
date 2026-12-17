"use client";
import type { ArticleTravel } from "@/lib/travel/spots";
export function ArticleTravelFields({ value, onChange, showHotelGuideOption }: { value: ArticleTravel; onChange: (value: ArticleTravel) => void; showHotelGuideOption: boolean }) {
  return (
    <section className="mt-6 rounded-xl border border-pink/15 bg-white p-4">
      <h2 className="text-sm font-black text-ink">{showHotelGuideOption ? "PR表記と周辺ホテルへの案内" : "PR表記"}</h2>
      <label className="grid gap-1 text-sm font-bold text-ink">
        PR表記・広告主情報
        <textarea value={value.disclosure} maxLength={1000} onChange={event => onChange({ ...value, disclosure: event.target.value })} className="min-h-20 rounded-xl border border-pink/20 bg-white px-3 py-2 font-normal" placeholder="広告主名、画像提供元・権利情報など" />
      </label>
      {showHotelGuideOption && <label className="mt-3 flex min-h-11 items-center gap-2 text-xs font-bold text-ink">
        <input type="checkbox" checked={value.showHotelGuide === true} onChange={e => onChange({ ...value, showHotelGuide: e.target.checked })} />
        記事末尾に「周辺ホテルを探す」の案内を表示する
      </label>}
    </section>
  );
}
