// ===============================
// 🧪 テスト: プレゼンス・サイクル
// ===============================
import assert from "node:assert/strict";
import test from "node:test";
import {
  formatElapsedMinutes,
  nextPresenceSend,
  presenceCycleText,
  PRESENCE_SEND_LEAD_MS,
} from "../src/domain/presence-cycle.js";

test("formatElapsedMinutes: 分と時間の整形", () => {
  assert.equal(formatElapsedMinutes(0), "0分");
  assert.equal(formatElapsedMinutes(59_000), "0分");
  assert.equal(formatElapsedMinutes(60_000), "1分");
  assert.equal(formatElapsedMinutes(86 * 60_000), "1時間26分");
  assert.equal(formatElapsedMinutes(120 * 60_000), "2時間00分");
});

test("presenceCycleText: 位相で経過時間と現在時刻が切り替わる", () => {
  const start = Date.UTC(2026, 0, 1, 0, 0, 0);
  // -------------------------------------
  // Unix 分が偶数になるよう調整は下で確認
  // -------------------------------------
  const evenMinute = new Date(start);
  const phase = Math.floor(evenMinute.getTime() / 60_000) % 2;
  const text = presenceCycleText("Bot", start - 26 * 60_000, evenMinute);
  if (phase === 0) {
    assert.equal(text, "Bot | 起動して 26分");
  } else {
    assert.match(text, /^Bot \| 現在時刻 \d{2}:\d{2} JST$/);
  }
  const nextMinute = new Date(start + 60_000);
  const text2 = presenceCycleText("Bot", start - 26 * 60_000, nextMinute);
  assert.notEqual(text, text2);
});

test("nextPresenceSend: 境界の 200ms 前を返し、過ぎていたら翌分へ進める", () => {
  const boundary = 60_000 * 100;
  const { sendAt, boundary: b1 } = nextPresenceSend(boundary - 10_000);
  assert.equal(b1, boundary);
  assert.equal(sendAt, boundary - PRESENCE_SEND_LEAD_MS);

  const late = nextPresenceSend(boundary - 100);
  assert.equal(late.boundary, boundary + 60_000);
  assert.equal(late.sendAt, boundary + 60_000 - PRESENCE_SEND_LEAD_MS);
});
