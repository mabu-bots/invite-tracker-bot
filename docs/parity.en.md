# Parity checklist (invite-tracker-bot)

[English](parity.en.md) | [日本語](parity.md)

Verified against the production copy (`original/`) during the redesign.
Machine-checkable items are covered by `tests/parity.test.ts` using fixtures
extracted from the original code (`tests/fixtures/`).

## Commands (1 slash command, 7 subcommands)

| Item                                                                                                                                 | Verification                       |
| ------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------- |
| `/invite create` (+ `channel` option), `stats` (+ `user`), `ranking`, `recent`, `log` (+ `channel`), `logoff`, `panel` (+ `channel`) | Command JSON deep-equal vs fixture |
| Button panels (personal + placed), customId formats `invite:...` / `invitepanel:...`                                                 | Ported button tests                |
| Permission gates (ManageGuild for recent/log/logoff/panel)                                                                           | Code preserved; strings in fixture |

## Features / jobs

| Feature                                                                | Verification                                                          |
| ---------------------------------------------------------------------- | --------------------------------------------------------------------- |
| Used-invite detection by snapshot diff, inviter resolution             | Ported invites tests                                                  |
| Stats / ranking aggregation                                            | Ported invites tests                                                  |
| State persistence `data/state.json` (atomic write, corrupt-file aside) | Ported store tests; format unchanged, opens existing file unconverted |
| Join/leave/invite-create notifications, embeds                         | Code preserved; Japanese strings fixture (106 literals)               |
| Presence cycle (1-min alternating)                                     | Ported presence tests                                                 |
| READY watchdog (120s → exit)                                           | Code preserved (split into platform/discord)                          |
| Execution log `[exec]` format                                          | Ported execution-log tests                                            |
| Mentions never ping (`allowedMentions: { parse: [] }`)                 | Code preserved                                                        |

## Intentional changes (safe defaults / personal data)

| Change                                                                                                                                                          | Migration                                                                                |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| Privileged Server Members intent is explicit opt-in: `GUILD_MEMBERS_INTENT=on` required, otherwise the process exits with a clear message and sends nothing.    | **Set `GUILD_MEMBERS_INTENT=on`** (and keep the intent enabled in the Developer Portal). |
| Join-record retention is configurable: `JOIN_RECORD_MAX` (default 5000, as before) and `JOIN_RECORD_RETENTION_DAYS` (unset = no age-based deletion, as before). | Optional. Set retention days to bound personal-data lifetime.                            |
| `npm run erase-user -- <guildId> <userId>` deletes one user's join records, inviter records, and link mapping from the state file.                              | New; run with the bot stopped.                                                           |
| Config validation: snowflake format, unknown-key typo detection, `LOG_LEVEL`, graceful shutdown.                                                                | Fix typos if startup now rejects them.                                                   |

## Data format

`data/state.json` shape is unchanged (`links` / `joins` / `snapshots` /
`settings`); an existing production file can be copied in as-is.
