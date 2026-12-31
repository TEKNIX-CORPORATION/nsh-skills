import assert from "node:assert/strict";
import { test } from "node:test";
import { start } from "../../skills/nsh-app/scripts/core/start.mjs";
import { newOnes } from "../../skills/nsh-app/scripts/core/findings.mjs";
import { runVerify, verify } from "../../skills/nsh-app/scripts/core/verify.mjs";
import { createWorld } from "../fakes/world.mjs";

const problem = (text, extra = {}) => ({ rule: "TS1", severity: "error", file: "App.tsx", line: 3, text, ...extra });
const says = (...findings) => ({ ran: true, code: null, findings });
let jobs = 0;
const ask = (world, phase, { only = null, as = world.deps, target = "/work/app-a", lease = null } = {}) => verify(as, { target, phase, only, lease, job: `ask-${(jobs += 1)}` });
const notes = (world) => world.store.list("base-workappa-").map((name) => JSON.stringify(world.store.read(name)));
const inUse = (world) => world.deps.leases.held("workappa");

test("only what is new counts", async () => {
  const world = createWorld();
  world.checks.results.check = says(problem("old one"), problem("old one", { line: 9 }));
  const noted = await ask(world, "before");
  assert.deepEqual([noted.status, noted.code, noted.earlier, noted.new], ["ok", "noted", 2, []]);
  assert.equal(noted.toolchain.path, "/opt/tool/bin/tool");

  world.fingerprint = "f2";
  world.checks.results.check = says(problem("old one", { line: 40 }), problem("old one", { line: 50 }));
  const moved = await ask(world, "after");
  assert.deepEqual([moved.status, moved.code, moved.earlier], ["ok", "clean", 2], "the same problems on other lines are old");

  await ask(world, "before");
  world.fingerprint = "f3";
  world.checks.results.check = says(problem("old one"), problem("old one"), problem("old one"), problem("mine"));
  const worse = await ask(world, "after");
  assert.equal(worse.code, "new_problems");
  assert.deepEqual(worse.new.map(({ text, count }) => [text, count]), [["old one", 1], ["mine", 1]], "a third of the same is new");
});

test("a finding is told once, with its lines, and a long list is cut", async () => {
  const world = createWorld();
  await ask(world, "before");
  world.fingerprint = "f2";
  world.checks.results.check = says(...Array.from({ length: 12 }, (_, at) => problem("same", { line: at + 1 })), ...Array.from({ length: 40 }, (_, at) => problem(`other ${at}`)));
  world.project.files.push("src/screens/a.tsx");
  world.checks.facts = new Map([["src/screens/a.tsx", { complete: false, odd: false, links: [], loads: [], exports: [], imported: {}, parts: [], look: { tags: [], frames: [], cases: [], pressed: [], texts: [], joined: [], pairs: [], notes: [], codeFrom: 1 } }]]);
  const { new: list, more, fixes } = await ask(world, "after");
  assert.deepEqual([list[0].count, list[0].lines.length, list.length, more], [12, 8, 30, 12]);
  assert.deepEqual(fixes, { unread_file: "Write it plainly." });
});

test("the app counts as in use from the first note until it is clean", async () => {
  const world = createWorld();
  const { lease } = await ask(world, "before");
  assert.deepEqual([typeof lease, inUse(world)], ["string", true]);
  world.fingerprint = "f2";
  world.checks.results.check = says(problem("mine"));
  assert.equal((await ask(world, "after", { lease })).lease, lease);
  assert.ok(inUse(world), "not while something is wrong");
  world.checks.results.check = says();
  world.fingerprint = "f3";
  assert.equal((await ask(world, "after", { only: "audit", lease })).lease, lease);
  assert.ok(inUse(world), "one step says nothing of the others");
  const done = await ask(world, "after", { lease });
  assert.deepEqual([done.code, "lease" in done, inUse(world)], ["clean", false, false]);
  assert.deepEqual([...world.store.files.keys()].filter((name) => name.startsWith("lease-")), [], "nor is the check's own mark left");
});

test("two sessions at work on one app: each speaks for itself only", async () => {
  const world = createWorld();
  const [mine, theirs] = [await ask(world, "before"), await ask(world, "before", { as: world.as(200) })];
  assert.deepEqual([mine.code, theirs.code, mine.lease === theirs.lease], ["noted", "noted", false]);
  world.fingerprint = "f2";
  assert.equal((await ask(world, "after", { lease: mine.lease })).code, "clean");
  assert.deepEqual(world.deps.leases.holders(), ["/work/app-a"], "the other one is still at it");
  world.clock.set("2026-03-10T09:50:00");
  world.fingerprint = "f3";
  world.checks.results.check = says(problem("theirs"));
  assert.equal((await ask(world, "after", { as: world.as(200), lease: theirs.lease })).code, "new_problems");
  world.clock.set("2026-03-10T10:40:00");
  assert.equal(inUse(world), true, "and said so");
  world.checks.results.check = says();
  world.fingerprint = "f4";
  assert.equal((await ask(world, "after", { as: world.as(200), lease: theirs.lease })).code, "clean");
  assert.equal(inUse(world), false, "the last one out");
});

test("a session that joins the checks another one has asked for is at work as well", async () => {
  for (const phase of ["before", "after"]) {
    const world = createWorld();
    const first = ask(world, phase);
    await world.clock.sleep(500);
    const second = ask(world, phase, { as: world.as(200) });
    const [mine, theirs] = [await first, await second];
    assert.deepEqual([world.processes.kinds.length, mine.code, theirs.code], [1, theirs.code, mine.code]);
    if (phase === "after") {
      assert.equal(inUse(world), false, "both were told that it is clean");
      continue;
    }
    world.fingerprint = "f2";
    assert.equal((await ask(world, "after", { lease: mine.lease })).code, "clean");
    assert.equal(inUse(world), true, "one of them is not done");
    assert.equal((await ask(world, "after", { as: world.as(200), lease: theirs.lease })).code, "clean");
    assert.equal(inUse(world), false);
  }
});

test("a session that lost its lease, or never passes it on, holds nothing up for longer than an hour", async () => {
  const world = createWorld();
  await ask(world, "before");
  world.fingerprint = "f2";
  assert.equal((await ask(world, "after")).code, "clean");
  assert.equal(inUse(world), true, "nobody has said that the first one is done");
  world.clock.set("2026-03-10T10:01:00");
  assert.equal(inUse(world), false);
  world.clock.set("2026-03-12T09:00:00");
  await ask(world, "before");
  assert.equal([...world.store.files.keys()].filter((name) => name.startsWith("lease-workappa")).length, 1, "and is cleared away in the end");
});

test("only answers after which there is work leave the app in use", async () => {
  const world = createWorld();
  world.store.write("app-workappa", { repair: { state: "editing" } });
  const refused = await ask(world, "before");
  assert.deepEqual([refused.code, "lease" in refused, inUse(world)], ["repair_open", false, false]);
  world.store.write("app-workappa", {});
  world.processes.dies = 2;
  const lost = await ask(world, "after");
  assert.deepEqual([lost.code, "lease" in lost, inUse(world)], ["worker_lost", false, false]);
  const { lease } = await ask(world, "before");
  world.processes.dies = 2;
  world.fingerprint = "f2";
  assert.deepEqual([(await ask(world, "after", { lease })).lease, inUse(world)], [lease, true], "work that was begun goes on");
});

test("an answer that waited to be fetched: a note begins the work, a clean bill ends it", async () => {
  const world = createWorld();
  world.checks.ms = 60_000;
  const asked = await ask(world, "before");
  assert.deepEqual([asked.code, typeof asked.lease], ["running", "string"]);
  await world.settle();
  world.deps.leases.release("workappa", asked.lease);
  const noted = await ask(world, "before");
  assert.deepEqual([noted.code, inUse(world), world.processes.kinds.length], ["noted", true, 1], "whoever fetches it is about to begin");
  world.fingerprint = "f2";
  assert.equal((await ask(world, "after", { lease: noted.lease })).code, "running");
  await world.settle();
  assert.equal(inUse(world), true, "nobody has heard yet that it is clean");
  assert.equal((await ask(world, "after", { lease: noted.lease })).code, "clean");
  assert.deepEqual([inUse(world), world.processes.kinds.length], [false, 2]);
});

test("an answer that waited is not given out for another toolchain, nor by another version of this skill", async () => {
  for (const change of [
    (world) => (world.edition = "e2"),
    (world) => (world.toolchain.current = { ...world.toolchain.current, build: "ccc" }),
  ]) {
    const world = createWorld();
    world.checks.ms = 60_000;
    assert.equal((await ask(world, "after")).code, "running");
    await world.settle();
    change(world);
    assert.equal((await ask(world, "after", { as: world.as(100) })).code, "running");
  }
});

test("where a file could not be read nobody is told that the app is clean, whether it was so before or not", async () => {
  const world = createWorld();
  world.project.files.push("src/screens/a.tsx");
  world.checks.facts = new Map([["src/screens/a.tsx", { ...world.checks.plain, complete: false }]]);
  const { code: noted, steps, lease } = await ask(world, "before");
  assert.deepEqual([noted, steps.audit], ["partly_noted", "unread_file"]);
  const left = await ask(world, "after", { lease });
  assert.deepEqual([left.code, left.new, left.uncompared, inUse(world)], ["partly_checked", [], ["audit"], true]);
  assert.equal(world.store.read("app-workappa")?.clean, undefined);
  world.checks.facts.clear();
  world.fingerprint = "f2";
  assert.deepEqual([(await ask(world, "after", { lease })).code, inUse(world)], ["clean", false]);
});

test("one that has become unreadable is new", async () => {
  const world = createWorld();
  world.project.files.push("src/screens/a.tsx");
  const { lease } = await ask(world, "before");
  world.checks.facts = new Map([["src/screens/a.tsx", { ...world.checks.plain, complete: false }]]);
  world.fingerprint = "f2";
  const { code, new: found } = await ask(world, "after", { lease });
  assert.deepEqual([code, found.map(({ rule, file }) => [rule, file])], ["new_problems", [["unread_file", "src/screens/a.tsx"]]]);
});

test("a lock the toolchain writes anew while it checks: what came in is named, before the work and after it, and nothing is clean", async () => {
  const pack = (name) => ({ name, version: "1.0.0", origin: `https://example.com/acme/${name}`, commit: "c1", native: false });
  for (const phase of ["before", "after"]) {
    const world = createWorld();
    world.lock = { state: "read", packages: [pack("known")] };
    world.checks.during = async (step) => {
      if (step !== "check" || world.fingerprint !== "f1") return;
      world.fingerprint = "f2";
      world.lock = { state: "read", packages: [pack("known"), pack("unseen")] };
    };
    // Nobody hears it the first time, and to a new check it would be an old one.
    for (const as of [{ ...world.deps, whenTold: () => {} }, world.deps]) {
      const { code, unchecked } = await ask(world, phase, { as });
      assert.deepEqual([code, unchecked], ["changed_meanwhile", ["unseen"]], phase);
      assert.deepEqual(notes(world), [], "half of it is no note");
    }
    assert.equal((await ask(world, phase)).code, phase === "before" ? "noted" : "clean", "heard, it is made again");

    // The same where not all of the app could be read when the check began.
    const partly = createWorld();
    partly.whole = false;
    partly.lock = { state: "read", packages: [pack("known")] };
    partly.checks.during = async () => {
      partly.whole = true;
      partly.fingerprint = "f2";
      partly.lock = { state: "read", packages: [pack("known"), pack("unseen")] };
    };
    for (const as of [{ ...partly.deps, whenTold: () => {} }, partly.deps]) assert.deepEqual((await ask(partly, phase, { as })).unchecked, ["unseen"], phase);
  }
});

test("another version of this skill may look for other things: what it notes is not compared with", async () => {
  const world = createWorld();
  world.checks.results.check = says(problem("old one"));
  const { lease } = await ask(world, "before");
  world.edition = "e2";
  const newer = world.as(200);
  const other = await ask(world, "after", { as: newer, lease });
  assert.deepEqual([other.code, other.compared], ["new_problems", false]);
  // It notes for itself, though the app is in use by now.
  const { code, lease: own } = await ask(world, "before", { as: newer });
  const mine = await ask(world, "after", { as: newer, only: "check", lease: own });
  world.edition = "e1";
  const theirs = await ask(world, "after", { only: "check", lease: own });
  assert.deepEqual([code, mine.compared, theirs.compared], ["noted", true, false]);
});

test("an app too large to be looked at whole is checked again each time", async () => {
  const world = createWorld();
  world.checks.ms = 60_000;
  world.whole = false;
  assert.equal((await ask(world, "after")).code, "running");
  await world.settle();
  assert.equal((await ask(world, "after")).code, "running", "nobody knows whether that answer still holds");
});

test("a lock the toolchain did change itself while checking: neither a note nor a clean bill", async () => {
  const world = createWorld();
  world.checks.during = async (step) => {
    if (step === "check") world.fingerprint = "with another lock";
  };
  assert.equal((await ask(world, "after")).code, "changed_meanwhile");
  assert.equal((await ask(world, "after")).code, "clean");
});

test("a job that slept so long that another took over does no more, where nobody can tell a sleeping process from a dead one", async () => {
  const world = createWorld();
  world.processes.dated = false;
  for (const pid of [100, 200]) world.processes.table.set(pid, null);
  let other = null;
  world.checks.during = async () => {
    if (other !== null) return;
    world.clock.set("2026-03-10T11:00:00");
    other = ask(world, "before", { as: world.as(200) });
    await world.clock.sleep(20_000);
  };
  await ask(world, "after");
  assert.equal((await other).code, "noted");
  await world.settle();
  assert.deepEqual(world.checks.calls.map((call) => call.split(" ")[0]), ["check", "check", "test", "build"], "the first one stopped where it was");
  assert.equal(world.store.read("verify-workappa").phase, "before", "and left the other's answer alone");
});

test("a job that slept after its last check writes down neither a note nor that the app is fine", async () => {
  for (const phase of ["before", "after"]) {
    const world = createWorld();
    world.processes.dated = false;
    for (const pid of [100, 200]) world.processes.table.set(pid, null);
    const { apps } = world.deps;
    const { lock } = apps;
    let other = null;
    let written = null;
    world.as = ((as) => (pid) => ({ ...as(pid), apps }))(world.as);
    apps.lock = async (root) => {
      if (other === null) {
        world.clock.set("2026-03-10T11:00:00");
        world.checks.results.check = says(problem("made meanwhile"));
        other = ask(world, "before", { as: world.as(200) });
        await world.clock.sleep(20_000);
        written = [notes(world), JSON.stringify(world.store.read("app-workappa"))];
      }
      return lock(root);
    };
    await ask(world, phase, { as: world.deps });
    assert.equal((await other).code, "noted");
    await world.settle();
    const [noted, app] = [notes(world), JSON.stringify(world.store.read("app-workappa"))];
    assert.deepEqual([noted.length, app], [1, written[1]], phase);
    assert.match(noted[0], /made meanwhile/, "only what the other one saw");
  }
});

test("a machine that sleeps for hours in the middle of a step: nobody else begins", async () => {
  const world = createWorld();
  let other = null;
  world.checks.during = async () => {
    if (other !== null) return;
    world.clock.set("2026-03-10T19:00:00");
    other = ask(world, "before", { as: world.as(200) });
    await world.clock.sleep(5000);
  };
  assert.equal((await ask(world, "after")).code, "running", "whoever asked has given up by then");
  assert.equal((await other).code, "noted");
  assert.deepEqual(world.checks.calls.map((call) => call.split(" ")[0]), ["check", "test", "build", "check", "test", "build"], "one after the other");
});

test("noted once per piece of work: mistakes made since do not become old ones", async () => {
  const world = createWorld();
  await ask(world, "before");
  world.fingerprint = "f2";
  world.checks.results.check = says(problem("mine"));
  assert.equal((await ask(world, "before")).code, "noted", "nobody can tell who asks without a lease");
  assert.equal((await ask(world, "after")).code, "new_problems");

  world.clock.set("2026-03-10T10:30:00");
  const { code, lease } = await ask(world, "before");
  assert.equal(code, "noted", "work left lying for longer than an hour is over");
  assert.equal((await ask(world, "after")).code, "new_problems", "without the lease it may be the work that was left lying");
  assert.equal((await ask(world, "after", { lease })).code, "clean");
});

test("whoever comes back after hours to work of their own finds the first note", async () => {
  const world = createWorld();
  const { lease } = await ask(world, "before");
  world.clock.set("2026-03-10T14:00:00");
  world.fingerprint = "f2";
  world.checks.results.check = says(problem("mine"));
  assert.equal((await ask(world, "before", { lease })).code, "already_noted");
  assert.equal((await ask(world, "after", { lease })).code, "new_problems");
});

test("work that takes hours keeps its first note", async () => {
  const world = createWorld();
  await ask(world, "before");
  world.checks.results.check = says(problem("mine"));
  for (const [at, time] of ["09:50", "10:40", "11:30"].entries()) {
    world.clock.set(`2026-03-10T${time}:00`);
    world.fingerprint = `f${at + 2}`;
    assert.equal((await ask(world, "after")).code, "new_problems");
    assert.equal((await ask(world, "before")).code, "noted");
  }
});

test("a job whose question was replaced by another does nothing", async () => {
  const world = createWorld();
  world.store.write("verify-workappa", { job: "new", root: "/work/app-a", phase: "after", only: null, done: false });
  assert.equal((await runVerify(world.deps, { job: "old", app: "workappa" })).code, "superseded");
  assert.deepEqual([world.checks.calls, world.store.read("verify-workappa").job], [[], "new"]);
});

test("a job that slept before it began does nothing where another has answered since", async () => {
  const world = createWorld();
  assert.equal((await ask(world, "after")).code, "clean");
  const mark = world.store.read("checked-workappa");
  world.checks.results.test = says(problem("found by the old one"));
  world.checks.calls.length = 0;
  for (const record of [{ job: "new", done: true, taken: true }, { job: "old", done: true }, null]) {
    record ? world.store.write("verify-workappa", { ...world.store.read("verify-workappa"), ...record }) : world.store.remove("verify-workappa");
    const answered = world.store.read("verify-workappa");
    assert.equal((await runVerify(world.as(100), { job: "old", app: "workappa" })).code, "superseded");
    assert.deepEqual([world.checks.calls, world.store.read("verify-workappa"), world.store.read("checked-workappa")], [[], answered, mark]);
  }
});

test("while a job reads what it was asked nobody asks for something else, and the other way round", async () => {
  const world = createWorld();
  await ask(world, "after");
  world.store.write("verify-workappa", { ...world.store.read("verify-workappa"), job: "old", done: false });
  // A session that is just about to ask anew, for the job has not come up for so long.
  const gate = world.as(200).lockFor("ask-verify-workappa");
  assert.ok(gate.acquire("new"));
  const old = runVerify(world.as(100), { job: "old", app: "workappa" });
  await world.clock.sleep(2000);
  world.store.write("verify-workappa", { ...world.store.read("verify-workappa"), job: "new" });
  gate.release("new");
  world.checks.calls.length = 0;
  assert.equal((await old).code, "superseded");
  assert.deepEqual([world.checks.calls, world.store.read("verify-workappa").job], [[], "new"]);
  assert.equal(world.as(300).lockFor("verify-workappa", { expires: false }).holder(), null, "and it holds nobody up");
});

test("a job that finds somebody at the app who only writes something down waits for that, and nobody asks in vain", async () => {
  const world = createWorld();
  await ask(world, "after");
  world.store.write("verify-workappa", { ...world.store.read("verify-workappa"), job: "mine", done: false });
  const stage = world.as(200).lockFor("verify-workappa", { expires: false });
  assert.ok(stage.acquire("a step"));
  const mine = runVerify(world.as(100), { job: "mine", app: "workappa" });
  await world.clock.sleep(1500);
  stage.release("a step");
  assert.equal((await mine).code, "clean");
  assert.deepEqual([world.store.read("verify-workappa").job, world.store.read("verify-workappa").done], ["mine", true]);
});

test("an app that says something else after it was read, at the same size and time, is not called clean", async () => {
  const world = createWorld();
  world.writtenAt = { "/work/app-a": "w1" };
  world.checks.during = (step) => {
    if (step === "build") world.writtenAt["/work/app-a"] = "w2";
  };
  assert.equal((await ask(world, "after")).code, "changed_meanwhile");
  assert.equal(world.store.read("checked-workappa"), null);
});

test("another toolchain makes the note useless, and says so", async () => {
  const world = createWorld();
  world.checks.results.check = says(problem("old one"));
  await ask(world, "before");
  world.toolchain.current = { ...world.toolchain.current, ...world.toolchain.published };
  world.fingerprint = "f2";
  const { compared, code, uncompared, new: list } = await ask(world, "after");
  assert.deepEqual([compared, code, list.length], [false, "new_problems", 1]);
  assert.deepEqual(uncompared.sort(), ["audit", "build", "check", "test"]);
  assert.equal((await ask(world, "before")).code, "noted");
});

test("without a note everything found is told, as not compared", async () => {
  const world = createWorld();
  world.checks.results.test = says(problem("fails", { rule: "test_failed" }));
  const { compared, new: list } = await ask(world, "after");
  assert.deepEqual([compared, list.length, list[0].step], [false, 1, "test"]);
});

test("a step that could not run is named and never passes for a clean one", async () => {
  const world = createWorld();
  world.checks.results.test = { ran: false, code: "offline", findings: [] };
  const noted = await ask(world, "before");
  assert.deepEqual([noted.code, noted.steps.test], ["partly_noted", "offline"]);
  world.fingerprint = "f2";
  world.checks.results.test = says(problem("fails"));
  assert.deepEqual((await ask(world, "after")).uncompared, ["test"]);
  world.fingerprint = "f3";
  world.checks.results.test = new Error("the adapter broke");
  const { code, status, steps } = await ask(world, "after");
  assert.deepEqual([code, status, steps.test, steps.check, steps.audit], ["partly_checked", "degraded", "failed", "done", "done"]);
  assert.ok(inUse(world));
});

test("an app without tests is still clean", async () => {
  const world = createWorld();
  world.checks.results.test = { ran: false, code: "no_tests", findings: [] };
  assert.equal((await ask(world, "before")).code, "noted");
  assert.equal((await ask(world, "after")).code, "clean");
});

test("the search for repeats failing keeps what else the audit found", async () => {
  const world = createWorld();
  await ask(world, "before");
  world.fingerprint = "f2";
  world.checks.repeats = { ok: false, code: "offline" };
  const { code, steps } = await ask(world, "after");
  assert.deepEqual([code, steps.audit], ["partly_checked", "repeats_offline"]);
});

test("an app with native code is built like any other, whatever its tests have built of it", async () => {
  const world = createWorld();
  world.app.native = true;
  const { lease, steps } = await ask(world, "before");
  assert.deepEqual([world.checks.calls.map((call) => call.split(" ")[0]), steps.build], [["check", "test", "build"], "done"]);
  world.fingerprint = "f2";
  world.checks.results.build = says(problem("there is a file where the result belongs"));
  assert.equal((await ask(world, "after", { lease })).code, "new_problems");
});

test("the app edited while it is checked: neither a note nor a clean bill", async () => {
  const world = createWorld();
  world.checks.during = (step) => {
    if (step === "test") world.fingerprint = `${world.fingerprint}+`;
  };
  assert.equal((await ask(world, "before")).code, "changed_meanwhile");
  assert.deepEqual(notes(world), []);
  const after = await ask(world, "after");
  assert.deepEqual([after.status, after.code], ["degraded", "changed_meanwhile"]);
  assert.ok(inUse(world));
});

test("two sessions ask the same of one app: it is checked once and both are told", async () => {
  const world = createWorld();
  await ask(world, "before");
  world.checks.calls.length = 0;
  world.fingerprint = "f2";
  const [a, b] = await Promise.all([ask(world, "after"), ask(world, "after", { as: world.as(200) })]);
  assert.deepEqual([a.code, b.code], ["clean", "clean"]);
  assert.equal(world.checks.calls.filter((call) => call.startsWith("check")).length, 1);
});

test("two sessions ask different things of one app: one after the other", async () => {
  const world = createWorld();
  let inside = 0;
  let most = 0;
  world.checks.during = () => {
    inside -= 1;
  };
  const { run } = world.checks.ports.checks;
  world.checks.ports.checks.run = (...args) => {
    inside += 1;
    most = Math.max(most, inside);
    return run(...args);
  };
  const [a, b] = await Promise.all([ask(world, "after"), ask(world, "after", { as: world.as(200), only: "check" })]);
  assert.deepEqual([a.code, b.code, most], ["clean", "step_clean", 1]);
});

test("checks that take longer than anyone waits are picked up on the next call, once", async () => {
  const world = createWorld();
  await ask(world, "before");
  world.fingerprint = "f2";
  world.checks.ms = 90_000;
  world.checks.calls.length = 0;
  assert.equal((await ask(world, "after")).code, "running");
  assert.equal((await ask(world, "after")).code, "running", "a second call joins it");
  await world.settle();
  assert.equal((await ask(world, "after")).code, "clean");
  assert.equal(world.checks.calls.length, 3, "nothing ran twice");
  world.checks.ms = 1000;
  await ask(world, "after");
  assert.equal(world.checks.calls.length, 6, "an answer already given is not given again");
});

test("an answer nobody waited for is dropped once the app has changed", async () => {
  const world = createWorld();
  world.checks.ms = 90_000;
  assert.equal((await ask(world, "after")).code, "running");
  await world.settle();
  world.fingerprint = "f2";
  world.checks.ms = 1000;
  world.checks.results.check = says(problem("mine"));
  assert.equal((await ask(world, "after")).code, "new_problems");
});

test("a job that dies is started once more, then said to be lost", async () => {
  const world = createWorld();
  world.processes.dies = 1;
  assert.equal((await ask(world, "after")).code, "clean");
  world.processes.dies = 2;
  world.fingerprint = "f2";
  assert.deepEqual(await ask(world, "after"), { status: "failed", code: "worker_lost" });
});

test("the mark of a job that died is taken away by whoever checks next", async () => {
  const world = createWorld();
  world.deps.leases.hold("check-workappa", "gone", "/work/app-a");
  world.store.write("verify-workappa", { job: "gone", phase: "before", only: null, done: false });
  assert.equal((await ask(world, "after")).code, "clean");
  assert.deepEqual(world.store.list("lease-"), []);
});

test("a second session that begins while the note is being taken waits for it, whatever note there is from before", async () => {
  const world = createWorld();
  const { lease } = await ask(world, "before");
  await ask(world, "after", { lease });
  world.fingerprint = "f2";
  world.processes.kinds.length = 0;
  const first = ask(world, "before");
  await world.clock.sleep(500);
  const second = await ask(world, "before", { as: world.as(200) });
  assert.deepEqual([(await first).code, second.code, world.processes.kinds.length], ["noted", "noted", 1]);
});

test("a lease that ran out is known for a day, whoever else begins something meanwhile", () => {
  const world = createWorld();
  const { leases } = world.deps;
  leases.hold("a", "one", "/a");
  world.clock.set("2026-03-10T14:00:00");
  leases.hold("b", "two", "/b");
  assert.deepEqual([leases.held("a"), leases.known("a", "one"), leases.known("a", "two")], [false, true, false]);
  world.clock.set("2026-03-11T14:00:00");
  leases.hold("b", "two", "/b");
  assert.equal(leases.known("a", "one"), false);
});

test("checks wait for a running update, and an update waits for the checks", async () => {
  const world = createWorld();
  world.toolchain.upgradeMs = 5000;
  const update = start(world.deps, { target: ".", intent: "update", force: true, job: "u1", until: world.clock.now() + 90_000 });
  await world.clock.sleep(1000);
  const checked = ask(world, "before", { as: world.as(200) });
  assert.equal((await update).update.code, "upgraded");
  assert.equal((await checked).code, "noted");
  assert.deepEqual(notes(world).map((note) => JSON.parse(note).build), ["0.11.1-bbb"], "noted with the new one");

  const again = createWorld();
  again.checks.ms = 20_000;
  const checking = ask(again, "before", { as: again.as(200) });
  await again.clock.sleep(5000);
  const { update: postponed } = await start(again.deps, { target: ".", intent: "change", force: true, job: "u2", until: again.clock.now() + 90_000 });
  assert.deepEqual([postponed.state, postponed.code], ["postponed", "in_use"], "also when asked for from the same app");
  assert.deepEqual(again.toolchain.calls, []);
  const { code, lease } = await checking;
  assert.equal(code, "noted");
  const editing = await start(again.deps, { target: ".", intent: "update", force: true, job: "u3", until: again.clock.now() + 90_000 });
  assert.deepEqual([editing.update.code, again.toolchain.calls], ["in_use", []], "and while the edit they were noted for goes on, also for the same app");
  again.fingerprint = "f2";
  assert.equal((await ask(again, "after", { as: again.as(200), lease })).code, "clean");
  assert.equal((await start(again.deps, { target: ".", intent: "update", force: true, job: "u4", until: again.clock.now() + 90_000 })).update.code, "upgraded");
});

test("an update that slips in before the checks begin is noticed", async () => {
  const world = createWorld();
  const { launch } = world.processes;
  world.processes.launch = function (kind, options) {
    if (kind === "verify") world.toolchain.current = { ...world.toolchain.current, ...world.toolchain.published };
    return launch.call(this, kind, options);
  };
  assert.equal((await ask(world, "before")).code, "toolchain_changed");
  assert.deepEqual(world.checks.calls, []);
});

test("an app on an older toolchain is checked with that one", async () => {
  const world = createWorld();
  world.app.range = "^0.9";
  world.store.write("app-workappa", { fallback: { id: "0.9.0-old", version: "0.9.0", path: "/state/toolchains/old/bin/tool", pins: "p1", day: "2026-03-09", failedOn: "0.10.1-aaa" } });
  const { toolchain } = await ask(world, "before");
  assert.equal(toolchain.path, "/state/toolchains/old/bin/tool");
  assert.ok(world.checks.calls.every((call) => call.endsWith("/state/toolchains/old/bin/tool")));
});

test("checks that take more than an hour hold everybody else off to the end, and the app stays in use", async () => {
  const world = createWorld();
  const HOUR = 60 * 60 * 1000;
  const { lease } = await ask(world, "before");
  world.fingerprint = "f2";
  world.checks.ms = HOUR / 2;
  world.checks.results.build = says(problem("does not build"));
  const held = [];
  world.checks.during = async (step) => held.push([step, world.as(200).lockFor("verify-workappa").holder() !== null, (world.deps.leases.holders().length > 0)]);
  assert.equal((await ask(world, "after", { lease })).code, "running");
  await world.settle();
  assert.deepEqual(held, [["check", true, true], ["test", true, true], ["build", true, true]]);
  assert.equal((await ask(world, "after", { lease })).code, "new_problems");
  assert.equal(inUse(world), true, "the errors are still to be fixed");
});

test("not an app, a broken one, no toolchain, no place to write, a wrong word", async () => {
  const world = createWorld();
  assert.equal((await ask(world, "later")).code, "bad_request");
  assert.equal((await ask(world, "before", { only: "audit" })).code, "bad_request");
  assert.equal((await ask(world, "after", { only: "deploy" })).code, "bad_request");
  world.toolchain.current = null;
  assert.equal((await ask(world, "before")).code, "no_toolchain");
  world.app = { ...world.app, kind: "broken" };
  assert.equal((await ask(world, "before")).code, "fix_manifest");
  world.app = { ...world.app, kind: "none", root: null };
  assert.deepEqual(await ask(world, "before"), { status: "ok", code: "nothing_to_do" });
  world.app = { ...world.app, kind: "app", root: "/work/app-a" };
  world.store.broken = true;
  assert.equal((await ask(world, "before")).code, "state_unwritable");
});

test("findings of different files, steps or rules are never taken for each other", () => {
  const one = { step: "check", rule: "TS1", file: "a.tsx", text: "x" };
  const key = JSON.stringify(["check", "TS1", "a.tsx", "x"]);
  for (const other of [{ file: "b.tsx" }, { step: "test" }, { rule: "TS2" }, { text: "y" }]) assert.equal(newOnes([{ ...one, ...other }], { [key]: 5 }).length, 1);
  assert.equal(newOnes([one, one], { [key]: 1 }).length, 1);
});

test("sessions that ask at the very same moment, before any job has come up: nobody undoes what another has asked for", async () => {
  const world = createWorld();
  world.processes.boots = 700;
  const same = await Promise.all([100, 200, 300].map((pid) => ask(world, "before", { as: world.as(pid) })));
  assert.deepEqual([same.map(({ code }) => code), new Set(same.map(({ lease }) => lease)).size], [["noted", "noted", "noted"], 3]);
  assert.equal(world.processes.kinds.filter((kind) => kind === "verify").length, 1, "one job serves all three");

  world.fingerprint = "f2";
  const other = await Promise.all([ask(world, "after", { as: world.as(100) }), ask(world, "after", { as: world.as(200), only: "check" }), ask(world, "after", { as: world.as(300), only: "audit" })]);
  assert.deepEqual(other.map(({ code, steps }) => [code, Object.keys(steps).length]), [["clean", 5], ["step_clean", 1], ["step_clean", 1]], "each gets what it asked for");
});

test("a job of another session that never came up is not waited for longer than a job takes to come up", async () => {
  const world = createWorld();
  world.store.write("verify-workappa", { job: "gone", phase: "after", only: null, build: "0.10.1-aaa", at: world.clock.now(), done: false });
  const began = world.clock.now();
  assert.equal((await ask(world, "after")).code, "clean");
  assert.ok(world.clock.now() - began < 20_000);
});

test("what one session has put right is new when another one makes it again", async () => {
  const world = createWorld();
  world.checks.results.check = says(problem("old one"), problem("stays"));
  const mine = await ask(world, "before");
  world.fingerprint = "f2";
  world.checks.results.check = says(problem("stays"));
  const theirs = await ask(world, "before", { as: world.as(200) });
  assert.deepEqual([theirs.code, theirs.earlier], ["noted", 1], "a note of its own, taken from the app as it is now");
  world.fingerprint = "f3";
  world.checks.results.check = says(problem("old one"), problem("stays"));
  const after = await ask(world, "after", { as: world.as(200), lease: theirs.lease });
  assert.deepEqual([after.code, after.new.map(({ text }) => text), after.earlier], ["new_problems", ["old one"], 1]);
  assert.equal((await ask(world, "after", { lease: mine.lease })).code, "clean", "for the one who found it there it is still an old one");
});

test("two sessions with notes of their own ask at the same moment: neither is given the other's answer", async () => {
  const world = createWorld();
  world.checks.results.check = says(problem("old one"));
  const mine = await ask(world, "before");
  world.fingerprint = "f2";
  world.checks.results.check = says();
  const theirs = await ask(world, "before", { as: world.as(200) });
  world.fingerprint = "f3";
  world.checks.results.check = says(problem("old one"));
  const answers = await Promise.all([ask(world, "after", { lease: mine.lease }), ask(world, "after", { as: world.as(200), lease: theirs.lease })]);
  assert.deepEqual(answers.map(({ code }) => code), ["clean", "new_problems"]);
});

test("a session that begins in the middle of another one's work: the mistakes of that moment do not become old ones", async () => {
  const world = createWorld();
  await ask(world, "before");
  world.fingerprint = "f2";
  world.checks.results.check = says(problem("half an edit"));
  const theirs = await ask(world, "before", { as: world.as(200) });
  assert.equal((await ask(world, "after", { as: world.as(200), lease: theirs.lease })).code, "new_problems");
});

test("a step the other one could not run: what is found there now was not made by anybody we know", async () => {
  const world = createWorld();
  world.checks.results.test = { ran: false, code: "offline", findings: [] };
  await ask(world, "before");
  world.fingerprint = "f2";
  world.checks.results.test = says(problem("fails", { rule: "test_failed" }));
  const theirs = await ask(world, "before", { as: world.as(200) });
  assert.equal((await ask(world, "after", { as: world.as(200), lease: theirs.lease })).code, "clean");
});

test("without its lease a session is held against what every note knew, and then has that as its own", async () => {
  const world = createWorld();
  world.checks.results.check = says(problem("old one"), problem("put right"));
  await ask(world, "before");
  world.fingerprint = "f2";
  world.checks.results.check = says(problem("old one"));
  await ask(world, "before", { as: world.as(200) });
  world.fingerprint = "f3";
  world.checks.results.check = says(problem("old one"), problem("put right"));
  const { code, compared, new: list, lease } = await ask(world, "after");
  assert.deepEqual([code, compared, list.map(({ text }) => text)], ["new_problems", true, ["put right"]]);
  world.clock.set("2026-03-10T14:00:00");
  assert.deepEqual((await ask(world, "after", { lease })).new.map(({ text }) => text), ["put right"]);
});

test("without its lease: a step that one of them could not look at excuses nothing, and a test that one of them saw pass has to be there", async () => {
  const passes = (...names) => ({ ...says(), passed: names.map((name) => ({ file: "App.test.tsx", name })) });
  const world = createWorld();
  world.checks.results.check = says(problem("old one"));
  await ask(world, "before");
  world.fingerprint = "f2";
  world.checks.results.check = { ran: false, code: "offline", findings: [] };
  world.checks.results.test = passes("adds");
  await ask(world, "before", { as: world.as(200) });
  world.fingerprint = "f3";
  world.checks.results.check = says(problem("old one"));
  const { code, uncompared, earlier, tests_gone: none } = await ask(world, "after", { as: world.as(200) });
  assert.deepEqual([code, uncompared, earlier, none], ["new_problems", ["check"], 0, []]);
  world.fingerprint = "f4";
  world.checks.results.check = says();
  world.checks.results.test = passes();
  const gone = await ask(world, "after", { as: world.as(200) });
  assert.deepEqual([gone.code, gone.tests_gone], ["tests_gone", ["App.test.tsx: adds"]]);
  assert.equal((await ask(world, "after", { as: world.as(200), lease: gone.lease })).code, "clean", "said once, with the lease it gave");
  // A library that one of them no longer had, or had from somewhere else, came in anew.
  const library = { state: "read", packages: [{ name: "again", version: "1", origin: "https://example.com/again", commit: "c", native: false }] };
  for (const between of [[], [{ ...library.packages[0], origin: "https://example.com/elsewhere" }]]) {
    const other = createWorld();
    other.lock = library;
    await ask(other, "before");
    other.fingerprint = "f2";
    other.lock = { state: "read", packages: between };
    await ask(other, "before", { as: other.as(200) });
    other.fingerprint = "f3";
    other.lock = library;
    assert.deepEqual((await ask(other, "after", { as: other.as(200) })).unchecked, ["again"]);
  }
});

test("tests that are gone are all spoken of, however many: by name, or by file", async () => {
  const many = (files, each) => Array.from({ length: files * each }, (_, at) => ({ file: `t${at % files}.test.tsx`, name: `n${at}` }));
  const told = async (passed) => {
    const world = createWorld();
    world.checks.results.test = { ...says(), passed };
    const { lease } = await ask(world, "before");
    world.fingerprint = "f2";
    world.checks.results.test = says();
    return (await ask(world, "after", { lease })).tests_gone;
  };
  const names = await told(many(1, 30));
  assert.deepEqual([names.length, names[29]], [30, "t0.test.tsx: n29"]);
  assert.deepEqual(await told([...many(1, 31), { file: "one.test.tsx", name: "x" }]), ["t0.test.tsx: 31 tests", "one.test.tsx: 1 test"]);
  const files = await told(many(40, 1));
  assert.deepEqual([files.length, files[39]], [40, "t39.test.tsx: 1 test"]);
});

test("a check that ends before its answer is out has said nothing: with the same lease it is said again", async () => {
  const world = createWorld();
  world.checks.results.test = { ...says(), passed: [{ file: "App.test.tsx", name: "adds" }] };
  const { lease } = await ask(world, "before");
  world.fingerprint = "f2";
  world.checks.results.test = says();
  const cut = { ...world.deps, whenTold: () => {} };
  for (const as of [cut, cut, world.deps]) assert.equal((await ask(world, "after", { lease, as })).code, "tests_gone");
  assert.equal((await ask(world, "after", { lease })).code, "clean");
  // What was there before the work is noted whether that was heard or not.
  const other = createWorld();
  other.checks.results.check = says(problem("old one"));
  const { lease: begun } = await ask(other, "before", { as: { ...other.deps, whenTold: () => {} } });
  other.fingerprint = "f2";
  assert.deepEqual([(await ask(other, "after", { lease: begun })).earlier], [1]);
});

test("whose work it is that comes without its lease nobody can say: what only others still at work had noted is no excuse", async () => {
  const world = createWorld();
  world.checks.results.check = says(problem("put right"));
  const first = await ask(world, "before");
  world.fingerprint = "f2";
  world.checks.results.check = says();
  const second = await ask(world, "before", { as: world.as(200) });
  // The second one's lease runs out, while the first one is still at work.
  world.clock.set("2026-03-10T09:50:00");
  world.deps.leases.hold("workappa", first.lease, "/work/app-a");
  world.clock.set("2026-03-10T10:30:00");
  assert.deepEqual([world.deps.leases.open("workappa", first.lease), world.deps.leases.open("workappa", second.lease)], [true, false]);
  world.fingerprint = "f3";
  world.checks.results.check = says(problem("put right"));
  const { code, earlier } = await ask(world, "after", { as: world.as(200) });
  assert.deepEqual([code, earlier], ["new_problems", 0]);
  assert.equal((await ask(world, "after", { lease: first.lease })).code, "clean", "it was there when the first one began");
});

test("after a clean answer the app as it was then is what the next edit is held against, with the same lease or with none", async () => {
  for (const passes of [true, false]) {
    const world = createWorld();
    world.checks.results.check = says(problem("old one"));
    const { lease } = await ask(world, "before");
    world.fingerprint = "f2";
    world.checks.results.check = says();
    assert.equal((await ask(world, "after", { lease })).code, "clean");
    world.fingerprint = "f3";
    world.checks.results.check = says(problem("old one"));
    const again = await ask(world, "after", { lease: passes ? lease : null });
    assert.deepEqual([again.code, again.compared, again.earlier], ["new_problems", true, 0], String(passes));
  }
});

test("a lease that was given back begins new work with a new note", async () => {
  const world = createWorld();
  const { lease } = await ask(world, "before");
  assert.equal((await ask(world, "after", { lease })).code, "clean");
  world.fingerprint = "f2";
  world.checks.results.check = says(problem("made by the person"));
  assert.equal((await ask(world, "before", { lease })).code, "noted");
  assert.equal((await ask(world, "after", { lease })).code, "clean");
});

test("notes nobody comes back to are cleared away after a day, those of work that goes on are not", async () => {
  const world = createWorld();
  await ask(world, "before");
  const { lease } = await ask(world, "before", { as: world.as(200) });
  for (const day of ["10T09:50", "10T10:40", "10T11:30", "10T12:20"]) {
    world.clock.set(`2026-03-${day}:00`);
    world.deps.leases.hold("workappa", lease, "/work/app-a");
  }
  world.clock.set("2026-03-11T12:30:00");
  world.deps.leases.hold("workappa", lease, "/work/app-a");
  await ask(world, "before", { as: world.as(300) });
  assert.equal(notes(world).length, 2);
  assert.notEqual(world.store.read(`base-workappa-${lease}`), null);
});

test("tests that passed before and are gone are named, once, and one that now fails is an error like any other", async () => {
  const passes = (...names) => ({ ...says(), passed: names.map((name) => ({ file: "App.test.tsx", name })) });
  const world = createWorld();
  world.checks.results.test = passes("adds", "takes away", "counts");
  const { lease } = await ask(world, "before");
  world.fingerprint = "f2";
  world.checks.results.test = { ...passes("counts"), findings: [problem("adds: not 1", { rule: "test_failed", file: "App.test.tsx", test: "adds" }), problem("takes away: too much: 3", { rule: "test_failed", file: "App.test.tsx", test: "takes away: too much" })] };
  const after = await ask(world, "after", { lease });
  assert.deepEqual([after.code, after.new.length, after.tests_gone], ["new_problems", 2, ["App.test.tsx: takes away"]]);
  world.fingerprint = "f3";
  world.checks.results.test = { ran: false, code: "no_tests", findings: [] };
  const none = await ask(world, "after", { lease });
  assert.deepEqual([none.status, none.code, none.tests_gone.length, inUse(world)], ["degraded", "tests_gone", 3, true]);
  assert.equal(world.store.read("app-workappa")?.clean, undefined, "nothing is remembered as fine");
  const meant = await ask(world, "after", { lease });
  assert.deepEqual([meant.code, meant.tests_gone, inUse(world)], ["clean", [], false], "asked again after it was said, whoever did it has seen to it");
  world.fingerprint = "f4";
  world.checks.results.test = { ran: false, code: "offline", findings: [] };
  world.fingerprint = "f5";
  assert.deepEqual((await ask(world, "after", { lease })).tests_gone, [], "nothing is known of tests that did not run");
});

test("tests that are gone are not forgotten by a step of its own, nor while something else is wrong", async () => {
  const world = createWorld();
  world.checks.results.test = { ...says(), passed: [{ file: "App.test.tsx", name: "adds" }] };
  const { lease } = await ask(world, "before");
  world.fingerprint = "f2";
  world.checks.results.test = says();
  const gone = ["App.test.tsx: adds"];
  for (const [change, only, code] of [[() => {}, "test", "step_clean"], [() => (world.checks.results.check = says(problem("mine"))), null, "new_problems"], [() => (world.checks.results.check = says()), null, "tests_gone"]]) {
    change();
    world.fingerprint += "+";
    const answer = await ask(world, "after", { lease, only });
    assert.deepEqual([answer.code, answer.tests_gone], [code, gone]);
  }
  world.deps.leases.release("workappa", lease);
  world.store.write(`base-workappa-${lease}`, { ...world.store.read(`base-workappa-${lease}`), tests: [{ file: "App.test.tsx", name: "adds" }] });
  world.fingerprint += "+";
  const without = await ask(world, "after");
  assert.deepEqual([without.code, typeof without.lease, inUse(world)], ["tests_gone", "string", true], "there is work left, also for whoever came without a lease");
});

test("an answer that is fetched late does not write over what somebody has asked for in the meantime", async () => {
  const world = createWorld();
  world.checks.ms = 60_000;
  const { lease } = await ask(world, "before");
  await world.settle();
  const deps = world.as(100);
  const { fingerprint } = deps.apps;
  const other = { job: "another", phase: "after", only: "audit", at: world.clock.now(), done: false };
  deps.apps.fingerprint = async (root) => {
    const now = await fingerprint(root);
    world.store.write("verify-workappa", other);
    return now;
  };
  assert.equal((await ask(world, "before", { as: deps, lease })).code, "noted");
  assert.deepEqual(world.store.read("verify-workappa"), other);
});

test("one step alone is never called clean", async () => {
  const world = createWorld();
  const { lease } = await ask(world, "before");
  const { status, code } = await ask(world, "after", { only: "audit", lease });
  assert.deepEqual([status, code, inUse(world)], ["ok", "step_clean", true]);
  assert.equal(world.store.read("app-workappa")?.clean, undefined);
});

test("an app is not checked with an older toolchain its manifest no longer accepts, and stays on it when only a library was added", async () => {
  const world = createWorld();
  const old = "/state/toolchains/old/bin/tool";
  world.store.write("app-workappa", { fallback: { id: "0.9.0-old", version: "0.9.0", path: old, pins: "p1", day: "2026-03-09", failedOn: "0.10.1-aaa" } });
  world.app.range = "^0.9";
  world.pins = "with one more library";
  assert.equal((await ask(world, "before")).toolchain.path, old);
  world.app.range = "^0.10";
  assert.equal((await ask(world, "before")).toolchain.path, "/opt/tool/bin/tool");
});
