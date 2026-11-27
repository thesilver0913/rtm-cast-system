# rtm-cast-system

Minecraft 1.7.10 の Real Train Mod と WebCTC を使う、運転士向けの運転支援タブレット（iPad 縦、PWA）。

いまは設計と、フレームワーク非依存のコア（型定義・導出値・状態遷移）が入った段階です。画面の実装はこれから。

- 仕様: [docs/spec.md](docs/spec.md)
- データ一覧と入手元: [docs/data-sources.md](docs/data-sources.md)
- 実装タスク: [docs/tasks.md](docs/tasks.md)
- Claude Code 向けの案内: [CLAUDE.md](CLAUDE.md)

コアのテスト（Node 22.18 以上）:

```
node --test "src/lib/core/*.test.ts"
```
