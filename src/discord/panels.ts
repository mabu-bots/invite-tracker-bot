// ------------------------------------------------------------
// Button panels for /invite: personal panel, placed panel, link creation.
// ------------------------------------------------------------
import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  PermissionFlagsBits,
  type ButtonInteraction,
  type Channel,
  type Guild,
  type NewsChannel,
  type StageChannel,
  type TextChannel,
  type VoiceChannel,
} from "discord.js";
import { inviteUrl } from "./embeds.js";
import type { InviteTracker } from "./tracker.js";
import type { Store } from "../platform/store.js";
import type { LinkRecord } from "../domain/invites.js";

export interface CommandDeps {
  store: Store;
  tracker: InviteTracker;
}

type InviteCapableChannel = TextChannel | NewsChannel | VoiceChannel | StageChannel;

function canCreateInvite(channel: Channel | null): channel is InviteCapableChannel {
  return (
    channel !== null &&
    "createInvite" in channel &&
    typeof (channel as { createInvite?: unknown }).createInvite === "function"
  );
}

export type InviteButtonAction = "create" | "regen" | "regen-confirm" | "cancel";

// ---------------------------------
// 🔘 ボタンの customId を組み立てる
// ---------------------------------
export function inviteButtonId(
  action: InviteButtonAction,
  ownerId: string,
  channelId: string,
): string {
  return `invite:${action}:${ownerId}:${channelId}`;
}

// ---------------------------------------------
// 🔘 customId を解釈する。形式が違うものは null
// ---------------------------------------------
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

// ------------------------------------------------------------
// 🖼️ パネルの表示を作る。リンクの有無と、作り直しの確認中かどうかで出し分ける
// ------------------------------------------------------------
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

// ------------------------------------------------------------
// 🎫 指定チャンネル宛てにユーザーの専用リンクを作り、対応表へ記録する。
// 作れない場合はユーザー向けの文言で Error を投げる
// ------------------------------------------------------------
async function createUserLink(
  deps: CommandDeps,
  guild: Guild,
  owner: { id: string; tag: string },
  channelId: string,
): Promise<LinkRecord> {
  // -------------------------------------------------------
  // 📌 チャンネルは ID からギルドのチャンネルとして取り直す
  // -------------------------------------------------------
  const target =
    guild.channels.cache.get(channelId) ??
    (await guild.channels.fetch(channelId).catch(() => null));
  if (!canCreateInvite(target)) {
    throw new Error(
      "そのチャンネルには招待リンクを作れません。テキストチャンネルを指定してください。",
    );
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

// ------------------------------------------------------------
// 🔘 パネルのボタン処理
// パネルは開いた本人だけが操作できる。作り直しは「確認 → 確定」の
// 2段階にし、旧リンクの破棄は確定時にだけ行う
// ------------------------------------------------------------
export async function handleButton(
  interaction: ButtonInteraction,
  deps: CommandDeps,
): Promise<void> {
  const parsed = parseInviteButtonId(interaction.customId);
  if (!parsed || !interaction.guild) return;
  if (interaction.user.id !== parsed.ownerId) {
    await interaction.reply({
      content:
        "このパネルはあなたのものではありません。/invite create で自分のパネルを開いてください。",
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

  // ------------------------------------------------------------
  // create / regen-confirm は API 呼び出しを伴うため先に応答を保留する
  // ------------------------------------------------------------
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

// ------------------------------------------------------------
// 🪧 設置パネル（チャンネルに常設する発行パネル）
// /invite panel で設置する。個人パネルと違い全員が押せるボタンで、
// customId に所有者を埋め込まない。押した人のリンクを作成するか、
// 押した人専用の個人パネル（ephemeral）を開く
// ------------------------------------------------------------

export type PlacedPanelAction = "create" | "open";

// -------------------------------------------
// 🪧 設置パネルのボタン customId を組み立てる
// -------------------------------------------
export function placedPanelButtonId(action: PlacedPanelAction): string {
  return `invitepanel:${action}`;
}

// ------------------------------------------------------------
// 🪧 設置パネルのボタン customId を解釈する。形式が違うものは null
// ------------------------------------------------------------
export function parsePlacedPanelButtonId(customId: string): { action: PlacedPanelAction } | null {
  const parts = customId.split(":");
  if (parts.length !== 2 || parts[0] !== "invitepanel") return null;
  if (parts[1] !== "create" && parts[1] !== "open") return null;
  return { action: parts[1] };
}

// -------------------------
// 🪧 設置パネルの表示を作る
// -------------------------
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

// ------------------------------------------------------------
// 🪧 設置パネルのボタン処理
// 招待先はパネルが設置されたチャンネルにする。作成は押した本人の
// リンクとして記録され、結果は本人だけに見える形で返す
// ------------------------------------------------------------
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

  // ------------------------------------------------------------
  // create: すでにリンクがある場合は作らず、既存リンクを本人へ返す
  // ------------------------------------------------------------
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
