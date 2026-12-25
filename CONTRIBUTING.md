# Contributing

[English](CONTRIBUTING.md) | [日本語](CONTRIBUTING.ja.md)

## Development

```bash
npm ci
npm run typecheck
npm test
npm run check   # layer boundaries + public-readiness scan
```

- Keep the layering: `src/config` / `src/platform` / `src/domain` must not
  import discord.js; only `src/discord` (and the composition roots
  `src/index.ts`, `src/deploy.ts`) may.
- Preserve command names/options and Japanese user-facing strings unless a
  change is explicitly intended; update `docs/parity.md` when behavior changes.
- Never commit `.env`, tokens, or production data. Use clearly fake IDs
  (e.g. `111111111111111111`) in tests and fixtures.
- Commits: English Conventional Commits.
