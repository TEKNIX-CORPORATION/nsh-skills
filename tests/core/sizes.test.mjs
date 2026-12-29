import assert from "node:assert/strict";
import { test } from "node:test";
import { lookAtSizes, verify } from "../../skills/nsh-app/scripts/core/verify.mjs";
import { createWorld } from "../fakes/world.mjs";

const node = (type, [x, y, width, height], id = null, ...children) => ({ type, id, x, y, width, height, hidden: false, children });
/** A page with a row of this id and width, at every size. */
const page = (rows) => (size) => [{ tree: [node("view", [0, 0, size.width, size.height], "page", ...rows.map(([id, width], at) => node("view", [0, at * 20, width, 20], id, node("text", [0, at * 20, 40, 14]))))] }];
let jobs = 0;

function app(rows = [["bar", 300]]) {
  const world = createWorld();
  world.project = { ...world.project, tests: ["App.test.tsx"], design: { platforms: ["desk"], window: null } };
  world.files.set("App.test.tsx", 'import { open } from "tool/test";');
  world.checks.facts.set("App.test.tsx", { ...world.checks.plain, links: [{ from: "tool/test", at: 22 }] });
  world.checks.screens = page(rows);
  return world;
}
const ask = (world, phase, { only = null, lease = null, as = world.as(100) } = {}) => verify(as, { target: "/work/app-a", phase, only, lease, job: `ask-${(jobs += 1)}` });
const look = (world, as = world.as(100)) => lookAtSizes(as, { target: "/work/app-a", job: `look-${(jobs += 1)}` });

test("a part that work has made too wide is new, one that was so before is not", async () => {
  const world = app([["bar", 500]]);
  const { lease, steps, earlier } = await ask(world, "before");
  assert.deepEqual([steps.fit, earlier], ["done", 1]);
  world.fingerprint = "f2";
  world.checks.screens = page([["bar", 560], ["foot", 700]]);
  const after = await ask(world, "after", { lease });
  assert.deepEqual([after.code, after.new.map(({ step, rule }) => [step, rule]), after.earlier, after.fixes], ["new_problems", [["fit", "out_of_window"]], 1, { out_of_window: "Let it scroll." }]);
  assert.match(after.new[0].text, /in page > foot leaves the window by 300 pt \(right\) at 400x300\./);
  assert.deepEqual([after.fit.sizes, after.fit.tests], [["1000x800", "400x300", "1000x800, text 150 %"], 3]);
  world.fingerprint = "f3";
  world.checks.screens = page([["bar", 560]]);
  assert.equal((await ask(world, "after", { lease })).code, "clean");
  assert.deepEqual(world.store.read("app-workappa").clean.known, {}, "a repair has nothing to do with it");
});

/** One control of this name, so far from the left. */
const control = (id, x, width = 80) => (size) => [{ tree: [node("view", [0, 0, size.width, size.height], "page", node("view", [x, 0, width, 30], id, node("text", [x + 5, 5, 40, 14])))] }];

test("a control that work has pushed out of every window is a new problem, whoever has noted that it was there", async () => {
  const world = app();
  world.checks.screens = control("save", 100);
  const { lease } = await ask(world, "before");
  await ask(world, "before", { as: world.as(200) });
  world.checks.screens = control("save", 1050);
  world.fingerprint = "f2";
  for (const given of [{ lease }, {}]) {
    const after = await ask(world, "after", given);
    assert.deepEqual([after.code, after.new.map(({ rule }) => rule)], ["new_problems", ["out_of_window"]]);
  }
  const late = app();
  late.checks.screens = control("menu", 100);
  const first = await ask(late, "before");
  late.checks.screens = control("save", 100);
  late.fingerprint = "f2";
  const second = await ask(late, "before", { as: late.as(200) });
  late.checks.screens = control("save", 1050);
  late.fingerprint = "f3";
  assert.equal((await ask(late, "after")).code, "new_problems", "it was there when one of those began");
  const both = await Promise.all([ask(late, "after", { lease: first.lease }), ask(late, "after", { lease: second.lease, as: late.as(200) })]);
  assert.deepEqual(both.map(({ code }) => code), ["clean", "new_problems"], "and neither gets the other's answer");
  const drawer = app();
  drawer.checks.screens = control("drawer", 1050);
  const noted = await ask(drawer, "before");
  drawer.fingerprint = "f2";
  assert.equal((await ask(drawer, "after", { lease: noted.lease })).code, "clean", "it was kept there before");
});

test("one step of a form mended and the next one broken is a new problem", async () => {
  const world = app();
  world.checks.screens = control("step-1", 0, 460);
  const { lease } = await ask(world, "before");
  world.checks.screens = control("step-2", 0, 460);
  world.fingerprint = "f2";
  const after = await ask(world, "after", { lease });
  assert.deepEqual([after.code, after.new.length, after.earlier], ["new_problems", 1, 0]);
});

test("an app that cannot be measured can still be clean; one whose run was cut short cannot", async () => {
  for (const [code, expected] of [["unsupported", "clean"], ["timeout", "partly_checked"], ["too_large", "partly_checked"], ["failed", "partly_checked"]]) {
    const world = app();
    world.checks.fit = { ran: false, code, files: [] };
    world.checks.screens = () => [];
    const { lease } = await ask(world, "before");
    world.fingerprint = "f2";
    const after = await ask(world, "after", { lease });
    assert.deepEqual([after.code, after.steps.fit], [expected, code]);
  }
  const untested = createWorld();
  await ask(untested, "before");
  untested.fingerprint = "f2";
  const { code, steps, uncompared } = await ask(untested, "after");
  assert.deepEqual([code, steps.fit, uncompared], ["clean", "no_tests", []]);
});

test("what the first test ever of an app brings to light is said to have had nothing to be held against", async () => {
  const world = app([["bar", 500]]);
  world.project.tests = [];
  const { lease } = await ask(world, "before");
  world.project.tests = ["App.test.tsx"];
  world.fingerprint = "f2";
  const after = await ask(world, "after", { lease });
  assert.deepEqual([after.code, after.uncompared], ["new_problems", ["fit"]]);
});

test("the step by itself needs no build, and does not end the work", async () => {
  const world = app();
  const { lease } = await ask(world, "before");
  world.checks.calls.length = 0;
  world.fingerprint = "f2";
  const { code, steps, lease: kept } = await ask(world, "after", { only: "fit", lease });
  assert.deepEqual([code, steps, kept, world.checks.calls], ["step_clean", { fit: "done" }, lease, []]);
});

test("whoever only looks leaves no note, holds nothing, and has the app kept from being written", async () => {
  const world = app([["bar", 500]]);
  const seen = await look(world);
  assert.deepEqual([seen.status, seen.code, seen.app, seen.fit, seen.found.map(({ rule, step }) => [rule, step]), seen.more, seen.fixes], ["ok", "found", "/work/app-a", "done", [["out_of_window", "fit"]], 0, { out_of_window: "Let it scroll." }]);
  assert.deepEqual([world.checks.fits.map(({ untouched }) => untouched), world.checks.calls], [[true], []]);
  assert.deepEqual([...world.store.files.keys()].filter((name) => /^(base|lease|app|remind)/.test(name)), []);
  assert.equal(world.deps.leases.held("workappa"), false);
  world.checks.screens = page([["bar", 300]]);
  world.fingerprint = "f2";
  assert.deepEqual([(await look(world)).code, (await look(world)).found], ["nothing_found", []]);
  world.checks.fit = { ran: false, code: "timeout", files: [] };
  const cut = await look(world);
  assert.deepEqual([cut.status, cut.code, cut.fit], ["degraded", "partly_looked", "timeout"]);
});

test("a look is refused where nobody could keep the app from being written, and where there is none", async () => {
  const open = app();
  open.checks.canShield = false;
  assert.deepEqual([await look(open), open.checks.fits.length], [{ status: "degraded", code: "partly_looked", fit: "unsupported" }, 0]);
  assert.equal((await ask(open, "before")).steps.fit, "done", "work on the app runs its tests anyway");
  for (const [change, code] of [[{ kind: "none", root: null }, "nothing_to_do"], [{ kind: "broken" }, "fix_manifest"]]) {
    const world = app();
    Object.assign(world.app, change);
    assert.equal((await look(world)).code, code);
  }
  const mended = app();
  mended.store.write("app-workappa", { v: 1, repair: { state: "open" } });
  assert.equal((await look(mended)).code, "repair_open");
});

test("a look and somebody's work take turns, and neither gets the other's answer", async () => {
  const world = app([["bar", 500]]);
  const [noted, seen] = await Promise.all([ask(world, "before"), look(world, world.as(200))]);
  assert.deepEqual([noted.code, seen.code, world.checks.fits.map(({ untouched }) => untouched).sort()], ["noted", "found", [false, true]]);
  world.fingerprint = "f2";
  assert.equal((await ask(world, "after", { lease: noted.lease })).code, "clean", "the look has not touched the note");
});

test("two who look at the same time share one run, and an app that changes under it is not judged", async () => {
  const world = app();
  const both = await Promise.all([look(world), look(world, world.as(200))]);
  assert.deepEqual([both.map(({ code }) => code), world.checks.fits.length], [["nothing_found", "nothing_found"], 1]);
  world.checks.during = () => (world.fingerprint = "f9");
  const moved = await look(world);
  assert.deepEqual([moved.status, moved.code], ["degraded", "changed_meanwhile"]);
});

test("a run that nobody waited for is told to the next who looks, as long as the app is the same", async () => {
  const world = app();
  world.checks.ms = 150_000;
  assert.equal((await look(world)).code, "running");
  await world.settle();
  assert.equal((await look(world)).code, "nothing_found");
  assert.equal(world.checks.fits.length, 1);
});
