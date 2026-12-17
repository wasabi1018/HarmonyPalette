import { ChevronDown, ChevronRight, Eye, MousePointer2, Percent } from "lucide-react";

const metrics = [
  { label: "表示回数", description: "表示中のタブで広告の半分以上が1秒以上見えた回数。同じページ表示内では広告・掲載位置ごとに1回です。", Icon: Eye },
  { label: "クリック数", description: "掲載された広告がクリックされた回数です。", Icon: MousePointer2 },
  { label: "クリック率（CTR）", description: "表示回数のうち、クリックにつながった割合です。表示100回で3クリックなら3%です。", Icon: Percent },
] as const;

const schedule = [
  { day: "掲載初月の8日", title: "初回簡易レポート", period: "1日〜7日分", description: "掲載開始後の反応を確認できます。" },
  { day: "毎月15日", title: "中間レポート", period: "1日〜14日分", description: "日ごと・掲載場所ごとの反応を確認できます。" },
  { day: "翌月1日", title: "確定レポート", period: "掲載月の1日〜末日分", description: "1か月分の結果をまとめます。前月の実績がある場合は比較も掲載します。" },
] as const;

export function AdvertisingReportOverview() {
  return <section id="performance-report" className="scroll-mt-24">
    <h2 className="text-2xl font-black">広告効果レポート</h2>
    <p className="mt-2 text-sm text-ink/80">店舗紹介スポンサーとバナースポンサーの掲載結果をメールでお届けします。</p>

    <h3 className="mt-5 text-base font-black">レポートでわかること</h3>
    <dl className="mt-2 grid gap-2.5 sm:grid-cols-3">
      {metrics.map(({ label, description, Icon }) => (
        <div key={label} className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 rounded-xl border border-pink/15 bg-white p-3">
          <span aria-hidden="true" className="row-span-2 grid size-9 place-items-center rounded-full bg-[#fff0f5] text-[#923550]">
            <Icon size={18} />
          </span>
          <dt className="text-sm font-black">{label}</dt>
          <dd className="text-xs leading-5 text-ink/80">{description}</dd>
        </div>
      ))}
    </dl>

    <h3 className="mt-5 text-base font-black">メールが届くタイミング</h3>
    <ol className="mt-2.5 grid gap-x-6 gap-y-8 md:grid-cols-3">
      {schedule.map(({ day, title, period, description }, index) => (
        <li key={day} className="relative rounded-2xl border border-pink/20 bg-[#fff6f9] p-4">
          <p className="text-xs font-bold text-[#923550]">{day}</p>
          <h4 className="text-base font-black leading-6">{title}</h4>
          <p className="mt-1 text-xs font-bold text-ink/80">集計期間　{period}</p>
          <p className="mt-1 text-sm leading-6">{description}</p>
          {index < schedule.length - 1 && <>
            <ChevronDown aria-hidden="true" size={20} className="absolute -bottom-7 left-6 text-[#923550] md:hidden" />
            <ChevronRight aria-hidden="true" size={20} className="absolute -right-[23px] top-1/2 hidden -translate-y-1/2 text-[#923550] md:block" />
          </>}
        </li>
      ))}
    </ol>
  </section>;
}
