# 月間PVの計測と表示

公開レイアウトにPV計測を追加し、管理画面の選択月・7/30/90日間の合計、今日、平均、累計、日別グラフ、CSVへ独立した `page_view` 集計を追加した。記事閲覧・TOP訪問・日次UUの合算はPVとして使わない。

初回表示、再読み込み、pathnameが変わる移動、元のページへの再訪問を各1回とする。同じ表示での再レンダー・StrictModeのeffect再実行は重複計測しない。公開レイアウトだけに設置し、開発・Vercelプレビューでは無効。検索条件だけの変更は数えない。送信内容はイベント名のみで、個別URLや履歴は保存しない。

最初のPV記録日を明示し、開始前の月・日とPV記録がまだない状態を「未計測」と表示する。記録開始日以降の0件とは区別し、PV平均は選択期間のうち記録開始後の日数で割る。CSVも同じ扱い。

## 検証

- `npm.cmd run test:site-analytics`：28件成功。既存の月指定・累計・UU・混雑予想に加え、PVの月境界、独立した集計、部分計測月の平均、未計測、再訪問と再読み込み、effectの重複抑制、無効状態を確認。
- `site-events.integration.test.ts`：新規Migrationを隔離PostgreSQL（PGlite）で適用。実際のAPI → Repository → SQL関数で3表示=3PV、日本時間の日付、既存履歴保持、既存イベント・UUの動作、異なるOriginの拒否、anon/authenticatedからの実行・書き込み拒否を確認。関数はsecurity invoker、空のsearch_path、service_role限定を維持。
- `npm.cmd run lint`：成功。
- `.tmp/site-analytics-pv-build` への本番ビルド：型検査・lintを含め成功、36ページ生成。初回型検査でnullable変数の絞り込みを指摘された箇所を修正して再実行した。tsconfigとnext-envの自動変更は開始前の内容へ復元。
- ブラウザー → 実際のイベントAPI → 隔離PostgreSQL → 実際のRepository → Page/Dashboardを接続。初回表示1、別ページ2、元のページ3、再読み込み4と増加することを確認。StrictModeで余分な加算なし。
- fixtureの既存340PVにブラウザー操作の4PVが加わり、11月の月間PV・累計344、今日44、11/15からの16日間平均21.5PVとして管理画面へ反映された。管理画面・CSV・モバイル表示の読み取り後も追加PVは4のまま。
- Chromeの1020px幅と390px幅でPVカードを目視確認。ページ全体の横はみ出しなし。捕捉したerror・unhandledrejection・console.warn/errorは0。390pxはiframeによるCSS viewportの確認で、実機ではない。
- 9月を選択すると月間PVが「未計測」、累計344、記録開始日11/15を表示。記事閲覧36件は従来どおり独立して表示された。
- ブラウザーのCSVボタンで出力した `site-analytics-2026-11.csv` を保存。11/1〜14は「未計測」、11/15は300PV、11/30は44PV、月間合計344、記録開始日を確認。
- PVグラフの切替ボタンの存在をブラウザーのアクセシビリティツリーで確認。PV項目の切替・棒選択そのものは今回のブラウザー確認では実施していない。月別・日別の数値はRepositoryテストで確認した。
- 既存のPageエラー時SSR確認も成功。指定月の保持、不正・未来・重複パラメーター、警告とCSV無効化を維持。

## 本番反映前

`supabase/migrations/20261130044219_site_page_views.sql` はCLIの `migration new site_page_views` でローカル作成した。リモート適用・デプロイは実施していない。本番計測を始めるには、このMigrationを適用してからアプリをデプロイする。過去のサイト全体PVは復元しない。

ブラウザー検証ではNext Linkを通常のリンク、usePathnameをブラウザーのpathnameを購読する検証用実装に置き換えた。実際のNext.jsルーターと認証済み本番画面での新機能は未確認。検証コードは `.tmp/analytics-pv-qa/`。表示した数値はすべてローカルfixtureと検証操作によるもの。

## masterへの統合確認

最新の `origin/master`（`5d983096d013d1b641158735b18376170531b0de`）から隔離したチェックアウトへ、今回の月指定・PVの変更と検証記録だけを適用した。master側のNode設定、依存関係、ほかの機能は維持した。Node.js 24.22.1で分析関連28テスト、全体lint、型検査を含む本番ビルド（37ページ生成）が成功。`git diff --check`も成功した。プッシュ対象はこの検証済みの20ファイル。DBのリモートMigrationは適用していない。
