# WebCTC の API（ソースから確認）

`WebCTC/WebCTC` のソース（調査したコミット f008f86、2026-08-25）を読んで確認した内容。実機での挙動は未検証。実行時には `/api/openapi.json` と `/swagger` でも確認できる（OpenAPI は注釈からビルド時に生成される）。待ち受けポートの既定は 8080（設定ファイルで変更可）。

## 認証と配信

- 読み取り系の GET は認証なし。更新系（WayPoint の更新、RailGroup の作成、TeCon の操作など）だけがセッション認証（`auth-session`）。この画面は読み取りだけ使う。
- CORS の設定は見つからなかった。別のオリジンのページからブラウザで直接取得すると拒否される見込み。PWA と同じオリジンになるようリバースプロキシで中継する（`docs/spec.md` の HTTPS の方針と同じ）。
- 列車の位置などの WebSocket はない。列車は GET を一定間隔で取得（ポーリング）する。

## この画面で使うもの

| 経路 | 内容 | 画面での用途 |
|---|---|---|
| `GET /api/trains` | 全車両（`TrainData` の配列）。`/api/trains/{entityId}` は 1 両 | 自車の速度・位置・列車番号 |
| `GET /api/formations` | 全編成（`FormationData`）。`/{id}`、`/{id}/trains` もある | 編成両数（`entities` の数）、制御車、進行方向、編成速度 |
| `GET /api/waypoints` | WayPoint（識別名、表示名、座標、範囲） | 駅の位置。キロ程への変換の基準 |
| `WS /api/railgroups/state/ws` | 最初に RailGroup の UUID の配列を送ると、状態（`locked`、`reserved`、`trainOnRail`、`trainName`）が届く | 区間ごとの在線と、その列車名 |
| `GET /api/rails` ほか | 線路の形状 | 位置からキロ程を出す補助（必要なら） |

## 主な型

- `TrainData`: `formation`（編成 ID）、`id`（エンティティ ID）、`speed`（Float）、`notch`、`modelName`、`isControlCar`、`signal`（Int、直近の信号の現示値）、`driver`、`passengers`、`pos`（ワールド座標 x,y,z）、`name`、`customButton`、`dataMap`。
- `FormationData`: `id`、`entities`（各車両の `train` ID、`entryId`、`dir`）、`controlCar`（`TrainData?`）、`driver`、`direction`、`speed`、`currentRailMap`（今いる線路）。

## 画面の項目との対応

| 画面の項目 | 取得元 | 確度 |
|---|---|---|
| 列車番号 | `TrainData.name`。ソースでは `resourceState.name` を返している。RTM の編成ごとの名前欄（未設定だと「no_name」）にあたると思われる。この欄に oud2 の列車番号を入れる運用 | 確認済（WebCTC の Web 画面に name が出る。ユーザー確認） |
| 編成両数（大きな数字） | `FormationData.entities.size`（`/api/formations/{id}`） | ソースで確認 |
| 速度 | `TrainData.speed` × 72 が km/h。WebCTC 自身の画面（MapView）も `speed * 72` を四捨五入して「km/h」と表示している（制御車の値、または編成の `speed`） | ソースで確認、画面の表示とも一致 |
| 現在位置 | `TrainData.pos` はワールド座標。キロ程への変換は自前（下記） | 自前 |
| 信号の現示 | 使わない。画面は「場」の記号（位置）だけを出す。位置は自前のマスタ | 決定 |
| 進行方向 | `FormationData.direction` | 値の意味は要確認 |
| 「戻る」の実績の記録、通告 | WebCTC にはない（自前のバックエンド） | — |
| 区間速度、速度制限、停止位置、浸水域 | WebCTC にはない（自前のマスタ） | — |

## キロ程への変換（提案）

WebCTC はワールド座標しか返さない。駅の WayPoint（座標を持つ）に駅のキロ程（`kiloposts.csv`）を対応づけ、隣り合う駅の WayPoint の間で、列車の座標を線分に射影して内分する。精度は WayPoint の間隔しだいなので、駅の間に WayPoint を足せば上がる。曲線の多い区間は、線路の形状（`/api/rails`）から距離を出す方法もある。

駅マスタの `waypointId` は、WayPoint の識別名（`identifyName`）に対応させる。実装は `adapters/webctc.ts` の `anchorsFrom` と `core/derive.ts` の `kilopostFromPos`。

実際のサーバーで確かめたこと（M5）: WayPoint は 46 件で、時刻表の駅はすべて表示名が駅名と同じ（学園都市だけ「南伯方学園都市」）。隣の駅との直線距離はキロ程表の差とほぼ合う（差は多くの区間で 1 割未満）。OpenAPI の `TrainData` は `formation`（整数）、`pos`（x, y, z）、`driver`（文字列）、`name` を持ち、手で書いた型と合う。

## 実装への影響

- `LiveSource` は `/api/trains`（または `/api/formations`）のポーリングと、必要に応じて RailGroup の WebSocket で組む。ポーリング間隔の初期値は 1 秒。
- 自車の特定は、車両の `driver`（搭乗者名）または `name`（列車番号）で行う。複数人が同時に使う場合は、画面ごとに自車を選べるようにする。
- 時計は WebCTC から取れない。時計の取得元は従来どおり（サーバー優先、端末へフォールバック）。
