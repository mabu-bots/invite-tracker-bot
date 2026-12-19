// ------------------------------------------------------------
// Presence cycle Discord adapter: applies domain/presence-cycle text.
// ------------------------------------------------------------
import { ActivityType, type Client } from "discord.js";
import { nextPresenceSend, presenceCycleText } from "../domain/presence-cycle.js";

let startedAtMs: number | null = null;
let timer: ReturnType<typeof setTimeout> | null = null;

// -------------------------------------------------
// 👀 現在のプレゼンス文字列（状態表示などの参照用）
// -------------------------------------------------
export function currentPresenceText(client: Client): string {
  const name = client.user?.username ?? "";
  return presenceCycleText(name, startedAtMs ?? Date.now(), new Date());
}

// -----------------------------
// 🎨 プレゼンスを実際に適用する
// -----------------------------
function applyPresence(client: Client, at: Date): void {
  if (!client.user || startedAtMs === null) return;
  const text = presenceCycleText(client.user.username, startedAtMs, at);
  try {
    client.user.setActivity(text, { type: ActivityType.Playing });
    console.log(`[presence-cycle] ${text}`);
  } catch (error) {
    console.error("[presence-cycle] presence update failed:", error);
  }
}

// ------------------------------------------------------------
// 🚀 サイクルを開始する。呼び出しのたびに現在の値を即時適用し、
// 境界タイマーは多重に起動しても1本だけが動く
// ------------------------------------------------------------
export function startPresenceCycle(client: Client): void {
  if (startedAtMs === null) startedAtMs = Date.now();
  applyPresence(client, new Date());
  if (timer !== null) return;
  const scheduleNext = (): void => {
    const { sendAt, boundary } = nextPresenceSend(Date.now());
    timer = setTimeout(
      () => {
        // ----------------------------------------------------------
        // 値は送信時刻ではなく境界時点のものを使う（先行送信のため）
        // ----------------------------------------------------------
        applyPresence(client, new Date(boundary));
        scheduleNext();
      },
      Math.max(0, sendAt - Date.now()),
    );
    timer.unref?.();
  };
  scheduleNext();
}
