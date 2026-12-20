import Link from "next/link";
import { ArrowDown, ArrowRight, CalendarDays, CheckCircle2, FileText, Image, Mail, Settings, ShieldAlert, Wallet, Instagram, Megaphone, BarChart3 } from "lucide-react";

const steps = [
  { title: "問い合わせを受け付ける", text: "Gmailで内容を確認し、メールで返信。問い合わせを新しい広告主に登録するか、既存広告主に紐付けます。", tab: "inquiries", link: "問い合わせ・広告主", icon: Mail },
  { title: "見積もり・契約を登録", text: "空き枠を確認し、問い合わせの希望プランごとに開始月・期間を選んで契約を登録。必要なら期限付きで仮押さえします。", tab: "contracts", link: "契約・入金・素材", icon: CalendarDays },
  { title: "見積書を発行して送付", text: "書類の種別・宛先・金額を確認し正式発行。PDFを確認してから送付キューを登録します。", tab: "documents", link: "書類", icon: FileText },
  { title: "条件合意・請求", text: "メールで掲載条件を合意したら、契約の「合意を記録」を確定。書類から請求書を発行・送付します。", tab: "contracts", link: "契約を確認", icon: CheckCircle2 },
  { title: "入金を確認", text: "銀行口座で実際の振込を確認し、「入金を記録」で日付と金額を登録。必要に応じ領収書を発行します。", tab: "contracts", link: "入金を登録", icon: Wallet },
  { title: "広告素材を登録・審査", text: "写真・文言・リンクと利用許諾を確認。プレビューで表示をチェックし、「審査承認・既存素材と交代」を実行します。", tab: "contracts", link: "素材を登録", icon: Image },
  { title: "掲載を承認", text: "入金額と素材審査を確認し、「素材・提供内容の審査完了を記録」と「掲載を承認」を確定します。", tab: "contracts", link: "掲載を承認", icon: Megaphone },
];

function GuideLink({ tab, children }: { tab: string; children: React.ReactNode }) {
  return <Link href={`/admin/advertising?tab=${tab}`} className="inline-flex min-h-11 items-center gap-1 text-sm font-bold text-[#a43a63] underline decoration-pink/40 underline-offset-4">{children}<ArrowRight aria-hidden className="h-4 w-4 shrink-0" /></Link>;
}

const schedule = [
  { day: "前月20日", title: "申込・更新回答期限", text: "空き枠と更新の意向を確認", auto: false },
  { day: "前月25日", title: "入金・素材提出期限", text: "未完了の案件を確認", auto: false },
  { day: "前月26日〜末日", title: "掲載準備", text: "審査・契約承認を完了", auto: false },
  { day: "1日", title: "掲載開始", text: "条件を満たす広告を公開・開始通知", auto: true },
  { day: "8日", title: "初回簡易レポート", text: "初月のみ・1〜7日の実績", auto: true },
  { day: "15日", title: "中間レポート・更新案内", text: "1〜14日の実績／終了月は更新案内を同梱", auto: true },
  { day: "翌月1日", title: "確定レポート", text: "前月の実績を集計・終了済み契約にも送信", auto: true },
];

export function AdminOperationsGuide() {
  return <div className="space-y-6">
    <section className="rounded-2xl border border-pink/20 bg-white p-4 sm:p-6">
      <h2 className="text-xl font-black">広告事業の運用ガイド</h2>
      <p className="mt-2 text-sm leading-relaxed">Gmailでのやり取りから掲載終了まで、管理画面で行う作業と自動処理の流れを確認できます。</p>
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <div className="rounded-xl bg-[#fff1f5] p-4"><p className="font-bold text-[#a43a63]">運営者が対応</p><p className="mt-1 text-sm">契約交渉・書類発行・入金確認・素材審査・投稿制作</p></div>
        <div className="rounded-xl bg-emerald-50 p-4"><p className="font-bold text-emerald-800">システム自動処理</p><p className="mt-1 text-sm">広告公開・終了・集計・定期メール・媒体実績更新</p></div>
      </div>
    </section>

    <section className="rounded-2xl border border-pink/20 bg-white p-4 sm:p-6">
      <h2 className="flex items-center gap-2 text-lg font-black"><Settings className="h-5 w-5 shrink-0 text-[#a43a63]" aria-hidden />運用開始前の確認</h2>
      <ul className="mt-3 space-y-2 text-sm leading-relaxed">
        <li>□ 発行者情報・振込先・税務条件を確認し、書類を正式発行できる状態にする。</li>
        <li>□ 広告掲載規約の内容を確認し、正式公開する。</li>
        <li>□ 広告枠・料金・掲載位置・メール送信設定を確認する。</li>
        <li>□ テストメールの受信と媒体実績・フォロワー数の取得または手動登録を確認する。</li>
      </ul>
      <div className="mt-2 flex flex-wrap gap-x-5"><GuideLink tab="settings">設定</GuideLink><GuideLink tab="media">媒体実績</GuideLink><GuideLink tab="mail">メール・エラー</GuideLink></div>
    </section>

    <section className="rounded-2xl border border-pink/20 bg-white p-4 sm:p-6">
      <h2 className="text-lg font-black">Web広告の掲載までの流れ</h2>
      <p className="mt-1 text-sm">店舗紹介・バナースポンサーの共通手順</p>
      <ol className="mt-4 space-y-2">
        {steps.map(({ title, text, tab, link, icon: Icon }, index) => <li key={title}>
          <div className="flex gap-3 rounded-xl border border-pink/20 bg-[#fff8fa] p-3 sm:p-4">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#a43a63] text-white"><Icon className="h-5 w-5" aria-hidden /></div>
            <div className="min-w-0 flex-1"><h3 className="font-bold">{index + 1}. {title}</h3><p className="mt-1 text-sm leading-relaxed">{text}</p><GuideLink tab={tab}>{link}</GuideLink></div>
          </div>
          <ArrowDown aria-hidden className="mx-auto mt-2 h-5 w-5 text-[#a43a63]" />
        </li>)}
        <li className="rounded-xl border border-emerald-200 bg-emerald-50 p-4"><h3 className="flex items-center gap-2 font-bold text-emerald-800"><CheckCircle2 className="h-5 w-5 shrink-0" aria-hidden />掲載・集計・レポート（自動）</h3><p className="mt-2 text-sm leading-relaxed">掲載期間内で入金・審査・承認などの条件をすべて満たすと公開されます。終了時は自動で非表示となります。</p></li>
      </ol>
      <p className="mt-3 rounded-lg bg-amber-50 p-3 text-sm leading-relaxed text-amber-900">問い合わせだけでは枠は確保されません。承認前に契約内容・入金・素材・掲載位置を再確認してください。</p>
    </section>

    <section className="rounded-2xl border border-pink/20 bg-white p-4 sm:p-6">
      <h2 className="flex items-center gap-2 text-lg font-black"><CalendarDays aria-hidden className="h-5 w-5 shrink-0 text-[#a43a63]" />毎月の運用カレンダー</h2>
      <div className="mt-4 grid gap-2 sm:grid-cols-2">
        {schedule.map((item) => <div key={item.day} className="rounded-xl border border-pink/20 p-3"><div className="flex flex-wrap items-center justify-between gap-2"><span className="font-black text-[#a43a63]">{item.day}</span><span className={`rounded-full px-2 py-1 text-xs font-bold ${item.auto ? "bg-emerald-50 text-emerald-800" : "bg-[#fff1f5] text-[#a43a63]"}`}>{item.auto ? "自動" : "運営者"}</span></div><h3 className="mt-2 font-bold">{item.title}</h3><p className="mt-1 text-sm">{item.text}</p></div>)}
      </div>
      <p className="mt-3 text-sm leading-relaxed">入金・素材リマインドは設定した日程で未完了の案件に送信されます。更新希望の返信があれば、更新元契約を選んで新しい契約を登録します。自動更新はありません。</p>
      <div className="mt-3 rounded-xl border border-pink/20 bg-[#fff1f5] p-3"><h3 className="flex items-center gap-2 font-bold text-[#a43a63]"><Instagram className="h-5 w-5 shrink-0" aria-hidden />毎月のスポンサー特典投稿（運営者）</h3><p className="mt-1 text-sm leading-relaxed">店舗紹介・バナースポンサーの掲載期間を確認し、契約先ごとに月1回、提供素材でストーリーズを1枚程度制作・投稿します。PR表記とリンク・メンションを確認し、投稿日を調整してください。</p></div>
      <div className="flex flex-wrap gap-x-5"><GuideLink tab="dashboard">売上・空き枠</GuideLink><GuideLink tab="contracts">契約・レポート履歴</GuideLink><GuideLink tab="mail">送信履歴</GuideLink></div>
    </section>

    <section className="rounded-2xl border border-pink/20 bg-white p-4 sm:p-6">
      <h2 className="flex items-center gap-2 text-lg font-black"><Instagram aria-hidden className="h-5 w-5 shrink-0 text-[#a43a63]" />Instagram PRの進め方</h2>
      <ol className="mt-4 grid gap-2 sm:grid-cols-2">
        {[
          ["契約・入金", "最新フォロワー数で見積もり、合意・入金を確認。Web広告も希望の場合は別の契約として掲載準備を進める。"],
          ["案件を登録", "Instagram PRで契約・形式・撮影予定日・投稿予定日を登録。フィード・リール・体験型PRではストーリーズ分も同じ契約で登録し、素材と投稿内容を確認する。"],
          ["投稿・記録", "運営者がPR表記を付けて投稿し、投稿日時・URL・公式メディアIDを登録。"],
          ["実績を確認・報告", "ストーリーズは掲載終了後、フィード・リールは14日後を目安に実績を確認。取得できた指標を入力・確認し、送信用の指標を承認する。"],
        ].map(([title, desc], index) => <li key={title} className="rounded-xl bg-[#fff8fa] p-3"><h3 className="font-bold text-[#a43a63]">{index + 1}. {title}</h3><p className="mt-1 text-sm leading-relaxed">{desc}</p></li>)}
      </ol>
      <GuideLink tab="projects">Instagram PR案件管理</GuideLink>
      <p className="text-sm leading-relaxed">Web PR記事は既存の記事作成機能を利用し、PR表記・広告主情報・素材の権利を確認します。記事公開に合わせてストーリーズで1回紹介します。</p>
    </section>

    <section className="grid gap-3 sm:grid-cols-2">
      <div className="rounded-2xl border border-pink/20 bg-white p-4"><h2 className="flex items-center gap-2 font-black"><BarChart3 className="h-5 w-5 text-[#a43a63]" aria-hidden />媒体実績・料金</h2><p className="mt-2 text-sm leading-relaxed">月初に前月の実績を確認。日次のフォロワー取得に失敗した場合は実数を手動登録します。発行済み書類・契約金額は保存された金額を使用します。</p><GuideLink tab="media">媒体実績</GuideLink></div>
      <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4"><h2 className="flex items-center gap-2 font-black text-amber-900"><ShieldAlert className="h-5 w-5 shrink-0" aria-hidden />エラー・緊急停止</h2><p className="mt-2 text-sm leading-relaxed">メール失敗時は送信履歴・エラーを確認してから再送を判断。誤った広告は個別素材・契約から停止し、必要に応じ設定の停止スイッチを使います。</p><div className="flex flex-wrap gap-x-5"><GuideLink tab="mail">メール・エラー</GuideLink><GuideLink tab="settings">停止設定</GuideLink></div></div>
    </section>
  </div>;
}
