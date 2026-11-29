# 運転支援タブレット 仕様書

Minecraft 1.7.10 の Real Train Mod（RTM）と WebCTC を使う、運転士向けの運転支援画面です。iPad 縦向けの PWA として制作します。
この文書は設計の正本で、Claude Code による実装の入口です。根拠となる経緯は元の Docs 仕様書にもあります。

- 参考画面: [docs/assets/reference-screen.png](assets/reference-screen.png)（番号付きの注釈は [reference-screen-annotated.png](assets/reference-screen-annotated.png)）
- 型定義と純関数: `src/lib/core/`（テストあり）
- データ一覧と入手元: [data-sources.md](data-sources.md)
- 実装の進め方: [tasks.md](tasks.md)

## 1. 確定事項

| 項目 | 決定 |
|---|---|
| 形態 | PWA。HTTPS で配信し、Service Worker でマスタと画面をキャッシュ。新しい版の Service Worker が制御を引き継いだら自動で再読み込み（古い画面の残留の防止） |
| 画面の幅 | iPad 縦の 820 px 幅を基準に描画。画面の短辺が 820 px 未満の端末（スマホ、iPad mini）のみ viewport を `width=820` に固定し、端末の幅へ縮小して表示。820 px 以上の iPad は `width=device-width`（幅の固定で、iPad ではレイアウトの高さが実際より低く算出され、画面の下部が空白になるため） |
| フロントエンド | SvelteKit + TypeScript |
| データ元 | WebCTC（REST / WebSocket）と、自前のマスタ・バックエンド |
| 時刻表などのマスタ | ダイヤの JSON と自前の CSV（`static/master/`）を、起動時にサーバーの `/master/` から取得（`adapters/master-source.ts`）。ダイヤ改正はファイルの差し替えのみ。形式は `docs/data-sources.md` |
| 列車番号の右の「313」 | 使用する列車の形式名（`Formation.model`）。`aria-label` は「形式313」 |
| 駅カードの菱形 | 編成両数ごとの停止位置目標（番線ではない）。駅（と着線）×編成両数の自前マスタ（`Master.stopTargets`）に該当があればその値、なければ編成両数。`aria-label` は「停止位置目標 4」 |
| 番線 | 画面には非表示（着線で十分）。読み込んだ `StopTime.platform` は保持 |
| ヘッダーの区間速度 | 速度制限のマスタ（`Master.speedLimits`）の `kind: "section"` から表示。現在位置を含む区間から進行方向へ 2 区間。区間の端は最寄りの駅の略称 |
| 大数字「2」 | 自車の編成両数。数字のみを表示し、`aria-label` は「編成2両」 |
| 通告カード | 先頭の 1 枚だけを大きく、残りは右へ配列。並びは未受領が先頭。通告なしの時は欄を畳み、「受信している通告はありません」と下向きの小さな矢印のみ（空いた高さはレーンへ。実機の観察） |
| 通過駅の表示 | 「停」に代えて、灰色の座布団に上向きの矢印（「↑」）。通過駅もフォーカス駅になり、拡大カードに通過時刻（「15.57 15 通」）。着線と停止位置目標は非表示。通過駅のフォーカスのカードは灰色の枠で、発光なし（実機の観察） |
| 停車中の駅カード | 停チップ・着線・停止位置目標（菱形）・停止位置を隠し、駅名の横に発時刻。下段に、発時刻の 1 分前から「発車時刻まであと N 秒」、発時刻から 15 秒未満は「定刻」、以後は 5 秒刻みの「N 秒延」（実機の観察。1 分以上の遅延の書式は未確認のため「N分M秒」で仮置き） |
| 略図の駅 | 駅の範囲に角丸の縦長の枠と、駅名の縦書き（実機の観察）。範囲のマスタがないため、駅のキロ程の前後 100 m（仮）。枠が短く駅名が収まらない場合は駅名を非表示 |
| アニメーション | フォーカスの駅カードの定期的な発光（通過駅を除く）。駅が進むとレーンが上から 1 枚分送られ、左のストリップも自動で滑らかに送り（実機の観察）。端末の「視差効果を減らす」の設定では無効 |
| 通告のタップ | カードの選択とハイライト、同時に受領の確認ダイアログを表示。受領はダイアログの「受領」の押下時のみ。ダイアログを閉じても選択は維持。受領済み・送信中のカードのタップは選択のみ。選択中のカードの再タップで選択解除 |
| 着線の表示 | 通告の選択中は通告の値（ハイライト付き）。非選択時はダイヤの値。未受領でも、選択しない限りダイヤの値のまま |
| 「次へ」ボタン | 停車中の押下で発時刻の実績を記録し、走行中へ復帰。接近中の押下で着時刻の実績を記録（停車は通常は自動のため、WebCTC の不使用時などの手動の記録用）。ボタンの文言は常に「次へ」（実機の観察。従来の「停車／発車」から変更） |
| 「戻る」ボタン | 直前の実績記録の取り消し |
| 停車・発車の自動記録 | WebCTC の使用中のみ動作。停車は常に自動で、接近中に次の停車駅の近傍（前後 200 m）で速度 0 になった瞬間に記録（実機の観察）。発車は設定の「自動送り」で切り替え（既定は使用）。自動送りでは停車中に動き出した瞬間に自動で記録、手動送りでは「次へ」の押下で記録（実機の動作）。時刻はその時点の補正後の時刻。「次へ」と「戻る」も併用可。判定は速度の変化の瞬間のみのため、「戻る」で取り消した記録は再記録なし |
| 行先バーの「欠け」 | 仕様どおり。時刻表ストリップが行先バーの下に潜り込む形 |
| 浸水域タグ | 平常時は灰色。浸水域への進入時だけハイライト・着色 |
| 「場」の記号 | 場内信号機 |
| 時計 | 時刻サーバーを優先し、同期の途絶時は端末時計へ切り替え。オフセットは保持 |
| 時刻の仮データ | 参考画像の時刻の逆転（四日市の発が南四日市の着より遅い）はダミーデータ。左が着、右が発 |

### 実装で決めた既定（変更可）

| 項目 | 既定 | 理由 |
|---|---|---|
| 時計が端末時計のとき | 時計の横に控えめな印 | 取得元の明示のため |
| 測位が使えないとき | 現在位置の矢印を灰色にし「測位不可」を表示。フォーカス駅は直前の値を保持 | 誤った位置の表示を防ぐため |
| 浸水域のデータ | 自前のマスタ（キロ程の区間）。Waypoint の Geofence での代用は将来 | WebCTC からの取得可否が未確認のため |
| 駅接近の距離 | 500 m | 仮の値。実機で調整（`APPROACH_DISTANCE_M`） |
| 自動記録の停止の判定 | 0.5 km/h 未満 | WebCTC の画面の四捨五入で 0 km/h（`STOPPED_BELOW_KMH`） |
| 自動記録の停車の範囲 | フォーカス駅のキロ程の前後 200 m | 仮の値。駅手前の信号待ちの除外のため（`AUTO_ARRIVE_RANGE_M`） |
| 浸水域の境界の幅 | 20 m | 仮の値（`HAZARD_HYSTERESIS_M`） |
| 同期途絶の判定 | 10 秒 | 仮の値（`CLOCK_STALE_AFTER_MS`） |
| 「次へ」で停車を記録できる状態 | 停車駅への接近中のみ | 駅の外での誤記録を防ぐため |
| 浸水域内のタグの色 | 橙（黒い文字） | 赤は未受領（要対応）の意味に確保するため |
| 略図の橋の記号 | 非表示 | 従来、停車駅のキロ程に描いていた記号は、実機の観察から橋の記号と推定（分岐ではない）。橋のマスタの用意時に追加 |

## 2. デザイン言語

iPadOS（Apple HIG）のダークモードを土台に、車載・航空 HMI の高コントラストと、運転士用時刻表の記法を重ねたものです。

- 背景は純黒。持ち上げた面は `#1C1C1E`〜`#2C2C2E` 相当のダークグレー。
- 色の意味の固定。青は主操作・停車・選択、赤は未受領（要対応）、橙は補助属性（停止位置）、灰は通過・非活性、白は主情報。
- 角丸の連続曲線。フォーカス中のカードは青の太枠。
- 文字は Noto Sans JP（`@fontsource-variable/noto-sans-jp` で自前配信）。数字も同じ書体で、等幅（`font-variant-numeric: tabular-nums`）。
- 箱の中の文字は、見た目の上下（左右対称の箱では左右も）を均等に配置。文字の箱は `text-box: trim-both cap alphabetic` で字の高さに切り詰め、padding を見た目の余白とする。
- 時刻の記法は「時.分 秒」。秒だけ小さく添える形（例 `13.41 30`）。時刻表ストリップは分と秒のみ（例 `.41 30`）。
- 標識は実物の形の写し。停止位置目標は赤縁の白い菱形、速度制限は白地に黒の数字。
- 細い区切り線と面の境（時刻表の縦の軸線、道の切れ目など、情報を持たないもの）は参考画面どおりの暗さで可。図形・枠の 3:1 は、意味を持つ図形と枠（駅の枠、略図の記号、選択の枠など）に適用。
- 装飾目的の要素の追加は禁止。絵文字も不使用。アイコンは SF Symbols 調の線画（自作 SVG）。

## 3. 画面構造

```
Screen（iPad 縦、黒背景）
├─ SystemStatusBar（OS 標準）
├─ HeaderBar
│   ├─ TrainIdentity［列車番号｜車両形式｜編成両数（大数字）］
│   ├─ SectionSpeedLimits［区間×制限速度の行（現在位置から 2 区間）］
│   └─ ActionIcons［通知｜設定｜状態］（ボタン。押下で MenuDialog）
├─ NoticeStrip（横スクロール。先頭が大きいカード）
│   └─ NoticeCard［未受領バッジ｜通告番号｜種別｜本文］
├─ ContextBar［アイコン｜行先｜浸水域タグ｜キロ程］
├─ MainArea（同じ駅の並びを 3 通りに描画）
│   ├─ TimetableStrip（左・縦スクロール）
│   │   └─ StationRow［駅名｜着｜発］ + SegmentTime（駅間時分）
│   ├─ PerspectiveLane（中央）
│   │   ├─ StationCard（非フォーカス）
│   │   ├─ StationCard（フォーカス）［停チップ（通過は↑）｜着線｜停止位置目標（菱形）｜着時刻（停車中は発時刻、通過駅は通過時刻）｜停止位置｜発車の秒読み（停車中）］
│   │   └─ SpeedLimitSign
│   └─ RouteDiagram（右）［駅の範囲の枠｜場内信号機｜現在位置矢印］
└─ ActionBar［Clock｜戻る｜次へ］
```

左のストリップ、中央のレーン、右の略図は、同じ「駅の並び（停車・通過） + フォーカス駅の添字」から描画します。データは 1 系統です。

### 部品の状態

| 部品 | 状態 |
|---|---|
| StationRow | 停車（青枠）/ 通過（灰色、着は `--`）/ 通過済み（灰色） |
| StationCard | 非フォーカス（灰面）/ フォーカス（黒面、青の太枠、拡大）。フォーカス駅の駅名は 44 px を上限に、長い駅名は最大 2 行へ折り返して縮小（カードの幅を超えないため）。停車中は停チップ・着線・菱形・停止位置を隠し、駅名の横に発時刻（終着など発時刻のない駅は着時刻）、下段に発車の秒読み。通過駅は灰色の「↑」の座布団と通過時刻、灰色の枠で発光なし |
| NoticeCard | 未受領（赤バッジ）/ 送信中 / 受領済 / 選択中（ハイライト） |
| 浸水域タグ | 平常（灰）/ 浸水域内（着色） |
| 時計 | サーバー同期 / 端末時計（印付き） |
| アクションボタン | 「次へ」（青塗り。押下できない状態は灰色）。「戻る」は灰色の副ボタン |

### 3.1 起動時の行路選択と列車番号の照合

1. 起動時に行路の選択画面を表示。一覧は行路名（ダイヤの JSON の `work` のキー、例 `桜03S`）、始発〜終着、列車の本数。
2. 行路の選択で、その行路の列車番号の並びが確定（マスタ）。列車の選択で運転の画面へ移行（M4。WebCTC との照合までは手動選択）。ヘッダーの列車番号の押下で再選択。
   行路の一覧の上の検索欄で、列車番号からの逆引きも可（該当の列車の選択で運転の画面へ直行）。
3. WebCTC の `/api/trains` から、`name`（RTM の編成の名前欄）が選択した列車番号と一致する編成を自車と判定。名前は車両ごとのため、編成の列車番号は運転士の乗る車両 → 制御車 → その他の順で、名前の付いた車両から取得（折り返しで反対側の車両に前の列車番号が残る場合への対処）。同じ番号が複数あるときは運転士による選択（候補は運転士の Minecraft ID と両数。M5 で決定。ID の入力は必要になった時点で追加）。一度特定した編成は編成 ID で追跡。
4. 折り返しなどで運転士が RTM 側で名前を書き換えたら、`name` の変化を検知し、行路の次の番号なら次の列車へ自動で切り替え。
5. 不一致時（行路にない番号、車両の不在）は、「WebCTC: 7003 / 行路: 7001」のように食い違いを画面に表示し、手動選択を可能にする。無断で別の列車に合わせることは禁止。

## 4. 状態遷移

画面は 5 つの独立した状態の組み合わせで描画します。相互に影響しないため、直積にせず個別に保持します。実装は `src/lib/core/reduce.ts`。

```mermaid
stateDiagram-v2
  direction LR
  state "走行フェーズ" as run {
    [*] --> stopped: 列車の選択（始発駅に停車中。着の実績は空）
    running --> approaching: approach（駅に接近）
    approaching --> stopped: arrive（自動記録、または「次へ」）/ 着の実績を記録
    stopped --> approaching: undo（戻る）/ 着の実績を消去（始発駅では無効）
    stopped --> running: depart（「次へ」、または自動送り）/ 発の実績を記録
    running --> stopped: undo（戻る）/ 発の実績のみ消去
  }
```

```mermaid
stateDiagram-v2
  direction LR
  state "通告の受領" as ack {
    [*] --> unacked
    unacked --> acking: ackNotice（確認ダイアログで受領）
    acking --> acked: ackConfirmed（サーバーが確定）
  }
```

```mermaid
stateDiagram-v2
  direction LR
  state "通告の選択" as sel {
    [*] --> unselected
    unselected --> selected: selectNotice（タップ）
    selected --> unselected: selectNotice(null)
  }
```

```mermaid
stateDiagram-v2
  direction LR
  state "時計の取得元" as clk {
    [*] --> device: 起動（最初の同期まで端末時計）
    device --> server: 同期（sync）
    server --> device: 同期途絶（lost）
  }
```

```mermaid
stateDiagram-v2
  direction LR
  state "浸水域タグ" as hz {
    [*] --> outside
    outside --> inside: 進入（区間の内側）
    inside --> outside: 退出（区間の外へ 20 m 離脱）
  }
```

- 無効な遷移は無視します（状態は不変）。例: 接近前の停車（「次へ」）。
- 受領は、サーバー確定まで「送信中」と「受領済」を区別して表示します。送信は冪等キー付きの未送信キューを経由し、オフライン時は「送信中」のままキューに残ります。

## 5. 導出値

実装は `src/lib/core/derive.ts`。

| 導出値 | 計算 |
|---|---|
| 駅間時分 | 次駅の着 − 前駅の発。前駅が通過駅なら通過時刻（`departure` に格納）を使用 |
| フォーカス駅 | 停車中（着の記録あり・発の未記録）の駅。それ以外は、現在キロ程より進行方向にある最初の駅（通過駅を含む。発車済みの駅は除外。停車駅は駅のキロ程の先 200 m までは駅に残留扱い、通過駅はキロ程の通過で次へ）。`focusIndex` |
| 次の停車駅 | フォーカス駅と同じ規則で、通過駅を除外したもの。「停車」の記録先、駅接近・自動記録の判定に使用。`nextStopIndex` |
| 駅接近 | 次の停車駅までの距離 ≦ 500 m |
| 発車の秒読み | `departureStatus`（発時刻の 1 分前から。発時刻と補正後の現在時刻の差。±12 時間に正規化し、24 時超の時刻表にも対応） |
| 表示する着線 | 選択中の通告がその駅の着線変更ならその値（ハイライト）、なければダイヤの値 |
| 浸水域タグ | 現在キロ程が浸水区間内か。境界はヒステリシス |
| 表示時刻 | 端末時刻 + `clock.offsetMs` |
| 時刻表の検証 | 「発 ≧ 着」「次駅の着 ≧ 前駅の発」。違反は警告扱いで、表示は継続 |
| 遅延 | 実績の着 − 予定の着（この画面には非表示） |
| キロ程（WebCTC の座標から） | 駅の WayPoint をキロ程順に結んだ折れ線への射影と内分（`kilopostFromPos`）。60 m 超の離隔で測位不可 |

キロ程は m で保持し、表示時に `013 k 232 m` へ整形します。時刻は 0 時からの秒で保持し、24 時超（25:10:00 = 90600）を許容します。

## 6. バインディング

表示は読み取り専用です。状態は `TripStore`（`src/lib/state/trip.svelte.ts`）が保持し、画面の操作は `dispatch(Command)` で `reduceTrip` に渡します。アダプタからは、位置を `updatePosition`（コアの `applyPosition`。接近の判定、浸水域タグ、測位不可時のキロ程の据え置き）、時計を `updateClock`、編成両数を `updateCarCount` で渡します。

```
[ダイヤ・マスタ] [通告] [位置・時計] ──▶ TripState（単一の状態）──▶ 各画面部品（購読）
                                          ▲
                          [次へ][戻る][通告タップ] ─┘（Command → 状態遷移）
```

部品は `src/lib/ui/`、組み立ては `src/lib/ui/TripScreen.svelte`（`TripStore` を受理）。データの入口はルートで決定します（`/` は本番で、`MasterSource` から行路を選んで運転の画面へ移行。`/dev/sample` は参考画面に合わせたサンプル）。

| 部品 | 束縛先 | 更新 |
|---|---|---|
| 行路の選択（`WorkPicker`） | `MasterSource` の行路の一覧（行路名、始発〜終着、本数）と列車の一覧（列車番号、発時刻、始発〜終着）、運転中の行路と列車。行路の一覧の上の検索欄で列車番号からの逆引き（部分一致、全角・小文字も可。入力は画面だけの一時状態）。結果は列車番号・行路名・発時刻・始発〜終着で、選択で運転の画面へ直行。列車の選択でルートが新しい `TripStore` を生成 | 起動時、列車番号のタップ時 |
| ヘッダー（`HeaderBar`） | `train`。列車番号の押下で行路の選択へ戻る（`ontrain`）。区間速度（`sectionSpeedRows`：`master.speedLimits` の区間、`master.stations` の略称、`position`） | 位置更新時 |
| 通告カード（`NoticeStrip`/`NoticeCard`） | `notices`（`sortNotices`。空なら畳んだ表示）、`selectedNoticeId`。タップ時は `TripScreen` が `selectNotice` を dispatch し、未受領なら確認ダイアログを表示。選択中のカードの再タップで `selectNotice(null)` | push 受信時、タップ時 |
| ヘッダーのアイコン（`HeaderBar` の通知・設定・状態）と `MenuDialog` | 開いているダイアログ（`TripScreen` の画面だけの一時状態）。通知は `notices`（`sortNotices`）の一覧で、項目の押下は通告カードのタップと同じ処理（`selectNotice` の dispatch、未受領なら受領の確認ダイアログ）。設定は行路・列車の再選択（`ontrain`）と WebCTC の使用の切り替え（ルートの `liveOn`。`?live=off` と同じ）、自動送りの切り替え（ルートの `autoOn`。発車の自動記録の有無。判定は `autoRunCommand`、dispatch はルート）。状態は WebCTC（ルートが作る文言）、測位（`position.valid`・`accuracy`）、時計（`clockSourceAt`） | 押下時 |
| 受領の確認ダイアログ（`AckDialog`） | 確認中の通告（`TripScreen` の画面だけの一時状態。未受領時のみ表示）。「受領」で `ackNotice` を dispatch。「閉じる」・Esc では選択を維持 | タップ時、受領時 |
| 行先・キロ程（`ContextBar`） | `train.destination`、`position` | 位置更新時 |
| 浸水域タグ（`ContextBar`） | `hazard`（`applyPosition` が `position` と `master.hazardZones` から更新） | 位置更新時 |
| ストリップ（`TimetableStrip`） | `timetable`、フォーカス駅（`focusIndex`）、駅間時分（`segmentSeconds`） | フォーカス駅の変化時 |
| レーン（`PerspectiveLane`/`StationCard`） | `timetable`、フォーカス駅、着線（`displayedTrack`：`notices`、`selectedNoticeId`）、停止位置目標（`stopTargetLabel`：`master.stopTargets`、`train.formation.carCount`、表示中の着線）、着発の時刻（`phase`）、発車の秒読み（`departureStatus`：`phase`、フォーカス駅の発時刻、`TripScreen` が計時する補正後の現在時刻） | フォーカス駅・選択・停車の変化時、停車中は 250 ms ごと |
| 速度制限標（`PerspectiveLane`） | `master.speedLimits` の `kind: "restriction"`、`position`（`upcomingSpeedLimit`：現在位置からフォーカス駅までの制限） | 位置更新時 |
| 略図（`RouteDiagram`） | `position`、`master.signals`、`timetable`（駅の範囲の枠は駅のキロ程の前後 `STATION_HALF_LENGTH_M`） | 位置更新時 |
| 時計（`ActionBar`） | `clock`（`correctedNowMs`、`clockSourceAt`）。端末時刻は部品の中で 250 ms ごとに取得 | 1 Hz（秒の部分だけ再描画） |
| 次へ・戻るボタン（`ActionBar`） | `phase`、有効・無効は `TripStore.can(Command)`。「次へ」の押下で、停車中は `depart`、それ以外は `arrive`（`atSec` は押下時の補正後の時刻、`secondsOfDayAt`）・`undo` を dispatch | 状態遷移時 |
| WebCTC の状態の帯（`TripScreen` の `liveMessage`） | ルートが `decideLive` の結果から作る文言（列車なし、食い違い「WebCTC: 7003 / 行路: 7001」、同一番号の複数、接続不可）。押下時、食い違い・列車なしは行路の選択、複数は自車の選択を表示 | 1 秒ごと |
| 自車の選択（`FormationDialog`） | 同じ列車番号の編成の候補（運転士、両数、編成 ID）。選択でルートがその編成を追跡 | 候補の複数化時 |
| 開発用の操作（`DevPanel`。開発サーバーでのみ表示） | `position`・`clock`・`notices`。アダプタの代わりに `updatePosition`（キロ程のスライダー、測位の可否）、`updateClock`（同期・途絶）、`ackConfirmed`（受領の確定）を送出 | 操作時 |

## 7. 外部との接続

画面は特定のデータ元に依存させず、次のアダプタ経由で `TripState` を更新します。

| アダプタ | 役割 | 状態 |
|---|---|---|
| `MasterSource` | 時刻表・駅・速度制限などのマスタを `Timetable` と `Master` で返却。行路の一覧も返却 | 実装済み（`httpMasterSource`。`/master/` のダイヤの JSON と CSV） |
| `LiveSource` | 列車の位置・編成・在線を返却（WebCTC） | 実装済み（`adapters/webctc.ts`。`/api/trains` を 1 秒ごとに取得、`/api/waypoints` を起動時に 1 回取得）。座標は駅の WayPoint を結んだ折れ線でキロ程へ変換（`kilopostFromPos`）。開発サーバーは `.env.local` の `WEBCTC_URL` へ `/api` を中継 |
| `NoticeSource` | 通告の受信と受領の送信 | 自前のバックエンド（WebCTC と同じマシン、Node + SQLite が第一候補）。指令側の画面は同じアプリの `/dispatch`（`docs/tasks.md` の M6、M6b） |
| `ClockSource` | サーバー時刻の取得 | 自前（WebCTC は時刻を返さない） |

PWA の条件: HTTPS は必須です（WebCTC は SSL 非対応のため、cloudflared などのプロキシを使用）。WebCTC とオリジンが異なると CORS の問題が出るため、リバースプロキシによる同一オリジン化が安全です。

配布の方式（決定）: Minecraft サーバーのマシンで Node のプロセスを 1 つ稼働させ、画面の配信・WebCTC への中継・通告と実績のバックエンドを兼務させます。HTTPS は Cloudflare Tunnel で付与します。運転士には URL を渡し、iPad の「ホーム画面に追加」で使ってもらいます（`docs/tasks.md` の M7）。

## 8. 未確認・未決

| 項目 | 内容 |
|---|---|
| 行路の取り出し | ダイヤの JSON の `work` に行路名と列車番号の並びあり（決定）。列車番号の括弧の数字（`0582(139)`）の意味は要確認 |
| 信号の現示 | 画面は「場」の記号（位置）のみ表示。現示は取得しない（決定） |
| 通告の種類 | 着線変更と自由文は決定済み。徐行・運転停止などの追加は未決 |
| 時刻の基準 | 実時間かゲーム内時間か。現状は実時間で進行。ゲーム内時間を使う場合は変更が必要 |
