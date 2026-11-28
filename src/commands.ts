// ==========================================
// ⌨️ スラッシュコマンド処理
// ==========================================
// 📝 /invite コマンド（create / stats / ranking / recent / log /
// logoff）の定義と処理。/invite create はボタン式のパネルを開き、
// リンクの作成と作り直しはパネル上のボタンで行う。リンク生成は
// Bot が招待を作り、対応表に「誰のリンクか」を記録することで、
// 参加時に招待者を特定できるようにする。API 呼び出しを伴う処理は
// 3秒制限を超えないよう冒頭で defer する。
import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChannelType,
  EmbedBuilder,
  PermissionFlagsBits,
  SlashCommandBuilder,
  type ButtonInteraction,
  type Channel,
  type ChatInputCommandInteraction,
  type Guild,
  type NewsChannel,
  type StageChannel,
  type TextChannel,
  type VoiceChannel,
} from "discord.js";
import { inviteUrl, rankingEmbed, recentEmbed, statsEmbed } from "./embeds.js";
import type { InviteTracker } from "./tracker.js";
import type { Store } from "./store.js";
import type { LinkRecord } from "./invites.js";

// ----- 📐 コマンド定義 -----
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
      sub.setName("recent").setDescription("最近の参加記録を表示します（サーバー管理権限が必要）"),
    )
    .addSubcommand((sub) =>
      sub
        .setName("log")
        .setDescription("参加・退出・リンク作成の通知先チャンネルを設定／確認します（サーバー管理権限が必要）")
        .addChannelOption((opt) =>
          opt
            .setName("channel")
            .setDescription("通知先チャンネル（省略時は現在の設定を表示）")
            .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
            .setRequired(false),
        ),
    )
    .addSubcommand((sub) =>
      sub.setName("logoff").setDescription("参加・退出・リンク作成の通知を止めます（サーバー管理権限が必要）"),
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

// ----- 🔘 ボタンの customId（invite:<操作>:<所有者ID>:<招待先チャンネルID>） -----

export type InviteButtonAction = "create" | "regen" | "regen-confirm" | "cancel";

// 🔘 ボタンの customId を組み立てる
export function inviteButtonId(
  action: InviteButtonAction,
  ownerId: string,
  channelId: string,
): string {
  return `invite:${action}:${ownerId}:${channelId}`;
}

// 🔘 customId を解釈する。形式が違うものは null
export function parseInviteButtonId(
  customId: string,
): { action: InviteButtonAction; ownerId: string; channelId: string } | null {
  const parts = customId.split(":");
  if (parts.length !== 4 || parts[0] !== "invite") return null;
  const [, action, ownerId, channelId] = parts;
  if (
    action !== "create" &&
    action !== "regen" &&
    action !== "regen-confirm" &&
    action !== "cancel"
  ) {
    return null;
  }
  if (!ownerId || !channelId) return null;
  return { action, ownerId, channelId };
}

// 🖼️ パネルの表示を作る。リンクの有無と、作り直しの確認中かどうかで出し分ける
export function buildPanel(args: {
  link: LinkRecord | null;
  ownerId: string;
  channelId: string;
  confirmingRegen?: boolean;
}): { content: string; components: ActionRowBuilder<ButtonBuilder>[] } {
  const { link, ownerId, channelId } = args;
  if (args.confirmingRegen && link) {
    return {
      content:
        "⚠️ リンクを作り直すと、今のリンクは使えなくなります。\n" +
        `現在のリンク: ${inviteUrl(link.code)}\nよろしいですか？`,
      components: [
        new ActionRowBuilder<ButtonBuilder>().addComponents(
          new ButtonBuilder()
            .setCustomId(inviteButtonId("regen-confirm", ownerId, channelId))
            .setLabel("作り直す")
            .setStyle(ButtonStyle.Danger),
          new ButtonBuilder()
            .setCustomId(inviteButtonId("cancel", ownerId, channelId))
            .setLabel("キャンセル")
            .setStyle(ButtonStyle.Secondary),
        ),
      ],
    };
  }
  if (link) {
    return {
      content:
        "🔗 あなたの専用招待リンクはこちらです（無期限・回数無制限）:\n" +
        `${inviteUrl(link.code)}\n招待先: <#${link.channelId}>`,
      components: [
        new ActionRowBuilder<ButtonBuilder>().addComponents(
          new ButtonBuilder()
            .setCustomId(inviteButtonId("regen", ownerId, channelId))
            .setLabel("リンクを作り直す")
            .setStyle(ButtonStyle.Secondary),
        ),
      ],
    };
  }
  return {
    content:
      "🔗 あなた専用の招待リンクはまだありません。\n" +
      `下のボタンで作成できます（招待先: <#${channelId}>）。\n` +
      "リンクは無期限・回数無制限で、このリンクから参加した人はあなたの招待として記録されます。",
    components: [
      new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder()
          .setCustomId(inviteButtonId("create", ownerId, channelId))
          .setLabel("招待リンクを作成する")
          .setStyle(ButtonStyle.Primary),
      ),
    ],
  };
}

// 🎫 指定チャンネル宛てにユーザーの専用リンクを作り、対応表へ記録する。
// 作れない場合はユーザー向けの文言で Error を投げる
async function createUserLink(
  deps: CommandDeps,
  guild: Guild,
  owner: { id: string; tag: string },
  channelId: string,
): Promise<LinkRecord> {
  // 📌 チャンネルは ID からギルドのチャンネルとして取り直す
  const target =
    guild.channels.cache.get(channelId) ??
    (await guild.channels.fetch(channelId).catch(() => null));
  if (!canCreateInvite(target)) {
    throw new Error("そのチャンネルには招待リンクを作れません。テキストチャンネルを指定してください。");
  }
  const me = guild.members.me;
  if (me && !target.permissionsFor(me)?.has(PermissionFlagsBits.CreateInstantInvite)) {
    throw new Error("Bot に、そのチャンネルで招待リンクを作る権限がありません。");
  }
  const invite = await target.createInvite({
    maxAge: 0,
    maxUses: 0,
    unique: true,
    reason: `invite-tracker: ${owner.tag} の専用招待リンク`,
  });
  const link: LinkRecord = {
    code: invite.code,
    guildId: guild.id,
    ownerId: owner.id,
    channelId: target.id,
    createdAt: Date.now(),
  };
  deps.store.addLink(link);
  await deps.tracker.registerCreatedInvite(invite, owner.id);
  return link;
}

// ----- 🎫 create: 自分の招待リンクパネルを開く -----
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

// ----- 🔘 パネルのボタン処理 -----
// パネルは開いた本人だけが操作できる。作り直しは「確認 → 確定」の
// 2段階にし、旧リンクの破棄は確定時にだけ行う
export async function handleButton(
  interaction: ButtonInteraction,
  deps: CommandDeps,
): Promise<void> {
  const parsed = parseInviteButtonId(interaction.customId);
  if (!parsed || !interaction.guild) return;
  if (interaction.user.id !== parsed.ownerId) {
    await interaction.reply({
      content: "このパネルはあなたのものではありません。/invite create で自分のパネルを開いてください。",
      ephemeral: true,
    });
    return;
  }
  const guild = interaction.guild;
  const ownerId = parsed.ownerId;

  if (parsed.action === "regen" || parsed.action === "cancel") {
    const link = deps.store.linkForOwner(guild.id, ownerId) ?? null;
    await interaction.update(
      buildPanel({
        link,
        ownerId,
        channelId: parsed.channelId,
        confirmingRegen: parsed.action === "regen",
      }),
    );
    return;
  }

  // create / regen-confirm は API 呼び出しを伴うため先に応答を保留する
  await interaction.deferUpdate();
  try {
    if (parsed.action === "regen-confirm") {
      const old = deps.store.linkForOwner(guild.id, ownerId);
      if (old) {
        await guild.invites.delete(old.code).catch(() => undefined);
        deps.store.removeLink(old.code);
      }
    }
    const link = await createUserLink(
      deps,
      guild,
      { id: ownerId, tag: interaction.user.tag },
      parsed.channelId,
    );
    await interaction.editReply(buildPanel({ link, ownerId, channelId: parsed.channelId }));
  } catch (err) {
    console.error("招待リンクのボタン処理でエラーが発生しました:", err);
    await interaction.followUp({
      content:
        err instanceof Error
          ? err.message
          : "招待リンクを作成できませんでした。時間をおいてもう一度お試しください。",
      ephemeral: true,
    });
  }
}

// ----- 🪧 設置パネル（チャンネルに常設する発行パネル） -----
// /invite panel で設置する。個人パネルと違い全員が押せるボタンで、
// customId に所有者を埋め込まない。押した人のリンクを作成するか、
// 押した人専用の個人パネル（ephemeral）を開く

export type PlacedPanelAction = "create" | "open";

// 🪧 設置パネルのボタン customId を組み立てる
export function placedPanelButtonId(action: PlacedPanelAction): string {
  return `invitepanel:${action}`;
}

// 🪧 設置パネルのボタン customId を解釈する。形式が違うものは null
export function parsePlacedPanelButtonId(
  customId: string,
): { action: PlacedPanelAction } | null {
  const parts = customId.split(":");
  if (parts.length !== 2 || parts[0] !== "invitepanel") return null;
  if (parts[1] !== "create" && parts[1] !== "open") return null;
  return { action: parts[1] };
}

// 🪧 設置パネルの表示を作る
export function buildPlacedPanel(): {
  embeds: EmbedBuilder[];
  components: ActionRowBuilder<ButtonBuilder>[];
} {
  const embed = new EmbedBuilder()
    .setColor(0x5865f2)
    .setTitle("🔗 招待リンク発行パネル")
    .setDescription(
      "下のボタンから、あなた専用の招待リンクを作れます。\n" +
        "・リンクは無期限・回数無制限で、1人1件までです\n" +
        "・このリンクから誰かが参加すると、あなたの招待として記録されます\n" +
        "・作り直しは「確認・作り直し」ボタンから行えます",
    );
  return {
    embeds: [embed],
    components: [
      new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder()
          .setCustomId(placedPanelButtonId("create"))
          .setLabel("招待リンクを作成する")
          .setStyle(ButtonStyle.Primary),
        new ButtonBuilder()
          .setCustomId(placedPanelButtonId("open"))
          .setLabel("自分のリンクを確認・作り直し")
          .setStyle(ButtonStyle.Secondary),
      ),
    ],
  };
}

// ----- 🪧 panel: 設置パネルをチャンネルに置く（管理者のみ） -----
async function handlePanel(
  interaction: ChatInputCommandInteraction,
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
  const channelOption = interaction.options.getChannel("channel");
  const channelId = channelOption?.id ?? interaction.channelId;
  const target =
    guild.channels.cache.get(channelId) ??
    (await guild.channels.fetch(channelId).catch(() => null));
  if (!target || (target.type !== ChannelType.GuildText && target.type !== ChannelType.GuildAnnouncement)) {
    await interaction.reply({ content: "設置先はテキストチャンネルを指定してください。", ephemeral: true });
    return;
  }
  const me = guild.members.me;
  if (
    me &&
    (!target.permissionsFor(me)?.has(PermissionFlagsBits.SendMessages) ||
      !target.permissionsFor(me)?.has(PermissionFlagsBits.EmbedLinks))
  ) {
    await interaction.reply({
      content: "Bot に、そのチャンネルへ投稿する権限がありません（Send Messages / Embed Links が必要です）。",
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

// ----- 🪧 設置パネルのボタン処理 -----
// 招待先はパネルが設置されたチャンネルにする。作成は押した本人の
// リンクとして記録され、結果は本人だけに見える形で返す
export async function handlePanelButton(
  interaction: ButtonInteraction,
  deps: CommandDeps,
): Promise<void> {
  const parsed = parsePlacedPanelButtonId(interaction.customId);
  if (!parsed || !interaction.guild || !interaction.channelId) return;
  const guild = interaction.guild;

  if (parsed.action === "open") {
    const link = deps.store.linkForOwner(guild.id, interaction.user.id) ?? null;
    await interaction.reply({
      ...buildPanel({ link, ownerId: interaction.user.id, channelId: interaction.channelId }),
      ephemeral: true,
    });
    return;
  }

  // create: すでにリンクがある場合は作らず、既存リンクを本人へ返す
  await interaction.deferReply({ ephemeral: true });
  const existing = deps.store.linkForOwner(guild.id, interaction.user.id);
  if (existing) {
    await interaction.editReply(
      `あなたの専用招待リンクはすでにあります:\n${inviteUrl(existing.code)}\n` +
        "作り直したい場合は、パネルの「自分のリンクを確認・作り直し」ボタンから行えます。",
    );
    return;
  }
  try {
    const link = await createUserLink(
      deps,
      guild,
      { id: interaction.user.id, tag: interaction.user.tag },
      interaction.channelId,
    );
    await interaction.editReply(
      `専用招待リンクを作成しました（無期限・回数無制限）:\n${inviteUrl(link.code)}\n` +
        "このリンクから参加した人は、あなたの招待として記録されます。",
    );
  } catch (err) {
    console.error("設置パネルからのリンク作成でエラーが発生しました:", err);
    await interaction.editReply(
      err instanceof Error
        ? err.message
        : "招待リンクを作成できませんでした。時間をおいてもう一度お試しください。",
    );
  }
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
        : "通知先は未設定です（参加・退出・リンク作成の通知は行われません）。`channel` オプションで設定できます。",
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
    content: `通知先を <#${channel.id}> に設定しました。メンバーの参加・退出と招待リンクの作成がここへ通知されます。`,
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
  await interaction.reply({ content: "参加・退出・リンク作成の通知を止めました。", ephemeral: true });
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
    case "panel":
      await handlePanel(interaction);
      break;
  }
}
