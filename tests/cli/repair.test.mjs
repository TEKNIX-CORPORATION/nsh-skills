import assert from "node:assert/strict";
import { execFile, spawn } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, test } from "node:test";
import { fileURLToPath } from "node:url";
import { layDistribution, linkInto } from "../fakes/stub-toolchain.mjs";

const ENTRY = fileURLToPath(new URL("../../skills/nsh-app/scripts/nsh-app.mjs", import.meta.url));
/** The page of upgrade notes is not asked for from a test, neither by the command nor by its worker. */
const NO_NETWORK = `data:text/javascript,${encodeURIComponent('globalThis.fetch=async()=>{throw new TypeError("fetch failed")}')}`;
const APP = 'import { Picker } from "nsh";\nPicker.pick();\n';
const MANIFEST = '{\n  "name": "one",\n  "nsh": ">=0.10, <0.11"\n}\n';
let box;
let app;
let state;

const put = (root, files) => {
  for (const [name, text] of Object.entries(files)) {
    mkdirSync(path.dirname(path.join(root, name)), { recursive: true });
    writeFileSync(path.join(root, name), text);
  }
};

/** A toolchain that no longer has pick(), and nothing older kept: what the app says is all there is to go by. */
beforeEach(() => {
  box = realpathSync(mkdtempSync(path.join(tmpdir(), "nsh repair ")));
  const executable = layDistribution(path.join(box, "home", ".nsh"), { version: "0.11.1", build: "bbb2222" });
  const root = path.dirname(path.dirname(executable));
  const finding = JSON.stringify({ diagnostics: [{ code: "TS2339", severity: "error", file: "App.tsx", line: 2, message: "no pick" }] });
  writeFileSync(
    executable,
    `#!/bin/sh
if [ "$1" = "--version" ]; then cat "${root}/version.txt"; exit 0; fi
printf '%s|%s\\n' "$1" "$(pwd)" >> "${root}/calls.txt"
if [ "$1" = "check" ]; then
  if grep -q "pick()" App.tsx; then echo '${finding}'; exit 1; fi
  echo '{"diagnostics":[]}'
fi
if [ "$1" = "test" ]; then echo "error no test files in .: tests are *.test.tsx" >&2; exit 1; fi
exit 0
`,
  );
  chmodSync(executable, 0o755);
  linkInto(path.join(box, "bin"), executable);
  app = path.join(box, "home", "work", "app");
  // The hook is there already, so that nobody has to be asked about it.
  put(app, { "nsh.json": MANIFEST, "App.tsx": APP, "src/a.ts": "export {};\n", ".agents/hooks/nsh-app.mjs": "" });
  state = path.join(box, "home", ".local", "state", "nsh-skills");
  const now = new Date();
  const day = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  put(path.join(state, "state"), { "settings.json": '{"discovery":false,"guides":false,"self_update":false}', "update.json": JSON.stringify({ sequence: 1, doneOn: day, retryAt: 0, kept: [], expected: [] }) });
});
afterEach(() => rmSync(box, { recursive: true, force: true }));

function call(words) {
  const env = { HOME: path.join(box, "home"), PATH: `${path.join(box, "bin")}:/usr/bin:/bin`, NODE_OPTIONS: `--import ${NO_NETWORK}` };
  return new Promise((resolve, reject) => {
    execFile(process.execPath, [ENTRY, ...words], { cwd: app, env, encoding: "utf8" }, (error, stdout, stderr) => (error || stderr ? reject(error ?? new Error(stderr)) : resolve(JSON.parse(stdout))));
  });
}
const repair = (...words) => call(["repair", "--target", app, ...words]);
const contents = () => Object.fromEntries(readdirSync(app, { recursive: true, withFileTypes: true }).filter((entry) => entry.isFile()).map((entry) => path.join(entry.parentPath ?? entry.path, entry.name)).sort().map((file) => [path.relative(app, file), readFileSync(file, "utf8")]));

test("repair, by command: the copy is handed over, checked, brought back, and undone", async () => {
  const before = contents();
  assert.deepEqual((await call(["start", "--target", app, "--intent", "change"])).steps, ["repair", "proceed"]);
  const first = await repair();
  assert.deepEqual([first.code, first.compared, first.problems.map((item) => item.rule)], ["edit", false, ["TS2339"]]);
  assert.ok(first.work.startsWith(path.join(state, "copies")), first.work);
  assert.deepEqual(contents(), before);
  assert.equal((await repair()).code, "busy_elsewhere", "another session finds it taken");
  assert.equal((await repair("--turn", "another-turn")).code, "turn_over");
  assert.deepEqual((await call(["start", "--target", app, "--intent", "change"])).steps, ["resume_repair", "proceed"]);

  writeFileSync(path.join(first.work, "App.tsx"), APP.replace("pick()", "pickFiles()"));
  const done = await repair("--turn", first.turn);
  assert.deepEqual([done.status, done.code, done.files], ["ok", "repaired", ["App.tsx", "nsh.json"]]);
  assert.deepEqual(contents(), { ...before, "App.tsx": APP.replace("pick()", "pickFiles()"), "nsh.json": MANIFEST.replace(">=0.10, <0.11", "^0.11") });
  assert.deepEqual((await call(["start", "--target", app, "--intent", "change"])).steps, ["proceed"]);

  assert.equal((await repair("--undo")).code, "undone");
  assert.deepEqual(contents(), before);
  assert.equal((await repair("--undo")).code, "nothing_to_undo");
  assert.deepEqual(readdirSync(path.join(state, "copies")), [path.basename(path.dirname(first.work))], "the copy an agent worked in stays for a week");
});

test("nobody was there to hear the answer: the next one to ask gets it, turn and all", async () => {
  const { HOME, PATH } = { HOME: path.join(box, "home"), PATH: `${path.join(box, "bin")}:/usr/bin:/bin` };
  const child = spawn(process.execPath, [ENTRY, "repair", "--target", app], { cwd: app, env: { HOME, PATH, NODE_OPTIONS: `--import ${NO_NETWORK}` }, stdio: ["ignore", "pipe", "ignore"] });
  child.stdout.destroy();
  await new Promise((resolve) => child.on("close", resolve));
  const [name] = readdirSync(path.join(state, "state")).filter((file) => file.startsWith("repair-"));
  const { job, taken } = JSON.parse(readFileSync(path.join(state, "state", name), "utf8"));
  assert.equal(taken, false);
  const heard = await repair();
  assert.deepEqual([heard.code, heard.turn], ["edit", job]);
  assert.equal(JSON.parse(readFileSync(path.join(state, "state", name), "utf8")).taken, true);
  assert.equal((await repair()).code, "busy_elsewhere");
});

test("an answer that nothing came of does not count as having said what it leaves out", async () => {
  const { turn } = await repair();
  assert.equal((await repair("--give-up", "--turn", turn)).code, "unfit");
  const upgrades = () => readFileSync(path.join(box, "home", ".nsh", "calls.txt"), "utf8").split("\n").filter((line) => line.startsWith("upgrade")).length;
  const update = () => call(["start", "--target", app, "--intent", "update"]);
  // Read after the update, and no file that can be read.
  mkdirSync(path.join(app, "Cargo.lock"));
  assert.deepEqual([(await update()).code, upgrades()], ["internal_error", 1]);
  rmSync(path.join(app, "Cargo.lock"), { recursive: true });
  assert.deepEqual([(await update()).update.state, upgrades()], ["done", 1], "the update is told of now, and not made again");
  await update();
  assert.equal(upgrades(), 2);
});

test("two sessions that ask at once are not given the same work, and giving up leaves the app as it was", async () => {
  const before = contents();
  const answers = await Promise.all([repair(), repair(), repair()]);
  const codes = answers.map((item) => item.code).sort();
  assert.deepEqual(codes, ["busy_elsewhere", "busy_elsewhere", "edit"]);
  const { turn } = answers.find((item) => item.code === "edit");
  const given = await repair("--give-up", "--turn", turn);
  assert.deepEqual([given.code, given.reason], ["unfit", "given_up"]);
  assert.deepEqual(contents(), before);
  assert.deepEqual((await call(["start", "--target", app, "--intent", "change"])).steps, ["report_unfit", "proceed"]);
});

test("words that make no sense together are refused before anything is looked at", async () => {
  for (const words of [["--undo", "--give-up"], ["--settled", "--undo"], ["--turn", "../x"], ["--turn"], ["--turn", ""], ["--unknown"], ["undo"]]) {
    assert.deepEqual([(await repair(...words)).code, existsSync(path.join(state, "copies"))], ["bad_request", false], words.join(" "));
  }
  assert.equal((await repair("--give-up")).code, "nothing_open");
  assert.equal((await repair("--turn", "never-given")).code, "turn_over");
  rmSync(path.join(app, "nsh.json"));
  assert.equal((await repair()).code, "nothing_to_do");
  writeFileSync(path.join(app, "nsh.json"), "{");
  assert.equal((await repair()).code, "fix_manifest");
});
