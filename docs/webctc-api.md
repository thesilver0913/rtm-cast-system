# WebCTC の API（ソースから確認）

`WebCTC/WebCTC` のソース（調査したコミット f008f86、2026-08-25）の読解で確認した内容です。実機での挙動は未検証です。実行時には `/api/openapi.json` と `/swagger` でも確認できます（OpenAPI は注釈からビルド時に生成）。待ち受けポートの既定は 8080（設定ファイルで変更可）。

## 認証と配信

- 読み取り系の GET は認証なし。更新系（WayPoint の更新、RailGroup の作成、TeCon の操作など）のみセッション認証（`auth-session`）。この画面は読み取りのみ使用。
- CORS の設定は未発見。別オリジンのページからのブラウザでの直接取得は拒否される見込み。PWA と同一オリジンになるよう、リバースプロキシで中継（`docs/spec.md` の HTTPS の方針と同じ）。
- 列車の位置などの WebSocket はなし。列車は GET を一定間隔で取得（ポーリング）。

## この画面で使うもの

| 経路 | 内容 | 画面での用途 |
|---|---|---|
| `GET /api/trains` | 全車両（`TrainData` の配列）。`/api/trains/{entityId}` は 1 両 | 自車の速度・位置・列車番号 |
| `GET /api/formations` | 全編成（`FormationData`）。`/{id}`、`/{id}/trains` もあり | 編成両数（`entities` の数）、制御車、進行方向、編成速度 |
| `GET /api/waypoints` | WayPoint（識別名、表示名、座標、範囲） | 駅の位置。キロ程への変換の基準 |
| `WS /api/railgroups/state/ws` | 最初に RailGroup の UUID の配列を送ると、状態（`locked`、`reserved`、`trainOnRail`、`trainName`）が届く | 区間ごとの在線と、その列車名 |
| `GET /api/rails` ほか | 線路の形状 | 位置からキロ程を出す補助（必要時） |
| `GET /api/signals` | 信号機など（`pos`、`rotation`、`signalLevel`、`blockDirection`、`modelName`）。実機で 1532 件。標識・時計・進路表示なども含み、種別（場内・出発・閉塞）と名前はなし | 略図の信号機の位置（種別は出さない）。機種名で本線の信号機に限定し、`rotation` から対象の進行方向を判定（`signalsFrom`） |

## 主な型

- `TrainData`: `formation`（編成 ID）、`id`（エンティティ ID）、`speed`（Float）、`notch`、`modelName`、`isControlCar`、`signal`（Int、直近の信号の現示値）、`driver`、`passengers`、`pos`（ワールド座標 x,y,z）、`name`、`customButton`、`dataMap`。
- `FormationData`: `id`、`entities`（各車両の `train` ID、`entryId`、`dir`）、`controlCar`（`TrainData?`）、`driver`、`direction`、`speed`、`currentRailMap`（現在の線路）。

## 画面の項目との対応

| 画面の項目 | 取得元 | 確度 |
|---|---|---|
| 列車番号 | `TrainData.name`。ソースでは `resourceState.name` を返却。RTM の編成ごとの名前欄（未設定時は「no_name」）に相当すると推測。この欄に列車番号を入れる運用。名前は車両ごとで、同じ編成に別々の名前が付く場合あり（実機で確認。制御車に 7075、反対側の車両に前の 0368）。編成の列車番号は運転士の車両 → 制御車 → その他の順で採用 | 確認済（WebCTC の Web 画面に name が表示。ユーザー確認） |
| 編成両数（大きな数字） | `FormationData.entities.size`（`/api/formations/{id}`） | ソースで確認 |
| 速度 | `TrainData.speed` × 72 が km/h。WebCTC 自身の画面（MapView）も `speed * 72` を四捨五入して「km/h」と表示（制御車の値、または編成の `speed`） | ソースで確認、画面の表示とも一致 |
| 現在位置 | `TrainData.pos` はワールド座標。キロ程への変換は自前（下記） | 自前 |
| 信号の現示 | 不使用。画面は信号機の位置のみ表示 | 決定 |
| 信号機の位置 | `GET /api/signals` の `pos`。向きは `rotation`（Minecraft の yaw と同じ規則と推定。向きの逆を対象の進行方向とみなす。逆に出る場合は `SIGNAL_FACING_FLIP`） | 位置は確認済（実機の応答）。向きの規則は要確認（ゲームで確認） |
| 進行方向 | `FormationData.direction` | 値の意味は要確認 |
| 「戻る」の実績の記録、通告 | WebCTC にはなし（自前のバックエンド） | — |
| 区間速度、速度制限、停止位置、浸水域 | WebCTC にはなし（自前のマスタ） | — |

## キロ程への変換

WebCTC はワールド座標のみを返します。駅の WayPoint（座標を保持）に駅のキロ程（`kiloposts.csv`）を対応づけ、隣接する駅の WayPoint の間で、列車の座標を線分に射影して内分します。精度は WayPoint の間隔に依存するため、駅の間に WayPoint を追加すれば向上します。曲線の多い区間は、線路の形状（`/api/rails`）から距離を出す方法もあります。

駅マスタの `waypointId` は、WayPoint の識別名（`identifyName`）か表示名に対応させます。実装は `adapters/webctc.ts` の `anchorsFrom` と `core/derive.ts` の `kilopostFromPos`。

実際のサーバーでの確認（M5）: WayPoint は 46 件で、時刻表の駅はすべて表示名が駅名と同一（学園都市のみ「南伯方学園都市」）。隣の駅との直線距離はキロ程表の差とほぼ一致（差は多くの区間で 1 割未満）。OpenAPI の `TrainData` は `formation`（整数）、`pos`（x, y, z）、`driver`（文字列）、`name` を持ち、手書きの型と一致。

## 実装への影響

- `LiveSource` は `/api/trains` のポーリングで構成（RailGroup の WebSocket は不使用）。ポーリング間隔の初期値は 1 秒。
- 自車の特定は `name`（列車番号）で実施。同じ番号が複数あれば、画面ごとに運転士が選択。
- 時計は WebCTC から取得不可。時計の取得元は従来どおり（サーバー優先、端末へフォールバック）。
