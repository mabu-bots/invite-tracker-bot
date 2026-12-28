// 🧪 テスト: コマンド登録（複数ギルド・未参加ギルドでの失敗）
import assert from "node:assert/strict";
import { test } from "node:test";
import { registerCommands } from "../src/discord/register-commands.js";

function silentLogger(): { info: () => void; warn: () => void } {
  return { info: () => undefined, warn: () => undefined };
}

test("指定した各ギルドへ登録する", async () => {
  const put: string[] = [];
  const result = await registerCommands(
    ["111111111111111111", "222222222222222222"],
    {
      putGuildCommands: async (guildId) => {
        put.push(guildId);
      },
      putGlobalCommands: async () => {
        throw new Error("グローバル登録は呼ばれないはず");
      },
    },
    silentLogger(),
  );
  assert.deepEqual(put, ["111111111111111111", "222222222222222222"]);
  assert.deepEqual(result.registeredGuildIds, put);
  assert.deepEqual(result.failedGuildIds, []);
});

test("未参加ギルドへの登録失敗で止まらず、残りのギルドへ登録する", async () => {
  const put: string[] = [];
  const warnings: string[] = [];
  const result = await registerCommands(
    ["111111111111111111", "222222222222222222", "333333333333333333"],
    {
      putGuildCommands: async (guildId) => {
        if (guildId === "222222222222222222") throw new Error("Missing Access");
        put.push(guildId);
      },
      putGlobalCommands: async () => undefined,
    },
    { info: () => undefined, warn: (message) => warnings.push(message) },
  );
  assert.deepEqual(put, ["111111111111111111", "333333333333333333"]);
  assert.deepEqual(result.failedGuildIds, ["222222222222222222"]);
  assert.equal(warnings.length, 1);
});

test("ギルド未指定ならグローバル登録し、失敗は呼び出し側へ投げる", async () => {
  let globalPut = 0;
  const result = await registerCommands(
    [],
    {
      putGuildCommands: async () => undefined,
      putGlobalCommands: async () => {
        globalPut += 1;
      },
    },
    silentLogger(),
  );
  assert.equal(globalPut, 1);
  assert.deepEqual(result, { registeredGuildIds: [], failedGuildIds: [] });
  await assert.rejects(
    registerCommands(
      [],
      {
        putGuildCommands: async () => undefined,
        putGlobalCommands: async () => {
          throw new Error("global failed");
        },
      },
      silentLogger(),
    ),
    /global failed/,
  );
});
