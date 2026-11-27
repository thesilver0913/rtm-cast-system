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
  core.test.ts   テスト（node:test）
data/sample/     開発用のダミーデータ（参考画面に合わせた値。キロ程は仮）
docs/            仕様・データ一覧・タスク・画像資料
```

## コマンド

- コアのテスト: `node --test "src/lib/core/*.test.ts"`（Node 22.18 以上。追加の設定は不要）
- M0 以降は `npm test`（Vitest）、`npm run dev`、型チェックを使う。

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

- 決定済み: 使うダイヤは減便ダイヤ（添字 0）、キロ程は手作りの `data/master/kiloposts.csv`、列車番号は RTM の編成のエンティティ名に入れる運用。確認済み: その名前は `TrainData.name` で WebCTC の Web 画面に出る。未確認: `Operation*` の意味。詳細は `docs/oud2-format.md`。
- WebCTC は API をソースで確認済み（`docs/webctc-api.md`）。信号の現示は画面に出さないので取得しない（決定）。
- 通告の種類（着線変更と自由文のほかに、徐行・運転停止などを足すか）。バックエンドの置き場と指令側の画面は決定済み（`docs/tasks.md` の M6、M6b）。
- 通告タップ後に確認ダイアログを閉じたとき、選択状態を残すか（既定は残す）。

## 作業の約束

- 返答・コミットメッセージ・ドキュメントは日本語。
- サンプルデータ・クレジットに本名を出さない。必要なら活動名「葛城ひなた」を使う。
- 仕様と食い違うコードを見つけたら、直す前にユーザーへ確認する。仕様を変えたら `docs/spec.md` も同じ変更に含める。
