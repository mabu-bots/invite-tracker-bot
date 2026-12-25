# 招待リンク記録 Bot（invite-tracker-bot）

[English](README.md) | [日本語](README.ja.md)

Discord サーバーで、メンバー各自が自分の専用招待リンクを生成でき、
そのリンクが使われたことを記録して通知する Bot です。

設計: [DESIGN.md](DESIGN.md) / 変更履歴: [CHANGELOG.md](CHANGELOG.md) /
パリティ確認: [docs/parity.md](docs/parity.md) /
貢献: [CONTRIBUTING.ja.md](CONTRIBUTING.ja.md) /
セキュリティ: [SECURITY.ja.md](SECURITY.ja.md)

## できること

- **各自の招待リンク生成**: `/invite create` でボタン式のパネルが開き、
  ボタンを押すだけで、その人専用の招待リンク（無期限・回数無制限）を
  発行します。1人1件までで、リンクがある場合はパネルに表示され、
  「リンクを作り直す」ボタンから作り直しもできます（旧リンクの破棄は
  確認ボタンを押したときだけ行います）。
- **設置パネル**: `/invite panel`（サーバー管理権限が必要）で、
  チャンネルに常設の発行パネルを設置できます。招待先はパネルを
  設置したチャンネルになります。
- **使用の記録**: 誰が・誰の招待リンクから・いつ参加したかを記録します。
  Bot 経由で生成したリンクだけでなく、メンバーが自分で作った招待
  リンクや、他の手段で作られたリンクの使用も可能な範囲で記録します。
- **参加・退出・リンク作成の通知**: `/invite log` で通知先チャンネルを
  設定すると、メンバーの参加（誰の招待か・招待者の累計実績つき）と
  退出（誰の招待で来たか付き）、招待リンクが作成されたことを
  そのチャンネルへ知らせます。メンションは表示専用で通知は発火しません。
- **実績とランキング**: `/invite stats` で個人の実績（累計 / 在籍中 /
  退出）、`/invite ranking` でサーバーの招待ランキングが見られます。
- **再起動しても記録は残る**: 状態はファイルに保存され、Bot を
  再起動しても実績やリンクの対応表は失われません。

## コマンド

| コマンド          | 内容                                                                 |
| ----------------- | -------------------------------------------------------------------- |
| `/invite create`  | 自分の招待リンクパネルを開く（作成・作り直しはボタンで行う）         |
| `/invite stats`   | 招待の実績を表示（`user` オプションで他の人も可）                    |
| `/invite ranking` | 招待ランキング（上位10人）を表示                                     |
| `/invite inviter` | メンバーの招待者を照会（サーバー管理権限が必要・本人だけに表示）     |
| `/invite recent`  | 最近の参加記録を表示（サーバー管理権限が必要）                       |
| `/invite log`     | 参加・退出・リンク作成の通知先を設定／確認（サーバー管理権限が必要） |
| `/invite logoff`  | 参加・退出・リンク作成の通知を止める（サーバー管理権限が必要）       |
| `/invite panel`   | 招待リンク発行パネルをチャンネルに設置（サーバー管理権限が必要）     |

`/invite create` のオプション: `channel`（任意、招待先チャンネル。
省略時はコマンドを実行したチャンネル）。
パネルは開いた本人だけが操作できます。

## 個人データの保持・削除方針

この Bot は、参加したメンバーと招待者のユーザー ID、使われた招待コード、
参加・退出日時、専用リンクの対応表を状態ファイル（既定
`data/state.json`）に保存します。メッセージ内容は保存しません。

- **保持上限**: 参加記録は既定で最大 5,000 件（`JOIN_RECORD_MAX`）。
  超えた場合は退出済みの古い記録から削除します。
- **保持期間**: `JOIN_RECORD_RETENTION_DAYS` を設定すると、それより
  古い参加記録を保存時に削除します。未設定の場合は期間では削除しません。
  運用開始時に、目的に見合った保持期間の設定を推奨します。
- **個別削除**: Bot を停止した状態で
  `npm run erase-user -- <guildId> <userId>` を実行すると、そのサーバーに
  おけるそのユーザーの参加記録・招待者としての記録・専用リンク対応表を
  削除します（Discord 上の招待リンク自体は消えないため、必要なら
  サーバー設定から破棄してください）。
- **周知**: 記録・通知を行うことは、サーバーのメンバーへ事前に
  周知してください。通知先チャンネルは、見せてよい範囲のメンバーだけが
  見られるチャンネルに設定してください。
- 状態ファイルは運営者だけが読める場所に置き、バックアップにも同じ
  保持・削除方針を適用してください。

## 環境変数

| 変数                         | 必須 | 内容                                                                        |
| ---------------------------- | ---- | --------------------------------------------------------------------------- |
| `DISCORD_TOKEN`              | ○    | Bot のトークン                                                              |
| `CLIENT_ID`                  | ○    | アプリケーションのクライアント ID（17〜20桁の数字）                         |
| `GUILD_MEMBERS_INTENT`       | ○    | 特権インテント Server Members Intent の明示 opt-in。`on` でないと起動しない |
| `GUILD_ID`                   | －   | 指定したギルドにだけコマンドを即時登録（開発用）                            |
| `STATE_PATH`                 | －   | 状態ファイルの保存先。既定は `data/state.json`                              |
| `LOG_LEVEL`                  | －   | `debug` / `info` / `warn` / `error`（既定 `info`）                          |
| `JOIN_RECORD_MAX`            | －   | 参加記録の保持上限件数（既定 5000）                                         |
| `JOIN_RECORD_RETENTION_DAYS` | －   | 参加記録の保持日数。未設定なら期間では削除しない                            |

未知の `DISCORD_*` / `CLIENT_*` / `GUILD_*` / `STATE_*` / `LOG_*` /
`JOIN_*` 変数はタイプミスとして起動時にエラーになります。

## クイックスタート

Node.js 22.9 以上が必要です（`--env-file-if-exists` を使うため）。

1. Discord Developer Portal でアプリケーションを作成し、Bot を追加する。
2. Bot の設定で **SERVER MEMBERS INTENT** を有効にする（参加・退出の
   検知に必要）。MESSAGE CONTENT INTENT は不要。
3. 招待 URL（OAuth2 → URL Generator）でスコープ `bot` と
   `applications.commands` を選び、Bot 権限として
   **Create Instant Invite / Manage Invites / View Channel /
   Send Messages / Embed Links** を付けてサーバーへ招待する。
   必要 Intent は `Guilds` / `GuildMembers`（特権）/ `GuildInvites` です。
4. 設定して起動する:

```bash
cp .env.example .env   # DISCORD_TOKEN / CLIENT_ID を埋め、GUILD_MEMBERS_INTENT=on を確認
npm ci
npm run build
npm start
```

コマンドは起動時に自動登録されます（登録だけ先に行う場合は
`npm run deploy`）。トークンが無い状態、または
`GUILD_MEMBERS_INTENT=on` が無い状態で起動すると、設定エラーを表示して
何も送信せずに終了します。

## 常駐（任意）

- pm2: `pm2 start deploy/ecosystem.config.cjs` のあと `pm2 save`
- systemd: [deploy/invite-tracker-bot.service](deploy/invite-tracker-bot.service)
  を環境に合わせて編集して配置

READY ウォッチドッグが停滞を検知してプロセスを終了するため、
自動再起動するスーパーバイザでの常駐を前提としています。

## 開発

```bash
npm ci
npm run typecheck
npm test          # ビルド + 単体テスト（判定・集計・ストア・保持/削除・パリティ等）
npm run check     # レイヤー境界 + 公開前スキャン
```

構成: `src/config`（環境変数）/ `src/platform`（状態ストア・ログ等）/
`src/domain`（招待判定・集計の純ロジック）/ `src/discord`（コマンド・
パネル・通知。discord.js を import するのはこの層とエントリポイントだけ）。

## 既存環境からの移行

- **`GUILD_MEMBERS_INTENT=on` の追加が必須です**（特権インテントの
  明示 opt-in 化）。Developer Portal 側の有効化は従来どおり必要です。
- `data/state.json` は形式変更なしでそのまま使えます。移行時は Bot を
  停止してからファイルをコピーしてください。
- 保持方針を見直す場合は `JOIN_RECORD_RETENTION_DAYS` の設定を検討して
  ください（設定すると次回保存時に古い記録が削除されます）。
- Node.js 22.9 以上が必要です（従来は 20 以上）。

## 仕様メモ

- 招待者の判定は「参加前後で使用回数が増えた招待リンク」を探す方式です。
  Bot の起動直後や、Bot が見ていない間に作って使われたリンク、
  サーバーのバニティ URL などは判定できず、その場合は招待者「不明」
  として記録されます。
- 複数の招待リンクが同時に使われた場合は、増加分が最も大きい
  リンクを採用します（厳密な特定ができない場合の次善策）。
- プレゼンスは1分サイクル表示（起動経過時間と現在時刻 JST の交互表示）です。

## ライセンス

MIT（[LICENSE](LICENSE)）。
