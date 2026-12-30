import assert from "node:assert/strict";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, test } from "node:test";
import { createAstGrep } from "../../skills/nsh-app/scripts/adapters/ast-grep/index.mjs";

const pin = JSON.parse(readFileSync(new URL("../../skills/nsh-app/data/tools.json", import.meta.url), "utf8")).scanner;
const box = realpathSync(mkdtempSync(path.join(tmpdir(), "nsh scanner ")));
after(() => rmSync(box, { recursive: true, force: true }));
let count = 0;

/** What becomes of an app of one file where the program that reads it does `script`. */
async function read(script) {
  const at = path.join(box, String((count += 1)));
  mkdirSync(path.join(at, "app"), { recursive: true });
  writeFileSync(path.join(at, "app", "App.tsx"), "const a = 1;\n");
  const program = path.join(at, `scanner-${pin.version}`);
  writeFileSync(program, `#!/bin/sh\n${script}\n`);
  chmodSync(program, 0o755);
  const logged = [];
  const scanner = createAstGrep({ directory: at, workDir: path.join(at, "work"), pin, log: { write: (_, text) => logged.push(text) } });
  const { ok, code } = await scanner.look(path.join(at, "app"), ["App.tsx"]);
  assert.deepEqual(readdirSync(path.join(at, "work")), [], "nothing is left of it");
  return [ok, code, logged.length];
}

/** One match, as the program tells of it, in a file that is not among those it was asked for. */
const FOUND = JSON.stringify([{ ruleId: "part-tsx", file: "elsewhere/App.tsx", text: "const a = 1;", range: { byteOffset: { start: 0, end: 12 }, start: { line: 0, column: 0 }, end: { line: 0, column: 12 } } }]);

test("a scanner in trouble has found nothing out, whatever it prints", { skip: process.platform === "win32" }, async () => {
  assert.deepEqual(await read("echo '[]'"), [true, undefined, 0], "all of it was read and there is nothing");
  assert.deepEqual(await read(`echo '${FOUND}'`), [true, undefined, 0], "a match in the one file there is");
  for (const script of [`echo '${FOUND}'; exit 8`, `echo '${FOUND}'; kill -9 $$`, "echo '[]'; exit 8", "echo null", "echo null; exit 8", "echo '{}'", "echo 'rule is broken' >&2; exit 8", "", "echo '[]'; kill -9 $$", "echo '[{\"ruleId\"'"]) assert.deepEqual(await read(script), [false, "failed", 1], script);
});
