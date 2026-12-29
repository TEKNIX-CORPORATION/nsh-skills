import assert from "node:assert/strict";
import { test } from "node:test";
import { askedBy, begunWith } from "../../skills/nsh-app/scripts/core/editions.mjs";
import { lookAtSizes, runVerify, verify } from "../../skills/nsh-app/scripts/core/verify.mjs";
import { createWorld } from "../fakes/world.mjs";

const ENTRY = "scripts/nsh-app.mjs";
const DAY = 24 * 60 * 60 * 1000;
let jobs = 0;
const ask = (world, phase, lease = null, as = world.deps) => verify(as, { target: "/work/app-a", phase, only: null, lease, job: `ask-${(jobs += 1)}` });
const other = (as, lease) => begunWith(as, { target: "/work/app-a", lease });
/** The same machine once the skill there is `edition`. */
const updated = (world, edition = "e2") => {
  world.edition = edition;
  return world.as(200);
};

test("each check keeps the version it is done with, once, and lets go of those nobody has come back to for a week", async () => {
  const world = createWorld();
  const { lease } = await ask(world, "before");
  await ask(world, "before", null, updated(world));
  assert.deepEqual([...world.editions.sets.keys()], ["e1", "e2"]);
  const at = world.editions.sets.get("e1").at;
  await world.clock.sleep(5 * DAY);
  await ask(world, "after", lease);
  assert.ok(world.editions.sets.get("e1").at - at >= 5 * DAY, "it is used");
  await world.clock.sleep(4 * DAY);
  await ask(world, "after", lease);
  assert.deepEqual([...world.editions.sets.keys()], ["e1"]);
});

test("a version that cannot be kept holds nobody up", async () => {
  for (const [spoil, said] of [
    [(world) => (world.editions.putCode = "no_room"), /e1: no_room/],
    [(world) => (world.editions.look = async () => { throw new Error("cut off"); }), /cut off/],
    [(world) => (world.editions.clear = async () => { throw new Error("busy"); }), /busy/],
  ]) {
    const world = createWorld();
    spoil(world);
    const { code, lease } = await ask(world, "before");
    const after = await ask(world, "after", lease);
    assert.deepEqual([code, after.code, after.compared, "note_lost" in after], ["noted", "clean", true, false]);
    assert.ok(world.logged.some(([topic, text]) => topic === "editions" && said.test(text)), JSON.stringify(world.logged));
  }
});

test("work goes on with the version it was begun with, and only with that one", async () => {
  const world = createWorld();
  const { lease } = await ask(world, "before");
  assert.equal(await other(world.deps, lease), null, "that is this one");
  const newer = updated(world);
  const kept = await other(newer, lease);
  assert.ok(kept.includes("e1") && kept.endsWith(ENTRY), kept);
  assert.deepEqual([await other(newer, null), await other(newer, "of-nobody")], [null, null]);
  const next = await ask(world, "before", null, newer);
  assert.equal(await other(newer, next.lease), null, "the next work begins with the new one");
  assert.ok(await other(newer, lease));
  assert.ok((await other(world.deps, next.lease)).includes("e2"), "also where an older one is put back");
  const { app } = world;
  world.app = { ...app, kind: "none" };
  assert.equal(await other(newer, lease), null, "the app is gone");
  world.app = app;
  await world.clock.sleep(6 * DAY);
  await other(newer, lease);
  await world.clock.sleep(2 * DAY);
  await ask(world, "before", null, newer);
  assert.ok(world.editions.sets.has("e1"), "it is not taken away from somebody who is just about to run it");
});

test("a version that is not there as it was is not run, nor one without a beginning, and trouble on the way is no answer", async () => {
  const world = createWorld();
  const { lease } = await ask(world, "before");
  const newer = updated(world);
  world.editions.spoil("e1");
  assert.equal(await other(newer, lease), null);
  world.editions.sets.set("e1", { files: new Map([["scripts/core/verify.mjs", ""]]), at: 0 });
  assert.equal(await other(newer, lease), null);
  world.editions.look = async () => { throw new Error("cut off"); };
  assert.equal(await other(newer, lease), null);
  assert.ok(world.logged.some(([topic, text]) => topic === "editions" && /cut off/.test(text)));
});

test("why there is nothing to compare with is said, and only where there had been a note", async () => {
  for (const [change, why] of [
    [() => {}, "other_version"],
    [(world) => (world.toolchain.current = { ...world.toolchain.current, build: "ccc" }), "other_toolchain"],
  ]) {
    const world = createWorld();
    const { lease } = await ask(world, "before");
    change(world);
    const as = updated(world, why === "other_version" ? "e2" : "e1");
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
  assert.ok((await other(newer, lease)).includes("e1"));
  await world.settle();
  assert.equal((await ask(world, "before", lease)).code, "noted", "its answer has waited for it");
});

test("work whose version cannot be run for a while stays its own, and its mistakes are not noted as old ones", async () => {
  const world = createWorld();
  const { lease } = await ask(world, "before");
  const newer = updated(world);
  const kept = world.editions.sets.get("e1");
  world.editions.sets.delete("e1");
  assert.equal(await other(newer, lease), null);
  world.checks.results.check = { ran: true, code: null, findings: [{ rule: "TS1", severity: "error", file: "App.tsx", line: 3, text: "of its own" }] };
  assert.equal((await ask(world, "after", lease, newer)).note_lost, "other_version");
  const again = await ask(world, "before", lease, newer);
  assert.deepEqual([again.code, again.note_lost], ["already_noted", "other_version"]);
  assert.deepEqual((await ask(world, "after", lease, newer)).new.map(({ text }) => text), ["of its own"]);
  world.editions.sets.set("e1", kept);
  assert.ok((await other(newer, lease)).includes("e1"));
  // The copy that is run is e1 itself, and so is the worker it starts.
  world.edition = "e1";
  assert.equal((await ask(world, "after", lease)).compared, true);
});

test("work that has no note yet and whose version is gone borrows none, and may begin anew", async () => {
  const world = createWorld();
  world.checks.ms = 60_000;
  const { code, lease } = await ask(world, "before");
  await world.settle();
  world.checks.ms = 0;
  const newer = updated(world);
  await ask(world, "before", null, newer);
  const after = await ask(world, "after", lease, newer);
  assert.deepEqual([code, after.compared, after.note_lost], ["running", false, "other_version"]);
  const other = createWorld();
  other.checks.ms = 60_000;
  const first = await ask(other, "before");
  await other.settle();
  other.checks.ms = 0;
  const second = updated(other);
  assert.equal((await ask(other, "before", first.lease, second)).code, "noted");
  const compared = await ask(other, "after", first.lease, second);
  assert.deepEqual([compared.compared, "note_lost" in compared], [true, false]);
});

test("a look by itself keeps its version as well: its worker may come up when another one lies there", async () => {
  const world = createWorld();
  await lookAtSizes(world.deps, { target: "/work/app-a", job: "look" });
  assert.deepEqual([...world.editions.sets.keys()], ["e1"]);
});

test("work that was found clean and goes on under the same lease stays with its version", async () => {
  const world = createWorld();
  const { lease } = await ask(world, "before");
  assert.deepEqual([(await ask(world, "after", lease)).code, world.store.list("lease-")], ["clean", []]);
  assert.ok((await other(updated(world), lease)).includes("e1"));
});

test("a version that says it is another one than its name is not run, and one whose use cannot be noted is", async () => {
  const world = createWorld();
  const { lease } = await ask(world, "before");
  const newer = updated(world);
  world.editions.used = async () => { throw new Error("read only"); };
  assert.ok((await other(newer, lease)).includes("e1"));
  assert.ok(world.logged.some(([topic, text]) => topic === "editions" && /read only/.test(text)));
  world.editions.sets.get("e1").files.set(ENTRY, "somebody else's");
  assert.equal(await other(newer, lease), null);
});

test("what one version has asked for is not looked at by another one that has come in its place meanwhile", async () => {
  const world = createWorld();
  world.checks.ms = 60_000;
  await ask(world, "before");
  const asked = { ...world.store.read("verify-workappa"), job: "late", done: false };
  await world.settle();
  world.store.write("verify-workappa", asked);
  const newer = updated(world);
  assert.ok((await askedBy(newer, { app: "workappa", job: "late" })).includes("e1"));
  assert.deepEqual([await askedBy(world.deps, { app: "workappa", job: "late" }), await askedBy(newer, { app: "workappa", job: "of-nobody" })], [null, null]);
  const calls = world.checks.calls.length;
  assert.deepEqual(await runVerify(newer, { app: "workappa", job: "late" }), { code: "other_version" });
  assert.deepEqual([world.checks.calls.length, world.store.read("verify-workappa")], [calls, asked]);
});
