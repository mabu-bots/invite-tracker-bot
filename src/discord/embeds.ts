// 🎨 通知・表示用 Embed の組み立て
// 📝 参加・退出の通知と、実績・ランキング表示の Embed を作る。
// メンションは Embed 内の <@ID> 記法で出す（Embed 内メンションは
// 通知を発火しないため、既定の allowedMentions 抑制と両立する）。
import { EmbedBuilder } from "discord.js";
import type {
  InviteStats,
  JoinCaution,
  JoinRecord,
  LinkRecord,
  RankingEntry,
} from "../domain/invites.js";

// 🤖 ⏰ Unix 秒への変換（Discord の相対時刻記法 <t:...> 用）
function unixSeconds(ms: number): number {
  return Math.floor(ms / 1000);
}

// 🔗 招待リンクの表示（コードと URL）
export function inviteUrl(code: string): string {
  return `https://discord.gg/${code}`;
}

// 🔒 ログ表示用のマスク（そのままでは参加に使えない形。先頭2文字だけ
// 残して運営が対象を照合できるようにする）
export function maskInviteCode(code: string): string {
  if (code.length <= 2) return "***";
  return `${code.slice(0, 2)}***`;
}

// 💬 チャンネル表示（平文名＋URLリンク。メンションは見られない人に
// 名前が伝わらないため使わない）
export function channelLabel(guildId: string, channelId: string, name?: string | null): string {
  const label = name ? `#${name.replace(/[\[\]()<>`]/g, "")}` : "チャンネル";
  return `[${label}](https://discord.com/channels/${guildId}/${channelId})`;
}

// 🔗 招待リンク作成の通知。誰が・どのリンクを・どこ宛てに作ったか
export function inviteCreatedEmbed(args: {
  userId: string;
  // 🤖 /invite create で Bot が代行生成したリンクなら true
  viaBot: boolean;
  code: string;
  channelId: string | null;
  // 💬 招待先の平文表示用（サーバーIDとチャンネル名）
  guildId?: string;
  channelName?: string | null;
  at: number;
}): EmbedBuilder {
  return new EmbedBuilder()
    .setColor(0x5865f2)
    .setTitle("🔗 招待リンクが作成されました")
    .addFields(
      {
        name: "作成者",
        value: args.viaBot ? `<@${args.userId}>（/invite create で生成）` : `<@${args.userId}>`,
        inline: true,
      },
      {
        // 🔒 ログへはコード全文を出さない（見た人がそのまま参加できてしまう）
        name: "招待コード",
        value: `\`${maskInviteCode(args.code)}\``,
        inline: true,
      },
      {
        name: "招待先",
        value:
          args.channelId && args.guildId
            ? channelLabel(args.guildId, args.channelId, args.channelName)
            : "不明",
        inline: true,
      },
    )
    .setTimestamp(new Date(args.at));
}

// ⚠️ 注意表示1件の文面。断定せず、運営が確認できる根拠を併記する
function cautionLine(caution: JoinCaution): string {
  switch (caution.kind) {
    case "new_account":
      return `🆕 アカウント作成から ${caution.accountAgeDays} 日です`;
    case "self_invite":
      return "🪞 自分の招待リンクで参加しています";
    case "rejoin": {
      const left =
        caution.priorLeftAt !== null
          ? `、前回の退出 <t:${unixSeconds(caution.priorLeftAt)}:R>`
          : "、前回の退出記録なし";
      return `🔁 以前に参加記録があります（前回の参加 <t:${unixSeconds(caution.priorJoinedAt)}:R>${left}）`;
    }
  }
}

// 📥 参加通知。誰が・誰の招待で・どのリンクから来たかを知らせる。
// アカウント作成日時と注意表示（あれば）は運営の確認材料として添える
export function joinEmbed(args: {
  memberId: string;
  inviterId: string | null;
  code: string | null;
  stats: InviteStats | null;
  at: number;
  // 📅 アカウント作成時刻（ms）。不明なら null で欄を出さない
  accountCreatedAt?: number | null;
  // ⚠️ 注意表示の材料。空・未指定なら欄を出さない
  cautions?: readonly JoinCaution[];
}): EmbedBuilder {
  const embed = new EmbedBuilder()
    .setColor(0x57f287)
    .setTitle("📥 メンバーが参加しました")
    .addFields(
      { name: "メンバー", value: `<@${args.memberId}>`, inline: true },
      {
        name: "招待者",
        value: args.inviterId ? `<@${args.inviterId}>` : "不明",
        inline: true,
      },
      {
        name: "招待コード",
        value: args.code ? `\`${maskInviteCode(args.code)}\`` : "不明（判定できませんでした）",
        inline: true,
      },
    )
    .setTimestamp(new Date(args.at));
  if (args.accountCreatedAt != null) {
    embed.addFields({
      name: "アカウント作成日時",
      value: `<t:${unixSeconds(args.accountCreatedAt)}:F>（<t:${unixSeconds(args.accountCreatedAt)}:R>）`,
      inline: true,
    });
  }
  if (args.cautions && args.cautions.length > 0) {
    embed.addFields({
      name: "⚠️ 確認の目安",
      value:
        args.cautions.map(cautionLine).join("\n") +
        "\n※ 不正とは限りません。運営確認用の目安です（実績集計には影響しません）。",
    });
  }
  if (args.inviterId && args.stats) {
    embed.addFields({
      name: "招待者の実績",
      value: `累計 ${args.stats.total} 人 / 在籍中 ${args.stats.active} 人 / 退出 ${args.stats.left} 人`,
    });
  }
  return embed;
}

// 📤 退出通知。誰の招待で来たメンバーかもあわせて知らせる
export function leaveEmbed(args: {
  memberId: string;
  inviterId: string | null;
  joinedAt: number | null;
  at: number;
}): EmbedBuilder {
  const embed = new EmbedBuilder()
    .setColor(0xed4245)
    .setTitle("📤 メンバーが退出しました")
    .addFields(
      { name: "メンバー", value: `<@${args.memberId}>`, inline: true },
      {
        name: "招待者",
        value: args.inviterId ? `<@${args.inviterId}>` : "不明",
        inline: true,
      },
    )
    .setTimestamp(new Date(args.at));
  if (args.joinedAt !== null) {
    embed.addFields({
      name: "参加した日時",
      value: `<t:${unixSeconds(args.joinedAt)}:F>（<t:${unixSeconds(args.joinedAt)}:R>）`,
    });
  }
  return embed;
}

// 📊 個人の招待実績と、自分の招待リンクの表示
export function statsEmbed(args: {
  userId: string;
  stats: InviteStats;
  link: LinkRecord | null;
}): EmbedBuilder {
  const embed = new EmbedBuilder()
    .setColor(0x5865f2)
    .setTitle("📊 招待の実績")
    .addFields(
      { name: "メンバー", value: `<@${args.userId}>`, inline: true },
      { name: "累計", value: `${args.stats.total} 人`, inline: true },
      { name: "在籍中", value: `${args.stats.active} 人`, inline: true },
      { name: "退出", value: `${args.stats.left} 人`, inline: true },
    );
  if (args.link) {
    embed.addFields({
      name: "専用招待リンク",
      value: `[${args.link.code}](${inviteUrl(args.link.code)})`,
    });
  }
  return embed;
}

// 🏆 招待ランキングの表示
export function rankingEmbed(entries: readonly RankingEntry[]): EmbedBuilder {
  const embed = new EmbedBuilder().setColor(0xfee75c).setTitle("🏆 招待ランキング");
  if (entries.length === 0) {
    embed.setDescription("まだ招待の記録がありません。");
    return embed;
  }
  const lines = entries.map(
    (entry, i) =>
      `${i + 1}. <@${entry.userId}> — 在籍中 ${entry.active} 人（累計 ${entry.total} 人 / 退出 ${entry.left} 人）`,
  );
  embed.setDescription(lines.join("\n"));
  return embed;
}

// 🕘 最近の招待経由参加の一覧（管理者向け）
export function recentEmbed(joins: readonly JoinRecord[]): EmbedBuilder {
  const embed = new EmbedBuilder().setColor(0x5865f2).setTitle("🕘 最近の参加記録");
  if (joins.length === 0) {
    embed.setDescription("まだ参加の記録がありません。");
    return embed;
  }
  const lines = joins.map((join) => {
    const inviter = join.inviterId ? `<@${join.inviterId}>` : "不明";
    const code = join.code ?? "不明";
    const left = join.leftAt !== null ? "（退出済み）" : "";
    return `<t:${unixSeconds(join.joinedAt)}:R> <@${join.memberId}> ← ${inviter}（${code}）${left}`;
  });
  embed.setDescription(lines.join("\n"));
  return embed;
}

// 🔎 招待者照会の表示（管理者向け・本人だけに見える応答で使う）
export function inviterEmbed(args: { memberId: string; join: JoinRecord | null }): EmbedBuilder {
  const embed = new EmbedBuilder().setColor(0x5865f2).setTitle("🔎 招待者の照会");
  if (!args.join) {
    embed.setDescription(
      `<@${args.memberId}> の参加記録がありません（Bot の記録開始前の参加、または保持期間を過ぎて削除された可能性があります）。`,
    );
    return embed;
  }
  const join = args.join;
  embed.addFields(
    { name: "メンバー", value: `<@${args.memberId}>`, inline: true },
    {
      name: "招待者",
      value: join.inviterId ? `<@${join.inviterId}>` : "不明（判定できませんでした）",
      inline: true,
    },
    {
      name: "招待リンク",
      value: join.code ? `[${join.code}](${inviteUrl(join.code)})` : "不明",
      inline: true,
    },
    {
      name: "参加した日時",
      value: `<t:${unixSeconds(join.joinedAt)}:F>（<t:${unixSeconds(join.joinedAt)}:R>）`,
    },
    {
      name: "現在の状態",
      value:
        join.leftAt !== null
          ? `退出済み（<t:${unixSeconds(join.leftAt)}:R>）`
          : "在籍中（退出の記録なし）",
    },
  );
  return embed;
}

// 🗑️ 招待リンク削除の通知（手動削除のほか、使用上限到達・期限切れでも
// 発火するため、その旨を添える。コードはマスク表示）
export function inviteDeletedEmbed(args: {
  code: string;
  channelId: string | null;
  guildId?: string;
  channelName?: string | null;
  at: number;
}): EmbedBuilder {
  return new EmbedBuilder()
    .setColor(0x95a5a6)
    .setTitle("🗑️ 招待リンクが削除されました")
    .addFields(
      {
        name: "招待コード",
        value: `\`${maskInviteCode(args.code)}\``,
        inline: true,
      },
      {
        name: "招待先",
        value:
          args.channelId && args.guildId
            ? channelLabel(args.guildId, args.channelId, args.channelName)
            : "不明",
        inline: true,
      },
      {
        name: "備考",
        value: "手動削除のほか、使用上限到達・期限切れでもこの通知が出ます。",
      },
    )
    .setTimestamp(new Date(args.at));
}
