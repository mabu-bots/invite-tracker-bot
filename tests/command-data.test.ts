// ===========================
// 🧪 テスト: コマンド定義の形
// ===========================
import assert from "node:assert/strict";
import test from "node:test";
import { commandData } from "../src/discord/commands.js";

test("コマンドは invite 1件で、サブコマンド7件を持つ", () => {
  assert.equal(commandData.length, 1);
  const invite = commandData[0] as unknown as {
    name: string;
    options: { name: string; type: number }[];
  };
  assert.equal(invite.name, "invite");
  const subNames = invite.options.map((o) => o.name);
  assert.deepEqual(subNames, ["create", "stats", "ranking", "recent", "log", "logoff", "panel"]);
  // ---------------------------------------
  // サブコマンドの type は 1（SUB_COMMAND）
  // ---------------------------------------
  assert.ok(invite.options.every((o) => o.type === 1));
});
