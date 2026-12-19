// ============================================================
// 🚀 エントリポイント
// 📝 Discord へログインし、コマンド登録・招待リンクの追跡・
// 参加／退出イベントの処理を開始する。参加検知には特権インテント
// Server Members Intent（GuildMembers）が必要。あわせて
// GuildInvites を有効にし、招待リンクの作成・削除を即時反映する。
// ============================================================
import { Client, Events, GatewayIntentBits, REST, Routes } from "discord.js";
import { commandData, handleButton, handleCommand, handlePanelButton } from "./discord/commands.js";
import { loadConfig, type Config } from "./config/config.js";
import { logExecution } from "./platform/execution-log.js";
import { createLogger } from "./platform/logger.js";
import { installUnhandledHandlers, onShutdown } from "./platform/shutdown.js";
import { startPresenceCycle } from "./discord/presence-cycle.js";
import { Store } from "./platform/store.js";
import { InviteTracker } from "./discord/tracker.js";
import { attachReadyWatchdog } from "./discord/watchdog.js";

let config: Config;
try {
  config = loadConfig();
} catch (e) {
  console.error(`設定エラー: ${e instanceof Error ? e.message : String(e)}`);
  process.exit(1);
}
const logger = createLogger(config.logLevel);
installUnhandledHandlers();
const store = new Store(config.statePath, {
  joinRecordMax: config.joinRecordMax,
  joinRecordRetentionDays: config.joinRecordRetentionDays,
});

// ------------------------------------------------------------
// 🔇 既定ではメンションを一切発火させない（通知 Embed 内の <@ID> は
// 表示専用で、通知は飛ばない）
// ------------------------------------------------------------
const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMembers,
    GatewayIntentBits.GuildInvites,
  ],
  allowedMentions: { parse: [] },
});

const tracker = new InviteTracker(store, client);

// ------------------------------------------------------------
// 🐕 READY が来ないサイレント停滞を検知して終了する（watchdog.ts）
// ------------------------------------------------------------
attachReadyWatchdog(client);

// ------------------------------------------------------------
// 🛡️ Client の error 系イベントの受け皿（無いと未処理のまま握りつぶされる）
// ------------------------------------------------------------
client.on(Events.Error, (error) => {
  logger.error("Discord クライアントでエラーが発生しました:", error);
});
client.on(Events.ShardError, (error) => {
  logger.error("Discord シャードでエラーが発生しました:", error);
});

// -------------------------------
// 📤 コマンド登録（起動時に自動）
// -------------------------------
async function registerCommands(): Promise<void> {
  const rest = new REST({ version: "10" }).setToken(config.token);
  if (config.guildId) {
    await rest.put(Routes.applicationGuildCommands(config.clientId, config.guildId), {
      body: commandData,
    });
    logger.info(`コマンドをギルド ${config.guildId} に登録しました`);
  } else {
    await rest.put(Routes.applicationCommands(config.clientId), { body: commandData });
    logger.info("コマンドをグローバルに登録しました");
  }
}

// -------------------------
// ✅ ログイン完了時の初期化
// -------------------------
client.once(Events.ClientReady, async (readyClient) => {
  startPresenceCycle(readyClient);
  // ---------------------------------------------------------
  // 🔄 全サーバーの招待リンク一覧を取り直し、判定の基準を作る
  // ---------------------------------------------------------
  for (const guild of readyClient.guilds.cache.values()) {
    await tracker.syncGuild(guild);
  }
  logger.info(
    `ログインしました: ${readyClient.user.tag} / 対象サーバー ${readyClient.guilds.cache.size} 件`,
  );
});

// ---------------------------------------------------------
// 🏠 新しいサーバーへ招待されたら、そのサーバー分を同期する
// ---------------------------------------------------------
client.on(Events.GuildCreate, async (guild) => {
  await tracker.syncGuild(guild);
});

// -----------------------------------
// 🔗 招待リンクの作成・削除を即時反映
// -----------------------------------
client.on(Events.InviteCreate, async (invite) => {
  try {
    await tracker.handleInviteCreate(invite);
  } catch (err) {
    logger.error("招待リンク作成の処理でエラーが発生しました:", err);
  }
});
client.on(Events.InviteDelete, (invite) => {
  tracker.handleInviteDelete(invite);
});

// -------------------------
// 📥📤 メンバーの参加・退出
// -------------------------
client.on(Events.GuildMemberAdd, async (member) => {
  try {
    await tracker.handleMemberAdd(member);
  } catch (err) {
    logger.error("参加処理でエラーが発生しました:", err);
  }
});
client.on(Events.GuildMemberRemove, async (member) => {
  try {
    await tracker.handleMemberRemove(member);
  } catch (err) {
    logger.error("退出処理でエラーが発生しました:", err);
  }
});

// ------------------------------------------------------------
// 🔘 パネルのボタン
// 実行ログの対象はスラッシュコマンドのみとし、ボタンは対象外
// （参照元の Bot 群と同じ方針。パネルの操作は本人のみ ephemeral で完結する）
// ------------------------------------------------------------
client.on(Events.InteractionCreate, async (interaction) => {
  if (!interaction.isButton()) return;
  const isPersonalPanel = interaction.customId.startsWith("invite:");
  const isPlacedPanel = interaction.customId.startsWith("invitepanel:");
  if (!isPersonalPanel && !isPlacedPanel) return;
  try {
    if (isPlacedPanel) {
      await handlePanelButton(interaction, { store, tracker });
    } else {
      await handleButton(interaction, { store, tracker });
    }
  } catch (err) {
    logger.error("ボタン処理でエラーが発生しました:", err);
  }
});

// ------------------
// 💬 対話処理
// ------------------
client.on(Events.InteractionCreate, async (interaction) => {
  if (!interaction.isChatInputCommand() || interaction.commandName !== "invite") return;
  try {
    await handleCommand(interaction, { store, tracker });
    logExecution({
      cmd: "invite",
      route: "slash",
      guildId: interaction.guildId,
      channelId: interaction.channelId,
      userId: interaction.user.id,
      ok: true,
    });
  } catch (err) {
    logExecution({
      cmd: "invite",
      route: "slash",
      guildId: interaction.guildId,
      channelId: interaction.channelId,
      userId: interaction.user.id,
      ok: false,
      error: err,
    });
    logger.error("コマンド処理でエラーが発生しました:", err);
    const message = "処理中にエラーが発生しました。時間をおいてもう一度お試しください。";
    try {
      if (interaction.deferred) {
        await interaction.editReply(message);
      } else if (!interaction.replied) {
        await interaction.reply({ content: message, ephemeral: true });
      }
    } catch {
      // ----------------------------------------
      // 応答自体が失敗してもプロセスは落とさない
      // ----------------------------------------
    }
  }
});

// ------------------
// 🚀 起動
// ------------------
onShutdown(async () => {
  await client.destroy();
});
try {
  await registerCommands();
  await client.login(config.token);
} catch (e) {
  logger.error(
    "起動に失敗しました。DISCORD_TOKEN / CLIENT_ID とネットワークを確認してください:",
    e,
  );
  process.exit(1);
}
