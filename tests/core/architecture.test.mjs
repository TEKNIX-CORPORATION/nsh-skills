import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync, cpSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { importsOf as importsIn, partsOf as partsFrom } from "../../tools/release/parts.mjs";

const SCRIPTS = fileURLToPath(new URL("../../skills/nsh-app/scripts", import.meta.url));
/** Names the core must not know: vendors, tools, libraries, and the commands of the toolchain. */
const VENDORS = /\b(nsh-ui|tyray|shadcn|nacre|material|homebrew|brew|scoop|mise|github|crates|npm|npx|ast-grep|jscpd|cargo|longbridge|native-shell|claude|codex|antigravity|agy|gemini|grok|cursor)\b/i;

function files(directory) {
  return readdirSync(directory).flatMap((name) => {
    const file = path.join(directory, name);
    if (statSync(file).isDirectory()) return files(file);
    return file.endsWith(".mjs") ? [file] : [];
  });
}

const codeOf = (file) => readFileSync(file, "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
const importsOf = (file) => importsIn(readFileSync(file, "utf8"));
const partsOf = (scripts, entry) => partsFrom(entry, (name) => readFileSync(path.join(scripts, name), "utf8"));

/** The part that is installed and stays: what chooses a version of this skill, checks who has signed it, and prints. */
const SHELL = ["nsh-app.mjs", "shell-composition.mjs", "core/shell.mjs", "core/renew.mjs", "core/releases.mjs", "lib/signed.mjs", "lib/package.mjs", "adapters/github-releases/index.mjs", "adapters/node-editions/index.mjs"];
/** Who may print: the shell, a hook, and what tries a version in a process of its own. */
const PRINTS = ["nsh-app.mjs", "hook.mjs", "adapters/node-editions/index.mjs"];
/** Who may load a file that is not named in the code: whoever runs a version, and a version that reads itself. The third only writes the text of a hook. */
const LOADS = ["adapters/node-editions/index.mjs", "command.mjs", "lib/agent-hooks.mjs"];

export function broken(scripts) {
  const found = [];
  const report = (file, rule) => found.push(`${path.relative(scripts, file)}: ${rule}`);
  for (const file of files(scripts)) {
    const place = path.relative(scripts, file).split(path.sep);
    const text = readFileSync(file, "utf8");
    const code = codeOf(file);
    const name = place.join("/");
    if (/process\.stdout|console\.\w+\(/.test(code) && !PRINTS.includes(name)) report(file, "prints by itself");
    if (/\bimport\((?!\s*["'][^"'\n]+["']\s*\))/.test(code) && !LOADS.includes(name)) report(file, "loads what nobody can tell beforehand");
    for (const name of importsOf(file)) {
      const target = name.startsWith(".") ? path.relative(scripts, path.resolve(path.dirname(file), name)).split(path.sep) : null;
      if (!target && !name.startsWith("node:")) report(file, `needs the package ${name}`);
      if (place[0] === "core" && (!target || target[0] !== "core")) report(file, `core imports ${name}`);
      if (place[0] === "lib" && target && target[0] !== "lib") report(file, `lib imports ${name}`);
      if (place[0] === "adapters" && target?.[0] === "adapters" && target[1] !== place[1]) report(file, `adapter imports ${name}`);
      if (place[0] === "adapters" && target?.[0] === "composition.mjs") report(file, "adapter imports composition");
      if (target && SHELL.includes(target.join("/")) && !SHELL.includes(place.join("/"))) report(file, `is no part of the shell and uses ${name}`);
      if (place.length === 1 && !["composition.mjs", "shell-composition.mjs", "hook-composition.mjs"].includes(place[0]) && target?.[0] === "adapters") report(file, `names the adapter ${name}`);
    }
    if (place[0] === "core") {
      const vendor = VENDORS.exec(text);
      if (vendor) report(file, `core names ${vendor[0]}`);
      if (/\bprocess\.|(?<!\.)\bfetch\(|\bDate\.now|new Date\(/.test(text)) report(file, "core reaches outside by itself");
    }
  }
  return found;
}

test("dependencies point inwards", () => {
  assert.deepEqual(broken(SCRIPTS), []);
});

test("the shell, a hook and a version of this skill take along what they need of each other and no more", () => {
  const [shell, hook, version, worker] = ["nsh-app.mjs", "hook.mjs", "command.mjs", "worker.mjs"].map((entry) => partsOf(SCRIPTS, entry));
  for (const name of ["composition.mjs", "command.mjs", "core/start.mjs", "core/verify.mjs", "core/repair.mjs"]) assert.ok(!shell.includes(name), `the shell takes along ${name}`);
  for (const [who, parts] of Object.entries({ hook, version, worker })) assert.deepEqual(parts.filter((name) => SHELL.includes(name)), [], who);
  // What a hook runs is what the person has installed, and it cannot be sent anywhere else.
  assert.deepEqual(hook.filter((name) => LOADS.includes(name)), ["lib/agent-hooks.mjs"]);
  for (const name of ["composition.mjs", "command.mjs", "core/start.mjs", "core/verify.mjs", "lib/run.mjs"]) assert.ok(!hook.includes(name), `a hook takes along ${name}`);
  assert.ok(shell.length < 30, `${shell.length} files that no release can change`);
});

/** What Node 18 does not have. An import of a missing name stops the whole command, whatever is written behind it. */
const YOUNGER = /import\s*\{[^}]*\bavailableParallelism\b|\.(?:toSorted|toReversed|toSpliced)\(|\bgroupBy\(|\bwithResolvers\b|\bfromAsync\b|\bimport\.meta\.(?:dirname|filename)\b|node:sqlite/;

test("nothing needs a younger Node than the one that is asked for", () => {
  assert.deepEqual(files(SCRIPTS).filter((file) => YOUNGER.test(readFileSync(file, "utf8"))), []);
  for (const line of ['import { cpus, availableParallelism } from "node:os";', "list.toSorted()", "Object.groupBy(a, b)", "import.meta.dirname"]) assert.match(line, YOUNGER);
});

test("each rule notices its own violation", () => {
  const box = mkdtempSync(path.join(tmpdir(), "nsh-rules-"));
  try {
    const cases = [
      ["core/bad.mjs", 'import { spawn } from "node:child_process";', "core imports node:child_process"],
      ["core/bad.mjs", 'import x from "../adapters/homebrew/index.mjs";', "core imports"],
      ["core/bad.mjs", 'const x = await import("../lib/run.mjs");', "core imports ../lib/run.mjs"],
      ["core/bad.mjs", 'if (id === "homebrew") skip();', "core names homebrew"],
      ["core/bad.mjs", 'if (agent.id === "codex") skip();', "core names codex"],
      ["core/bad.mjs", "const now = Date.now();", "core reaches outside"],
      ["core/bad.mjs", "const page = await fetch(address);", "core reaches outside"],
      ["lib/bad.mjs", 'import x from "../adapters/homebrew/index.mjs";', "lib imports"],
      ["adapters/bad/index.mjs", 'import x from "../homebrew/index.mjs";', "adapter imports ../homebrew"],
      ["adapters/bad/index.mjs", 'import x from "left-pad";', "needs the package left-pad"],
      ["bad.mjs", 'import x from "./adapters/homebrew/index.mjs";', "names the adapter"],
      ["core/bad.mjs", 'import { choices } from "./releases.mjs";', "is no part of the shell"],
      ["bad.mjs", 'import { composeShell } from "./shell-composition.mjs";', "is no part of the shell"],
      ["command.mjs", 'process.stdout.write("");', "prints by itself"],
      ["worker.mjs", 'console.log("");', "prints by itself"],
      ["hook.mjs", "await import(place.entry);", "loads what nobody can tell"],
      ["composition.mjs", "await import(`${state}/x.mjs`);", "loads what nobody can tell"],
    ];
    for (const [name, text, expected] of cases) {
      const copy = path.join(box, "scripts");
      rmSync(copy, { recursive: true, force: true });
      cpSync(SCRIPTS, copy, { recursive: true });
      mkdirSync(path.dirname(path.join(copy, name)), { recursive: true });
      writeFileSync(path.join(copy, name), text);
      assert.ok(broken(copy).some((line) => line.includes(expected)), `${name}: ${text}`);
    }
  } finally {
    rmSync(box, { recursive: true, force: true });
  }
});
