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

## Versioning

- Semantic Versioning. Tags are GPG-signed and named `vX.Y.Z` only.
- Record changes under `## [Unreleased]` in `CHANGELOG.md`; on release,
  rename that section to `## [X.Y.Z] - YYYY-MM-DD`.
- Keep every version mention (package definition, README, in-app display,
  tests) in sync with the tag. Never tag a version whose mentions are stale.
- Releases are created from the tag by `.github/workflows/release.yml`,
  which verifies that the tag matches the version definition and that the
  CHANGELOG section exists. Release notes come from that section and state
  whether the version is deployed / verified on real devices.
