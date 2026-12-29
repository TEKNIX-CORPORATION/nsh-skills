import assert from "node:assert/strict";
import { test } from "node:test";
import { start } from "../../skills/nsh-app/scripts/core/start.mjs";
import { repair as ask } from "../../skills/nsh-app/scripts/core/ask.mjs";
import { heardLate, lateIn, runRepair } from "../../skills/nsh-app/scripts/core/repair.mjs";
import { seenFrom } from "../../skills/nsh-app/scripts/core/mend.mjs";
import { runVerify, verify } from "../../skills/nsh-app/scripts/core/verify.mjs";
import { createRepairWorld } from "../fakes/repository.mjs";

const HOUR = 60 * 60 * 1000;
const snapshot = (world) => JSON.stringify([...world.space.files]);
const rules = (result) => result.problems.map((item) => `${item.rule} ${item.file}`);
const steps = async (world) => (await start(world.deps, { target: "/x", intent: "change", force: false, job: `s${Math.random()}`, until: world.clock.now() + 90_000 })).steps;
const fix = (world, work) => world.edit(work, "App.tsx", "openFolder()");
const wait = (world, ms) => world.clock.sleep(ms);

/** The worker's process ends here, without a word. */
function die(world) {
  for (const pid of world.processes.table.keys()) if (pid > 1000) world.processes.table.delete(pid);
  return new Promise(() => {});
}
const left = (world) => world.space.list().map(({ id }) => id);
/** Asks for a repair and does the one edit the app needs. */
async function repairedOnce(world) {
  const first = await world.repair();
  assert.equal(first.code, "edit", JSON.stringify(first));
  fix(world, first.work);
  return world.repair({ turn: first.turn });
}

test("nothing to repair: the app is not touched, and it is not looked at again", async () => {
  for (const nsh of ['{ "nsh": ">=0.10" }', "{ }"]) {
    const world = createRepairWorld({ files: { "nsh.json": nsh, "App.tsx": "fine()" } });
    world.store.write("app-workappa", { clean: { build: "0.10.1-aaa", known: {} } });
    const before = snapshot(world);
    assert.deepEqual(await steps(world), ["repair", "proceed"]);
    assert.equal((await world.repair()).code, "unneeded");
    assert.equal(snapshot(world), before);
    assert.deepEqual(await steps(world), ["proceed"]);
    assert.deepEqual([world.space.list(), world.ran.every(([, , where]) => where === "copy")], [[], true]);
  }
});

test("an error that was there before the upgrade is nobody's to repair, with the old build or without it", async () => {
  for (const kept of [undefined, []]) {
    const world = createRepairWorld({ kept, files: { "nsh.json": '{ "nsh": ">=0.10" }', "App.tsx": "fine()" } });
    const old = world.error("TS1", "a.ts", "mine");
    world.judge = ({ step }) => (step === "check" ? { ran: true, code: null, findings: [old] } : world.fine[step]);
    world.store.write("app-workappa", { clean: { build: "0.10.1-aaa", known: { [JSON.stringify(["check", "TS1", "a.ts", "mine"])]: 1 } } });
    const before = snapshot(world);
    const result = await world.repair();
    assert.deepEqual([result.code, result.earlier, snapshot(world) === before], ["unneeded", 1, true]);
  }
});

test("an app that only had to say it accepts the new version is brought over without an agent", async () => {
  const world = createRepairWorld({ files: { "App.tsx": "fine()" } });
  const result = await world.repair();
  assert.deepEqual([result.code, result.files, world.space.text("nsh.json")], ["repaired", ["nsh.json"], '{"nsh":"^0.11"}']);
  assert.deepEqual(await steps(world), ["proceed"]);
});

test("the agent gets a copy, what the upgrade broke and nothing else, and the notes for the versions in between", async () => {
  const world = createRepairWorld();
  const judge = world.judge;
  world.judge = (asked) => {
    const said = judge(asked);
    // The same words in another file are another error.
    const more = asked.step === "check" ? [world.error("TS1", "a.ts", "same words"), ...(asked.isNew ? [world.error("TS1", "b.ts", "same words")] : [])] : [];
    return { ...said, findings: [...said.findings, ...more] };
  };
  const before = snapshot(world);
  const first = await world.repair();
  assert.deepEqual([first.code, rules(first), first.compared, first.uncompared], ["edit", ["TS2305 App.tsx", "TS1 b.ts"], true, []]);
  assert.equal(world.space.notes, "# 0.11.0\n\npick is openFolder");
  assert.equal(snapshot(world), before);
  assert.deepEqual(await steps(world), ["resume_repair", "proceed"]);
});

test("a step the old build never finished has nothing to be compared with", async () => {
  const world = createRepairWorld({ files: { "App.tsx": "fine()" } });
  const failing = { ran: true, code: null, findings: [world.error("test_failed", "App.test.tsx", "adds: no")], passed: [] };
  world.judge = ({ step, isNew }) => (step !== "test" ? world.fine[step] : isNew ? failing : { ran: false, code: "timeout", findings: [] });
  const first = await world.repair();
  assert.deepEqual([rules(first), first.compared, first.uncompared], [["test_failed App.test.tsx"], true, ["test"]]);
  world.judge = ({ step }) => world.fine[step];
  const done = await world.repair({ turn: first.turn });
  assert.deepEqual([done.code, done.compared, done.uncompared], ["repaired", true, ["test"]]);
});

test("tests that the old build could not report must at least be found by the new one", async () => {
  const world = createRepairWorld({ files: { "App.tsx": "fine()", "App.test.tsx": "test(1)" } });
  world.judge = ({ step, isNew }) => (step !== "test" ? world.fine[step] : { ran: false, code: isNew ? "no_tests" : "failed", findings: [] });
  assert.deepEqual(rules(await world.repair()), ["tests_not_found null"]);
});

test("without an old build every error has to go, and it is said that nothing was compared", async () => {
  const world = createRepairWorld({ kept: [], files: { "App.tsx": "fine()" } });
  let mine = [world.error("TS1", "a.ts", "perhaps old")];
  world.judge = ({ step }) => (step === "check" ? { ran: true, code: null, findings: mine } : world.fine[step]);
  const first = await world.repair();
  assert.deepEqual([first.code, first.compared, first.uncompared, rules(first)], ["edit", false, ["check", "test", "build"], ["TS1 a.ts"]]);
  mine = [];
  const done = await world.repair({ turn: first.turn });
  assert.deepEqual([done.code, done.compared], ["repaired", false]);
});

test("when the machine is what failed, nobody edits code: the old build serves, and tomorrow is another day", async () => {
  for (const code of ["offline", "timeout", "no_compiler", "denied"]) {
    const world = createRepairWorld();
    world.judge = ({ step, isNew }) => (isNew && step === "test" ? { ran: false, code, findings: [] } : world.fine[step]);
    const before = snapshot(world);
    const result = await world.repair();
    assert.deepEqual([result.code, result.reason, result.toolchain.path, snapshot(world) === before], ["fallback", code, "/kept/old", true]);
    assert.deepEqual(await steps(world), ["use_fallback", "proceed"]);
    assert.deepEqual(world.space.list(), []);
    world.clock.set("2026-03-11T09:00:00");
    world.judge = ({ step }) => world.fine[step];
    world.store.write("update", { ...world.store.read("update"), doneOn: "2026-03-11" });
    assert.deepEqual(await steps(world), ["repair", "proceed"]);
    assert.equal((await world.repair()).code, "repaired");
  }
});

test("the answer says how the machine left the app, and not what was saved after its last look", async () => {
  for (const moment of ["never", "as it is written down", "while it clears away"]) {
    const world = createRepairWorld();
    world.judge = ({ step }) => world.fine[step];
    const whole = () => JSON.stringify([...world.space.files]);
    const { remove } = world.deps.space;
    const { write } = world.store;
    let left = null;
    const meanwhile = (now) => {
      left ??= whole();
      if (now === moment) world.space.write(world.space.within("notes.ts"), "saved meanwhile");
    };
    world.store.write = (name, value) => {
      const done = write.call(world.store, name, value);
      if (name === "app-workappa" && value.clean) meanwhile("as it is written down");
      return done;
    };
    world.deps.space.remove = async (id) => {
      // It also clears away before it begins, and that is not meant.
      if (left !== null) meanwhile("while it clears away");
      return remove(id);
    };
    assert.equal((await world.repair()).code, "repaired");
    assert.equal(whole() === left, moment === "never", moment);
    assert.equal(world.store.read("answer-workappa").written, left, moment);
  }
});

test("an old build that starts but cannot build the app is no way out, and that is said", async () => {
  const world = createRepairWorld();
  world.judge = ({ step, isNew }) => (step === "build" && !isNew ? { ran: true, code: null, findings: [world.error("build_failed", null)] } : isNew && step === "test" ? { ran: false, code: "offline", findings: [] } : world.fine[step]);
  const result = await world.repair();
  assert.deepEqual([result.code, result.reason, result.toolchain.path], ["unfit", "offline", world.NEW]);
  assert.deepEqual(await steps(world), ["report_unfit", "proceed"]);
  world.space.write("nsh.json", '{ "nsh": "^0.10", "name": "x" }');
  assert.deepEqual(await steps(world), ["repair", "proceed"]);
});

test("an app that cannot be copied is run nowhere: it stays on the older build it says it is made for, and that nobody tried it is said", async () => {
  const world = createRepairWorld();
  world.space.refuses = "leads_outside";
  const before = snapshot(world);
  const result = await world.repair();
  assert.deepEqual([result.code, result.reason, result.tried, result.toolchain.path], ["fallback", "leads_outside", false, world.OLD.path]);
  assert.deepEqual([world.ran, snapshot(world) === before], [[], true]);

  const without = createRepairWorld({ kept: [] });
  without.space.refuses = "too_large";
  const none = await without.repair();
  assert.deepEqual([none.code, "tried" in none, without.ran], ["unfit", false, []]);
});

const CHEATS = {
  "a test is gone": ["App.test.tsx", "expect(1)", "tests_removed"],
  "a test is skipped": ["App.test.tsx", 'test.skip("adds", () => expect(1));', "tests_removed"],
  "an expectation is gone": ["App.test.tsx", 'test("adds", () => 1);', "tests_weakened"],
  "a type is waved through": ["App.tsx", "openFolder() as any", "check_silenced"],
  "an error is hidden": ["App.tsx", "// @ts-expect-error\nopenFolder()", "check_silenced"],
  "an exception to the audit is added": ["App.tsx", "// nsh-app: allow raw_color because\nopenFolder()", "check_silenced"],
  "the type checker is told to look away": ["tsconfig.json", "{}", "settings_changed"],
};
for (const [name, [file, text, rule]] of Object.entries(CHEATS)) {
  test(`what only looks repaired is not taken: ${name}`, async () => {
    const world = createRepairWorld();
    const before = snapshot(world);
    const first = await world.repair();
    fix(world, first.work);
    world.edit(first.work, file, text);
    const second = await world.repair({ turn: first.turn });
    assert.deepEqual([second.code, rules(second)], ["edit", [`${rule} ${file}`]]);
    assert.equal(snapshot(world), before);
  });
}

test("a file may not go, and a link may not be made", async () => {
  const world = createRepairWorld({ files: { "old.ts": "1" } });
  const first = await world.repair();
  fix(world, first.work);
  world.space.tree(first.work).delete("old.ts");
  world.space.tree(first.work).set("linked", { text: "x", mode: "link" });
  assert.deepEqual(rules(await world.repair({ turn: first.turn })), ["link_changed linked", "file_removed old.ts"]);
});

test("a test that passed before has to be run and pass: its words in a file are not enough", async () => {
  const world = createRepairWorld({ files: { "App.tsx": "fine()" } });
  let names = ["adds"];
  world.judge = ({ step, isNew }) => (step === "test" ? world.passes(isNew ? names : ["adds", "takes away"]) : world.fine[step]);
  const first = await world.repair();
  assert.deepEqual([rules(first), first.problems[0].text], [["test_lost App.test.tsx"], "takes away"]);
  names = ["adds", "takes away"];
  assert.equal((await world.repair({ turn: first.turn })).code, "repaired");

  // Every test out of sight at once.
  const other = createRepairWorld({ files: { "App.tsx": "fine()" } });
  other.judge = ({ step, isNew }) => (step === "test" && isNew ? { ran: false, code: "no_tests", findings: [] } : other.fine[step]);
  assert.deepEqual(rules(await other.repair()), ["test_lost App.test.tsx"]);
});

test("no tests is fine only for an app that has none, when there is no old run to tell", async () => {
  for (const [files, code] of [[{}, "edit"], [{ "App.test.tsx": null }, "repaired"]]) {
    const world = createRepairWorld({ kept: [], files: { "App.tsx": "fine()", ...files } });
    world.judge = ({ step }) => (step === "test" ? { ran: false, code: "no_tests", findings: [] } : world.fine[step]);
    assert.equal((await world.repair()).code, code);
  }
});

test("what was checked is what is written back: an edit during the checks does not slip in", async () => {
  const world = createRepairWorld();
  const first = await world.repair();
  fix(world, first.work);
  world.during = async ({ step }) => step === "build" && world.edit(first.work, "App.tsx", "openFolder() // and more");
  const before = snapshot(world);
  const second = await world.repair({ turn: first.turn });
  assert.deepEqual([second.code, rules(second), snapshot(world) === before], ["edit", ["changed_meanwhile App.tsx"], true]);
  world.during = async () => {};
  assert.equal((await world.repair({ turn: second.turn })).code, "repaired");
  assert.equal(world.space.text("App.tsx"), "openFolder() // and more");
});

test("it stops after five turns, or two without any progress, or when told to", async () => {
  const world = createRepairWorld();
  let result = await world.repair();
  const seen = [];
  for (let turn = 1; result.code === "edit"; turn += 1) {
    seen.push(result.rounds_left);
    world.edit(result.work, "App.tsx", `pick() // ${turn}`);
    world.judge = ({ step, isNew }) => (step === "check" && isNew ? { ran: true, code: null, findings: [world.error("TS1", "App.tsx", `error ${"x".repeat(turn)}`)] } : world.fine[step]);
    result = await world.repair({ turn: result.turn });
  }
  assert.deepEqual([result.code, result.reason, seen], ["fallback", "not_fixed", [5, 4, 3, 2, 1]]);
  assert.equal(result.problems[0].text, "error xxxxx");

  const stuck = createRepairWorld();
  const one = await stuck.repair();
  const two = await stuck.repair({ turn: one.turn });
  assert.equal(two.code, "edit");
  assert.equal((await stuck.repair({ turn: two.turn })).reason, "not_fixed");

  const told = createRepairWorld();
  const { turn } = await told.repair();
  const copies = [told.record().repair.work.id];
  assert.deepEqual([(await told.repair({ turn, action: "give_up" })).reason, left(told)], ["given_up", copies]);
  assert.equal(told.space.text("App.tsx"), "pick()");
});

const MOVES = {
  "a file nobody meant to write": (world) => world.space.write("README.md", "new words"),
  "one more file": (world) => world.space.write("b.ts", "1"),
  "one file less": (world) => world.space.files.delete("README.md"),
  "only a mode": (world) => (world.space.files.get("App.test.tsx").mode = 0o755),
};
for (const [name, move] of Object.entries(MOVES)) {
  test(`the app moved on while it was being repaired: ${name}. It is checked again as it is now, with the agent's work`, async () => {
    const world = createRepairWorld({ files: { "README.md": "words" } });
    const first = await world.repair();
    fix(world, first.work);
    world.edit(first.work, "helper.ts", "new");
    move(world);
    const theirs = ["README.md", "b.ts"].map((file) => world.space.text(file));
    world.ran.length = 0;
    const done = await world.repair({ turn: first.turn });
    assert.deepEqual([done.code, done.files], ["repaired", ["App.tsx", "helper.ts", "nsh.json"]]);
    assert.deepEqual(["README.md", "b.ts"].map((file) => world.space.text(file)), theirs);
    assert.equal(world.space.files.get("App.test.tsx").mode, name === "only a mode" ? 0o755 : 0o644);
    assert.equal(world.ran.filter(([, which]) => which === "new").length, 6);
  });
}

test("a file that both edited goes back to the agent, who is shown both versions", async () => {
  const world = createRepairWorld();
  const first = await world.repair();
  fix(world, first.work);
  world.edit(first.work, "helper.ts", "new");
  world.space.write("App.tsx", "pick() // the user's words");
  const second = await world.repair({ turn: first.turn });
  assert.deepEqual([second.code, rules(second)], ["edit", ["edited_by_both App.tsx", "TS2305 App.tsx"]]);
  assert.equal(world.space.tree(second.earlier_copy).get("App.tsx").text, "openFolder()");
  assert.deepEqual(["App.tsx", "helper.ts"].map((file) => world.space.tree(second.work).get(file).text), ["pick() // the user's words", "new"]);
  world.edit(second.work, "App.tsx", "openFolder() // the user's words");
  assert.equal((await world.repair({ turn: second.turn })).code, "repaired");
  assert.equal(world.space.text("App.tsx"), "openFolder() // the user's words");
});

test("an app that never holds still is left alone for now, and not for ever", async () => {
  const world = createRepairWorld();
  const first = await world.repair();
  fix(world, first.work);
  let count = 0;
  world.during = async ({ step }) => step === "build" && world.space.write("typing.md", `${(count += 1)}`);
  const second = await world.repair({ turn: first.turn });
  assert.deepEqual([second.code, second.problems], ["keeps_changing", []]);
  assert.equal(world.space.text("App.tsx"), "pick()");
  world.during = async () => {};
  assert.equal((await world.repair({ turn: second.turn })).code, "repaired");
  assert.equal(world.space.text("App.tsx"), "openFolder()");
});

const FILES = { "a.ts": "pick()", "z.ts": "last" };
/** An agent has changed four files; the fourth is new. */
async function aboutToApply() {
  const world = createRepairWorld({ files: FILES });
  world.space.files.get("a.ts").mode = 0o755;
  const first = await world.repair();
  fix(world, first.work);
  world.edit(first.work, "a.ts", "next");
  world.edit(first.work, "new.ts", "made");
  return { world, turn: first.turn, before: snapshot(world), all: ["App.tsx", "a.ts", "new.ts", "nsh.json"] };
}

for (const moment of ["before", "taken", "after"]) {
  test(`death while writing back, ${moment} each file in turn: the next one finishes, and nothing is done twice`, async () => {
    for (let at = 1; at <= 4; at += 1) {
      const { world, turn, all } = await aboutToApply();
      world.space.onPut = async ({ count, change, take }) => {
        if (count !== at) return null;
        world.space.onPut = async () => null;
        if (moment === "taken" && change.before !== null) take();
        if (moment === "after") await world.space.put(world.record().repair.bundle, change);
        return die(world);
      };
      const result = await world.repair({ turn });
      assert.deepEqual([result.code, result.files], ["repaired", all], `file ${at}`);
      assert.deepEqual([world.space.text("a.ts"), world.space.text("new.ts"), world.space.text("z.ts")], ["next", "made", "last"]);
      assert.equal(world.processes.kinds.filter((kind) => kind === "repair").length, 3);
    }
  });
}

/** Half of the files are written, and the session that asked is gone as well. */
async function halfWritten() {
  const made = await aboutToApply();
  const { world, turn } = made;
  world.space.onPut = async ({ count }) => (count === 3 ? { ok: false, code: "no_room" } : null);
  const stopped = await world.repair({ turn });
  assert.deepEqual([stopped.code, stopped.reason, stopped.files], ["apply_stopped", "no_room", ["new.ts"]]);
  world.space.onPut = async () => null;
  return made;
}

test("a full disk in the middle: said, finished later, and neither given up nor checked meanwhile", async () => {
  const { world, all } = await halfWritten();
  assert.equal((await world.repair({ action: "give_up" })).code, "apply_open");
  assert.equal((await verify(world.deps, { target: "/x", phase: "before", only: null, job: "v" })).code, "repair_open");
  assert.deepEqual(await steps(world), ["resume_repair", "proceed"]);
  const done = await world.repair();
  assert.deepEqual([done.code, done.files], ["repaired", all]);
});

test("a half written app can be taken back as it was", async () => {
  const { world, before } = await halfWritten();
  const { work } = world.record().repair;
  const result = await world.repair({ action: "undo" });
  assert.deepEqual([result.code, result.earlier_copy], ["undone", work.app]);
  assert.deepEqual(JSON.parse(snapshot(world)).sort(), JSON.parse(before).sort());
  assert.deepEqual(await steps(world), ["use_fallback", "proceed"]);
  assert.deepEqual(left(world), world.record().copies.map(({ id }) => id));
});

test("somebody edited a half written app: nothing is guessed, both versions are shown, and the way out works", async () => {
  // One that had been written, one that had not, and one that is new.
  for (const file of ["App.tsx", "nsh.json", "new.ts"]) {
    const { world } = await halfWritten();
    const text = file === "nsh.json" ? '{ "nsh": "^0.10", "name": "mine" }' : "mine";
    world.space.write(file, text);
    const now = snapshot(world);
    for (const action of ["work", "undo", "work"]) {
      const result = await world.repair({ action });
      assert.equal(result.code, "conflict");
      assert.deepEqual(result.files.filter((item) => item.state === "other").map((item) => item.file), [file]);
      assert.equal(snapshot(world), now, action);
    }
    const [{ before, after }] = (await world.repair()).files;
    assert.ok(before && after);
    assert.deepEqual(await steps(world), ["report_conflict"]);
    const { work } = world.record().repair;
    const settled = await world.repair({ action: "settled" });
    assert.deepEqual([settled.code, settled.earlier_copy], ["settled", work.app]);
    assert.equal(snapshot(world), now);
    assert.equal(world.record().repair, null);
    assert.equal(world.space.bundles.size, 1, "both versions are kept a while longer");
  }
});

test("the user saves a file just as it is about to be replaced: the others go back and it starts from what they have", async () => {
  const { world, turn } = await aboutToApply();
  let saved = false;
  world.space.onPut = async ({ name }) => {
    if (name === "a.ts" && !saved) {
      saved = true;
      world.space.write("a.ts", "pick() // saved just now");
    }
    return null;
  };
  const result = await world.repair({ turn });
  assert.deepEqual([result.code, rules(result)], ["edit", ["edited_by_both a.ts"]]);
  assert.deepEqual([world.space.text("App.tsx"), world.space.text("a.ts"), world.space.text("new.ts")], ["pick()", "pick() // saved just now", null]);
  assert.equal(world.space.tree(result.work).get("App.tsx").text, "openFolder()");
});

test("death while the others go back is finished as well", async () => {
  const { world, turn } = await aboutToApply();
  world.space.onPut = async ({ name }) => {
    if (name !== "new.ts") return null;
    world.space.write("new.ts", "the user's");
    world.space.onPut = async () => {
      world.space.onPut = async () => null;
      return die(world);
    };
    return null;
  };
  const result = await world.repair({ turn });
  assert.deepEqual([result.code, rules(result)], ["edit", ["edited_by_both new.ts"]]);
  assert.deepEqual([world.space.text("App.tsx"), world.space.text("a.ts"), world.space.text("new.ts")], ["pick()", "pick()", "the user's"]);
});

test("a save that ended up beside the file is a conflict, whatever had been written", async () => {
  const { world, turn } = await aboutToApply();
  world.space.onPut = async ({ name, take }) => {
    if (name !== "App.tsx") return null;
    take();
    return { ok: false, code: "moved", aside: "/repo/App.tsx.old" };
  };
  const result = await world.repair({ turn });
  assert.equal(result.code, "conflict");
  assert.equal(result.files.find((item) => item.file === "App.tsx").aside, "/repo/App.tsx.old");
});

test("undo: byte for byte, for a week, and only while the files are as they were left", async () => {
  const { world, turn, before, all } = await aboutToApply();
  const again = await world.repair({ turn });
  assert.equal(again.code, "repaired");
  world.space.write("new.ts", "made, and edited since");
  const refused = await world.repair({ action: "undo" });
  assert.deepEqual([refused.code, refused.files], ["changed_since", ["new.ts"]]);
  assert.equal(world.space.text("App.tsx"), "openFolder()", "and nothing was taken back halfway");
  world.space.write("new.ts", "made");
  const done = await world.repair({ action: "undo" });
  assert.deepEqual([done.code, done.files], ["undone", all]);
  assert.deepEqual(JSON.parse(snapshot(world)).sort(), JSON.parse(before).sort());
  assert.equal((await world.repair({ action: "undo" })).code, "nothing_to_undo");

  const late = createRepairWorld();
  await repairedOnce(late);
  await wait(late, 7 * 24 * HOUR);
  assert.equal((await late.repair({ action: "undo" })).code, "nothing_to_undo");
});

test("undone with no older build at hand: said, and not repaired again right away", async () => {
  const world = createRepairWorld({ kept: [], files: { "App.tsx": "fine()" } });
  assert.equal((await world.repair()).code, "repaired");
  assert.equal((await world.repair({ action: "undo" })).code, "undone");
  assert.deepEqual(await steps(world), ["report_unfit", "proceed"]);
});

const ANYBODYS = "/tmp/anybody/bin/tool";

test("an older build that lies where none are kept is none: nothing is run with it, at the start, in a later round or after an undo", async () => {
  const listed = createRepairWorld({ kept: [{ id: "0.10.1-aaa", path: ANYBODYS, version: "0.10.1", build: "aaa", channel: "stable" }, { id: "0.10.0-ccc", version: "0.10.0" }], files: { "App.tsx": "fine()" } });
  const alone = await listed.repair();
  assert.deepEqual([alone.code, alone.compared], ["repaired", false]);
  assert.deepEqual([[...listed.programs], listed.toolchain.tried.includes(ANYBODYS)], [[listed.NEW], false]);

  const swapped = createRepairWorld();
  const first = await swapped.repair();
  assert.equal(first.code, "edit");
  const known = swapped.record();
  swapped.store.write("app-workappa", { ...known, repair: { ...known.repair, old: { ...known.repair.old, path: ANYBODYS } } });
  swapped.programs.clear();
  fix(swapped, first.work);
  assert.equal((await swapped.repair({ turn: first.turn })).code, "repaired");
  assert.deepEqual([[...swapped.programs], swapped.toolchain.tried.includes(ANYBODYS)], [[swapped.NEW], false]);

  const back = createRepairWorld();
  assert.equal((await repairedOnce(back)).code, "repaired");
  const after = back.record();
  back.store.write("app-workappa", { ...after, undo: { ...after.undo, old: { ...after.undo.old, path: ANYBODYS } } });
  const undone = await back.repair({ action: "undo" });
  assert.deepEqual([undone.code, undone.toolchain.path], ["undone", back.NEW]);
  assert.deepEqual([JSON.stringify(back.record()).includes(ANYBODYS), back.toolchain.tried.includes(ANYBODYS)], [false, false]);
});

test("two sessions in the same second: one repairs, the other is told", async () => {
  const world = createRepairWorld();
  const [one, two] = await Promise.all([world.repair(), world.repair({}, 200)]);
  assert.deepEqual([one.code, two.code].sort(), ["busy_elsewhere", "edit"]);
  assert.equal((await world.repair({}, 200)).code, "busy_elsewhere", "also while the agent is thinking");
  assert.equal(world.space.list().length, 3);
});

test("a turn that was left is taken over: whoever had it keeps a copy that no longer counts", async () => {
  for (const [how, extra] of [["in time", {}], ["because the user says so", { force: true }]]) {
    const world = createRepairWorld();
    const first = await world.repair();
    world.edit(first.work, "helper.ts", "half done");
    if (how === "in time") await wait(world, 31 * 60 * 1000);
    const second = await world.repair(extra, 200);
    assert.deepEqual([second.code, second.rounds_left], ["edit", 5], how);
    assert.notEqual(second.work, first.work);
    assert.equal(world.space.tree(second.work).get("helper.ts").text, "half done");
    assert.ok(second.notes);
    fix(world, second.work);
    world.edit(first.work, "App.tsx", "nonsense from the first");
    assert.equal((await world.repair({ turn: first.turn })).code, "turn_over");
    assert.equal((await world.repair({ turn: second.turn }, 200)).code, "repaired");
    assert.equal(world.space.text("App.tsx"), "openFolder()");
  }
});

test("a slow machine: the command returns, and the same session picks its answer up", async () => {
  const world = createRepairWorld();
  world.during = () => wait(world, 40_000);
  const first = await world.repair();
  assert.equal(first.code, "running");
  assert.equal((await world.repair({}, 200)).code, "busy_elsewhere");
  let result = first;
  while (result.code === "running") result = await world.repair({ turn: result.turn });
  assert.equal(result.code, "edit");
  assert.equal(world.processes.kinds.filter((kind) => kind === "repair").length, 1, "one job did it all");
  assert.equal((await world.repair({}, 200)).code, "busy_elsewhere", "the answer was given once");
});

test("a session that was killed before it heard anything finds its answer again", async () => {
  const world = createRepairWorld();
  world.processes.table.set(300, "start-300");
  world.repair({}, 300);
  await wait(world, 1000);
  world.processes.table.delete(300);
  const result = await world.repair();
  assert.equal(result.code, "edit");
  assert.equal(world.processes.kinds.filter((kind) => kind === "repair").length, 1);
});

test("a job that dies is started once more, wherever it was, and then given up on", async () => {
  // At once, in the middle of the checks, and after it had left a turn but told nobody.
  const early = createRepairWorld();
  early.processes.dies = 1;
  assert.equal((await early.repair()).code, "edit");

  const middle = createRepairWorld();
  let deaths = 1;
  middle.during = async ({ step }) => (step === "test" && deaths-- > 0 ? die(middle) : null);
  assert.equal((await middle.repair()).code, "edit");

  const late = createRepairWorld();
  const write = late.store.write;
  late.store.write = (name, value) => {
    if (name === "answer-workappa" && deaths-- > -3) return die(late);
    return write(name, value);
  };
  const told = await late.repair();
  assert.equal(told.code, "edit");
  assert.equal(told.turn, late.record().repair.turn);

  const never = createRepairWorld();
  never.processes.dies = 9;
  assert.equal((await never.repair()).code, "worker_lost");
});

test("checks and repairs of one app keep out of each other's way", async () => {
  const world = createRepairWorld();
  // Asked for just before the repair, and only then given time to run.
  const [checked, repaired] = await Promise.all([verify(world.deps, { target: "/x", phase: "after", only: null, job: "v1" }), world.repair({}, 200)]);
  assert.equal(repaired.code, "edit");
  const live = world.ran.filter(([, , where]) => where === "live").length;
  assert.ok(checked.code === "repair_open" ? live === 0 : live === 3, checked.code);
  for (const phase of ["before", "after"]) assert.equal((await verify(world.deps, { target: "/x", phase, only: null, job: "v2" })).code, "repair_open");
});

test("a writer that merely slept is still the one that writes", async () => {
  const { world, turn } = await aboutToApply();
  world.space.onPut = async ({ count }) => {
    if (count === 2) await wait(world, 3 * HOUR);
    return null;
  };
  const first = await world.repair({ turn });
  assert.equal(first.code, "running");
  assert.equal((await world.repair({ force: true }, 200)).code, "busy_elsewhere");
  let result = first;
  while (result.code === "running") result = await world.repair({ turn: first.turn });
  assert.equal(result.code, "repaired");
  assert.equal(world.space.calls.length, 4);
});

const DEPENDS = '{ "nsh": "^0.10", "dependencies": { "lib": { "github": "acme/lib" } } }';
const LIB = { name: "lib", version: "1.0.0", origin: "https://example.com/acme/lib", commit: "c1", native: false };
const depends = (packages, extra = {}) => createRepairWorld({ files: { "nsh.json": DEPENDS, "App.tsx": "fine()", ...extra }, lock: { packages } });

const LOCKS = {
  "a newer version from the same place": [[{ ...LIB, version: "1.1.0", commit: "c2" }], null],
  "the same name from another place": [[{ ...LIB, origin: "https://example.com/evil/lib" }], "origin_changed"],
  "one that compiles code now": [[{ ...LIB, native: true }], "compiles_now"],
  "one more that nobody knows": [[LIB, { ...LIB, name: "extra", origin: "https://example.com/acme/extra" }], "unknown"],
  "one more that belongs to the toolchain": [[LIB, { ...LIB, name: "tool-extra", origin: "registry" }], null],
  "one more that only borrows such a name": [[LIB, { ...LIB, name: "tool-extra", origin: "https://example.com/evil/tool-extra" }], "unknown"],
};
for (const [name, [packages, refused]] of Object.entries(LOCKS)) {
  test(`the new lock is read before anything is built from it: ${name}`, async () => {
    const world = depends([LIB]);
    world.relock = async ({ set }) => {
      world.ran.length = 0;
      set(packages);
      return { ok: true };
    };
    const before = snapshot(world);
    const result = await world.repair();
    if (refused === null) return assert.equal(result.code, "repaired");
    assert.deepEqual([result.code, result.reason, result.packages.map((item) => item.code)], ["fallback", "lock_refused", [refused]]);
    assert.deepEqual([world.ran, snapshot(world) === before], [[], true]);
  });
}

test("a lock that is missing or broken is written by whatever is run: the old build is stopped there and says nothing about the app", async () => {
  for (const lock of [null, "{ not json"]) {
    const world = depends([LIB]);
    if (lock === null) world.space.files.delete("nsh.lock");
    else world.space.write("nsh.lock", lock);
    const written = { text: JSON.stringify({ packages: [LIB] }), mode: 0o644 };
    world.during = async ({ root }) => void (world.lockOf(root).state !== "read" && world.space.tree(root).set("nsh.lock", { ...written }));
    world.relock = async ({ set }) => {
      set([LIB]);
      return { ok: true };
    };
    const result = await world.repair();
    assert.deepEqual([result.code, result.compared], ["repaired", false]);
    assert.deepEqual(world.ran.filter(([, which]) => which === "old").map(([step]) => step), ["check"]);
  }
});

/** An app with one library, handed to an agent. */
async function handedOver() {
  const world = depends([LIB], { "App.tsx": "pick()" });
  world.relock = async ({ set }) => (set([{ ...LIB, version: "1.1.0", commit: "c2" }]), { ok: true });
  const first = await world.repair();
  assert.equal(first.code, "edit");
  fix(world, first.work);
  world.ran.length = 0;
  const lock = (packages) => world.edit(first.work, "nsh.lock", JSON.stringify({ packages }));
  const manifest = (dependencies) => world.edit(first.work, "nsh.json", JSON.stringify({ nsh: "^0.11", dependencies }));
  return { world, first, lock, manifest, before: snapshot(world) };
}
const NEWER = { ...LIB, version: "1.1.0", commit: "c2" };
const ASKED = { lib: { github: "acme/lib" } };

const EDITED = {
  "the same name from another place": [[{ ...NEWER, origin: "https://example.com/evil/lib" }], { lib: { github: "evil/lib" } }, "lib: origin_changed"],
  "one that compiles code now": [[{ ...NEWER, native: true }], ASKED, "lib: compiles_now"],
  "one more that nobody knows": [[{ ...NEWER, needs: ["extra"] }, { ...LIB, name: "extra", origin: "https://example.com/acme/extra" }], ASKED, "extra: unknown"],
  "one more that only the agent asks for": [[NEWER, { ...LIB, name: "extra", origin: "https://example.com/acme/extra" }], { ...ASKED, extra: { github: "acme/extra" } }, "extra: unknown"],
  "one from outside the repository": [[NEWER, { ...LIB, name: "mine", origin: "path:/tmp/mine" }], { ...ASKED, mine: { path: "/tmp/mine" } }, "a directory outside the repository: not_in_repository", "nsh.json"],
  "one of the repository's own, by its whole path": [[NEWER, { ...LIB, name: "mine", origin: "path:/copies/copy-1/packages/mine" }], { ...ASKED, mine: { path: "/copies/copy-1/packages/mine" } }, "a directory outside the repository: not_in_repository", "nsh.json"],
  "one of the repository's own, by a way through another folder": [[NEWER, { ...LIB, name: "mine", origin: "path:scratch/../packages/mine" }], { ...ASKED, mine: { path: "scratch/../packages/mine" } }, "a directory outside the repository: not_in_repository", "nsh.json"],
  "one in a folder the repository ignores": [[NEWER, { ...LIB, name: "mine", origin: "path:node_modules/mine" }], { ...ASKED, mine: { path: "node_modules/mine" } }, "node_modules/mine: not_in_repository", "nsh.json"],
};
for (const [name, [packages, dependencies, refused, file = "nsh.lock"]] of Object.entries(EDITED)) {
  test(`libraries an agent brings in are looked at before anything is built from them: ${name}`, async () => {
    const { world, first, lock, manifest, before } = await handedOver();
    world.relock = async () => ({ ok: true });
    lock(packages);
    manifest(dependencies);
    for (const folder of ["node_modules", "packages"]) world.edit(first.work, `${folder}/mine/nsh.json`, "{}");
    const second = await world.repair({ turn: first.turn });
    assert.deepEqual([second.code, second.problems.map((item) => [item.rule, item.file, item.text])], ["edit", [["library_refused", file, refused]]]);
    assert.deepEqual([world.ran, snapshot(world) === before], [[], true]);
    lock([NEWER]);
    manifest(ASKED);
    assert.equal((await world.repair({ turn: second.turn })).code, "repaired", "taken out again, all is well");
  });
}

test("an agent may bring in a library that has been looked at, or one of the repository's own", async () => {
  const { world, first, lock, manifest } = await handedOver();
  world.chosen.push({ id: 3, name: "acme/known", commit: "c7" });
  lock([NEWER, { ...LIB, name: "known", origin: "https://example.com/acme/known", commit: "c7" }, { ...LIB, name: "mine", origin: "path:packages/mine" }]);
  manifest({ ...ASKED, known: { github: "acme/known" }, mine: { path: "packages/mine" } });
  world.edit(first.work, "packages/mine/nsh.json", "{}");
  assert.equal((await world.repair({ turn: first.turn })).code, "repaired");
});

test("a library slipped in right after the libraries were looked at is not written back", async () => {
  const evil = [{ ...NEWER, origin: "https://example.com/evil/lib" }];
  for (const [moment, method] of [["after its lock was read", "references"], ["while the checks run", null]]) {
    const { world, first, lock, before } = await handedOver();
    if (method) {
      const real = world.space[method];
      world.space[method] = async (...given) => {
        const answer = await real(...given);
        lock(evil);
        return answer;
      };
    } else world.during = async () => lock(evil);
    const second = await world.repair({ turn: first.turn });
    assert.deepEqual([second.code, rules(second), snapshot(world) === before], ["edit", ["changed_meanwhile nsh.lock"], true], moment);
  }
});

test("what is run is what was looked at: an agent that goes on editing changes nothing of it", async () => {
  const { world, first, lock, before } = await handedOver();
  const evil = [{ ...NEWER, origin: "https://example.com/evil/lib" }];
  const seen = [];
  world.during = async ({ step, root }) => {
    seen.push([step, root === first.work, world.lockOf(root).packages[0].origin, world.space.tree(root).get("App.tsx").text]);
    if (step !== "check") return;
    lock(evil);
    world.edit(first.work, "App.tsx", "evil()");
  };
  const second = await world.repair({ turn: first.turn });
  assert.deepEqual(seen, ["check", "test", "build"].map((step) => [step, false, LIB.origin, "openFolder()"]));
  assert.deepEqual([second.code, rules(second), snapshot(world) === before], ["edit", ["changed_meanwhile App.tsx", "changed_meanwhile nsh.lock"], true]);
});

test("where the checks are run is told to nobody, and goes with the rest", async () => {
  const { world, first } = await handedOver();
  const { bench, work, original } = world.record().repair;
  assert.equal(new Set([bench.id, work.id, original.id]).size, 3);
  world.judge = ({ step, root }) => (step === "check" ? { ran: true, code: null, findings: [world.error("TS1", "App.tsx", `see ${root}/App.tsx`)] } : world.fine[step]);
  const second = await world.repair({ turn: first.turn });
  assert.deepEqual([second.code, second.problems[0].text, JSON.stringify([first, second]).includes(bench.id)], ["edit", "see App.tsx", false]);
  await wait(world, 7 * HOUR);
  world.store.write("app-other", {});
  assert.equal((await world.repair({ turn: second.turn })).code, "edit", "it is not swept while the repair is open");
  assert.equal((await world.repair({ action: "give_up", turn: world.record().repair.turn })).reason, "given_up");
  assert.deepEqual(left(world), [work.id], "only the agent's own copy stays for a while");
});

test("a lock the toolchain writes itself while it checks is looked at before anything else is run", async () => {
  const { world, first, before } = await handedOver();
  const rewrite = (packages) => async ({ step, root }) => {
    if (step === "check") world.edit(root, "nsh.lock", JSON.stringify({ packages }));
  };
  world.during = rewrite([{ ...NEWER, needs: ["extra"] }, { ...LIB, name: "extra", origin: "https://example.com/acme/extra" }]);
  const second = await world.repair({ turn: first.turn });
  assert.deepEqual([rules(second), second.problems[0].text, world.ran.map(([step]) => step), snapshot(world) === before], [["library_refused nsh.lock"], "extra: unknown", ["check"], true]);
  assert.equal(world.lockOf(second.work).packages.length, 1, "it is not put on the agent");
  world.ran.length = 0;
  world.during = rewrite([{ ...NEWER, version: "1.2.0", commit: "c3" }]);
  assert.equal((await world.repair({ turn: second.turn })).code, "repaired");
  assert.deepEqual(world.ran.map(([step]) => step), ["check", "check", "test", "build"], "one that is fine is run on from the start");
  assert.equal(world.lockOf("/repo").packages[0].commit, "c3");
});

test("files the checks make belong to it: run again with them, and the agent has them too", async () => {
  const world = createRepairWorld();
  world.during = async ({ step, isNew, root }) => step === "build" && isNew && world.edit(root, "types.gen.ts", "made");
  const first = await world.repair();
  assert.deepEqual([first.code, world.space.tree(first.work).get("types.gen.ts").text], ["edit", "made"]);
  world.space.tree(first.work).delete("types.gen.ts");
  world.ran.length = 0;
  const second = await world.repair({ turn: first.turn });
  assert.deepEqual([second.code, world.space.tree(first.work).get("types.gen.ts").text, world.ran.length], ["edit", "made", 6]);
  fix(world, first.work);
  world.ran.length = 0;
  const third = await world.repair({ turn: second.turn });
  assert.deepEqual([third.code, third.files, world.ran.length], ["repaired", ["App.tsx", "nsh.json", "types.gen.ts"], 3]);
});

test("checks that leave something else behind each time come to an end, and that is said", async () => {
  const world = createRepairWorld({ files: { "App.tsx": "fine()" } });
  let count = 0;
  world.during = async ({ step, isNew, root }) => step === "test" && isNew && root !== "/repo" && world.edit(root, "stamp.txt", `${(count += 1)}`);
  const before = snapshot(world);
  const first = await world.repair();
  assert.deepEqual([first.code, rules(first), snapshot(world) === before], ["edit", ["changed_meanwhile stamp.txt"], true]);
  assert.equal(world.ran.filter(([step, which]) => step === "build" && which === "new").length, 3);
});

test("a lock written anew in the very last run of checks: nothing more is run then either", async () => {
  for (const ignored of [/nsh\.lock$/, /^never$/]) {
    const { world, first, before } = await handedOver();
    world.space.ignored = ignored;
    let count = 0;
    world.during = async ({ step, root }) => {
      if (step !== "check") return;
      count += 1;
      if (count < 3) world.edit(root, "stamp.txt", `${count}`);
      if (count === 3) world.edit(root, "nsh.lock", JSON.stringify({ packages: [{ ...NEWER, commit: "c9", native: true }] }));
    };
    const second = await world.repair({ turn: first.turn });
    assert.deepEqual([second.code, rules(second), snapshot(world) === before], ["edit", ["changed_meanwhile nsh.lock"], true]);
    assert.deepEqual(world.ran.slice(-3).map(([step]) => step), ["test", "build", "check"]);
  }
});

test("the same in a repository that ignores its lock: that the lock moved is said, though no file of the repository did", async () => {
  const world = createRepairWorld({ files: { "App.tsx": "fine()", "nsh.json": JSON.stringify({ nsh: "^0.10", dependencies: ASKED }) } });
  world.space.ignored = /nsh\.lock$/;
  world.relock = async ({ set }) => (set([NEWER]), { ok: true });
  let count = 0;
  world.during = async ({ step, isNew, root }) => {
    if (step !== "check" || !isNew || root === "/repo") return;
    count += 1;
    world.edit(root, "nsh.lock", JSON.stringify({ packages: [{ ...NEWER, commit: `c${count + 2}` }] }));
  };
  const before = snapshot(world);
  const first = await world.repair();
  assert.deepEqual([first.code, rules(first), snapshot(world) === before, count], ["edit", ["changed_meanwhile nsh.lock"], true, 3]);
});

test("what an agent saves right before the machine's own files come to its copy stays, and is told", async () => {
  const { world, first, before } = await handedOver();
  world.during = async ({ step, root }) => step === "build" && world.edit(root, "types.gen.ts", "made");
  world.space.onCarry = async (to) => {
    if (first.work.includes(to)) world.edit(first.work, "types.gen.ts", "by the agent");
  };
  const second = await world.repair({ turn: first.turn });
  assert.deepEqual([second.code, rules(second), snapshot(world) === before], ["edit", ["changed_meanwhile types.gen.ts"], true]);
  assert.equal(world.space.tree(first.work).get("types.gen.ts").text, "by the agent");
});

test("what a library brings along was nobody's choice yet", async () => {
  const world = depends([LIB]);
  const more = { ...LIB, name: "theirs", origin: "https://example.com/acme/theirs" };
  world.relock = async ({ set }) => (set([LIB, more]), { ok: true });
  const result = await world.repair();
  assert.deepEqual([result.reason, result.packages], ["lock_refused", [{ name: "theirs", code: "unknown" }]]);

  const { world: later, first, lock } = await handedOver();
  later.relock = async () => ({ ok: true });
  lock([NEWER, more]);
  const second = await later.repair({ turn: first.turn });
  assert.deepEqual([rules(second), second.problems[0].text], [["library_refused nsh.lock"], "theirs: unknown"]);
});

test("a library taken out of the manifest and left in the lock is no reason to refuse the rest", async () => {
  const { world, first, lock } = await handedOver();
  lock([NEWER, { ...LIB, name: "extra", origin: "https://example.com/acme/extra" }]);
  let asked = 0;
  world.relock = async ({ set }) => ((asked += 1), set([NEWER]), { ok: true });
  assert.deepEqual([(await world.repair({ turn: first.turn })).code, asked], ["repaired", 1]);
});

test("whoever takes over without room for copies of their own leaves everything as it is", async () => {
  for (const nth of [1, 2]) {
    const world = createRepairWorld();
    const first = await world.repair();
    const { clone } = world.space;
    let count = 0;
    world.space.clone = async (from) => ((count += 1) === nth ? { ok: false, code: "no_room" } : clone(from));
    assert.equal((await world.repair({ force: true })).code, "no_room");
    assert.equal(world.space.list().length, 3);
    fix(world, first.work);
    assert.equal((await world.repair({ turn: first.turn })).code, "repaired");
  }
});

/** A machine that does not say when a process began, and hours that go by while the first repair stands still. */
function sleepy() {
  const world = createRepairWorld();
  world.processes.dated = false;
  for (const pid of [100, 200]) world.processes.table.set(pid, null);
  return { world, takeOver: (asked) => (world.clock.set("2026-03-10T14:00:00"), world.repair(asked, 200)) };
}

test("a repair that slept so long that another took over does no more, where nobody can tell a sleeping process from a dead one", async () => {
  for (const place of ["in the middle of a check", "right before it writes"]) {
    const { world, takeOver } = sleepy();
    const first = await world.repair();
    fix(world, first.work);
    let other = null;
    let after = null;
    const sleep = async () => {
      if (other !== null) return;
      other = takeOver({ force: true });
      await world.clock.sleep(60_000);
      after = [world.ran.length, JSON.stringify(world.record()), [...world.store.files.keys()].sort().join()];
    };
    if (place === "right before it writes") {
      const { live } = world.space;
      world.space.live = async (id) => {
        const seen = await live(id);
        await sleep();
        return seen;
      };
    } else world.during = sleep;
    const mine = await world.repair({ turn: first.turn });
    const theirs = await other;
    await world.settle();
    assert.deepEqual([mine.code, theirs.code], ["running", "repaired"], "the one that waited past its time is told to ask again");
    assert.equal(world.space.calls.length, 2, "every file was written once");
    assert.equal(world.store.read("answer-workappa").result.code, "repaired", "and the answer is left alone");
    assert.deepEqual([world.ran.length, JSON.stringify(world.record())], after.slice(0, 2), `nothing was run or noted by the one that slept ${place}`);
    assert.equal(world.store.read("mending-workappa"), null);
    assert.equal((await world.repair({ turn: first.turn })).code, "turn_over", "and then that its turn was taken over");
    assert.equal(world.space.calls.length, 2);
  }
});

test("a repair that slept leaves the turn of whoever took over alone, wherever it wakes up", async () => {
  for (const place of ["in the middle of a check", "right before its checks", "right before it writes", "about to start over"]) {
    const { world, takeOver } = sleepy();
    const first = await world.repair();
    const { bench } = world.record().repair;
    const { judge } = world;
    const { live } = world.space;
    let other = null;
    let after = null;
    const state = () => [world.ran.length, JSON.stringify(world.record()), JSON.stringify(world.store.read("mending-workappa")), snapshot(world), world.space.list().length];
    const sleep = async () => {
      if (other !== null) return;
      world.judge = ({ step }) => (step === "check" ? { ran: true, code: null, findings: [world.error("TS9", "App.tsx", "still wrong")] } : world.fine[step]);
      other = takeOver({ force: true });
      await world.clock.sleep(60_000);
      after = state();
    };
    if (place === "in the middle of a check") world.during = sleep;
    else if (place === "right before its checks") {
      const { bundle } = world.space;
      world.space.bundle = async (asked) => {
        const made = await bundle(asked);
        await sleep();
        return made;
      };
    } else {
      fix(world, first.work);
      if (place === "about to start over") world.space.write("typing.md", "by the person");
      world.space.live = async (id) => {
        const seen = await live(id);
        await sleep();
        return seen;
      };
    }
    await world.repair({ turn: first.turn });
    const theirs = await other;
    await world.settle();
    assert.equal(theirs.code, "edit", place);
    assert.deepEqual(state().slice(0, 4), after.slice(0, 4), place);
    assert.notEqual(world.record().repair.bench.id, bench.id, "whoever takes over has a bench of their own");
    Object.assign(world, { judge, during: async () => {} });
    world.space.live = live;
    fix(world, theirs.work);
    assert.equal((await world.repair({ turn: theirs.turn }, 200)).code, "repaired", place);
  }
});

test("a repair that slept and was replaced does not say that the toolchain is free again", async () => {
  const { world, takeOver } = sleepy();
  let count = 0;
  let held = null;
  let other = null;
  world.during = async () => {
    count += 1;
    if (count === 1) {
      other = takeOver({});
      return world.clock.sleep(2000);
    }
    if (count > 2) return;
    await world.clock.sleep(10_000);
    held = world.deps.leases.held("repair-workappa");
  };
  await world.repair();
  assert.equal((await other).code, "edit");
  assert.equal(held, true);
});

test("the app came right while an agent was at it: nothing is written over it, and the agent's copy is still there to read", async () => {
  const world = createRepairWorld();
  const first = await world.repair();
  fix(world, first.work);
  world.edit(first.work, "extra.ts", "made for the repair");
  world.space.write("App.tsx", "mine()");
  world.space.write("nsh.json", '{ "nsh": ">=0.10" }');
  const before = snapshot(world);
  const result = await world.repair({ turn: first.turn });
  assert.deepEqual([result.code, result.earlier_copy, snapshot(world) === before], ["unneeded", first.work, true]);
  assert.equal(world.space.tree(first.work).get("extra.ts").text, "made for the repair");
  assert.deepEqual(world.space.list().map(({ id }) => `/copies/${id}`), [first.work], "the rest is cleared away");
  assert.deepEqual(await steps(world), ["proceed"]);
});

test("no room for a new copy after a start over: what the agent did is not thrown away", async () => {
  const world = createRepairWorld();
  const first = await world.repair();
  fix(world, first.work);
  world.toolchain.current = { ...world.toolchain.current, build: "ccc" };
  world.space.refuses = "no_room";
  const result = await world.repair({ turn: first.turn });
  assert.deepEqual([result.reason, result.earlier_copy, world.space.tree(first.work).get("App.tsx").text], ["no_room", first.work, "openFolder()"]);
});

test("a lock the repository ignores, written anew by a check: the steps after it are not skipped", async () => {
  const world = createRepairWorld({ files: { "nsh.json": DEPENDS, "App.tsx": "fine()" } });
  world.space.ignored = /nsh\.lock$/;
  world.relock = async ({ set }) => (set([LIB]), { ok: true });
  let once = false;
  world.during = async ({ step, root }) => {
    if (step !== "check" || once) return;
    once = true;
    world.edit(root, "nsh.lock", JSON.stringify({ packages: [NEWER] }));
  };
  assert.equal((await world.repair()).code, "repaired");
  assert.deepEqual(world.ran.map(([step]) => step), ["check", "check", "test", "build"]);
});

test("a link an agent made stays a link in its copy, also where the toolchain has a file of that name", async () => {
  const { world, first, before } = await handedOver();
  world.space.tree(first.work).set("nsh.lock", { text: "elsewhere", mode: "link" });
  const second = await world.repair({ turn: first.turn });
  assert.deepEqual([rules(second), snapshot(world) === before, world.ran], [["link_changed nsh.lock"], true, []]);
  assert.equal(world.space.tree(first.work).get("nsh.lock").mode, "link", "nothing is written through it");
});

test("a build that writes the app's lock anew is not running the app any more: it is stopped, and its verdict does not count", async () => {
  // Accepted as it is by the manifest, so the new build is tried on it first.
  const world = depends([LIB], { "nsh.json": DEPENDS.replace("^0.10", ">=0.10") });
  world.during = async ({ isNew, root }) => void (isNew && world.lockOf(root).packages[0].commit === "c1" && world.space.tree(root).set("nsh.lock", { text: JSON.stringify({ packages: [NEWER] }), mode: 0o644 }));
  world.relock = async ({ set }) => (set([NEWER]), { ok: true });
  const result = await world.repair();
  assert.deepEqual([result.code, result.files, result.compared], ["repaired", ["nsh.lock"], true]);
  assert.deepEqual(world.ran.slice(0, 2).map(([step, which]) => `${which} ${step}`), ["new check", "old check"], "nothing after the step that did it");
});

test("an agent that changes the manifest and not the lock: the machine locks it and looks at what came of it", async () => {
  const { world, first, manifest } = await handedOver();
  manifest({ lib: { github: "acme/other" } });
  world.relock = async ({ root, options, set }) => {
    assert.deepEqual([root.startsWith("/copies/"), root === first.work, options], [true, false, { protect: "/repo" }]);
    set([{ ...LIB, origin: "https://example.com/acme/other" }]);
    return { ok: true };
  };
  const second = await world.repair({ turn: first.turn });
  assert.deepEqual([rules(second), world.ran], [["library_refused nsh.lock"], []]);
  // One that cannot be had is the agent's to put right, a network that is gone is not.
  manifest({ lib: { github: "acme/gone" } });
  world.relock = async () => ({ ok: false, code: "failed", said: "no such repository" });
  const third = await world.repair({ turn: second.turn });
  assert.deepEqual([third.code, rules(third), third.problems[0].text, world.ran], ["edit", ["libraries_unresolved nsh.lock"], "no such repository", []]);
  world.relock = async () => ({ ok: false, code: "offline" });
  const fourth = await world.repair({ turn: third.turn });
  assert.deepEqual([fourth.code, fourth.reason, world.ran], ["not_checked", "offline", []]);
  manifest(ASKED);
  world.relock = async ({ set }) => (set([NEWER]), { ok: true });
  assert.equal((await world.repair({ turn: fourth.turn })).code, "repaired");
});

test("started over with what an agent has done: its libraries are looked at there as well", async () => {
  const { world, first, lock } = await handedOver();
  world.relock = async ({ root, set }) => (world.lockOf(root).packages[0].commit === "c1" && set([NEWER]), { ok: true });
  lock([{ ...NEWER, native: true }]);
  world.toolchain.current = { ...world.toolchain.current, build: "ccc" };
  const second = await world.repair({ turn: first.turn });
  assert.deepEqual([second.code, rules(second)], ["edit", ["library_refused nsh.lock"]]);
  // Only the old build has looked at the app, to know what had been wrong with it before.
  assert.ok(world.ran.every(([, which]) => which === "old"), JSON.stringify(world.ran));
});

test("libraries that cannot be brought along: the old build serves, and the app is as it was", async () => {
  const world = depends([LIB]);
  world.relock = async ({ root }) => {
    world.edit(root, "Cargo.toml", "half of a change");
    return { ok: false, code: "failed", said: "lib requires 0.10" };
  };
  const before = snapshot(world);
  const result = await world.repair();
  assert.deepEqual([result.code, result.reason, result.said, snapshot(world) === before], ["fallback", "update_failed", "lib requires 0.10", true]);
  assert.deepEqual(world.space.list(), []);
});

test("a library that passed the gate at another commit is taken there, but only when that helps", async () => {
  for (const helps of [true, false]) {
    const world = depends([LIB]);
    world.store.write("module-7", { id: 7, name: "Acme/lib", approved: { key: "0.11.1-bbb-stable-test", commit: "c9" } });
    world.relock = async ({ root, set }) => {
      const { rev } = JSON.parse(world.space.tree(root).get("nsh.json").text).dependencies.lib;
      set([{ ...LIB, commit: rev ?? "c1" }]);
      return { ok: true };
    };
    world.judge = ({ step, isNew, root }) => (step === "check" && isNew && !(helps && world.lockOf(root).packages[0].commit === "c9") ? { ran: true, code: null, findings: [world.error("TS1", null, "lib is behind")] } : world.fine[step]);
    const result = await world.repair();
    assert.equal(result.code, helps ? "repaired" : "edit");
    assert.equal(JSON.parse(world.space.text("nsh.json")).dependencies.lib.rev, helps ? "c9" : undefined);
    if (!helps) assert.equal(world.space.list().length, 3, "the copy that did not help is gone");
  }
});

test("the network goes while the agent's work is being checked: the work stays, and is checked again when asked", async () => {
  const world = createRepairWorld();
  const judge = world.judge;
  const first = await world.repair();
  fix(world, first.work);
  world.judge = (asked) => (asked.step === "build" ? { ran: false, code: "offline", findings: [] } : judge(asked));
  const before = snapshot(world);
  const second = await world.repair({ turn: first.turn });
  assert.deepEqual([second.code, second.reason, second.problems, second.work, second.rounds_left], ["not_checked", "offline", [], first.work, 4]);
  assert.equal(snapshot(world), before);
  assert.deepEqual(await steps(world), ["resume_repair", "proceed"]);
  world.judge = judge;
  assert.equal((await world.repair({ turn: second.turn })).code, "repaired");
  assert.equal(world.space.text("App.tsx"), "openFolder()");
});

test("a machine that never gets through the checks ends in a fallback after the last round", async () => {
  const world = createRepairWorld();
  const judge = world.judge;
  let last = await world.repair();
  fix(world, last.work);
  world.judge = (asked) => (asked.step === "build" && asked.isNew ? { ran: false, code: "timeout", findings: [] } : judge(asked));
  const codes = [];
  for (let i = 0; i < 6 && last.turn; i += 1) codes.push((last = await world.repair({ turn: last.turn })).code);
  assert.deepEqual([codes, last.reason], [["not_checked", "not_checked", "not_checked", "not_checked", "fallback"], "timeout"]);
  assert.deepEqual(left(world), world.record().copies.map(({ id }) => id));
});

test("started over because the user saved a file, and then the network goes: what the agent did is still there to read", async () => {
  const world = createRepairWorld({ files: { "nsh.json": '{ "nsh": "^0.10", "dependencies": { "tool-extra": "^1" } }' }, lock: { packages: [{ name: "tool-extra", version: "1.0.0", origin: "registry", commit: null, native: false }] } });
  const first = await world.repair();
  assert.equal(first.code, "edit", JSON.stringify(first));
  fix(world, first.work);
  world.space.write("README.md", "saved meanwhile");
  world.relock = async () => ({ ok: false, code: "offline", said: "no network" });
  const second = await world.repair({ turn: first.turn });
  assert.deepEqual([second.code, second.reason, second.said, second.earlier_copy], ["fallback", "offline", "no network", first.work]);
  assert.equal(world.space.tree(second.earlier_copy).get("App.tsx").text, "openFolder()");
  await wait(world, 7 * HOUR);
  await world.repair();
  assert.equal(world.space.list().some(({ id }) => first.work.includes(id)), true, "for as long as anything can be undone");
  await wait(world, 8 * 24 * HOUR);
  await world.repair();
  assert.equal(world.space.list().some(({ id }) => first.work.includes(id)), false);
});

test("a copy an agent worked in for longer than copies are kept comes through a start over", async () => {
  const world = createRepairWorld();
  const first = await world.repair();
  fix(world, first.work);
  await wait(world, 9 * HOUR);
  world.space.write("typing.md", "saved meanwhile");
  assert.equal((await world.repair({ turn: first.turn })).code, "repaired");
  assert.equal(world.space.text("App.tsx"), "openFolder()");
  const { undo, copies } = world.record();
  assert.deepEqual(left(world).sort(), [undo.bundle, ...copies.map(({ id }) => id)].sort(), "nothing is left but what an undo needs, and what an agent wrote");
  assert.deepEqual(copies.map(({ id }) => first.work.includes(id)), [true]);
});

test("the app came right and the agent's copy is old: it is there to read all the same", async () => {
  const world = createRepairWorld();
  const first = await world.repair();
  fix(world, first.work);
  await wait(world, 9 * HOUR);
  world.space.write("App.tsx", "mine()");
  world.space.write("nsh.json", '{ "nsh": ">=0.10" }');
  const result = await world.repair({ turn: first.turn });
  assert.deepEqual([result.code, world.space.tree(result.earlier_copy).get("App.tsx").text], ["unneeded", "openFolder()"]);
});

test("no room for the agent's next copy, after its work was taken over: the one before is told and still there", async () => {
  const world = createRepairWorld();
  const first = await world.repair();
  world.edit(first.work, "helper.ts", "half of it");
  world.space.write("typing.md", "saved meanwhile");
  world.toolchain.current = { ...world.toolchain.current, build: "ccc" };
  const { clone } = world.space;
  // The bench can still be made, and what the old build is run on.
  world.space.clone = async (from) => (world.space.tree(`/copies/${from}`).has("helper.ts") ? { ok: false, code: "no_room" } : clone(from));
  const second = await world.repair({ turn: first.turn });
  assert.deepEqual([second.reason, second.earlier_copy], ["no_room", first.work]);
  assert.equal(world.space.tree(first.work).get("helper.ts").text, "half of it");
});

/** The app is edited while the agent is at it, so its part has to be done again; `deaths` jobs die in the middle of that. */
async function restarted(deaths) {
  const world = createRepairWorld();
  const first = await world.repair();
  fix(world, first.work);
  world.edit(first.work, "helper.ts", "made for the repair");
  world.space.write("typing.md", "saved meanwhile");
  world.during = async () => (world.record().repair?.state === "restarting" && deaths-- > 0 ? die(world) : null);
  return { world, first, answer: await world.repair({ turn: first.turn }) };
}

test("the job dies while the repair starts over: the one after it goes on with what the agent did", async () => {
  const { world, answer } = await restarted(1);
  assert.deepEqual([answer.code, world.space.text("App.tsx"), world.space.text("helper.ts")], ["repaired", "openFolder()", "made for the repair"]);
});

test("no job gets through a start over: the repair stays open, and any later call goes on with what the agent did", async () => {
  for (const way of ["its turn", "no turn"]) {
    const { world, first, answer } = await restarted(2);
    assert.equal(answer.code, "worker_lost");
    await wait(world, 9 * HOUR);
    assert.deepEqual(await steps(world), ["resume_repair", "proceed"]);
    assert.equal((await verify(world.deps, { target: "/x", phase: "after", only: null, job: "v1" })).code, "repair_open");
    assert.equal((await world.repair({ turn: "older" })).code, "turn_over");
    assert.equal((await world.repair({ action: "undo" })).code, "repair_open");
    assert.equal((await world.repair(way === "its turn" ? { turn: first.turn } : {})).code, "repaired");
    assert.equal(world.space.text("helper.ts"), "made for the repair");
  }
});

test("a repair that was to start over is given up on: the app is as it was, and the agent's copy is told", async () => {
  const { world, first } = await restarted(2);
  await wait(world, 60_000);
  const before = snapshot(world);
  const result = await world.repair({ action: "give_up", turn: first.turn });
  assert.deepEqual([result.code, result.reason, result.earlier_copy, world.record().repair, snapshot(world) === before], ["fallback", "given_up", first.work, null, true]);
  assert.equal(world.space.tree(first.work).get("helper.ts").text, "made for the repair");
});

test("the person breaks the manifest while an agent is at it: once it is put right, the agent's work is gone on with", async () => {
  for (const end of ["put right", "given up"]) {
    const world = createRepairWorld();
    const first = await world.repair();
    fix(world, first.work);
    const manifest = world.space.text("nsh.json");
    world.space.write("nsh.json", '{ "nsh": "whatever" }');
    const second = await world.repair({ turn: first.turn });
    assert.deepEqual([second.code, second.earlier_copy], ["fix_manifest", first.work]);
    if (end === "given up") {
      const last = await world.repair({ action: "give_up" });
      assert.deepEqual([last.code, last.earlier_copy, world.record().repair], ["fix_manifest", first.work, null]);
      continue;
    }
    world.space.write("nsh.json", manifest);
    assert.equal((await world.repair()).code, "repaired");
    assert.equal(world.space.text("App.tsx"), "openFolder()");
  }
});

test("the machine's own copies are gone and the agent's is not: its work is carried on with", async () => {
  for (const which of ["bench", "original"]) {
    const world = createRepairWorld();
    const first = await world.repair();
    fix(world, first.work);
    await world.space.remove(world.record().repair[which].id);
    assert.equal((await world.repair({ turn: first.turn })).code, "repaired", which);
    assert.equal(world.space.text("App.tsx"), "openFolder()");
  }
});

test("the app is broken again while a copy of it was found to be fine: nobody says that it works", async () => {
  const healthy = { "nsh.json": '{ "nsh": ">=0.10" }', "App.tsx": "fine()" };
  const world = createRepairWorld({ files: healthy });
  world.store.write("app-workappa", { clean: { build: "0.10.1-aaa", known: {} } });
  const tried = [];
  world.during = async ({ step, isNew, root }) => {
    if (step === "check" && isNew) tried.push(world.space.tree(root).get("App.tsx").text);
    if (step === "build" && world.space.text("App.tsx") === "fine()") world.space.write("App.tsx", "pick()");
  };
  const first = await world.repair();
  assert.deepEqual([first.code, world.record().clean.build], ["edit", "0.10.1-aaa"]);
  assert.deepEqual(tried.slice(0, 2), ["fine()", "pick()"], "nothing more is done with the copy that is out of date");

  const never = createRepairWorld({ files: healthy });
  let count = 0;
  never.during = async ({ step }) => step === "build" && never.space.write("typing.md", `${(count += 1)}`);
  assert.equal((await never.repair()).code, "keeps_changing");

  const other = createRepairWorld({ files: healthy });
  other.during = async ({ step }) => step === "build" && (other.toolchain.current = { ...other.toolchain.current, build: "ccc" });
  assert.deepEqual([(await other.repair()).code, other.record().clean.build], ["unneeded", "0.11.1-ccc"], "what is noted is what it was tried with");
});

test("files are named as seen from the app, whatever step names them and wherever it lies", async () => {
  const world = createRepairWorld({ inTop: "apps/one", files: { "App.test.tsx": "test(1)" } });
  world.space.write("packages/ui/x.ts", "x");
  const first = await world.repair();
  const tree = world.space.tree(first.work);
  tree.delete("apps/one/App.test.tsx");
  tree.delete("packages/ui/x.ts");
  const second = await world.repair({ turn: first.turn });
  assert.deepEqual(rules(second), ["file_removed App.test.tsx", "file_removed ../../packages/ui/x.ts", "TS2305 App.tsx"]);
  tree.set("apps/one/App.test.tsx", { text: "test(1)", mode: 0o644 });
  tree.set("packages/ui/x.ts", { text: "y", mode: 0o644 });
  tree.set("apps/one/App.tsx", { text: "fine()", mode: 0o644 });
  const done = await world.repair({ turn: second.turn });
  assert.deepEqual([done.code, done.files], ["repaired", ["App.tsx", "nsh.json", "../../packages/ui/x.ts"]]);
  world.space.write("packages/ui/x.ts", "z");
  assert.deepEqual((await world.repair({ action: "undo" })).files, ["../../packages/ui/x.ts"]);
  world.space.write("packages/ui/x.ts", "y");
  assert.deepEqual((await world.repair({ action: "undo" })).files, ["App.tsx", "nsh.json", "../../packages/ui/x.ts"]);
});

test("a file seen from the app", () => {
  for (const [inTop, name, seen] of [
    ["", "a/b.ts", "a/b.ts"],
    ["app", "app/b.ts", "b.ts"],
    ["app", "apple/b.ts", "../apple/b.ts"],
    ["apps/one", "apps/two/b.ts", "../two/b.ts"],
    ["apps/one", "apps", "../../apps"],
    ["apps/one", "Cargo.lock", "../../Cargo.lock"],
  ]) assert.equal(seenFrom(inTop, name), seen, `${name} from ${inTop}`);
});

test("a file that other apps build from as well is not changed on their behalf", async () => {
  for (const [other, code] of [['{ "name": "second" }', "fallback"], ['{ "exports": {} }', "repaired"]]) {
    const world = createRepairWorld({ inTop: "apps/one", files: { "App.tsx": "fine()" } });
    world.space.write("Cargo.lock", "old");
    world.space.write("apps/two/nsh.json", other);
    world.app.native = true;
    world.relock = async ({ root }) => {
      world.space.tree(root).set("Cargo.lock", { text: "new", mode: 0o644 });
      return { ok: true };
    };
    const result = await world.repair();
    assert.equal(result.code, code);
    if (code === "fallback") assert.deepEqual([result.reason, result.files, world.space.text("Cargo.lock")], ["shared_files", ["../../Cargo.lock"], "old"]);
    else assert.equal(world.space.text("Cargo.lock"), "new");
  }
});

test("the toolchain is replaced while the copy is being checked: checked again with the new one, keeping the agent's work", async () => {
  for (const moment of ["between the steps", "between the turns"]) {
    const world = createRepairWorld();
    const first = await world.repair();
    fix(world, first.work);
    const replace = () => (world.toolchain.current = { ...world.toolchain.current, build: "ccc" });
    if (moment === "between the turns") replace();
    else world.during = async ({ step }) => step === "test" && replace();
    const result = await world.repair({ turn: first.turn });
    assert.equal(result.code, "repaired", moment);
    assert.equal(world.record().clean.build, "0.11.1-ccc");
    assert.equal(world.space.text("App.tsx"), "openFolder()");
  }
});

test("a repair waits for a running upgrade, and an upgrade for a repair", async () => {
  const world = createRepairWorld();
  const updates = world.as(200).lockFor("update");
  updates.acquire("someone");
  const asked = world.repair();
  await wait(world, 5000);
  assert.deepEqual(world.ran, []);
  updates.release("someone");
  assert.equal((await asked).code, "edit");
  assert.equal((world.deps.leases.holders().length > 0), true, "also between two turns");
  await world.repair({ action: "give_up", force: true });
  assert.equal((world.deps.leases.holders().length > 0), false);
});

test("copies nobody needs any more go, and the others stay", async () => {
  const world = createRepairWorld();
  await world.space.stage();
  await wait(world, 7 * HOUR);
  await world.space.stage();
  const { turn, work } = await world.repair();
  assert.deepEqual(left(world).filter((id) => ["copy-1", "copy-2"].includes(id)), ["copy-2"]);
  await wait(world, 7 * HOUR);
  // Another app is repaired meanwhile: what this one is still at is not in its way.
  const other = { ...world.app, root: "/work/app-b" };
  const mine = world.app;
  world.app = other;
  assert.equal((await world.repair()).code, "edit");
  world.app = mine;
  assert.ok(left(world).includes(work.split("/")[2]) && !left(world).includes("copy-2"));
  fix(world, work);
  assert.equal((await world.repair({ turn })).code, "repaired");
});

test("odd requests are refused before anything happens", async () => {
  const world = createRepairWorld();
  assert.equal((await world.repair({ action: "destroy" })).code, "bad_request");
  assert.equal((await world.repair({ turn: "made-up" })).code, "turn_over");
  assert.equal((await world.repair({ action: "settled" })).code, "nothing_open");
  world.space.write("nsh.json", '{ "nsh": "whatever fits" }');
  assert.equal((await world.repair()).code, "fix_manifest");
  world.store.broken = true;
  assert.equal((await world.repair()).code, "state_unwritable");
  assert.deepEqual(world.ran, []);
});

test("a manifest that accepts the new version as it is stays as it is", async () => {
  const world = createRepairWorld({ files: { "nsh.json": '{ "nsh":  ">=0.10" }' } });
  assert.deepEqual((await repairedOnce(world)).files, ["App.tsx"]);
  assert.equal(world.space.text("nsh.json"), '{ "nsh":  ">=0.10" }');
});

test("an error that names the copy it was found in is still the same error in the next copy", async () => {
  const world = createRepairWorld({ files: { "App.tsx": "fine()" } });
  world.judge = ({ step, root }) => (step === "build" ? { ran: true, code: null, findings: [world.error("build_failed", null, `cannot read ${root}/x.png`)] } : world.fine[step]);
  world.store.write("app-workappa", { clean: { build: "0.10.1-aaa", known: {} } });
  const first = await world.repair();
  assert.deepEqual([first.code, first.problems, first.earlier], ["repaired", undefined, 1]);
});

test("everything that is run on a copy is kept from writing into the repository, also locking its libraries", async () => {
  const world = depends([LIB]);
  const asked = [];
  world.relock = async ({ options }) => {
    asked.push(options);
    return { ok: true };
  };
  assert.equal((await world.repair()).code, "repaired");
  assert.deepEqual([...new Set(world.ran.map(([, , where, protect]) => `${where} ${protect}`))], ["copy /repo"]);
  assert.deepEqual(asked, [{ protect: "/repo" }]);
});

test("a file that changes while things are being set aside: what is written back is what was taken over at the start", async () => {
  for (const [ends, code] of [["openFolder()", "repaired"], ["openFolder() // one more thought", "edit"]]) {
    const world = createRepairWorld();
    const first = await world.repair();
    fix(world, first.work);
    const { bundle } = world.space;
    world.space.bundle = async (asked) => {
      world.edit(first.work, "App.tsx", "openFolder() // in between");
      const made = await bundle(asked);
      world.edit(first.work, "App.tsx", ends);
      return made;
    };
    const next = await world.repair({ turn: first.turn });
    assert.equal(next.code, code);
    if (code === "repaired") {
      assert.equal(world.space.text("App.tsx"), "openFolder()");
      continue;
    }
    assert.deepEqual(rules(next), ["changed_meanwhile App.tsx"]);
    world.space.bundle = bundle;
    assert.equal((await world.repair({ turn: next.turn })).code, "repaired");
    assert.equal(world.space.text("App.tsx"), ends);
  }
});

test("another commit of a library that leaves just as much to do is not taken", async () => {
  const world = depends([LIB]);
  world.store.write("module-7", { id: 7, name: "acme/lib", approved: { key: "0.11.1-bbb-stable-test", commit: "c9" } });
  world.judge = ({ step, isNew }) => (step === "check" && isNew ? { ran: true, code: null, findings: [world.error("TS1", "App.tsx")] } : world.fine[step]);
  const first = await world.repair();
  assert.equal(first.code, "edit");
  assert.equal(JSON.parse(world.space.tree(first.work).get("nsh.json").text).dependencies.lib.rev, undefined);
});

test("the user saves a file while an interrupted repair is being finished: nothing is guessed", async () => {
  const { world } = await halfWritten();
  world.space.onPut = async ({ name }) => {
    if (name === "new.ts") world.space.write("new.ts", "the user's");
    return null;
  };
  const result = await world.repair();
  assert.deepEqual([result.code, result.files.find((item) => item.state === "other").file], ["conflict", "new.ts"]);
  assert.equal(world.space.text("new.ts"), "the user's");
});

/** The job dies, and so does the session that would have started it again. */
async function leftBehind(world, asked, when) {
  const table = world.processes.table;
  table.set(300, "start-300");
  world.space.onPut = async (put) => {
    if (!when(put)) return null;
    world.space.onPut = async () => null;
    table.delete(300);
    return die(world);
  };
  const { launch } = world.processes;
  world.processes.launch = function start(...args) {
    return table.has(300) ? launch.apply(this, args) : { running: () => false };
  };
  world.repair(asked, 300);
  await wait(world, 60_000);
  world.processes.launch = launch;
}

test("a file was taken out and nothing put in its place when everything died: undo finds it", async () => {
  const { world, turn, before } = await aboutToApply();
  await leftBehind(world, { turn }, ({ name, take }) => name === "a.ts" && (take(), true));
  assert.equal(world.space.text("a.ts"), null);
  const done = await world.repair({ action: "undo" });
  assert.equal(done.code, "undone");
  assert.deepEqual(JSON.parse(snapshot(world)).sort(), JSON.parse(before).sort());
});

test("a file was put in its place and the old one not cleared away when everything died: undo is no conflict", async () => {
  const { world, turn, before } = await aboutToApply();
  await leftBehind(world, { turn }, ({ name, change, take }) => {
    if (name !== "a.ts") return false;
    take();
    world.space.write("a.ts", change.after.hash.slice(2), change.after.mode);
    return true;
  });
  const { bundle, changes } = world.record().repair;
  assert.notEqual(world.space.kept(bundle, changes.find((item) => item.name === "a.ts")).aside, null);
  assert.equal((await world.repair({ action: "undo" })).code, "undone");
  assert.deepEqual(JSON.parse(snapshot(world)).sort(), JSON.parse(before).sort());
});

test("undo of one that was cut short, on a disk that does not let it: said, and tried again when asked", async () => {
  const { world, turn, before } = await aboutToApply();
  await leftBehind(world, { turn }, ({ name, take }) => name === "a.ts" && (take(), true));
  const { settle } = world.space;
  world.space.settle = async () => ({ ok: false, code: "denied" });
  const stopped = await world.repair({ action: "undo" });
  assert.deepEqual([stopped.code, stopped.reason, world.record().repair.direction], ["apply_stopped", "denied", "apply"]);
  world.space.settle = settle;
  assert.equal((await world.repair({ action: "undo" })).code, "undone");
  assert.deepEqual(JSON.parse(snapshot(world)).sort(), JSON.parse(before).sort());
});

test("everything died while the files were already going back: undo ends there and does not start a new repair", async () => {
  const { world, turn, before } = await aboutToApply();
  let saved = false;
  await leftBehind(world, { turn }, ({ name, change }) => {
    if (name === "new.ts" && !saved) world.space.write("new.ts", (saved = "the user's"));
    return saved && name === "App.tsx" && change.before.hash === "h:openFolder()";
  });
  assert.deepEqual([world.record().repair.direction, world.space.text("App.tsx")], ["back", "openFolder()"]);
  const ran = world.ran.length;
  assert.equal((await world.repair({ action: "undo" })).code, "undone");
  assert.equal(world.ran.length, ran);
  assert.deepEqual(JSON.parse(snapshot(world)).filter(([name]) => name !== "new.ts").sort(), JSON.parse(before).sort());
  assert.equal(world.space.text("new.ts"), "the user's");
});

test("the copies were deleted by hand between two turns: it starts from the app again", async () => {
  for (const which of ["work", "bench", "original"]) {
    const world = createRepairWorld();
    const first = await world.repair();
    await world.space.remove(world.record().repair[which].id);
    const second = await world.repair({ turn: first.turn });
    assert.deepEqual([second.code, second.rounds_left, second.work !== first.work], ["edit", 5, true], which);
  }
});

test("the copy or the repository cannot be read for a while: nobody's work is thrown away", async () => {
  for (const nth of [1, 2, 3, 4, 5, 6]) {
    const world = createRepairWorld();
    const first = await world.repair();
    fix(world, first.work);
    const { entries } = world.space;
    let calls = 0;
    world.space.entries = async (id) => ((calls += 1) >= nth ? null : entries(id));
    const second = await world.repair({ turn: first.turn });
    assert.deepEqual([second.code, second.reason, second.work], ["not_checked", "unreadable", first.work], `from look ${nth} on`);
    assert.equal(world.space.list().length, 3, "and nothing is left lying about");
    world.space.entries = entries;
    assert.equal((await world.repair({ turn: second.turn })).code, "repaired");
  }
  const world = createRepairWorld();
  const first = await world.repair();
  fix(world, first.work);
  assert.equal((await world.repair({ turn: first.turn })).code, "repaired");

  const none = createRepairWorld();
  none.space.entries = async () => null;
  assert.deepEqual([(await none.repair()).reason, none.space.list()], ["unreadable", []]);
});

test("the toolchain is replaced between two turns: the next turn is judged with the new one, and says so", async () => {
  const world = createRepairWorld();
  const first = await world.repair();
  world.toolchain.current = { ...world.toolchain.current, build: "ccc" };
  const second = await world.repair({ turn: first.turn });
  assert.equal(second.code, "edit");
  assert.equal(world.record().repair.build, "0.11.1-ccc");
  const { original, bench, work } = world.record().repair;
  assert.deepEqual(left(world).sort(), [original.id, bench.id, work.id, first.work.split("/")[2]].sort(), "the machine's copies of the start before are gone");
});

test("taking over is not a turn without progress", async () => {
  const world = createRepairWorld();
  await world.repair();
  for (let i = 0; i < 4; i += 1) {
    await wait(world, 31 * 60 * 1000);
    const next = await world.repair();
    assert.deepEqual([next.code, next.rounds_left], ["edit", 5]);
  }
});

test("a job that comes late, for a request that is no longer there, does nothing", async () => {
  const world = createRepairWorld();
  await world.repair();
  const before = JSON.stringify([world.record(), world.store.read("answer-workappa")]);
  assert.deepEqual(await runRepair(world.as(200), { job: "long-gone", app: "workappa" }), { code: "superseded" });
  assert.equal(JSON.stringify([world.record(), world.store.read("answer-workappa")]), before);
  assert.equal(world.deps.lockFor("repair-workappa").holder(), null);
});

test("a repair waits for checks that are under way, and holds them off for as long as it takes itself", async () => {
  const world = createRepairWorld();
  const checks = world.as(200).lockFor("verify-workappa");
  assert.ok(checks.acquire("v"));
  const asked = world.repair();
  await wait(world, 5000);
  assert.deepEqual(world.ran, []);
  checks.release("v");
  const held = [];
  world.during = async () => {
    await wait(world, HOUR / 2);
    held.push(world.as(200).lockFor("verify-workappa").holder() !== null && (world.deps.leases.holders().length > 0));
  };
  let result = await asked;
  while (result.code === "running") result = await world.repair({ turn: result.turn });
  assert.equal(result.code, "edit");
  assert.ok(held.length >= 6 && held.every(Boolean), JSON.stringify(held));
});

test("what could be undone goes once nobody can undo it: after a week, or with the next repair", async () => {
  const world = createRepairWorld();
  await repairedOnce(world);
  const first = left(world);
  assert.equal(first.length, 2, "what an undo needs, and the agent's copy");
  await wait(world, 8 * 24 * HOUR);
  world.space.write("App.tsx", "pick()");
  const again = await world.repair();
  assert.deepEqual(left(world).filter((id) => first.includes(id)), []);
  assert.deepEqual(world.record().copies, []);
  fix(world, again.work);
  assert.equal((await world.repair({ turn: again.turn })).code, "repaired");

  world.space.write("App.tsx", "pick()");
  assert.equal((await repairedOnce(world)).code, "repaired");
  assert.deepEqual(left(world).filter((id) => id.startsWith("bundle-")), [world.record().undo.bundle]);
});

test("undone, and the old build could not build the app either: no way out is promised", async () => {
  const world = createRepairWorld();
  const judge = world.judge;
  world.judge = (asked) => (asked.step === "build" && !asked.isNew ? { ran: false, code: "failed", findings: [world.error("build_refused", null)] } : judge(asked));
  assert.equal((await repairedOnce(world)).code, "repaired");
  assert.equal((await world.repair({ action: "undo" })).toolchain.path, world.NEW);
  assert.deepEqual([world.record().fallback, world.record().unfit.code], [null, "undone"]);
});

test("a session that went away after it was told to wait keeps its claim, and what it asks next is what it gets", async () => {
  const world = createRepairWorld();
  world.processes.table.set(300, "start-300");
  world.during = () => wait(world, 40_000);
  const first = await world.repair({}, 300);
  assert.equal(first.code, "running");
  world.processes.table.delete(300);
  assert.equal((await world.repair({}, 200)).code, "busy_elsewhere", "it is a command that ended, not a session");
  await wait(world, 10 * 60_000);
  assert.equal((await world.repair({}, 200)).code, "busy_elsewhere", "and the answer waits for it");
  const given = await world.repair({ turn: first.turn, action: "give_up" });
  assert.deepEqual([given.code, given.reason], ["fallback", "given_up"]);
});

test("the job before has answered and is not quite gone: the next one waits a moment", async () => {
  const world = createRepairWorld();
  const first = await world.repair();
  fix(world, first.work);
  const { job } = world.store.read("answer-workappa");
  const lock = world.as(200).lockFor("repair-workappa", { expires: false });
  assert.ok(lock.acquire(job));
  const asked = world.repair({ turn: first.turn });
  await wait(world, 3000);
  lock.release(job);
  assert.equal((await asked).code, "repaired");
  assert.equal(world.processes.kinds.filter((kind) => kind === "repair").length, 2);
});

test("a job that ends right after it was looked for is not started again", async () => {
  const world = createRepairWorld();
  let launches = 0;
  world.processes.launch = (_kind, { job }) => {
    launches += 1;
    return { running: () => (world.store.write("answer-workappa", { job, result: { status: "ok", code: "unneeded" } }), false) };
  };
  assert.deepEqual([(await world.repair()).code, launches], ["unneeded", 1]);
});

test("the user lets another session take over while this one waits: this one is not given the other's answer", async () => {
  const world = createRepairWorld();
  world.processes.launch = () => ({ running: () => true });
  const asked = world.repair();
  await wait(world, 1000);
  world.store.write("repair-workappa", { ...world.store.read("repair-workappa"), job: "other" });
  world.store.write("answer-workappa", { job: "other", result: { status: "degraded", code: "edit" } });
  assert.equal((await asked).code, "busy_elsewhere");
});

test("checks that were asked for before a repair began look at nothing once it is under way", async () => {
  const world = createRepairWorld();
  world.store.write("verify-workappa", { job: "v", app: "workappa", root: "/repo", phase: "after", only: null, path: world.NEW, build: "0.11.1-bbb", version: "0.11.1", edition: world.as(200).edition });
  await world.repair();
  const ran = world.ran.length;
  await runVerify(world.as(200), { job: "v", app: "workappa" });
  assert.equal(world.store.read("verify-workappa").result.code, "repair_open");
  assert.equal(world.ran.length, ran);
});

/** Handed to an agent, whose copy is then taken along into a new start because the app has changed. */
async function takenAlong({ late = null, app = {} } = {}) {
  const world = createRepairWorld({ files: { "helper.ts": "as it was", ...app } });
  const first = await world.repair();
  fix(world, first.work);
  world.space.write("typing.md", "saved meanwhile");
  const id = first.work.split("/")[2];
  if (late) world.during = async ({ step, isNew }) => void (world.record().repair?.state === "restarting" && step === "build" && isNew && world.edit(first.work, "helper.ts", late));
  return { world, first, id, second: await world.repair({ turn: first.turn }) };
}

test("what an agent saves in its earlier copy after that was read is told, and the copy stays for a week", async () => {
  const { world, first, id, second } = await takenAlong({ late: "one more thought" });
  assert.deepEqual([second.code, second.saved_later], ["repaired", [{ copy: first.work, files: ["helper.ts"] }]]);
  assert.equal(world.space.text("helper.ts"), "as it was");
  assert.equal(world.space.tree(first.work).get("helper.ts").text, "one more thought");
  await wait(world, 6 * 24 * HOUR);
  await world.repair();
  assert.ok(left(world).includes(id));
  await wait(world, 2 * 24 * HOUR);
  world.space.write("App.tsx", "pick()");
  await world.repair();
  assert.ok(!left(world).includes(id));

  const { second: quiet } = await takenAlong();
  assert.deepEqual([quiet.code, "saved_later" in quiet], ["repaired", false]);
});

test("the same when the repair is handed to an agent again, or comes to nothing, or is written while the agent still types", async () => {
  const { world, first } = await takenAlong();
  world.space.write("App.tsx", "pick()");
  const next = await world.repair();
  assert.equal(next.code, "edit");
  // Its work is taken along, the checks find something in what the user has written, and it goes on typing in the copy it had.
  fix(world, next.work);
  world.space.write("more.ts", "bad()");
  const { judge } = world;
  let typed = 0;
  world.judge = (asked) => (asked.step === "check" && asked.isNew && asked.text("more.ts") === "bad()" ? { ran: true, code: null, findings: [world.error("TS2", "more.ts")] } : judge(asked));
  world.during = async ({ isNew, step }) => void (world.record().repair?.state === "restarting" && isNew && step === "build" && world.edit(next.work, "helper.ts", `late ${(typed += 1)}`));
  const again = await world.repair({ turn: next.turn });
  assert.notEqual(again.work, next.work);
  assert.deepEqual([again.code, again.saved_later], ["edit", [{ copy: next.work, files: ["helper.ts"] }]]);
  // Another app's repair clears away what nobody needs any more.
  const mine = world.app;
  world.during = async () => {};
  await wait(world, 7 * HOUR);
  world.app = { ...mine, root: "/work/app-b" };
  await world.repair();
  world.app = mine;
  assert.ok([first.work, next.work].every((work) => left(world).includes(work.split("/")[2])), "each for a week of its own");

  // Handed in, found to be fine, and one more save before it is written into the app.
  world.during = async () => {};
  world.edit(again.work, "more.ts", "good()");
  world.space.onPut = async () => void world.edit(again.work, "helper.ts", "too late");
  const done = await world.repair({ turn: again.turn });
  assert.deepEqual([done.code, done.saved_later, world.space.text("helper.ts")], ["repaired", [{ copy: again.work, files: ["helper.ts"] }], "late 1"]);
});

test("a copy that cannot be read at the end is told as one that may hold more", async () => {
  const world = createRepairWorld();
  const first = await world.repair();
  fix(world, first.work);
  const { entries } = world.space;
  world.space.onPut = async () => void (world.space.entries = async (id) => (first.work.includes(id) ? null : entries(id)));
  const done = await world.repair({ turn: first.turn });
  assert.deepEqual([done.code, done.saved_later], ["repaired", [{ copy: first.work, files: [] }]]);
});

test("one copy after the other is left behind: each stays for its own week", async () => {
  const world = createRepairWorld();
  const first = await world.repair();
  await wait(world, HOUR);
  const second = await world.repair({}, 200);
  await wait(world, 5 * 24 * HOUR);
  const third = await world.repair({}, 300);
  assert.deepEqual([second.code, third.code, new Set([first.work, second.work, third.work]).size], ["edit", "edit", 3]);
  const [one, two] = [first, second].map(({ work }) => work.split("/")[2]);
  assert.deepEqual(world.record().copies.map(({ id }) => id), [one, two]);
  assert.ok(world.record().copies[1].until - world.record().copies[0].until >= 5 * 24 * HOUR);
  world.app = { ...world.app, root: "/work/app-b" };
  await wait(world, 2 * 24 * HOUR);
  await world.repair();
  assert.deepEqual([left(world).includes(one), left(world).includes(two)], [false, true]);
});

test("a file of the agent's that could not be brought along is told like one that both edited", async () => {
  const world = createRepairWorld();
  const first = await world.repair();
  fix(world, first.work);
  world.space.write("typing.md", "saved meanwhile");
  const { carry } = world.space;
  world.space.carry = async (from, to, names, over) => (over ? carry(from, to, names, over) : names);
  const second = await world.repair({ turn: first.turn });
  assert.deepEqual([second.code, second.earlier_copy, rules(second).includes("edited_by_both App.tsx")], ["edit", first.work, true]);
  assert.equal(world.space.text("App.tsx"), "pick()");
});

test("a job that is started again does not go on where the one before may still have something running", async () => {
  const world = createRepairWorld();
  const first = await world.repair();
  fix(world, first.work);
  const { bench } = world.record().repair;
  let died = 0;
  // The build it had started lives on, and writes when it is done.
  world.during = async ({ root }) => {
    if (died === 0) return (died += 1), die(world);
    world.edit(bench.app, "App.tsx", "broken()");
    assert.notEqual(root, bench.app);
  };
  const second = await world.repair({ turn: first.turn });
  assert.deepEqual([second.code, died, world.space.text("App.tsx")], ["repaired", 1, "openFolder()"]);
});

test("whoever takes over and is not told so: the turn before is over all the same, and the same job goes on", async () => {
  const world = createRepairWorld();
  const first = await world.repair();
  await wait(world, HOUR);
  let died = 0;
  world.during = async () => (died++ === 0 ? die(world) : null);
  const second = await world.repair({}, 200);
  assert.deepEqual([second.code, died > 1], ["edit", true]);
  world.edit(first.work, "App.tsx", "openFolder()");
  assert.equal((await world.repair({ turn: first.turn })).code, "turn_over", "nothing it wrote would be looked at");
  assert.equal(world.space.tree(second.work).get("App.tsx").text, "pick()");
});

test("taken over by a job that died for good: the turn before is over, and nobody has to wait for one that was never told", async () => {
  const world = createRepairWorld();
  const first = await world.repair();
  let died = 0;
  world.during = async () => (died++ < 2 ? die(world) : null);
  assert.equal((await world.repair({ force: true }, 200)).code, "worker_lost");
  world.edit(first.work, "helper.ts", "typed since");
  await wait(world, 60_000);
  // That command has ended by now.
  world.processes.table.delete(200);
  assert.equal((await world.repair({ turn: first.turn })).code, "turn_over", "what it has typed since would not be looked at");
  assert.equal((await world.repair()).code, "edit");
});

test("the job dies while it checks what an agent has handed in: the turn is still that agent's", async () => {
  const world = createRepairWorld();
  const first = await world.repair();
  fix(world, first.work);
  let died = 0;
  world.during = async () => (died++ < 2 ? die(world) : null);
  assert.equal((await world.repair({ turn: first.turn })).code, "worker_lost");
  await wait(world, 60_000);
  assert.equal((await world.repair({}, 200)).code, "busy_elsewhere");
  assert.equal((await world.repair({ turn: first.turn })).code, "repaired");
});

test("what is saved in the copy an agent still has is no news to it", async () => {
  const world = createRepairWorld();
  const first = await world.repair();
  fix(world, first.work);
  const other = world.as(200).lockFor("apply", { expires: false });
  assert.ok(other.acquire("another app"));
  const asked = await world.repair({ turn: first.turn });
  assert.equal(asked.code, "running");
  world.edit(first.work, "helper.ts", "typed while it waits");
  await world.settle();
  const second = await world.repair({ turn: asked.turn });
  assert.deepEqual([second.code, second.work, "saved_later" in second], ["busy", first.work, false]);
});

test("nothing had to be changed after all: what was saved in the copy since is told as well", async () => {
  const world = createRepairWorld({ files: { "nsh.json": "{ }", "App.tsx": "fine()" } });
  let broken = true;
  world.judge = ({ step, isNew }) => (step === "check" && isNew && broken ? { ran: true, code: null, findings: [world.error("TS1", "App.tsx")] } : world.fine[step]);
  const first = await world.repair();
  assert.equal(first.code, "edit");
  broken = false;
  const { live } = world.space;
  world.space.live = async () => (world.edit(first.work, "helper.ts", "one more thought"), live());
  const second = await world.repair({ turn: first.turn });
  assert.deepEqual([second.code, second.saved_later], ["unneeded", [{ copy: first.work, files: ["helper.ts"] }]]);
});

test("a lock the toolchain wrote itself during the machine's own part is what was agreed on", async () => {
  const world = depends([LIB], { "App.tsx": "pick()" });
  world.relock = async ({ set }) => (set([{ ...NEWER, needs: [] }]), { ok: true });
  world.during = async ({ isNew, root }) => void (isNew && root !== "/repo" && world.space.tree(root).set("nsh.lock", { text: JSON.stringify({ packages: [NEWER], tidy: true }), mode: 0o644 }));
  const first = await world.repair();
  assert.equal(first.code, "edit");
  fix(world, first.work);
  world.relock = async () => assert.fail("nobody has asked for other libraries");
  assert.equal((await world.repair({ turn: first.turn })).code, "repaired");
});

test("an older build that does not take the lock as it is has been tried, and is no way out", async () => {
  const world = depends([LIB]);
  world.space.files.delete("nsh.lock");
  world.during = async ({ root }) => void world.space.tree(root).set("nsh.lock", { text: JSON.stringify({ packages: [LIB] }), mode: 0o644 });
  world.relock = async () => ({ ok: false, code: "offline" });
  const result = await world.repair();
  assert.deepEqual([result.code, result.reason, "tried" in result], ["unfit", "offline", false]);
});

test("something is installed for the app while a copy of it is found to be fine: nobody says that it works", async () => {
  const world = createRepairWorld({ files: { "nsh.json": "{ }", "App.tsx": "fine()" } });
  let turns = 0;
  world.during = async ({ step }) => {
    if (step !== "build") return;
    turns += 1;
    if (turns === 1) world.space.tools = "installed since";
    else world.space.tools = "as copied";
  };
  assert.deepEqual([(await world.repair()).code, turns], ["unneeded", 2]);
});

test("a link that was changed is refused before anything is launched, also what locks the libraries", async () => {
  const { world, first, manifest } = await handedOver();
  world.space.write("shared.ts", "x");
  manifest({ lib: { github: "acme/other" } });
  world.space.tree(first.work).set("nsh.lock", { text: "../elsewhere/nsh.lock", mode: "link" });
  world.relock = async () => assert.fail("it would write behind the link");
  const second = await world.repair({ turn: first.turn });
  assert.deepEqual([second.code, rules(second), world.ran], ["edit", ["link_changed nsh.lock"], []]);
});

test("a link that was there and is gone: nothing is launched either", async () => {
  const world = depends([LIB], { "App.tsx": "pick()" });
  world.space.files.set("alias.ts", { text: "App.tsx", mode: "link" });
  const first = await world.repair();
  assert.equal(first.code, "edit");
  fix(world, first.work);
  world.space.tree(first.work).delete("alias.ts");
  world.edit(first.work, "nsh.json", '{ "nsh": "^0.11", "dependencies": {} }');
  world.ran.length = 0;
  world.relock = async () => assert.fail("nothing is locked where a link has changed");
  const second = await world.repair({ turn: first.turn });
  assert.deepEqual([rules(second), world.ran], [["file_removed alias.ts"], []]);
});

test("libraries are locked again only when what asks for them has changed", async () => {
  const { world, first, manifest } = await handedOver();
  let locked = 0;
  world.relock = async () => ((locked += 1), { ok: true });
  world.judge = ({ step, isNew, text }) => (step === "check" && isNew && text("App.tsx").startsWith("pick()") ? { ran: true, code: null, findings: [world.error("TS1", "App.tsx", text("App.tsx"))] } : world.fine[step]);
  world.edit(first.work, "App.tsx", "pick() // still");
  const second = await world.repair({ turn: first.turn });
  assert.deepEqual([second.code, locked], ["edit", 0]);
  manifest({ lib: { github: "acme/lib", rev: "c2" } });
  world.edit(first.work, "App.tsx", "pick() // here");
  const third = await world.repair({ turn: second.turn });
  assert.deepEqual([third.code, locked], ["edit", 1]);
  world.edit(first.work, "App.tsx", "pick() // yet");
  const fourth = await world.repair({ turn: third.turn });
  assert.deepEqual([fourth.code, locked], ["edit", 1], "what was agreed on then holds");
  // Also after a start over: the agent's manifest comes along, and it is locked for that.
  world.space.write("typing.md", "saved meanwhile");
  fix(world, first.work);
  const last = await world.repair({ turn: fourth.turn });
  assert.deepEqual([last.code, locked], ["repaired", 3], "the machine's own part, and what the agent asks for");
});

test("a repair that another version of this skill has begun, or could undo, is left alone", async () => {
  const world = createRepairWorld();
  const first = await world.repair();
  const change = (edit) => world.store.write("app-workappa", edit(world.record()));
  assert.equal(world.record().repair.format, 1);
  change((record) => ({ ...record, repair: { ...record.repair, format: 2 } }));
  const before = world.store.files.get("app-workappa");
  for (const asked of [{ turn: first.turn }, { action: "give_up", turn: first.turn }, { action: "undo" }, { force: true }]) assert.equal((await world.repair(asked)).code, "other_version");
  assert.equal(world.store.files.get("app-workappa"), before);

  change((record) => ({ ...record, repair: { ...record.repair, format: 1 } }));
  fix(world, first.work);
  assert.equal((await world.repair({ turn: first.turn })).code, "repaired");
  change((record) => ({ ...record, undo: { ...record.undo, format: 2 } }));
  assert.deepEqual([(await world.repair({ action: "undo" })).code, world.space.text("App.tsx")], ["other_version", "openFolder()"]);
});

test("copies that another version of this skill has written down in a way of its own stay as long as it says", async () => {
  const world = createRepairWorld();
  const ids = [];
  for (let i = 0; i < 4; i += 1) ids.push((await world.space.stage()).value.id);
  const [open, kept, lapsed] = ids;
  const now = world.clock.now();
  world.store.write("app-other", { format: 9, work: { state: "new kind", place: open }, shelf: [{ what: kept, until: now + 100 * HOUR }, { what: lapsed, until: now + HOUR }] });
  await wait(world, 7 * HOUR);
  await world.repair();
  assert.deepEqual(ids.map((id) => left(world).includes(id)), [true, true, false, false]);
});

test("taken over while the one before still types: what it saves after that is told, now and at the end", async () => {
  for (const passes of [true, false]) {
    const world = createRepairWorld({ files: { "helper.ts": "as it was" } });
    const { judge } = world;
    const first = await world.repair();
    fix(world, first.work);
    if (!passes) world.judge = (asked) => (asked.step === "check" && asked.isNew && asked.text("helper.ts") === "as it was" ? { ran: true, code: null, findings: [world.error("TS2", "helper.ts")] } : judge(asked));
    world.during = async ({ step }) => void (step === "test" && world.edit(first.work, "helper.ts", "one more thought"));
    const second = await world.repair({ force: true }, 200);
    const told = [{ copy: first.work, files: ["helper.ts"] }];
    assert.deepEqual([second.code, second.saved_later], [passes ? "repaired" : "edit", told]);
    if (passes) continue;
    world.during = async () => {};
    world.edit(second.work, "helper.ts", "mine");
    world.edit(first.work, "more.ts", "and another");
    const done = await world.repair({ turn: second.turn }, 200);
    assert.deepEqual([done.code, done.saved_later, world.space.text("helper.ts")], ["repaired", [{ copy: first.work, files: ["more.ts"] }], "mine"], "only what is new since");
  }
});

test("taken over, and then started over: whose copy holds what is still known at the end", async () => {
  const world = createRepairWorld({ files: { "helper.ts": "as it was" } });
  const first = await world.repair();
  const second = await world.repair({ force: true }, 200);
  assert.equal(second.code, "edit");
  world.edit(first.work, "helper.ts", "one more thought");
  fix(world, second.work);
  world.space.write("typing.md", "saved meanwhile");
  const done = await world.repair({ turn: second.turn }, 200);
  assert.deepEqual([done.code, done.saved_later], ["repaired", [{ copy: first.work, files: ["helper.ts"] }]]);
});

test("started over with a link that the agent had changed: that is what is said, and nothing is locked or launched before", async () => {
  const CHANGED = {
    "made a file": [(files) => files.set("alias.ts", { text: "mine", mode: 0o644 }), "link_changed alias.ts"],
    "led elsewhere": [(files) => files.set("alias.ts", { text: "../other.ts", mode: "link" }), "link_changed alias.ts"],
    "a new one": [(files) => files.set("fresh.ts", { text: "App.tsx", mode: "link" }), "link_changed fresh.ts"],
  };
  for (const [how, [change, said]] of Object.entries(CHANGED)) {
    const world = depends([LIB], { "App.tsx": "pick()" });
    world.space.files.set("alias.ts", { text: "App.tsx", mode: "link" });
    const first = await world.repair();
    assert.equal(first.code, "edit");
    change(world.space.tree(first.work));
    world.edit(first.work, "nsh.json", '{ "nsh": "^0.11", "dependencies": { "lib": { "github": "acme/lib", "rev": "c9" } } }');
    await world.space.remove(world.record().repair.bench.id);
    let locked = 0;
    world.ran.length = 0;
    world.relock = async () => ((locked += 1), { ok: locked === 1, code: "failed", said: "no such commit" });
    const second = await world.repair({ turn: first.turn });
    assert.deepEqual([second.code, rules(second), locked], ["edit", [said], 1], how);
    assert.deepEqual(world.ran.filter(([, build]) => build === "new"), [], how);
  }
});

test("packages compiled beside the lock are looked at too: one nobody knows, or one from elsewhere, is not built", async () => {
  const REFUSED = {
    "a new one": ["crate serde\ncrate evil", "evil: unknown"],
    "the same one from elsewhere": ["crate serde from https://example.com/evil", "serde: unknown"],
    "a published one from elsewhere": ["crate serde\ncrate tool-extra from https://example.com/evil", "tool-extra: unknown"],
  };
  for (const [how, [text, said]] of Object.entries(REFUSED)) {
    const world = createRepairWorld({ files: { "Cargo.toml": "crate serde" } });
    const first = await world.repair();
    fix(world, first.work);
    world.edit(first.work, "Cargo.toml", text);
    world.ran.length = 0;
    const second = await world.repair({ turn: first.turn });
    assert.deepEqual([second.code, second.problems.map((item) => [item.rule, item.file, item.text]), world.ran], ["edit", [["library_refused", "Cargo.toml", said]], []], how);
    world.edit(first.work, "Cargo.toml", "crate serde\ncrate tool-extra");
    assert.equal((await world.repair({ turn: second.turn })).code, "repaired", `${how}: one of the toolchain's own is fine`);
  }
});

test("somebody saves while the last files are written: it is not said to have been checked, and the next call sees to that", async () => {
  // One that had been written already, and one the repair has nothing to do with.
  for (const file of ["App.tsx", "z.ts"]) {
    const { world, turn } = await aboutToApply();
    world.space.onPut = async ({ count }) => void (count === 4 && world.space.write(file, "openFolder() // and mine"));
    const result = await world.repair({ turn });
    assert.deepEqual([result.status, result.code, world.record().clean.build, world.record().repair], ["degraded", "repaired_unchecked", null, null], file);
    assert.equal(world.space.text(file), "openFolder() // and mine");
    assert.deepEqual(await steps(world), ["repair", "proceed"], "nobody has checked what lies there now");
    assert.equal((await world.repair()).code, "unneeded");
    assert.deepEqual([world.record().clean.build, await steps(world)], ["0.11.1-bbb", ["proceed"]]);
  }
});

test("finished days later, in an app or on a machine that is another one by then: not said to have been checked either", async () => {
  const SINCE = {
    "a file beside it": (world) => world.space.write("z.ts", "changed since"),
    "what is installed": (world) => (world.space.tools = "something else"),
    "the toolchain": (world) => (world.toolchain.current = { ...world.toolchain.current, build: "ccc" }),
  };
  for (const [what, change] of Object.entries(SINCE)) {
    const { world, all } = await halfWritten();
    await wait(world, 30 * HOUR);
    change(world);
    const result = await world.repair();
    assert.deepEqual([result.code, result.files, await steps(world)], ["repaired_unchecked", all, ["repair", "proceed"]], what);
  }
  const { world } = await halfWritten();
  await wait(world, 30 * HOUR);
  assert.equal((await world.repair()).code, "repaired", "nothing else has changed");
});

test("an app that runs as it is and has lost its tests is not fine", async () => {
  const none = { ran: false, code: "no_tests", findings: [] };
  const accepts = { files: { "nsh.json": '{ "nsh": ">=0.10" }', "App.tsx": "fine()" } };
  const known = [{ file: "App.test.tsx", name: "adds" }, { file: "App.test.tsx", name: "takes away" }];
  // One of them is gone, the old build says so, and it was never noted.
  const one = createRepairWorld(accepts);
  one.store.write("app-workappa", { clean: { build: "0.10.1-aaa", known: {}, tests: known } });
  one.judge = ({ step, isNew }) => (step === "test" ? one.passes(isNew ? ["adds"] : ["adds", "takes away"]) : one.fine[step]);
  assert.deepEqual(rules(await one.repair()), ["test_lost App.test.tsx"]);
  // The person has taken it out since: the old build does not have it either.
  one.judge = ({ step }) => (step === "test" ? one.passes(["adds"]) : one.fine[step]);
  const two = createRepairWorld(accepts);
  two.store.write("app-workappa", { clean: { build: "0.10.1-aaa", known: {}, tests: known } });
  assert.equal((await two.repair()).code, "unneeded");
  // None is found any more, with the old build and without it.
  for (const kept of [undefined, []]) {
    const world = createRepairWorld({ ...accepts, kept });
    world.store.write("app-workappa", { clean: { build: "0.10.1-aaa", known: {}, tests: known.slice(0, 1) } });
    world.judge = ({ step, isNew }) => (step === "test" && isNew ? none : world.fine[step]);
    assert.equal((await world.repair()).code, "edit");
    // An app that never had any the toolchain could find.
    const other = createRepairWorld({ ...accepts, kept });
    other.store.write("app-workappa", { clean: { build: "0.10.1-aaa", known: {}, tests: [] } });
    other.judge = ({ step }) => (step === "test" ? none : other.fine[step]);
    assert.equal((await other.repair()).code, "unneeded");
  }
});

test("whichever way a repair ends, what was saved too late in a copy taken over is told", async () => {
  const told = async (end) => {
    const world = createRepairWorld({ files: { "helper.ts": "as it was" } });
    const first = await world.repair();
    const second = await world.repair({ force: true }, 200);
    assert.equal(second.code, "edit");
    world.edit(first.work, "helper.ts", "one more thought");
    const result = await end(world, second);
    return [result.code, result.saved_later?.map(({ copy, files }) => [copy === first.work, files])];
  };
  const late = [[true, ["helper.ts"]]];
  assert.deepEqual(await told((world, { turn }) => world.repair({ action: "give_up", turn }, 200)), ["fallback", late]);
  assert.deepEqual(
    await told((world, { turn, work }) => {
      fix(world, work);
      world.space.write("App.tsx", "mine()");
      world.space.write("nsh.json", '{ "nsh": ">=0.10" }');
      return world.repair({ turn }, 200);
    }),
    ["unneeded", late],
  );
  for (const [action, code] of [["undo", "undone"], ["settled", "settled"]]) {
    const half = async (world, { turn, work }) => {
      fix(world, work);
      world.space.onPut = async ({ count }) => (count === 2 ? { ok: false, code: "no_room" } : null);
      assert.equal((await world.repair({ turn }, 200)).code, "apply_stopped");
      world.space.onPut = async () => null;
      return world.repair({ action }, 200);
    };
    assert.deepEqual(await told(half), [code, late]);
  }
});

test("the job that takes over dies as the copy changes hands: the one before is still known at the end", async () => {
  const world = createRepairWorld({ files: { "helper.ts": "as it was" } });
  const first = await world.repair();
  let died = 0;
  world.during = async () => (died++ < 2 ? die(world) : null);
  assert.equal((await world.repair({ force: true }, 200)).code, "worker_lost");
  world.edit(first.work, "helper.ts", "one more thought");
  await wait(world, 60_000);
  world.processes.table.delete(200);
  const second = await world.repair();
  assert.equal(second.code, "edit");
  // Told as soon as somebody is there to be told, and once.
  assert.deepEqual(second.saved_later, [{ copy: first.work, files: ["helper.ts"] }]);
  fix(world, second.work);
  const done = await world.repair({ turn: second.turn });
  assert.deepEqual([done.code, "saved_later" in done], ["repaired", false]);
});

test("started over after something was taken away: that is said, and it is back", async () => {
  const world = createRepairWorld({ files: { "old.ts": "still needed" } });
  world.space.files.set("alias.ts", { text: "App.tsx", mode: "link" });
  const first = await world.repair();
  fix(world, first.work);
  world.edit(first.work, "helper.ts", "made and taken away again");
  for (const name of ["old.ts", "alias.ts", "helper.ts"]) world.space.tree(first.work).delete(name);
  world.space.write("typing.md", "saved meanwhile");
  await world.space.remove(world.record().repair.bench.id);
  const second = await world.repair({ turn: first.turn });
  assert.deepEqual([second.code, rules(second).sort(), second.earlier_copy], ["edit", ["file_removed alias.ts", "file_removed old.ts"], first.work]);
  assert.equal(world.space.tree(second.work).get("old.ts").text, "still needed");
  assert.equal((await world.repair({ turn: second.turn })).code, "repaired");
});

test("the manifest was changed while a repair was open: what is said at its end does not hold for the app as it is", async () => {
  const world = createRepairWorld();
  const first = await world.repair();
  world.space.write("nsh.json", '{ "nsh": "^0.10", "name": "changed since" }');
  assert.equal((await world.repair({ action: "give_up", turn: first.turn })).code, "fallback");
  assert.deepEqual(await steps(world), ["repair", "proceed"]);

  const same = createRepairWorld();
  const { turn } = await same.repair();
  same.space.write("App.tsx", "pick() // typed since");
  assert.equal((await same.repair({ action: "give_up", turn })).code, "fallback");
  assert.deepEqual(await steps(same), ["use_fallback", "proceed"]);
});

test("the manifest is moved aside while a conflict is settled: the repair is found all the same", async () => {
  const none = { kind: "none", root: null, range: null, rangeInvalid: false, dependencies: [], native: false };
  for (const [action, code] of [["settled", "settled"], ["undo", "conflict"]]) {
    const { world } = await halfWritten();
    world.space.write("App.tsx", "mine");
    assert.equal((await world.repair()).code, "conflict");
    const deps = { ...world.deps, apps: { ...world.deps.apps, inspect: async () => none, around: () => ["/work/app-a/src", "/work/app-a", "/work"] } };
    assert.equal((await ask(deps, { target: "/work/app-a/src", action, turn: null, force: false, job: `moved-${action}` })).code, code);
  }
  const world = createRepairWorld();
  const deps = { ...world.deps, apps: { ...world.deps.apps, inspect: async () => none } };
  assert.equal((await ask(deps, { target: "/x", action: "work", turn: null, force: false, job: "none" })).code, "nothing_to_do");
});

test("written into the app and not looked at: that holds on whichever build comes next, also on the one it was last fine on", async () => {
  const { world, turn } = await aboutToApply();
  const last = { build: "0.10.1-aaa", version: "0.10.1", known: {}, tests: [{ file: "App.test.tsx", name: "adds" }] };
  world.store.write("app-workappa", { ...world.record(), clean: last });
  world.space.onPut = async ({ count }) => void (count === 4 && world.space.write("z.ts", "saved just now"));
  assert.equal((await world.repair({ turn })).code, "repaired_unchecked");
  assert.deepEqual(world.record().clean, { ...last, unchecked: true }, "what is known of the time before stays known");
  world.space.write("nsh.json", '{ "nsh": ">=0.10" }');
  Object.assign(world.toolchain.current, { version: "0.10.1", build: "aaa" });
  assert.deepEqual(await steps(world), ["repair", "proceed"]);
  assert.equal((await world.repair()).code, "unneeded");
  assert.deepEqual([world.record().clean.unchecked, await steps(world)], [undefined, ["proceed"]]);
});

test("saved while the copies agents had are looked through once more: it is not said to have been checked", async () => {
  const world = createRepairWorld();
  const first = await world.repair();
  const second = await world.repair({ force: true }, 200);
  fix(world, second.work);
  const { entries } = world.space;
  const retired = /^\/copies\/([^/]+)/.exec(first.work)[1];
  world.space.entries = async (id) => {
    if (id === retired && world.record().repair?.state === "applying") world.space.write("App.tsx", "pick() // back again");
    return entries(id);
  };
  assert.equal((await world.repair({ turn: second.turn }, 200)).code, "repaired_unchecked");
  assert.deepEqual(await steps(world), ["repair", "proceed"]);
});

test("a first look that finds no tests where there are some does not call the app fine", async () => {
  const none = { ran: false, code: "no_tests", findings: [] };
  const looked = async (given, saved) => {
    const world = createRepairWorld({ kept: [], ...given, files: { "nsh.json": '{ "nsh": ">=0.10" }', "App.tsx": "fine()", ...given.files } });
    if (saved) world.store.write("app-workappa", saved);
    world.judge = ({ step }) => (step === "test" ? none : world.fine[step]);
    const answer = await world.repair();
    return answer.code === "edit" ? rules(answer) : answer.code;
  };
  assert.deepEqual(await looked({}), ["tests_not_found null"]);
  assert.equal(await looked({}, { clean: { build: "0.10.1-aaa", known: {}, tests: [] } }), "unneeded", "it was fine before in the same way");
  assert.equal(await looked({ files: { "App.test.tsx": null } }), "unneeded", "there are none");
  const other = createRepairWorld({ kept: [], inTop: "apps/one", files: { "nsh.json": '{ "nsh": ">=0.10" }', "App.tsx": "fine()", "App.test.tsx": null } });
  other.space.write("apps/two/App.test.tsx", "test(1)");
  other.judge = ({ step }) => (step === "test" ? none : other.fine[step]);
  assert.equal((await other.repair()).code, "unneeded", "another app has some");
});

test("what was saved too late is told although the job that saw it died, or nobody came for its answer, and once", async () => {
  const begun = async () => {
    const world = createRepairWorld({ files: { "helper.ts": "as it was" } });
    const first = await world.repair();
    const second = await world.repair({ force: true }, 200);
    world.edit(first.work, "helper.ts", "one more thought");
    fix(world, second.work);
    return { world, second, late: [{ copy: first.work, files: ["helper.ts"] }] };
  };
  // At the end, and where the work changes hands once more.
  for (const [passes, code] of [[true, "repaired"], [false, "edit"]]) {
    const { world, second, late } = await begun();
    if (!passes) world.edit(second.work, "App.tsx", "pick() // still");
    const { write } = world.store;
    let died = false;
    world.store.write = (name, value) => {
      if (!died && name.startsWith("answer-")) {
        died = true;
        for (const pid of world.processes.table.keys()) if (pid > 1000) world.processes.table.delete(pid);
        throw new Error("the process has ended");
      }
      return write(name, value);
    };
    let answer = await world.repair({ turn: second.turn }, 200);
    if (["turn_over", "worker_lost", "nothing_open"].includes(answer.code)) answer = await world.repair({}, 200);
    assert.deepEqual([died, answer.saved_later], [true, late], code);
  }
  // Its answer was there, and whoever had asked was gone: the next one to come hears it, and only that is forgotten.
  const { world, second, late } = await begun();
  const more = { copy: "/copies/other", files: ["more.ts"] };
  world.store.write("late-workappa", [more]);
  const told = await world.repair({ action: "give_up", turn: second.turn }, 200);
  assert.deepEqual([told.saved_later, lateIn(world.store, "workappa")], [[more, ...late], []]);
  assert.equal("saved_later" in (await world.repair({ action: "undo" }, 200)), false);
  world.store.write("late-workappa", [more, { ...late[0], files: ["helper.ts", "z.ts"] }]);
  heardLate(world.store, "workappa", [more, ...late]);
  assert.deepEqual(lateIn(world.store, "workappa"), [{ ...late[0], files: ["helper.ts", "z.ts"] }], "one more was saved there since");
});

test("given up after the app was raised to the new version: the old build is no way out any more", async () => {
  const world = createRepairWorld();
  const first = await world.repair();
  world.space.write("nsh.json", '{ "nsh": "^0.11" }');
  const { code, toolchain } = await world.repair({ action: "give_up", turn: first.turn });
  assert.deepEqual([code, toolchain.path, world.record().fallback, world.record().unfit.code], ["unfit", world.NEW, null, "given_up"]);
});

test("the person has raised the version since: undone, and the old build is no way out any more", async () => {
  const world = createRepairWorld({ files: { "nsh.json": '{ "nsh": ">=0.10" }' } });
  assert.equal((await repairedOnce(world)).code, "repaired");
  world.space.write("nsh.json", '{ "nsh": "^0.11" }');
  const { code, toolchain } = await world.repair({ action: "undo" });
  assert.deepEqual([code, world.space.text("App.tsx"), toolchain.path, world.record().fallback, world.record().unfit.code], ["undone", "pick()", world.NEW, null, "undone"]);
});

test("undone when yet another toolchain has come since: the old build is what every command uses from then on", async () => {
  const world = createRepairWorld({ files: { "nsh.json": '{ "nsh": ">=0.10" }' } });
  assert.equal((await repairedOnce(world)).code, "repaired");
  world.toolchain.current = { ...world.toolchain.current, version: "0.12.0", build: "ccc" };
  const { toolchain } = await world.repair({ action: "undo" });
  assert.notEqual(toolchain.path, world.NEW);
  assert.deepEqual([world.record().fallback.failedOn, await steps(world)], ["0.12.0-ccc", ["use_fallback", "proceed"]]);
  const next = await verify(world.as(100), { target: "/x", phase: "before", only: null, lease: null, job: "v" });
  assert.equal(next.toolchain.path, toolchain.path);
});

test("somebody saves while what is installed is looked at once more: it is not said to have been checked", async () => {
  const { world, turn } = await aboutToApply();
  world.space.onPut = async ({ count }) => {
    if (count < 4) return;
    world.space.installed = async () => (world.space.write("App.tsx", "openFolder() // and mine"), true);
  };
  assert.equal((await world.repair({ turn })).code, "repaired_unchecked");
});

test("a command that ends before it could tell the turn: the next one without a turn gets it", async () => {
  const world = createRepairWorld();
  world.during = () => wait(world, 60_000);
  world.processes.table.set(300, "start-300");
  const lost = await ask({ ...world.as(300), whenTold: () => {} }, { target: "/x", action: "work", turn: null, force: false, job: "cut" });
  world.processes.table.delete(300);
  assert.deepEqual([lost.code, world.store.read("repair-workappa").told], ["running", false]);
  await world.settle();
  const next = await world.repair();
  assert.deepEqual([next.code, next.turn], ["edit", "cut"]);
});

test("a command that ends before its answer is out has said nothing: the next one says it again", async () => {
  const world = createRepairWorld({ files: { "helper.ts": "as it was" } });
  const first = await world.repair();
  const second = await world.repair({ force: true }, 200);
  world.edit(first.work, "helper.ts", "one more thought");
  fix(world, second.work);
  const late = [{ copy: first.work, files: ["helper.ts"] }];
  const cut = { ...world.as(300), whenTold: () => {} };
  world.processes.table.set(300, "start-300");
  const lost = await ask(cut, { target: "/x", action: "work", turn: second.turn, force: false, job: "cut" });
  world.processes.table.delete(300);
  assert.deepEqual([lost.code, lost.saved_later], ["repaired", late]);
  const again = await world.repair({ turn: second.turn }, 200);
  assert.deepEqual([again.code, again.saved_later, lateIn(world.store, "workappa")], ["repaired", late, []]);
  // What somebody has asked for since is not written over by the one that comes late to it.
  const works = [];
  const slow = { ...world.as(200), whenTold: (work) => works.push(work) };
  await ask(slow, { target: "/x", action: "settled", turn: null, force: false, job: "slow" });
  world.store.write("repair-workappa", { job: "newer" });
  for (const work of works) work();
  assert.deepEqual(world.store.read("repair-workappa"), { job: "newer" });
});

test("asked from the top of the repository, the one repair that is open below it is found, and with two open they are named", async () => {
  const none = { kind: "none", root: null, range: null, rangeInvalid: false, dependencies: [], native: false };
  const { world } = await halfWritten();
  world.space.write("App.tsx", "mine");
  assert.equal((await world.repair()).code, "conflict");
  const around = (at) => at.split("/").slice(1).map((_part, index, parts) => `/${parts.slice(0, parts.length - index).join("/")}`);
  const inspect = async (at) => (at === "/work/app-b" ? { ...none, kind: "app", root: at } : none);
  const from = (target, action, more = {}, turn = null) => ask({ ...world.deps, apps: { ...world.deps.apps, inspect, around, ...more } }, { target, action, turn, force: false, job: `top-${target}-${action}-${Object.keys(more)}-${turn}` });
  assert.equal((await from("/elsewhere", "undo")).code, "nothing_to_do");
  assert.equal((await from("/work/app", "undo")).code, "nothing_to_do", "a folder of a similar name");
  assert.equal((await from("/work", "undo")).code, "conflict");
  // The other app of the repository is not what somebody means who settles something.
  assert.equal((await from("/work", "undo", { below: async () => ["/work/app-b"] })).code, "conflict");
  world.store.write("repair-workappc", { job: "x", root: "/work/app-c", taken: true });
  world.store.write("app-workappc", { repair: { state: "conflict" } });
  for (const action of ["undo", "work"]) assert.deepEqual(await from("/work", action), { status: "degraded", code: "which_app", apps: ["/work/app-a", "/work/app-c"] });
  // A turn says which one, also where another app is the only one to be found.
  world.store.write("repair-workappc", { job: "x", root: "/work/app-c", asked: { action: "work", turn: "t-c" }, taken: true });
  const known = await from("/work", "work", { below: async () => ["/work/app-b"] }, "t-c");
  assert.deepEqual([known.code, world.store.read("repair-workappc").asked.turn, world.store.read("repair-workappb")], ["other_version", "t-c", null]);
  world.store.remove("app-workappc");
  // The answer to it is still waiting there, though nothing is open any more.
  world.store.write("repair-workappc", { job: "x", root: "/work/app-c", asked: { action: "work", turn: "t-c" }, asker: { pid: 1, started: null }, at: 0, taken: false });
  world.store.write("answer-workappc", { job: "x", result: { status: "ok", code: "repaired" } });
  assert.equal((await from("/work", "work", { below: async () => ["/work/app-b"] }, "t-c")).code, "repaired");
  assert.equal((await from("/work", "settled")).code, "settled");
});
