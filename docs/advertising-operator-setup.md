# 広告受付の接続に必要な運営者の操作

まず **Supabaseの鍵、Resend、Turnstile** の3つで、検証画面の問い合わせとメールを確認します。GoogleとInstagramの媒体実績は、広告受付の確認後に設定できます。

## 入力先を開く

Vercelの **harmonypalette → Settings → Environment Variables** を開きます。以下の値は、保存前に **環境 `advertising-qa` だけ** が選ばれていることを確認します。APIキー、Secret Key、秘密鍵は **Secret / Sensitive** として登録します。[Vercelの変数設定画面](https://vercel.com/wasabis-projects-1f8ded5e/harmonypalette/settings/environment-variables) · [作成済みの広告検証環境](https://vercel.com/wasabis-projects-1f8ded5e/harmonypalette/settings/environments/advertising-qa)

`NEXT_PUBLIC_SUPABASE_URL`、`NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`、`AD_SIGNING_SECRET`、`CRON_SECRET` は検証環境に登録済みです。検証DBへのマイグレーションも適用済みです。

検証DBでは、既存スキーマを含むマイグレーション33件、広告用24テーブルのRLS、非公開の広告画像バケット、6か月分の空き枠を確認済みです。公開キーで記事APIに接続でき、契約と問い合わせのAPIでは権限エラーになることも確認しました。

## 1. 検証用Supabaseのサーバー鍵

1. Supabaseで **Harmony Palette Advertising QA** を開きます。検証用の接続先は `dxokzqilkqzgfkeewrku.supabase.co` です。
2. **Project Settings → API Keys** の **Secret keys** で `sb_secret_` から始まる鍵を選びます。必要に応じて、このプロジェクトで検証専用の鍵を発行します。
3. Vercelで `SUPABASE_SECRET_KEY` を追加し、環境 `advertising-qa` だけを選んで保存します。
4. 管理画面を検証するため、同じSupabaseプロジェクトで **Authentication → Users → Add user → Create new user** を開き、ご自身のメールアドレスと検証専用のパスワードでユーザーを作ります。管理者として使うそのメールアドレスを、Vercelの検証環境の `ADMIN_EMAILS` に登録します。

チャットやGitには鍵の値を貼らず、Vercelの設定欄へ直接貼り付けてください。Vercelの公開用キーと `SUPABASE_SECRET_KEY` には、どちらも同じ検証用Supabaseプロジェクトの値を使います。[SupabaseのAPIキー](https://supabase.com/docs/guides/api/api-keys)

## 2. Gmailへの通知を先にテストする

1. 受信テストに使うご自身のGmailで **Resend** にログインします。無料プランを使用します。
2. **API Keys → Create API Key** で、広告検証用の **Sending access** キーを作ります。
3. Vercelの `advertising-qa` 環境へ、次の値を登録します。

   | 変数 | 入力する値 |
   | --- | --- |
   | `RESEND_API_KEY` | 作成した送信用キー。Secretとして保存 |
   | `AD_FROM_EMAIL` | 初回の到達確認は `onboarding@resend.dev` |
   | `AD_CONTACT_EMAIL` | Resendに登録したご自身のGmail |
   | `AD_REPLY_TO_EMAIL` | 返信を受けたい運営者メール。省略時は `AD_CONTACT_EMAIL` |

検証サイトの用意ができたら、`/admin/advertising` の **メール・エラー** から運営者宛てのテストメールを送信できます。**設定済み運営者メールへの送信を承認する** にチェックを入れ、**運営者にテストメールを送信** を押します。送信履歴とGmailの受信を確認してください。この操作はTurnstileの設定前にも実行できます。

最初の試験では、問い合わせフォームにもResendに登録したGmailを入力します。運営者通知と受付メールの両方が同じ受信箱に届く形で、DNS変更前に確認できます。広告主のメールアドレスへ送る段階では、Resendの **Domains** で送信用ドメインの認証を完了し、`AD_FROM_EMAIL` を認証済みのアドレスに変更します。DNSの変更内容は公開前に別途確認します。[Resendテスト送信の宛先制限](https://resend.com/docs/knowledge-base/403-error-resend-dev-domain)

## 3. Turnstileで問い合わせフォームを開く

1. 検証サイトのデプロイ後、Vercelの検証環境のURLを確認します。通知メールから同じ検証サイトへ戻れるように、URLを `NEXT_PUBLIC_SITE_URL` へ設定します。その後、Cloudflareダッシュボードの **Turnstile → Add widget** を開きます。
2. 名前を **Harmony Palette 広告検証**、リージョンを **Rest of World**、ウィジェットモードを **Managed** にします。
3. **Hostname management** に検証URLのホスト名だけを追加します。入力するのは `https://` とパスを除いた部分です。検証中は同じホスト名を使用します。
4. Site Keyを `NEXT_PUBLIC_TURNSTILE_SITE_KEY`、Secret Keyを `TURNSTILE_SECRET_KEY` としてVercelの `advertising-qa` 環境へ登録します。登録した変数は次のデプロイから反映されます。[Vercelの環境変数](https://vercel.com/docs/environment-variables)

アプリはCloudflareの応答に含まれるホスト名とアクション名まで確認します。公式のダミーキーを使った場合、実際の問い合わせ受付には進めません。[Cloudflareのウィジェット作成](https://developers.cloudflare.com/turnstile/get-started/widget-management/dashboard/) · [テストキーの仕様](https://developers.cloudflare.com/turnstile/troubleshooting/testing/)

## 4. 媒体実績を後からつなぐ

### GA4とSearch Console

1. Google Cloudの **APIとサービス → ライブラリ** で **Google Analytics Data API** と **Google Search Console API** を有効にします。
2. **IAMと管理 → サービス アカウント** で広告実績用アカウントを作成します。対象アカウントの **キー → 鍵を追加 → 新しい鍵を作成 → JSON** から鍵を発行します。
3. GA4の **管理 → プロパティのアクセス管理** で、そのアカウントのメールアドレスを **閲覧者** として追加します。Search Consoleの **設定 → ユーザーと権限** でも、対象プロパティに同じアドレスを追加します。
4. JSONの `client_email` を `AD_GOOGLE_CLIENT_EMAIL`、`private_key` を `AD_GOOGLE_PRIVATE_KEY` として設定します。GA4の数値のプロパティIDは `AD_GA4_PROPERTY_ID`、Search Consoleのプロパティ識別子は `AD_SEARCH_CONSOLE_SITE` に入力します。ドメインプロパティなら `sc-domain:harmonypalette.jp`、URLプレフィックスなら登録済みのURLをそのまま使います。

[Google Analytics Data APIの設定](https://developers.google.com/analytics/devguides/reporting/data/v1/quickstart) · [Search Consoleの権限設定](https://support.google.com/webmasters/answer/7687615)

### Instagram

1. Meta for Developersで対象のInstagramプロアカウントを扱うアプリを開きます。Instagram Loginで `instagram_business_basic` と `instagram_business_manage_insights` を使用できるようにします。アプリとアカウントに必要な権限や審査はMetaの画面で確認します。
2. アプリのInstagram Loginで承認し、発行した長期アクセストークンを `AD_INSTAGRAM_ACCESS_TOKEN` に保存します。数値のアカウントIDは `AD_INSTAGRAM_ACCOUNT_ID`、有効期限のISO 8601日時は `AD_INSTAGRAM_TOKEN_EXPIRES_AT`、ダッシュボードで利用可能なAPIバージョンは `AD_INSTAGRAM_GRAPH_VERSION` に入力します。
3. Metaの権限が準備できるまでは、広告管理の **媒体実績 → フォロワー数を手動登録** で料金表示を確認できます。

[MetaのBusiness Login](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-instagram-login/business-login) · [Insightsの権限](https://developers.facebook.com/documentation/instagram-platform/api-reference/instagram-user/insights)

## 入力後

設定したサービス名だけを知らせてください。検証環境で広告ページの入力、問い合わせの保存、メール履歴とReply-To、媒体実績の取得を順に確認できます。実在する広告主宛ての試験送信は対象外です。詳細は [広告事業の運用ガイド](advertising-operations.md) を参照してください。
