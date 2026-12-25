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

## バージョン管理

- Semantic Versioningに従う。タグはGPG署名付きで、`vX.Y.Z`形式のみを使う。
- 変更は `CHANGELOG.md` の `## [Unreleased]` へ記録し、リリース時に
  その節を `## [X.Y.Z] - YYYY-MM-DD` へ改める。
- バージョン表記（パッケージ定義、README、表示箇所、テスト）は
  タグと同時に揃える。表記が古いままタグを打たない。
- Releaseはタグpushを起点に `.github/workflows/release.yml` が作成し、
  タグと版表記の一致とCHANGELOG該当節の存在を検証する。Release本文は
  該当節の転記とし、本番反映・実機確認の状態を明記する。
