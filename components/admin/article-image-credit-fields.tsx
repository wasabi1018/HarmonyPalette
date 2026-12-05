import { articleImageCreditMaxLength, type ArticleImageCredit } from "@/lib/articles/image-credit";

export function ArticleImageCreditFields({ value, onChange }: {
  value: ArticleImageCredit;
  onChange: (credit: ArticleImageCredit) => void;
}) {
  return (
    <div className="mt-2 grid gap-2 sm:grid-cols-[1fr_auto]">
      <label className="block text-[10px] font-bold text-ink/65">
        コピーライト・提供元
        <input
          value={value.text}
          maxLength={articleImageCreditMaxLength}
          onChange={(event) => onChange({ ...value, text: event.target.value })}
          placeholder="© 権利者名、写真提供：○○"
          className="mt-1 min-h-10 w-full rounded-lg border border-ink/15 bg-white px-2 text-xs font-normal"
        />
      </label>
      <label className="block text-[10px] font-bold text-ink/65">
        表示位置
        <select
          value={value.placement}
          onChange={(event) => onChange({ ...value, placement: event.target.value === "overlay" ? "overlay" : "below" })}
          className="mt-1 min-h-10 w-full rounded-lg border border-ink/15 bg-white px-2 text-xs font-normal"
        >
          <option value="below">画像の下</option>
          <option value="overlay">画像の右下に重ねる</option>
        </select>
      </label>
    </div>
  );
}
