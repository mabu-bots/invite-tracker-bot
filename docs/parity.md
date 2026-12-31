# パリティチェックリスト（invite-tracker-bot）

[English](parity.en.md) | [日本語](parity.md)

再設計中に本番コピー（`original/`）と照合して検証しました。機械で確認できる項目は、元のコードから抽出したフィクスチャ（`tests/fixtures/`）を使う `tests/parity.test.ts` でカバーしています。

## コマンド（スラッシュコマンド1件、サブコマンド7件）

| 項目 | 検証 |
| --- | --- |
| `/invite create`（＋ `channel` オプション）、`stats`（＋ `user`）、`ranking`、`recent`、`log`（＋ `channel`）、`logoff`、`panel`（＋ `channel`） | コマンドJSONがフィクスチャと深く一致 |
| ボタンパネル（個人用＋設置用）、customId形式 `invite:...` / `invitepanel:...` | 移植したボタンテスト |
| 権限ゲート（recent/log/logoff/panelはManageGuild） | コードを保持。文字列はフィクスチャ内 |

## 機能・ジョブ

| 機能 | 検証 |
| --- | --- |
| スナップショット差分による使用済み招待の検出、招待者の解決 | 移植した招待テスト |
| 統計・ランキング集計 | 移植した招待テスト |
| 状態の永続化 `data/state.json`（アトミック書き込み、破損ファイルの退避） | 移植したストアテスト。形式不変で、既存ファイルを変換なしで開く |
| 参加・退出・招待作成の通知、埋め込み | コードを保持。日本語文字列フィクスチャ（106リテラル） |
| プレゼンスサイクル（1分ごとに交互） | 移植したプレゼンステスト |
| READYウォッチドッグ（120秒 → 終了） | コードを保持（platform/discordへ分割） |
| 実行ログ `[exec]` 形式 | 移植した実行ログテスト |
| メンションは決して通知しない（`allowedMentions: { parse: [] }`） | コードを保持 |

## 意図的な変更（安全な既定値・個人データ）

| 変更 | 移行 |
| --- | --- |
| 特権Server Members intentは明示的なオプトインです。`GUILD_MEMBERS_INTENT=on` が必要で、そうでなければプロセスは分かりやすいメッセージとともに終了し、何も送信しません。 | **`GUILD_MEMBERS_INTENT=on` を設定**し、Developer Portalでもintentを有効に保ってください。 |
| 参加記録の保持は設定可能になりました。`JOIN_RECORD_MAX`（既定5000、従来どおり）と `JOIN_RECORD_RETENTION_DAYS`（未設定 = 年齢による削除なし、従来どおり）。 | 任意。個人データの寿命を制限するには保持日数を設定してください。 |
| `npm run erase-user -- <guildId> <userId>` は、状態ファイルから1ユーザーの参加記録、招待者記録、リンク対応を削除します。 | 新規。Botを停止した状態で実行してください。 |
| 設定検証: snowflake形式、未知キーのタイプミス検出、`LOG_LEVEL`、グレースフルシャットダウン。 | 起動時に拒否されるようになったタイプミスを修正してください。 |

## データ形式

`data/state.json` の形は不変です（`links` / `joins` / `snapshots` / `settings`）。既存の本番ファイルをそのままコピーできます。
