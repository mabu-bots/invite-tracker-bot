// ------------------------------------------------------------
// Structured-ish logger with LOG_LEVEL filtering (platform layer, no discord.js).
// ------------------------------------------------------------
export type LogLevel = "debug" | "info" | "warn" | "error";
const ORDER: Record<LogLevel, number> = { debug: 10, info: 20, warn: 30, error: 40 };
export function parseLogLevel(value: string | undefined): LogLevel {
  const v = (value ?? "info").trim().toLowerCase();
  if (v === "debug" || v === "info" || v === "warn" || v === "error") return v;
  throw new Error(`LOG_LEVEL が不正です: "${value}" (debug/info/warn/error のいずれか)`);
}
export interface Logger {
  debug(msg: string, meta?: unknown): void;
  info(msg: string, meta?: unknown): void;
  warn(msg: string, meta?: unknown): void;
  error(msg: string, meta?: unknown): void;
}
export function createLogger(level: LogLevel = "info"): Logger {
  const emit = (lv: LogLevel, msg: string, meta?: unknown) => {
    if (ORDER[lv] < ORDER[level]) return;
    const line = `${new Date().toISOString()} [${lv}] ${msg}`;
    const out = lv === "error" || lv === "warn" ? console.error : console.log;
    if (meta === undefined) out(line);
    else out(line, meta);
  };
  return {
    debug: (m, x) => emit("debug", m, x),
    info: (m, x) => emit("info", m, x),
    warn: (m, x) => emit("warn", m, x),
    error: (m, x) => emit("error", m, x),
  };
}
