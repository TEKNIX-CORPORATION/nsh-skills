import assert from "node:assert/strict";
import { test } from "node:test";
import { createWorld } from "../fakes/world.mjs";

const HOUR = 60 * 60 * 1000;
const NAME = "repair-one";
/** Sessions 200 and 300 are running. */
function running() {
  const world = createWorld();
  for (const pid of [200, 300]) world.processes.table.set(pid, `start-${pid}`);
  return world;
}
const lasting = (world, pid) => world.as(pid).lockFor(NAME, { expires: false });

test("a job that slept for a night is still the holder where it may be, and not where it may not", async () => {
  for (const [expires, holder] of [[false, "a"], [true, null]]) {
    const world = running();
    const lock = world.as(200).lockFor(NAME, { expires });
    assert.ok(lock.acquire("a"));
    await world.clock.sleep(9 * HOUR);
    assert.equal(world.as(300).lockFor(NAME, { expires }).holder(), holder);
    assert.equal(world.as(300).lockFor(NAME, { expires }).acquire("b"), holder === null);
  }
});

test("where nobody can say when a process began, only a lock that never goes by the clock outlasts a night", async () => {
  for (const [expires, holder] of [["never", "a"], [false, null], [true, null]]) {
    const world = createWorld();
    for (const pid of [200, 300]) world.processes.table.set(pid, null);
    const lock = (pid) => world.as(pid).lockFor(NAME, { expires });
    assert.ok(lock(200).acquire("a"));
    await world.clock.sleep(9 * HOUR);
    assert.equal(lock(300).holder(), holder, String(expires));
    world.processes.table.delete(200);
    assert.equal(lock(300).holder(), null, "it is dead");
  }
});

test("a dead holder is succeeded at once, however its lock was meant to last", () => {
  const world = running();
  assert.ok(lasting(world, 200).acquire("a"));
  world.processes.table.delete(200);
  assert.equal(lasting(world, 300).holder(), null);
  assert.ok(lasting(world, 300).acquire("b"));
});

test("where no one can say when a process began, a lock ends in time after all: its number may be another's by now", async () => {
  const world = running();
  const lock = lasting(world, 200);
  world.processes.table.set(200, null);
  assert.ok(lock.acquire("a"));
  await world.clock.sleep(HOUR / 2);
  assert.equal(lasting(world, 300).holder(), "a");
  await world.clock.sleep(HOUR / 2);
  assert.equal(lasting(world, 300).holder(), null);
  assert.ok(lasting(world, 300).acquire("b"));
});

test("a holder that says it is still at it keeps the lock, and one that lost it does not get it back that way", async () => {
  const world = running();
  const lock = world.as(200).lockFor(NAME);
  assert.ok(lock.acquire("a"));
  for (let i = 0; i < 4; i += 1) {
    await world.clock.sleep(HOUR / 2);
    lock.renew("a");
  }
  assert.equal(world.as(300).lockFor(NAME).holder(), "a");
  await world.clock.sleep(HOUR);
  const next = world.as(300).lockFor(NAME);
  assert.ok(next.acquire("b"));
  lock.renew("a");
  lock.release("a");
  assert.deepEqual([next.holder(), next.owns("b"), lock.owns("a")], ["b", true, false]);
});

test("one job started twice holds a lock only where it took it: the first of the two has lost it", async () => {
  const world = running();
  const first = lasting(world, 200);
  assert.ok(first.acquire("a"));
  // Nobody can say when it began, and it slept for too long.
  world.processes.table.set(200, null);
  world.processes.table.delete(200);
  const second = lasting(world, 300);
  assert.ok(second.acquire("a"));
  assert.deepEqual([first.owns("a"), second.owns("a")], [false, true]);
  first.renew("a");
  first.attachChild("a", 200);
  first.release("a");
  assert.deepEqual([second.owns("a"), second.holder()], [true, "a"]);
  assert.equal(lasting(world, 300).owns("a"), false, "the job's name alone is no key to it");
});
