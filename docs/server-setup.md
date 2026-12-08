# サーバーの導入（自前のサーバーでの運用）

運転支援の画面（CAST）を自前のマシンから配信する手順です。対象は、Node.js・git・コマンドラインの基本を理解している管理者です。デモ版（Cloudflare Workers、`docs/demo.md`）とは独立しており、Workers の無料枠は消費しません。

## 構成

稼働させるものは次の 2 つです。

| プロセス | 役割 |
|---|---|
| Node.js（`npm start`。`server/run.ts` が `server/index.ts` を起動） | 画面の静的ファイル（`build/`）の配信、WebCTC へのプロキシ（`/api/*`）、通告の受け渡し（`/notices*`。JSON ファイルに保存）、リリースによる更新の検知と実施（`/version`・`/update`） |
| HTTPS の終端（Cloudflare Tunnel の `cloudflared`、または Caddy・nginx） | PWA（Service Worker、ホーム画面への追加）には HTTPS が必須 |

```
iPad（Safari） ──HTTPS──> cloudflared ──HTTP──> Node（127.0.0.1:3000） ──HTTP──> WebCTC（例 :8080）
```

- 追加のパッケージは不要（`server/index.ts` は Node の標準機能のみで動作。通告の規則は `src/lib/core/notice-hub.ts` と共用）。
- WebCTC の外部への公開は不要（Node のマシンから届けば十分）。Minecraft サーバーと同じマシンでの稼働を想定。
- リクエスト数の目安は、運転の画面 1 台につき WebCTC への取得が毎秒 1 回、通告の取得が 3 秒に 1 回（画面の非表示中は停止）。自前のマシンでは問題にならない量で、Cloudflare Tunnel にもリクエスト数による課金はなし（Workers とは別の仕組み）。

## 前提

- Node.js 22.18 以上（TypeScript をそのまま実行するため。`node -v` で確認）
- git
- WebCTC の URL（例 `http://localhost:8080`）。Node のマシンから到達できること
- HTTPS 用のドメイン（Cloudflare Tunnel の場合は Cloudflare に登録済みのドメイン）

## 初回のインストール

```sh
git clone <このリポジトリ>
cd rtm-cast-system
npm ci
npm run build          # build/ に出力（開発用の DevPanel を含まない本番版）
cp server/.env.example server/.env
```

`server/.env` を編集します（リポジトリには含めません）。

| 変数 | 内容 |
|---|---|
| `PORT` / `HOST` | 待ち受けのポートとアドレス。既定は `3000` / `127.0.0.1`（前段の HTTPS の終端からの接続のみ受け付け） |
| `WEBCTC_URL` | WebCTC の URL。`/api/trains` などをそのまま転送 |
| `DISPATCH_TOKEN` | 指令の画面（`/dispatch`）のパスワード。推測されにくい長いランダムな文字列を推奨（例 `openssl rand -hex 24`）。未設定の場合、指令の操作は不可 |
| `DATA_FILE` | 通告の保存先のファイル。既定は `storage/notices.json`（`.gitignore` 済み） |
| `SETTINGS_FILE` | 使用中のダイヤ（指令の画面で切り替え）の保存先のファイル。既定は `storage/settings.json` |
| `UPDATE_REPO` | 更新元の GitHub のリポジトリ（`owner/name`）。既定は git の `origin` |

起動と動作の確認:

```sh
npm start
# 別のターミナルで
curl -s http://127.0.0.1:3000/ | head -c 100            # 画面の HTML
curl -s http://127.0.0.1:3000/api/trains | head -c 100  # WebCTC の列車（JSON）
```

## HTTPS（Cloudflare Tunnel の例）

```sh
cloudflared tunnel login
cloudflared tunnel create rtm-cast
cloudflared tunnel route dns rtm-cast cast.example.com
```

`~/.cloudflared/config.yml`:

```yaml
tunnel: rtm-cast
credentials-file: /home/<ユーザー>/.cloudflared/<トンネルの ID>.json
ingress:
  - hostname: cast.example.com
    service: http://127.0.0.1:3000
  - service: http_status:404
```

`cloudflared tunnel run rtm-cast` を実行すると、`https://cast.example.com` から画面を開けます。Caddy の場合は `cast.example.com { reverse_proxy 127.0.0.1:3000 }` の 1 行で同じ構成になります。

## 常駐（Linux の systemd の例）

`/etc/systemd/system/rtm-cast.service`:

```ini
[Unit]
Description=rtm-cast
After=network.target

[Service]
WorkingDirectory=/opt/rtm-cast-system
ExecStart=/usr/bin/npm start
Restart=always
User=<実行するユーザー>

[Install]
WantedBy=multi-user.target
```

`sudo systemctl enable --now rtm-cast` で常駐させます。cloudflared は `sudo cloudflared service install` で常駐します。Windows の場合は NSSM などでサービスとして登録するか、タスク スケジューラーでログオン時に起動します（サーバーが起動する子プロセスはウィンドウを表示しない設定のため、空のコマンド プロンプトは開きません）。

## 利用する URL

| URL | 利用者 |
|---|---|
| `https://<ドメイン>/` | 運転士。iPad の Safari で開き、共有メニューの「ホーム画面に追加」で登録 |
| `https://<ドメイン>/dispatch` | 指令。初回にパスワード（`DISPATCH_TOKEN`）を入力 |

## アップデート

アップデートは GitHub のリリース（Releases）単位で行います。

### 指令の画面からのアップデート（推奨）

1. 指令の画面（`/dispatch`）の左の帯の下端に、稼働中のバージョン（`v0.1.0` など）を表示。新しいリリースがあると、青い「新しいバージョン v0.2.0」のボタンに変化（サーバーが 1 時間ごとに GitHub を確認）。
2. ボタンを押すと、リリースノート（変更点と必要な作業）を表示。内容を読み、`server/.env` への項目の追加などの作業があれば事前に実施。
3. 「アップデート」を 2 回押下。サーバーが次の処理を自動で行い、1〜2 分で完了。
   - git でリリースのタグに切り替え（`git fetch --tags` → `git checkout --detach refs/tags/<タグ>`）
   - `npm ci` と `npm run build`
   - 新しいバージョンで再起動（`server/run.ts` が `server/index.ts` を起動し直す）。指令の画面は自動で再読み込み
4. 失敗時は元のバージョン（コミットと `build/`）に戻し、稼働を継続。理由はアップデートのダイアログに表示。

条件:

- `git clone` での設置と、git が管理するファイルに手元の変更がないこと（変更があるとアップデート不可と表示。`server/.env`・`storage/` は対象外）。マスタを独自に書き換えて運用する場合は、手元でのコミットを避け、アップデート後の差し替え直しか手動でのアップデートで対応。
- `npm start`（`server/run.ts`）での起動。`node server/index.ts` での直接の起動では、アップデート後に再起動されず停止。
- アップデート中（1〜2 分）は画面の取得が不可。iPad の運転の画面は Service Worker のキャッシュで表示を継続するものの、WebCTC と通告の取得は再起動まで途絶。運転の合間での実施を推奨。

### 手動でのアップデート

```sh
git fetch --tags
git checkout --detach refs/tags/v0.2.0   # リリースのタグ
npm ci
npm run build
sudo systemctl restart rtm-cast
```

- 画面は Service Worker のキャッシュから表示するため、アップデート直後は古いバージョンの表示もあり。新しいバージョンへの引き継ぎの時点で自動で再読み込み。
- 通告の保存先（`DATA_FILE`）は、ビルドやアップデートの影響なし。

## リリースの発行（開発側）

アップデートを配信する側（このリポジトリの管理者）の手順です。

1. `package.json` の `version` を上げてコミット（例 `0.2.0`）。
2. タグ `v0.2.0` を付けて GitHub のリリースを発行（`gh release create v0.2.0 --title v0.2.0 --notes-file <ノート>`）。サーバーはタグと `version` を比較するため、タグは必ず `v` + `version`。
3. リリースノートには、運用者が読んで判断できるよう次の 2 点を記載。
   - 変更点（画面や動作の変化）
   - 必要な作業（`server/.env` への項目の追加、マスタの形式の変更など。なければ「なし」）

## マスタ（ダイヤ・キロ程・指令者の名簿）の差し替え

- 正本は `static/master/`（形式は `docs/data-sources.md`）。差し替え後に `npm run build` で `build/master/` へ反映（Node の再起動は不要）。
- 急ぎの場合は `build/master/` の直接の書き換えも可能。ただし、次のビルドで `static/master/` の内容に復帰。

## ダイヤの切り替え

- 指令の画面の左の帯（通告者の下）に使用中のダイヤを表示。押すと一覧（`static/master/dias.csv`）から選んで切り替え（確認のため 2 回の押下）。
- 運転台の iPad には次の行路の選択から反映。運転中の列車はそのまま継続し、行路の選択の画面の表示時（と表示中の 15 秒ごと）に新しいダイヤを読み込み。
- 使用中のダイヤは `SETTINGS_FILE` に保存（再起動・アップデートの後も維持）。未設定なら一覧の先頭。ダイヤの追加は `dias.csv` への行の追加と JSON の配置、`npm run build`。

## 通告の保存

- `DATA_FILE` の JSON に、全件（取り消し済みを含む）と最後の番号を保存。書き込みは一時ファイルを置き換える方式のため、書き込み中の停止でも元のファイルは無事。
- バックアップはこのファイルのコピーのみ。全件の消去は、Node の停止中にファイルを削除（番号も 1 から）。

## トラブルシューティング

| 症状 | 確認すること |
|---|---|
| 画面に「接続不可」 | `curl http://127.0.0.1:3000/api/trains` の結果。502 なら `WEBCTC_URL` と WebCTC の稼働、503 なら `WEBCTC_URL` が未設定 |
| 指令の画面でパスワードが通らない | `server/.env` の `DISPATCH_TOKEN`。設定を変えたら Node の再起動が必要 |
| 画面が古いまま | Safari でタブを閉じて開き直す（ホーム画面のアプリは終了して再起動） |
| アップデートのボタンが出ない | 指令の画面でバージョンを押し、最新のリリースとアップデートの可否を確認。GitHub への接続（`api.github.com`）、`UPDATE_REPO` または git の `origin`、リリースが発行済みか |
| アップデートの失敗 | ダイアログに表示された理由と、Node のログ（`journalctl -u rtm-cast` など）。元のバージョンで稼働を続けているため、原因を解消してから再実行 |
| 測位不可 | WebCTC に自車（列車番号 = 編成のエンティティ名）がいるか。WayPoint（キロ程の基準点）が登録済みか |

## 注意

- URL を知る人は誰でも、運転の画面と WebCTC の情報（列車・WayPoint・信号）を閲覧可能。パスワードによる保護は指令の操作のみ。
- 開発（`npm run dev`）の方法とコードの構成は `CLAUDE.md` と `docs/spec.md` を参照。
