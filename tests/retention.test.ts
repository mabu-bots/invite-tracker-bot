import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import type { JoinRecord } from "../src/domain/invites.js";
import { Store } from "../src/platform/store.js";

function joinRec(
  id: string,
  memberId: string,
  inviterId: string | null,
  joinedAt: number,
): JoinRecord {
  return {
    id,
    guildId: "111111111111111111",
    memberId,
    code: "abc",
    inviterId,
    joinedAt,
    leftAt: null,
  };
}

function tmpStore(options = {}): { store: Store; cleanup: () => void } {
  const dir = mkdtempSync(join(tmpdir(), "invite-retention-"));
  return {
    store: new Store(join(dir, "state.json"), options),
    cleanup: () => rmSync(dir, { recursive: true, force: true }),
  };
}

test("保持日数を過ぎた参加記録は保存時に削除される", () => {
  const now = Date.parse("2026-12-12T00:00:00Z");
  const day = 24 * 60 * 60 * 1000;
  const { store, cleanup } = tmpStore({ joinRecordRetentionDays: 30, now: () => now });
  try {
    store.recordJoin(joinRec("1", "222222222222222222", null, now - 31 * day));
    store.recordJoin(joinRec("2", "333333333333333333", null, now - 1 * day));
    assert.deepEqual(
      store.data.joins.map((j) => j.id),
      ["2"],
    );
  } finally {
    cleanup();
  }
});

test("保持上限を env 相当のオプションで下げられる", () => {
  const { store, cleanup } = tmpStore({ joinRecordMax: 2 });
  try {
    for (let i = 0; i < 4; i++) {
      store.recordJoin(joinRec(String(i), "222222222222222222", null, 1000 + i));
    }
    assert.equal(store.data.joins.length, 2);
  } finally {
    cleanup();
  }
});

test("eraseUser は本人の参加・招待者としての記録・専用リンクを消す", () => {
  const { store, cleanup } = tmpStore();
  try {
    const guild = "111111111111111111";
    const user = "222222222222222222";
    store.recordJoin(joinRec("1", user, "333333333333333333", 1000));
    store.recordJoin(joinRec("2", "444444444444444444", user, 2000));
    store.recordJoin(joinRec("3", "555555555555555555", "333333333333333333", 3000));
    store.addLink({
      code: "xyz",
      guildId: guild,
      ownerId: user,
      channelId: "666666666666666666",
      createdAt: 1000,
    });
    const removed = store.eraseUser(guild, user);
    assert.deepEqual(removed, { joins: 2, links: 1 });
    assert.deepEqual(
      store.data.joins.map((j) => j.id),
      ["3"],
    );
    assert.equal(store.data.links.length, 0);
  } finally {
    cleanup();
  }
});

// 🧪 ギルド別上限: 他ギルドの記録で本番側が押し出されないこと
test("保持上限はギルドごとに効き、他ギルドの記録を押し出さない", () => {
  const { store, cleanup } = tmpStore({ joinRecordMax: 2 });
  try {
    const guildA = "111111111111111111";
    const guildB = "222222222222222222";
    const rec = (id: string, guildId: string, joinedAt: number, leftAt: number | null = null) => ({
      id,
      guildId,
      memberId: "333333333333333333",
      code: "abc",
      inviterId: null,
      joinedAt,
      leftAt,
    });
    store.recordJoin(rec("a1", guildA, 1000));
    store.recordJoin(rec("a2", guildA, 2000));
    // 💡 ギルドBで上限を超えても、ギルドAの2件は残る
    store.recordJoin(rec("b1", guildB, 3000));
    store.recordJoin(rec("b2", guildB, 4000));
    store.recordJoin(rec("b3", guildB, 5000));
    assert.deepEqual(store.data.joins.map((j) => j.id).sort(), ["a1", "a2", "b2", "b3"]);
    // 💡 ギルドAで超えた分は、退出済みの古い記録から間引かれる
    store.recordJoin(rec("a3", guildA, 6000));
    assert.deepEqual(
      store.joinsForGuild(guildA).map((j) => j.id),
      ["a2", "a3"],
    );
    store.recordJoin(rec("a4", guildA, 7000, 8000));
    store.recordJoin(rec("a5", guildA, 9000));
    // 💡 退出済み a4 は在籍中の a3 より新しいが、先に間引かれる
    assert.deepEqual(
      store.joinsForGuild(guildA).map((j) => j.id),
      ["a3", "a5"],
    );
  } finally {
    cleanup();
  }
});
