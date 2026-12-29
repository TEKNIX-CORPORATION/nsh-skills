import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync, cpSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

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

export function broken(scripts) {
  const found = [];
  const report = (file, rule) => found.push(`${path.relative(scripts, file)}: ${rule}`);
  for (const file of files(scripts)) {
    const place = path.relative(scripts, file).split(path.sep);
    const text = readFileSync(file, "utf8");
    const code = text.replace(/\/\*[\s\S]*?\*\//g, "");
    const statements = /^(?:import|export)\b[^;"']*?\bfrom\s*["']([^"'\n]+)["']|^import\s*["']([^"'\n]+)["']|\bimport\(\s*["']([^"'\n]+)["']\s*\)/gm;
    const imports = [...code.matchAll(statements)].map((match) => match[1] ?? match[2] ?? match[3]);
    for (const name of imports) {
      const target = name.startsWith(".") ? path.relative(scripts, path.resolve(path.dirname(file), name)).split(path.sep) : null;
      if (!target && !name.startsWith("node:")) report(file, `needs the package ${name}`);
      if (place[0] === "core" && (!target || target[0] !== "core")) report(file, `core imports ${name}`);
      if (place[0] === "lib" && target && target[0] !== "lib") report(file, `lib imports ${name}`);
      if (place[0] === "adapters" && target?.[0] === "adapters" && target[1] !== place[1]) report(file, `adapter imports ${name}`);
      if (place[0] === "adapters" && target?.[0] === "composition.mjs") report(file, "adapter imports composition");
      if (place.length === 1 && place[0] !== "composition.mjs" && target?.[0] === "adapters") report(file, `names the adapter ${name}`);
    }
    if (place[0] === "core") {
      const vendor = VENDORS.exec(text);
      if (vendor) report(file, `core names ${vendor[0]}`);
      if (/\bprocess\.|\bfetch\(|\bDate\.now|new Date\(/.test(text)) report(file, "core reaches outside by itself");
    }
  }
  return found;
}

test("dependencies point inwards", () => {
  assert.deepEqual(broken(SCRIPTS), []);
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
      ["lib/bad.mjs", 'import x from "../adapters/homebrew/index.mjs";', "lib imports"],
      ["adapters/bad/index.mjs", 'import x from "../homebrew/index.mjs";', "adapter imports ../homebrew"],
      ["adapters/bad/index.mjs", 'import x from "left-pad";', "needs the package left-pad"],
      ["bad.mjs", 'import x from "./adapters/homebrew/index.mjs";', "names the adapter"],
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
