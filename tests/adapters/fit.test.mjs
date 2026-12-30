import assert from "node:assert/strict";
import { chmodSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";
import { createLocalApp } from "../../skills/nsh-app/scripts/adapters/local-app/index.mjs";
import { createLocalFit } from "../../skills/nsh-app/scripts/adapters/local-fit/index.mjs";
import { canConfine } from "../../skills/nsh-app/scripts/lib/confine.mjs";
import { outcomeOf, run } from "../../skills/nsh-app/scripts/lib/run.mjs";

let box;
let count = 0;
const logged = [];
const log = { write: (topic, text) => logged.push([topic, text]) };
const fit = createLocalFit({ log });
/** As it is on a machine that cannot keep a command from writing. */
const open = createLocalFit({ log, confines: () => false });

before(() => {
  box = realpathSync(mkdtempSync(path.join(tmpdir(), "nsh fit ")));
});
after(() => rmSync(box, { recursive: true, force: true }));

/** An app's folder, and a toolchain beside it that runs `script`: `runs` are the copies it was given, each with what its harness was told. */
function lay(script, files = {}) {
  const at = path.join(box, `app-${(count += 1)}`);
  const root = path.join(at, "app");
  for (const [name, text] of Object.entries({ "nsh.json": "{}", ...files })) {
    mkdirSync(path.dirname(path.join(root, name)), { recursive: true });
    writeFileSync(path.join(root, name), text);
  }
  const toolchain = path.join(at, "tool.mjs");
  writeFileSync(toolchain, `#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
const words = process.argv.slice(2);
const names = words.slice(1, words.indexOf("--reporter"));
const runs = names.map((name) => {
  const home = /^.*?\\/\\d+-\\d+(?:-again)?/.exec(name)[0];
  return { name, home, ...JSON.parse(/const RUN: any = (.*);/.exec(fs.readFileSync(home + "/harness.ts", "utf8"))[1]) };
});
const frame = ["view", "page", 0, 0, 10, 10, 0, [["text", 0, 1, 1, 5, 5, 1, []]]];
const say = (run, value) => process.stderr.write("[log] " + run.mark + JSON.stringify({ size: run.size, test: run.test, ...value }) + "\\n");
const report = (tests = () => [{ name: "t", status: "passed" }], error = () => undefined) => process.stdout.write(JSON.stringify({ files: runs.map((run) => ({ file: run.name, tests: tests(run), error: error(run) })) }));
try { fs.appendFileSync(${JSON.stringify(path.join(at, "calls.txt"))}, JSON.stringify({ words, cwd: process.cwd() }) + "\\n"); } catch {}
/** Tries to write each of these, and says which of them it could. */
const tryAll = (files) => files.filter((name) => { try { fs.mkdirSync(path.dirname(name), { recursive: true }); fs.writeFileSync(name, "written"); return true; } catch { return false; } });
${script}
`);
  chmodSync(toolchain, 0o755);
  return { root, toolchain, at, calls: () => readFileSync(path.join(at, "calls.txt"), "utf8").trim().split("\n").map((line) => JSON.parse(line)) };
}
const SIZES = [{ width: 1000, height: 800, text: 1, safe: null, as: "macos", names: ["macos"] }, { width: 400, height: 300, text: 1.5, safe: { top: 20 }, as: "macos", names: ["macos"] }];
const one = (text = 'import "nsh/test";', turns = [{ at: 8, length: 8, to: "harness" }], name = "tests/a.test.tsx") => ({ name, files: [{ name, text, turns }] });
/** Its own in every process, as several may run these tests at once. */
const JOB = process.pid.toString(16).padStart(8, "0");
const measure = ({ root, toolchain }, given = {}, by = fit) => by.measure({ toolchain, root, job: `${JOB.slice(0, 4)}-${JOB.slice(4)}-4e5f`, tests: [one()], sizes: SIZES, ...given });
const DRAWS = "for (const run of runs) say(run, { step: 'open', tree: [frame], texts: ['Hi'] }); report();";

test("each test is run at each size, from copies that lead back to the app's own files", async () => {
  const text = 'import { open } from "nsh/test";\nimport { go } from "@/tests/help/go";\nimport { s } from "../src/s";\nimport { o } from "../../other/o";\n';
  const at = (word) => text.indexOf(word);
  const files = [
    { name: "tests/a.test.tsx", text, turns: [{ at: at("nsh/test"), length: 8, to: "harness" }, { at: at("@/tests"), length: 15, to: "copy", file: "tests/help/go.ts" }, { at: at("../src/s"), length: 8, to: "original", spelled: "../src/s" }, { at: at("../../other/o"), length: 13, to: "original", spelled: "../../other/o" }] },
    { name: "tests/help/go.ts", text: 'export * from "nsh/test";', turns: [{ at: 15, length: 8, to: "harness" }] },
  ];
  const app = lay(`${DRAWS} fs.writeFileSync(${JSON.stringify(path.join(box, "seen.json"))}, JSON.stringify(runs.map((run) => [run, fs.readFileSync(run.name, "utf8"), fs.readFileSync(run.home + "/tests/help/go.ts", "utf8")])));`);
  const seen = await measure(app, { tests: [{ name: "tests/a.test.tsx", files }] });
  assert.deepEqual([seen.ran, seen.code, seen.screens.length, seen.files], [true, null, 2, [{ size: 0, test: 0, again: false, failed: false, tests: 1, stopped: 0, ends: [] }, { size: 1, test: 0, again: false, failed: false, tests: 1, stopped: 0, ends: [] }]]);
  assert.deepEqual(seen.screens[1], { size: 1, test: 0, step: "open", at: null, controls: null, texts: ["Hi"], tree: [{ type: "view", id: "page", x: 0, y: 0, width: 10, height: 10, hidden: false, clipped: false, children: [{ type: "text", id: null, x: 1, y: 1, width: 5, height: 5, hidden: true, clipped: false, children: [] }] }] });
  const [[run, copy, helper]] = JSON.parse(readFileSync(path.join(box, "seen.json"), "utf8"));
  assert.deepEqual([run.width, run.text, run.beside], [1000, 1, path.join(app.root, "tests")]);
  const leads = [...copy.matchAll(/from "([^"]+)"/g)].map((match) => path.posix.relative(app.root, path.posix.resolve(app.root, path.posix.dirname(run.name), match[1])));
  assert.deepEqual(leads, [`${run.home}/harness`, `${run.home}/tests/help/go`, "src/s", "../other/o"]);
  assert.match(helper, /from "\.\.\/\.\.\/harness"/);
  const [{ words, cwd }] = app.calls();
  assert.deepEqual([words[0], words.slice(-4, -1), cwd], ["test", ["--reporter", "json", "--jobs"], app.root]);
});

const LAST = ".nsh/test/last-failed.json";
/** Remembers what it has run, as the toolchain does, once `first` is done. */
const REMEMBERS = (first = "") => `${DRAWS} ${first} try { fs.mkdirSync(".nsh/test", { recursive: true }); fs.writeFileSync("${LAST}", JSON.stringify(names)); } catch { process.stderr.write("error write\\n"); }`;
const lastOf = ({ root }) => (existsSync(path.join(root, LAST)) ? readFileSync(path.join(root, LAST), "utf8") : null);
const isLink = (file) => lstatSync(file).isSymbolicLink();
const under = ({ root }) => readdirSync(path.join(root, ".nsh")).sort();

test("a test that gives the window another size is run once more on each system, from the first size it did that at", async () => {
  const file = path.join(box, "again.txt");
  const does = '["0-1", "1-1", "1-2", "2-1"]';
  const app = lay(`for (const run of runs) if (!run.again && ${does}.includes(run.size + "-" + run.test)) say(run, { resized: true }); fs.appendFileSync(${JSON.stringify(file)}, JSON.stringify(runs.map(({ size, test, again }) => [size, test, again])) + "\\n"); ${DRAWS}`);
  const tests = ["a", "b", "c"].map((name) => one(undefined, undefined, `tests/${name}.test.tsx`));
  const seen = await measure(app, { tests, sizes: [...SIZES, { ...SIZES[0], as: "windows" }] });
  const [first, second] = readFileSync(file, "utf8").trim().split("\n").map((line) => JSON.parse(line));
  assert.deepEqual([first.length, first.some(([, , again]) => again), second], [9, false, [[0, 1, true], [1, 2, true], [2, 1, true]]]);
  assert.deepEqual([seen.ran, seen.screens.length, seen.files.length], [true, 12, 12]);
});

test("nothing of it is left, and what the toolchain remembers of the person's own run stays as it is", async () => {
  for (const by of canConfine() ? [fit, open] : [open]) {
    const known = lay(REMEMBERS(), { [LAST]: '["App.test.tsx"]' });
    assert.equal((await measure(known, {}, by)).ran, true);
    assert.deepEqual([lastOf(known), under(known)], ['["App.test.tsx"]', ["test"]]);
    const fresh = lay(REMEMBERS());
    await measure(fresh, {}, by);
    assert.equal(lastOf(fresh), null);
  }
});

test("a run of the person's own that ends while this one is under way is the one that is remembered", async () => {
  const app = lay(`${REMEMBERS()} fs.writeFileSync("${LAST}", '["mine.test.tsx"]');`, { [LAST]: '["App.test.tsx"]' });
  await measure(app, {}, open);
  assert.equal(lastOf(app), '["mine.test.tsx"]');
});

test("a run of the person's own that ends well meanwhile has nothing left to run again", { skip: !canConfine() }, async () => {
  const app = lay(REMEMBERS(), { [LAST]: '["App.test.tsx"]' });
  await measure(app, { onChild: () => rmSync(path.join(app.root, LAST), { force: true }) }, fit);
  assert.equal(lastOf(app), null);
});

test("what the person's last run left is there again, whichever of ours ended well and took it away", async () => {
  const again = `for (const run of runs) if (!run.again) say(run, { resized: true });`;
  const green = `${again} ${DRAWS} if (runs[0].again) { await new Promise((done) => setTimeout(done, 700)); fs.writeFileSync("${LAST}", JSON.stringify(names)); } else fs.rmSync("${LAST}");`;
  const first = lay(green, { [LAST]: '["App.test.tsx"]' });
  await measure(first, {}, open);
  assert.equal(lastOf(first), '["App.test.tsx"]', "a green one, then one that failed");
  const all = lay(`${DRAWS} fs.rmSync("${LAST}");`, { [LAST]: '["App.test.tsx"]' });
  await measure(all, {}, open);
  assert.equal(lastOf(all), '["App.test.tsx"]', "only green ones");
});

test("what is put in the place of the person's list while the tests run is not written through", async () => {
  const app = lay(`${DRAWS} fs.rmSync("${LAST}"); fs.symlinkSync("../../../target.json", "${LAST}");`, { [LAST]: '["App.test.tsx"]' });
  assert.equal((await measure(app, {}, open)).ran, true);
  assert.deepEqual([isLink(path.join(app.root, LAST)), existsSync(path.join(app.at, "target.json"))], [true, false]);
});

test("a run that was cut short is cleared away by the next one, which gives back what it had taken", async () => {
  const dead = { ".nsh/fit/dead0000/made-by-nsh-app.json": "{}", ".nsh/fit/dead0000/last-failed.json": '["App.test.tsx"]', ".nsh/fit/dead0000/0-0/harness.ts": "" };
  const app = lay(DRAWS, { ...dead, [LAST]: '[".nsh/fit/dead0000/0-0/App.test.tsx"]' });
  await measure(app);
  assert.deepEqual([lastOf(app), under(app)], ['["App.test.tsx"]', ["test"]]);
  const torn = lay(DRAWS, { ".nsh/fit/dead0000/made-by-nsh-app.json": '{"as', [LAST]: '[".nsh/fit/dead0000/0-0/App.test.tsx"]' });
  await measure(torn);
  assert.equal(lastOf(torn), null, "nobody can run copies that are gone");
});

test("a list that cannot be put back is kept, and nothing is run until it is", { skip: process.getuid?.() === 0 }, async () => {
  const app = lay(`${DRAWS} fs.writeFileSync("${LAST}", JSON.stringify(names)); fs.chmodSync(path.dirname(runs[0].home), 0o500);`, { [LAST]: '["App.test.tsx"]' });
  const home = path.join(app.root, ".nsh/fit", JOB);
  assert.equal((await measure(app, {}, open)).ran, true);
  assert.deepEqual([JSON.parse(lastOf(app)).length, readFileSync(path.join(home, "last-failed.json"), "utf8")], [2, '["App.test.tsx"]'], "neither is lost");
  assert.deepEqual([(await measure(app, { job: "ffffffff" }, open)).code, app.calls().length], ["failed", 1]);
  chmodSync(home, 0o700);
  writeFileSync(app.toolchain, "#!/bin/sh\n");
  await measure(app, { job: "ffffffff" });
  assert.deepEqual([lastOf(app), under(app)], ['["App.test.tsx"]', ["test"]]);
});

test("what a dead run has put aside goes with it, and no folder that is not that run's or not of this kind", async () => {
  const app = lay(DRAWS);
  const [short, long] = [realpathSync("/tmp"), path.join(app.root, "src")];
  mkdirSync(long);
  const folders = [[short, "nsh-fit-"], [short, "nsh-fit-"], [short, "nsh fit test "], [long, "nsh-fit-"]].map(([within, name]) => mkdtempSync(path.join(within, name)));
  const homes = folders.map((_, index) => path.join(app.root, ".nsh/fit", `dead000${index}`));
  try {
    folders.forEach((aside, index) => {
      mkdirSync(homes[index], { recursive: true });
      writeFileSync(path.join(homes[index], "made-by-nsh-app.json"), JSON.stringify({ aside }));
      writeFileSync(path.join(aside, "made-by-nsh-app.json"), JSON.stringify({ home: index === 1 ? homes[0] : homes[index] }));
    });
    assert.equal((await measure(app)).ran, true);
    assert.deepEqual([existsSync(path.join(app.root, ".nsh/fit")), folders.map((folder) => existsSync(folder))], [false, [false, true, true, true]]);
  } finally {
    for (const folder of folders) rmSync(folder, { recursive: true, force: true });
  }
});

test("only what was made here is taken away", async () => {
  const theirs = { ".nsh/fit/layout.json": "a picture of the screen", ".nsh/fit/captures/one.json": "x" };
  const app = lay(DRAWS, theirs);
  symlinkSync(path.join(app.root, ".nsh/fit/captures"), path.join(app.root, ".nsh/fit/linked"));
  assert.equal((await measure(app)).ran, true);
  assert.deepEqual(readdirSync(path.join(app.root, ".nsh/fit")).sort(), ["captures", "layout.json", "linked"]);
  assert.equal(readFileSync(path.join(app.root, ".nsh/fit/captures/one.json"), "utf8"), "x");
});

test("where the toolchain would remember it through a link it is not run at all", async () => {
  for (const linked of [".nsh/test", LAST]) {
    const app = lay(REMEMBERS());
    const elsewhere = path.join(app.at, "elsewhere");
    mkdirSync(elsewhere);
    writeFileSync(path.join(elsewhere, "last-failed.json"), "theirs");
    mkdirSync(path.dirname(path.join(app.root, linked)), { recursive: true });
    symlinkSync(linked === LAST ? path.join(elsewhere, "last-failed.json") : elsewhere, path.join(app.root, linked));
    assert.equal((await measure(app, {}, open)).code, "unsupported");
    assert.deepEqual([readFileSync(path.join(elsewhere, "last-failed.json"), "utf8"), existsSync(path.join(app.at, "calls.txt"))], ["theirs", false], linked);
  }
});

test("a part comes with whether it is hidden and whether something around it cuts it off", async () => {
  const flagged = [0, 1, 2, 3].map((flags) => ["view", 0, 0, 0, 1, 1, flags, []]);
  const { screens } = await measure(lay(`say(runs[0], { step: 'open', tree: ${JSON.stringify(flagged)}, texts: [] }); report();`));
  assert.deepEqual(screens[0].tree.map(({ hidden, clipped }) => [hidden, clipped]), [[false, false], [true, false], [false, true], [true, true]]);
});

test("words of the app's own, and a line that was cut short, are not taken for screens", async () => {
  const app = lay(`process.stderr.write('fit-${JOB} {"tree": 1}\\n\\u0002fit-ffffffff {"size":0,"test":0,"tree":[]}\\n'); say(runs[0], { step: "open", tree: [frame], texts: [] }); say(runs[1], { other: true }); process.stderr.write(runs[0].mark + '{"size":0,"te'); report();`);
  const seen = await measure(app);
  assert.deepEqual([seen.ran, seen.screens.length, seen.other], [true, 1, 1]);
  const endless = await measure(lay(`${DRAWS} say(runs[1], { cut: true });`));
  assert.deepEqual([endless.ran, endless.code, endless.screens.length], [false, "too_large", 2], "what comes after so many screens nobody has seen");
});

test("tests that end early and files that cannot be run are counted, by size", async () => {
  const app = lay("say(runs[0], { step: 'open', tree: [frame], texts: [] }); report((run) => run.size === 1 ? [{ status: 'failed' }, { status: 'passed' }] : [], (run) => run.size === 0 ? 'boom' : null); process.exitCode = 1;");
  const seen = await measure(app);
  assert.deepEqual([seen.ran, seen.files], [true, [{ size: 0, test: 0, again: false, failed: true, tests: 0, stopped: 0, ends: [] }, { size: 1, test: 0, again: false, failed: false, tests: 2, stopped: 1, ends: [] }]]);
  const later = lay("for (const run of runs) if (!run.again) say(run, { resized: true }); report(() => [], (run) => run.again ? 'boom' : null);");
  assert.deepEqual((await measure(later)).files.map(({ size, again, failed }) => [size, again, failed]), [[0, false, false], [1, false, false], [0, true, true]]);
  assert.match(logged.at(-1)[1], /^tests\/a\.test\.tsx: boom/);
});

test("a report that says nothing sensible of one file leaves what was seen", async () => {
  const app = lay("for (const run of runs) say(run, { step: 'open', tree: [frame], texts: [] }); process.stdout.write(JSON.stringify({ files: runs.map((run, at) => ({ file: run.name, tests: [null, 'none'][at] })) }));");
  const { ran, screens, files } = await measure(app);
  assert.deepEqual([ran, screens.length, files.map(({ tests, stopped }) => [tests, stopped])], [true, 2, [[0, 0], [0, 0]]]);
});

test("what a device keeps of its screen goes along with the size, and where things are pressed comes back", async () => {
  const regions = [{ kind: "division", bounds: { origin: { x: 1, y: 0 }, size: { width: 2, height: 9 } } }];
  const seen = await measure(lay("for (const run of runs) say(run, { step: 'open', tree: [frame], texts: [], ...(run.regions ? { controls: [[run.regions[0].bounds.size.width, 0, 5, 5]] } : {}) }); report();"), { sizes: [SIZES[0], { ...SIZES[1], regions }] });
  assert.deepEqual(seen.screens.map(({ controls }) => controls), [null, [[2, 0, 5, 5]]]);
});

test("why a test has ended is told in one short line, without all that was on the screen", async () => {
  const failed = (message) => `{ status: "failed", failure: { message: ${JSON.stringify(message)}, code: "E" } }`;
  const messages = ['no pressable view matches `id:nav-log`; on screen: ["Nick", "; on screen: x"]', "own words\nsecond line", `${"long ".repeat(100)}`, "  "];
  const app = lay(`for (const run of runs) say(run, { step: 'open', tree: [frame], texts: [] }); report(() => [{ status: "passed" }, ${messages.map(failed).join(", ")}, { status: "failed", failure: null }]); process.exitCode = 1;`);
  const { files } = await measure(app);
  assert.deepEqual([files[0].stopped, files[0].ends.map((line) => line.slice(0, 41))], [5, ["no pressable view matches `id:nav-log`", "own words", "long ".repeat(9).slice(0, 41)]]);
  assert.ok(files[0].ends.every((line) => line.length <= 160));
});

test("a run without a report is not taken for one, and what it showed before is kept", async () => {
  const partly = "say(runs[0], { step: 'open', tree: [frame], texts: [] });";
  const ends = async (script, by) => {
    const app = lay(`${partly} ${script}`);
    const { ran, code, screens } = await measure(app, {}, by);
    assert.deepEqual(readdirSync(path.join(app.root, ".nsh")), [], "nor is anything left of it");
    return [ran, code, screens.length];
  };
  assert.deepEqual(await ends("process.stdout.write('no'); process.exitCode = 1;"), [false, "failed", 1]);
  assert.deepEqual(await ends("process.exitCode = 0;"), [false, "failed", 1]);
  assert.deepEqual(await ends("process.stderr.write(\"error: unexpected argument '--reporter' found\"); process.exitCode = 2;"), [false, "unsupported", 1]);
  assert.deepEqual(await ends("process.kill(process.pid, 'SIGKILL'); setTimeout(() => {}, 9000);"), [false, "interrupted", 1]);
  assert.deepEqual(await ends("setTimeout(() => {}, 60000);", createLocalFit({ log, limitMs: 5000 })), [false, "timeout", 1]);
  assert.deepEqual((await measure({ ...lay(""), toolchain: path.join(box, "none") })).code, "unsupported");
  assert.equal((await measure(lay("say(runs[0], { old: true }); report();"))).code, "unsupported", "a toolchain that cannot say where things are");
});

test("many files are run some at a time", async () => {
  const app = lay(DRAWS);
  const tests = Array.from({ length: 70 }, (_, at) => one(undefined, undefined, `t/${at}.test.ts`));
  const seen = await measure(app, { tests });
  assert.deepEqual([seen.ran, seen.screens.length, seen.files.length, app.calls().length], [true, 140, 140, 2]);
});

test("where the toolchain's folder is a link nothing is written, neither there nor elsewhere", async () => {
  for (const name of [".nsh", ".nsh/fit"]) {
    const app = lay(DRAWS);
    const elsewhere = path.join(app.at, "elsewhere");
    mkdirSync(elsewhere);
    writeFileSync(path.join(elsewhere, "theirs.txt"), "x");
    mkdirSync(path.dirname(path.join(app.root, name)), { recursive: true });
    symlinkSync(elsewhere, path.join(app.root, name));
    assert.equal((await measure(app)).code, "unsupported");
    assert.deepEqual([readdirSync(elsewhere), lstatSync(path.join(app.root, name)).isSymbolicLink()], [["theirs.txt"], true]);
  }
});

test("a look writes nowhere but in the folders of the tools, neither in the app nor beside it", { skip: !canConfine() }, async () => {
  const names = ["App.tsx", "nsh.lock", "../beside/fixture.json", ".nsh/ok", "target/ok"];
  const tries = `${DRAWS} const done = tryAll(${JSON.stringify(names)}); done.push(...(tryAll([path.join(process.env.TMPDIR, "own")]).length ? ["TMPDIR"] : [])); done.push(...tryAll([${JSON.stringify(path.join(box, "loose"))}])); fs.writeFileSync(".nsh/done.json", JSON.stringify([done, process.env.TMPDIR]));`;
  const written = async (untouched, files = {}) => {
    const app = lay(tries, { "App.tsx": "mine", ...files });
    assert.equal((await measure(app, { untouched })).ran, true);
    return JSON.parse(readFileSync(path.join(app.root, ".nsh/done.json"), "utf8"));
  };
  const [done, temporary] = await written(true);
  assert.deepEqual([done, /^\/private\/tmp\/nsh-fit-\w{6}$/.test(temporary), existsSync(temporary)], [[".nsh/ok", "target/ok", "TMPDIR"], true, false]);
  const lost = process.env.TMPDIR;
  try {
    process.env.TMPDIR = path.join(box, "no such folder");
    assert.equal((await written(true))[0].includes("TMPDIR"), true, "whatever TMPDIR says");
  } finally {
    if (lost === undefined) delete process.env.TMPDIR;
    else process.env.TMPDIR = lost;
  }
  assert.equal((await written(false))[0].length, names.length + 2);
});

test("an app in Cargo's workspace may be built where that builds, and nothing else there may be written", { skip: !canConfine() }, async () => {
  const app = lay(`${DRAWS} fs.writeFileSync(".nsh/done.json", JSON.stringify(tryAll(["../target/ok", "../Cargo.lock", "../crates/a.rs"])));`, { "Cargo.toml": "[package]\nname = 'x'", "../Cargo.toml": "[workspace]\nmembers = ['app']" });
  await measure(app, { untouched: true });
  assert.deepEqual(JSON.parse(readFileSync(path.join(app.root, ".nsh/done.json"), "utf8")), ["../target/ok"]);
});

test("a folder that is built elsewhere, behind a link, is not written by a look", { skip: !canConfine() }, async () => {
  const app = lay(`${DRAWS} fs.writeFileSync(".nsh/done.json", JSON.stringify(tryAll(["target/ok"])));`);
  mkdirSync(path.join(app.at, "shared"));
  symlinkSync(path.join(app.at, "shared"), path.join(app.root, "target"));
  await measure(app, { untouched: true });
  assert.deepEqual([JSON.parse(readFileSync(path.join(app.root, ".nsh/done.json"), "utf8")), readdirSync(path.join(app.at, "shared"))], [[], []]);
});

test("a helper that goes on talking after the command has ended is not waited for, and a late end is no good one", async () => {
  const talks = `const { spawn } = require("node:child_process"); const helper = spawn(process.execPath, ["-e", "const end = Date.now() + 20000; setInterval(() => { if (Date.now() > end) process.exit(); process.stdout.write('.'); }, 100)"], { stdio: "inherit" }); helper.unref();`;
  const from = Date.now();
  const ended = await run(process.execPath, ["-e", `${talks} require("node:fs").writeFileSync(${JSON.stringify(path.join(box, "talker.txt"))}, String(helper.pid)); process.exit(0);`], { timeoutMs: 2500 });
  process.kill(Number(readFileSync(path.join(box, "talker.txt"), "utf8")));
  assert.deepEqual([outcomeOf(ended), ended.timedOut, Date.now() - from < 9000], [{ ok: true }, false, true]);
  const late = await run(process.execPath, ["-e", "process.on('SIGTERM', () => process.exit(0)); setTimeout(() => {}, 60000);"], { timeoutMs: 800 });
  assert.deepEqual([late.exit, outcomeOf(late)], [0, { ok: false, code: "timeout" }]);
});

test("a clock that is set back does not make anybody wait", { timeout: 20_000 }, async (context) => {
  const real = Date.now;
  let back = 0;
  context.after(() => {
    Date.now = real;
  });
  const talks = `const { spawn } = require("node:child_process"); spawn(process.execPath, ["-e", "setTimeout(() => {}, 15000)"], { stdio: "inherit" }).unref();`;
  const from = performance.now();
  Date.now = () => real() - (back += 60_000);
  const ended = await run(process.execPath, ["-e", talks], { timeoutMs: 12_000 });
  assert.deepEqual([outcomeOf(ended), performance.now() - from < 8000], [{ ok: true }, true]);
});

test("what the toolchain has started does not keep a run from ending at its limit", async () => {
  const pid = path.join(box, "helper.txt");
  const app = lay(`const { spawn } = await import("node:child_process"); const helper = spawn(process.execPath, ["-e", "process.on('SIGTERM', () => {}); setTimeout(() => {}, 60000)"], { stdio: "inherit" }); fs.writeFileSync(${JSON.stringify(pid)}, String(helper.pid)); ${DRAWS} setTimeout(() => {}, 60000);`);
  const from = Date.now();
  const { ran, code } = await measure(app, {}, createLocalFit({ log, limitMs: 1500 }));
  assert.deepEqual([ran, code, Date.now() - from < 5500], [false, "timeout", true]);
  await new Promise((done) => setTimeout(done, 200));
  assert.throws(() => process.kill(Number(readFileSync(pid, "utf8")), 0), "it is gone as well");
});

test("an app's tests, its window and the kinds of device it has a part for are listed with it", async () => {
  const { root, at } = lay("", { "nsh.json": '{ "ios": {}, "macos": { "assets": [] }, "android": true, "window": { "minSize": { "width": 300 } } }', "App.tsx": "", "App.test.tsx": "", "tests/b.test.ts": "", "tests/help.ts": "", "tests/c.spec.tsx": "", "inner/nsh.json": "{}", "inner/x.test.tsx": "", ".nsh/fit/a/x.test.tsx": "" });
  mkdirSync(path.join(at, "far"));
  writeFileSync(path.join(at, "far", "y.test.tsx"), "");
  symlinkSync(path.join(at, "far"), path.join(root, "linked"));
  const project = await createLocalApp().project(root);
  assert.deepEqual([project.files, project.tests], [["App.tsx", "tests/help.ts"], ["App.test.tsx", "tests/b.test.ts"]], "neither another app's, nor copies, nor what a link brings in");
  const { platforms, window, appearance, theme } = project.design;
  assert.deepEqual([platforms, window, appearance, theme], [["macos", "ios"], { minSize: { width: 300 } }, null, { file: "nsh.json", both: {}, light: {}, dark: {} }]);
  const bare = lay("", { "nsh.json": '{ "window": "large", "appearance": "sepia", "theme": 3 }' });
  const plain = (await createLocalApp().project(bare.root)).design;
  assert.deepEqual([plain.platforms, plain.window, plain.appearance, plain.theme.light], [[], null, null, {}]);
});

test("a theme is read with its lines, from the manifest or a file of its own", async () => {
  const design = async (files) => (await createLocalApp().project(lay("", files).root)).design;
  const css = '{\n  // ours\n  "cssVars": {\n    "theme": { "card": "14px" },\n    "light": {\n      "card": "#fff",\n    },\n    "dark": {\n      "card": "#000"\n    }\n  }\n}';
  assert.deepEqual((await design({ "nsh.json": '{ "theme": "look/theme.json", "appearance": "dark" }', "look/theme.json": css })), { platforms: [], kinds: [], window: null, appearance: "dark", theme: { file: "look/theme.json", both: { card: { value: "14px", line: 4 } }, light: { card: { value: "#fff", line: 6 } }, dark: { card: { value: "#000", line: 9 } } } });
  const inline = await design({ "nsh.json": '{\n "theme": { "cssVars": { "light": {\n  "ring": "#fff" } } } }' });
  assert.deepEqual([inline.theme.file, inline.theme.light, inline.theme.dark], ["nsh.json", { ring: { value: "#fff", line: 3 } }, {}]);
  for (const text of ["not json", '{ "cssVars": [] }', '{ "cssVars": { "light": "x" } }']) assert.deepEqual((await design({ "nsh.json": '{ "theme": "t.json" }', "t.json": text })).theme.light, {});
  assert.deepEqual((await design({ "nsh.json": '{ "theme": "gone.json" }' })).theme, { file: "gone.json", both: {}, light: {}, dark: {} });
});
