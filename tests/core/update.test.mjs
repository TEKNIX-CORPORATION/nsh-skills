import assert from "node:assert/strict";
import { test } from "node:test";
import { start } from "../../skills/nsh-app/scripts/core/start.mjs";
import { ensureUpdated, readUpdate, runUpdate } from "../../skills/nsh-app/scripts/core/update.mjs";
import { createWorld } from "../fakes/world.mjs";

let jobs = 0;
const nextJob = () => `job-${(jobs += 1)}`;
const ensure = (world, options = {}) => ensureUpdated(world.deps, { job: nextJob(), force: false, until: world.clock.now() + 90_000, ...options });
const upgrades = (world) => world.toolchain.calls.filter((call) => call.startsWith("upgrade")).length;

test("second start on the same day skips, a new day does not", async () => {
  const world = createWorld({ now: "2026-03-10T23:59:00" });
  assert.equal((await ensure(world)).state, "done");
  assert.equal((await ensure(world)).state, "current");
  assert.equal(upgrades(world), 1);
  world.clock.set("2026-03-11T00:01:00");
  assert.equal((await ensure(world)).state, "done");
  assert.equal(upgrades(world), 2);
});

test("a clock set back or a new time zone costs one run, never a loop", async () => {
  const world = createWorld({ now: "2026-03-10T10:00:00" });
  await ensure(world);
  world.clock.set("2026-03-09T10:00:00");
  assert.equal((await ensure(world)).state, "done");
  assert.equal((await ensure(world)).state, "current");
  world.clock.pretendDay("2026-03-12");
  assert.equal((await ensure(world)).state, "done");
  assert.equal((await ensure(world)).state, "current");
  assert.equal(upgrades(world), 3);
});

test("a retry pause set by a clock that was ahead does not block for years", async () => {
  const world = createWorld({ now: "2036-01-01T10:00:00" });
  world.toolchain.published = null;
  world.toolchain.upgradeResult = { ok: false, code: "offline" };
  assert.equal((await ensure(world)).state, "failed");
  world.clock.set("2026-03-10T10:00:00");
  assert.notEqual((await ensure(world)).state, "postponed");
});

test("a forced update ignores the stamp and joins a live job", async () => {
  const world = createWorld();
  await ensure(world);
  assert.equal((await ensure(world, { force: true })).state, "done");
  assert.equal(upgrades(world), 2);
  world.clock.set("2026-03-11T09:00:00");
  const both = await Promise.all([ensure(world), ensure(world, { force: true })]);
  assert.deepEqual(both.map((item) => item.state), ["done", "done"]);
  assert.equal(upgrades(world), 3);
});

test("ten sessions in the same second run one upgrade", async () => {
  const world = createWorld();
  const all = await Promise.all(Array.from({ length: 10 }, () => ensure(world)));
  assert.ok(all.every((item) => item.state === "done" || item.state === "current"), JSON.stringify(all));
  assert.equal(upgrades(world), 1);
});

test("a job that starts late sees that another one finished today", async () => {
  const world = createWorld();
  // Two sessions saw no stamp; one worker is done before the other gets the lock.
  assert.equal((await runUpdate(world.deps, { job: "early", force: false })).code, "upgraded");
  assert.equal((await runUpdate(world.as(200), { job: "late", force: false })).code, "already_done");
  assert.equal(upgrades(world), 1);
  assert.equal(world.deps.lock.holder(), null);
});

test("the lock outlives its worker while the upgrade it started still runs", async () => {
  const world = createWorld();
  const dead = world.as(200);
  assert.ok(dead.lock.acquire("dead"));
  world.processes.table.set(4242, "start-4242");
  dead.lock.attachChild("dead", 4242);
  world.processes.table.delete(200);
  assert.equal(world.deps.lock.holder(), "dead");
  assert.equal(world.deps.lock.acquire("mine"), false);
  world.processes.table.delete(4242);
  assert.equal(world.deps.lock.acquire("mine"), true);
});

test("a process number given to another program does not keep the lock", async () => {
  const world = createWorld();
  assert.ok(world.as(200).lock.acquire("dead"));
  world.processes.table.set(200, "another program");
  assert.equal(world.deps.lock.holder(), null);
  assert.equal(world.deps.lock.acquire("mine"), true);
});

test("two sessions that find the same dead holder cannot both succeed it", async () => {
  const world = createWorld();
  assert.ok(world.as(200).lock.acquire("dead"));
  world.processes.table.delete(200);
  world.processes.table.set(300, "start-300");
  const [first, second] = [world.deps.lock, world.as(300).lock];
  // Both have read the dead entry before either writes.
  const create = world.store.create;
  let nested = null;
  world.store.create = (name, value) => {
    world.store.create = create;
    nested = second.acquire("second");
    return create(name, value);
  };
  assert.equal(first.acquire("first"), false);
  assert.equal(nested, true);
  assert.equal(first.holder(), "second");
});

test("a worker that lost its lock does not overwrite the new holder's result", async () => {
  const world = createWorld();
  world.toolchain.upgradeMs = 50 * 60 * 1000;
  const slow = runUpdate(world.as(200), { job: "slow", force: false });
  await world.clock.sleep(46 * 60 * 1000);
  assert.equal(world.deps.lock.holder(), null);
  world.toolchain.upgradeMs = 10;
  assert.equal((await runUpdate(world.deps, { job: "new", force: false })).code, "upgraded");
  const kept = JSON.stringify(readUpdate(world.store));
  assert.equal((await slow).code, "superseded");
  assert.equal(JSON.stringify(readUpdate(world.store)), kept);
});

test("offline: work goes on, nothing is stamped, and it does not retry on every start", async () => {
  const world = createWorld();
  world.toolchain.published = null;
  world.toolchain.upgradeResult = { ok: false, code: "offline" };
  const first = await ensure(world);
  assert.deepEqual([first.state, first.code], ["failed", "offline"]);
  assert.equal(readUpdate(world.store).doneOn, null);
  assert.equal((await ensure(world)).state, "postponed");
  assert.equal(upgrades(world), 1);
  await world.clock.sleep(11 * 60 * 1000);
  world.toolchain.published = { version: "0.11.1", build: "bbb" };
  world.toolchain.upgradeResult = { ok: true };
  assert.equal((await ensure(world)).state, "done");
});

test("a new version without its runtimes is not done, and the next run still knows what is missing", async () => {
  const world = createWorld({ toolchain: { current: { components: ["android", "web"] } } });
  world.toolchain.dropsComponents = true;
  world.toolchain.restores = false;
  const first = await ensure(world);
  assert.deepEqual([first.state, first.code, first.to], ["failed", "components_missing", "0.11.1"]);
  assert.equal(readUpdate(world.store).doneOn, null);
  world.toolchain.restores = true;
  await world.clock.sleep(11 * 60 * 1000);
  assert.equal((await ensure(world)).state, "done");
  assert.deepEqual(world.toolchain.current.components, ["android", "web"]);
});

test("a crash between the upgrade and the result still remembers the runtimes", async () => {
  const world = createWorld({ toolchain: { current: { components: ["ios"] } } });
  world.toolchain.upgrade = async () => {
    world.toolchain.current = { ...world.toolchain.current, version: "0.11.1", build: "bbb", components: [] };
    throw new Error("killed");
  };
  assert.equal((await ensure(world)).state, "failed");
  assert.deepEqual(readUpdate(world.store).expected, ["ios"]);
});

test("an upgrade that arrived whole counts even when its exit code says otherwise", async () => {
  const world = createWorld();
  world.toolchain.upgradeResult = { ok: false, code: "failed" };
  assert.deepEqual([(await ensure(world)).state, readUpdate(world.store).code], ["done", "upgraded"]);
});

test("a slow upgrade goes on in the background and finishes after the session left", async () => {
  const world = createWorld({ now: "2026-03-10T23:58:00" });
  world.toolchain.upgradeMs = 5 * 60 * 1000;
  const before = world.clock.now();
  assert.equal((await ensure(world)).state, "running");
  assert.ok(world.clock.now() - before <= 91_000);
  // The next day starts while the old job is still at work: join it, do not start another.
  await world.clock.sleep(60 * 1000);
  assert.equal(world.clock.day(), "2026-03-11");
  await ensure(world);
  assert.equal(upgrades(world), 1);
  await world.settle();
  assert.equal(readUpdate(world.store).code, "upgraded");
  // It began yesterday, so today still gets its own run.
  assert.equal(readUpdate(world.store).doneOn, "2026-03-10");
});

test("an upgrade waits for whoever is at work, in whichever app and however it was asked for", async () => {
  const world = createWorld();
  world.deps.leases.hold("b", "one", "/work/b");
  world.deps.leases.hold("check-b", "job", "/work/b");
  world.deps.leases.hold("a", "one", "/work/a");
  for (const force of [false, true]) {
    const { state, used_by } = await ensure(world, { force });
    assert.deepEqual([state, used_by, upgrades(world)], ["postponed", ["/work/a", "/work/b"], 0]);
  }
  world.deps.leases.release("b", "one");
  world.deps.leases.release("check-b", "job");
  assert.equal((await ensure(world, { force: true })).code, "in_use", "another session may be editing the very app it is asked for from");
  world.deps.leases.release("a", "one");
  const after = await ensure(world, { force: true });
  assert.deepEqual([after.state, "used_by" in after], ["done", false]);
});

test("a job that dies while another has just failed leaves nobody believing that theirs was lost", async () => {
  const world = createWorld();
  world.toolchain.published = null;
  world.toolchain.upgradeResult = { ok: false, code: "offline" };
  await ensure(world);
  assert.ok(world.deps.lock.acquire("dies"));
  const waits = ensure(world);
  await Promise.resolve();
  world.deps.lock.release("dies");
  assert.equal((await waits).state, "postponed");
});

test("of two that began together, the second does not ask again when the first has just failed", async () => {
  const world = createWorld();
  world.toolchain.published = null;
  world.toolchain.upgradeResult = { ok: false, code: "offline" };
  assert.equal((await runUpdate(world.deps, { job: "one", force: false })).code, "offline");
  const { sequence, retryAt } = readUpdate(world.store);
  await world.clock.sleep(1000);
  assert.equal((await runUpdate(world.deps, { job: "two", force: false })).code, "offline");
  assert.deepEqual([upgrades(world), readUpdate(world.store).sequence, readUpdate(world.store).retryAt], [1, sequence, retryAt]);
  await runUpdate(world.deps, { job: "three", force: true });
  assert.equal(upgrades(world), 2);
});

test("a lease left by a killed session expires", async () => {
  const world = createWorld();
  world.deps.leases.hold("b", "one", "/work/b");
  await world.clock.sleep(61 * 60 * 1000);
  assert.equal((await ensure(world)).state, "done");
});

test("no upgrade without a kept copy of the build it replaces", async () => {
  const world = createWorld({ toolchain: { current: { channel: "nightly", build: "ccc-2026-03-01" } } });
  world.toolchain.keepResult = { ok: false, code: "failed" };
  assert.deepEqual([(await ensure(world)).code, upgrades(world)], ["keep_failed", 0]);
  world.toolchain.keepResult = { ok: true };
  await ensure(world, { force: true });
  assert.ok(world.toolchain.calls.includes("keep 0.10.1-ccc-2026-03-01"));
  assert.ok(world.toolchain.calls.includes("upgrade nightly"));
});

test("old copies go, but never one an app has fallen back to", async () => {
  const world = createWorld();
  world.store.write("app-old", { fallback: { id: "0.10.1-aaa" } });
  world.store.write("app-open", { fallback: null, repair: { old: { id: "0.11.0-bbb" } } });
  world.store.write("app-done", { undo: { old: { id: "0.12.0-ccc" } } });
  const builds = ["bbb", "ccc", "ddd", "eee", "fff", "ggg"];
  for (const [index, build] of builds.entries()) {
    world.toolchain.published = { version: `0.1${index + 1}.0`, build };
    await ensure(world, { force: true });
  }
  assert.deepEqual(readUpdate(world.store).kept.map((item) => item.id), ["0.15.0-fff", "0.14.0-eee", "0.12.0-ccc", "0.11.0-bbb", "0.10.1-aaa"]);
  assert.deepEqual(world.toolchain.calls.filter((call) => call.startsWith("discard")), ["discard 0.13.0-ddd"]);
});

test("an installation the skill may not change is reported once a day and left alone", async () => {
  const can = { install: false, upgrade: false, components: false, keep: false };
  const world = createWorld({ toolchain: { can, current: { manager: "mise" } } });
  const first = await ensure(world);
  assert.deepEqual([first.state, first.code, first.hint], ["done", "report_only", "mise"]);
  assert.deepEqual(world.toolchain.calls, []);
  assert.equal((await ensure(world)).state, "current");
});

test("no toolchain: it is installed, and a machine without an installer says so", async () => {
  const world = createWorld({ toolchain: { missing: true } });
  assert.deepEqual([(await ensure(world)).code, world.toolchain.calls], ["installed", ["install 0.11.1"]]);
  const none = createWorld({ toolchain: { missing: true, can: { install: false } } });
  assert.equal((await ensure(none)).code, "no_installer");
});

test("state that cannot be written means no upgrade at all, not one on every start", async () => {
  const world = createWorld();
  world.store.broken = true;
  assert.deepEqual([(await ensure(world)).code, upgrades(world)], ["state_unwritable", 0]);
});

test("a damaged state file is read as no state", async () => {
  const world = createWorld();
  for (const text of ["", "{", "null", "[]", '"text"', '{"sequence":"9"}', '{"sequence":2,"kept":5,"expected":"x"}']) {
    world.store.files.set("update", text);
    world.store.files.set("lock-update-7", text);
    assert.ok(["done", "current"].includes((await ensure(world, { force: true })).state), text);
  }
});

test("a worker that dies without a word is reported, not waited for", async () => {
  const world = createWorld();
  world.processes.launch = function launch() {
    this.launches += 1;
    return { running: () => false };
  };
  world.deps = world.as(100);
  const before = world.clock.now();
  assert.equal((await ensure(world)).code, "worker_lost");
  assert.ok(world.clock.now() - before < 5_000);
});

test("the second app opened on the same day is still checked", async () => {
  const world = createWorld();
  const ask = () => start(world.deps, { target: "/x", intent: "change", force: false, job: nextJob(), until: world.clock.now() + 90_000 });
  assert.deepEqual((await ask()).steps, ["proceed"]);
  world.app = { kind: "app", root: "/work/app-b", range: ">=0.10, <0.11", rangeInvalid: false };
  const second = await ask();
  assert.equal(second.update.state, "current");
  assert.deepEqual(second.steps, ["repair", "proceed"]);
});

test("a session starts the look for libraries after the update, and does not wait for it", async () => {
  const world = createWorld();
  world.index.add({ id: 7, name: "someone/kit" });
  // It takes as long as the test says, and not as many turns as `start` happens to.
  const { search } = world.index;
  let goOn;
  const held = new Promise((resolve) => (goOn = resolve));
  world.index.search = (words) => held.then(() => search(words));
  const ask = () => start({ ...world.deps }, { target: "/work/app-a", intent: "change", force: false, job: "s1", until: world.clock.now() + 90_000 });
  const first = await ask();
  assert.deepEqual(world.processes.kinds, ["update", "discovery"]);
  assert.deepEqual(first.libraries, { state: "started", code: null, news: [] });
  assert.equal((await ask()).libraries.state, "running");
  goOn();
  await world.settle();
  const later = await ask();
  assert.deepEqual(later.libraries, { state: "current", code: "searched", news: [{ name: "someone/kit", components: 12 }] });
  assert.deepEqual(world.processes.kinds, ["update", "discovery"]);
});

test("reading, and a machine without the toolchain, start no look for libraries", async () => {
  const world = createWorld();
  const asked = await start(world.deps, { target: "/work/app-a", intent: "read", force: true, job: "s1", until: world.clock.now() + 90_000 });
  assert.equal(asked.libraries.state, "skipped");
  const bare = createWorld({ toolchain: { missing: true, can: { install: false } } });
  assert.equal((await start(bare.deps, { target: "/work/app-a", intent: "change", force: false, job: "s1", until: bare.clock.now() + 90_000 })).libraries.state, "skipped");
  assert.ok(![...world.processes.kinds, ...bare.processes.kinds].includes("discovery"));
});

test("asked for an update, told that it takes longer, asked again: that one's end is told, and no other begins", async () => {
  const world = createWorld();
  world.toolchain.upgradeMs = 5 * 60_000;
  assert.equal((await ensure(world, { force: true })).state, "running");
  await world.settle();
  const second = await ensure(world, { force: true });
  assert.deepEqual([second.state, second.from, second.to, world.processes.launches], ["done", "0.10.1", "0.11.1", 1]);
  world.toolchain.upgradeMs = 1000;
  assert.deepEqual([(await ensure(world, { force: true })).state, world.processes.launches], ["done", 2], "asked for once more, it is another one");

  // One that nobody asked after for hours is no answer to somebody who asks for an update now.
  const later = createWorld();
  later.toolchain.upgradeMs = 5 * 60_000;
  assert.equal((await ensure(later)).state, "running");
  await later.settle();
  await later.clock.sleep(2 * 60 * 60_000);
  later.toolchain.upgradeMs = 1000;
  assert.deepEqual([(await ensure(later, { force: true })).state, later.processes.launches], ["done", 2]);

  // Nor is the one of the day, which nobody had asked for, however fresh it is.
  const daily = createWorld();
  daily.toolchain.upgradeMs = 5 * 60_000;
  assert.equal((await ensure(daily)).state, "running");
  await daily.settle();
  daily.toolchain.upgradeMs = 1000;
  assert.deepEqual([(await ensure(daily, { force: true })).state, daily.processes.launches], ["done", 2]);

  // One that failed is tried again when asked.
  const failed = createWorld();
  failed.toolchain.upgradeMs = 5 * 60_000;
  failed.toolchain.published = null;
  failed.toolchain.upgradeResult = { ok: false, code: "offline" };
  assert.equal((await ensure(failed, { force: true })).state, "running");
  await failed.settle();
  await ensure(failed, { force: true });
  assert.equal(failed.processes.launches, 2);

  // Also where the one before it did work out, a moment ago.
  const again = createWorld();
  assert.equal((await ensure(again)).state, "done");
  again.toolchain.upgradeMs = 5 * 60_000;
  again.toolchain.published = null;
  again.toolchain.upgradeResult = { ok: false, code: "offline" };
  assert.equal((await ensure(again, { force: true })).state, "running");
  await again.settle();
  assert.notEqual((await ensure(again, { force: true })).state, "done");
  assert.equal(again.processes.launches, 3);
});

test("an update that was asked for and whose end nobody heard is told of once more, and not made again", async () => {
  const world = createWorld();
  const cut = { ...world.deps, whenTold: () => {} };
  const ask = (deps) => ensureUpdated(deps, { job: nextJob(), force: true, until: world.clock.now() + 90_000 });
  assert.equal((await ask(cut)).state, "done");
  for (const deps of [cut, world.deps]) {
    const { state, from, to } = await ask(deps);
    assert.deepEqual([state, from, to, upgrades(world)], ["done", "0.10.1", "0.11.1", 1]);
  }
  await ask(world.deps);
  assert.equal(upgrades(world), 2);

  // Somebody who hears of an earlier one last does not take back what was heard since.
  const late = createWorld();
  const works = [];
  await ask({ ...late.deps, whenTold: (work) => works.push(work) });
  await ask(late.deps);
  await ask(late.deps);
  assert.equal(upgrades(late), 2);
  for (const work of works) work();
  await ask(late.deps);
  assert.equal(upgrades(late), 3);
});

test("whatever writes into the installation holds the lock, also after the job that started it has died", async () => {
  const STARTED = {
    install: (world) => (world.toolchain.current = null),
    restoreComponents: (world) => {
      world.toolchain.current.components = ["web"];
      world.toolchain.dropsComponents = true;
    },
  };
  for (const [what, prepare] of Object.entries(STARTED)) {
    const world = createWorld();
    prepare(world);
    // Another one than the fake's own upgrade starts.
    world.processes.table.set(4300, "start-4300");
    world.toolchain[what] = async (...given) => {
      given.at(-1).onChild(4300);
      for (const pid of world.processes.table.keys()) if (pid > 1000 && pid !== 4300) world.processes.table.delete(pid);
      return new Promise(() => {});
    };
    const deps = { ...world.deps };
    const going = ensure(world);
    await world.clock.sleep(5000);
    assert.ok(deps.lock.holder(), what);
    world.processes.table.delete(4300);
    assert.equal(deps.lock.holder(), null, `${what}: and not a moment longer`);
    await going;
  }
});

test("asked for again much later, an update is a wish of its own", async () => {
  for (const [minutes, count] of [[14, 1], [16, 2]]) {
    const world = createWorld();
    world.toolchain.upgradeMs = 2 * 60 * 1000;
    assert.equal((await ensure(world, { force: true })).state, "running");
    await world.settle();
    await world.clock.sleep(minutes * 60 * 1000);
    await ensure(world, { force: true });
    await world.settle();
    assert.equal(upgrades(world), count, `${minutes} minutes`);
  }
});

test("a job that has lost its place while it kept a copy writes nothing into the installation", async () => {
  const world = createWorld();
  const { keep } = world.toolchain;
  world.toolchain.keep = async (...given) => {
    // The machine slept for an hour, and somebody else has begun.
    world.clock.set("2026-03-10T10:00:00");
    world.store.write("lock-update-2", { job: "other", owner: { pid: 200, started: "start-200" }, child: null, at: world.clock.now(), released: false });
    return keep(...given);
  };
  world.store.write("update", { sequence: 1, kept: [{ id: "a", version: "0.9.0" }, { id: "b", version: "0.9.1" }] });
  assert.equal((await runUpdate(world.deps, { job: "slow", force: false })).code, "superseded");
  assert.deepEqual(world.toolchain.calls, ["keep 0.10.1-aaa"], "neither upgraded nor cleared away");
  assert.equal(world.store.read("update").kept.length, 2);
});

test("copying for a long time does not make it lose its place", async () => {
  const world = createWorld();
  const { keep } = world.toolchain;
  world.toolchain.keep = async (...given) => {
    world.clock.set("2026-03-10T09:40:00");
    return keep(...given);
  };
  const { upgrade } = world.toolchain;
  world.toolchain.upgrade = async (...given) => {
    assert.equal(world.store.read("lock-update-1").at, world.clock.now());
    return upgrade(...given);
  };
  assert.equal((await runUpdate(world.deps, { job: "slow", force: false })).code, "upgraded");
});
