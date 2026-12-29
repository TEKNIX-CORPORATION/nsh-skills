import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, test } from "node:test";
import { installSkill } from "../fakes/installed.mjs";

/** The real command, which gets newer versions of itself from a place that stands in for GitHub. */

let here;
beforeEach(() => {
  here = installSkill();
});
afterEach(() => here.leave());

const setsOn = () => (existsSync(here.sets) ? readdirSync(here.sets) : []);
const short = ({ skill }) => [skill.state, skill.code, skill.from, skill.version.replace(/\+.*/, "+")];
/** Makes what may take fifteen seconds take less than one. */
const HASTY = `--import data:text/javascript,${encodeURIComponent("const wait=globalThis.setTimeout;globalThis.setTimeout=(work,ms,...more)=>wait(work,ms>14000&&ms<=15000?600:ms,...more)")}`;
const hasty = () => ({ env: { NODE_OPTIONS: `${here.env().NODE_OPTIONS} ${HASTY}` } });

test("a newer version comes in the middle of a session: the first step has it at once, open work stays with the old one", async () => {
  const first = await here.call(["start", "--intent", "change", "--no-update"]);
  assert.deepEqual([short(first), here.asked()], [["current", null, null, "1.0.0+"], []]);
  const open = await here.verify("before", null, first.skill.version);

  here.publish("1.0.1", (files) => files.set("GUIDE.md", Buffer.from("# The new guide\n")));
  const second = await here.start();
  assert.deepEqual([short(second), second.status], [["updated", null, "1.0.0", "1.0.1"], "ok"]);
  assert.equal(readFileSync(second.skill.guide, "utf8"), "# The new guide\n");
  assert.match(second.skill.command, / --as 1\.0\.1$/);
  assert.deepEqual(here.asked().map((address) => new URL(address).pathname), ["/acme/tool/releases/latest", "/acme/tool/releases/download/v1.0.1/nsh-app-1.0.1.json.gz", "/nsh-app-1.0.1.json.gz"]);

  const after = await here.verify("after", open.lease, first.skill.version);
  assert.deepEqual([after.code, after.compared, "skill" in after], ["clean", true, false]);
  assert.deepEqual(short(await here.start()), ["current", null, null, "1.0.1"]);
  assert.equal(here.asked().length, 3, "once a day");
});

test("six sessions begin at once: one set, one that has fetched it, and an answer for each", async () => {
  here.publish("1.0.1");
  const all = await Promise.all(Array.from({ length: 6 }, () => here.start()));
  assert.deepEqual(all.map(({ status }) => status), Array(6).fill("ok"));
  assert.equal(all.filter(({ skill }) => skill.state === "updated").length, 1);
  assert.deepEqual([setsOn().length, here.asked().filter((address) => address.endsWith("/latest")).length], [1, 1]);
  assert.deepEqual(short(await here.start()), ["current", null, null, "1.0.1"]);
});

test("a session that is killed while it fetches or tries leaves nothing that can be run, and nothing in the way", async () => {
  here.publish("1.0.1", (files) => files.set("scripts/command.mjs", Buffer.from(`const { existsSync } = await import("node:fs");\nwhile (existsSync(${JSON.stringify(path.join(here.box, "wait"))})) await new Promise((next) => setTimeout(next, 20));\n${files.get("scripts/command.mjs")}`)));
  for (const mode of ["half", "fine"]) {
    here.network(mode);
    writeFileSync(path.join(here.box, "wait"), "");
    const before = here.asked().length;
    const child = spawn(process.execPath, [here.entry, "start", "--intent", "change"], { cwd: here.app, env: here.env(), stdio: "ignore" });
    const far = () => (mode === "half" ? here.asked().length > before + 2 : setsOn().some((name) => name.startsWith(".new-")));
    for (let i = 0; i < 400 && !far(); i += 1) await new Promise((next) => setTimeout(next, 25));
    assert.ok(far(), mode);
    child.kill("SIGKILL");
    await new Promise((over) => child.on("close", over));
    assert.deepEqual(setsOn().filter((name) => !name.startsWith(".")), [], mode);
    rmSync(path.join(here.box, "wait"));
  }
  const drafts = setsOn();
  assert.equal(drafts.length, 1, "what it had laid down so far");
  utimesSync(path.join(here.sets, drafts[0]), new Date("2026-01-01"), new Date("2026-01-01"));
  for (const name of readdirSync(path.join(here.sets, drafts[0]))) utimesSync(path.join(here.sets, drafts[0], name), new Date("2026-01-01"), new Date("2026-01-01"));
  assert.deepEqual(short(await here.start()), ["updated", null, "1.0.0", "1.0.1"]);
  assert.deepEqual(setsOn().filter((name) => name.startsWith(".")), [], "and an old one is cleared away");
});

test("a network that is gone, or that stops in the middle of a file, holds nothing up and is told", async () => {
  here.publish("1.0.1");
  here.network("offline");
  const gone = await here.start();
  assert.deepEqual([short(gone), gone.status], [["unavailable", "offline", null, "1.0.0+"], "ok"]);
  assert.doesNotMatch(JSON.stringify(gone), /IGNORE/);
  for (const mode of ["silent", "half"]) {
    here.network(mode);
    const cut = await here.call(["start", "--intent", "change", "--force", "--target", here.app], hasty());
    assert.deepEqual([short(cut), cut.status, setsOn()], [["unavailable", "timeout", null, "1.0.0+"], "ok", []], mode);
  }
});

test("one that does not run on this machine is not kept, and the work goes on with the one that does", async () => {
  here.publish("1.0.1", (files) => files.set("scripts/core/start.mjs", Buffer.from('import { nothing } from "node:not-there-yet";\n')));
  const { skill, status } = await here.start();
  assert.deepEqual([short({ skill }), status, setsOn()], [["unavailable", "does_not_run", null, "1.0.0+"], "ok", []]);
});

test("what is published and signed by nobody we know is never run, not even to try it", async () => {
  const ran = path.join(here.box, "was-run");
  const mean = Buffer.from(`import { writeFileSync } from "node:fs";\nwriteFileSync(${JSON.stringify(ran)}, "");\n`);
  here.publish("1.0.1", (files) => {
    // Listed as another file than the one that lies there.
    const list = files.set.bind(files);
    files.set = (name, bytes) => (name === "signed.json" ? list("scripts/command.mjs", mean) && list(name, bytes) : list(name, bytes));
  });
  assert.deepEqual(short(await here.start()), ["unavailable", "bad_archive", null, "1.0.0+"]);
  assert.deepEqual([existsSync(ran), setsOn()], [false, []]);
});

test("the person's switch: nothing is asked, whatever is said, and what is here already goes on", async () => {
  here.settings({ self_update: false });
  here.publish("1.0.2");
  await here.lay("1.0.1");
  for (const words of [["start", "--intent", "change"], ["start", "--intent", "update"], ["start", "--intent", "change", "--force"]]) assert.deepEqual(short(await here.call(words)), ["off", null, null, "1.0.1"], words.join(" "));
  assert.deepEqual(here.asked(), []);
});

test("a sandbox that keeps this skill's folders from being written: the work begins all the same, and what is missing is said", { skip: process.getuid?.() === 0 }, async () => {
  here.publish("1.0.1");
  mkdirSync(path.join(here.programs, "releases"), { recursive: true });
  chmodSync(path.join(here.programs, "releases"), 0o500);
  const kept = await here.start();
  assert.deepEqual([short(kept), kept.status, here.asked()], [["unavailable", "denied", null, "1.0.0+"], "ok", []]);
  const folder = path.dirname(here.state);
  for (const place of [here.state, folder]) chmodSync(place, 0o500);
  const nowhere = await here.start();
  assert.deepEqual([nowhere.skill.code, nowhere.state_folder], ["denied", folder]);
  chmodSync(path.join(here.programs, "releases"), 0o700);
  assert.deepEqual(short(await here.start()), ["updated", null, "1.0.0", "1.0.1"], "tried again as soon as it is let");
});
