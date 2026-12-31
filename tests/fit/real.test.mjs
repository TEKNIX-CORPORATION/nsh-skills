/**
 * The measuring with a real toolchain, on an app whose mistakes are known.
 * It needs one: NSH_BIN=<path to nsh> node --test tests/fit/real.test.mjs
 */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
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

/** The name of what stands still: after which step, and its words. */
const stood = (site, ...texts) => `still ${JSON.stringify([site, texts.length, texts])}`;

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
    assert.deepEqual([...new Set(places)], ["arrives_still undefined", "out_of_window wrong-late", "out_of_window wrong-tabs", "text_cut undefined", "text_cut wrong-title"], JSON.stringify(findings, null, 1));
    assert.ok(findings.some(({ text }) => text.startsWith('the text "Automation tools" in page > wrong-title is ')), "by what it says");
    assert.deepEqual([seen.motion, findings.filter(({ rule }) => rule === "arrives_still").map(({ key }) => key)], ["seen", [stood("tests/app.test.tsx › the mistakes › press id:next", "Everything", "Finished", "Failed", "Unknown", "Automation tools")]], "the page itself comes in, and so does the dialog");
    const inList = findings.filter(({ rule, text }) => rule === "text_cut" && !text.includes(" in page"));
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
    assert.deepEqual([seen.stopped, seen.motion], [0, "seen"]);
  }));

test("an app for a watch is measured as one, and at no phone's size", { skip: !toolchain }, () =>
  measured("watch", ({ findings, seen }) => {
    assert.deepEqual(seen.sizes, ["227x227", "192x192", "192x192, text 124 %"]);
    const [still, ...cut] = [...findings].sort((a, b) => a.rule.localeCompare(b.rule));
    assert.deepEqual([still.key, seen.motion], [stood("tests/app.test.tsx › the only screen › open", "72", "Start", "Stop", "Lap", "Off"), "seen"]);
    assert.deepEqual([...new Set(places(cut))], ["out_of_window wrong-row 192x192"], JSON.stringify(findings, null, 1));
    assert.ok(cut.every(({ key }) => key.startsWith("watch ")));
  }));

test("what stands still is told of the app, the test and the step that it came with, whatever goes on beside it and whatever the app writes", { skip: !toolchain }, () =>
  measured("steps", ({ findings, seen }) => {
    const still = findings.filter(({ rule }) => rule === "arrives_still").map(({ key }) => key).filter((key) => !key.includes("› open"));
    const at = (name) => `tests/app.test.tsx › ${name}`;
    // Of two steps that go on at the same time nobody says which of them has brought what, so nothing is said of that test; nor of a file in which the time of one was over, though what stands still there comes with another one.
    assert.deepEqual([seen.motion, seen.motion_missed, still], ["partly_seen", ["tests/app.test.tsx", "tests/late.test.tsx"], [
      stood(at("two at once › press id:late"), "Late one", "Late two", "Late three"),
      stood(at("two at once › press id:now"), "Now one", "Now two", "Now three"),
      stood(at("signs › press id:signs"), "\\n", "\\r", "\\t"),
      stood(at("a dialog that is sent away › press id:signs"), "\\n", "\\r", "\\t"),
      stood(at("many alike › press id:late"), "Late one", "Late two", "Late three"),
      stood(at("many alike › press id:late (2)"), "Late one", "Late two", "Late three"),
    ]], "and nothing of what clears up after a test");
  }));

test("each of the ways in which NSH moves something is seen, also from the step before, and one that ends at once is none", { skip: !toolchain }, () =>
  measured("ways", ({ findings, seen }) => {
    const still = findings.filter(({ rule }) => rule === "arrives_still").map(({ key }) => key).filter((key) => !key.includes("› open"));
    const at = (name) => stood(`tests/app.test.tsx › ${name} › press id:${name}`, ...Array.from({ length: 8 }, (_, index) => `${name} ${index}`));
    // It is put back before anybody has seen it; and what makes room moves, and not what comes into it.
    assert.deepEqual([seen.motion, still], ["seen", [at("reset"), at("update")]], "and none of a test that is meant to be still, whatever its name is made of");
  }));

test("what the kit brings in moves once, each row a little later, and nothing moves for those who asked for less", { skip: !toolchain }, () => {
  const box = realpathSync(mkdtempSync(path.join(tmpdir(), "nsh real ")));
  try {
    cpSync(fileURLToPath(new URL("./arrivals", import.meta.url)), box, { recursive: true });
    for (const name of ["data-state.tsx", "enter.tsx", "media.tsx", "motion.ts", "states.tsx", "text.tsx", "words.ts"]) cpSync(fileURLToPath(new URL(`../../skills/nsh-app/assets/ui/${name}`, import.meta.url)), path.join(box, "ui", name));
    const traced = (name) => {
      const { stdout, stderr } = spawnSync(toolchain, ["test", `tests/${name}.test.tsx`, "--trace"], { cwd: box, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
      return { stderr, steps: stdout.split(/^── /m).slice(1).map((text) => ({ step: text.slice(0, text.indexOf(":")), lines: text.split("\n") })) };
    };
    const { stderr, steps } = traced("app");
    const started = ({ lines }) => lines.filter((line) => line.startsWith("   Animation(Start"));
    const paused = ({ lines }) => lines.map((line) => /Video\(.*? paused: (\w+), muted: true,.* repeat: true, resize_mode: Cover/.exec(line)?.[1]).filter(Boolean);
    const at = steps.findIndex(({ step }) => step === "press(id");
    const [calm] = steps.slice(at + 1).filter(({ step, lines }) => step === "press(id" && started({ lines }).length > 0);
    assert.ok(at > 0 && calm, stderr);
    assert.deepEqual(started(steps[at]).map((line) => [Number(/Delay\((\d+)\.0\)/.exec(line)?.[1] ?? 0), /duration_ms: 240\.0/.test(line)]), [[0, true], [0, true], [120, true], [440, true]], "the first twelve, and what has no place in a list");
    assert.deepEqual(started(steps[at + 1]), [], "another name is no arrival");
    assert.deepEqual(started(calm).filter((line) => /duration_ms: (?!0\.0)|Delay/.test(line)), []);
    assert.deepEqual(steps.map(paused).filter((list) => list.length > 0), [["false"], ["true"], ["false"], ["true"], ["true"]], "it plays; not in the background, not out of sight, not with less motion");
    // What has loaded goes again while it still comes in: all that moved it is set back in the very picture that brings what takes its place.
    const [comes, goes] = traced("loaded").steps.filter(({ step }) => step === "press(id").map(({ lines }) => lines).filter((lines) => lines.some((line) => /text: "(Four|Nothing here)"/.test(line)));
    const valuesIn = (lines, does) => new Set(lines.filter((line) => line.startsWith(`   Animation(${does}`)).flatMap((line) => [...line.matchAll(/\bnode: (\d+)/g)].map(([, value]) => value)));
    const [moved, set] = [valuesIn(comes, "Start"), valuesIn(goes, "Set")];
    assert.deepEqual([moved.size > 0, [...moved].filter((value) => !set.has(value))], [true, []]);
    const pictures = traced("picture").steps.map(({ lines }) => lines.map((line) => /^   Image \{ .*? size: (None|Some)/.exec(line)?.[1]).filter(Boolean));
    assert.deepEqual(pictures.filter((list) => list.length > 0), [["None"], ["Some"]], "an imported picture is loaded as what it is, and once");
  } finally {
    rmSync(box, { recursive: true, force: true });
  }
});

test("the code of the performance page that counts frames is sound, and says nothing where there is no display", { skip: !toolchain }, () => {
  const box = realpathSync(mkdtempSync(path.join(tmpdir(), "nsh real ")));
  try {
    const page = readFileSync(new URL("../../skills/nsh-app/references/add-ons/performance.md", import.meta.url), "utf8");
    const files = {
      "nsh.json": readFileSync(new URL("./arrivals/nsh.json", import.meta.url), "utf8"),
      "tsconfig.json": '{ "extends": "./.nsh/tsconfig.json" }',
      "frames.ts": /\n## The frames\n[\s\S]*?```ts\n([\s\S]*?)```/.exec(page)[1],
      "App.tsx": 'import { mount, signal, Text, View } from "nsh";\nimport { countFrames, frames, leaveFrames, watchFrames } from "./frames";\nconst said = signal("");\nmount(() => (\n  <View>\n    <View testID="on" onPress={() => watchFrames()}><Text>On</Text></View>\n    <View testID="again" onPress={() => countFrames()}><Text>Again</Text></View>\n    <View testID="off" onPress={() => leaveFrames()}><Text>Off</Text></View>\n    <View testID="tell" onPress={() => said.set(JSON.stringify(frames()))}><Text>Tell</Text></View>\n    <Text testID="said">{said()}</Text>\n  </View>\n));\n',
      "a.test.tsx": 'import { expect, open, test } from "nsh/test";\ntest("frames", async () => {\n  const app = await open("./App.tsx");\n  for (const step of ["tell", "on", "wait", "tell", "again", "tell", "off", "tell"]) {\n    await (step === "wait" ? app.wait(700) : app.press(`id:${step}`));\n    if (step === "tell") expect(app.texts("id:said")[0]).toBe("null");\n  }\n});\n',
    };
    for (const [name, text] of Object.entries(files)) writeFileSync(path.join(box, name), text);
    for (const words of [["check"], ["test"]]) {
      const { status, stdout, stderr } = spawnSync(toolchain, words, { cwd: box, encoding: "utf8" });
      assert.equal(status, 0, `${words}: ${stdout}${stderr}`);
    }
  } finally {
    rmSync(box, { recursive: true, force: true });
  }
});
