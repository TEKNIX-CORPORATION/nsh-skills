import assert from "node:assert/strict";
import { test } from "node:test";
import { repair } from "../../skills/nsh-app/scripts/core/ask.mjs";
import { begunWith, mending, needed } from "../../skills/nsh-app/scripts/core/editions.mjs";
import { runVerify, verify } from "../../skills/nsh-app/scripts/core/verify.mjs";
import { createWorld } from "../fakes/world.mjs";

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
let jobs = 0;
const ask = (world, phase, lease = null, as = world.deps) => verify(as, { target: "/work/app-a", phase, only: null, lease, job: `ask-${(jobs += 1)}` });
/** What another version of the skill would answer, or null where this one is to go on. */
const other = async (as, lease) => (await begunWith(as, { target: "/work/app-a", lease }))?.();
/** The same machine with `edition` at work, and the one before still to be had. */
const updated = (world, edition = "e2", { gone = false } = {}) => {
  const before = world.edition;
  if (!gone) world.others.set(before, () => before);
  world.others.delete(edition);
  world.edition = edition;
  return world.as(200);
};

test("work goes on with the version it was begun with, and only with that one", async () => {
  const world = createWorld();
  const { lease } = await ask(world, "before");
  assert.equal(await other(world.deps, lease), undefined, "that is this one");
  const newer = updated(world);
  assert.equal(await other(newer, lease), "e1");
  assert.deepEqual([await other(newer, null), await other(newer, "of-nobody")], [undefined, undefined]);
  const next = await ask(world, "before", null, newer);
  assert.equal(await other(newer, next.lease), undefined, "the next work begins with the new one");
  assert.equal(await other(newer, lease), "e1");
  world.others.set("e2", () => "e2");
  assert.equal(await other(world.deps, next.lease), "e2", "also where an older one is at work");
  const { app } = world;
  world.app = { ...app, kind: "none" };
  assert.equal(await other(newer, lease), undefined, "the app is gone");
  world.app = app;
  assert.equal(await other(newer, lease), "e1");
});

test("a version that is not to be had is not run, and trouble on the way to it is no answer", async () => {
  const world = createWorld();
  const { lease } = await ask(world, "before");
  const newer = updated(world, "e2", { gone: true });
  assert.equal(await other(newer, lease), undefined);
  newer.open = async () => { throw new Error("cut off"); };
  assert.equal(await other(newer, lease), undefined);
  assert.ok(world.logged.some(([topic, text]) => topic === "editions" && /cut off/.test(text)));
  // Anybody may have written there, and a name that is none is asked of nobody.
  let asked = 0;
  newer.open = async () => { asked += 1; return null; };
  for (const name of world.store.list("base-")) world.store.write(name, { ...world.store.read(name), edition: { version: "e1" } });
  for (const name of world.store.list("lease-")) world.store.write(name, { ...world.store.read(name), edition: 7 });
  assert.deepEqual([await other(newer, lease), asked], [undefined, 0]);
});

test("why there is nothing to compare with is said, and only where there had been a note", async () => {
  for (const [change, why] of [
    [() => {}, "other_version"],
    [(world) => (world.toolchain.current = { ...world.toolchain.current, build: "ccc" }), "other_toolchain"],
  ]) {
    const world = createWorld();
    const { lease } = await ask(world, "before");
    change(world);
    const as = why === "other_version" ? updated(world) : world.as(200);
    const after = await ask(world, "after", lease, as);
    assert.deepEqual([after.compared, after.note_lost], [false, why]);
    assert.equal("note_lost" in (await ask(world, "after", null, as)), false, "nobody has said which work this is");
    assert.equal("note_lost" in (await ask(world, "after", "of-nobody", as)), false);
  }
});

test("a note that is lost is not made up for by what another piece of work has noted since", async () => {
  const world = createWorld();
  const { lease } = await ask(world, "before");
  const newer = updated(world);
  world.checks.results.check = { ran: true, code: null, findings: [{ rule: "TS1", severity: "error", file: "App.tsx", line: 3, text: "of the first" }] };
  await ask(world, "before", null, newer);
  const after = await ask(world, "after", lease, newer);
  assert.deepEqual([after.code, after.compared, after.note_lost, after.new.map(({ text }) => text)], ["new_problems", false, "other_version", ["of the first"]]);
  assert.deepEqual((({ compared, note_lost }) => [compared, note_lost])(await ask(world, "after", lease, newer)), [false, "other_version"], "nor is it the next time");
});

test("the version is known from the beginning, also while the first look is still under way", async () => {
  const world = createWorld();
  world.checks.ms = 60_000;
  const { code, lease } = await ask(world, "before");
  assert.deepEqual([code, world.store.list("base-")], ["running", []]);
  const newer = updated(world);
  assert.equal(await other(newer, lease), "e1");
  assert.deepEqual(needed(newer), ["e1"]);
  await world.settle();
  assert.equal((await ask(world, "before", lease)).code, "noted", "its answer has waited for it");
});

test("work whose version cannot be run for a while stays its own, and its mistakes are not noted as old ones", async () => {
  const world = createWorld();
  const { lease } = await ask(world, "before");
  const newer = updated(world, "e2", { gone: true });
  world.checks.results.check = { ran: true, code: null, findings: [{ rule: "TS1", severity: "error", file: "App.tsx", line: 3, text: "of its own" }] };
  assert.equal((await ask(world, "after", lease, newer)).note_lost, "other_version");
  const again = await ask(world, "before", lease, newer);
  assert.deepEqual([again.code, again.note_lost], ["already_noted", "other_version"]);
  assert.deepEqual((await ask(world, "after", lease, newer)).new.map(({ text }) => text), ["of its own"]);
  world.others.set("e1", () => "e1");
  assert.equal(await other(newer, lease), "e1");
  // That one runs then, and so does the worker it starts.
  world.edition = "e1";
  assert.equal((await ask(world, "after", lease)).compared, true);
});

test("work that has no note yet and whose version is gone borrows none, and may begin anew", async () => {
  const world = createWorld();
  world.checks.ms = 60_000;
  const { code, lease } = await ask(world, "before");
  await world.settle();
  world.checks.ms = 0;
  const newer = updated(world, "e2", { gone: true });
  await ask(world, "before", null, newer);
  const after = await ask(world, "after", lease, newer);
  assert.deepEqual([code, after.compared, after.note_lost], ["running", false, "other_version"]);
  const second = createWorld();
  second.checks.ms = 60_000;
  const first = await ask(second, "before");
  await second.settle();
  second.checks.ms = 0;
  const next = updated(second, "e2", { gone: true });
  assert.equal((await ask(second, "before", first.lease, next)).code, "noted");
  const compared = await ask(second, "after", first.lease, next);
  assert.deepEqual([compared.compared, "note_lost" in compared], [true, false]);
});

test("work that was found clean and goes on under the same lease stays with its version", async () => {
  const world = createWorld();
  const { lease } = await ask(world, "before");
  assert.deepEqual([(await ask(world, "after", lease)).code, world.store.list("lease-")], ["clean", []]);
  assert.equal(await other(updated(world), lease), "e1");
});

test("what one version has asked for is not looked at by another one, and is told of no other path than the one that is found", async () => {
  const world = createWorld();
  world.checks.ms = 60_000;
  await ask(world, "before");
  const asked = { ...world.store.read("verify-workappa"), job: "late", done: false };
  await world.settle();
  world.store.write("verify-workappa", asked);
  const calls = world.checks.calls.length;
  assert.deepEqual(await runVerify(updated(world), { app: "workappa", job: "late" }), { code: "other_version" });
  assert.deepEqual([world.checks.calls.length, world.store.read("verify-workappa")], [calls, asked]);
  world.edition = "e1";
  world.checks.ms = 0;
  world.store.write("verify-workappa", { ...asked, path: "/tmp/anybody/tool" });
  await runVerify(world.as(300), { app: "workappa", job: "late" });
  assert.deepEqual([...new Set(world.checks.calls.slice(calls).map((call) => call.split(" ")[1]))], ["/opt/tool/bin/tool"]);
  world.store.write("verify-workappa", { ...asked, job: "later", build: "of another", path: "/tmp/anybody/tool" });
  assert.deepEqual(await runVerify(world.as(400), { app: "workappa", job: "later" }), { code: "toolchain_changed" });
});

const mend = (world, more = {}, as = world.deps) => repair(as, { target: "/work/app-a", action: "work", turn: null, force: false, job: `mend-${(jobs += 1)}`, ...more });

test("a repair is ended by the version that is at it, from the moment it is asked for until its answer was heard", async () => {
  const world = createWorld();
  const newer = updated(world);
  const at = (record) => mending(newer, record);
  assert.equal(at("workappa"), null);
  // Its job has come up and nothing is written about the app yet.
  world.store.write("repair-workappa", { job: "j", root: "/work/app-a", edition: "e1", asked: { action: "work", turn: null, force: false }, told: false, taken: false });
  assert.deepEqual([at("workappa"), (await mend(world, {}, newer)).handed()], ["e1", "e1"]);
  // Nobody waits for that answer any more, and the repair that it has opened goes on.
  world.store.write("repair-workappa", { ...world.store.read("repair-workappa"), taken: true });
  assert.equal(at("workappa"), null);
  world.store.write("app-workappa", { repair: { state: "waiting", turn: "t-1", edition: "e1" } });
  assert.equal((await mend(world, { turn: "t-1" }, newer)).handed(), "e1", "by its turn");
  assert.equal((await mend(world, { turn: "t-1", target: "/work" }, { ...newer, apps: { ...newer.apps, inspect: async () => ({ ...world.app, kind: "none", root: null }), around: (target) => (target === "/work" ? ["/work"] : ["/work/app-a", "/work"]) } })).handed(), "e1", "from the top of the repository");
  assert.deepEqual(needed(newer), ["e1"]);
  world.store.write("app-workappa", { repair: null });
  assert.deepEqual([at("workappa"), needed(newer)], [null, []]);
});

test("what is still needed is told for every app: work of the last day, and a repair for as long as it is open", async () => {
  const world = createWorld();
  await ask(world, "before");
  const newer = updated(world, "e3");
  world.store.write("app-workappb", { repair: { state: "waiting", turn: "t-2", edition: "e2" } });
  world.store.write("repair-workappc", { job: "k", root: "/work/app-c", edition: "e0", asked: {}, taken: false });
  world.store.write("app-workappd", { repair: { state: "waiting", turn: "t-3" } });
  assert.deepEqual(needed(newer).sort(), ["e0", "e1", "e2"]);
  await world.clock.sleep(8 * DAY);
  assert.deepEqual(needed(newer).sort(), ["e0", "e2"], "nobody comes back to work of last week, and a repair waits");
});

test("a repair whose version is gone goes on with this one, and the first answer says so", async () => {
  const world = createWorld();
  world.store.write("app-workappa", { repair: { state: "waiting", turn: "t-1", edition: "e1" } });
  const newer = updated(world, "e2", { gone: true });
  world.kinds.repair = async ({ job }) => world.store.write("answer-workappa", { job, result: { status: "ok", code: "nothing_to_do" } });
  assert.deepEqual(await mend(world, { turn: "t-1" }, newer), { status: "ok", code: "nothing_to_do", note_lost: "other_version" });
  world.store.write("app-workappa", { repair: null });
  assert.deepEqual(await mend(world, {}, newer), { status: "ok", code: "nothing_to_do" });
});

test("what the version that is gone had ended itself is told as it was", async () => {
  const world = createWorld();
  const newer = updated(world, "e2", { gone: true });
  world.store.write("app-workappa", { repair: { state: "waiting", turn: "t-1", edition: "e1" } });
  world.store.write("repair-workappa", { job: "j", root: "/work/app-a", edition: "e1", asked: { action: "work", turn: "t-1", force: false }, asker: { pid: 1, started: null }, at: world.clock.now(), told: true, taken: false });
  world.store.write("answer-workappa", { job: "j", result: { status: "ok", code: "repaired" } });
  assert.deepEqual(await mend(world, { turn: "t-1" }, newer), { status: "ok", code: "repaired" });
});
