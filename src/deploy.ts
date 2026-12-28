// 📌 コマンド登録のみ行う（npm run deploy）。通常は不要で、
// Bot が起動時に登録する
import { REST, Routes } from "discord.js";
import { commandData } from "./discord/commands.js";
import { registerCommands } from "./discord/register-commands.js";
import { loadConfig } from "./config/config.js";

try {
  const config = loadConfig();
  const rest = new REST({ version: "10" }).setToken(config.token);
  const result = await registerCommands(
    config.guildIds,
    {
      putGuildCommands: async (guildId) => {
        await rest.put(Routes.applicationGuildCommands(config.clientId, guildId), {
          body: commandData,
        });
      },
      putGlobalCommands: async () => {
        await rest.put(Routes.applicationCommands(config.clientId), { body: commandData });
      },
    },
    {
      info: (message) => console.log(message),
      error: (message, error) => console.error(message, error),
    },
  );
  // ⚠️ 手動実行では、登録できなかったギルドがあれば失敗として知らせる
  if (result.failedGuildIds.length > 0) {
    console.error(`登録できなかったギルド: ${result.failedGuildIds.join(", ")}`);
    process.exit(1);
  }
} catch (e) {
  console.error(`コマンド登録に失敗しました: ${e instanceof Error ? e.message : String(e)}`);
  process.exit(1);
}
