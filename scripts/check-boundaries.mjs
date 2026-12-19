// ------------------------------------------------------------
// Layer boundary check: config/platform/domain must not import discord.js;
// platform/domain must not import discord layer; config imports nothing local.
// ------------------------------------------------------------
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
const root = new URL("../src/", import.meta.url).pathname;
let bad = [];
function walk(d) {
  for (const e of readdirSync(d)) {
    const p = join(d, e);
    if (statSync(p).isDirectory()) walk(p);
    else if (p.endsWith(".ts")) check(p);
  }
}
function check(p) {
  const rel = relative(root, p);
  const layer = rel.split("/")[0];
  const src = readFileSync(p, "utf8");
  const imports = [...src.matchAll(/from\s+"([^"]+)"/g)].map((m) => m[1]);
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
if (bad.length) {
  console.error(bad.join("\n"));
  process.exit(1);
}
console.log("boundary check ok");
