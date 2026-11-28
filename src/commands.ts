// ==========================================
// ⌨️ スラッシュコマンド処理
// ==========================================
// 📝 /invite コマンド（create / stats / ranking / recent / log /
// logoff）の定義と処理。リンク生成は Bot が招待を作り、対応表に
// 「誰のリンクか」を記録することで、参加時に招待者を特定できる
// ようにする。API 呼び出しを伴う処理は3秒制限を超えないよう
// 冒頭で defer する。
import {
  ChannelType,
  PermissionFlagsBits,
  SlashCommandBuilder,
  type Channel,
  type ChatInputCommandInteraction,
  type NewsChannel,
  type StageChannel,
  type TextChannel,
  type VoiceChannel,
} from "discord.js";
import { inviteUrl, rankingEmbed, recentEmbed, statsEmbed } from "./embeds.js";
import type { InviteTracker } from "./tracker.js";
import type { Store } from "./store.js";

// ----- 📐 コマンド定義 -----
export const commandBuilders = [
  new SlashCommandBuilder()
    .setName("invite")
    .setDescription("招待リンクの生成と、招待の記録・実績を確認します")
    .addSubcommand((sub) =>
      sub
        .setName("create")
        .setDescription("自分の専用招待リンクを生成します（1人1件まで）")
        .addChannelOption((opt) =>
          opt
            .setName("channel")
            .setDescription("招待先チャンネル（省略時はこのチャンネル）")
            .addChannelTypes(
              ChannelType.GuildText,
              ChannelType.GuildAnnouncement,
              ChannelType.GuildVoice,
              ChannelType.GuildStageVoice,
            )
            .setRequired(false),
        )
        .addBooleanOption((opt) =>
          opt
            .setName("regenerate")
            .setDescription("既存のリンクを破棄して作り直す（省略時は既存リンクを表示）")
            .setRequired(false),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName("stats")
        .setDescription("招待の実績を表示します")
        .addUserOption((opt) =>
          opt.setName("user").setDescription("対象メンバー（省略時は自分）").setRequired(false),
        ),
    )
    .addSubcommand((sub) =>
      sub.setName("ranking").setDescription("招待ランキング（上位10人）を表示します"),
    )
    .addSubcommand((sub) =>
      sub.setName("recent").setDescription("最近の参加記録を表示します（サーバー管理権限が必要）"),
    )
    .addSubcommand((sub) =>
      sub
        .setName("log")
        .setDescription("参加・退出の通知先チャンネルを設定／確認します（サーバー管理権限が必要）")
        .addChannelOption((opt) =>
          opt
            .setName("channel")
            .setDescription("通知先チャンネル（省略時は現在の設定を表示）")
            .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
            .setRequired(false),
        ),
    )
    .addSubcommand((sub) =>
      sub.setName("logoff").setDescription("参加・退出の通知を止めます（サーバー管理権限が必要）"),
    ),
];

export const commandData = commandBuilders.map((builder) => builder.toJSON());

// ----- 🧰 依存関係 -----
export interface CommandDeps {
  store: Store;
  tracker: InviteTracker;
}

// 📌 招待リンクを作れるチャンネルかどうか（ギルド内のテキスト系・ボイス系）
type InviteCapableChannel =
  | TextChannel
  | NewsChannel
  | VoiceChannel
  | StageChannel;

function canCreateInvite(channel: Channel | null): channel is InviteCapableChannel {
  return (
    channel !== null &&
    "createInvite" in channel &&
    typeof (channel as { createInvite?: unknown }).createInvite === "function"
  );
}

// 📌 サーバー管理権限（ManageGuild）を持っているか
function canManageGuild(interaction: ChatInputCommandInteraction): boolean {
  return interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild) ?? false;
}

// ----- 🎫 create: 専用招待リンクの生成 -----
async function handleCreate(
  interaction: ChatInputCommandInteraction,
  deps: CommandDeps,
): Promise<void> {
  const guild = interaction.guild;
  if (!guild) return;
  await interaction.deferReply({ ephemeral: true });

  const regenerate = interaction.options.getBoolean("regenerate") ?? false;
  const existing = deps.store.linkForOwner(guild.id, interaction.user.id);
  if (existing && !regenerate) {
    await interaction.editReply(
      `あなたの専用招待リンクはこちらです（無期限・回数無制限）:\n${inviteUrl(existing.code)}\n` +
        "作り直したい場合は `regenerate` オプションを付けて実行してください。",
    );
    return;
  }

  // 📌 オプションのチャンネルは部分オブジェクトで返ることがあるため、
  // ID からギルドのチャンネルとして取り直す
  const channelOption = interaction.options.getChannel("channel");
  const targetId = channelOption?.id ?? interaction.channelId;
  const target =
    guild.channels.cache.get(targetId) ??
    (await guild.channels.fetch(targetId).catch(() => null));
  if (!canCreateInvite(target)) {
    await interaction.editReply("そのチャンネルには招待リンクを作れません。テキストチャンネルを指定してください。");
    return;
  }
  const me = guild.members.me;
  if (me && !target.permissionsFor(me)?.has(PermissionFlagsBits.CreateInstantInvite)) {
    await interaction.editReply("Bot に、そのチャンネルで招待リンクを作る権限がありません。");
    return;
  }

  // 🔁 作り直しの場合は古いリンクを先に破棄する
  if (existing) {
    await guild.invites.delete(existing.code).catch(() => undefined);
    deps.store.removeLink(existing.code);
  }

  const invite = await target.createInvite({
    maxAge: 0,
    maxUses: 0,
    unique: true,
    reason: `invite-tracker: ${interaction.user.tag} の専用招待リンク`,
  });
  deps.store.addLink({
    code: invite.code,
    guildId: guild.id,
    ownerId: interaction.user.id,
    channelId: target.id,
    createdAt: Date.now(),
  });
  await deps.tracker.registerCreatedInvite(invite, interaction.user.id);
  await interaction.editReply(
    `専用招待リンクを生成しました（無期限・回数無制限）:\n${inviteUrl(invite.code)}\n` +
      "このリンクから参加した人は、あなたの招待として記録されます。",
  );
}

// ----- 📊 stats: 招待実績の表示 -----
async function handleStats(
  interaction: ChatInputCommandInteraction,
  deps: CommandDeps,
): Promise<void> {
  const guild = interaction.guild;
  if (!guild) return;
  const target = interaction.options.getUser("user") ?? interaction.user;
  const stats = deps.store.statsFor(guild.id, target.id);
  const link = deps.store.linkForOwner(guild.id, target.id) ?? null;
  await interaction.reply({
    embeds: [statsEmbed({ userId: target.id, stats, link })],
  });
}

// ----- 🏆 ranking: 招待ランキング -----
async function handleRanking(
  interaction: ChatInputCommandInteraction,
  deps: CommandDeps,
): Promise<void> {
  const guild = interaction.guild;
  if (!guild) return;
  await interaction.reply({ embeds: [rankingEmbed(deps.store.rankingFor(guild.id, 10))] });
}

// ----- 🕘 recent: 最近の参加記録（管理者のみ） -----
async function handleRecent(
  interaction: ChatInputCommandInteraction,
  deps: CommandDeps,
): Promise<void> {
  const guild = interaction.guild;
  if (!guild) return;
  if (!canManageGuild(interaction)) {
    await interaction.reply({
      content: "このコマンドはサーバー管理権限（ManageGuild）が必要です。",
      ephemeral: true,
    });
    return;
  }
  await interaction.reply({
    embeds: [recentEmbed(deps.store.recentJoins(guild.id, 10))],
    ephemeral: true,
  });
}

// ----- 🔔 log / logoff: 通知先チャンネルの設定（管理者のみ） -----
async function handleLog(
  interaction: ChatInputCommandInteraction,
  deps: CommandDeps,
): Promise<void> {
  const guild = interaction.guild;
  if (!guild) return;
  if (!canManageGuild(interaction)) {
    await interaction.reply({
      content: "このコマンドはサーバー管理権限（ManageGuild）が必要です。",
      ephemeral: true,
    });
    return;
  }
  const channel = interaction.options.getChannel("channel");
  if (!channel) {
    const current = deps.store.settingsFor(guild.id).logChannelId;
    await interaction.reply({
      content: current
        ? `現在の通知先は <#${current}> です。`
        : "通知先は未設定です（参加・退出の通知は行われません）。`channel` オプションで設定できます。",
      ephemeral: true,
    });
    return;
  }
  // 📌 オプションのチャンネルは部分オブジェクトで返ることがあるため、
  // このサーバーのチャンネルとして実在するかを確認してから設定する
  const fetched = await guild.channels.fetch(channel.id).catch(() => null);
  if (!fetched) {
    await interaction.reply({ content: "このサーバーのチャンネルを指定してください。", ephemeral: true });
    return;
  }
  deps.store.setLogChannel(guild.id, channel.id);
  await interaction.reply({
    content: `通知先を <#${channel.id}> に設定しました。メンバーの参加・退出がここへ通知されます。`,
    ephemeral: true,
  });
}

async function handleLogoff(
  interaction: ChatInputCommandInteraction,
  deps: CommandDeps,
): Promise<void> {
  const guild = interaction.guild;
  if (!guild) return;
  if (!canManageGuild(interaction)) {
    await interaction.reply({
      content: "このコマンドはサーバー管理権限（ManageGuild）が必要です。",
      ephemeral: true,
    });
    return;
  }
  deps.store.setLogChannel(guild.id, null);
  await interaction.reply({ content: "参加・退出の通知を止めました。", ephemeral: true });
}

// ----- 🚏 振り分け -----
export async function handleCommand(
  interaction: ChatInputCommandInteraction,
  deps: CommandDeps,
): Promise<void> {
  if (!interaction.inGuild()) {
    await interaction.reply({ content: "このコマンドはサーバー内でのみ使えます。", ephemeral: true });
    return;
  }
  switch (interaction.options.getSubcommand()) {
    case "create":
      await handleCreate(interaction, deps);
      break;
    case "stats":
      await handleStats(interaction, deps);
      break;
    case "ranking":
      await handleRanking(interaction, deps);
      break;
    case "recent":
      await handleRecent(interaction, deps);
      break;
    case "log":
      await handleLog(interaction, deps);
      break;
    case "logoff":
      await handleLogoff(interaction, deps);
      break;
  }
}
