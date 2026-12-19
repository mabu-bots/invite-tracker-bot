// ------------------------------------------------------------
// Public-readiness scan: secrets / personal infrastructure must not be committed.
// ------------------------------------------------------------
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, extname } from "node:path";
const root = new URL("..", import.meta.url).pathname;
const skipDirs = new Set(["node_modules", "dist", ".git", "data"]);
const skipExt = new Set([".png", ".ttf", ".jpg", ".jpeg", ".gif", ".ico"]);
const patterns = [
  [/discord\.com\/api\/webhooks\/\d+\//, "webhook URL"],
  [/\b[MN][A-Za-z0-9_-]{23,}\.[A-Za-z0-9_-]{6}\.[A-Za-z0-9_-]{27,}\b/, "token-shaped string"],
  [/\b100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.\d+\.\d+\b/, "CGNAT/tailnet IP"],
  [/\b(192\.168|10)\.\d+\.\d+\.\d+\b/, "private IP"],
  [/\.ts\.net\b/, "tailnet name"],
  [/(?<![0-9])\d{17,20}(?![0-9])/, "snowflake-like literal"],
];
let bad = [];
function walk(d) {
  for (const e of readdirSync(d)) {
    if (skipDirs.has(e)) continue;
    const p = join(d, e);
    if (statSync(p).isDirectory()) {
      walk(p);
      continue;
    }
    if (skipExt.has(extname(p))) continue;
    const rel = relative(root, p);
    if (rel === "package-lock.json" || rel.startsWith("tests/fixtures/")) continue;
    const lines = readFileSync(p, "utf8").split("\n");
    lines.forEach((line, i) => {
      for (const [re, label] of patterns) {
        const m = line.match(re);
        if (!m) continue;
        // -----------------------------------------------------
        // Clearly-fake repeated-digit IDs in tests are allowed.
        // -----------------------------------------------------
        if (label === "snowflake-like literal" && /^(\d)\1+$/.test(m[0])) continue;
        bad.push(`${rel}:${i + 1}: ${label}`);
      }
    });
  }
}
walk(root);
if (bad.length) {
  console.error(bad.join("\n"));
  process.exit(1);
}
console.log("public scan ok");
