# Invite Tracker Bot (invite-tracker-bot)

[日本語](README.md) | [English](README.en.md)

A Discord bot that lets each member of a server generate their own personal
invite link, and records and announces when that link is used.

Design: [DESIGN.md](DESIGN.md) / Changelog: [CHANGELOG.md](CHANGELOG.md) /
Parity notes: [docs/parity.md](docs/parity.en.md) /
Contributing: [CONTRIBUTING.en.md](CONTRIBUTING.en.md) /
Security: [SECURITY.en.md](SECURITY.en.md)

Note: the bot's user-facing messages are in Japanese.

## Features

- **Personal invite links**: `/invite create` opens a button panel; one click
  issues a personal invite link (no expiry, unlimited uses). Each member can
  have one link; if one already exists it is shown in the panel, and it can be
  recreated from the "recreate link" button (the old link is only revoked
  after pressing the confirmation button).
- **Standing panel**: `/invite panel` (requires the Manage Server permission)
  installs a permanent invite-issuing panel in a channel. Invites point to
  the channel where the panel is installed.
- **Usage records**: records who joined, through whose invite link, and when.
  This covers not only links issued by the bot but also, as far as possible,
  invite links members created themselves or by other means.
- **Join / leave / link-created / link-deleted notifications**: set a notification channel
  with `/invite log` to be notified of member joins (with the inviter, their
  cumulative record, and the account creation date), leaves (with who
  invited them), and invite link creation. Mentions are display-only and
  do not ping.
- **Join cautions**: joins from accounts created less than 7 days ago,
  joins through one's own invite link, and rejoins with a prior join record
  are annotated in the join notification as a review aid with the underlying
  evidence (account age, previous join/leave times). This is not a verdict
  of abuse and does not affect stats or ranking. The account creation date
  is shown in the notification only and is not stored.
- **Stats and ranking**: `/invite stats` shows personal invite stats
  (total / still present / left); `/invite ranking` shows the server invite
  ranking.
- **Records survive restarts**: state is saved to a file, so stats and the
  link-to-owner mapping are not lost when the bot restarts.

## Commands

| Command           | Description                                                                      |
| ----------------- | -------------------------------------------------------------------------------- |
| `/invite create`  | Open your invite link panel (create/recreate via buttons)                        |
| `/invite stats`   | Show invite stats (use the `user` option for someone else)                       |
| `/invite ranking` | Show the invite ranking (top 10)                                                 |
| `/invite inviter` | Look up who invited a member (requires Manage Server, ephemeral)                 |
| `/invite recent`  | Show recent join records (requires Manage Server)                                |
| `/invite log`     | Set/show the join/leave/link-created/link-deleted notification channel (admin)   |
| `/invite logoff`  | Stop join/leave/link-created/link-deleted notifications (requires Manage Server) |
| `/invite panel`   | Install an invite-issuing panel in the channel (requires admin)                  |

`/invite create` option: `channel` (optional; the channel the invite points
to. Defaults to the channel where the command was run).
Only the person who opened a panel can operate it.

## Personal data retention and deletion

This bot stores, in a state file (default `data/state.json`), the user IDs of
members who joined and of their inviters, the invite codes used, join/leave
timestamps, and the personal-link mapping. It does not store message content.

- **Record cap**: join records are kept up to 5,000 per guild by default
  (`JOIN_RECORD_MAX`). When a guild exceeds the cap, that guild's oldest
  records of members who have already left are deleted first; records of
  other guilds are not pushed out.
- **Retention period**: set `JOIN_RECORD_RETENTION_DAYS` to delete join
  records older than that many days on save. If unset, records are not
  deleted by age. Setting a retention period that fits your purpose is
  recommended when you start operating the bot.
- **Per-user deletion**: with the bot stopped, run
  `npm run erase-user -- <guildId> <userId>` to delete that user's join
  records, inviter records, and personal-link mapping in that server. (The
  invite link itself on Discord is not removed; revoke it from the server
  settings if needed.)
- **Disclosure**: let server members know in advance that joins are recorded
  and announced, and set the notification channel to one only the intended
  audience can see.
- Keep the state file somewhere only the operator can read, and apply the
  same retention/deletion policy to backups.

## Environment variables

| Variable                     | Required | Description                                                                                                                                                                |
| ---------------------------- | -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `DISCORD_TOKEN`              | Yes      | Bot token                                                                                                                                                                  |
| `CLIENT_ID`                  | Yes      | Application client ID (17-20 digit number)                                                                                                                                 |
| `GUILD_MEMBERS_INTENT`       | Yes      | Explicit opt-in for the privileged Server Members Intent. The bot will not start unless this is `on`                                                                       |
| `GUILD_ID`                   | No       | Register commands instantly to this guild only (development)                                                                                                               |
| `GUILD_IDS`                  | No       | Comma-separated guild IDs to register commands to instantly. Can be combined with `GUILD_ID` (duplicates are removed); if neither is set, commands are registered globally |
| `STATE_PATH`                 | No       | State file path. Default `data/state.json`                                                                                                                                 |
| `LOG_LEVEL`                  | No       | `debug` / `info` / `warn` / `error` (default `info`)                                                                                                                       |
| `JOIN_RECORD_MAX`            | No       | Join record cap per guild (default 5000)                                                                                                                                   |
| `JOIN_RECORD_RETENTION_DAYS` | No       | Join record retention in days. Unset = no age-based deletion                                                                                                               |

Unknown `DISCORD_*` / `CLIENT_*` / `GUILD_*` / `STATE_*` / `LOG_*` /
`JOIN_*` variables are treated as typos and cause a startup error.

## Quick start

Node.js 22.9 or later is required (for `--env-file-if-exists`).

1. Create an application in the Discord Developer Portal and add a bot.
2. Enable **SERVER MEMBERS INTENT** in the bot settings (needed to detect
   joins/leaves). MESSAGE CONTENT INTENT is not needed.
3. In the invite URL generator (OAuth2 → URL Generator), select the `bot`
   and `applications.commands` scopes and grant the bot permissions
   **Create Instant Invite / Manage Invites / View Channel /
   Send Messages / Embed Links**, then invite it to your server.
   Required intents: `Guilds` / `GuildMembers` (privileged) /
   `GuildInvites`.
4. Configure and start:

```bash
cp .env.example .env   # fill in DISCORD_TOKEN / CLIENT_ID, check GUILD_MEMBERS_INTENT=on
npm ci
npm run build
npm start
```

Commands are registered automatically at startup (run `npm run deploy` to
register them ahead of time). Starting without a token, or without
`GUILD_MEMBERS_INTENT=on`, prints a configuration error and exits without
sending anything.

## Running as a service (optional)

- pm2: `pm2 start deploy/ecosystem.config.cjs`, then `pm2 save`
- systemd: adapt [deploy/invite-tracker-bot.service](deploy/invite-tracker-bot.service)
  to your environment and install it

A READY watchdog terminates the process when it detects a stall, so running
under an auto-restarting supervisor is assumed.

## Development

```bash
npm ci
npm run typecheck
npm test          # build + unit tests (detection, aggregation, store, retention/deletion, parity, etc.)
npm run check     # layer boundaries + public-readiness scan
```

Layout: `src/config` (environment variables) / `src/platform` (state store,
logging, etc.) / `src/domain` (pure invite detection/aggregation logic) /
`src/discord` (commands, panels, notifications; only this layer and the entry
points import discord.js).

## Migrating from an existing deployment

- **Adding `GUILD_MEMBERS_INTENT=on` is required** (the privileged intent is
  now an explicit opt-in). Enabling it in the Developer Portal is still
  required as before.
- `data/state.json` can be used as-is with no format change. Stop the bot
  before copying the file when migrating.
- Consider setting `JOIN_RECORD_RETENTION_DAYS` when reviewing your
  retention policy (old records are deleted on the next save after setting
  it).
- Node.js 22.9 or later is required (previously 20 or later).

## Specification notes

- The inviter is identified by finding the invite link whose use count
  increased across the join. Links created and used while the bot was not
  watching (e.g. right after startup), vanity URLs, and similar cases cannot
  be identified and are recorded with inviter "unknown".
- If several invite links were used at the same time, the link with the
  largest increase is chosen (a best-effort fallback when exact
  identification is impossible).
- Presence cycles every minute, alternating between uptime and the current
  time (JST).

## License

MIT ([LICENSE](LICENSE)).
