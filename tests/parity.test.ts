// ------------------------------------------------------------
// Parity against fixtures extracted from the production (original) code:
// command definition JSON and every Japanese user-facing string literal.
// ------------------------------------------------------------
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { commandData } from "../src/discord/commands.js";

function projectRoot(): string {
  let dir = dirname(fileURLToPath(import.meta.url));
  for (let i = 0; i < 6; i++) {
    if (existsSync(join(dir, "package.json"))) return dir;
    dir = dirname(dir);
  }
  throw new Error("package.json not found");
}

test("コマンド定義 JSON が原本と完全一致する", () => {
  const fixture = JSON.parse(
    readFileSync(join(projectRoot(), "tests/fixtures/commands.json"), "utf8"),
  );
  assert.deepEqual(JSON.parse(JSON.stringify(commandData)), fixture);
});

test("原本の日本語文字列がすべて現行ソースに残っている", () => {
  const fixture: string[] = JSON.parse(
    readFileSync(join(projectRoot(), "tests/fixtures/japanese-strings.json"), "utf8"),
  );
  const srcDir = join(projectRoot(), "src");
  let all = "";
  const walk = (d: string) => {
    for (const e of readdirSync(d)) {
      const p = join(d, e);
      if (statSync(p).isDirectory()) walk(p);
      else if (p.endsWith(".ts")) all += readFileSync(p, "utf8") + "\n";
    }
  };
  walk(srcDir);
  const missing = fixture.filter((s) => !all.includes(s));
  assert.deepEqual(missing, []);
});
