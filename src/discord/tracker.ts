// 🛰️ 招待リンクの追跡エンジン
// 📝 サーバーの招待リンク一覧を定期的に写し（スナップショット）、
// メンバー参加の前後差分から「どのリンクが使われたか」を判定して
// 記録し、設定されたチャンネルへ通知する。判定そのものの計算は
// invites.ts の純粋関数に寄せ、ここは Discord API との橋渡しに徹する。
import { randomUUID } from "node:crypto";
import type {
  Client,
  EmbedBuilder,
  Guild,
  GuildMember,
  Invite,
  PartialGuildMember,
} from "discord.js";
import { inviteCreatedEmbed, inviteDeletedEmbed, joinEmbed, leaveEmbed } from "./embeds.js";
import {
  assessJoinCautions,
  findUsedInvite,
  inviteCreatedNotice,
  resolveInviterId,
  type InviteSnapshotEntry,
  type JoinRecord,
} from "../domain/invites.js";
import type { Store } from "../platform/store.js";

// 📌 discord.js の Invite をスナップショットの形へ写す
export function entryFromInvite(invite: Invite): InviteSnapshotEntry {
  return {
    code: invite.code,
    uses: invite.uses ?? 0,
    inviterId: invite.inviterId ?? null,
    channelId: invite.channelId ?? null,
  };
}

// 📌 招待リンク一覧からスナップショットを作る
export function snapshotFromInvites(invites: Iterable<Invite>): Map<string, InviteSnapshotEntry> {
  const snapshot = new Map<string, InviteSnapshotEntry>();
  for (const invite of invites) {
    snapshot.set(invite.code, entryFromInvite(invite));
  }
  return snapshot;
}

export class InviteTracker {
  constructor(
    private readonly store: Store,
    private readonly client: Client,
  ) {}

  // 🔄 サーバーの招待リンク一覧を取り直してスナップショットを更新する。
  // あわせて、既に存在しないリンクの対応表を掃除する
  async syncGuild(guild: Guild): Promise<void> {
    try {
      const invites = await guild.invites.fetch();
      this.store.setSnapshot(guild.id, snapshotFromInvites(invites.values()));
      this.pruneDeadLinks(guild.id, new Set(invites.keys()));
    } catch (err) {
      console.error(`招待リンクの同期に失敗しました (guild=${guild.id}):`, err);
    }
  }

  // 🧹 対応表のうち、サーバー側に実在しないリンクを取り除く
  private pruneDeadLinks(guildId: string, liveCodes: ReadonlySet<string>): void {
    for (const link of this.store.linksForGuild(guildId)) {
      if (!liveCodes.has(link.code)) this.store.removeLink(link.code);
    }
  }

  // 📥 メンバー参加: 使われたリンクを判定して記録し、通知する
  async handleMemberAdd(member: GuildMember): Promise<void> {
    // 🤖 Bot の参加は招待実績に数えない（記録も通知もしない）
    if (member.user.bot) return;
    const guild = member.guild;
    const before = this.store.snapshotFor(guild.id);
    let used: InviteSnapshotEntry | null = null;
    try {
      const invites = await guild.invites.fetch();
      const after = snapshotFromInvites(invites.values());
      used = findUsedInvite(before, after);
      this.store.setSnapshot(guild.id, after);
      this.pruneDeadLinks(guild.id, new Set(invites.keys()));
    } catch (err) {
      // ⚠️ 一覧が取れなくても参加の記録自体は残す（招待者は不明になる）
      console.error(`参加時の招待リンク判定に失敗しました (guild=${guild.id}):`, err);
    }

    const inviterId = used ? resolveInviterId(used, this.store.linksForGuild(guild.id)) : null;
    const joinedAt = Date.now();
    // ⚠️ 注意表示の材料は今回の参加を記録する前に集める（自分の記録を
    // 「前回の参加」と誤判定しないため）。表示のみで集計には影響しない
    const cautions = assessJoinCautions({
      memberId: member.id,
      inviterId,
      accountCreatedAt: member.user.createdTimestamp ?? null,
      joinedAt,
      priorJoins: this.store.joinsForGuild(guild.id).filter((j) => j.memberId === member.id),
    });
    const join: JoinRecord = {
      id: randomUUID(),
      guildId: guild.id,
      memberId: member.id,
      code: used?.code ?? null,
      inviterId,
      joinedAt,
      leftAt: null,
    };
    this.store.recordJoin(join);
    await this.notify(
      guild.id,
      joinEmbed({
        memberId: member.id,
        inviterId,
        code: join.code,
        stats: inviterId ? this.store.statsFor(guild.id, inviterId) : null,
        at: join.joinedAt,
        accountCreatedAt: member.user.createdTimestamp ?? null,
        cautions,
      }),
    );
  }

  // 📤 メンバー退出: 参加記録を閉じて通知する
  async handleMemberRemove(member: GuildMember | PartialGuildMember): Promise<void> {
    if (member.user?.bot) return;
    const at = Date.now();
    const closed = this.store.markLeft(member.guild.id, member.id, at);
    await this.notify(
      member.guild.id,
      leaveEmbed({
        memberId: member.id,
        inviterId: closed?.inviterId ?? null,
        joinedAt: closed?.joinedAt ?? null,
        at,
      }),
    );
  }

  // 🆕 招待リンクが作られたらスナップショットへ足し、通知する。
  // Bot 自身が作ったリンク（/invite create の代行生成）はコマンド側が
  // 持ち主つきで通知するため、ここでは通知しない（二重通知の防止）
  async handleInviteCreate(invite: Invite): Promise<void> {
    if (!invite.guild) return;
    const snapshot = this.store.snapshotFor(invite.guild.id);
    const entry = entryFromInvite(invite);
    snapshot.set(invite.code, entry);
    this.store.setSnapshot(invite.guild.id, snapshot);

    const notice = inviteCreatedNotice(entry, this.client.user?.id ?? null);
    if (!notice) return;
    await this.notify(
      invite.guild.id,
      inviteCreatedEmbed({
        userId: notice.creatorId,
        viaBot: false,
        code: invite.code,
        channelId: entry.channelId,
        guildId: invite.guild.id,
        channelName: entry.channelId
          ? ((this.client.channels.cache.get(entry.channelId) as { name?: string } | undefined)
              ?.name ?? null)
          : null,
        at: Date.now(),
      }),
    );
  }

  // 🗑️ 招待リンクが消されたらスナップショットと対応表から落とし、通知する
  async handleInviteDelete(invite: Invite): Promise<void> {
    if (!invite.guild) return;
    const snapshot = this.store.snapshotFor(invite.guild.id);
    const known = snapshot.get(invite.code);
    snapshot.delete(invite.code);
    this.store.setSnapshot(invite.guild.id, snapshot);
    this.store.removeLink(invite.code);
    // 📝 Bot 起動前からある等、把握していないリンクの削除は通知しない
    // （同期で消えた分の誤通知を防ぐ）
    if (!known) return;
    const channelId = invite.channelId ?? known.channelId;
    await this.notify(
      invite.guild.id,
      inviteDeletedEmbed({
        code: invite.code,
        channelId,
        guildId: invite.guild.id,
        channelName: channelId
          ? ((this.client.channels.cache.get(channelId) as { name?: string } | undefined)?.name ??
            null)
          : null,
        at: Date.now(),
      }),
    );
  }

  // 🎫 コマンドで新しいリンクを作ったときにスナップショットへ足し、
  // 持ち主つきで作成を通知する（Gateway の inviteCreate イベント側は
  // Bot 作成分を通知しないため、通知はここが担う）
  async registerCreatedInvite(invite: Invite, ownerId: string): Promise<void> {
    if (!invite.guild) return;
    const snapshot = this.store.snapshotFor(invite.guild.id);
    const entry = entryFromInvite(invite);
    snapshot.set(invite.code, entry);
    this.store.setSnapshot(invite.guild.id, snapshot);
    await this.notify(
      invite.guild.id,
      inviteCreatedEmbed({
        userId: ownerId,
        viaBot: true,
        code: invite.code,
        channelId: entry.channelId,
        guildId: invite.guild.id,
        channelName: entry.channelId
          ? ((this.client.channels.cache.get(entry.channelId) as { name?: string } | undefined)
              ?.name ?? null)
          : null,
        at: Date.now(),
      }),
    );
  }

  // 🔔 設定された通知先チャンネルへ Embed を送る（未設定なら何もしない）
  private async notify(guildId: string, embed: EmbedBuilder): Promise<void> {
    const channelId = this.store.settingsFor(guildId).logChannelId;
    if (!channelId) return;
    try {
      const channel = await this.client.channels.fetch(channelId);
      if (channel?.isSendable()) {
        await channel.send({ embeds: [embed] });
      } else {
        console.error(`通知先チャンネルへ送信できません (guild=${guildId}, channel=${channelId})`);
      }
    } catch (err) {
      console.error(`参加・退出通知の送信に失敗しました (guild=${guildId}):`, err);
    }
  }
}
