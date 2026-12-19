// ------------------------------------------------
// Graceful shutdown registration (platform layer).
// ------------------------------------------------
export function onShutdown(handler: () => void | Promise<void>): void {
  let done = false;
  const run = (signal: string) => {
    if (done) return;
    done = true;
    console.log(`[shutdown] ${signal} を受信しました。終了します。`);
    void Promise.resolve(handler()).finally(() => process.exit(0));
  };
  process.once("SIGINT", () => run("SIGINT"));
  process.once("SIGTERM", () => run("SIGTERM"));
}
export function installUnhandledHandlers(): void {
  process.on("unhandledRejection", (reason) => {
    console.error("未処理の Promise rejection を検知しました:", reason);
  });
  process.on("uncaughtException", (error) => {
    console.error("未処理の例外を検知しました:", error);
  });
}
