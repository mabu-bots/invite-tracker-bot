import assert from "node:assert/strict";
import { test } from "node:test";
import { loadConfig } from "../src/config/config.js";

const BASE = {
  DISCORD_TOKEN: "dummy",
  CLIENT_ID: "111111111111111111",
  GUILD_MEMBERS_INTENT: "on",
};

test("既定値: state.json / 保持上限5000 / 期間削除なし", () => {
  const c = loadConfig({ ...BASE });
  assert.equal(c.statePath, "data/state.json");
  assert.equal(c.joinRecordMax, 5000);
  assert.equal(c.joinRecordRetentionDays, null);
  assert.equal(c.guildId, null);
});

test("保持上限・保持日数を env で上書きできる", () => {
  const c = loadConfig({ ...BASE, JOIN_RECORD_MAX: "100", JOIN_RECORD_RETENTION_DAYS: "90" });
  assert.equal(c.joinRecordMax, 100);
  assert.equal(c.joinRecordRetentionDays, 90);
});

test("特権インテントは明示 opt-in が必須", () => {
  const { GUILD_MEMBERS_INTENT: _omit, ...rest } = BASE;
  assert.throws(() => loadConfig(rest), /GUILD_MEMBERS_INTENT=on/);
  assert.throws(
    () => loadConfig({ ...BASE, GUILD_MEMBERS_INTENT: "off" }),
    /GUILD_MEMBERS_INTENT=on/,
  );
});

test("トークン・CLIENT_ID 欠落と形式不正、未知キーを検出する", () => {
  assert.throws(
    () => loadConfig({ CLIENT_ID: BASE.CLIENT_ID, GUILD_MEMBERS_INTENT: "on" }),
    /DISCORD_TOKEN/,
  );
  assert.throws(() => loadConfig({ ...BASE, CLIENT_ID: "abc" }), /CLIENT_ID/);
  assert.throws(() => loadConfig({ ...BASE, JOIN_RECORD_MX: "1" }), /未知の環境変数/);
});

test("不正な保持値・LOG_LEVEL を弾く", () => {
  assert.throws(() => loadConfig({ ...BASE, JOIN_RECORD_RETENTION_DAYS: "-1" }), /正の整数/);
  assert.throws(() => loadConfig({ ...BASE, LOG_LEVEL: "verbose" }), /LOG_LEVEL/);
});

// 🧪 複数ギルド登録先の解析（GUILD_ID 後方互換・GUILD_IDS 併用）
test("GUILD_ID 単一指定は従来どおり1件になる", () => {
  const c = loadConfig({ ...BASE, GUILD_ID: "111111111111111111" });
  assert.deepEqual(c.guildIds, ["111111111111111111"]);
  assert.equal(c.guildId, "111111111111111111");
});

test("GUILD_IDS カンマ区切りで複数指定でき、空白と空要素を無視する", () => {
  const c = loadConfig({
    ...BASE,
    GUILD_IDS: "111111111111111111, 222222222222222222,,333333333333333333,",
  });
  assert.deepEqual(c.guildIds, ["111111111111111111", "222222222222222222", "333333333333333333"]);
  assert.equal(c.guildId, "111111111111111111");
});

test("GUILD_ID と GUILD_IDS を併用でき、重複は除かれる", () => {
  const c = loadConfig({
    ...BASE,
    GUILD_ID: "111111111111111111",
    GUILD_IDS: "222222222222222222,111111111111111111,222222222222222222",
  });
  assert.deepEqual(c.guildIds, ["111111111111111111", "222222222222222222"]);
});

test("どちらも未指定・空なら空一覧（グローバル登録）になる", () => {
  assert.deepEqual(loadConfig({ ...BASE }).guildIds, []);
  assert.deepEqual(loadConfig({ ...BASE, GUILD_ID: " ", GUILD_IDS: " , " }).guildIds, []);
  assert.equal(loadConfig({ ...BASE }).guildId, null);
});

test("不正なギルド ID は GUILD_ID / GUILD_IDS とも弾く", () => {
  assert.throws(() => loadConfig({ ...BASE, GUILD_ID: "abc" }), /GUILD_ID は/);
  assert.throws(() => loadConfig({ ...BASE, GUILD_IDS: "111111111111111111,abc" }), /GUILD_IDS は/);
});
