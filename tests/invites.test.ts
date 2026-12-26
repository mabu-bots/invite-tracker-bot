// 🧪 テスト: 招待リンクの判定と集計
import assert from "node:assert/strict";
import test from "node:test";
import {
  assessJoinCautions,
  computeRanking,
  computeStats,
  findUsedInvite,
  latestJoinFor,
  inviteCreatedNotice,
  resolveInviterId,
  type InviteSnapshotEntry,
  type JoinRecord,
  type LinkRecord,
} from "../src/domain/invites.js";

function entry(code: string, uses: number, inviterId: string | null = "bot"): InviteSnapshotEntry {
  return { code, uses, inviterId, channelId: "c1" };
}

function snapshot(...entries: InviteSnapshotEntry[]): Map<string, InviteSnapshotEntry> {
  return new Map(entries.map((e) => [e.code, e]));
}

function join(
  memberId: string,
  inviterId: string | null,
  leftAt: number | null = null,
  guildId = "g1",
): JoinRecord {
  return {
    id: `j-${memberId}-${Math.random()}`,
    guildId,
    memberId,
    code: "abc",
    inviterId,
    joinedAt: 1000,
    leftAt,
  };
}

test("findUsedInvite: 使用回数が増えたリンクを返す", () => {
  const before = snapshot(entry("aaa", 3), entry("bbb", 1));
  const after = snapshot(entry("aaa", 3), entry("bbb", 2));
  assert.equal(findUsedInvite(before, after)?.code, "bbb");
});

test("findUsedInvite: 変化が無ければ null", () => {
  const before = snapshot(entry("aaa", 3));
  const after = snapshot(entry("aaa", 3));
  assert.equal(findUsedInvite(before, after), null);
});

test("findUsedInvite: 新規リンクが使われた場合も検出する", () => {
  const before = snapshot(entry("aaa", 3));
  const after = snapshot(entry("aaa", 3), entry("ccc", 1));
  assert.equal(findUsedInvite(before, after)?.code, "ccc");
});

test("findUsedInvite: 複数増えた場合は増加分が最大のものを返す", () => {
  const before = snapshot(entry("aaa", 0), entry("bbb", 0));
  const after = snapshot(entry("aaa", 1), entry("bbb", 3));
  assert.equal(findUsedInvite(before, after)?.code, "bbb");
});

test("resolveInviterId: 対応表にあるリンクは持ち主が招待者", () => {
  const links: LinkRecord[] = [
    { code: "abc", guildId: "g1", ownerId: "owner1", channelId: "c1", createdAt: 0 },
  ];
  assert.equal(resolveInviterId(entry("abc", 5, "bot"), links), "owner1");
});

test("resolveInviterId: 対応表に無いリンクは Discord 上の作成者", () => {
  assert.equal(resolveInviterId(entry("xyz", 5, "user9"), []), "user9");
  assert.equal(resolveInviterId(entry("xyz", 5, null), []), null);
});

test("inviteCreatedNotice: メンバー作成は通知対象、Bot 作成は対象外", () => {
  assert.deepEqual(inviteCreatedNotice(entry("aaa", 0, "user1"), "bot"), {
    creatorId: "user1",
  });
  // 🤖 Bot が /invite create で代行生成したリンクはコマンド側が通知する
  assert.equal(inviteCreatedNotice(entry("aaa", 0, "bot"), "bot"), null);
  // 📨 作成者不明なら通知しない
  assert.equal(inviteCreatedNotice(entry("aaa", 0, null), "bot"), null);
});

test("computeStats: 累計・在籍中・退出を分けて数える", () => {
  const joins = [
    join("m1", "u1"),
    join("m2", "u1"),
    join("m3", "u1", 2000),
    join("m4", "u2"),
    join("m5", "u1", null, "g2"),
  ];
  assert.deepEqual(computeStats(joins, "g1", "u1"), { total: 3, active: 2, left: 1 });
  assert.deepEqual(computeStats(joins, "g1", "nobody"), { total: 0, active: 0, left: 0 });
});

test("computeRanking: 在籍中の多い順、同数なら累計の多い順", () => {
  const joins = [
    join("m1", "u1"),
    join("m2", "u1", 2000),
    join("m3", "u1", 2000),
    join("m4", "u2"),
    join("m5", "u2"),
    join("m6", null),
  ];
  const ranking = computeRanking(joins, "g1");
  assert.deepEqual(
    ranking.map((r) => r.userId),
    ["u2", "u1"],
  );
  assert.equal(ranking[0]?.active, 2);
  assert.equal(ranking[1]?.total, 3);
});

test("computeRanking: limit で件数を絞る", () => {
  const joins = [join("m1", "u1"), join("m2", "u2"), join("m3", "u3")];
  assert.equal(computeRanking(joins, "g1", 2).length, 2);
});

test("latestJoinFor: 最新の参加記録を返し、無ければ null", () => {
  const old = { ...join("m1", "inv1"), joinedAt: 1000 };
  const newer = { ...join("m1", "inv2"), joinedAt: 2000 };
  const otherGuild = { ...join("m1", "inv3", null, "g2"), joinedAt: 3000 };
  assert.equal(latestJoinFor([old, newer, otherGuild], "g1", "m1")?.inviterId, "inv2");
  assert.equal(latestJoinFor([old], "g1", "nobody"), null);
});

// ⚠️ 注意表示（表示のみ・集計に影響しない）の判定
const DAY = 24 * 60 * 60 * 1000;

test("assessJoinCautions: 作成7日未満は新規アカウントとして日数付きで出す", () => {
  const joinedAt = 100 * DAY;
  assert.deepEqual(
    assessJoinCautions({
      memberId: "m1",
      inviterId: "u1",
      accountCreatedAt: joinedAt - 3 * DAY,
      joinedAt,
      priorJoins: [],
    }),
    [{ kind: "new_account", accountAgeDays: 3 }],
  );
  // 📌 ちょうど7日は対象外、作成日時不明・未来日時は材料にしない
  for (const accountCreatedAt of [joinedAt - 7 * DAY, null, joinedAt + DAY]) {
    assert.deepEqual(
      assessJoinCautions({
        memberId: "m1",
        inviterId: "u1",
        accountCreatedAt,
        joinedAt,
        priorJoins: [],
      }),
      [],
    );
  }
});

test("assessJoinCautions: 自己招待と再参加を根拠付きで出す", () => {
  const prior = { ...join("m1", "u9", 2000), joinedAt: 1000 };
  const older = { ...join("m1", "u8", 500), joinedAt: 100 };
  assert.deepEqual(
    assessJoinCautions({
      memberId: "m1",
      inviterId: "m1",
      accountCreatedAt: null,
      joinedAt: 100 * DAY,
      priorJoins: [older, prior],
    }),
    [{ kind: "self_invite" }, { kind: "rejoin", priorJoinedAt: 1000, priorLeftAt: 2000 }],
  );
});

test("assessJoinCautions: 通常参加は注意なしで、集計は従来どおり全件数える", () => {
  const joins = [join("m1", "m1"), join("m2", "u1")];
  assert.deepEqual(
    assessJoinCautions({
      memberId: "m2",
      inviterId: "u1",
      accountCreatedAt: 0,
      joinedAt: 100 * DAY,
      priorJoins: [],
    }),
    [],
  );
  // 📊 自己招待でも実績集計から除外しない（表示のみの方針）
  assert.deepEqual(computeStats(joins, "g1", "m1"), { total: 1, active: 1, left: 0 });
});
