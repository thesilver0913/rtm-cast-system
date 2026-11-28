# rtm-cast-system

Minecraft 1.7.10 の Real Train Mod と WebCTC を使う、運転士向けの運転支援タブレット（iPad 縦、PWA）です。

現在、M0〜M4 が完了し、M5（WebCTC との接続）は実機での走行確認を残す段階です。

- 仕様: [docs/spec.md](docs/spec.md)
- データ一覧と入手元: [docs/data-sources.md](docs/data-sources.md)
- 実装タスク: [docs/tasks.md](docs/tasks.md)
- Claude Code 向けの案内: [CLAUDE.md](CLAUDE.md)

開発（Node 22.18 以上）:

```
npm install
npm run dev      # 開発サーバー
npm test         # テスト（UI バインディングとコントラストの検査を含む）
npm run check    # 型チェック
```

WebCTC への接続には、`.env.example` を `.env.local` に複製し、`WEBCTC_URL` を記入します。
