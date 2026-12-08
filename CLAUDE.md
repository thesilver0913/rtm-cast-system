# rtm-cast-system（運転支援タブレット）

Minecraft 1.7.10 の Real Train Mod（RTM）と WebCTC を使う、運転士向けの運転支援画面です。iPad 縦向けの PWA。

## 最初に読む資料

1. `docs/spec.md` — 仕様の正本（確定事項、デザイン言語、画面構造、状態遷移、導出値）
2. `docs/data-sources.md` — 必要データと入手元、確度（確認済 / 要確認 / 自前）
3. `docs/tasks.md` — 実装の順序（M0〜M7）と、各段階の完了条件
4. `docs/assets/reference-screen.png` — 参考画面（注釈付きは `reference-screen-annotated.png`）

## 技術

- SvelteKit + TypeScript、PWA（HTTPS、Service Worker）。状態は Svelte の runes のストアで保持します。
- データ元は WebCTC（REST / WebSocket）と、自前のマスタ・バックエンドです。画面は特定のデータ元に依存させず、アダプタ（`MasterSource` / `LiveSource` / `NoticeSource` / `ClockSource`）経由で `TripState` を更新します。

## 構成

```
src/lib/core/    型定義と純関数。フレームワーク非依存。テストあり
  types.ts       型（TripState、Command など）
  derive.ts      導出値と表示用の整形（駅間時分、フォーカス駅、着線、浸水域、時計、座標 → キロ程）
  reduce.ts      コマンドによる状態遷移
  core.test.ts   テスト
src/lib/adapters/master-source.ts  MasterSource（起動時に /master/ のファイルを取得し、マスタ・行路・時刻表へ変換）
src/lib/adapters/webctc.ts  LiveSource（WebCTC の列車・WayPoint。自車の特定と、座標 → キロ程の基準点）
src/lib/adapters/notice-source.ts  NoticeSource（通告の受け渡し。運転台の購読と受領の未送信キュー、指令の操作）
src/lib/core/notice-hub.ts  通告の保管の規則（入力の検査・作成・受領・取り消し）
worker/demo.ts   デモ版の Worker（WebCTC の中継、通告の保管の Durable Object）
server/index.ts  自前のサーバー用の配信（Node 標準のみ。静的ファイル・WebCTC へのプロキシ・通告の保存の JSON。手順は docs/server-setup.md）
server/update.ts リリースによるアップデートの検知と実施（GitHub の Releases、git のタグへの切り替え・ビルド・再起動）
server/run.ts    npm start の入口。アップデート後（終了コード 75）に server/index.ts を再起動
src/lib/core/release.ts  アップデートの判定の型と純関数（バージョンの比較など）
src/lib/adapters/update-source.ts  UpdateSource（指令の画面からのバージョンの取得とアップデートの開始）
src/lib/adapters/dia-source.ts  使用中のダイヤの取得と切り替え（サーバーの /dia。一覧は static/master/dias.csv）
src/lib/adapters/poll.ts  ポーリングの共通処理（画面の非表示中は停止）
src/lib/adapters/dia-json/  ダイヤの JSON の 1 列車を Timetable へ変換
src/lib/adapters/oud2/  .oud2 の読み取りと変換（時刻表には不使用。oud2 のダイヤの試用のために保持）
src/lib/state/   TripStore（runes で TripState を保持し、dispatch を受理）
src/lib/ui/      画面部品、色の CSS 変数（colors.css）、コントラストと文字の余白の検査
src/routes/      画面（SvelteKit）。`/` は本番（行路選択 → 運転の画面）、`/dispatch` は指令の画面、`/dev/sample` は参考画面に合わせたサンプル
src/ui-binding.test.ts  UI バインディングの検査
static/master/   実マスタ（ダイヤの JSON、kiloposts.csv、自前マスタの CSV）。/master/ で配信し、差し替えで更新
data/master/     oud2（資料。時刻表には不使用）
data/sample/     開発用のダミーデータ（参考画面に合わせた値。キロ程は仮）
docs/            仕様・データ一覧・タスク・画像資料
```

## コマンド

- テスト: `npm test`（Vitest。コア・アダプタ・UI バインディング・コントラストの検査を含みます）
- 型チェック: `npm run check`
- 開発サーバー: `npm run dev`（`.claude/launch.json` の `dev`）。WebCTC への接続には `.env.local` に `WEBCTC_URL` を記入します（`/api` を中継。例は `.env.example`。URL はリポジトリに載せません）
- ビルド: `npm run build`（adapter-static で `build/` へ。Service Worker と manifest も出力）
- 自前のサーバー: `npm run build` のあと `npm start`（設定は `server/.env`。例は `server/.env.example`。手順は `docs/server-setup.md`）
- リリース: `package.json` の `version` を上げ、タグ `v<version>` で GitHub のリリースを発行（ノートに変更点と必要な作業）。運用側は指令の画面からアップデート（`docs/server-setup.md`）
- デモ版: `npm run deploy:demo`（Cloudflare Workers。DevPanel を常時表示。手順は `docs/demo.md`）

## 遵守事項

- **単方向データフロー**。画面は `TripState` の読み取りだけを行い、操作は `Command` として `reduceTrip` に渡します。画面部品による状態の直接変更は禁止です。
- **コアは純関数**。`src/lib/core/` に Svelte・DOM・現在時刻の参照を入れません。時刻は引数で受け取ります。
- 時刻は 0 時からの秒（24 時超を許容）、キロ程は m で保持します。整形は表示時のみ。
- 無効な遷移は無視します（状態は不変）。例: 駅接近前の「停車」。
- 受領・実績の送信は、冪等キー付きの未送信キューを経由します。受領はサーバー確定まで「送信中」と「受領済」を区別します。
- データの確度の厳守。「要確認」の行は、実機での確認結果が出るまで推測で実装しません。
- 画面は参考画面に準拠します。装飾目的の要素の追加、絵文字の使用は禁止です。アイコンは SF Symbols 調の線画（自作 SVG）。色の意味（青・赤・橙・灰・白）は spec.md の「デザイン言語」に従います。
- 仮の定数（駅接近 500 m など）は `derive.ts` の先頭に集約しています。値の変更時は `docs/tasks.md` の表も更新します。

## ユーザーへの確認が必要な事項

- 決定済み: 使用するダイヤは指令の画面で切り替え（`static/master/dias.csv`。現行ダイヤ = `1151205dia.json` の 202612b、練習ダイヤ = `shin-renshu-24h.json` の新練習ダイヤ。2026-12-08。以前は oud2 の減便ダイヤ → 新練習ダイヤ → 202612b の順に切り替え。形式は `docs/data-sources.md`）、キロ程は手作りの `static/master/kiloposts.csv`（起点は遊園前 = 0 m）、列車番号は RTM の編成のエンティティ名に入れる運用です。確認済み: その名前は `TrainData.name` として WebCTC の Web 画面に表示されます。未確認: JSON の列車番号の括弧の数字（おそらく行路番号）と `cars`・`ops` の意味。oud2 の読み方は `docs/oud2-format.md`。
- WebCTC の API はソースで確認済み（`docs/webctc-api.md`）。信号の現示は画面に出さないため、取得しません（決定）。
- 決定済み: 通告の種類は着線変更・徐行・運転抑止・臨時停車・臨時通過・行先変更・自由文で、受領後は常時反映（spec.md）。バックエンドの置き場と指令側の画面も決定済み（`docs/tasks.md` の M6、M6b）。

## 制作の必須事項

どのマイルストーンでも省略しません。満たさない変更は完了扱いにしません。

1. **UI バインディングの徹底と検査**。画面部品は `TripState`（と導出値）の読み取りのみ。書き換えは `dispatch(Command)` だけで行います。`.svelte` からの `core/reduce` の直接呼び出し、状態への代入、`fetch` や `WebSocket` による直接のデータ取得（アダプタを経由しないもの）は禁止です。自動検査は `src/ui-binding.test.ts`（`npm test` に含まれます）。部品の追加時は spec.md 6 章の「バインディング」の表にも行を追加し、表と実装の一致を目視で確認します。
2. **コントラストの考慮と検査**。色はすべて `src/lib/ui/colors.css` の CSS 変数から使用し、`.svelte` への色の直書きは禁止です。文字色と背景色の組み合わせは `src/lib/ui/contrast.test.ts` の `PAIRS` に登録し、比率を検査します。基準は、主情報（白）が 7:1 以上、その他の文字が 4.5:1 以上、大きい文字（24px 以上）・意味を持つ図形と枠が 3:1 以上です（情報を持たない区切り線と面の境は対象外。spec.md の「デザイン言語」）。色や組み合わせの追加時は `PAIRS` にも追加します。
3. **日本語**。返答、ユーザーへの質問、コミットメッセージ、ドキュメント、コードのコメント、テスト名、画面の文言は日本語です。識別子と技術用語は原語のまま。文体は、です／ます調を基本とし、熟語（漢語）と体言止めを活用します（返答・質問・ドキュメント・コメント・コミットメッセージ・画面の文言のすべて。2026-11-28 決定）。地の文は「〜します」「〜です」、箇条書き・見出し・表・画面の短い文言は「自車の特定」「接続不可」のような体言止め。
4. **質問はカードで**。ユーザーに判断を求めるときは、選択肢つきの質問カード（AskUserQuestion）を使います。本文に質問を並べて終えることはしません。推奨案があれば先頭の選択肢にします。
5. **文字の余白の検査と修整**。面や枠を持つ要素の中の文字は、見た目で上下（左右対称の箱では左右も）が均衡し、左右の padding に食い込まない配置にします。Noto Sans JP は字の上の余白が広く、CSS の値どおりでは下へずれるため、文字の箱には `text-box: trim-both cap alphabetic` を適用し、padding を見た目の余白として決めます（grid・flex の箱に直接文字を入れると効かないため、ブロック化します）。検査は開発サーバーの画面で、コンソールから `__checkTextInsets()` を実行します（`src/lib/ui/text-inset.ts`）。返り値が空なら問題なし。iPad 縦（820×1180）で、状態を変えた画面（接近・停車・通告の選択・浸水域）でも確認します。

## 作業の約束

- サンプルデータ・クレジットへの本名の記載は禁止です。必要なら活動名「葛城ひなた」を使います。
- 仕様と食い違うコードを発見したら、修正前にユーザーへ確認します。仕様の変更時は `docs/spec.md` も同じ変更に含めます。
