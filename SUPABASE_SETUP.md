# Harmony Palette Supabase setup

Supabase is the canonical store for approved schedules and attraction operation data. Source PDFs, popup images, and official API responses are archived in the private `official-source-documents` bucket.

## 1. Apply the database schema

Open the Supabase SQL Editor for the project and run:

- `supabase/migrations/202607220001_schedule_import.sql`
- `supabase/migrations/202607220002_character_display_order.sql`
- `supabase/migrations/202607270001_articles.sql`
- `supabase/migrations/202607280001_article_operations.sql`
- `supabase/migrations/202607280002_article_trash.sql`
- `supabase/migrations/202607280003_article_media.sql`
- `supabase/migrations/202607280004_article_analytics.sql`
- `supabase/migrations/202607280005_article_search.sql`
- `supabase/migrations/202607280006_article_series.sql`
- `supabase/migrations/202607300001_plan_options.sql`
- `supabase/migrations/202607300002_plan_options_seed.sql`
- `supabase/migrations/202608030001_site_analytics.sql`
- `supabase/migrations/202608030002_site_analytics_plan_exports.sql`
- `supabase/migrations/202608110001_park_operating_days.sql`
- `supabase/migrations/202608110002_fix_publish_import_run_operating_day_filter.sql`
- `supabase/migrations/202608150001_official_update_monitor.sql`
- `supabase/migrations/202608170001_schedule_withdrawal_and_fanstudio_reconciliation.sql`
- `supabase/migrations/20260821234044_free_plan_usage_guards.sql`
- `supabase/migrations/20260822001455_retention_and_revision_limits.sql`
- `supabase/migrations/20260929061751_daily_unique_visitors.sql`
- `supabase/migrations/20261019005948_site_analytics_crowd_forecast.sql`
- `supabase/migrations/20261130044219_site_page_views.sql`
- `supabase/migrations/20261130114504_standard_site_analytics.sql`

This creates the import history, source documents, schedule versions, character
relations, attraction operation data, article and tag tables, public read
policies, the private source-document bucket, and the public `article-images`
bucket used by the article editor. The final migration adds scheduled
publication, SEO fields, and article revision history.
The trash migration adds recoverable deletion and ensures removed articles are
excluded from public reads.
The media migration records uploaded image metadata and alternative text for
reuse in the article editor.
The analytics migration stores privacy-friendly daily article view totals
without IP addresses, cookies, or user-agent data.
The site analytics migration adds the same privacy-friendly daily totals for
TOP page visits, newly created My Plans, plan image saves, and plan shares.
The crowd-forecast analytics migration adds crowd forecast page visits to the
allowed events while preserving existing totals and daily unique visitors.
The page-views migration adds the independent `page_view` event for public page
displays. Apply it before deploying the PV tracker. Reloads and navigation to a
different pathname or query string count again; admin pages do not.
Only daily totals are stored, without URLs or individual browsing histories.
PV history begins with the first recorded display; older visit/article counts
cannot be converted to whole-site PV and are shown as unmeasured.
The daily unique-visitors migration adds same-day browser deduplication. It
stores only date-scoped SHA-256 hashes for the current and previous Japan-time
day, while preserving only aggregate daily counts for older dates.
The standard-analytics migration adds period-wide unique browsers using
`site_visitor_days` and a server-side SHA-256 hash of a random, site-only ID.
The browser ID expires after one year. Daily UU are not summed into period UU;
the selected period and cumulative UU each count distinct hashes. IP addresses,
user-agent data and individual URLs are not stored. The new tables and RPCs are
restricted to `service_role`, with RLS enabled and no public read policies.
Article displays use the new `article_daily_views.page_view_count`; TOP and
crowd forecast displays use `home_page_view` and `crowd_forecast_page_view`.
Each display, reload and revisit counts again. Existing `view_count`, daily UU,
`home_view` and `crowd_forecast_view` totals remain separate legacy references.
Apply this migration before deploying the standard trackers. The start date in
`site_analytics_settings` marks unmeasured history; old counts cannot be converted
into standard PV or period UU. Development and Vercel previews do not record.
The park operating-days migration adds reviewable and publishable opening,
closing, and closed-day data sourced from the official calendar.
The search migration adds Japanese-friendly partial matching indexes and a
published-article search function.
The series migration groups ordered articles into public reading collections.

## 2. Configure server-only secrets

Copy `.env.example` to `.env.local` and set:

```dotenv
NEXT_PUBLIC_SUPABASE_URL=https://bnbdwstvrjgmfftmmofx.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=your_publishable_key
NEXT_PUBLIC_SITE_URL=https://your-public-site.example
SUPABASE_SECRET_KEY=your_secret_key
ADMIN_EMAILS=admin@example.com
ADMIN_IMPORT_SECRET=your_long_random_admin_secret
CRON_SECRET=your_long_random_cron_secret
# Optional Discord fallback. Prefer configuring it from /admin/official-updates.
DISCORD_WEBHOOK_URL=https://discord.com/api/webhooks/your_webhook_id/your_webhook_token
```

Never expose `SUPABASE_SECRET_KEY`, `ADMIN_EMAILS`, `ADMIN_IMPORT_SECRET`, or `CRON_SECRET` to browser code or commit them to source control.

## 3. Create the first administrator

1. Open **Authentication → Users** in the Supabase dashboard.
2. Create a user with an email address and password.
3. Add the same email address to `ADMIN_EMAILS` in `.env.local`.
4. Restart the application and open `/admin/login`.

As an alternative to `ADMIN_EMAILS`, a user whose Auth `app_metadata.role` is
`admin` can access the management console. The public site does not share the
admin layout, and protected admin pages redirect signed-out or unauthorized
users to `/admin/login`.

## 4. Manual import

Restart the app, sign in at `/admin/login`, open `/admin/schedule`, choose a date range, and fetch candidates. Review the parsed schedules and attraction operations before publishing selected rows.

`ADMIN_IMPORT_SECRET` remains available as a legacy bearer token for CLI or
external admin API integrations, but the browser management console uses the
authenticated admin session.

The command-line importer is also available:

```powershell
npm.cmd run import:official -- --from 2026-07-22 --to 2026-07-22 --fanstudio --persist
```

## 5. Article publishing

After applying the articles migration, sign in and open `/admin/articles`.

- Create or edit article text with headings, lists, quotes, links, underline,
  bold, italic, and font colors.
- Upload a cover image or insert images into the body. Images are stored in the
  public `article-images` bucket and limited to 10MB each.
- Assign tags, preview the unsaved article, then save it as a draft or publish
  it.
- Choose **予約公開** and a future date to publish through the scheduled batch.
- Configure the search title and description, and restore an earlier saved
  revision when needed. Revision history keeps the latest 10 entries per article.
- Draft changes are saved only when an editor explicitly selects the draft save action.
- Duplicate an article as a new draft, or move an article to the trash and
  restore it later. Permanent deletion is only available inside the trash.
- Open `/admin/media` to upload reusable images and maintain alternative text.
  Images referenced by a current article or revision cannot be deleted.
- Open `/admin/analytics` to select a calendar month or compare 7, 30, or 90 days of whole-site PV, TOP and crowd forecast page visits,
  period-wide unique browsers, newly created My Plans, image-save operations, completed shares,
  and article traffic, review popular articles, and export the aggregate data
  as CSV.
- Readers can combine text search and tag filters on `/articles`, move through
  paginated results, and discover related articles on each detail page.
- Readers can use an automatically generated table of contents, reading-time
  estimate, share/copy/print controls, RSS, and JSON Feed. These delivery
  features do not require an additional database migration.
- Editors see a real-time publication quality score for titles, search
  metadata, heading order, image alternative text, link URLs, internal link
  availability, cover images, and tags. Publication warns about remaining
  issues without interrupting draft saves.
- Open `/admin/series` to create an article series, then choose the series and
  reading order in the article editor. Published series have their own landing
  pages and previous/next article navigation.
- Open `/admin/backup` to download a complete JSON data backup or a CSV article
  catalog. Media metadata and URLs are included, but image binaries remain in
  Supabase Storage.
- Published articles appear under `/articles`; readers can filter them by tag.

## 6. Official update monitor

The old schedule-import Cron has been removed. Open
`/admin/official-updates`, save a Discord Incoming Webhook, select a time in
15-minute increments, and enable monitoring. The first run records a baseline
without sending a notification. Later source changes are grouped as official
news, Harmonyland schedules, and Fan Studio schedules, recorded as one update
history entry per monitor run, then sent to Discord as one summary. Detected
schedule changes are not
imported or published automatically; use the manual schedule import screen when
data needs to be updated.
Archived official source originals are retained for 45 days by default.

The monitor uses Supabase Cron to check the saved due date inside Postgres every
15 minutes. It calls Vercel only when monitoring is enabled and `next_run_at` is
due or unset, so admin time changes remain effective without changing the Cron
schedule. Store the deployed site URL and the same `CRON_SECRET` used by the
Vercel environment in Supabase Vault:

```sql
select vault.create_secret('https://your-public-site.example', 'harmony_palette_site_url');
select vault.create_secret('replace-with-the-vercel-cron-secret', 'harmony_palette_cron_secret');

```

After deploying the application, run
`supabase/operations/ensure-official-monitor-cron.sql` in the production SQL
editor. Re-running it updates only the existing named official-monitor job;
Instagram DM and weather jobs are unchanged. It leaves the current monitoring
settings intact and keeps credentials in Vault. The HTTP timeout is 300 seconds
to allow the monitor to finish within its Vercel function limit.

The endpoint also rechecks `next_run_at`. A failed scheduled check sets its next
due date to the next 15-minute tick, within the two slots after the configured
time (normally at most two retries). After that window it waits for the next
daily run; success also restores normal daily scheduling. Calls that cannot
start the handler leave the due date unchanged for the next Cron tick. Manual
checks remain available. Only changed originals are retained; the default
internal cap is 150MB and can be adjusted in the admin UI. The cap is calculated
from the entire private source-document bucket.

`vercel.json` still calls `/api/cron/publish-articles` once per day to publish due
articles. Cron endpoints require:

```text
Authorization: Bearer <CRON_SECRET>
```

## 7. Instagram comment-to-DM automation (not enabled by migration alone)

Review and apply `supabase/migrations/202609300001_instagram_dm_campaigns.sql` after a backup. It creates three service-role-only tables, a short-lease queue claim function, and a public PNG bucket. The image URL is accessible to anyone who has it; this is not a cryptographic follower-only download.

Before deploying the initial-DM public-reply update, also apply `supabase/migrations/202610120001_instagram_dm_initial_comment_reply.sql` after a backup. Apply the migration **before** deploying the new application code. It adds an independent, service-role-only public-reply queue; deliveries already past the initial DM keep their previous reply timing. New initial DMs queue the original-comment reply after the private DM succeeds, without waiting for the ranking image and text. The admin delivery list shows DM and public-reply failures separately.

Before switching to button-only ranking requests, pause active DM campaigns and apply `supabase/migrations/20261215120741_instagram_dm_ranking_requests.sql` before deploying the new code. The migration flags existing delivery rows for manual reconciliation. Compare each old delivery with the Instagram inbox before allowing it to run automatically. A reviewed, unsent row waiting for a button can have `requires_manual_review` cleared by a database administrator. The old button will then schedule delivery when the same recipient presses it. For an old row already marked `needs_review`, resume a specific unsent stage only when its applicable time window can still be verified. Keep manually sent and uncertain rows out of the queue. Switch from manual to automatic sending after Meta lifts the app restriction, and confirm the image and text arrive for a test recipient who does not follow the account.

Production Supabase recorded this migration as `20261215122506` with the name `repo_20261215120741_instagram_dm_ranking_requests`.

1. In Meta, configure an Instagram professional account and an app using Instagram Login. Request `instagram_business_basic`, `instagram_business_manage_comments`, and `instagram_business_manage_messages`; App Review or tester roles may be required before public use. Confirm the currently supported Graph API version in Meta's dashboard. Obtain the Instagram account ID, access token, and app secret. Arrange token renewal before expiry.
2. Add the server-only `INSTAGRAM_*` variables from `.env.example` to the deployment. Keep the token, app secret, webhook verify token, and worker secret out of browser code and source control.
3. Set the webhook callback to `https://<site>/api/instagram/webhook`, enter `INSTAGRAM_WEBHOOK_VERIFY_TOKEN`, and subscribe the account to `comments`, `messages`, and `messaging_postbacks`. Confirm GET verification and signed POST deliveries using a test account.
4. Schedule the worker. Save the site URL and worker secret to Supabase Vault, then run the following SQL manually after replacing placeholders. If the site URL secret already exists for official monitoring, do not create it again.

```sql
select vault.create_secret('https://your-public-site.example', 'harmony_palette_site_url');
select vault.create_secret('replace-with-instagram-worker-secret', 'harmony_palette_instagram_dm_worker_secret');

select cron.schedule(
  'harmony-palette-instagram-dm',
  '* * * * *',
  $$
  select net.http_get(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'harmony_palette_site_url') || '/api/cron/instagram-dm',
    headers := jsonb_build_object(
      'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'harmony_palette_instagram_dm_worker_secret')
    )
  );
  $$
);
```

5. Create and publish the target Reel. In `/admin/instagram/dm/new`, choose the target month, paste its Instagram Reel URL, and add one or more characters. The page automatically prepares each character's ranking image, comment keywords, and DM text; review or edit the text, then save the campaign and assets together as a draft. The server lists media owned by the connected account and saves the numeric **media ID** only when the permalink matches. The access token stays server-side. Review the saved draft and test the flow with a test account before starting automatic replies.
6. In the admin status table, inspect `failed` and `needs_review`. Do not blindly retry `needs_review`: Meta may have accepted the send before a timeout. Pausing stops both new comments and pending sends. A same-user second comment is not the designed retry mechanism; the DM button is.

The worker claims up to three deliveries concurrently per pass and makes up to three passes per invocation. Each delivery completes one stage per pass; the next stage is claimed only after the previous stage is recorded. The webhook starts an immediate pass after persisting events, while the one-minute Cron is the durable fallback. Meta and Supabase rate limits still apply.

## 8. Read APIs

- Published schedules: `/api/schedules`
- Published attraction operations: `/api/operations?date=YYYY-MM-DD`

The operations API is ready for a future “today's operation status” section.

# 混雑予想カレンダー（2026-10-18追加）

`supabase/migrations/20261018043350_crowd_forecast.sql` を、明示的な本番反映の依頼時に適用します。この実装作業ではリモートDBに適用していません。`crowd_forecast_state` と更新用RPCは `service_role` 専用で、公開クライアントから点数や内部設定を直接読めない構成です。

デプロイ後、`CRON_SECRET` を設定し、`/admin/crowd-forecast` で加点・誕生日・イベント・予定の公開状況を確認します。プレビューして保存すると、保存済みの天気で翌日以降の予想を作ります。初回の気象庁取得は「プレビュー・履歴」内の「本日分の天気取得と更新」で実行できます（同日の定期取得も実行済みとなります）。

`vercel.json` に `/api/cron/crowd-forecast`（UTC 10:00＝JST 19:00）と `/api/cron/crowd-forecast-cleanup`（UTC 15:00＝JST 00:00）を追加しています。既存Cronは保持しています。CronはBearerの `CRON_SECRET` で認証します。既存運用との互換用に `ADMIN_IMPORT_SECRET` のフォールバックもあります。実行精度・利用可能数は利用中のVercelプランで確認してください。

天気は無料の気象庁公開XML PULL、大分県中部の天気・降水確率と大分地点の気温を使います。公開閲覧による天気取得・計算はありません。実際の混雑を記録する管理フォームもありません。詳細は [混雑予想ページ](knowledge/specs/混雑予想ページ.md) を参照してください。

## 攻略ガイド（2026-11-09）

Apply `supabase/migrations/20261109001036_strategy_guides.sql` before deploying the guide management changes. It adds guide categories, a singleton preparing flag (default ON), guide fields on articles, a unique active event-guide constraint, and the service-role-only transactional settings RPC. Existing articles are not converted or published.

Open `/admin/guides` to create an event guide or a free-title guide, edit category names/order and article placement, and save **準備中を表示**. `/guides` remains **準備中** until an administrator switches it off. Only already-published, due, non-trashed guides then appear. The flag does not change individual article publication states or access to their existing URLs. Missing configuration falls back to preparing mode.

The new migration is additive, but the new article selectors require its columns. Apply it before the application update. Applied to the Harmony Palette hosted project on 2026-11-09 as migration 20261109001036. The local filename matches the version assigned by the Supabase integration. Public API roles have explicit SELECT-only grants on the two new tables, in addition to RLS. See audit/strategy-guides-2026-11-09/release.md for verification.

Run `npm run test:guides` using the Node version required by package.json. See `knowledge/specs/攻略ガイド.md` and `audit/strategy-guides-2026-11-09/qa.md` for behavior and verification scope.

## Hotel guide (production applied on 2026-11-26)

Applied `supabase/migrations/20261126132102_travel_plans_spots.sql` and `20261126132743_hotel_guide.sql` to the Harmony Palette hosted project on 2026-11-26 after the user's explicit request. The files were renamed from `20261015141316_travel_plans_spots.sql` and `20261124044704_hotel_guide.sql` to match the versions assigned by Supabase; their SQL contents are unchanged. Do not apply these schemas again or blindly apply unrelated pending migrations.

The hotel migration adds `hotels`, `hotel_areas`, `hotel_tags`, `hotel_images`, `hotel_booking_links`, `hotel_tag_relations`, `hotel_daily_events`, service-role-only save/delete/analytics functions, and the private `hotel-images` bucket. Public RLS allows published, non-deleted hotels and their eligible child data. It also adds `show_hotel_guide` to article travel metadata and wraps the existing article transaction to preserve that flag in revisions. Restore always returns a deleted hotel to draft.

The initial six hotels were published on 2026-11-26 with source dates and the user's existing issued Rakuten link/image materials. Each has one booking link and one image; no PR or introduction article was enabled. The admin action **初期6施設を下書き登録** skips existing records and does not overwrite them. Review sources, vehicle travel times, photo permissions, real affiliate URLs, and final verification dates before publishing future changes. Select an existing introduction article in **紹介記事**; the card shows **記事を見る** only after that article is published, its publication time has arrived, and it is not deleted. The reference uses the existing hotel JSON details (`articleId`), so article association needs no additional migration. There is no standalone hotel detail document or per-hotel indexing control. Old hotel URLs redirect to the article or catalog and are excluded from indexing/sitemap. Suginoi and Solage were subsequently updated to owner-supplied estimates of 30 and 14 minutes on 2026-11-26. Their notes distinguish owner input from independently verified official/map estimates; registered Maps URLs are route references only. Normal admin updates invalidate the tag and `/hotels` with a 24-hour TTL.

Photos are converted on upload into full and card WebP variants. Keep the bucket private. Delivery checks publication/expiry or authenticated admin preview on every request; image bytes are cached server-side, while client responses are no-store. Removing an image reference does not delete its private binary automatically. Back up Storage files separately; cleanup requires a separately reviewed operation.

Hotel analytics reuse `/api/analytics/event` and store daily aggregates without raw itinerary data. Automatic tracking is disabled in development and preview. Inspect **アクセス・クリック** for 30-day totals and CSV, and do not label clicks as confirmed reservations or earnings. No new Cron or paid API is required.

Run `npm run test:hotels`, `npm run test:site-analytics`, lint, TypeScript, and the production build. Local browser evidence and operational limits are recorded in `audit/hotels-2026-11-24/qa.md`. The test adapter and Chrome profile live only on localhost / under `.tmp` and are not production authentication mechanisms.
