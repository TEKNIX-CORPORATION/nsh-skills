import assert from "node:assert/strict";
import { test } from "node:test";
import { keepAll, owedBy } from "../../skills/nsh-app/scripts/core/components.mjs";
import { verify } from "../../skills/nsh-app/scripts/core/verify.mjs";
import { createWorld } from "../fakes/world.mjs";

/** What a piece of work writes anew, and what of it is kept once the app is clean. */

let jobs = 0;
const problem = { rule: "TS1", severity: "error", file: "App.tsx", line: 3, text: "mine" };

function setUp() {
  const world = createWorld();
  world.toolchain.current = { ...world.toolchain.current, version: "0.11.1", build: "bbb" };
  world.chosen.push({ id: 1, name: "acme/plain-kit", priority: 1 });
  world.shipped.push({ id: 1, repository: "acme/plain-kit", module: "plain-kit", commit: "c1", components: [{ name: "Dialog", specifier: "plain-kit" }] });
  let turn = 0;
  /** Writes a component into a file, as the reader and the disk have it. */
  world.write = (name, { place = `src/ui/${name}.tsx`, text = `the ${name}`, why = null, look = null, trouble = false, quiet = false } = {}) => {
    const { plain } = world.checks;
    const notes = why ? [{ text: `// tool-app: allow catalog_has_it${look ? ` for ${look}` : ""} because ${why}`.replace("tool-app", "nsh-app"), line: 2, lastLine: 2 }] : [];
    const facts = { ...plain, links: trouble ? [{ from: "lost-kit", at: 0 }] : [], exports: [{ name, original: name }], parts: [{ names: [name], words: ["View", name], line: 3, lastLine: 5 }], look: { ...plain.look, tags: [{ name: "View", line: 4 }], notes } };
    world.files.set(place, text);
    world.checks.facts.set(place, facts);
    if (!world.project.files.includes(place)) world.project.files.push(place);
    if (!quiet) world.fingerprint = `f${(turn += 1)} ${name}`;
  };
  world.remove = (place) => {
    world.files.delete(place);
    world.project.files = world.project.files.filter((name) => name !== place);
  };
  world.touch = () => (world.fingerprint = `f${(turn += 1)}`);
  world.says = (step, ...findings) => (world.checks.results[step] = { ran: true, code: null, findings });
  world.ask = (phase, { lease = null, only = null, as = world.deps } = {}) => verify(as, { target: "/work/app-a", phase, only, lease, job: `keep-${(jobs += 1)}` });
  world.begin = async (more) => (await world.ask("before", more)).lease;
  world.kept_ = () => world.kept.store.list("part-").map((key) => world.kept.store.read(key)).filter((record) => !record.gone).map(({ name, look }) => (look ? `${name} ${look}` : name)).sort();
  world.keptText = (key) => Buffer.from(world.kept.shelf.sets.get(world.kept.store.read(key).set).files.get("0")).toString();
  /** Another app keeps one under this name. */
  world.elsewhere = (name, look = null) =>
    keepAll({ ...world.as(200), ...world.as(200).discovery }, { appKey: "other", job: `other-${(jobs += 1)}`, owner: "other", from: "Cinema", version: "0.11.1", items: [{ key: `x\0${name}`, name, look, reason: null, fresh: true, preferred: true, kit: null, modules: [], tokens: [], folder: name, content: `other ${name}`, files: [{ path: `${name}.tsx`, names: [name], text: "theirs" }] }] });
  return world;
}
const NAMED = (name, look = null) => ({ name, look });

test("a shared component is kept when the whole app is clean, and not before", async () => {
  const world = setUp();
  const lease = await world.begin();
  world.write("SeatPlan");
  world.says("check", problem);
  const wrong = await world.ask("after", { lease });
  assert.deepEqual([wrong.code, "saved" in wrong, world.kept_()], ["new_problems", false, []]);
  world.says("check");
  world.touch();
  assert.deepEqual([(await world.ask("after", { lease, only: "audit" })).code, world.kept_()], ["step_clean", []]);
  const done = await world.ask("after", { lease });
  assert.deepEqual([done.code, done.saved, done.not_saved, world.kept_()], ["clean", [NAMED("SeatPlan")], [], ["SeatPlan"]]);

  const next = await world.begin();
  world.touch();
  assert.deepEqual((await world.ask("after", { lease: next })).saved, [], "it was there when this work began");
  const last = await world.begin();
  world.write("SeatPlan", { text: "a better one" });
  assert.deepEqual([(await world.ask("after", { lease: last })).saved, world.keptText("part-seatplan")], [[NAMED("SeatPlan")], "a better one"]);
});

test("without a look before the work, nobody can say what it has brought: nothing is kept", async () => {
  const world = setUp();
  world.write("SeatPlan");
  const answer = await world.ask("after");
  assert.deepEqual([answer.code, answer.saved, world.kept_()], ["clean", [], []]);
});

test("tests that are gone hold it up, and the run after that keeps it all the same", async () => {
  const world = setUp();
  world.checks.results.test = { ran: true, code: null, findings: [], passed: [{ file: "a.test.ts", name: "one" }] };
  const lease = await world.begin();
  world.write("SeatPlan");
  world.write("Dialog");
  world.checks.results.test = { ran: true, code: null, findings: [], passed: [] };
  assert.equal((await world.ask("after", { lease })).code, "new_problems", "a dialog there is already");
  world.remove("src/ui/Dialog.tsx");
  world.touch();
  assert.deepEqual([(await world.ask("after", { lease })).code, world.kept_()], ["tests_gone", []]);
  world.touch();
  const done = await world.ask("after", { lease });
  assert.deepEqual([done.code, done.saved], ["clean", [NAMED("SeatPlan")]]);
});

test("what was looked at is what is kept, also where size and time say that nothing moved", async () => {
  const world = setUp();
  const lease = await world.begin();
  world.write("SeatPlan", { text: "looked at" });
  let once = true;
  world.checks.during = (step) => {
    if (step !== "build" || !once) return;
    once = false;
    world.write("SeatPlan", { text: "never seen", quiet: true });
  };
  assert.deepEqual([(await world.ask("after", { lease })).code, world.kept_()], ["changed_meanwhile", []]);
  const done = await world.ask("after", { lease });
  assert.deepEqual([done.code, world.keptText("part-seatplan")], ["clean", "never seen"]);
});

test("what is kept is what the reader read, also where the file said something else a moment later", async () => {
  const world = setUp();
  const lease = await world.begin();
  world.write("SeatPlan", { text: "looked at" });
  world.checks.read = () => {
    world.checks.read = () => {};
    world.write("SeatPlan", { text: "never seen", quiet: true });
  };
  assert.deepEqual([(await world.ask("after", { lease })).code, world.kept_()], ["changed_meanwhile", []]);
  assert.deepEqual([(await world.ask("after", { lease })).code, world.keptText("part-seatplan")], ["clean", "never seen"]);
});

test("work that was broken off before it was clean is made up for by whoever comes next, and what has left the app is not", async () => {
  for (const [what, spoil, mend] of [
    ["something was wrong", (world) => world.says("check", problem), (world) => world.says("check")],
    ["a file changed meanwhile", (world) => (world.checks.during = () => world.touch()), (world) => (world.checks.during = () => {})],
  ]) {
    const world = setUp();
    const lease = await world.begin();
    world.write("SeatPlan");
    world.write("Legend");
    spoil(world);
    assert.notEqual((await world.ask("after", { lease })).code, "clean", what);
    mend(world);
    world.remove("src/ui/Legend.tsx");
    world.touch();
    // Nobody went on with it, and whoever begins now finds it there already.
    world.deps.leases.release("workappa", lease);
    assert.equal(world.deps.leases.held("workappa"), false, what);
    const next = await world.begin();
    world.touch();
    assert.deepEqual((await world.ask("after", { lease: next })).saved, [NAMED("SeatPlan")], what);
    assert.deepEqual(owedBy(world.store, "workappa"), {}, what);
  }
});

test("what is owed of a component that is gone is forgotten by a clean run that has nothing to keep", async () => {
  const world = setUp();
  const lease = await world.begin();
  world.write("SeatPlan");
  world.says("check", problem);
  await world.ask("after", { lease });
  assert.deepEqual(owedBy(world.store, "workappa"), { "src/ui/SeatPlan.tsx\0SeatPlan": true });
  world.says("check");
  world.remove("src/ui/SeatPlan.tsx");
  world.touch();
  assert.equal((await world.ask("after", { lease })).code, "clean");
  assert.deepEqual(owedBy(world.store, "workappa"), {});
});

test("a look of its own is no reason to write anew what another app has for that very look", async () => {
  const world = setUp();
  await world.elsewhere("SeatPlan", "cinematic");
  const lease = await world.begin();
  world.write("SeatPlan", { why: "the page is to look like a film", look: "cinematic" });
  const wrong = await world.ask("after", { lease });
  assert.deepEqual([wrong.code, wrong.new.map(({ text }) => text)], ["new_problems", ["SeatPlan: there is SeatPlan, written before in the look cinematic, for Cinema"]]);
  assert.deepEqual([world.keptText("part-seatplan-cinematic"), world.kept.store.read("part-seatplan-cinematic").owner], ["theirs", "other"]);
  // Nor is it one where that came in only after this work was begun: the app is right, and the other one stays.
  await world.elsewhere("Hall", "cinematic");
  world.remove("src/ui/SeatPlan.tsx");
  world.write("Hall", { why: "the page is to look like a film", look: "cinematic" });
  const late = await world.ask("after", { lease });
  assert.deepEqual([late.code, late.saved, late.not_saved, world.keptText("part-hall-cinematic")], ["clean", [], [{ ...NAMED("Hall", "cinematic"), code: "other_there" }], "theirs"]);
  // For another look it is one.
  world.write("SeatPlan", { why: "the page is to look like a poster", look: "poster" });
  assert.deepEqual((await world.ask("after", { lease })).saved, [NAMED("SeatPlan", "poster")]);
});

test("trouble with keeping leaves the app clean, is told, and is made up for later", async () => {
  const world = setUp();
  const lease = await world.begin();
  world.write("SeatPlan");
  world.kept.shelf.putCode = "no_room";
  const full = await world.ask("after", { lease });
  assert.deepEqual([full.status, full.code, full.saved, full.not_saved], ["ok", "clean", [], [{ ...NAMED("SeatPlan"), code: "no_room" }]]);
  world.kept.shelf.putCode = null;
  world.touch();
  assert.deepEqual((await world.ask("after")).saved, [NAMED("SeatPlan")], "whoever comes next, with a note or without");
  world.touch();
  assert.deepEqual((await world.ask("after")).saved, []);
});

test("one that was new and wanted when it could not be kept is still that when it can be", async () => {
  const world = setUp();
  await world.elsewhere("SeatPlan");
  const lease = await world.begin();
  world.write("SeatPlan", { why: "their seats are round" });
  world.kept.shelf.putCode = "no_room";
  await world.ask("after", { lease });
  world.kept.shelf.putCode = null;
  world.touch();
  assert.deepEqual([(await world.ask("after")).saved, world.keptText("part-seatplan")], [[NAMED("SeatPlan")], "the SeatPlan"]);
});

test("one that is gone by then is owed to nobody", async () => {
  const world = setUp();
  const lease = await world.begin();
  world.write("SeatPlan");
  world.kept.shelf.putCode = "no_room";
  await world.ask("after", { lease });
  world.kept.shelf.putCode = null;
  world.remove("src/ui/SeatPlan.tsx");
  world.touch();
  const done = await world.ask("after");
  assert.deepEqual([done.code, done.saved, done.not_saved, world.kept_()], ["clean", [], [], []]);
});

test("two sessions that wait for one answer are told the same, and it is kept once", async () => {
  const world = setUp();
  const [mine, theirs] = [await world.begin(), await world.begin({ as: world.as(200) })];
  world.write("SeatPlan");
  const before = world.processes.kinds.length;
  const answers = await Promise.all([world.ask("after", { lease: mine }), world.ask("after", { lease: theirs, as: world.as(200) })]);
  assert.deepEqual([answers.map(({ code, saved }) => [code, saved]), world.processes.kinds.length - before], [[["clean", [NAMED("SeatPlan")]], ["clean", [NAMED("SeatPlan")]]], 1]);
});

test("what one session has written is an old thing to nobody while that one is still at it, nor to one that lost its lease", async () => {
  const world = setUp();
  const early = await world.begin();
  world.write("Dialog");
  const late = await world.begin({ as: world.as(200) });
  for (const given of [{ lease: early }, { lease: late, as: world.as(200) }, {}]) assert.deepEqual((await world.ask("after", given)).new.map(({ rule }) => rule), ["catalog_has_it"]);
  world.write("Dialog", { why: "they find the shadow ugly" });
  for (const given of [{ lease: early }, { lease: late, as: world.as(200) }]) assert.equal((await world.ask("after", given)).code, "clean");

  const other = setUp();
  await other.begin();
  other.write("SeatPlan");
  await other.begin({ as: other.as(200) });
  other.touch();
  assert.deepEqual((await other.ask("after")).saved, [NAMED("SeatPlan")]);
});

test("moved from a screen into the shared folder it is a new shared component", async () => {
  const world = setUp();
  world.write("SeatPlan", { place: "src/screens/home/SeatPlan.tsx" });
  const lease = await world.begin();
  world.remove("src/screens/home/SeatPlan.tsx");
  world.write("SeatPlan");
  assert.deepEqual((await world.ask("after", { lease })).saved, [NAMED("SeatPlan")]);
});

test("written anew although there is one: it is told what to do, and why it was done is told on", async () => {
  const world = setUp();
  const lease = await world.begin();
  world.write("Dialog");
  const wrong = await world.ask("after", { lease });
  assert.deepEqual([wrong.code, wrong.new[0].text, wrong.fixes, wrong.written_instead], ["new_problems", "Dialog: there is Dialog, plain-kit", { catalog_has_it: "Take that one." }, []]);
  world.write("Dialog", { why: "they find the shadow ugly" });
  const done = await world.ask("after", { lease });
  assert.deepEqual([done.code, done.saved, done.written_instead], ["clean", [NAMED("Dialog")], [{ component: "Dialog", instead_of: "Dialog", from: "plain-kit", because: "they find the shadow ugly", look: null }]]);
  const next = await world.begin();
  world.touch();
  assert.deepEqual((await world.ask("after", { lease: next })).written_instead, [], "that has been said");
});

test("a component of a look is kept under that look", async () => {
  const world = setUp();
  const lease = await world.begin();
  world.write("Dialog", { why: "the page is to look like a film", look: "cinematic" });
  const done = await world.ask("after", { lease });
  assert.deepEqual([done.saved, done.written_instead[0].look, world.kept_()], [[NAMED("Dialog", "cinematic")], "cinematic", ["Dialog cinematic"]]);
});

test("what comes into the catalog during the work makes nothing wrong that was right when it began", async () => {
  const world = setUp();
  const lease = await world.begin();
  await world.elsewhere("SeatPlan");
  world.shipped.push({ id: 2, repository: "acme/new-kit", module: "new-kit", commit: "c2", components: [{ name: "Table", specifier: "new-kit" }] });
  world.chosen.push({ id: 2, name: "acme/new-kit", priority: 2 });
  world.write("SeatPlan");
  world.write("Table");
  const done = await world.ask("after", { lease });
  assert.deepEqual([done.code, done.saved, done.not_saved], ["clean", [NAMED("Table")], [{ ...NAMED("SeatPlan"), code: "other_there" }]]);
  const next = await world.begin();
  world.write("Legend");
  assert.equal((await world.ask("after", { lease: next })).code, "clean", "nor does it later on");
  // Under a name of its own it is there as well.
  world.remove("src/ui/SeatPlan.tsx");
  world.write("HallPlan");
  assert.deepEqual((await world.ask("after", { lease: next })).saved, [NAMED("HallPlan")]);
});

test("a library that came in during the work takes its room, and one there is no room for is no reason", async () => {
  const world = setUp();
  world.shipped.push({ id: 3, repository: "acme/third-kit", module: "third-kit", commit: "c3", components: [{ name: "Table", specifier: "third-kit" }] });
  world.chosen.push({ id: 3, name: "acme/third-kit", priority: 3 });
  world.app.dependencies = ["plain-kit"];
  const lease = await world.begin();
  world.shipped.push({ id: 2, repository: "acme/new-kit", module: "new-kit", commit: "c2", components: [{ name: "Gauge", specifier: "new-kit" }] });
  world.chosen.push({ id: 2, name: "acme/new-kit", priority: 2 });
  world.write("Table");
  assert.equal((await world.ask("after", { lease })).code, "new_problems", "there is still room for one");
  world.app.dependencies = ["plain-kit", "new-kit"];
  world.touch();
  assert.equal((await world.ask("after", { lease })).code, "clean");
});

test("what another app has kept is on offer from then on, and writing it again is wrong", async () => {
  const world = setUp();
  await world.elsewhere("SeatPlan");
  const lease = await world.begin();
  world.write("SeatPlan");
  assert.deepEqual((await world.ask("after", { lease })).new.map(({ text }) => text), ["SeatPlan: there is SeatPlan, written before, for Cinema"]);
  world.write("SeatPlan", { why: "their seats are round" });
  assert.deepEqual([(await world.ask("after", { lease })).saved, world.keptText("part-seatplan")], [[NAMED("SeatPlan")], "the SeatPlan"], "the one the person prefers takes its place");
});

test("one that could not go anywhere is wrong when it is new, and only then", async () => {
  const world = setUp();
  world.write("Legend", { trouble: true });
  const lease = await world.begin();
  world.write("SeatPlan", { trouble: true });
  const wrong = await world.ask("after", { lease });
  assert.deepEqual([wrong.code, wrong.new.map(({ text }) => text)], ["new_problems", ["SeatPlan: src/ui/SeatPlan.tsx needs lost-kit"]]);
  world.write("SeatPlan");
  assert.deepEqual((await world.ask("after", { lease })).saved, [NAMED("SeatPlan")]);
});

test("what is drawn with the look of its app is kept for nobody, needs no reason, and is owed no longer", async () => {
  const world = setUp();
  const first = await world.begin();
  world.write("SeatPlan");
  world.kept.shelf.putCode = "no_room";
  assert.equal((await world.ask("after", { lease: first })).not_saved.length, 1);
  world.kept.shelf.putCode = null;
  const lease = await world.begin();
  world.write("Row", { place: "src/ui/look/row.tsx" });
  world.checks.facts.get("src/ui/look/row.tsx").look.notes.push({ text: "// From the look; yours", line: 1, lastLine: 1 });
  world.write("SeatPlan", { text: "in the look" });
  world.checks.facts.get("src/ui/SeatPlan.tsx").links = [{ from: "./look/row", at: 0 }, { from: "lost-kit", at: 9 }];
  const done = await world.ask("after", { lease });
  assert.deepEqual([done.code, done.saved, done.not_saved, world.kept_()], ["clean", [], [], []]);
  world.write("SeatPlan");
  assert.deepEqual((await world.ask("after")).saved, [NAMED("SeatPlan")], "without the look it can go to others again");
});

test("the switch: nothing is kept and nothing has to be fit for it, and the libraries still come first", async () => {
  const world = setUp();
  world.store.write("settings", { components: false });
  await world.elsewhere("SeatPlan");
  const lease = await world.begin();
  world.write("SeatPlan", { trouble: true });
  const done = await world.ask("after", { lease });
  assert.deepEqual([done.code, done.saved, world.keptText("part-seatplan")], ["clean", [], "theirs"]);
  const next = await world.begin();
  world.write("Dialog");
  assert.equal((await world.ask("after", { lease: next })).code, "new_problems");
});

test("a copy of the app in another folder is the same app", async () => {
  const world = setUp();
  Object.assign(world.app, { id: "com.example.cinema" });
  const lease = await world.begin();
  world.write("SeatPlan");
  await world.ask("after", { lease });
  world.app.root = "/work/copy";
  const other = await world.begin();
  world.write("SeatPlan", { text: "changed in the copy" });
  assert.deepEqual([(await world.ask("after", { lease: other })).saved, world.keptText("part-seatplan")], [[NAMED("SeatPlan")], "changed in the copy"]);
});

test("an app is not told that it writes anew what it has given the catalog itself, although a library has one as well", async () => {
  const world = setUp();
  Object.assign(world.app, { id: "com.example.cinema" });
  const lease = await world.begin();
  world.write("Dialog", { why: "they find the shadow ugly" });
  assert.deepEqual((await world.ask("after", { lease })).saved, [NAMED("Dialog")]);
  // The same app in another folder gets it from its other branch, where nobody wrote down why.
  world.app.root = "/work/copy";
  world.remove("src/ui/Dialog.tsx");
  const other = await world.begin();
  world.write("Dialog", { text: "from the other branch" });
  assert.equal((await world.ask("after", { lease: other })).code, "clean");
});
