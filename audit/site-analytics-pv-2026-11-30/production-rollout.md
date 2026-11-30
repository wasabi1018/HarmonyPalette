# 本番PV計測のDB更新 — 2026-11-30

ユーザーの「本番DBの更新もしてください」の指示により、Supabaseの `Harmony Palette` プロジェクト（`bnbdwstvrjgmfftmmofx`、ACTIVE_HEALTHY）へ、コミット `f1e134fd3a581f55b2c4817c841da605ee7471e4` のPV用SQLだけを適用した。

## 適用内容と履歴

- リポジトリのSQL：`supabase/migrations/20261130044219_site_page_views.sql`。
- Supabase MCPの `apply_migration` を使用。適用名は `site_page_views`、本番側で自動採番されたversionは **`20261130050306`**。
- `site_daily_events` のイベント制約と `increment_site_analytics_event(text)` に `page_view` を追加し、既存の5イベントと日次UUは維持した。他のMigrationは適用していない。
- 本番履歴のversionをリポジトリの番号へ変更するDMLは、自動承認レビューで「明示承認のない永続的な本番履歴変更で、適用確認には不要」として拒否された。実行されておらず、再試行・別経路での変更は行っていない。本番履歴は自動採番のまま保持する。この2つの番号は同じSQLの対応関係であり、未適用の別変更として再適用しない。

## 本番での確認

- 適用前後で過去日付の集計547行とchecksum `846f2c99adf1074e35fe0a7404dd91b0` が一致した。
- RLSは有効、計測関数は `security invoker`、`search_path` は空。`service_role` に実行権限があり、`anon`・`authenticated` にはない。
- 本番DB上で `service_role` としてPVと既存5イベントの加算を確認。不正イベント、NULL、直接指定した日次UUは拒否された。検証トランザクションは全体をROLLBACKし、検証用加算を残していない。
- 適用直後に実際の `page_view` の記録を確認。記録開始日は日本時間の **2026-11-30**。
- コミット済みRepositoryをNode.js 24.22.1で実行し、本番データの月間PV・今日PV・日別合計の一致を確認した。確認時は4PVで、以降のアクセスにより増える。9月のPVは0件の内部集計値と11/30の記録開始日を返すため、UIでは従来どおり「未計測」となる。過去分を記事閲覧・訪問数から補完していない。

## セキュリティアドバイザー

適用前後の指摘は同一で、今回の計測関数に新たな指摘はない。以下は適用前から存在する項目で、この作業では変更していない。

- RLSあり・ポリシーなしのINFO 20件（サーバー専用テーブルを含む）：[説明](https://supabase.com/docs/guides/database/database-linter?lint=0008_rls_enabled_no_policy)。
- `set_updated_at` の可変search_path：[説明](https://supabase.com/docs/guides/database/database-linter?lint=0011_function_search_path_mutable)。
- publicスキーマの `pg_trgm`：[説明](https://supabase.com/docs/guides/database/database-linter?lint=0014_extension_in_public)。
- 旧 `increment_article_view` のSECURITY DEFINER実行権限：[anon](https://supabase.com/docs/guides/database/database-linter?lint=0028_anon_security_definer_function_executable)、[authenticated](https://supabase.com/docs/guides/database/database-linter?lint=0029_authenticated_security_definer_function_executable)。
- 漏えいパスワード保護の無効状態：[説明](https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection)。

アプリの再デプロイは行っていない。既に稼働中のアプリからPV記録が入ることと、本番DBを使う集計処理の応答まで確認した。認証済み本番管理画面の目視確認は未実施。
