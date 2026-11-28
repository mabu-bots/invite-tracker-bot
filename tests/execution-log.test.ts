// ==========================================
// 🧪 テスト: コマンド実行ログ
// ==========================================
import assert from "node:assert/strict";
import test from "node:test";
import { formatExecutionLog, summarizeError } from "../src/execution-log.js";

test("formatExecutionLog: 成功時は result=ok で整形する", () => {
  const line = formatExecutionLog(
    {
      cmd: "invite",
      route: "slash",
      guildId: "g1",
      channelId: "c1",
      userId: "u1",
      ok: true,
    },
    new Date("2026-11-28T00:00:00.000Z"),
  );
  assert.equal(
    line,
    "[exec] 2026-11-28T00:00:00.000Z cmd=invite route=slash guild=g1 channel=c1 user=u1 result=ok",
  );
});

test("formatExecutionLog: 失敗時は error の要点が付く", () => {
  const line = formatExecutionLog({
    cmd: "invite",
    route: "slash",
    guildId: null,
    channelId: null,
    userId: "u1",
    ok: false,
    error: new Error("boom"),
  });
  assert.match(line, /result=error error="Error: boom"$/);
  assert.match(line, /guild=- channel=-/);
});

test("summarizeError: 改行を潰して1行化する", () => {
  assert.equal(summarizeError(new Error("a\nb  c")), "Error: a b c");
});
