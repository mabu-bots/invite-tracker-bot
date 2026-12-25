# コントリビューション

[English](CONTRIBUTING.md) | [日本語](CONTRIBUTING.ja.md)

## 開発

```bash
npm ci
npm run typecheck
npm test
npm run check   # レイヤー境界 + 公開前スキャン
```

- レイヤー構成を守ること: `src/config` / `src/platform` / `src/domain` は
  discord.js を import せず、`src/discord`（と合成ルートの `src/index.ts`、
  `src/deploy.ts`）だけが import できる。
- 明示的に意図した変更でない限り、コマンド名・オプションと日本語の
  ユーザー向け文言は維持し、挙動を変えたら `docs/parity.md` を更新すること。
- `.env`、トークン、本番データをコミットしないこと。テストやフィクスチャ
  では明らかに偽の ID（例: `111111111111111111`）を使うこと。
- コミット: 英語の Conventional Commits。
