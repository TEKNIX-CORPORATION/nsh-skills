import assert from "node:assert/strict";
import { test } from "node:test";
import { begunWith } from "../../skills/nsh-app/scripts/core/editions.mjs";
import { verify } from "../../skills/nsh-app/scripts/core/verify.mjs";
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

test("where another piece of work has a note, that one will do, and nothing is said to be lost", async () => {
  const world = createWorld();
  const { lease } = await ask(world, "before");
  const newer = updated(world);
  await ask(world, "before", null, newer);
  const after = await ask(world, "after", lease, newer);
  assert.deepEqual([after.compared, "note_lost" in after], [true, false]);
});
