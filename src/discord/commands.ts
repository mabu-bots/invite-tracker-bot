// 🤖 ⌨️ スラッシュコマンド処理
// 📝 /invite コマンド（create / stats / ranking / recent / log /
// logoff / panel）の定義と処理。ボタン式パネルは panels.ts。
import {
  ChannelType,
  PermissionFlagsBits,
  SlashCommandBuilder,
  type ChatInputCommandInteraction,
} from "discord.js";
import { inviterEmbed, rankingEmbed, recentEmbed, statsEmbed } from "./embeds.js";
import { buildPanel, buildPlacedPanel, type CommandDeps } from "./panels.js";

export type { CommandDeps } from "./panels.js";
export {
  buildPanel,
  buildPlacedPanel,
  handleButton,
  handlePanelButton,
  inviteButtonId,
  parseInviteButtonId,
  parsePlacedPanelButtonId,
  placedPanelButtonId,
  type InviteButtonAction,
  type PlacedPanelAction,
} from "./panels.js";

// 📐 コマンド定義
export const commandBuilders = [
  new SlashCommandBuilder()
    .setName("invite")
    .setDescription("招待リンクの生成と、招待の記録・実績を確認します")
    .addSubcommand((sub) =>
      sub
        .setName("create")
        .setDescription("自分の招待リンクパネルを開きます（作成・作り直しはボタンで行います）")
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
      sub
        .setName("inviter")
        .setDescription("メンバーの招待者を照会します（サーバー管理権限が必要）")
        .addUserOption((opt) =>
          opt.setName("user").setDescription("対象メンバー").setRequired(true),
        ),
    )
    .addSubcommand((sub) =>
      sub.setName("recent").setDescription("最近の参加記録を表示します（サーバー管理権限が必要）"),
    )
    .addSubcommand((sub) =>
      sub
        .setName("log")
        .setDescription(
          "参加・退出・リンク作成・削除の通知先チャンネルを設定／確認します（サーバー管理権限が必要）",
        )
        .addChannelOption((opt) =>
          opt
            .setName("channel")
            .setDescription("通知先チャンネル（省略時は現在の設定を表示）")
            .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
            .setRequired(false),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName("logoff")
        .setDescription("参加・退出・リンク作成・削除の通知を止めます（サーバー管理権限が必要）"),
    )
    .addSubcommand((sub) =>
      sub
        .setName("panel")
        .setDescription("招待リンク発行パネルをチャンネルに設置します（サーバー管理権限が必要）")
        .addChannelOption((opt) =>
          opt
            .setName("channel")
            .setDescription("設置先チャンネル（省略時はこのチャンネル）")
            .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
            .setRequired(false),
        ),
    ),
];

export const commandData = commandBuilders.map((builder) => builder.toJSON());

// 📌 サーバー管理権限（ManageGuild）を持っているか
function canManageGuild(interaction: ChatInputCommandInteraction): boolean {
  return interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild) ?? false;
}

// 🎫 create: 自分の招待リンクパネルを開く
async function handleCreate(
  interaction: ChatInputCommandInteraction,
  deps: CommandDeps,
): Promise<void> {
  const guild = interaction.guild;
  if (!guild) return;
  // 📌 オプションのチャンネルは部分オブジェクトで返ることがあるため、ID だけを使う
  const channelOption = interaction.options.getChannel("channel");
  const channelId = channelOption?.id ?? interaction.channelId;
  const link = deps.store.linkForOwner(guild.id, interaction.user.id) ?? null;
  await interaction.reply({
    ...buildPanel({ link, ownerId: interaction.user.id, channelId }),
    ephemeral: true,
  });
}

// 🪧 panel: 設置パネルをチャンネルに置く（管理者のみ）
async function handlePanel(interaction: ChatInputCommandInteraction): Promise<void> {
  const guild = interaction.guild;
  if (!guild) return;
  if (!canManageGuild(interaction)) {
    await interaction.reply({
      content: "このコマンドはサーバー管理権限（ManageGuild）が必要です。",
      ephemeral: true,
    });
    return;
  }
  const channelOption = interaction.options.getChannel("channel");
  const channelId = channelOption?.id ?? interaction.channelId;
  const target =
    guild.channels.cache.get(channelId) ??
    (await guild.channels.fetch(channelId).catch(() => null));
  if (
    !target ||
    (target.type !== ChannelType.GuildText && target.type !== ChannelType.GuildAnnouncement)
  ) {
    await interaction.reply({
      content: "設置先はテキストチャンネルを指定してください。",
      ephemeral: true,
    });
    return;
  }
  const me = guild.members.me;
  if (
    me &&
    (!target.permissionsFor(me)?.has(PermissionFlagsBits.SendMessages) ||
      !target.permissionsFor(me)?.has(PermissionFlagsBits.EmbedLinks))
  ) {
    await interaction.reply({
      content:
        "Bot に、そのチャンネルへ投稿する権限がありません（Send Messages / Embed Links が必要です）。",
      ephemeral: true,
    });
    return;
  }
  await target.send(buildPlacedPanel());
  await interaction.reply({
    content: `招待リンク発行パネルを <#${target.id}> に設置しました。`,
    ephemeral: true,
  });
}

// 📊 stats: 招待実績の表示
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

// 🏆 ranking: 招待ランキング
async function handleRanking(
  interaction: ChatInputCommandInteraction,
  deps: CommandDeps,
): Promise<void> {
  const guild = interaction.guild;
  if (!guild) return;
  await interaction.reply({ embeds: [rankingEmbed(deps.store.rankingFor(guild.id, 10))] });
}

// 🔎 inviter: 招待者の照会（管理者のみ・本人だけに見える応答）
async function handleInviter(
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
  const target = interaction.options.getUser("user", true);
  await interaction.reply({
    embeds: [
      inviterEmbed({ memberId: target.id, join: deps.store.latestJoinFor(guild.id, target.id) }),
    ],
    ephemeral: true,
  });
}

// 🕘 recent: 最近の参加記録（管理者のみ）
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

// 🔔 log / logoff: 通知先チャンネルの設定（管理者のみ）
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
        : "通知先は未設定です（参加・退出・リンク作成・削除の通知は行われません）。`channel` オプションで設定できます。",
      ephemeral: true,
    });
    return;
  }
  // 📌 オプションのチャンネルは部分オブジェクトで返ることがあるため、
  // このサーバーのチャンネルとして実在するかを確認してから設定する
  const fetched = await guild.channels.fetch(channel.id).catch(() => null);
  if (!fetched) {
    await interaction.reply({
      content: "このサーバーのチャンネルを指定してください。",
      ephemeral: true,
    });
    return;
  }
  deps.store.setLogChannel(guild.id, channel.id);
  // ⚠️ 全員が見られる通知先では、参加者の注意表示等が広く流れる
  const everyone = guild.roles?.everyone;
  const everyonePerms = everyone ? (fetched as { permissionsFor?: unknown }).permissionsFor : null;
  const isPublic =
    everyone &&
    typeof everyonePerms === "function" &&
    (everyonePerms as (r: typeof everyone) => { has: (f: bigint) => boolean } | null)
      .call(fetched, everyone)
      ?.has(PermissionFlagsBits.ViewChannel);
  await interaction.reply({
    content:
      `通知先を <#${channel.id}> に設定しました。メンバーの参加・退出と招待リンクの作成・削除がここへ通知されます。` +
      (isPublic
        ? "\n⚠️ この通知先は全メンバーが見られます。参加時の確認の目安などが広く流れるため、運営だけが見られるチャンネルを推奨します。"
        : ""),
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
  await interaction.reply({
    content: "参加・退出・リンク作成・削除の通知を止めました。",
    ephemeral: true,
  });
}

// 🚏 振り分け
export async function handleCommand(
  interaction: ChatInputCommandInteraction,
  deps: CommandDeps,
): Promise<void> {
  if (!interaction.inGuild()) {
    await interaction.reply({
      content: "このコマンドはサーバー内でのみ使えます。",
      ephemeral: true,
    });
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
    case "inviter":
      await handleInviter(interaction, deps);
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
    case "panel":
      await handlePanel(interaction);
      break;
  }
}
