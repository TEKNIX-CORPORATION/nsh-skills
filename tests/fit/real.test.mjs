/**
 * The measuring with a real toolchain, on an app whose mistakes are known.
 * It needs one: NSH_BIN=<path to nsh> node --test tests/fit/real.test.mjs
 */
import assert from "node:assert/strict";
import { cpSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { createAstGrep } from "../../skills/nsh-app/scripts/adapters/ast-grep/index.mjs";
import { createLocalApp } from "../../skills/nsh-app/scripts/adapters/local-app/index.mjs";
import { createLocalFit } from "../../skills/nsh-app/scripts/adapters/local-fit/index.mjs";
import { fitStep } from "../../skills/nsh-app/scripts/core/fit.mjs";
import { canConfine } from "../../skills/nsh-app/scripts/lib/confine.mjs";

const toolchain = process.env.NSH_BIN;
const data = (name) => JSON.parse(readFileSync(new URL(`../../skills/nsh-app/data/${name}.json`, import.meta.url), "utf8"));
/** As many sizes as an app for one desktop is measured at. */
const EACH = data("platforms").families.desktop.sizes.length;

/** Measures a copy of one of the apps beside this file. */
async function measured(name, look) {
  const box = realpathSync(mkdtempSync(path.join(tmpdir(), "nsh real ")));
  try {
    const root = path.join(box, "app");
    cpSync(fileURLToPath(new URL(`./${name}`, import.meta.url)), root, { recursive: true });
    const said = [];
    const log = { write: (topic, text) => said.push(`${topic}: ${text}`) };
    const deps = { apps: createLocalApp(), scanner: createAstGrep({ directory: process.env.NSH_FIT_TOOLS ?? path.join(box, "tools"), workDir: path.join(box, "work"), pin: data("tools").scanner, log }), fit: createLocalFit({ log }), sizing: data("platforms"), auditRules: data("audit") };
    const { ran, code, findings, seen } = await fitStep(deps, { path: toolchain, root, job: "real-run", untouched: canConfine() });
    assert.deepEqual([ran, code], [true, null], said.join("\n"));
    look({ root, findings, seen });
    assert.equal(readdirSync(path.join(root, ".nsh")).includes("fit"), false);
  } finally {
    rmSync(box, { recursive: true, force: true });
  }
}

test("the known mistakes are found, and nothing else is", { skip: !toolchain }, () =>
  measured("app", ({ root, findings, seen }) => {
    const places = findings.map(({ rule, text }) => `${rule} ${/ in (?:[\w-]+ > )?([\w-]+) /.exec(text)?.[1]}`).sort();
    assert.deepEqual([...new Set(places)], ["out_of_window wrong-late", "out_of_window wrong-tabs", "text_cut undefined", "text_cut wrong-title"], JSON.stringify(findings, null, 1));
    assert.ok(findings.some(({ text }) => text.startsWith('the text "Automation tools" in page > wrong-title is ')), "by what it says");
    const inList = findings.filter(({ text }) => !text.includes(" in page"));
    assert.deepEqual([inList.length, /^the text "Customer care of the whole middle regio…" is .* after press id:branches$/.test(inList[0].text)], [1, true], "once, though the list is laid out with a copy of its longest row");
    assert.equal(findings.some(({ key }) => key.endsWith("usual")), false, "at its usual size it is as it should be");
    assert.ok(findings.some(({ text }) => / at 440x500\. .* after clock\.runFor$/.test(text)), "at the size the test has made, after a while on its clock");
    // The narrowest pushes a tab off the screen that one of the tests looks for, and another one presses what is only there in its own size.
    assert.deepEqual([seen.stopped, seen.not_run, seen.for_others, seen.sizes.length], [2 + EACH + 2, [], seen.sizes.length, EACH]);
    const narrow = ["360x400", "360x400, text 150 %"];
    assert.deepEqual(seen.stopped_at.map(({ why, tests, sizes }) => [/`id:([\w-]+)`$|"Unknown"$/.exec(why)?.[1], tests, sizes.length === EACH ? "each" : sizes]), [["more", EACH, "each"], [undefined, 2, narrow], ["nav-ask", 2, narrow]]);
    assert.deepEqual(readdirSync(root).sort(), [".nsh", "App.tsx", "nsh.json", "tests"]);
  }));

/** Every mistake by the size it is told at, with the part it is about. */
const places = (findings) => findings.map(({ rule, text }) => `${rule} ${/\b(wrong-[\w-]+|right-[\w-]+)/.exec(text)?.[1]} ${/ at (\d+x\d+)/.exec(text)[1]}`).sort();

test("a mistake that only one kind of screen has is told at that one: folded, flipped, upright", { skip: !toolchain }, () =>
  measured("kinds", ({ findings, seen }) => {
    const { ios, android } = data("platforms").families;
    assert.deepEqual([[...seen.sizes].sort(), seen.left], [[...ios.sizes, ...android.sizes].map(({ width, height, text }) => `${width}x${height}${text === 1 ? "" : `, text ${Math.round(text * 100)} %`}`).sort(), []]);
    assert.deepEqual(places(findings), ["on_fold wrong-fold 951x669", "out_of_window wrong-cover 360x374", "out_of_window wrong-upright 1080x1920"], JSON.stringify(findings, null, 1));
    assert.equal(seen.stopped, 0);
  }));

test("an app for a watch is measured as one, and at no phone's size", { skip: !toolchain }, () =>
  measured("watch", ({ findings, seen }) => {
    assert.deepEqual(seen.sizes, ["227x227", "192x192", "192x192, text 124 %"]);
    assert.deepEqual([...new Set(places(findings))], ["out_of_window wrong-row 192x192"], JSON.stringify(findings, null, 1));
    assert.ok(findings.every(({ key }) => key.startsWith("watch ")));
  }));
