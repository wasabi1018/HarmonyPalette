# Harmony Palette 広告事業の運用

公開案内は `/advertising`、規約は `/advertising/terms`、管理は `/admin/advertising`。設計の経緯は [既存調査と設計](advertising-design.md)、審査方針と契約条件の原稿は [広告掲載規約の下書き](advertising-terms-draft.md) を参照する。

実際の検証環境への入力は [運営者向けの接続手順](advertising-operator-setup.md) から始める。

## 問い合わせから掲載まで

1. **問い合わせ・広告主**で問い合わせ番号、希望プラン、概算と連絡先を確認。既存広告主へ紐付けるか台帳へ登録する。問い合わせ通知のReply-Toは担当者メールアドレス。フォームは問い合わせの保存と受付メールの登録を同じDBトランザクションで行う。
2. **契約・入金・素材**で広告主、プラン、月、契約期間を指定し、見積もり中の契約を登録する。実施月が同じInstagram案件は月間上限を消費する。Webのセットは同じ在庫を使用する。必要な場合だけ仮押さえを行い、期限をJST付きで入力する。枠の確保は仮押さえまたは合意への変更時点。期限切れの仮押さえは空き枠計算から即時に除外する。
3. **書類**で契約と書類種別を指定し、内容の確認欄にチェックして発行。発行者表示名・連絡先メール・振込先・税務設定を先に保存する。表示名には屋号も使える。担当者名、住所、電話を空欄にした場合はPDFに載らない。振込先には銀行に登録されている口座名義を入力する。発行済みPDFを確認し、発行時の宛先を入力して送付を承認する。送付は次回のジョブで実行する。書類の再発行は元のスナップショットを使用し、訂正理由を記録した場合は訂正版を追加する。元書類は保存される。
4. 合意後、契約を「合意済み」にし、入金日と金額を記録。領収書を発行する場合は全額入金後に行う。
5. **素材**で写真とURLを登録。JPEG・PNG・WebP、最大3MBを受け付ける。店舗画像は4:3、完成バナーは3:1でWebP化し、テンプレートはHTML/CSSで表示する。プレビューを確認して利用許諾のある素材を審査承認する。変更素材は履歴として別の広告IDで管理し、適用日時以降に切り替わる。
6. **契約**で素材・提供内容の確認を記録し、掲載を承認する。Web PR記事は既存の記事編集で本文・広告主名・PR表記・必要なクレジットを入れ、契約に記事IDを関連付ける。公開日時は既存記事管理で設定する。Instagramは**Instagram PR**で撮影、公開予定、投稿日時・URL、内容確認、インサイトを記録する。
7. 契約満了後は更新時に新規契約を登録し、更新元契約を指定する。セット終了後にWebだけ継続する場合は単体プランを選択する。

新規の見積書と請求書は、宛先、書類番号、発行日、有効期限または支払期限、発行者、品目・数量・単価・金額、税込合計、掲載条件、振込先をA4の表形式で表示する。金額は発行時のスナップショットから表示し、月額の内訳を復元できない個別料金は契約期間を添えて「1式」とする。領収書には入金日、領収金額、但し書き、掲載期間または実施予定月を記載する。発行済み書類をそのまま再発行する場合は、元の書式とスナップショットを使用する。

### 価格

税込の整数円。Instagramは半円単位で設定した単価をフォロワー数に乗じ、円に四捨五入する。セットはInstagram分とWeb分に分け、初月料金と残り月数の通常Web料金を足す。割引可能なキャンペーンを契約登録時に明示的に選ぶ。標準設定は無効、初月・新規限定、長期割引との併用なし。セットの自動割引とキャンペーンは併用しない。個別見積もりは管理者が種別別の金額を登録する。契約・書類・問い合わせ概算に計算時点の値を保存する。契約後の金額変更は、既存取引の履歴を保つため、契約を確認して追加の契約または訂正書類を作成する。

### 広告の表示と計測

店舗カードは「今日のスケジュール」の直後。バナーは最新記事直下、混雑予想カレンダー下部、攻略ガイド記事本文末尾。トップの楽天バナー、記事末尾の既存楽天PRはスポンサーがないときに表示される。楽天枠のない場所の募集表示は管理設定で選ぶ。個別停止、配置停止、種別停止、全体停止は管理画面から行う。

広告選択は契約状態、入金、審査、素材の適用日時、停止設定、JST暦月の開始・排他的終了日時を評価する。通常は管理操作で再検証が走る。公開データは30秒のキャッシュで、CDNやISRの再生成により表示の切り替えに時間差が生じる場合がある。計測と画像配信はサーバー側でも掲載資格を確認する。

表示条件はクリエイティブの50%以上・連続1秒・表示中のブラウザータブ・アクティブなスライド。広告IDと位置ごとにページ内1回。クリックはリンクから直接遷移し、計測リクエストと独立している。ページ内の一時IDで再送を排除し、契約・素材・日・配置別にDBで原子的に加算する。公開サンプルと管理者プレビューは計測対象外。日別IDは3時間、レート制限バケットは2日で削除対象。問い合わせ未成約時の匿名化は初期730日。契約・入金・発行履歴は保持する。

### 定期処理・効果測定

Vercel定期処理は1時間に1回。入金・素材リマインドは前月の設定日から提出期限前まで、経過前に未完了の項目のみ。開始通知は実際の広告公開条件を満たした場合に登録。レポートはJST朝6時以降に生成し、1〜7日は8日、1〜14日は15日、前月1日〜末日は翌月1日に集計する。掲載終了月は中間レポートに次月の料金案内と20日の回答期限を含め、最終レポートは終了後にも送信する。日別の稼働記録または計測データがある日を掲載日数として数える。保存済みの前月確定レポートがあれば比較する。Instagramはフィード・リール14日後、ストーリーズは終了後に報告し、利用可能な指標が揃わない場合は管理者向けの確認通知を登録する。

広告メールはResendの送信IDと冪等キーを使用する。24時間のサービス側冪等性を考慮し、23時間経過で結果が不明なものは自動再試行を止める。メール画面のエラーとResendの履歴を照合してから手動再試行する。広告事業やメールを停止した場合、受付済みのデータと未処理の送信キューは保存される。運営者テスト機能は設定した自社アドレスを受信先とする。

### 媒体実績

- GA4は期間全体の `screenPageViews`、`activeUsers`、`sessions`。日別のユーザー合算は使用しない。年齢、性別、地域はしきい値・データ損失等のない場合に限り、少数グループを除いて保存する。GA4のプロパティタイムゾーンを確認する。
- Search ConsoleはWeb検索のクリック、表示回数、CTR（%）、平均掲載順位。集計期間はAPIの仕様どおり太平洋時間の日付。WebのPV・ユーザー数とは別指標。確定扱いで取得する。
- MetaはInstagram Loginで、フォロワー数を日次取得。リーチ・閲覧数は指定したJST期間の `total_value` が返る場合のみ月間集計に使用する。属性はMetaの前月指定に応答がある場合のみ取得し、Metaの集計期間として表示する。日別リーチの合算は行わない。権限・API世代・計測期間により取得できない値は表示しない。フィード・リールとストーリーズは対象の公式メディアIDを案件に登録する。[Instagram Account Insights](https://developers.facebook.com/documentation/instagram-platform/api-reference/instagram-user/insights)
- 月初1〜4日9時以降に再取得し、5日以降に取得できた指標を公開する。7日まで再試行し、取得できなかった指標は前回確認済みの月のまま確認できる。APIキー設定前・APIの欠損時は手動登録が可能。手動で公開を制御した項目は手動修正を優先する。初回の過去実績取得は、対象月を指定して最大6か月分を必要な範囲で実行する。現在のフォロワー数を過去月に割り当てない。

## 環境変数

既存の `NEXT_PUBLIC_SUPABASE_URL`、公開キー、サーバー用 `SUPABASE_SECRET_KEY`（旧 `SUPABASE_SERVICE_ROLE_KEY` も利用可）、`ADMIN_EMAILS` または管理者のAuthメタデータ、`CRON_SECRET` を使用する。次を広告用に設定する。値はVercelの環境変数に保存する。

| 項目 | 用途 |
| --- | --- |
| `AD_SIGNING_SECRET` | 32文字以上のランダム秘密値。計測の署名、レート制限用の変換、Instagram更新トークンの暗号化に用いる。変更前にトークンの再認証を準備する。 |
| `NEXT_PUBLIC_TURNSTILE_SITE_KEY` / `TURNSTILE_SECRET_KEY` | Turnstileの公開ウィジェットキー／サーバー検証用秘密キー |
| `RESEND_API_KEY` | Resendの送信用APIキー |
| `AD_CONTACT_EMAIL` / `AD_FROM_EMAIL` / `AD_REPLY_TO_EMAIL` | 通知先Gmail、認証済み送信元、広告主への返信案内先。返信案内先の省略時は通知先を使用する。 |
| `AD_GOOGLE_CLIENT_EMAIL` / `AD_GOOGLE_PRIVATE_KEY` | Googleサービスアカウント。PEMの改行を含む値を登録する。エスケープした改行にも対応する。 |
| `AD_GA4_PROPERTY_ID` / `AD_SEARCH_CONSOLE_SITE` | GA4の数字のプロパティID、Search Consoleのプロパティ識別子（例 `sc-domain:example.test`） |
| `AD_INSTAGRAM_ACCOUNT_ID` / `AD_INSTAGRAM_GRAPH_VERSION` | プロアカウントの数字IDと、Metaで検証したサポート中のGraph APIバージョン（`vXX.X`形式） |
| `AD_INSTAGRAM_ACCESS_TOKEN` / `AD_INSTAGRAM_TOKEN_EXPIRES_AT` | Instagram Loginの長期トークンと、有効期限のISO 8601日時。期限10日前から更新し、暗号化してDBに保存する。 |

## 初期設定手順

1. **Google Cloud**で対象プロジェクトの「APIとサービス」から Google Analytics Data API と Google Search Console API を有効化する。専用のサービスアカウントを作る。利用組織の鍵ポリシーを確認し、作成したサービスアカウントのメールアドレスと秘密鍵を環境変数に入れる。
2. **GA4**の「管理」→「プロパティのアクセス管理」から、そのサービスアカウントに閲覧権限を付与する。プロパティIDと設定タイムゾーンを確認し、管理画面から前月実績を取得してData APIの数値を照合する。[GA4の指標一覧](https://developers.google.com/analytics/devguides/reporting/data/v1/api-schema)
3. **Search Console**の「設定」→「ユーザーと権限」で専用アカウントに必要最小限の読み取り権限を付与する。ドメインプロパティは `sc-domain:` 付き、URLプレフィックスは末尾を含めて管理画面と同じ値を設定する。[Search Analytics API](https://developers.google.com/webmaster-tools/v1/searchanalytics/query)
4. **Meta for Developers**でInstagram Login対応アプリとプロアカウントを設定し、テストロールまたは必要なアプリ審査を完了する。Instagram Loginの基本権限とInsights権限（`instagram_business_basic`、`instagram_business_manage_insights`）について、アプリのダッシュボードで選択できるアクセスレベルと対象を確認する。[Metaの公式Instagram APIコレクション](https://www.postman.com/meta/instagram/collection/6yqw8pt/instagram-api)
5. MetaアプリダッシュボードのBusiness Login設定でリダイレクト先を登録する。許可画面で承認し、サーバー側でコードを短期トークンに、続いて長期トークンに交換する。有効期限とアカウントIDを設定する。利用するAPI世代と終了日を公式一覧で確認する。フォロワー数と月間の `total_value`、テスト用投稿の指標を管理画面の「今すぐ取得」で確認する。権限が取得できない指標は手動管理を使用する。再認証時は新しい有効期限も入力する。[Business Login for Instagram](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-instagram-login/business-login) [Graph APIのバージョン一覧](https://developers.facebook.com/docs/graph-api/changelog/versions)
6. **Resend**で無料プランのアカウントを開き、運営者が所有するドメインまたは送信用サブドメインを登録する。送信専用APIキーを発行する。
7. **メール用ドメイン認証**に必要なDNSレコードをResendで取得する。運営者の承認後にDNS管理画面で指定のSPF・DKIM等を登録し、Resendで認証済みになってから送信元を設定する。既存のメール用レコードと共存することを確認する。[Resendのドメイン](https://resend.com/docs/dashboard/domains/introduction)
8. **Cloudflare Turnstile**で無料ウィジェットを作成し、本番のホスト名と、必要なテスト用ホスト名を別管理する。公開キーと秘密キーを設定する。サイトのDNSをCloudflareへ移管する必要はない。[Turnstileのサーバー検証](https://developers.cloudflare.com/turnstile/get-started/server-side-validation/)
9. **Vercel**のProject Settings → Environment Variablesで、環境別に上記を登録する。Previewでは検証専用DB・テスト受信先・検証用Turnstileを使う。認証情報をログやソース管理に記録しない。Cronは`vercel.json`の `0 * * * *`（UTCで毎時0分、JSTの毎時0分）と`CRON_SECRET`で認証する。プレビュー専用環境でCron相当の呼び出しを確認する。[Vercel Cronの管理](https://vercel.com/docs/schedules/cron-jobs/manage-cron-jobs)
10. **Supabase**は既存のマイグレーション運用を使用する。対象プロジェクトとバックアップを確認し、検証環境で `20261213065012_advertising.sql` を先に適用する。サービスロールでのRPC、一般ユーザー拒否、非公開Storageを検証する。本番は承認後に適用し、不要な既存マイグレーション差分がないことを適用前に確認する。適用前のコードでも既存テーブルは影響を受けない。
11. **発行者と振込先**を広告管理の設定で登録し、適格請求書発行事業者の登録有無と税額端数処理を確認する。日本語PDFの登記名、宛名、明細、番号、入金額、銀行情報を検証する。発行者情報が未確認の場合は正式発行されない。PDFKitと Zen Kaku Gothic New（OFL）を使用。PDFは認証付きの応答として生成する。[国税庁の税額の端数処理](https://www.keisan.nta.go.jp/r6yokuaru_sp/shohizei/ippankazei/zeigakukeisan/scid1873.html)
12. **テストメール**は運営者アドレスを受信先とし、「メール・エラー」から承認して送信する。隔離環境で問い合わせ通知と受付メール、Reply-To、文書添付、再試行を確認する。実在の広告主にテスト送信しない。

## 障害と費用

- Supabase REST が未設定、接続不可、マイグレーション適用前の場合は広告枠が空になり、既存枠のある場所では楽天表示へ戻る。管理画面では広告データの取得エラーを表示する。
- 問い合わせ送信やAPIに失敗したら、まず「メール・エラー」または「媒体実績」で状態を確認する。広告表示・素材・メール・媒体実績の停止は設定から行い、過去のデータは維持する。
- 追加月額固定費は無料範囲で0円を想定する。Resendの無料枠は日100通、月3,000通。本実装の初期上限は日90通、月2,700通で、失敗・不明の試行も余裕を見て扱う。共有アカウントで他の機能が同じ枠を使う場合は、広告側の上限を下げる。[Resendの料金](https://resend.com/pricing) [Resendの冪等性](https://resend.com/docs/dashboard/emails/idempotency-keys)
- 新規送信が設定上限の80%に達した場合は運営者宛ての通知をキューへ登録する。自動送信を停止している場合や上限を超えた場合は、先に管理画面の使用数を確認する。
- Supabase Freeの公表上限はDB 500MB、Storage 1GB、egress 5GBとcached egress 5GB。調査時はDB約211MB（`pg_database_size`）、Storageのオブジェクト約247MB。転送量は管理画面のUsageを別途確認する。[Supabaseの料金](https://supabase.com/pricing)
- VercelのUsageとSpend ManagementでFunctions・CDN転送を確認する。Vercelのチーム設定で利用通知を設定する場合は運営者が実施する。サイト全体を停止するハード上限は広告運用とは別に扱う。[Vercel Pro](https://vercel.com/docs/plans/pro-plan)
- Turnstile Freeは公表上のウィジェット数・ホスト名上限内でチャレンジ数無制限。Googleの各APIは割り当てを監視する。Metaは利用権限とAPIの利用制限をアプリダッシュボードで確認する。[Turnstileプラン](https://developers.cloudflare.com/turnstile/plans/) [GA4の割り当て](https://developers.google.com/analytics/devguides/reporting/data/v1/quotas) [Search Consoleの制限](https://developers.google.com/webmaster-tools/limits)

## 公開前確認

- 検証環境の移行後に `npm run test:advertising`、`npm run lint`、`npm run build` を実行する。
- 管理者以外のログイン・PDF取得・書込み拒否、Turnstileのホスト名、Cronの秘密値、広告主連絡先と口座情報の非公開を確認。
- 0・1・複数契約、月初・月末、同時の最後の1枠確保、素材停止、スマートフォンとPC、既存楽天広告の表示を確認。
- テストを日付に合わせて8日・15日・翌月1日相当で行い、更新案内、終了後の確定レポート、再送、API障害時の既存サイトを確認。
- 発行者情報、税額とインボイスの条件、広告規約、キャンセルの扱い、プライバシー文面、データ保存期間を運営者が確認する。
- 本番へのマイグレーション、DNS、正式規約公開とデプロイは承認を得て順に実施する。公開後に緊急停止を検証する場合は既存スポンサーの契約条件を確認する。
