# 実装タスク

順番に進めます。各マイルストーンの「完了の条件」の充足後に次へ進みます。仕様は [spec.md](spec.md)、データ元は [data-sources.md](data-sources.md)。

## 全マイルストーン共通の完了の条件

各マイルストーンの条件に加えて、次の充足が必要です（必須事項の詳細は `CLAUDE.md` の「制作の必須事項」）。

- `npm test` と `npm run check` の成功。`npm test` には UI バインディングの検査（`src/ui-binding.test.ts`）とコントラストの検査（`src/lib/ui/contrast.test.ts`）を含む。
- 画面部品の追加時、spec.md 6 章の「バインディング」の表に行があり、実装と一致。
- 色や文字と背景の組み合わせの追加時、`colors.css` と `contrast.test.ts` の `PAIRS` に登録済み。
- 文言・コメント・テスト名が日本語。ユーザーへの確認は質問カードで実施。
- 画面の変更時、開発サーバーの画面で `__checkTextInsets()` が空（文字の余白の検査。ブラウザでのみ計測可能なため `npm test` には含まない）。

## M0 雛形（済み）

- SvelteKit + TypeScript の雛形をこのフォルダに作成。既存の `src/lib/core/`、`data/`、`docs/`、`CLAUDE.md` は保持（`npx sv create` の途中での上書きを避けるため、別の場所に作成してから移動するとよい）。
- PWA の仕組みの導入（`@vite-pwa/sveltekit` など）。manifest は縦向き固定、`display: standalone`。
- テストは Vitest へ移行。`src/lib/core/core.test.ts` は `node:test` で書かれているため、`vitest` の `describe/it/expect` に書き換え（内容は不変）。
- 完了の条件: `npm run dev` で空の画面が開くこと。`npm test` で既存のテスト（コア 18 件、oud2 14 件）が成功すること。型チェックの成功。
- 実際: SvelteKit 3 / Svelte 5 / Vite 8。テストは `vitest` の `test/expect` に書き換え（`describe` は不使用）。SvelteKit では manifest のリンクと Service Worker の登録が自動では入らないため、`+layout.svelte` で出力。オフライン起動のため全ページを prerender。adapter は仮の `adapter-auto`（後に `adapter-static` へ変更。デモ版は Cloudflare Workers、`docs/demo.md`）。アイコンは未作成（M7）。

## M1 コアの確認（済み）

- `src/lib/core/` の型と関数を読み、仕様書との食い違いを確認。食い違いがあれば、仕様書ではなくコードの修正前にユーザーへ確認。
- `TripState` を Svelte のストア（runes）で包み、`dispatch(cmd)` で `reduceTrip` を呼ぶ層の作成。
- 完了の条件: コアに Svelte への依存がないこと。ストアのテストがあること。
- 実際: 仕様との食い違いを 4 点確認して修正しました（発車済みの駅をフォーカス駅から除外、時計は端末時計から開始、spec.md の古い記述、`Train.webctcFormationId`）。位置の更新は純関数 `applyPosition`（接近・浸水域・測位不可）に集約。ストアは `src/lib/state/trip.svelte.ts`。コアの純粋さは `ui-binding.test.ts` で検査します。node 環境の Vitest では Svelte がサーバー向けにコンパイルされ `$effect` が動かないため、購読（再描画）は M2 の画面で確認しました。

## M2 静的な画面（サンプルデータ）（済み）

- 参考画面（`docs/assets/reference-screen.png`）と同じ見た目を、`data/sample/trip.json` で再現。
- 部品: `HeaderBar`、`NoticeStrip`/`NoticeCard`、`ContextBar`、`TimetableStrip`、`PerspectiveLane`/`StationCard`、`RouteDiagram`、`ActionBar`。構造は spec.md の「画面構造」。
- 色・角丸・文字は spec.md の「デザイン言語」に準拠。色は `src/lib/ui/colors.css` の CSS 変数に分離し、文字と背景の組み合わせを `contrast.test.ts` の `PAIRS` に登録。
- 完了の条件: iPad 縦（820×1180）の表示を参考画面と並べて比較可能。フォーカス駅・通過駅・未受領バッジの各状態の表示。
- 実際: 部品は `src/lib/ui/`。サンプルの読み込みは仮の `src/lib/sample.ts`（M4 で `MasterSource` に置換）。速度制限標の導出 `upcomingSpeedLimit` と、ボタンの有効・無効に使う `TripStore.can` を追加しました。開発時はコンソールの `__trip` から `updatePosition` や `dispatch` を呼べ、接近・停車・発車・浸水域・測位不可・通告の選択で画面が再描画されることを確認しました（M1 の残り）。ボタンの操作は未実装（M3）。参考画面との相違: 停車ボタンは接近前のため無効（灰色）で表示。四日市の発はサンプルの値（.42 30）。分岐記号は分岐のマスタがないため停車駅のキロ程に描画。
- 追加（参考画面との再照合）: 時刻表の縦の軸線と行の面、道の切れ目、面の色（駅カード・行先バー・操作バー）、略図の線路の切れ目、通告カードの高さを参考画面に合わせました。駅カードの菱形は番線ではなく停止位置目標（`Master.stopTargets`、なければ編成両数）。ヘッダーの区間速度は速度制限のマスタ（`kind: "section"`）から表示。M4 では、この 2 つのマスタ（速度制限、停止位置目標）の入力形式も決定します。

## M3 操作と状態遷移（済み）

- 「停車」「発車」「戻る」、通告のタップ（選択のハイライト + 受領の確認ダイアログ）の実装。
- 位置の更新を模擬する開発用の操作（スライダーなど）を付け、接近・停車・発車・浸水域の入退を画面で確認可能に。
- 完了の条件: spec.md の状態遷移の 5 つすべてを画面で再現可能。無効な操作の無視。
- 済み: `ActionBar` のボタン、通告のタップと `AckDialog`、開発用の操作 `DevPanel`（キロ程のスライダー、測位の可否、時計の同期・途絶、受領の確定）。iPad 縦（820×1180）の `/` で、走行・接近・停車・発車・戻る（2 通り）、受領（未受領→送信中→受領済）、選択と解除、時計の取得元、浸水域の入退（20 m の幅を含む）、測位不可を確認し、各状態で `__checkTextInsets()` が空。無効な「停車」で状態は不変。

## M4 マスタの取り込み（済み）

- `MasterSource` インターフェースの作成。サンプル JSON の実装から開始。
- oud2 の読み取り（`src/lib/adapters/oud2/`）は実装済み・テスト済み。残りは、`MasterSource` から oud2 を使う配線、使用するダイヤの選択、キロ程の供給、`validateTimetable` の警告のログ出力。
- 完了の条件: 実マスタでの画面の動作。検証の警告を画面の外（ログ）に出力。
- 済み: `MasterSource`（`src/lib/adapters/master-source.ts` の `httpMasterSource`）。起動時に `/master/`（`static/master/`）からダイヤの JSON・`kiloposts.csv`・自前マスタの CSV（速度制限、停止位置目標、浸水域、信号。形式は `docs/data-sources.md`。現状は見出しのみ）を取得。`/` は行路の選択（`WorkPicker`）→ 列車の選択 → 運転の画面。ヘッダーの列車番号で再選択可。列車の選択直後は始発駅に停車中（「発車」で走行へ。始発駅での「戻る」は無効）。時刻表の検証の警告はコンソールに出力（全 617 本で警告なし）。参考画面のサンプルは `/dev/sample` に移動し、`/dev/master` は削除。`kiloposts.csv` は負の値の解消のため起点を遊園前（0 m）に移動。oud2 の読み取りは保持（時刻表には不使用）。iPad 縦で、行路の一覧・列車の一覧・運転の画面・再選択で `__checkTextInsets()` が空。

## M5 WebCTC との接続

- 済み（実機の列車での確認は残り）: `LiveSource`（`src/lib/adapters/webctc.ts`）。`/api/trains` を 1 秒ごとに取得し、編成ごとに集約して自車を決定（`decideLive`）。名前で 1 編成なら追跡を開始、複数なら `FormationDialog` で選択、追跡中の編成の名前が行路の次の列車番号になれば次の列車へ切り替え、別の番号なら食い違いを帯に表示。座標 → キロ程は `kilopostFromPos`（駅の WayPoint を結んだ折れ線に射影。60 m 超の離隔で測位不可）。編成両数は編成の車両数。開発サーバーは `.env.local` の `WEBCTC_URL` へ `/api` を中継（例は `.env.example`）。`?live=off` で WebCTC を不使用。
- 確認済みの事項: 実際の WebCTC に中継で接続し、WayPoint 46 件を取得（列車の走行はなし）。OpenAPI の `TrainData`・`WayPoint` の型と手書きの型が一致。列車の応答を画面内で模擬し、発見 → 次の列車への切り替え → 食い違い → 見失い、同一番号の 2 編成 → 選択、を確認し、各状態で `__checkTextInsets()` が空。
- 残り: ゲームで列車を走らせ、位置とフォーカス駅の動きの一致を確認。その際、`POSITION_MAX_OFFSET_M` と、両端が制御車の編成で使う車両の位置（`FormationData.direction` の意味）も確認。
- WebCTC の API はソースで確認済み（`docs/webctc-api.md`）。列車名（`TrainData.name`）と速度の換算は確認済み。信号の現示は取得しない（画面は位置の記号のみ）。
- 型は OpenAPI と照合して手書き（使う項目が少ないため生成はしない）。RailGroup の WebSocket は不使用（在線は位置で充足）のため、再接続も不要。
- 完了の条件: 実機（ゲーム）で、列車の動きに合わせた現在位置とフォーカス駅の変化。

## M6 通告と実績のバックエンド

- 置き場は WebCTC と同じマシン（リバースプロキシの裏、同一オリジン）。通告と実績を保管する小さなバックエンドの作成。技術は Node（Hono など）+ SQLite が第一候補。配信は WebSocket か SSE で、運転台は自分の列車番号で購読。
- 通告の受信（push）、受領の送信、実績の送信。送信は冪等キー付きの未送信キューを経由。
- サーバー導入の手順書 `docs/server-setup.md` の着手（Node の導入、起動、WebCTC の接続先の設定、データの置き場とバックアップ）。
- 完了の条件: 通告の発行で端末のカードに「未受領」で表示。確認ダイアログでの受領で「送信中」を経て「受領済」へ。オフラインでの受領もキューに残り、復帰後に送信。

## M6b 指令側（通告を出す画面）

- 状態: デモ版で実装済み（2026-11-29）。受け渡しはデモ版の Worker（Durable Object）で、本番のバックエンド（M6）は未着手。受領の状態の反映までの流れを手元の Worker で確認済み。追加（2026-11-29）: 宛先の複数の列車（列車ごとに 1 件）、区間の宛先（運転台が自車の時刻表で判定、受領は列車ごと）、検索、通告者の選択（名簿は `static/master/dispatchers.csv`）。いずれも手元の Worker で確認済み。

- 同じ SvelteKit のアプリの別ルート（`/dispatch`）に作成。型とコアは運転台側と共有（`Notice`、`NoticeStatus`）。
- 認証は指令側のみパスワード（共有トークン）。運転台側は認証なしで開始。
- 機能: 通告の作成と送信（宛先は列車番号か区間。列車は複数可）、宛先の候補（WebCTC の `/api/trains` の `name` とダイヤの列車）、通告の状態（未受領・受領済、区間は受領した列車ごと）の一覧、検索、通告者の選択、取り消し（訂正は取り消しと新規作成で代替）。
- 通告の種類は `trackChange`（着線変更）・`slow`（徐行）・`hold`（運転抑止）・`stopChange`（臨時停車・臨時通過）・`terminate`（行先変更）・`other`（自由文）（2026-11-29 決定）。受領後は運転台の画面と停車・接近の判定へ常時反映（`effectiveTrip`）。手元の Worker で確認済み。
- 後回し: 遅延の表示、実績と時刻表の比較。
- 参考の画面: [reference-dispatch.png](assets/reference-dispatch.png)（指令側の通告の一覧。指令番号・通告種別・通告詳細（列車番号か区間）・作成日時、状態の印）、[reference-staff-and-trains.png](assets/reference-staff-and-trains.png) の中央（運転士側の所定列車の一覧）。
- 完了の条件: 指令の画面から着線変更を送ると、該当列車の運転台に表示され、受領の状態が指令の画面に反映。

## M7 PWA の仕上げ

- 配布の方式（決定）: 利用者は同じサーバーの運転士のみ。運転士には URL（QR コード）を渡し、iPad の Safari で「ホーム画面に追加」してもらう。アプリの配布物は作らない。
- サーバー側の構成（決定）: Minecraft サーバーのマシンで Node のプロセスを 1 つ稼働させ、画面の静的ファイルの配信、WebCTC への中継（`/api/...` をそのまま 8080 へ）、M6 の通告と実績を兼務。HTTPS は Cloudflare Tunnel（cloudflared）で付与。稼働させるものは Node と cloudflared の 2 つ。Node の構成を SvelteKit の adapter-node にするか、静的ビルド + Hono にするかは M6 で決定。
- Service Worker でマスタと画面をキャッシュし、オフライン起動を可能に。現在の precache（20 件・約 250 KB）には `/master/` の JSON と CSV が含まれない（拡張子が対象外）。マスタは差し替えるため、ネットワーク優先の実行時キャッシュが適当。フォント（Noto Sans JP の woff2、文字の範囲ごとに 124 ファイル・約 5.6 MB）は現在 precache に含まれず、オフラインでは代替の書体になる。使用した範囲のみを実行時にキャッシュするなどの方針を決定。
- 時計の同期（サーバー優先、途絶で端末時計）。
- 実際（2026-11-30）: Node のプロセスは静的ビルドと Node 標準の `node:http` で構成（`server/index.ts`。adapter-node・Hono は不採用で、追加のパッケージなし）。通告の保存先は JSON ファイル。手順書は `docs/server-setup.md`（Cloudflare Tunnel・systemd の例を含む）。デモ版の Workers の無料枠の超過（1 日 13 万件）を受け、ポーリングは画面の非表示中に停止（`pollWhileVisible`）。デモ版の公開は停止中（`wrangler.jsonc` の `workers_dev: false`）。
- 実際（2026-11-30）: リリースによるアップデート（要望による追加）。サーバーが GitHub の最新のリリースを 1 時間ごとに確認し（`server/update.ts`）、指令の画面に「新しいバージョン」のボタンとリリースノートを表示。アップデートの内容は、git のタグへの切り替え・`npm ci`・`npm run build`・再起動（`server/run.ts`、終了コード 75）。失敗時は元のコミットと `build/` に復旧。子プロセスは `windowsHide` で起動（Windows での空のコマンド プロンプトの防止）。リポジトリの複製と API のモックで、成功・ビルドの失敗からの復旧・手元の変更による拒否を確認済み。
- サーバー導入の手順書 `docs/server-setup.md` の完成。前提（Minecraft サーバーのマシン、WebCTC のポート）、Node と cloudflared の導入と常駐、Cloudflare Tunnel の設定、マスタの差し替え、更新の手順、運転士への配布（URL と QR コード、iPad の「ホーム画面に追加」）、障害時の対処（接続不可・測位不可・時計の印）。
- 完了の条件: 機内モード相当での起動と、キャッシュしたマスタでの画面の表示。ライブデータの取得不可時の表示（測位不可、時計の印）。手順書のみで、別のマシンへの一からの導入が可能。

## 実機で決める調整値

`src/lib/core/derive.ts` の定数です。仮の値のため、実機で動かして決定します。

| 定数 | 仮の値 |
|---|---|
| `APPROACH_DISTANCE_M`（駅接近の距離） | 500 m |
| `NEAR_GLOW_DISTANCE_M`（駅カードの枠と発光を橙へ切り替える距離） | 300 m |
| `STOP_OVERRUN_M`（停車駅のキロ程を過ぎてもフォーカス駅に保持する距離） | 200 m |
| `STOPPED_BELOW_KMH`（自動記録で停止とみなす速度） | 0.5 km/h |
| `AUTO_ARRIVE_RANGE_M`（自動記録の停車の範囲。次の停車駅のキロ程の前後） | 200 m |
| `ON_TIME_WINDOW_SEC`（発時刻から「定刻」を出す秒数。実機の観察） | 15 秒 |
| `COUNTDOWN_FROM_SEC`（発車の秒読みの開始。発時刻の前の秒数。実機の観察） | 60 秒 |
| `DEPARTURE_CHIME_SEC`（発車予告のチャイム。発時刻の前の秒数。要望による追加） | 20 秒 |
| `STATION_HALF_LENGTH_M`（略図の駅の範囲。駅のキロ程の前後） | 100 m |
| `HAZARD_HYSTERESIS_M`（浸水域の境界の幅） | 20 m |
| `CLOCK_STALE_AFTER_MS`（同期途絶の判定） | 10 秒 |
| `POSITION_MAX_OFFSET_M`（駅を結んだ折れ線からの許容離隔。超過で測位不可） | 60 m |
| `POLL_INTERVAL_MS`（`adapters/webctc.ts`。WebCTC のポーリング間隔） | 1 秒 |
| `SIGNAL_FACING_FLIP`（`adapters/webctc.ts`。信号機の向きの判定の反転。ゲームで逆に出る場合に true） | false |
