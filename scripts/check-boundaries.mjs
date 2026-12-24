// ⚙️ Layer boundary check: config/platform/domain must not import discord.js;
// platform/domain must not import discord layer; config imports nothing local.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
const root = resolve(dirname(fileURLToPath(import.meta.url)), "..", "src");
let bad = [];
let checked = 0;
function walk(d) {
  for (const e of readdirSync(d)) {
    const p = join(d, e);
    if (statSync(p).isDirectory()) walk(p);
    else if (p.endsWith(".ts")) check(p);
  }
}
function check(p) {
  checked += 1;
  // 💡 表示と層判定は OS のパス区切りに依存させない
  const rel = relative(root, p).split(sep).join("/");
  const layer = rel.split("/")[0];
  const src = readFileSync(p, "utf8");
  // 💡 静的 import・副作用 import・動的 import のどれでも拾う
  const imports = [...src.matchAll(/(?:from\s+|import\s*\(\s*|import\s+)["']([^"']+)["']/g)].map(
    (m) => m[1],
  );
  for (const imp of imports) {
    if (["config", "platform", "domain"].includes(layer) && imp === "discord.js")
      bad.push(`${rel}: ${layer} must not import discord.js`);
    if (["config", "platform", "domain"].includes(layer) && imp.includes("/discord/"))
      bad.push(`${rel}: ${layer} must not import discord layer (${imp})`);
    if (layer === "config" && imp.startsWith("."))
      bad.push(`${rel}: config must not import local modules (${imp})`);
    if (layer === "platform" && imp.includes("/config/"))
      bad.push(`${rel}: platform must not import ${imp}`);
    if (layer === "domain" && imp.includes("/config/"))
      bad.push(`${rel}: domain must not import config (${imp})`);
  }
}
walk(root);
if (checked === 0) {
  console.error("境界チェックの対象ファイルが0件のため失敗として扱います");
  process.exit(1);
}
if (bad.length) {
  console.error(bad.join("\n"));
  process.exit(1);
}
console.log("boundary check ok");
