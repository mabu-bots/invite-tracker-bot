// 📤 スラッシュコマンドの登録処理
// 💡 Bot がまだ参加していないギルドへの登録は Discord API に
// 拒否されるため、ギルド別登録の失敗で Bot 全体を落とさない。
// 失敗したギルドは、招待されて参加した時点（guildCreate）で
// 登録し直す。グローバル登録の失敗は従来どおり呼び出し側へ投げる

// 🧩 登録の実行手段（テストで差し替えられる形）
export interface CommandRegistrar {
  putGuildCommands: (guildId: string) => Promise<void>;
  putGlobalCommands: () => Promise<void>;
}

// 🧩 登録結果の記録先
export interface RegisterCommandsLogger {
  info: (message: string) => void;
  error: (message: string, error: unknown) => void;
}

// 📌 登録結果（成功・失敗したギルド一覧）
export interface RegisterCommandsResult {
  registeredGuildIds: string[];
  failedGuildIds: string[];
}

// 📤 指定ギルド一覧へ登録する。空ならグローバル登録する
export async function registerCommands(
  guildIds: readonly string[],
  registrar: CommandRegistrar,
  logger: RegisterCommandsLogger,
): Promise<RegisterCommandsResult> {
  if (guildIds.length === 0) {
    await registrar.putGlobalCommands();
    logger.info("コマンドをグローバルに登録しました");
    return { registeredGuildIds: [], failedGuildIds: [] };
  }
  const registeredGuildIds: string[] = [];
  const failedGuildIds: string[] = [];
  for (const guildId of guildIds) {
    try {
      await registrar.putGuildCommands(guildId);
      registeredGuildIds.push(guildId);
      logger.info(`コマンドをギルド ${guildId} に登録しました`);
    } catch (err) {
      // ⚠️ 未参加ギルド等への登録失敗で起動を止めない
      failedGuildIds.push(guildId);
      logger.error(
        `コマンドをギルド ${guildId} に登録できませんでした（未参加の可能性。参加時に再登録します）:`,
        err,
      );
    }
  }
  return { registeredGuildIds, failedGuildIds };
}
