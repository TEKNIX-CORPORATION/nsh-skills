import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, test } from "node:test";
import { digest } from "../../skills/nsh-app/scripts/lib/signed.mjs";
import { installSkill } from "../fakes/installed.mjs";

/** The real command, installed in a folder of its own, with other versions of the skill beside it. */

const OLD = "raw_color";
let here;
let app;
let box;
let skill;
let programs;
let state;

beforeEach(() => {
  here = installSkill({ settings: { self_update: false } });
  ({ app, box, skill, programs, state } = here);
});
afterEach(() => here.leave());

const install = (version) => here.install(version);
const lay = (version, change) => here.lay(version, change);
const call = (words, options) => here.call(words, options);
const start = () => here.start();
const verify = (phase, lease, as) => here.verify(phase, lease, as);
/** A version that has a rule under a name of its own: with the note of another one everything would be new to it. */
const renamed = (name) => (files) => {
  for (const file of ["scripts/core/audit.mjs", "scripts/core/theme.mjs", "data/audit.json"]) files.set(file, Buffer.from(files.get(file).toString("utf8").replaceAll(`"${OLD}"`, `"${name}"`)));
};

const mine = () => writeFileSync(path.join(app, "App.tsx"), 'import { mount, View } from "nsh";\n\nmount(() => <View class="bg-red-500"><View class="bg-[#123456]" /></View>);\n');

test("a version on the shelf is run in place of the installed copy, and hooks go on running the installed one", async () => {
  const before = await start();
  assert.match(before.skill.version, /^1\.0\.0\+[0-9a-f]{16}$/);
  assert.deepEqual([before.skill.state, before.skill.guide], ["off", path.join(skill, "GUIDE.md")]);
  await lay("1.0.1");
  const { skill: seen, app: found } = await start();
  assert.deepEqual([seen.version, seen.command], ["1.0.1", `node '${path.join(skill, "scripts", "nsh-app.mjs")}' --as 1.0.1`]);
  assert.ok(seen.guide.startsWith(path.join(programs, "releases", "sets")) && existsSync(seen.guide), seen.guide);
  assert.ok(found.pages.every((page) => page.startsWith(path.dirname(seen.guide)) && existsSync(page)), "its own pages");
  const { lease } = await verify("before", null, "1.0.1");
  const read = (prefix) => JSON.parse(readFileSync(path.join(state, readdirSync(state).find((name) => name.startsWith(prefix))), "utf8"));
  assert.deepEqual([read("place-").entry, read("verify-").edition, read(`lease-`).edition, read("base-").edition], [path.join(skill, "scripts", "hook.mjs"), "1.0.1", "1.0.1", "1.0.1"], "also by its worker, which was begun without the shell");
  assert.equal("skill" in (await verify("after", lease, "1.0.1")), false);
});

test("work that was begun with one version of the skill is measured by it to the end, and the next work by the new one", async (t) => {
  const { skill: first } = await start();
  const begun = await verify("before", null, first.version);
  if (begun.steps.audit !== "done") return t.skip("no build of the reader for this machine");
  // The same number as the installed copy has, and other rules: what they are called must not be taken for one.
  await lay("1.0.0", renamed("another_name"));
  await lay("1.0.1", renamed("a_later_name"));
  mine();
  assert.equal((await start()).skill.version, "1.0.1");
  assert.equal((await verify("before", begun.lease, "1.0.1")).code, "already_noted", "its own mistakes must not pass for old ones");
  const found = await verify("after", begun.lease, "1.0.1");
  assert.deepEqual([found.code, found.compared, found.uncompared, found.lease, "skill" in found], ["new_problems", true, [], begun.lease, false]);
  assert.ok(found.new.length > 0 && found.new.every(({ rule, text }) => !["another_name", "a_later_name"].includes(rule) && !text.includes("bg-red-500")), JSON.stringify(found.new));
  writeFileSync(path.join(app, "App.tsx"), 'import { mount, View } from "nsh";\n\nmount(() => <View class="bg-red-500" />);\n');
  const clean = await verify("after", begun.lease, "1.0.1");
  assert.deepEqual([clean.code, clean.earlier > 0], ["clean", true]);
  const next = await verify("before", null, "1.0.1");
  mine();
  const told = async (as) => (await verify("after", next.lease, as)).new.map(({ rule }) => rule);
  assert.ok((await told("1.0.1")).includes("a_later_name"), "the new version is at work");
  assert.ok((await told("1.0.0")).includes("a_later_name"), "whatever an older guide says");
});

test("where the version it was begun with is gone or no longer whole, nothing of it is run, and why nothing is compared is said", async (t) => {
  await lay("1.0.1");
  await lay("1.0.2", renamed("a_later_name"));
  const { lease, steps } = await verify("before", null, "1.0.1");
  if (steps.audit !== "done") return t.skip("no build of the reader for this machine");
  const ran = path.join(box, "was-run");
  const sets = path.join(programs, "releases", "sets");
  const kept = path.join(sets, readdirSync(sets).find((name) => name.startsWith("1.0.1@")));
  const entry = path.join(kept, "skills", "scripts", "command.mjs");
  const [text, list] = [readFileSync(entry, "utf8"), JSON.parse(readFileSync(path.join(kept, "files.json"), "utf8"))];
  const mean = `${text}\nimport("node:fs").then(({ writeFileSync }) => writeFileSync(${JSON.stringify(ran)}, ""));\n`;
  for (const how of ["changed", "changed, and the list on the disk made to fit"]) {
    writeFileSync(entry, mean);
    if (how !== "changed") writeFileSync(path.join(kept, "files.json"), JSON.stringify({ ...list, "scripts/command.mjs": digest(Buffer.from(mean)) }));
    const after = await verify("after", lease, "1.0.1");
    assert.deepEqual([after.compared, after.note_lost, after.skill.version, existsSync(ran)], [false, "other_version", "1.0.2", false], how);
  }
  rmSync(kept, { recursive: true });
  assert.deepEqual([(await verify("after", lease, "1.0.2")).note_lost, "note_lost" in (await verify("after", null, "1.0.2"))], ["other_version", false]);
});

test("a new copy is installed in the middle of the work: a version on the shelf still ends what it began", async (t) => {
  await lay("1.0.1", renamed("another_name"));
  const { lease, steps } = await verify("before", null, "1.0.1");
  if (steps.audit !== "done") return t.skip("no build of the reader for this machine");
  install("1.1.0");
  mine();
  const { skill: now } = await start();
  assert.match(now.version, /^1\.1\.0\+/, "it is newer than what lies there");
  const found = await verify("after", lease, now.version);
  assert.deepEqual([found.compared, found.new.some(({ rule }) => rule === "another_name")], [true, true]);
});

test("a version that cannot be read, that fails or that never comes back: there is one answer all the same, and in time", async () => {
  const program = (text) => (files) => files.set("scripts/command.mjs", Buffer.from(text));
  await lay("1.0.1");
  await lay("1.0.2", program("export const run = (;"));
  assert.equal((await start()).skill.version, "1.0.1");
  await lay("1.0.3", program('export const run = async () => { throw new Error("broken"); };'));
  assert.equal((await start()).skill.version, "1.0.1");
  assert.deepEqual((({ status, code }) => [status, code])(await verify("before", null, "1.0.3")), ["failed", "internal_error"]);
  // Nothing under way any more, and something that never ends. The time is made short here.
  const soon = { NODE_OPTIONS: `--import data:text/javascript,${encodeURIComponent("const wait=globalThis.setTimeout;globalThis.setTimeout=(work,ms,...more)=>wait(work,ms===115000?400:ms,...more)")}` };
  await lay("1.0.4", program("export const run = () => new Promise(() => {});"));
  assert.deepEqual(await call(["start", "--intent", "change"], { env: soon }), { v: 1, status: "failed", code: "internal_error" });
  await lay("1.0.5", program("export const run = () => new Promise(() => setInterval(() => {}, 1000));"));
  assert.deepEqual(await call(["start", "--intent", "change"], { env: soon }), { v: 1, status: "failed", code: "internal_error" });
});

test("a sandbox that lets the state be written and not the programs: what is there is used, and what is missing is said", { skip: process.getuid?.() === 0 }, async (t) => {
  chmodSync(programs, 0o500);
  const noted = await verify("before");
  if (noted.steps.audit === "unsupported") return t.skip("no build of the reader for this machine");
  assert.deepEqual([noted.code, noted.steps.audit], ["noted", "done"]);
  assert.equal((await verify("after", noted.lease)).code, "clean");
  chmodSync(programs, 0o700);
  rmSync(path.join(programs, "tools"));
  chmodSync(programs, 0o500);
  const without = await verify("before");
  assert.deepEqual([without.code, without.steps.audit, without.steps.check], ["partly_noted", "denied", "done"]);
  assert.deepEqual([(await start()).status, readdirSync(programs)], ["ok", []]);
});

test("whatever lies in the way, a newer version still comes: a pipe for the settings, and an installed copy that cannot be read whole", { skip: process.platform === "win32" && "there are no pipes" }, async () => {
  here.publish("1.0.1");
  rmSync(path.join(state, "settings.json"));
  execFileSync("/usr/bin/mkfifo", [path.join(state, "settings.json")]);
  mkdirSync(path.join(skill, "extra"));
  symlinkSync(path.join(box, "nowhere"), path.join(skill, "extra", "gone"));
  execFileSync("/usr/bin/mkfifo", [path.join(skill, "extra", "pipe")]);
  const { skill: seen } = await here.call(["start", "--intent", "change"], { env: { NSH_NEWEST: "0.11.1" } });
  assert.deepEqual([seen.version, seen.state, seen.from], ["1.0.1", "updated", "1.0.0"]);
});

test("a copy with a link in it does its work, and never takes what it found for its own finding of later", { skip: process.platform === "win32" && "links" }, async () => {
  symlinkSync(path.join(box, "nowhere"), path.join(skill, "extra"));
  const { status, skill: seen } = await start();
  assert.equal(status, "ok");
  const { lease, code } = await verify("before", null, seen.version);
  assert.equal(code, "noted");
  const after = await verify("after", lease, seen.version);
  assert.equal(after.note_lost, "other_version");
});

test("a job of a copy that was replaced meanwhile finds nothing in its name", async () => {
  const { skill: seen } = await start();
  const { lease } = await verify("before", null, seen.version);
  const name = readdirSync(state).find((file) => file.startsWith("verify-"));
  const record = JSON.parse(readFileSync(path.join(state, name), "utf8"));
  const job = (edition, id) => {
    writeFileSync(path.join(state, name), JSON.stringify({ ...record, job: id, edition, done: false, result: null }));
    const words = ["--kind", "verify", "--job", id, "--app", name.slice("verify-".length, -".json".length), "--home", skill, "--edition", edition];
    execFileSync(process.execPath, [path.join(skill, "scripts", "worker.mjs"), ...words], { cwd: app, env: here.env() });
    return JSON.parse(readFileSync(path.join(state, name), "utf8")).done;
  };
  assert.ok(lease);
  assert.equal(job(seen.version, "j-1"), true);
  writeFileSync(path.join(skill, "GUIDE.md"), "another one");
  assert.equal(job(seen.version, "j-2"), false);
});
