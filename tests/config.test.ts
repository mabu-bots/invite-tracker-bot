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
