import assert from "node:assert/strict";
import { test } from "node:test";
import { start } from "../../skills/nsh-app/scripts/core/start.mjs";
import { ensureUpdated, readUpdate } from "../../skills/nsh-app/scripts/core/update.mjs";
import { createWorld } from "../fakes/world.mjs";

const DAY = 24 * 60 * 60 * 1000;
const START = "2026-03-10T09:00:00";
let jobs = 0;

/** NSH 0.11.1 is here and was tried; `newest` has just come out. */
function createHeld(newest = "0.12.0", { tried = "0.11.1", current = { version: "0.11.1", build: "bbb" }, ...toolchain } = {}) {
  const world = createWorld({ now: START, toolchain: { current, ...toolchain } });
  world.tried = tried;
  world.deps = world.as(100);
  world.comes = (version) => (world.toolchain.published = { version, build: `b${version.replaceAll(".", "")}` });
  world.comes(newest);
  world.app = { ...world.app, range: ">=0.10" };
  world.ask = (options = {}) => ensureUpdated(world.as(100), { job: `job-${(jobs += 1)}`, force: false, until: world.clock.now() + 70_000, app: "/work/app-a", ...options });
  world.later = (days) => world.clock.set(new Date(world.clock.now() + days * DAY).toISOString());
  world.changes = () => world.toolchain.calls.filter((call) => /^(upgrade|install)/.test(call));
  return world;
}
const short = ({ state, code, from, to }) => [state, code, from, to];

test("where it begins: the last number does not matter, the one before it does", async () => {
  for (const [newest, expected] of [["0.11.2", "done"], ["0.11.9", "done"], ["0.12.0", "held"], ["0.99.0", "held"], ["1.0.0", "held"], ["1.11.0", "held"]]) {
    const world = createHeld(newest);
    const { state, status } = { ...(await world.ask()) };
    assert.deepEqual([state, world.toolchain.current.version, status], [expected, expected === "done" ? newest : "0.11.1", undefined], newest);
  }
  const tried = createHeld("0.12.4", { tried: "0.12.0" });
  assert.equal((await tried.ask()).state, "done");
  const major = createHeld("0.99.0", { tried: "1.0.0" });
  assert.equal((await major.ask()).state, "done");
});

test("ten first steps in the week that it waits: it is said once, asked for once a day, and nothing is copied or run", async () => {
  const world = createHeld();
  const seen = [];
  for (let i = 0; i < 10; i += 1) {
    seen.push(await start(world.as(100), { target: "/x", intent: "change", force: false, job: `s${i}`, until: world.clock.now() + 90_000 }));
    if (i % 2 === 1) world.later(1);
  }
  assert.deepEqual(seen.map(({ status, steps }) => [status, steps.join()]), Array(10).fill(["ok", "proceed"]));
  assert.deepEqual(seen.map(({ update }) => update.first), [true, ...Array(9).fill(false)]);
  assert.deepEqual(new Set(seen.map(({ update }) => `${short(update)} ${update.by}`)), new Set(["held,untried,0.11.1,0.12.0 2026-03-17"]));
  assert.deepEqual([world.toolchain.asked, world.processes.launches, world.toolchain.calls], [5, 5, []]);
  assert.equal(readUpdate(world.store).doneOn, null, "that is no update of the day");
});

test("after a week it comes, whatever else has come out meanwhile", async () => {
  const world = createHeld();
  await world.ask();
  world.later(5);
  world.comes("0.12.1");
  assert.deepEqual([(await world.ask()).by, (await world.ask()).first], ["2026-03-17", false], "the same line");
  world.later(1);
  world.comes("0.13.0");
  const next = await world.ask();
  assert.deepEqual([next.state, next.to, next.by, next.first], ["held", "0.13.0", "2026-03-17", true], "a week in all: with one release a week it would never end otherwise");
  world.later(1);
  assert.deepEqual(short(await world.ask()), ["done", "upgraded", "0.11.1", "0.13.0"]);
  world.later(1);
  world.comes("0.13.1");
  assert.equal((await world.ask()).state, "done", "of the line that is here already");
  world.later(1);
  world.comes("0.14.0");
  assert.deepEqual((({ state, by }) => [state, by])(await world.ask()), ["held", "2026-03-26"], "the next one has a week of its own");
});

test("the week ends in the middle of a day as well", async () => {
  const world = createHeld();
  await world.ask();
  world.clock.set("2026-03-17T08:00:00");
  assert.equal((await world.ask()).state, "held");
  world.clock.set("2026-03-17T09:00:01");
  assert.equal((await world.ask()).state, "done");
});

test("who asks for an update gets it, and an app that needs the new one brings it for itself on the same day", async () => {
  const wished = createHeld();
  await wished.ask();
  assert.deepEqual(short(await wished.ask({ force: true })), ["done", "upgraded", "0.11.1", "0.12.0"]);

  const world = createHeld();
  assert.equal((await world.ask()).state, "held");
  world.app = { ...world.app, range: "^0.12" };
  assert.deepEqual(short(await world.ask()), ["done", "upgraded", "0.11.1", "0.12.0"]);
});

test("what an app says counts only where it can be read, and where the new one is of any help", async () => {
  for (const range of [null, "nonsense", "", "^0.13", ">=0.10", "^0.11"]) {
    const world = createHeld();
    world.app = { ...world.app, range, rangeInvalid: range === "nonsense" };
    assert.equal((await world.ask()).state, "held", String(range));
  }
  const gone = createHeld();
  gone.app = { kind: "none", root: null, range: null };
  assert.equal((await gone.ask()).state, "held");
  assert.equal((await gone.ask({ app: null })).state, "held");
});

test("two apps at once: what one can wait for does not hold up the other, whichever of them has begun the job", async () => {
  for (const needy of [0, 1]) {
    const world = createHeld();
    const [one, other] = [{ ...world.app, root: "/work/one" }, { ...world.app, root: "/work/other", range: "^0.12" }];
    world.at = { "/work/one": one, "/work/other": other };
    const order = needy === 0 ? ["/work/other", "/work/one"] : ["/work/one", "/work/other"];
    const answers = Object.fromEntries(await Promise.all(order.map(async (app) => [app, await world.ask({ app })])));
    assert.deepEqual([answers["/work/other"].state, world.toolchain.current.version], ["done", "0.12.0"]);
    assert.ok(["held", "done", "current"].includes(answers["/work/one"].state));
    assert.equal(world.changes().length, 1);
  }
});

test("a newer skill that was tried with it brings it with the same command, on the same day", async () => {
  const world = createHeld();
  assert.equal((await world.ask()).state, "held");
  world.tried = "0.12.0";
  assert.deepEqual(short(await world.ask()), ["done", "upgraded", "0.11.1", "0.12.0"]);
});

test("two sessions judge anew at the same time: one upgrade", async () => {
  const world = createHeld();
  await world.ask();
  world.tried = "0.12.0";
  const all = await Promise.all([world.ask(), world.ask(), world.ask()]);
  assert.ok(all.every(({ state }) => ["done", "current"].includes(state)), JSON.stringify(all));
  assert.equal(world.changes().length, 1);
});

test("where nobody can say which is the newest, nothing is brought, and it is asked again after ten minutes", async () => {
  for (const code of ["offline", "timeout", "incomplete", "unmatched", "failed"]) {
    const world = createHeld("0.11.5");
    world.toolchain.askCode = code;
    assert.deepEqual(short(await world.ask()).slice(0, 2), ["failed", code]);
    assert.deepEqual([(await world.ask()).state, world.toolchain.asked, world.toolchain.calls], ["postponed", 1, []]);
    world.toolchain.askCode = null;
    await world.clock.sleep(10 * 60_000 + 1);
    assert.equal((await world.ask()).state, "done");
  }
});

test("a toolchain that is newer than what was tried stays as it is, and nothing is said of it", async () => {
  const world = createHeld("0.12.0", { current: { version: "0.12.0", build: "b0120" } });
  assert.deepEqual(short(await world.ask()), ["done", "already_newest", "0.12.0", "0.12.0"]);
  assert.equal((await world.ask()).state, "current");
  const ahead = createHeld("0.11.1", { current: { version: "0.12.0", build: "own" } });
  ahead.toolchain.published = { version: "0.11.1", build: "bbb" };
  ahead.toolchain.upgrade = async () => ({ ok: true });
  assert.equal((await ahead.ask()).code, "already_newest");
});

test("nightly builds, other package managers and work that is open are answered as ever", async () => {
  const nightly = createHeld("0.12.0", { current: { version: "0.11.1", build: "ccc-2026-03-01", channel: "nightly" } });
  assert.deepEqual([(await nightly.ask()).state, nightly.toolchain.asked, nightly.changes()], ["done", 0, ["upgrade nightly"]]);
  const other = createHeld("0.12.0", { can: { install: false, upgrade: false, components: false, keep: false }, current: { version: "0.11.1", build: "bbb", manager: "mise" } });
  assert.deepEqual([(await other.ask()).code, other.toolchain.asked], ["report_only", 0]);
  const open = createHeld();
  open.deps.leases.hold("b", "one", "/work/b");
  assert.deepEqual([(await open.ask()).code, open.toolchain.asked], ["in_use", 0]);
  open.deps.leases.release("b", "one");
  await open.clock.sleep(10 * 60_000 + 1);
  assert.equal((await open.ask()).state, "held");
});

test("a machine without the toolchain gets one that was tried, and never waits", async () => {
  for (const [newest, code, version] of [["0.11.4", null, "0.11.4"], ["0.12.0", null, "0.11.1"], ["0.12.0", "offline", "0.11.1"], ["0.10.9", null, "0.10.9"]]) {
    const world = createHeld(newest, { missing: true });
    world.toolchain.askCode = code;
    assert.deepEqual([(await world.ask()).code, world.changes()], ["installed", [`install ${version}`]], `${newest} ${code}`);
    assert.equal((await world.ask()).state, "current");
  }
  // Also when nothing comes of it for longer than anything is waited for.
  const slow = createHeld("0.12.0", { missing: true });
  const { install } = slow.toolchain;
  slow.toolchain.install = async () => ({ ok: false, code: "offline" });
  assert.equal((await slow.ask()).state, "failed");
  slow.later(9);
  slow.toolchain.install = install;
  assert.deepEqual([(await slow.ask()).code, slow.changes()], ["installed", ["install 0.11.1"]]);
  // The week has begun with that.
  const world = createHeld("0.12.0", { missing: true });
  await world.ask();
  world.later(1);
  assert.deepEqual((({ state, by }) => [state, by])(await world.ask()), ["held", "2026-03-17"]);
});

test("notes that say nothing and a clock that was turned back make it a week from now, and no longer", async () => {
  for (const notes of ["nonsense", 7, null, [], {}, { version: "0.12.0", since: "x", askedOn: "2026-03-10" }, { version: 9, since: 1 }, { version: "0.12.0", since: Date.parse("2036-01-01"), askedOn: "2026-03-10" }]) {
    const world = createHeld();
    world.store.write("update-newest", notes);
    world.store.write("update", { sequence: 4, code: "untried", retryAt: 0 });
    assert.deepEqual((({ state, by }) => [state, by])(await world.ask()), ["held", "2026-03-17"], JSON.stringify(notes));
  }
  const back = createHeld();
  await back.ask();
  back.clock.set("2026-03-01T09:00:00");
  assert.equal((await back.ask()).by, "2026-03-08");
  back.clock.set("2026-03-08T09:00:01");
  assert.equal((await back.ask()).state, "done");
});

test("Homebrew does not have yet what its makers have published: nothing changes, and nothing went wrong", async () => {
  const world = createHeld("0.11.5");
  world.toolchain.upgrade = async () => ({ ok: true });
  assert.deepEqual(short(await world.ask()), ["done", "already_newest", "0.11.1", "0.11.1"]);
});

test("another one comes out between the question and the upgrade: what is told is what has come", async () => {
  const world = createHeld("0.11.5");
  const { newest } = world.toolchain;
  world.toolchain.newest = async () => {
    const answer = await newest();
    world.comes("0.12.0");
    return answer;
  };
  assert.deepEqual(short(await world.ask()), ["done", "upgraded", "0.11.1", "0.12.0"]);
});

test("the switch for newer skills does not hold the toolchain any longer", async () => {
  const world = createHeld();
  world.store.write("settings", { self_update: false });
  await world.ask();
  world.later(7);
  assert.equal((await world.ask()).state, "done");
});

test("what is told is ticked off once the answer is out, and once for all sessions", async () => {
  const world = createHeld();
  const told = [];
  const deps = { ...world.as(100), whenTold: (work) => told.push(work) };
  const ask = () => ensureUpdated(deps, { job: "x", force: false, until: world.clock.now() + 70_000, app: null });
  assert.equal((await ask()).first, true);
  assert.equal((await ask()).first, true, "nobody has heard of it yet");
  for (const work of told) work();
  assert.equal((await ask()).first, false);
});

test("whoever asks for an update while the one of the day fails to find out which is the newest gets one of their own", async () => {
  const world = createHeld("0.12.0");
  world.toolchain.newest = async () => {
    world.toolchain.asked += 1;
    await world.clock.sleep(5_000);
    return { ok: false, code: "timeout" };
  };
  const day = world.ask();
  await world.clock.sleep(1_000);
  const asked = await world.ask({ force: true });
  await day;
  assert.deepEqual([short(asked), world.toolchain.asked, world.processes.launches], [["done", "upgraded", "0.11.1", "0.12.0"], 1, 2]);
  // One that fails when it was asked for is told as that, and not tried for ever.
  const lost = createHeld("0.12.0");
  lost.toolchain.published = null;
  lost.toolchain.upgradeResult = { ok: false, code: "offline" };
  const told = await lost.ask({ force: true });
  assert.deepEqual([told.state, told.code, lost.processes.launches], ["failed", "offline", 1]);
});
