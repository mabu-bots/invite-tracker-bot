// 📌 Public-readiness scan: secrets / personal infrastructure must not be committed.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, extname, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const skipDirs = new Set(["node_modules", "dist", ".git", "data"]);
const skipExt = new Set([
  ".png",
  ".ttf",
  ".jpg",
  ".jpeg",
  ".gif",
  ".ico",
  ".woff",
  ".woff2",
  ".pdf",
  ".zip",
  ".exe",
  ".db",
  ".sqlite",
]);
const patterns = [
  [/discord\.com\/api\/webhooks\/\d+\//, "webhook URL"],
  [/\b[MN][A-Za-z0-9_-]{23,}\.[A-Za-z0-9_-]{6}\.[A-Za-z0-9_-]{27,}\b/, "token-shaped string"],
  [/\b100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.\d+\.\d+\b/, "CGNAT/tailnet IP"],
  [/\b(192\.168|10)\.\d+\.\d+\.\d+\b/, "private IP"],
  [/\.ts\.net\b/, "tailnet name"],
  [/(?<![0-9])\d{17,20}(?![0-9])/, "snowflake-like literal"],
];
let bad = [];
let scanned = 0;
function walk(d) {
  for (const e of readdirSync(d)) {
    if (skipDirs.has(e)) continue;
    const p = join(d, e);
    if (statSync(p).isDirectory()) {
      walk(p);
      continue;
    }
    if (skipExt.has(extname(p))) continue;
    // 💡 除外判定は OS のパス区切りに依存させない
    const rel = relative(root, p).split(sep).join("/");
    if (rel === "package-lock.json" || rel.startsWith("tests/fixtures/")) continue;
    scanned += 1;
    const lines = readFileSync(p, "utf8").split("\n");
    lines.forEach((line, i) => {
      for (const [re, label] of patterns) {
        const m = line.match(re);
        if (!m) continue;
        // 🧪 Clearly-fake repeated-digit IDs in tests are allowed.
        if (label === "snowflake-like literal" && /^(\d)\1+$/.test(m[0])) continue;
        bad.push(`${rel}:${i + 1}: ${label}`);
      }
    });
  }
}
walk(root);
if (scanned === 0) {
  console.error("公開前スキャンの対象ファイルが0件のため失敗として扱います");
  process.exit(1);
}
if (bad.length) {
  console.error(bad.join("\n"));
  process.exit(1);
}
console.log("public scan ok");
