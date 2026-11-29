# サーバーの導入（自前のサーバーでの運用）

運転支援の画面（CAST）を、自前のマシンで配信する手順です。対象は開発の経験がある管理者（Node.js・git・コマンドラインの基本）。デモ版（Cloudflare Workers、`docs/demo.md`）とは独立で、Cloudflare の Workers の無料枠を消費しません。

## 構成

稼働させるものは 2 つです。

| もの | 役割 |
|---|---|
| Node.js のプロセス（`npm start` = `server/index.ts`） | 画面の静的ファイル（`build/`）の配信、WebCTC への中継（`/api/*`）、通告の受け渡し（`/notices*`。保管は JSON のファイル） |
| HTTPS の終端（Cloudflare Tunnel の `cloudflared`、または Caddy・nginx） | PWA（Service Worker、ホーム画面への追加）に HTTPS が必須のため |

```
iPad（Safari） ──HTTPS──> cloudflared ──HTTP──> Node（127.0.0.1:3000） ──HTTP──> WebCTC（例 :8080）
```

- 追加の npm の依存なし（`server/index.ts` は Node の標準のみ。通告の規則は `src/lib/core/notice-hub.ts` を共用）。
- Node のマシンから WebCTC へ届けば、WebCTC を外部へ公開する必要なし。Minecraft サーバーと同じマシンでの稼働を想定。
- 呼び出しの量: 運転の画面 1 台につき WebCTC の取得が毎秒 1 回、通告の取得が 3 秒に 1 回（画面の非表示中は停止）。自前のマシンでは問題にならない量ですが、Cloudflare Tunnel は通過する要求に課金のない仕組みです（Workers とは別）。

## 前提

- Node.js 22.18 以上（TypeScript を変換なしで実行。`node -v` で確認）。
- git。
- WebCTC の URL（例 `http://localhost:8080`）。Node のマシンから到達可能なこと。
- HTTPS 用のドメイン（Cloudflare Tunnel なら Cloudflare に登録済みのドメイン）。

## 初回の導入

```sh
git clone <このリポジトリ>
cd rtm-cast-system
npm ci
npm run build          # build/ へ出力（開発用の DevPanel なしの本番版）
cp server/.env.example server/.env
```

`server/.env` を編集します（リポジトリには不掲載）。

| 変数 | 内容 |
|---|---|
| `PORT` / `HOST` | 待ち受け。既定 `3000` / `127.0.0.1`（前段の HTTPS の終端からの中継のみを受理） |
| `WEBCTC_URL` | WebCTC の URL。`/api/trains` などをそのまま中継 |
| `DISPATCH_TOKEN` | 指令の画面（`/dispatch`）の合言葉。長い乱数の文字列を推奨（例 `openssl rand -hex 24`）。未設定なら指令の操作は不可 |
| `DATA_FILE` | 通告の保管のファイル。既定 `storage/notices.json`（`.gitignore` 済み） |

起動と確認:

```sh
npm start
# 別の端末で
curl -s http://127.0.0.1:3000/ | head -c 100        # 画面の HTML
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

`cloudflared tunnel run rtm-cast` で `https://cast.example.com` から画面に到達します。Caddy なら `cast.example.com { reverse_proxy 127.0.0.1:3000 }` の 1 行で同等です。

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

`sudo systemctl enable --now rtm-cast`。cloudflared は `sudo cloudflared service install` で常駐します。Windows なら NSSM などでサービス化、または タスク スケジューラーでログオン時に起動。

## 使い方の URL

| URL | 利用者 |
|---|---|
| `https://<ドメイン>/` | 運転士。iPad の Safari で開き、共有メニューの「ホーム画面に追加」 |
| `https://<ドメイン>/dispatch` | 指令。初回に合言葉（`DISPATCH_TOKEN`）を入力 |

## 更新

```sh
git pull
npm ci
npm run build
sudo systemctl restart rtm-cast   # server/index.ts の変更時のみ必要。画面とマスタだけなら再起動不要
```

- 画面は Service Worker のキャッシュから表示するため、更新後の最初の表示は古い版のことがあり、新しい版の引き継ぎで自動で再読み込みします。
- 通告の保管（`DATA_FILE`）はビルドや更新の影響を受けません。

## マスタ（ダイヤ・キロ程・指令者の名簿）の差し替え

- 正本は `static/master/`（形式は `docs/data-sources.md`）。差し替えたら `npm run build` で `build/master/` へ反映（Node の再起動は不要）。
- 急ぎなら `build/master/` の直接の書き換えも可能ですが、次のビルドで `static/master/` の内容に戻ります。

## 通告の保管

- `DATA_FILE` の JSON に全件（取り消し済みを含む）と最後の番号を保管。書き込みは一時ファイルからの置き換えで、書き込み中の停止でも元のファイルは無傷。
- バックアップはこのファイルの複製のみ。全件の消去は Node の停止中にファイルを削除（番号も 1 から）。

## 障害時の確認

| 症状 | 確認 |
|---|---|
| 画面に「接続不可」 | `curl http://127.0.0.1:3000/api/trains`。502 なら `WEBCTC_URL` と WebCTC の稼働、503 なら `WEBCTC_URL` 未設定 |
| 指令の画面で合言葉が通らない | `server/.env` の `DISPATCH_TOKEN` と、設定の変更後の Node の再起動 |
| 画面が古いまま | Safari でタブを閉じて開き直し（ホーム画面のアプリは終了して再起動） |
| 測位不可 | WebCTC に自車（列車番号 = 編成のエンティティ名）がいるか。WayPoint（キロ程の基準点）の登録 |

## 注意

- URL を知る人は誰でも運転の画面と WebCTC の読み取り（列車・WayPoint・信号）が可能。指令の操作のみ合言葉で保護。
- 開発（`npm run dev`）の方法とコードの構成は `CLAUDE.md` と `docs/spec.md`。
