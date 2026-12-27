// 🧪 テスト: 参加通知 Embed の注意表示
import assert from "node:assert/strict";
import test from "node:test";
import { joinEmbed } from "../src/discord/embeds.js";

test("joinEmbed: アカウント作成日時と注意表示を根拠付きで添える", () => {
  const embed = joinEmbed({
    memberId: "m1",
    inviterId: "m1",
    code: "abc",
    stats: { total: 1, active: 1, left: 0 },
    at: 100_000_000_000,
    accountCreatedAt: 99_000_000_000,
    cautions: [
      { kind: "new_account", accountAgeDays: 3 },
      { kind: "self_invite" },
      { kind: "rejoin", priorJoinedAt: 1_000_000, priorLeftAt: 2_000_000 },
    ],
  }).toJSON();
  const fields = embed.fields ?? [];
  assert.ok(fields.some((f) => f.name === "アカウント作成日時"));
  const caution = fields.find((f) => f.name.includes("確認の目安"));
  assert.ok(caution);
  assert.match(caution.value, /アカウント作成から 3 日/);
  assert.match(caution.value, /自分の招待リンク/);
  assert.match(caution.value, /以前に参加記録/);
  // 📝 断定しない文面と、集計に影響しない旨を明記する
  assert.match(caution.value, /不正とは限りません/);
  assert.match(caution.value, /実績集計には影響しません/);
});

test("joinEmbed: 材料が無ければ作成日時・注意表示の欄を出さない", () => {
  const embed = joinEmbed({
    memberId: "m1",
    inviterId: "u1",
    code: "abc",
    stats: null,
    at: 100_000_000_000,
  }).toJSON();
  const names = (embed.fields ?? []).map((f) => f.name);
  assert.ok(!names.includes("アカウント作成日時"));
  assert.ok(!names.some((n) => n.includes("確認の目安")));
});

test("joinEmbed: 招待コードはマスク表示で全文を出さない", () => {
  const embed = joinEmbed({
    memberId: "m1",
    inviterId: "u1",
    code: "abcdef",
    stats: null,
    at: 100_000_000_000,
  }).toJSON();
  const text = JSON.stringify(embed);
  assert.match(text, /ab\*\*\*/);
  assert.doesNotMatch(text, /abcdef/);
  assert.doesNotMatch(text, /discord\.gg/);
});
