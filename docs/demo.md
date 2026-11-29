# デモ版（Cloudflare Workers）

手元の端末（iPad など）での確認用のデモ版です。本番と同じ画面に、開発用の操作（DevPanel）を常時表示します。WebCTC に列車がいなくても、キロ程のスライダーなどで接近・停車・浸水域・通告を試せます（URL に `?live=off` を付けると WebCTC を不使用）。

## 構成

- 画面: `npm run build:demo`（`vite build --mode demo`）の静的ファイル（`build/`）。Workers の静的アセットで配信。
- `/api/*`: Worker（`worker/demo.ts`）が WebCTC へ中継（同一オリジン化。GET のみ）。
- WebCTC の URL: Worker の secret `WEBCTC_URL`。リポジトリには不掲載。
- `/notices*`: 通告の受け渡し（指令の画面 `/dispatch` と運転台）。Worker の Durable Object（`NoticeHub`）に全件を保管。
- 指令の合言葉: Worker の secret `DISPATCH_TOKEN`。リポジトリには不掲載。
- 設定: `wrangler.jsonc`（Worker 名 `rtm-cast-demo`）。

## 初回の準備

1. Cloudflare へのログイン: `npx wrangler login`（ブラウザで許可）。
2. デプロイ: `npm run deploy:demo`。表示される `https://rtm-cast-demo.<サブドメイン>.workers.dev` がデモの URL。
3. WebCTC の URL の登録: `npx wrangler secret put WEBCTC_URL`（入力を求められたら URL を貼り付け）。
4. 指令の合言葉の登録: `npx wrangler secret put DISPATCH_TOKEN`。指令の画面は `https://rtm-cast-demo.<サブドメイン>.workers.dev/dispatch`。

## 手元での通告の確認

開発サーバー（`npm run dev`）は `/notices` を手元の Worker（ポート 8787）へ中継します。`.dev.vars.example` を `.dev.vars` に写して合言葉を書き、`npx wrangler dev --port 8787` を並行して起動します。

## 更新

`npm run deploy:demo` のみ。マスタ（`static/master/`）の変更もこれで反映されます。

## 注意

- URL を知る人は誰でも閲覧可能。WebCTC の読み取り（列車・WayPoint）も Worker 経由で可能。
- 画面は Service Worker のキャッシュから表示。更新後の最初の表示は古い版のことがあり、新しい版の Service Worker が引き継いだ時点で自動で再読み込み（`+layout.svelte`）。この自動の再読み込みを含む版より前のキャッシュが残る端末では、2 回の再読み込み（またはタブを閉じて開き直し）が必要。
