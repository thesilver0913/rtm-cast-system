# デモ版（Cloudflare Workers）

手元の端末（iPad など）での確認用のデモ版です。本番と同じ画面に、開発用の操作（DevPanel）を常時表示します。WebCTC に列車がいなくても、キロ程のスライダーなどで接近・停車・浸水域・通告を試せます（URL に `?live=off` を付けると WebCTC を不使用）。

## 構成

- 画面: `npm run build:demo`（`vite build --mode demo`）の静的ファイル（`build/`）。Workers の静的アセットで配信。
- `/api/*`: Worker（`worker/demo.ts`）が WebCTC へ中継（同一オリジン化。GET のみ）。
- WebCTC の URL: Worker の secret `WEBCTC_URL`。リポジトリには不掲載。
- `/notices*`: 通告の受け渡し（指令の画面 `/dispatch` と運転台）。Worker の Durable Object（`NoticeHub`）に全件を保管。
- 指令のパスワード: Worker の secret `DISPATCH_TOKEN`。リポジトリには不掲載。
- 設定: `wrangler.jsonc`（Worker 名 `rtm-cast-demo`）。

## 初回の準備

1. Cloudflare へのログイン: `npx wrangler login`（ブラウザで許可）。
2. デプロイ: `npm run deploy:demo`。表示される `https://rtm-cast-demo.<サブドメイン>.workers.dev` がデモの URL。
3. WebCTC の URL の登録: `npx wrangler secret put WEBCTC_URL`（入力を求められたら URL を貼り付け）。
4. 指令のパスワードの登録: `npx wrangler secret put DISPATCH_TOKEN`。指令の画面は `https://rtm-cast-demo.<サブドメイン>.workers.dev/dispatch`。

## 手元での通告の確認

開発サーバー（`npm run dev`）は `/notices` を手元の Worker（ポート 8787）へ中継します。`.dev.vars.example` を `.dev.vars` に写してパスワードを書き、`npx wrangler dev --port 8787` を並行して起動します。

## 更新

`npm run deploy:demo` のみ。マスタ（`static/master/`）の変更もこれで反映されます。

## 注意

- 2026-11-30 から公開を停止中（Workers の無料枠の超過）。再開の手順は、`wrangler.jsonc` の `workers_dev` を `true` に戻して `npx wrangler triggers deploy`。運転の画面 1 台で 1 日約 11 万リクエスト（WebCTC は毎秒、通告は 3 秒ごと）のため、無料枠（1 日 10 万リクエスト）での常用は不可。常用には自前のサーバー（`docs/server-setup.md`）。

- URL を知る人は誰でも閲覧可能。WebCTC の読み取り（列車・WayPoint）も Worker 経由で可能。
- 画面は Service Worker のキャッシュから表示。更新後の最初の表示は古い版のことがあり、新しい版の Service Worker が引き継いだ時点で自動で再読み込み（`+layout.svelte`）。この自動の再読み込みを含む版より前のキャッシュが残る端末では、2 回の再読み込み（またはタブを閉じて開き直し）が必要。
