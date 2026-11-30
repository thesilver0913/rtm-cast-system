# rtm-cast-system

Minecraft 1.7.10 の Real Train Mod と WebCTC を使う、運転士向けの運転支援タブレット（iPad 縦、PWA）です。

M0〜M6b（画面・WebCTC との接続・通告）は実装と実機での確認が済んでいます。

自前のサーバーでの運用（配信・WebCTC へのプロキシ・通告の保存）は、[docs/server-setup.md](docs/server-setup.md) の手順で導入できます（`npm run build` と `npm start`）。アップデートは指令の画面から実施できます。

- 仕様: [docs/spec.md](docs/spec.md)
- データ一覧と入手元: [docs/data-sources.md](docs/data-sources.md)
- 実装タスク: [docs/tasks.md](docs/tasks.md)
- サーバーの導入: [docs/server-setup.md](docs/server-setup.md)
- Claude Code 向けの案内: [CLAUDE.md](CLAUDE.md)

開発（Node 22.18 以上）:

```
npm install
npm run dev      # 開発サーバー
npm test         # テスト（UI バインディングとコントラストの検査を含む）
npm run check    # 型チェック
```

WebCTC への接続には、`.env.example` を `.env.local` に複製し、`WEBCTC_URL` を記入します。
