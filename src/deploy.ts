// 📌 Command registration only (npm run deploy). Normally unnecessary:
// the bot registers commands on startup.
import { REST, Routes } from "discord.js";
import { commandData } from "./discord/commands.js";
import { loadConfig } from "./config/config.js";

try {
  const config = loadConfig();
  const rest = new REST({ version: "10" }).setToken(config.token);
  if (config.guildIds.length > 0) {
    // 📤 指定された各ギルドへ即時登録する
    for (const guildId of config.guildIds) {
      await rest.put(Routes.applicationGuildCommands(config.clientId, guildId), {
        body: commandData,
      });
      console.log(`コマンドをギルド ${guildId} に登録しました`);
    }
  } else {
    await rest.put(Routes.applicationCommands(config.clientId), { body: commandData });
    console.log("コマンドをグローバルに登録しました");
  }
} catch (e) {
  console.error(`コマンド登録に失敗しました: ${e instanceof Error ? e.message : String(e)}`);
  process.exit(1);
}
