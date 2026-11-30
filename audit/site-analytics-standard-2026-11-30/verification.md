# サイト分析の標準集計への変更（2026-11-30）

PV・ページ別表示回数は再表示を含めて加算し、期間内UUは匿名ブラウザIDの重複を選択期間全体で除外する。日次UUの延べ数やタブ単位の旧集計は参考値として保存する。

## 定義と実装

- サイト全体PV、TOP・混雑予想・記事の表示回数：初回、再読み込み、再訪、pathname・queryの変更を加算。Reactのeffect再実行は二重加算しない。管理画面・開発・Vercel previewを除外。
- 期間内・累計UU：サイト内だけのUUID（localStorage、1年で更新）をサーバーでSHA-256に変換。日付とハッシュのみ保存し、DBでdistinct集計。別ブラウザ・端末・ID削除後は別UU。IPやUser-Agentから推測しない。
- 操作回数：空のプランへの最初の追加、画像保存操作の開始、共有・コピーの完了。操作人数や実ファイル保存完了ではない。
- 新方式の開始日をDBへ保存。過去の未計測期間は0へ置き換えず「未計測」。旧値から新指標を推定しない。
- 月指定、7・30・90日、日別グラフ、CSV、記事順位を連動。CSVの期間UUと日次UUを区別。

参考：[Google Analyticsのユーザー数](https://support.google.com/analytics/answer/12253918)、[Views・イベント数](https://support.google.com/analytics/answer/13391283?hl=en)、[Matomoの日次UUと期間UU](https://matomo.org/faq/faq_113/)。

## ローカル検証

- Node 24.22.1、`npm run test:site-analytics`：42件成功。実Postgres互換PGliteでMigration・Repository・API・権限・既存データ保持を検証。
- `npm run lint`：成功。production build：成功（BUILD_ID `B8E7Y9B9Kk8JqEEHGQolx`、静的ページ生成とmanifest出力済み）。
- Reactチェック：primitive effect依存、再実行ガード、version付きlocalStorage、server-only DBクライアント、並列読み取り、useSearchParamsを局所的なSuspense内で使用。
- 実Dashboard・Repository・API・Migrationを使うローカルQAサーバーでChrome操作。Nextのnavigationは検証用のhistory shim、CSSは実際のTailwind生成物。
- PC幅1020px・スマホ幅390px：カードと開始日、未計測の月、空の記事順位を確認。横はみ出しなし、ブラウザーエラー0。
- 2日間に同じIDが再訪するfixture：日次UUは1、2で期間内UUは2。CSVは期間UU2、旧日次UU15、旧記事36、旧TOP42を別欄に出力（添付CSV）。
- 実ブラウザーで初回→混雑予想→記事→TOP→記事→検索条件変更→再読み込み：PV +7、TOP +2、混雑予想 +1、記事 +4、UU +1。StrictModeによる二重加算なし。
- 日別グラフの11月2日を選ぶと日次UU2件を表示。PVへ切り替えると同日のPV0件を表示。旧方式の展開欄にも記事36・TOP42を確認。

## 本番DB

- Project：Harmony Palette (`bnbdwstvrjgmfftmmofx`)。
- ローカル `20261130114504_standard_site_analytics.sql` をSupabase MCP apply_migrationで適用。サーバー履歴は自動採番 `20261130120401` / `standard_site_analytics`。履歴番号は変更しない。
- 新方式開始日：2026-11-30（JST）。適用前の同日分も含め、過去値を新方式へ移さない。初日は途中からの計測。
- 2026-11-30より前の既存イベント547行、checksum `846f2c99adf1074e35fe0a7404dd91b0` が一致。
- 同日の前までの既存記事集計1,396行、checksum `9c16522d9c1dc6309cf9a22214be4d9b` が一致。
- 新テーブルはRLS有効、anon/authenticated読取権限なし。新RPCはinvoker、空search_path、service_roleのみ実行可能。
- 本番でservice_roleによるtransaction内のUU重複排除・期間UU・日付検証・繰り返し表示・旧記事値保持を確認後ROLLBACK。検証用データを残していない。
- Security advisor：新規WARNなし。INFOのRLS/no-policyは20→22（サーバー専用2テーブルのため意図した状態）。既存のset_updated_at search_path、public.pg_trgm、旧increment_article_viewの公開実行権限、パスワード漏洩対策のWARNは今回の変更対象外。

復旧が必要な場合はアプリを直前コミットへ戻す。旧RPC・旧列を保持しているため互換性がある。新テーブルや新列の削除は履歴を失うため通常のロールバックでは行わない。
