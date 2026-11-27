# rtm-cast-system（運転支援タブレット）

Minecraft 1.7.10 の Real Train Mod（RTM）と WebCTC を使う、運転士向けの運転支援画面。iPad 縦向けの PWA。

## まず読むもの

1. `docs/spec.md` — 仕様の正本（確定事項、デザイン言語、画面構造、状態遷移、導出値）
2. `docs/data-sources.md` — 必要データと入手元、確度（確認済 / 要確認 / 自前）
3. `docs/tasks.md` — 実装の順番（M0〜M7）と、各段階の完了の条件
4. `docs/assets/reference-screen.png` — 参考画面（注釈付きは `reference-screen-annotated.png`）

## 技術

- SvelteKit + TypeScript、PWA（HTTPS、Service Worker）。状態は Svelte の runes のストアで持つ。
- データ元は WebCTC（REST / WebSocket）と、自前のマスタ・バックエンド。画面は特定のデータ元に依存させず、アダプタ（`MasterSource` / `LiveSource` / `NoticeSource` / `ClockSource`）を介して `TripState` を更新する。

## 構成

```
src/lib/core/    型定義と純関数。フレームワーク非依存。テストあり
  types.ts       型（TripState、Command など）
  derive.ts      導出値と表示用の整形（駅間時分、フォーカス駅、着線、浸水域、時計）
  reduce.ts      コマンドによる状態遷移
  core.test.ts   テスト
src/lib/adapters/master-source.ts  MasterSource（起動時に /master/ のファイルを取り、マスタ・行路・時刻表にする）
src/lib/adapters/webctc.ts  LiveSource（WebCTC の列車・WayPoint。自車の特定と座標 → キロ程の基準点）
src/lib/adapters/dia-json/  ダイヤの JSON の 1 列車を Timetable にする
src/lib/adapters/oud2/  .oud2 の読み取りと変換（時刻表には使わない。oud2 のダイヤを試すときのために残す）
src/lib/state/   TripStore（runes で TripState を持ち、dispatch を受ける）
src/lib/ui/      色の CSS 変数（colors.css）とコントラストの検査
src/routes/      画面（SvelteKit）。`/` は本番（行路選択 → 運転の画面）、`/dev/sample` は参考画面に合わせたサンプル
src/ui-binding.test.ts  UI バインディングの検査
static/master/   実マスタ（ダイヤの JSON、kiloposts.csv、自前マスタの CSV）。/master/ で配信し、差し替えで更新する
data/master/     oud2（資料。時刻表には使わない）
data/sample/     開発用のダミーデータ（参考画面に合わせた値。キロ程は仮）
docs/            仕様・データ一覧・タスク・画像資料
```

## コマンド

- テスト: `npm test`（Vitest。コア・oud2・UI バインディング・コントラストの検査を含む）
- 型チェック: `npm run check`
- 開発サーバー: `npm run dev`（`.claude/launch.json` の `dev`）。WebCTC につなぐには `.env.local` に `WEBCTC_URL` を書く（`/api` を中継する。例は `.env.example`。URL はリポジトリに載せない）
- ビルド: `npm run build`（Service Worker と manifest も出る）

## 守ること

- **単方向データフロー**。画面は `TripState` を読むだけで、操作は `Command` として `reduceTrip` に渡す。画面部品が状態を直接書き換えない。
- **コアは純関数**。`src/lib/core/` に Svelte・DOM・現在時刻の参照を入れない。時刻は引数で受け取る。
- 時刻は 0 時からの秒（24 時超を許容）、キロ程は m で持つ。表示のときだけ整える。
- 無効な遷移は無視する（状態を変えない）。例: 駅接近の前の「停車」。
- 受領・実績の送信は、冪等キー付きの未送信キューを経由する。受領はサーバー確定まで「送信中」と「受領済」を区別する。
- データの確度を守る。「要確認」の行は、実機の確認結果が出るまで、推測で実装しない。
- 画面は参考画面に合わせる。装飾目的の要素は足さない。絵文字は使わない。アイコンは SF Symbols 調の線画（自作 SVG）。色の意味（青・赤・橙・灰・白）は spec.md の「デザイン言語」に従う。
- 仮の定数（駅接近 500 m など）は `derive.ts` の先頭にまとめてある。値を変えるときは `docs/tasks.md` の表も更新する。

## ユーザーへの確認が必要なもの

- 決定済み: 使うダイヤは `static/master/shin-renshu-24h.json` の新練習ダイヤ（時刻表と行路。oud2 の減便ダイヤから切り替え。形は `docs/data-sources.md`）、キロ程は手作りの `static/master/kiloposts.csv`（起点は遊園前 = 0 m）、列車番号は RTM の編成のエンティティ名に入れる運用。確認済み: その名前は `TrainData.name` で WebCTC の Web 画面に出る。未確認: JSON の列車番号の括弧の数字（おそらく行路番号）と `cars`・`ops` の意味。oud2 の読み方は `docs/oud2-format.md`。
- WebCTC は API をソースで確認済み（`docs/webctc-api.md`）。信号の現示は画面に出さないので取得しない（決定）。
- 通告の種類（着線変更と自由文のほかに、徐行・運転停止などを足すか）。バックエンドの置き場と指令側の画面は決定済み（`docs/tasks.md` の M6、M6b）。

## 制作の必須事項

どのマイルストーンでも省かない。満たさない変更は完了にしない。

1. **UI バインディングの徹底と検査**。画面部品は `TripState`（と導出値）を読むだけ。書き換えは `dispatch(Command)` だけで行う。`.svelte` から `core/reduce` を直接呼ばない、状態へ代入しない、`fetch` や `WebSocket` で直接データを取らない（アダプタを通す）。自動の検査は `src/ui-binding.test.ts`（`npm test` に含まれる）。部品を足したら spec.md 6 章の「バインディング」の表にも行を足し、表と実装が合っているかを目で確かめる。
2. **コントラストの考慮と検査**。色はすべて `src/lib/ui/colors.css` の CSS 変数から使い、`.svelte` に色を直書きしない。文字色と背景色の組み合わせは `src/lib/ui/contrast.test.ts` の `PAIRS` に登録し、比率を検査する。基準は、主情報（白）が 7:1 以上、その他の文字が 4.5:1 以上、大きい文字（24px 以上）・意味を持つ図形と枠が 3:1 以上（情報を持たない区切り線と面の境は対象外。spec.md の「デザイン言語」）。色や組み合わせを足したら `PAIRS` にも足す。
3. **日本語**。返答、ユーザーへの質問、コミットメッセージ、ドキュメント、コードのコメント、テスト名、画面の文言は日本語。識別子と技術用語は元のまま。文体は、です／ます調を基本とし、熟語（漢語）と体言止めを活用する（返答・質問・ドキュメント・コメント・コミットメッセージ・画面の文言のすべて。2026-11-28 決定）。地の文は「〜します」「〜です」、箇条書き・見出し・表・画面の短い文言は「自車の特定」「接続不可」のような体言止め。既存の常体の文は、触れた箇所から順に改める。
4. **質問はカードで**。ユーザーに判断を求めるときは、選択肢つきの質問カード（AskUserQuestion）で出す。本文に質問を並べて終わらせない。おすすめがあれば先頭の選択肢にする。
5. **文字の余白の検査と修整**。面や枠を持つ要素の中の文字は、見た目で上下（左右対称の箱では左右も）が釣り合い、左右の padding に食い込まないようにする。Noto Sans JP は字の上の余白が広く、CSS の値どおりに置くと下へずれるので、文字の箱には `text-box: trim-both cap alphabetic` を当て、padding を見た目の余白として決める（grid・flex の箱に直に文字を入れると効かないので、ブロックにする）。検査は開発サーバーの画面で、コンソールから `__checkTextInsets()` を呼ぶ（`src/lib/ui/text-inset.ts`）。返り値が空なら問題なし。iPad 縦（820×1180）で、状態を変えた画面（接近・停車・通告の選択・浸水域）でも確かめる。

## 作業の約束
- サンプルデータ・クレジットに本名を出さない。必要なら活動名「葛城ひなた」を使う。
- 仕様と食い違うコードを見つけたら、直す前にユーザーへ確認する。仕様を変えたら `docs/spec.md` も同じ変更に含める。
