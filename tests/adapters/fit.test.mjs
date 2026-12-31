import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { chmodSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";
import { createLocalApp } from "../../skills/nsh-app/scripts/adapters/local-app/index.mjs";
import { createLocalFit } from "../../skills/nsh-app/scripts/adapters/local-fit/index.mjs";
import { canConfine } from "../../skills/nsh-app/scripts/lib/confine.mjs";
import { outcomeOf, run } from "../../skills/nsh-app/scripts/lib/run.mjs";
import { PICTURES } from "../fakes/probe.mjs";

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
const names = words.slice(1, words.findIndex((word) => word.startsWith("--")));
const traced = words.includes("--trace");
const probed = names[0].endsWith("/probe/probe.test.tsx");
const runs = names.map((name) => {
  const home = probed ? path.dirname(name) : /^.*?\\/\\d+-\\d+(?:-again|-moves)?/.exec(name)[0];
  return { name, home, ...JSON.parse(/const RUN: any = (.*);/.exec(fs.readFileSync(home + "/harness.ts", "utf8"))[1]) };
});
const frame = ["view", "page", 0, 0, 10, 10, 0, [["text", 0, 1, 1, 5, 5, 1, []]]];
/** As NSH does since 0.12: of what an app logs, the control characters are left out. */
const logged = (text) => process.stderr.write("[log] " + text.replace(/\\p{Cc}/gu, "") + "\\n");
const say = (run, value) => logged(run.mark + JSON.stringify({ size: run.size, test: run.test, ...value }));
const report = (tests = () => [{ name: "t", status: "passed" }], error = () => undefined) => process.stdout.write(JSON.stringify({ files: runs.map((run) => ({ file: run.name, tests: tests(run), error: error(run) })) }));
try { fs.appendFileSync(${JSON.stringify(path.join(at, "calls.txt"))}, JSON.stringify({ words, cwd: process.cwd() }) + "\\n"); } catch {}
/** Tries to write each of these, and says which of them it could. */
const tryAll = (files) => files.filter((name) => { try { fs.mkdirSync(path.dirname(name), { recursive: true }); fs.writeFileSync(name, "written"); return true; } catch { return false; } });
${script}
`);
  chmodSync(toolchain, 0o755);
  return { root, toolchain, at, calls: () => readFileSync(path.join(at, "calls.txt"), "utf8").split("\n").slice(0, -1).map((line) => JSON.parse(line)) };
}
const SIZES = [{ width: 1000, height: 800, text: 1, safe: null, as: "macos", names: ["macos"] }, { width: 400, height: 300, text: 1.5, safe: { top: 20 }, as: "macos", names: ["macos"] }];
const one = (text = 'import "nsh/test";', turns = [{ at: 8, length: 8, to: "harness" }], name = "tests/a.test.tsx") => ({ name, files: [{ name, text, turns }] });
/** Its own in every process, as several may run these tests at once. */
const JOB = process.pid.toString(16).padStart(8, "0");
const measure = ({ root, toolchain }, given = {}, by = fit) => by.measure({ toolchain, root, job: `${JOB.slice(0, 4)}-${JOB.slice(4)}-4e5f`, tests: [one()], sizes: SIZES, ...given });
const DRAWS = "for (const run of runs) say(run, { step: 'open', tree: [frame], texts: ['Hi'] }); report();";
/** What the toolchain and the harness print, as the marks and the blocks of one test that is called "t". */
const block = (label, ...lines) => [`── ${label}: ${lines.length} items`, ...lines.map((line) => `   ${line}`)];
const texts = (from, above, ...words) => words.flatMap((word, at) => [`Create { id: ${from + at}, kind: Text }`, `Insert { parent: ${above}, child: ${from + at}, before: None }`, `Text { id: ${from + at}, text: "${word}" }`]);
const panel = (id, ...words) => [`Create { id: ${id}, kind: View }`, `Insert { parent: 2, child: ${id}, before: None }`, ...texts(id + 1, id, ...words)];
const MOVING = ["Animation(CreateValue { node: 5, value: 0.0 })", "Animation(StartComposite { animation: 2, spec: Run { node: 5, driver: Timing { to: 1.0, duration_ms: 240.0 } } })"];
const bound = (id) => `AnimationBindings { id: ${id}, bindings: [(Opacity, 5)] }`;
const act = (number, begins, ...drawn) => [{ app: 1, number, begins }, ...drawn, { app: 1, number, done: true }];
const testOf = (name, ...steps) => [{ declares: name }, { fresh: true, case: name }, ...steps.flat(), { over: true }, { ended: true }];
const PROBED = testOf("probe", ...PICTURES.map(([label, lines], at) => act(at + 1, at ? "press id:on" : "open", ...block(label, ...lines))));
const OPENS = (moves) => act(1, "open", ...block("open(App.tsx)", ...(moves ? MOVING : []), ...panel(2, "one", "two", "three"), ...(moves ? [bound(2)] : [])));
const CAME = (moves = false) => testOf("t", OPENS(moves));
/** The same with one more step, and cut short before its end. */
const CUT = testOf("t", OPENS(false), act(2, "wait")).slice(0, -2);
/** In the run that looks at what moves each picture is printed, and beside it, on the other output, it is told how much was drawn, and what the harness tells, always with how often the app has drawn by then: it is closed with its test. The probe comes out as `probe`, and of each test what `script` makes of it; the rest draw as ever. */
const TRACES = (script = `print(run, ${JSON.stringify(CAME())});`, probe = PROBED) => `
let drawn = 0;
let open = false;
const print = (run, lines) => {
  for (const line of lines) {
    if (typeof line === "string") {
      const items = /^── .*: (\\d+) items$/.exec(line)?.[1];
      if (items) process.stderr.write("perf commit: 9 ops, 9µs (list js 9µs), " + items + " mount items, 9 nodes\\n");
      if (items) drawn += 1;
      process.stdout.write(line + "\\n");
      continue;
    }
    if (line.done) open = true;
    if (line.ended) open = false;
    process.stderr.write(run.mark + JSON.stringify({ size: run.size, test: run.test, ...line, drew: open ? [[1, drawn]] : [] }) + "\\n");
  }
};
if (traced) {
  const [run] = runs;
  if (probed) { ${typeof probe === "string" ? probe : `print(run, ${JSON.stringify(probe)});`} }
  else { ${script} }
} else { ${DRAWS} }`;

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
  const dead = { ".nsh/fit/run-dead0000/made-by-nsh-app.json": "{}", ".nsh/fit/run-dead0000/last-failed.json": '["App.test.tsx"]', ".nsh/fit/run-dead0000/0-0/harness.ts": "" };
  const app = lay(DRAWS, { ...dead, [LAST]: '[".nsh/fit/run-dead0000/0-0/App.test.tsx"]' });
  await measure(app);
  assert.deepEqual([lastOf(app), under(app)], ['["App.test.tsx"]', ["test"]]);
  const torn = lay(DRAWS, { ".nsh/fit/run-dead0000/made-by-nsh-app.json": '{"as', [LAST]: '[".nsh/fit/run-dead0000/0-0/App.test.tsx"]' });
  await measure(torn);
  assert.equal(lastOf(torn), null, "nobody can run copies that are gone");
});

test("a list that cannot be put back is kept, and nothing is run until it is", { skip: process.getuid?.() === 0 }, async () => {
  const app = lay(`${DRAWS} fs.writeFileSync("${LAST}", JSON.stringify(names)); fs.chmodSync(path.dirname(runs[0].home), 0o500);`, { [LAST]: '["App.test.tsx"]' });
  const home = path.join(app.root, ".nsh/fit", `run-${JOB}`);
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

test("only what is called as a run is, is taken for one that was cut short", async () => {
  const app = lay(DRAWS);
  const names = ["run-notes", "run-1", "run-DEAD0000", "run-dead00000"];
  for (const name of [...names, "run-dead0000"]) mkdirSync(path.join(app.root, ".nsh/fit", name), { recursive: true });
  assert.equal((await measure(app)).ran, true);
  assert.deepEqual(readdirSync(path.join(app.root, ".nsh/fit")).sort(), [...names].sort());
});

test("a run that was cut short while it made its folders leaves nothing either", async () => {
  const app = lay(DRAWS);
  const [nothing, torn, full] = ["run-dead0000", "run-dead0001", "run-dead0002"].map((name) => path.join(app.root, ".nsh/fit", name));
  for (const home of [nothing, torn, full]) mkdirSync(home, { recursive: true });
  // One was still writing in its folder elsewhere whose that is; in the other one lies more than that.
  const [half, theirs] = [torn, full].map((home) => {
    const aside = mkdtempSync(path.join(realpathSync("/tmp"), "nsh-fit-"));
    writeFileSync(path.join(home, "made-by-nsh-app.json"), JSON.stringify({ aside }));
    writeFileSync(path.join(aside, "made-by-nsh-app.json"), '{"ho');
    return aside;
  });
  writeFileSync(path.join(theirs, "notes.txt"), "x");
  try {
    assert.equal((await measure(app)).ran, true);
    assert.deepEqual([existsSync(path.join(app.root, ".nsh/fit")), existsSync(half), readdirSync(theirs).length], [false, false, 2]);
  } finally {
    for (const folder of [half, theirs]) rmSync(folder, { recursive: true, force: true });
  }
});

test("only what was made here is taken away", async () => {
  const theirs = { ".nsh/fit/layout.json": "a picture of the screen", ".nsh/fit/captures/one.json": "x" };
  const app = lay(DRAWS, theirs);
  symlinkSync(path.join(app.root, ".nsh/fit/captures"), path.join(app.root, ".nsh/fit/linked"));
  for (const name of ["to-come", "8feb709a"]) mkdirSync(path.join(app.root, ".nsh/fit", name));
  assert.equal((await measure(app)).ran, true);
  assert.deepEqual(readdirSync(path.join(app.root, ".nsh/fit")).sort(), ["8feb709a", "captures", "layout.json", "linked", "to-come"], "nor a folder that is still empty, such as one with the name of a commit");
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
  const app = lay(`process.stderr.write('fit-${JOB} {"tree": 1}\\n' + runs[0].mark.replace('${JOB}', 'ffffffff') + '{"size":0,"test":0,"tree":[]}\\n'); say(runs[0], { step: "open", tree: [frame], texts: [] }); say(runs[1], { other: true }); process.stderr.write(runs[0].mark + '{"size":0,"te'); report();`);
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
  assert.deepEqual([done, /^\/private\/tmp\/nsh-fit-\w{12}$/.test(temporary), existsSync(temporary)], [[".nsh/ok", "target/ok", "TMPDIR"], true, false]);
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

test("a look lets the toolchain write what it keeps in the home for every app, and nothing else there", { skip: !canConfine() }, async () => {
  const lost = process.env.HOME;
  const home = path.join(box, "home of the look");
  const own = ["nshms/ok", "builds/0a5f/.used", "target/debug/ok"].map((name) => path.join(home, ".nsh", name));
  const others = [".nsh/bin/nsh", ".nsh/runtime/ok", ".nsh/README.md", ".zshrc", "Documents/ok"].map((name) => path.join(home, name));
  mkdirSync(path.join(home, ".nsh"), { recursive: true });
  try {
    process.env.HOME = home;
    const app = lay(`${DRAWS} fs.writeFileSync(".nsh/done.json", JSON.stringify(tryAll(${JSON.stringify([...own, ...others])})));`);
    const seen = await measure(app, { untouched: true });
    assert.deepEqual([seen.ran, seen.code, JSON.parse(readFileSync(path.join(app.root, ".nsh/done.json"), "utf8"))], [true, null, own]);
  } finally {
    if (lost === undefined) delete process.env.HOME;
    else process.env.HOME = lost;
  }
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

test("a command that does not listen is ended also where nobody can say what runs here", { skip: process.platform === "win32" }, async () => {
  const { PATH } = process.env;
  const from = performance.now();
  process.env.PATH = box;
  try {
    const ended = await run(process.execPath, ["-e", "process.on('SIGTERM', () => {}); setTimeout(() => {}, 60000);"], { timeoutMs: 500 });
    assert.deepEqual([ended.timedOut, ended.signal, performance.now() - from < 12_000], [true, "SIGKILL", true]);
  } finally {
    process.env.PATH = PATH;
  }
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
  assert.deepEqual((await design({ "nsh.json": '{ "theme": "look/theme.json", "appearance": "dark" }', "look/theme.json": css })), { platforms: [], kinds: [], window: null, appearance: "dark", fonts: [], theme: { file: "look/theme.json", both: { card: { value: "14px", line: 4 } }, light: { card: { value: "#fff", line: 6 } }, dark: { card: { value: "#000", line: 9 } } } });
  const inline = await design({ "nsh.json": '{\n "theme": { "cssVars": { "light": {\n  "ring": "#fff" } } } }' });
  assert.deepEqual([inline.theme.file, inline.theme.light, inline.theme.dark], ["nsh.json", { ring: { value: "#fff", line: 3 } }, {}]);
  for (const text of ["not json", '{ "cssVars": [] }', '{ "cssVars": { "light": "x" } }']) assert.deepEqual((await design({ "nsh.json": '{ "theme": "t.json" }', "t.json": text })).theme.light, {});
  assert.deepEqual((await design({ "nsh.json": '{ "theme": "gone.json" }' })).theme, { file: "gone.json", both: {}, light: {}, dark: {} });
});

const usual = [SIZES[1], { ...SIZES[0], usual: true }];
const moving = (app, given = {}, by = fit) => measure(app, { motion: true, sizes: usual, ...given }, by);
const many = (count) => Array.from({ length: count }, (_, at) => one(undefined, undefined, `t/${at}.test.ts`));
const wait = (ms) => `await new Promise((done) => setTimeout(done, ${ms}));`;

test("what moves is looked at once more at the usual size, each file in a run of its own, and only where it is asked for", async () => {
  const facts = path.join(box, "moves.txt");
  const app = lay(TRACES(`fs.appendFileSync(${JSON.stringify(facts)}, JSON.stringify([run.size, run.test, run.motion, run.width]) + "\\n"); print(run, run.test === 1 ? ${JSON.stringify(CAME(true))} : ${JSON.stringify(CAME())}); process.exitCode = 1;`), { [LAST]: '["App.test.tsx"]' });
  const seen = await moving(app, { tests: many(3) });
  assert.deepEqual([seen.ran, seen.code, seen.screens.length], [true, null, 6]);
  const came = (count) => [{ name: "t", whole: true, steps: [{ step: "open", nth: 1, arrivals: [{ texts: ["one", "two", "three"], shown: 3, moving: count }] }] }];
  assert.deepEqual(seen.motion, [{ test: 0, whole: true, cases: came(0) }, { test: 1, whole: true, cases: came(3) }, { test: 2, whole: true, cases: came(0) }], "a run in which a test fails is read like the others");
  assert.deepEqual(readFileSync(facts, "utf8").trim().split("\n").sort().map((line) => JSON.parse(line)), [[1, 0, true, 1000], [1, 1, true, 1000], [1, 2, true, 1000]]);
  const [first, second, ...others] = app.calls().map(({ words }) => words);
  assert.deepEqual([first.includes("--trace"), second[1].endsWith("/probe/probe.test.tsx"), second.slice(2)], [false, true, ["--trace", "--jobs", "1"]], "the probe comes before all others");
  assert.deepEqual(others.map(([word, name, ...rest]) => [word, name.slice(name.indexOf("-moves")), rest.length]).sort(), [0, 1, 2].map((at) => ["test", `-moves/t/${at}.test.ts`, 3]));
  assert.deepEqual([lastOf(app), under(app)], ['["App.test.tsx"]', ["test"]], "nothing of it is left");
  const plain = lay(TRACES());
  assert.deepEqual([(await measure(plain)).motion, plain.calls().length], [null, 1]);
});

test("a file whose tests are all left out has nothing to be seen, and one that goes wrong after the first of them has", async () => {
  const app = lay(TRACES(`print(run, [{ skips: true }]); if (run.test === 1) { process.stderr.write("error t/1.test.ts: Error: load\\n"); process.exitCode = 1; }`));
  assert.deepEqual((await moving(app, { tests: many(2) })).motion.map(({ whole }) => whole), [true, false]);
});

test("where the text is another one than was known, nobody says what stands still, and the sizes count", async () => {
  const old = `process.stderr.write("error: unexpected argument '--trace' found\\n"); process.exit(2);`;
  const other = JSON.parse(JSON.stringify(PROBED).replaceAll("Animation(StartComposite", "Motion(Begin"));
  for (const probe of [old, other, "", "process.kill(process.pid, 'SIGKILL'); setTimeout(() => {}, 9000); await new Promise(() => {});"]) {
    const app = lay(TRACES(undefined, probe));
    const seen = await moving(app, { tests: many(20) });
    assert.deepEqual([seen.ran, seen.code, seen.screens.length, seen.motion, app.calls().length], [true, null, 40, null, 2], "and no more are begun");
  }
  assert.match(logged.at(-1)[1], /^motion, probe: exit /);
});

test("of a file that has not come to its end nothing is told but that, and the others count", async () => {
  const app = lay(TRACES(`if (run.test === 1) { print(run, ${JSON.stringify(CUT)}); } else if (run.test === 2) process.stderr.write("error t/2.test.ts: Error: load\\n"); else print(run, ${JSON.stringify(CAME())});`));
  const seen = await moving(app, { tests: many(14) });
  assert.deepEqual(seen.motion.map(({ whole }) => whole), Array.from({ length: 14 }, (_, at) => ![1, 2].includes(at)));
  assert.deepEqual([seen.motion[1].cases, seen.motion[2].cases], [[], []]);
  assert.deepEqual([1, 2].map((at) => logged.some(([, text]) => text.startsWith(`motion, t/${at}.test.ts: exit `))), [true, true]);
});

test("when time is over no more files are begun or written, and the files that were seen until then count", async () => {
  // One takes too long, and with each of the others a while goes by.
  const copies = path.join(box, "copies.txt");
  const app = lay(TRACES(`fs.appendFileSync(${JSON.stringify(copies)}, fs.readdirSync(".nsh/fit/" + fs.readdirSync(".nsh/fit")[0]).filter((name) => name.endsWith("-moves")).length + "\\n"); print(run, ${JSON.stringify(CUT)}); ${wait(300)} if (run.test === 2) ${wait(20_000)} print(run, ${JSON.stringify(CAME().slice(-2))});`));
  const from = Date.now();
  const seen = await moving(app, { tests: many(200) }, createLocalFit({ log, limitMs: 4500 }));
  const whole = seen.motion.filter((file) => file.whole).map(({ test: at }) => at);
  assert.deepEqual([seen.ran, seen.code, seen.screens.length, seen.motion.length], [true, null, 400, 200]);
  assert.ok(whole.length > 3 && whole.length < 150 && whole.includes(3) && !whole.includes(199), String(whole));
  assert.deepEqual([seen.motion[2].whole, seen.motion[2].cases], [false, []], "nobody knows how the one goes on that was cut short");
  assert.ok(app.calls().filter(({ words }) => words.includes("--trace")).length < 170, "they are not all begun");
  const written = readFileSync(copies, "utf8").trim().split("\n").map(Number);
  assert.ok(written[0] <= 8 && Math.max(...written) <= written.length + 8, "a copy is there when its turn has come, and not before");
  assert.ok(Date.now() - from < 13_000, `${Date.now() - from} ms`);
  const stuck = lay(TRACES(undefined, "await new Promise((done) => setTimeout(done, 60000));"));
  assert.deepEqual([(await moving(stuck, {}, createLocalFit({ log, limitMs: 3000 }))).motion, under(stuck)], [null, []]);
  const slow = lay(`if (traced) process.exit(9); ${DRAWS} setTimeout(() => {}, 60000);`);
  assert.deepEqual([(await moving(slow, {}, createLocalFit({ log, limitMs: 1500 }))).code, slow.calls().length], ["timeout", 1], "nor is it begun then");
});

test("something that goes wrong while somebody looks at what moves takes nothing from what was measured", async () => {
  const app = lay(`if (!traced) fs.writeFileSync(names[0].split("/").slice(0, 3).join("/") + "/probe", "in the way"); ${TRACES()}`);
  const seen = await moving(app);
  assert.deepEqual([seen.ran, seen.code, seen.screens.length, seen.motion, app.calls().length, under(app)], [true, null, 2, null, 1, []]);
  assert.match(logged.at(-1)[1], /^motion: Error: EEXIST/);
});

test("a copy that cannot be written ends nothing that is under way, and nothing is cleared away before the last run is over", async () => {
  const ends = path.join(box, "ends.txt");
  // In the place of the fourth copy lies a file: whoever was to write it fails while three others run.
  const app = lay(`if (!traced) fs.writeFileSync(names[0].split("/").slice(0, 3).join("/") + "/1-3-moves", "in the way"); ${TRACES(`${wait(600)} fs.appendFileSync(${JSON.stringify(ends)}, fs.existsSync(run.name) + "\\n"); print(run, ${JSON.stringify(CAME())});`)}`);
  const { motion } = await moving(app, { tests: many(4) });
  assert.deepEqual([motion.map(({ whole }) => whole), readFileSync(ends, "utf8"), under(app)], [[true, true, true, false], "true\n".repeat(3), []]);
  assert.match(logged.at(-1)[1], /^motion: Error: EEXIST/);
});

const alive = (pid) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};
const until = async (is, ms = 15_000) => {
  for (const end = Date.now() + ms; Date.now() < end && !is(); ) await new Promise((done) => setTimeout(done, 25));
  return is();
};

test("no run that looks at what moves outlives the process that started it, so the lock has to know only that one", { skip: !canConfine() }, async () => {
  const pids = path.join(box, "pids.txt");
  // Each of them is stuck, and has started another one that is as well.
  const app = lay(TRACES(`const { spawn } = await import("node:child_process"); const other = spawn("sleep", ["300"], { stdio: "inherit" }); fs.appendFileSync(${JSON.stringify(pids)}, process.pid + "\\n" + other.pid + "\\n"); process.on("SIGTERM", () => {}); ${wait(300_000)}`));
  const heard = path.join(box, "heard.txt");
  const script = path.join(box, "worker.mjs");
  writeFileSync(script, `import { appendFileSync } from "node:fs";
import { createLocalFit } from ${JSON.stringify(new URL("../../skills/nsh-app/scripts/adapters/local-fit/index.mjs", import.meta.url).href)};
const fit = createLocalFit({ log: { write() {} } });
await fit.measure({ ...${JSON.stringify({ toolchain: app.toolchain, root: app.root, job: "0a1b-2c3d", tests: many(3), sizes: SIZES })}, motion: true, onChild: (pid) => appendFileSync(${JSON.stringify(heard)}, pid + "\\n") });`);
  const worker = spawn(process.execPath, [script], { stdio: "ignore" });
  const begun = () => (existsSync(pids) ? readFileSync(pids, "utf8").trim().split("\n").map(Number) : []);
  assert.equal(await until(() => begun().length === 6), true);
  assert.deepEqual([begun().every(alive), readFileSync(heard, "utf8").trim().split("\n").length], [true, 1], "only the run at the sizes is told of");
  worker.kill("SIGKILL");
  assert.equal(await until(() => !begun().some(alive), 3000), true, "whatever they do about being told to end");
});

test("a run that prints without an end is ended while it does, and nothing of it is written down", async () => {
  const chunk = JSON.stringify(`${"x".repeat(1023)}\n`);
  // A pipe that Node has printed to once does not wait for its reader: when it is full, it is tried again.
  const app = lay(TRACES(`print(run, ${JSON.stringify(CUT)}); const chunk = ${chunk}.repeat(1024); for (;;) try { fs.writeSync(1, chunk); } catch (error) { if (error.code !== "EAGAIN") throw error; }`));
  const from = Date.now();
  let most = 0;
  const looking = setInterval(() => {
    for (const name of readdirSync(app.root, { recursive: true })) most = Math.max(most, lstatSync(path.join(app.root, name), { throwIfNoEntry: false })?.size ?? 0);
  }, 100);
  const { motion } = await moving(app);
  clearInterval(looking);
  assert.deepEqual(motion[0], { test: 0, whole: false, cases: [] });
  assert.ok(most < 1024 * 1024 && Date.now() - from < 30_000, `${most} bytes, ${Date.now() - from} ms`);
  assert.match(logged.at(-1)[1], /^motion, tests\/a\.test\.tsx: exit \S+, too much\n/);
});

test("a run that had to be ended may have had more to say, whatever it had said by then", async () => {
  const ends = ["process.kill(process.pid, 'SIGKILL'); await new Promise(() => {});", `for (;;) try { fs.writeSync(1, "x".repeat(1024 * 1024) + "\\n"); } catch (error) { if (error.code !== "EAGAIN") throw error; }`, wait(60_000), "process.exitCode = 1;"];
  const app = lay(TRACES(`print(run, ${JSON.stringify(CAME())}); switch (run.test) { ${ends.map((end, at) => `case ${at}: { ${end} break; }`).join(" ")} }`));
  const { motion } = await moving(app, { tests: many(4) }, createLocalFit({ log, limitMs: 9000 }));
  assert.deepEqual(motion.map(({ whole, cases }) => [whole, cases.map((one) => one.whole)]), [[false, []], [false, []], [false, []], [true, [true]]]);
});

test("a run is not begun when its copy was ready only after the time was over, nor is the probe", async () => {
  const app = lay(TRACES());
  // The clock goes on by a minute with each file that is written.
  const { now } = performance;
  let ahead = 0;
  const slow = { name: "tests/slow.test.tsx", files: [{ name: "tests/slow.test.tsx", text: 'import "nsh/test";', get turns() {
    ahead += traced ? 5 * 60_000 : 0;
    return [{ at: 8, length: 8, to: "harness" }];
  } }] };
  let traced = false;
  performance.now = () => now.call(performance) + ahead;
  try {
    const seen = await moving(app, { tests: [slow], onChild: () => (traced = true) });
    assert.deepEqual([seen.ran, seen.motion.map(({ whole }) => whole), app.calls().length], [true, [false], 2], "the sizes and the probe, and no more");
    const none = lay(TRACES());
    const late = await moving(none, { onChild: () => (ahead += 20 * 60_000) });
    assert.deepEqual([late.motion, none.calls().length], [null, 1], "nor is anything written for it");
  } finally {
    performance.now = now;
  }
});

test("where the list of what has failed cannot be kept from so many runs, nobody looks at what moves", async () => {
  const app = lay(TRACES(), { [LAST]: '["App.test.tsx"]' });
  const seen = await moving(app, { tests: many(14) }, open);
  assert.deepEqual([seen.ran, seen.motion, seen.screens.length, app.calls().length, lastOf(app)], [true, null, 28, 1, '["App.test.tsx"]']);
});

test("each run is kept from the list where that lies when it begins", { skip: !canConfine() }, async () => {
  const theirs = path.join(box, "theirs");
  mkdirSync(theirs);
  writeFileSync(path.join(theirs, "last-failed.json"), "theirs");
  // While the probe runs somebody puts the toolchain's folder elsewhere.
  const writes = `try { fs.writeFileSync("${LAST}", "ours"); fs.appendFileSync(${JSON.stringify(path.join(box, "wrote.txt"))}, "once "); } catch {}`;
  const app = lay(TRACES(`${writes} print(run, ${JSON.stringify(CAME())});`, `${wait(1500)} print(run, ${JSON.stringify(PROBED)});`), { [LAST]: "before" });
  const looked = moving(app, { tests: many(3) });
  assert.equal(await until(() => existsSync(path.join(app.at, "calls.txt")) && app.calls().length === 2), true);
  rmSync(path.join(app.root, ".nsh/test"), { recursive: true });
  symlinkSync(theirs, path.join(app.root, ".nsh/test"));
  const { motion } = await looked;
  assert.deepEqual([motion.every(({ whole }) => whole), readFileSync(path.join(theirs, "last-failed.json"), "utf8"), existsSync(path.join(box, "wrote.txt"))], [true, "theirs", false]);
});

test("a test that is meant to be still is declared so in the copy for this run, and in no other", async () => {
  const seenIn = path.join(box, "names.txt");
  const text = 'import "nsh/test";\ntest("board", () => {});';
  const quiet = [one(text, [{ at: 8, length: 8, to: "harness" }, { at: text.indexOf('("board"'), length: 0, to: "quiet" }])];
  const says = `for (const run of runs) if (!probed) fs.appendFileSync(${JSON.stringify(seenIn)}, traced + " " + fs.readFileSync(run.name, "utf8").split("\\n")[1] + "\\n");`;
  await moving(lay(`${says} ${TRACES()}`), { tests: quiet });
  assert.deepEqual(readFileSync(seenIn, "utf8").trim().split("\n"), ['false test("board", () => {});', 'false test("board", () => {});', 'true test.quiet("board", () => {});']);
});

test("a look at what moves writes nothing in the app either", { skip: !canConfine() }, async () => {
  const app = lay(TRACES(`const wrote = tryAll(["App.tsx", "../loose.txt"]); print(run, JSON.parse(JSON.stringify(${JSON.stringify(CAME())}).replaceAll(/\\bone\\b/g, wrote.length ? "wrote" : "kept")));`), { "App.tsx": "mine" });
  const { motion } = await moving(app, { untouched: true });
  assert.deepEqual([motion[0].cases[0].steps[0].arrivals[0].texts[0], readFileSync(path.join(app.root, "App.tsx"), "utf8")], ["kept", "mine"]);
});
