# 実装タスク

順番に進める。各マイルストーンの「完了の条件」を満たしたら次へ。仕様は [spec.md](spec.md)、データ元は [data-sources.md](data-sources.md)。

## すべてのマイルストーンに共通する完了の条件

各マイルストーンの条件に加えて、次を満たす（必須事項の詳細は `CLAUDE.md` の「制作の必須事項」）。

- `npm test` と `npm run check` が通る。`npm test` には UI バインディングの検査（`src/ui-binding.test.ts`）とコントラストの検査（`src/lib/ui/contrast.test.ts`）が含まれる。
- 画面部品を足したら、spec.md 6 章の「バインディング」の表に行があり、実装と合っている。
- 色や文字と背景の組み合わせを足したら、`colors.css` と `contrast.test.ts` の `PAIRS` に入っている。
- 文言・コメント・テスト名が日本語。ユーザーへの確認は質問カードで行った。
- 画面を変えたら、開発サーバーの画面で `__checkTextInsets()` が空を返す（文字の余白の検査。ブラウザでしか測れないので `npm test` には入っていない）。

## M0 雛形（済み）

- SvelteKit + TypeScript の雛形をこのフォルダに作る。既存の `src/lib/core/`、`data/`、`docs/`、`CLAUDE.md` は残す（`npx sv create` の途中で上書きされないよう、別の場所に作ってから移すとよい）。
- PWA の仕組みを入れる（`@vite-pwa/sveltekit` など）。manifest は縦向き固定、`display: standalone`。
- テストは Vitest に移す。`src/lib/core/core.test.ts` は `node:test` で書いてあるので、`vitest` の `describe/it/expect` に書き換える（内容は変えない）。
- 完了の条件: `npm run dev` で空の画面が開く。`npm test` で既存のテスト（コア 18 件、oud2 14 件）が通る。型チェックが通る。
- 実際: SvelteKit 3 / Svelte 5 / Vite 8。テストは `vitest` の `test/expect` に書き換えた（`describe` は使っていない）。SvelteKit では manifest のリンクと Service Worker の登録が自動で入らないので、`+layout.svelte` で出している。オフライン起動のため全ページを prerender する。adapter は仮の `adapter-auto`（配信先が決まったら M7 で差し替える）。アイコンは未作成（M7）。

## M1 コアの確認（済み）

- `src/lib/core/` の型と関数を読み、仕様書と食い違いがないか確認する。食い違いがあれば、仕様書ではなくコードを直す前にユーザーへ確認する。
- `TripState` を Svelte のストア（runes）で包み、`dispatch(cmd)` で `reduceTrip` を呼ぶ層を作る。
- 完了の条件: コアに Svelte への依存が入っていない。ストアのテストがある。
- 実際: 仕様との食い違いを 4 点確認して直した（発車済みの駅をフォーカス駅から外す、時計は端末時計から始める、spec.md の古い記述、`Train.webctcFormationId`）。位置の更新は純関数 `applyPosition`（接近・浸水域・測位不可）にまとめた。ストアは `src/lib/state/trip.svelte.ts`。コアの純粋さは `ui-binding.test.ts` で検査する。node 環境の Vitest では Svelte がサーバー向けにコンパイルされ `$effect` が動かないので、購読（再描画）は M2 の画面で確かめる。

## M2 静的な画面（サンプルデータで）（済み）

- 参考画面（`docs/assets/reference-screen.png`）と同じ見た目を、`data/sample/trip.json` で再現する。
- 部品: `HeaderBar`、`NoticeStrip`/`NoticeCard`、`ContextBar`、`TimetableStrip`、`PerspectiveLane`/`StationCard`、`RouteDiagram`、`ActionBar`。構造は spec.md の「画面構造」。
- 色・角丸・文字は spec.md の「デザイン言語」に従う。色は `src/lib/ui/colors.css` の CSS 変数に切り出し、文字と背景の組み合わせを `contrast.test.ts` の `PAIRS` に登録する。
- 完了の条件: iPad 縦（820×1180）の表示が参考画面と並べて見比べられる。フォーカス駅・通過駅・未受領バッジの各状態が出る。
- 実際: 部品は `src/lib/ui/`。サンプルの読み込みは仮の `src/lib/sample.ts`（M4 で `MasterSource` に置き換える）。速度制限標の導出 `upcomingSpeedLimit` と、ボタンの有効・無効に使う `TripStore.can` を足した。開発時はコンソールの `__trip` から `updatePosition` や `dispatch` を呼べ、接近・停車・発車・浸水域・測位不可・通告の選択で画面が描き直されることを確かめた（M1 の残り）。ボタンにはまだ操作を付けていない（M3）。参考画面との違い: 停車ボタンは接近前なので無効（灰色）で出る。四日市の発はサンプルの値（.42 30）。分岐記号は分岐のマスタがないので停車駅のキロ程に描いている。
- 追加（参考画面との再照合）: 時刻表の縦の軸線と行の面、道の切れ目、面の色（駅カード・行先バー・操作バー）、略図の線路の切れ目、通告カードの高さを参考画面に合わせた。駅カードの菱形は番線ではなく停止位置目標（`Master.stopTargets`、なければ編成両数）。ヘッダーの区間速度は速度制限のマスタ（`kind: "section"`）から出す。M4 では、この 2 つのマスタ（速度制限、停止位置目標）の入力形式も決める。

## M3 操作と状態遷移（済み）

- 「停車」「発車」「戻る」、通告のタップ（選択のハイライト + 受領の確認ダイアログ）を実装する。
- 位置の更新をシミュレートする開発用の操作（スライダーなど）を付け、接近・停車・発車・浸水域の入退を画面で確かめられるようにする。
- 完了の条件: spec.md の状態遷移の 5 つがすべて画面で再現できる。無効な操作が無視される。
- 済み: `ActionBar` のボタン、通告のタップと `AckDialog`、開発用の操作 `DevPanel`（キロ程のスライダー、測位の可否、時計の同期・途絶、受領の確定）。iPad 縦（820×1180）の `/` で、走行・接近・停車・発車・戻る（2 通り）、受領（未受領→送信中→受領済）、選択と解除、時計の取得元、浸水域の入退（20 m の幅を含む）、測位不可を確かめ、各状態で `__checkTextInsets()` が空。無効な「停車」は状態を変えない。

## M4 マスタの取り込み（済み）

- `MasterSource` インターフェースを作り、サンプル JSON の実装から始める。
- oud2 の読み取り（`src/lib/adapters/oud2/`）は実装済み・テスト済み。残りは、`MasterSource` から oud2 を使う配線、使うダイヤの選択、キロ程の供給、`validateTimetable` の警告のログ出力。
- 完了の条件: 実マスタで画面が動く。検証の警告が画面の外（ログ）に出る。
- 済み: `MasterSource`（`src/lib/adapters/master-source.ts` の `httpMasterSource`）。起動時に `/master/`（`static/master/`）からダイヤの JSON・`kiloposts.csv`・自前マスタの CSV（速度制限、停止位置目標、浸水域、信号。形式は `docs/data-sources.md`。今は見出しだけ）を取る。`/` は行路の選択（`WorkPicker`）→ 列車の選択 → 運転の画面。ヘッダーの列車番号で選び直せる。列車を選んだ直後は始発駅に停車中（「発車」で走行へ。始発駅での「戻る」は何もしない）。時刻表の検証の警告はコンソールに出す（全 617 本で警告なし）。参考画面のサンプルは `/dev/sample` に移し、`/dev/master` は消した。`kiloposts.csv` は負の値をなくすため起点を遊園前（0 m）にずらした。oud2 の読み取りは残す（時刻表には使わない）。iPad 縦で、行路の一覧・列車の一覧・運転の画面・選び直しで `__checkTextInsets()` が空。

## M5 WebCTC との接続

- 済み（実機の列車での確認は残り）: `LiveSource`（`src/lib/adapters/webctc.ts`）。`/api/trains` を 1 秒ごとに取り、編成ごとにまとめて自車を決める（`decideLive`）。名前で 1 編成なら追い始め、複数なら `FormationDialog` で選ばせ、追っている編成の名前が行路の次の列車番号になったら次の列車へ切り替え、違う番号なら食い違いを帯に出す。座標 → キロ程は `kilopostFromPos`（駅の WayPoint を結んだ折れ線に射影。60 m より離れたら測位不可）。編成両数は編成の車両数。開発サーバーは `.env.local` の `WEBCTC_URL` へ `/api` を中継する（例は `.env.example`）。`?live=off` で WebCTC を使わない。
- 確かめたこと: 実際の WebCTC に中継でつながり、WayPoint 46 件を読めた（列車は走っていなかった）。OpenAPI の `TrainData`・`WayPoint` の型と手で書いた型が合う。列車の応答を画面の中で模して、見つかる → 次の列車への切り替え → 食い違い → 見失う、同じ番号が 2 編成 → 選ぶ、を確かめ、各状態で `__checkTextInsets()` が空。
- 残り: ゲームで列車を走らせ、位置とフォーカス駅が動きに合うかを見る。そのとき、`POSITION_MAX_OFFSET_M` と、両端が制御車の編成でどの車両の位置を使うか（`FormationData.direction` の意味）を確かめる。
- WebCTC の API はソースで確認済み（`docs/webctc-api.md`）。列車名（`TrainData.name`）と速度の換算は確認済み。信号の現示は取得しない（画面は位置の記号だけ）。
- 型は OpenAPI と照らして手で書いた（使う項目が少ないので生成はしない）。RailGroup の WebSocket は使っていない（在線は位置で足りる）ので、再接続も不要。
- 完了の条件: 実機（ゲーム）で、列車の動きに合わせて現在位置とフォーカス駅が変わる。

## M6 通告と実績のバックエンド

- 置き場は WebCTC と同じマシン（リバースプロキシの裏、同一オリジン）。通告と実績を保管する小さなバックエンドを作る。技術は Node（Hono など）+ SQLite を第一候補とする。配信は WebSocket か SSE で、運転台は自分の列車番号で購読する。
- 通告の受信（push）、受領の送信、実績の送信。送信は冪等キー付きの未送信キューを経由する。
- サーバー導入の手順書 `docs/server-setup.md` を書き始める（Node の入れ方、起動、WebCTC の接続先の設定、データの置き場とバックアップ）。
- 完了の条件: 通告を発行すると端末のカードに「未受領」で出る。確認ダイアログで受領すると「送信中」を経て「受領済」になる。オフラインで受領してもキューに残り、復帰後に送られる。

## M6b 指令側（通告を出す画面）

- 同じ SvelteKit のアプリの別ルート（`/dispatch`）に作る。型とコアは運転台側と共有する（`Notice`、`NoticeStatus`）。
- 認証は指令側だけ合言葉（共有トークン）。運転台側は認証なしで始める。
- できること: 通告の作成と送信（宛先は列車番号）、走行中の列車の一覧（WebCTC の `/api/trains` の `name` から作る）、列車ごとの通告の状態（未受領・送信中・受領済）の一覧、取り消しと訂正。
- 通告の種類は、まず `trackChange`（着線変更）と `other`（自由文）。徐行・運転停止などを足すかは未決（ユーザーに確認する）。
- 後回し: 遅れの表示、実績と時刻表の比較。
- 完了の条件: 指令の画面から着線変更を送ると、該当列車の運転台に出て、受領の状態が指令の画面に戻る。

## M7 PWA の仕上げ

- 配り方（決定）: 使うのは同じサーバーの運転士だけ。運転士には URL（QR コード）を渡し、iPad の Safari で「ホーム画面に追加」してもらう。アプリの配布物は作らない。
- サーバー側の置き方（決定）: Minecraft サーバーのマシンで Node のプロセスを 1 つ動かし、画面の静的ファイルの配信、WebCTC への中継（`/api/...` をそのまま 8080 へ）、M6 の通告と実績を兼ねる。HTTPS は Cloudflare Tunnel（cloudflared）で付ける。動かすものは Node と cloudflared の 2 つ。Node の作りを SvelteKit の adapter-node にするか、静的ビルド + Hono にするかは M6 で決める。
- Service Worker でマスタと画面をキャッシュし、オフラインで起動できるようにする。今の precache（20 件・約 250 KB）には `/master/` の JSON と CSV が入っていない（拡張子が対象外）。マスタは差し替えるので、ネットワーク優先の実行時キャッシュにするのがよい。フォント（Noto Sans JP の woff2、文字の範囲ごとに 124 ファイル・約 5.6 MB）は今は precache に入っていないので、オフラインでは代わりの書体になる。使った範囲だけを実行時にキャッシュするなどを決める。
- 時計の同期（サーバー優先、途絶で端末時計）。
- サーバー導入の手順書 `docs/server-setup.md` を仕上げる。前提（Minecraft サーバーのマシン、WebCTC のポート）、Node と cloudflared の入れ方と常駐のさせ方、Cloudflare Tunnel の設定、マスタの差し替え、更新の手順、運転士への配り方（URL と QR コード、iPad の「ホーム画面に追加」）、困ったとき（つながらない・測位不可・時計の印）。
- 完了の条件: 機内モード相当で起動し、キャッシュしたマスタで画面が出る。ライブデータが取れないときの表示（測位不可、時計の印）が出る。 手順書だけを見て、別のマシンに一から導入できる。

## 実機で決める調整値

`src/lib/core/derive.ts` の定数。仮の値なので、実機で動かして決める。

| 定数 | 仮の値 |
|---|---|
| `APPROACH_DISTANCE_M`（駅接近の距離） | 500 m |
| `HAZARD_HYSTERESIS_M`（浸水域の境界の幅） | 20 m |
| `CLOCK_STALE_AFTER_MS`（同期途絶の判定） | 10 秒 |
| `POSITION_MAX_OFFSET_M`（駅を結んだ折れ線から離れてよい距離。超えたら測位不可） | 60 m |
| `POLL_INTERVAL_MS`（`adapters/webctc.ts`。WebCTC のポーリング間隔） | 1 秒 |
