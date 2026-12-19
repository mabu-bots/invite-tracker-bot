// =====================
// 🧪 テスト: 状態ストア
// =====================
import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import type { JoinRecord } from "../src/domain/invites.js";
import { Store } from "../src/platform/store.js";

function makeJoin(
  id: string,
  memberId: string,
  inviterId: string | null = "u1",
  joinedAt = 1000,
): JoinRecord {
  return {
    id,
    guildId: "g1",
    memberId,
    code: "abc",
    inviterId,
    joinedAt,
    leftAt: null,
  };
}

function withStore(fn: (store: Store, path: string) => void): void {
  const dir = mkdtempSync(join(tmpdir(), "invite-tracker-store-"));
  try {
    fn(new Store(join(dir, "state.json")), join(dir, "state.json"));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test("リンクの登録・取得・削除ができる", () => {
  withStore((store) => {
    store.addLink({ code: "abc", guildId: "g1", ownerId: "u1", channelId: "c1", createdAt: 1 });
    assert.equal(store.linkForOwner("g1", "u1")?.code, "abc");
    assert.equal(store.linkByCode("abc")?.ownerId, "u1");
    assert.equal(store.linkForOwner("g1", "u2"), undefined);
    store.removeLink("abc");
    assert.equal(store.linkByCode("abc"), undefined);
  });
});

test("参加記録と退出のクローズができる", () => {
  withStore((store) => {
    store.recordJoin(makeJoin("j1", "m1", "u1", 1000));
    store.recordJoin(makeJoin("j2", "m1", "u1", 2000));
    const closed = store.markLeft("g1", "m1", 5000);
    // --------------------------------
    // 直近の参加記録（j2）が閉じられる
    // --------------------------------
    assert.equal(closed?.id, "j2");
    assert.equal(closed?.leftAt, 5000);
    assert.deepEqual(store.statsFor("g1", "u1"), { total: 2, active: 1, left: 1 });
    // -------------------------------
    // 記録が無いメンバーの退出は null
    // -------------------------------
    assert.equal(store.markLeft("g1", "nobody", 6000), null);
  });
});

test("スナップショットと通知先設定が保存・復元できる", () => {
  const dir = mkdtempSync(join(tmpdir(), "invite-tracker-store-"));
  try {
    const path = join(dir, "state.json");
    const store = new Store(path);
    store.setSnapshot(
      "g1",
      new Map([["abc", { code: "abc", uses: 7, inviterId: "bot", channelId: "c1" }]]),
    );
    store.setLogChannel("g1", "log1");

    const reopened = new Store(path);
    assert.equal(reopened.snapshotFor("g1").get("abc")?.uses, 7);
    assert.equal(reopened.settingsFor("g1").logChannelId, "log1");
    assert.equal(reopened.settingsFor("g2").logChannelId, null);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("壊れた状態ファイルは退避して空で起動する", () => {
  const dir = mkdtempSync(join(tmpdir(), "invite-tracker-store-"));
  try {
    const path = join(dir, "state.json");
    writeFileSync(path, "{broken json", "utf-8");
    const store = new Store(path);
    assert.deepEqual(store.data.joins, []);
    // ------------------------------------------------------------
    // 元ファイルは退避され、state.json はまだ存在しない（次の保存で作られる）
    // ------------------------------------------------------------
    const files = readdirSync(dir);
    assert.ok(files.some((f) => f.startsWith("state.json.corrupt-")));
    assert.equal(files.includes("state.json"), false);
    // --------------------------------
    // そのまま保存できることも確認する
    // --------------------------------
    store.setLogChannel("g1", "log1");
    assert.equal(new Store(path).settingsFor("g1").logChannelId, "log1");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
