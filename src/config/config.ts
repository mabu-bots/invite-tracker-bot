// ------------------------------------------------------------
// Environment configuration: parsing, validation, typo detection.
// .env is loaded by node --env-file-if-exists=.env (npm start / npm run deploy).
// ------------------------------------------------------------
export type LogLevelName = "debug" | "info" | "warn" | "error";

export interface Config {
  token: string;
  clientId: string;
  // ------------------------------------------------------------
  // Guild-scoped command registration when set; global otherwise.
  // ------------------------------------------------------------
  guildId: string | null;
  statePath: string;
  logLevel: LogLevelName;
  // ------------------------------------------------------------
  // Explicit opt-in for the privileged Server Members intent, which this bot
  // needs to observe joins/leaves. Must be "on", and the intent must also be
  // enabled in the Discord Developer Portal.
  // ------------------------------------------------------------
  guildMembersIntent: boolean;
  // ---------------------------------------------------------
  // Max join records kept (oldest left records pruned first).
  // ---------------------------------------------------------
  joinRecordMax: number;
  // ------------------------------------------------------------
  // Drop join records older than this many days; null = keep (cap only).
  // ------------------------------------------------------------
  joinRecordRetentionDays: number | null;
}

export const KNOWN_ENV_KEYS = [
  "DISCORD_TOKEN",
  "CLIENT_ID",
  "GUILD_ID",
  "STATE_PATH",
  "LOG_LEVEL",
  "GUILD_MEMBERS_INTENT",
  "JOIN_RECORD_MAX",
  "JOIN_RECORD_RETENTION_DAYS",
] as const;

const SNOWFLAKE = /^\d{17,20}$/;

function checkUnknownKeys(env: NodeJS.ProcessEnv): void {
  const known = new Set<string>(KNOWN_ENV_KEYS);
  const unknown = Object.keys(env).filter(
    (k) => /^(DISCORD|CLIENT|GUILD|STATE|LOG|JOIN)_/.test(k) && !known.has(k),
  );
  if (unknown.length > 0) {
    throw new Error(
      `未知の環境変数があります (タイプミスの可能性): ${unknown.join(", ")}。` +
        `使用できる変数は .env.example を参照してください。`,
    );
  }
}

function readRequired(env: NodeJS.ProcessEnv, name: string): string {
  const value = env[name]?.trim();
  if (!value) {
    throw new Error(`環境変数 ${name} が設定されていません（.env を確認してください）`);
  }
  return value;
}

function parseBoolOptIn(name: string, value: string | undefined): boolean {
  const v = (value ?? "").trim().toLowerCase();
  if (v === "" || v === "off" || v === "false" || v === "0" || v === "no") return false;
  if (v === "on" || v === "true" || v === "1" || v === "yes") return true;
  throw new Error(`${name} の値が不正です: "${value}" (on/off のいずれか)`);
}

function parsePositiveInt(name: string, value: string | undefined, fallback: number): number {
  const v = (value ?? "").trim();
  if (v === "") return fallback;
  const n = Number(v);
  if (!Number.isInteger(n) || n <= 0) {
    throw new Error(`${name} は正の整数で指定してください: "${value}"`);
  }
  return n;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  checkUnknownKeys(env);
  const token = readRequired(env, "DISCORD_TOKEN");
  const clientId = readRequired(env, "CLIENT_ID");
  if (!SNOWFLAKE.test(clientId)) {
    throw new Error("CLIENT_ID は Discord の Application ID (17〜20桁の数字) で指定してください。");
  }
  const guildId = env.GUILD_ID?.trim() || null;
  if (guildId !== null && !SNOWFLAKE.test(guildId)) {
    throw new Error("GUILD_ID はサーバー ID (17〜20桁の数字) で指定してください。");
  }
  const logLevelRaw = (env.LOG_LEVEL ?? "info").trim().toLowerCase();
  if (!["debug", "info", "warn", "error"].includes(logLevelRaw)) {
    throw new Error(`LOG_LEVEL が不正です: "${env.LOG_LEVEL}" (debug/info/warn/error のいずれか)`);
  }
  const retentionRaw = (env.JOIN_RECORD_RETENTION_DAYS ?? "").trim();
  const guildMembersIntent = parseBoolOptIn("GUILD_MEMBERS_INTENT", env.GUILD_MEMBERS_INTENT);
  if (!guildMembersIntent) {
    throw new Error(
      "この Bot は参加・退出の検知に特権インテント Server Members Intent が必要です。" +
        "Developer Portal で有効化したうえで、環境変数 GUILD_MEMBERS_INTENT=on を設定してください。",
    );
  }
  return {
    token,
    clientId,
    guildId,
    statePath: env.STATE_PATH?.trim() || "data/state.json",
    logLevel: logLevelRaw as LogLevelName,
    guildMembersIntent,
    joinRecordMax: parsePositiveInt("JOIN_RECORD_MAX", env.JOIN_RECORD_MAX, 5000),
    joinRecordRetentionDays:
      retentionRaw === "" ? null : parsePositiveInt("JOIN_RECORD_RETENTION_DAYS", retentionRaw, 0),
  };
}
