import assert from "node:assert/strict";
import { test } from "node:test";
import { examine, heed } from "../../skills/nsh-app/scripts/core/releases.mjs";
import { serve } from "../../skills/nsh-app/scripts/core/shell.mjs";
import { createShellWorld, freshKey, grantBy } from "../fakes/versions.mjs";

const MINUTE = 60 * 1000;
const INSTALLED = "1.0.0+0123456789abcdef";
const CHANGE = ["start", "--intent", "change"];
const FORCED = [...CHANGE, "--force"];

/** One command from beginning to end, as another process each time. */
async function call(world, words = CHANGE, pid = 100) {
  const { answer, told } = await serve(world.as(pid), words);
  for (const work of told) await work();
  return answer;
}
/** What one command says of the version, in few words. */
const heard = async (world, words, pid) => {
  const { skill } = await call(world, words, pid);
  return [skill.state, skill.code, skill.from, skill.version];
};
const newest = "newest";
const fetch = (version) => `fetch ${version}`;

test("a newer version is fetched, tried and goes on with this very command; for the rest of the day nothing is asked", async () => {
  const world = createShellWorld();
  world.publish("1.0.1");
  assert.deepEqual(await heard(world), ["updated", null, "1.0.0", "1.0.1"]);
  assert.deepEqual([world.releases.calls, world.asked.map(([name]) => name)], [[newest, fetch("1.0.1")], ["1.0.1"]]);
  assert.match(world.tried[0], /\.new-1\.0\.1\/scripts\/command\.mjs$/, "tried before anybody else can find it");
  for (let i = 0; i < 9; i += 1) assert.deepEqual(await heard(world, CHANGE, 200 + i), ["current", null, null, "1.0.1"]);
  assert.equal(world.releases.calls.length, 2);

  world.clock.set("2026-03-11T09:00:00");
  assert.deepEqual(await heard(world), ["current", null, null, "1.0.1"]);
  assert.deepEqual(world.releases.calls.slice(2), [newest], "one that is here is not fetched again");
  world.publish("1.1.0");
  assert.deepEqual(await heard(world), ["current", null, null, "1.0.1"], "not before tomorrow");
  assert.deepEqual(await heard(world, FORCED), ["updated", null, "1.0.1", "1.1.0"], "or when somebody asks");
  world.publish("1.1.1");
  assert.deepEqual(await heard(world, ["start", "--intent", "update"]), ["updated", null, "1.1.0", "1.1.1"]);
});

test("a newer version comes whatever is the matter with the files of the installed copy", async () => {
  const world = createShellWorld();
  world.publish("1.0.1");
  const as = world.as(200);
  let named = 0;
  const installed = { ...as.installed, name: () => (named += 1, "never") };
  const { answer } = await serve({ ...as, installed }, CHANGE);
  assert.deepEqual([answer.skill.state, answer.skill.version, answer.skill.from, named], ["updated", "1.0.1", "1.0.0", 0]);
});

test("nothing is asked of the network where the person has said no, and by no command that is no first step of work", async () => {
  const off = createShellWorld();
  off.publish("1.0.1");
  off.store.write("settings", { self_update: false });
  for (const words of [CHANGE, FORCED, ["start", "--intent", "update", "--force"]]) assert.deepEqual(await heard(off, words), ["off", null, null, INSTALLED]);
  assert.deepEqual([off.releases.calls, off.records.files.size], [[], 0]);

  const world = createShellWorld();
  world.publish("1.0.1");
  const others = [
    [...CHANGE, "--no-update"],
    ["start", "--intent", "read"],
    ["start", "--intent", "read", "--force"],
    ["start"],
    ["start", "--intent", "whatever"],
    ["verify", "--phase", "before", "--intent", "change"],
    ["repair", "--force"],
    ["catalog", "--needs", "a"],
    ["selftest"],
    [],
  ];
  for (const words of others) await call(world, words);
  assert.deepEqual([world.releases.calls, world.asked.every(([name]) => name === "installed")], [[], true]);
});

test("the number of the installed copy is fetched too, once, as that copy may be from where work goes on", async () => {
  const world = createShellWorld();
  world.publish("1.0.0");
  assert.deepEqual(await heard(world), ["current", null, null, "1.0.0"]);
  assert.deepEqual(world.releases.calls, [newest, fetch("1.0.0")]);
  assert.deepEqual(world.asked.map(([name]) => name), ["1.0.0"]);
  await call(world);
  await call(world, FORCED);
  assert.deepEqual(world.releases.calls.slice(2), [newest], "and not a second time on the same day");
});

test("nothing goes back: neither to a version older than the installed, nor when the newest was withdrawn", async () => {
  const world = createShellWorld({ installed: "1.2.0" });
  world.publish("1.1.0");
  assert.deepEqual(await heard(world), ["current", null, null, "1.2.0+0123456789abcdef"]);
  assert.deepEqual(world.releases.calls, [newest]);

  const back = createShellWorld();
  await back.lay("1.0.5");
  back.publish("1.0.4");
  assert.deepEqual(await heard(back), ["current", null, null, "1.0.5"]);
  assert.deepEqual(await heard(back, FORCED), ["current", null, null, "1.0.5"]);
});

const SPOILED = {
  "a tag newer than what lies there": ["unmatched", (world) => world.releases.files.set("1.0.1", world.make("1.0.0"))],
  "a tag older than what lies there": ["unmatched", (world) => world.releases.files.set("1.0.1", world.make("9.0.0"))],
  "a tag that is no number": ["unmatched", (world) => (world.releases.number = "1.0.1-rc.1")],
  "a tag that leads elsewhere": ["unmatched", (world) => (world.releases.number = "../../1.0.1")],
  "signed by nobody": ["bad_signature", (world) => world.releases.files.get("1.0.1").delete("signed.json")],
  "signed by a stranger": ["bad_signature", (world) => world.publish("1.0.1", { key: freshKey() })],
  "a stranger's grant and key": ["bad_signature", (world) => {
    const [root, key] = [freshKey(), freshKey()];
    world.publish("1.0.1", { key, grant: grantBy(root, 9, [key]) });
  }],
  "one byte changed": ["bad_archive", (world) => world.releases.files.get("1.0.1").set("references/a.md", Buffer.from("b\n"))],
  "a file more": ["bad_archive", (world) => world.releases.files.get("1.0.1").set("extra.md", Buffer.from(""))],
  "a name that leads out": ["bad_archive", (world) => world.publish("1.0.1", { files: { "../../../out.mjs": "x" } })],
  "a name from the root": ["bad_archive", (world) => world.publish("1.0.1", { files: { "/etc/out": "x" } })],
  "two names that are one": ["bad_archive", (world) => world.publish("1.0.1", { files: { "References/a.md": "x" } })],
  "a name that is a device": ["bad_archive", (world) => world.publish("1.0.1", { files: { "scripts/aux.mjs": "x" } })],
  "a name with a stream": ["bad_archive", (world) => world.publish("1.0.1", { files: { "scripts/a:b": "x" } })],
  "nothing to run": ["bad_archive", (world) => world.publish("1.0.1", { says: { files: {} } })],
  "for another kind of shell": ["other_shell", (world) => world.publish("1.0.1", { says: { shell: 2 } })],
  "more than there may be": ["too_large", (world) => world.publish("1.0.1", { files: { "references/big.md": "x".repeat(8 * 1024 * 1024) } })],
  "one that does not run here": ["does_not_run", (world) => (world.works = false)],
  "an archive that cannot be opened": ["bad_archive", (world) => (world.releases.trouble = (call) => (call === newest ? null : "bad_archive"))],
};
for (const [name, [code, spoil]] of Object.entries(SPOILED)) {
  test(`what is published and may not be run: ${name}`, async () => {
    const world = createShellWorld();
    world.publish("1.0.1");
    spoil(world);
    assert.deepEqual(await heard(world), ["unavailable", code, null, INSTALLED]);
    assert.deepEqual([world.shelf.sets.size, code === "does_not_run" || world.tried.length === 0], [0, true], "nothing of it is laid down or tried");
    const before = world.releases.calls.length;
    await world.clock.sleep(11 * MINUTE);
    assert.deepEqual(await heard(world), ["unavailable", code, null, INSTALLED], "the day is told the same");
    assert.equal(world.releases.calls.length, before, "and does not ask again: it stays as it is until somebody publishes something");

    world.clock.set("2026-03-11T09:00:00");
    [world.works, world.releases.trouble] = [true, null];
    world.publish("1.0.2");
    assert.deepEqual(await heard(world), ["updated", null, "1.0.0", "1.0.2"]);
  });
}

test("trouble that passes is tried again after ten minutes, and the work goes on meanwhile", async () => {
  for (const code of ["offline", "timeout", "incomplete", "failed", "no_room"]) {
    const world = createShellWorld();
    world.publish("1.0.1");
    if (code === "no_room") world.shelf.putCode = code;
    else world.releases.trouble = code;
    assert.deepEqual(await heard(world), ["unavailable", code, null, INSTALLED]);
    const before = world.releases.calls.length;
    assert.deepEqual(await heard(world), ["unavailable", code, null, INSTALLED]);
    await world.clock.sleep(9 * MINUTE);
    await call(world);
    assert.equal(world.releases.calls.length, before, code);
    [world.releases.trouble, world.shelf.putCode] = [null, null];
    await world.clock.sleep(2 * MINUTE);
    assert.deepEqual(await heard(world), ["updated", null, "1.0.0", "1.0.1"], code);
  }
});

test("a tag whose file is not there yet is waited for, and not taken for a whole day's answer", async () => {
  const world = createShellWorld();
  world.publish("1.0.1");
  const files = world.releases.files.get("1.0.1");
  world.releases.files.clear();
  assert.deepEqual(await heard(world), ["unavailable", "incomplete", null, INSTALLED]);
  world.releases.files.set("1.0.1", files);
  await world.clock.sleep(10 * MINUTE + 1);
  assert.deepEqual(await heard(world), ["updated", null, "1.0.0", "1.0.1"]);
});

test("a sandbox that keeps the programs from being written: nothing is asked, and the next command with more rights does it", async () => {
  const world = createShellWorld();
  world.publish("1.0.1");
  world.records.writable = () => false;
  for (let i = 0; i < 2; i += 1) assert.deepEqual(await heard(world), ["unavailable", "denied", null, INSTALLED]);
  assert.deepEqual(world.releases.calls, []);
  world.records.writable = () => true;
  assert.deepEqual(await heard(world), ["updated", null, "1.0.0", "1.0.1"]);

  const shut = createShellWorld();
  shut.publish("1.0.1");
  shut.shelf.putCode = "denied";
  assert.deepEqual(await heard(shut), ["unavailable", "denied", null, INSTALLED]);
  shut.shelf.putCode = null;
  assert.deepEqual(await heard(shut), ["updated", null, "1.0.0", "1.0.1"]);
});

test("two sessions at once: one asks, the other goes on with what is here, and there is one set", async () => {
  const world = createShellWorld();
  world.publish("1.0.1");
  world.releases.ms = 2000;
  const both = await Promise.all([heard(world, CHANGE, 1), heard(world, CHANGE, 2)]);
  assert.deepEqual(both.map(([state]) => state).sort(), ["current", "updated"]);
  assert.deepEqual([world.releases.calls, world.shelf.sets.size], [[newest, fetch("1.0.1")], 1]);
  assert.deepEqual(await heard(world, CHANGE, 3), ["current", null, null, "1.0.1"]);
});

test("one that went wrong does not undo that another has asked today", async () => {
  const world = createShellWorld();
  world.publish("1.0.1");
  await call(world);
  for (const trouble of ["offline", "bad_archive"]) {
    world.releases.trouble = trouble;
    assert.deepEqual(await heard(world, FORCED), ["unavailable", trouble, null, "1.0.1"]);
    assert.deepEqual(await heard(world), ["current", null, null, "1.0.1"], trouble);
  }
  await world.clock.sleep(11 * MINUTE);
  const before = world.releases.calls.length;
  await call(world);
  assert.equal(world.releases.calls.length, before);
});

test("the network may take fifteen seconds in all, and the version is told until when the rest may ask", async () => {
  const world = createShellWorld();
  world.publish("1.0.1");
  world.releases.ms = 9000;
  const began = world.clock.now();
  assert.deepEqual(await heard(world), ["unavailable", "timeout", null, INSTALLED]);
  assert.equal(world.clock.now() - began, 15_000);
  assert.equal(world.asked[0][1].until, began + 90_000, "what was spent here is not added at the end");
});

test("whoever ends in the middle leaves nothing half done: the next one begins from the start", async () => {
  for (const moment of [newest, fetch("1.0.1"), "works"]) {
    const world = createShellWorld();
    world.publish("1.0.1");
    const dead = () => new Promise(() => {});
    const { newest: ask, fetch: get } = world.releases;
    if (moment === newest) world.releases.newest = dead;
    else if (moment === "works") world.works = dead;
    else world.releases.fetch = dead;
    serve({ ...world.as(1) }, CHANGE);
    await world.clock.sleep(1);
    assert.equal(world.shelf.sets.size, 0, moment);
    Object.assign(world.releases, { newest: ask, fetch: get });
    world.works = true;
    // While that one is alive it has the turn; the file lock itself is tested with processes that are not.
    assert.deepEqual(await heard(world, CHANGE, 2), ["current", null, null, INSTALLED], moment);
    await world.clock.sleep(46 * MINUTE);
    assert.deepEqual(await heard(world, CHANGE, 2), ["updated", null, "1.0.0", "1.0.1"], moment);
  }
});

test("a lost lock does no harm: the set of the other one stays, and each is told what it has", async () => {
  const world = createShellWorld();
  world.publish("1.0.1");
  let release;
  const waiting = new Promise((resolve) => (release = resolve));
  world.works = async () => (await waiting, true);
  const slow = heard(world, CHANGE, 1);
  await world.clock.sleep(1);
  await world.clock.sleep(46 * MINUTE);
  world.works = true;
  assert.deepEqual(await heard(world, CHANGE, 2), ["updated", null, "1.0.0", "1.0.1"]);
  const set = world.shelf.sets.get("1.0.1");
  release();
  assert.deepEqual((await slow)[3], "1.0.1");
  assert.equal(world.shelf.sets.get("1.0.1"), set);
});

test("a set of the right number that may not be run is fetched anew and stands in nobody's way", async () => {
  const world = createShellWorld();
  world.publish("1.0.1");
  await world.lay("1.0.1", { key: freshKey() });
  assert.deepEqual(await heard(world), ["updated", null, "1.0.0", "1.0.1"]);
  world.shelf.spoil("1.0.1");
  assert.deepEqual((await heard(world, FORCED)).slice(0, 2), ["updated", null]);
});

test("a clock that was turned back, and notes that say nothing: it is asked again and nobody is stuck", async () => {
  const world = createShellWorld();
  world.publish("1.0.1");
  await call(world);
  world.clock.set("2026-03-09T09:00:00");
  world.publish("1.0.2");
  assert.deepEqual(await heard(world), ["updated", null, "1.0.1", "1.0.2"]);

  for (const notes of ["nonsense", 7, [], { askedOn: 7, retryAt: "soon", grant: 3 }, { retryAt: Number.MAX_SAFE_INTEGER, trouble: "offline" }, { retryAt: -5 }, { askedOn: null, grant: { text: "{}", signature: "" } }]) {
    const odd = createShellWorld();
    odd.publish("1.0.1");
    odd.records.write("skill", notes);
    assert.deepEqual(await heard(odd), ["updated", null, "1.0.0", "1.0.1"], JSON.stringify(notes));
  }
});

test("a version that does nothing but fail can still be replaced: what brings the next one is no part of it", async () => {
  const world = createShellWorld();
  world.publish("1.0.1");
  world.runs.set("1.0.1", async () => {
    throw new Error("broken");
  });
  assert.deepEqual(await heard(world), ["unavailable", "does_not_run", null, INSTALLED], "what did not answer is no update");
  world.publish("1.0.2");
  world.clock.set("2026-03-11T09:00:00");
  const [state, , , version] = await heard(world);
  assert.deepEqual([state, version], ["updated", "1.0.2"]);
});

test("a new grant counts from the moment it was seen, also when what it came with is of no use here", async () => {
  const world = createShellWorld();
  await world.lay("1.0.5");
  const next = freshKey();
  // The old key got out. What brings the new grant does not even run on this machine.
  const grant = grantBy(world.root, 2, [next]);
  world.publish("1.0.6", { key: next, grant });
  world.works = false;
  assert.deepEqual(await heard(world), ["unavailable", "does_not_run", null, INSTALLED], "what the old key signed is run no more, also from the shelf");
  world.clock.set("2026-03-11T09:00:00");
  world.works = true;
  world.publish("1.0.7");
  assert.deepEqual(await heard(world), ["unavailable", "bad_signature", null, INSTALLED], "nor fetched, whatever its number");
  // The older grant along with it takes nothing back.
  world.publish("1.0.8", { key: next, grant: world.grant });
  assert.deepEqual(await heard(world, FORCED), ["updated", null, "1.0.0", "1.0.8"]);

  const lost = createShellWorld();
  await lost.lay("1.0.5");
  const [older, newer] = [lost.key, freshKey()];
  lost.publish("1.0.6", { key: newer, grant: grantBy(lost.root, 2, [older, newer]) });
  assert.deepEqual(await heard(lost), ["updated", null, "1.0.5", "1.0.6"]);
  assert.equal((await call(lost, ["--as", "1.0.5", "verify"])).code, "1.0.5 verify", "a key that was only lost has signed nothing wrong");

  const forged = createShellWorld();
  forged.publish("1.0.6", { grant: grantBy(forged.key, 9, [next]) });
  assert.deepEqual(await heard(forged), ["updated", null, "1.0.0", "1.0.6"], "a grant that the root has not signed is none, and the version is judged without it");
  assert.deepEqual(forged.records.list("grant-"), []);
});

test("a session that slept and writes down its day late gives no key back that another one has seen taken away", async () => {
  const world = createShellWorld();
  const next = freshKey();
  world.publish("1.0.6");
  const { write } = world.records;
  let slept = false;
  world.records.write = (name, value) => {
    // It has read all it needs and is about to write. Only now the other one hears of the new grant.
    if (name === "skill" && !slept) {
      slept = true;
      heed(world.deps, world.make("1.0.7", { key: next, grant: grantBy(world.root, 2, [next]) }));
    }
    write.call(world.records, name, value);
  };
  await heard(world);
  assert.deepEqual([slept, world.records.list("grant-")], [true, ["grant-2"]]);
  assert.equal(examine(world.deps, world.make("1.0.8")).code, "bad_signature", "the old key counts no more");
});

test("work that is open goes on with its version while newer ones come", async () => {
  const world = createShellWorld();
  await world.lay("1.0.1");
  const first = await call(world, [...CHANGE, "--no-update"]);
  assert.equal(first.skill.version, "1.0.1");
  world.publish("1.0.2");
  assert.equal((await call(world)).skill.version, "1.0.2");
  const { code, skill } = await call(world, ["--as", "1.0.1", "verify", "--phase", "before"]);
  assert.deepEqual([code, skill], ["1.0.1 verify", undefined]);
});
