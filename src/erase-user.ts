// ------------------------------------------------------------
// Erase one user's stored records for one guild (personal-data deletion).
// Usage (stop the bot first so it does not overwrite the state file):
// npm run build && npm run erase-user -- <guildId> <userId>
// Uses STATE_PATH from the environment (default data/state.json).
// No Discord connection is made.
// ------------------------------------------------------------
import { Store } from "./platform/store.js";

const [guildId, userId] = process.argv.slice(2);
if (!guildId || !userId || !/^\d{17,20}$/.test(guildId) || !/^\d{17,20}$/.test(userId)) {
  console.error("使い方: npm run erase-user -- <guildId> <userId>  (どちらも17〜20桁の数字)");
  process.exit(1);
}
const statePath = process.env.STATE_PATH?.trim() || "data/state.json";
const store = new Store(statePath);
const removed = store.eraseUser(guildId, userId);
console.log(
  `削除しました: 参加記録 ${removed.joins} 件 / 専用リンク対応表 ${removed.links} 件 (${statePath})`,
);
console.log(
  "注意: Discord 上の招待リンク自体は削除されません。必要ならサーバー設定から破棄してください。",
);
