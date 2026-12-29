import assert from "node:assert/strict";
import { test } from "node:test";
import { start } from "../../skills/nsh-app/scripts/core/start.mjs";
import { commitOf } from "../../skills/nsh-app/scripts/core/version.mjs";
import { createWorld } from "../fakes/world.mjs";

const OLD = "aaaaaaa";
const NEW = "bbbbbbb";
const NEWER = "ccccccc";
const DAY = 24 * 60 * 60 * 1000;
let jobs = 0;

/** A machine with 0.10.1 that is brought to 0.11.1, and a maker that has released both. */
function setUp(options = {}) {
  const world = createWorld({ ...options, toolchain: { ...options.toolchain, current: { version: "0.10.1", build: OLD, ...options.toolchain?.current } } });
  world.toolchain.published = { version: "0.11.1", build: NEW };
  world.maker.release("v0.10.1", OLD);
  world.maker.release("v0.11.1", NEW);
  world.ask = (intent = "change", extra = {}) => start(world.deps, { target: "/x", intent, force: false, job: `g${(jobs += 1)}`, until: world.clock.now() + 90_000, ...extra });
  world.later = (minutes) => world.clock.set(new Date(world.clock.now() + minutes * 60_000).toISOString());
  world.tries = () => world.maker.count("repository");
  return world;
}
const files = (id) => [`/state/guides/${id}/design/SKILL.md`, `/state/guides/${id}/tool/SKILL.md`];
const said = ({ guides }) => [guides.state, guides.code, guides.version, guides.skills.map(({ file }) => file)];

test("the guides are those of the toolchain that this very start brought in, and come before the work", async () => {
  const world = setUp();
  const { status, steps, toolchain, guides } = await world.ask();
  assert.deepEqual([status, steps, toolchain.version], ["ok", ["proceed"], "0.11.1"]);
  assert.deepEqual(guides, { state: "ready", code: null, version: "0.11.1", skills: [{ name: "design", file: files("0.11.1-bbbbbbb")[0] }, { name: "tool", file: files("0.11.1-bbbbbbb")[1] }] });
  assert.deepEqual(world.maker.calls, ["repository maker/tool", "tagged maker/tool v0.11.1", `folder maker/tool ${NEW.padEnd(40, "0")} guides`]);
});

test("once they are there nobody is asked, on the next day neither", async () => {
  const world = setUp();
  await world.ask();
  const { length } = world.maker.calls;
  assert.equal((await world.ask()).guides.state, "ready");
  world.later(24 * 60);
  const next = await world.ask("update");
  assert.deepEqual([next.update.state, next.guides.state, world.maker.calls.length], ["done", "ready", length]);
});

test("another build of the same version has guides of its own, under another path", async () => {
  const world = setUp({ toolchain: { current: { version: "0.11.1", build: "1111111-2026-03-09", channel: "nightly" } } });
  world.toolchain.published = { version: "0.11.1", build: "2222222-2026-03-10" };
  world.maker.release("nightly", "2222222", { "tool/SKILL.md": "today" });
  const { guides } = await world.ask();
  assert.deepEqual([guides.state, guides.skills], ["ready", [{ name: "tool", file: "/state/guides/0.11.1-2222222-2026-03-10/tool/SKILL.md" }]]);
  world.toolchain.published = { version: "0.11.1", build: "3333333-2026-03-11" };
  world.maker.release("nightly", "3333333", { "tool/SKILL.md": "tomorrow" });
  world.later(24 * 60);
  assert.equal((await world.ask()).guides.skills[0].file, "/state/guides/0.11.1-3333333-2026-03-11/tool/SKILL.md");
});

const WRONG = {
  "another repository under that name": [(world) => (world.maker.repo.id = 2), "moved"],
  "a tag that is on another commit": [(world) => world.maker.release("v0.11.1", "bbbbbb0"), "unmatched"],
  "no tag for it": [(world) => delete world.maker.repo.tags["v0.11.1"], "gone"],
  "a folder without the one that is needed": [(world) => world.maker.release("v0.11.1", NEW, { "design/SKILL.md": "d", "tool/readme.md": "x" }), "incomplete"],
  "an empty folder": [(world) => world.maker.release("v0.11.1", NEW, {}), "incomplete"],
  "a channel nobody knows": [(world) => (world.toolchain.current.channel = "constructor"), "unmatched"],
};
for (const [what, [change, code]] of Object.entries(WRONG)) {
  test(`${what}: nothing is taken, the work goes on, and it is not asked for again that day`, async () => {
    const world = setUp();
    change(world);
    const first = await world.ask();
    assert.deepEqual([first.status, first.steps, said(first)], ["ok", ["proceed"], ["missing", code, null, []]]);
    assert.equal(world.shelf.sets.size, 0);
    const { length } = world.maker.calls;
    world.later(23 * 60);
    assert.deepEqual(said(await world.ask()), ["missing", code, null, []]);
    assert.equal(world.maker.calls.length, length);
    world.later(61);
    await world.ask();
    if (code !== "unmatched" || length > 0) assert.ok(world.maker.calls.length > length);
  });
}

test("a build that says too little of where it comes from is matched with nothing", async () => {
  for (const [build, commit] of [["b", null], ["bbbbbb", null], ["unknown", null], ["bbbbbbg", null], ["BBBBBBB", null], ["", null], [undefined, null], ["bbbbbbb", "bbbbbbb"], ["bbbbbbb-2026-03-10", "bbbbbbb"], ["b".repeat(40), "b".repeat(40)], ["b".repeat(41), null]]) assert.equal(commitOf(build), commit, String(build));
  const world = setUp();
  world.toolchain.published = { version: "0.11.1", build: "b" };
  assert.equal((await world.ask()).guides.code, "unmatched");
  assert.deepEqual(world.maker.calls, []);
});

test("nobody outside is asked for anything but a number, whatever was written down for it", async () => {
  for (const version of ["0.10.1-my-secret-app", "my-secret-app", "../0.10.1", "0.10", "", 7, null]) {
    const world = setUp({ toolchain: { published: null } });
    world.toolchain.current = { ...world.toolchain.current, version, build: "aaaaaaa" };
    world.toolchain.published = null;
    await world.ask("read").catch(() => {});
    await world.ask("change", { force: false }).catch(() => {});
    assert.deepEqual(world.maker.calls.filter((call) => /secret|\.\./.test(JSON.stringify(call))), [], String(version));
  }
});

test("only the one that is needed has to be there; what else there is, is named", async () => {
  const world = setUp();
  world.maker.release("v0.11.1", NEW, { "tool/SKILL.md": "x", "tool/references/SKILL.md": "x", "SKILL.md": "x", "More Words/SKILL.md": "x", "extra-1/SKILL.md": "x", "none/readme.md": "x" });
  assert.deepEqual((await world.ask()).guides.skills.map(({ name }) => name), ["extra-1", "tool"]);
});

for (const [code, minutes] of [["offline", 10], ["failed", 10], ["rate_limited", 60]]) {
  test(`after ${code} the next try waits ${minutes} minutes, unless somebody asks for it`, async () => {
    const world = setUp();
    world.maker.trouble = { folder: { all: code } };
    const first = await world.ask();
    assert.deepEqual([first.status, first.steps, first.guides.code], ["ok", ["proceed"], code]);
    world.later(minutes - 1);
    assert.deepEqual([(await world.ask()).guides.code, world.tries()], [code, 1]);
    assert.deepEqual([(await world.ask("change", { force: true })).guides.code, world.tries()], [code, 2]);
    assert.deepEqual([(await world.ask("update")).guides.code, world.tries()], [code, 3]);
    world.later(minutes + 1);
    world.maker.trouble = {};
    assert.deepEqual([(await world.ask()).guides.state, world.tries()], ["ready", 4]);
  });
}

test("where it is said when it may be asked again, it is asked a minute after that, and never later than usual", async () => {
  const after = async (until) => {
    const world = setUp();
    const { repository } = world.maker;
    let refused = false;
    world.maker.repository = async (...asked) => (refused ? repository(...asked) : ((refused = true), { ok: false, code: "rate_limited", until: world.clock.now() + until * 60_000 }));
    assert.equal((await world.ask()).guides.code, "rate_limited");
    for (let minute = 1; minute <= 61; minute += 1) {
      world.later(1);
      if ((await world.ask()).guides.state === "ready") return minute;
    }
    return null;
  };
  assert.deepEqual([await after(5), await after(-10), await after(600)], [6, 1, 60]);
});

test("trouble with one build does not hold up another, nor does a clock that was ahead", async () => {
  const world = setUp({ now: "2036-01-01T10:00:00" });
  world.maker.trouble = { tagged: { 1: "gone" } };
  assert.equal((await world.ask()).guides.code, "gone");
  world.toolchain.published = { version: "0.11.2", build: NEWER };
  world.maker.release("v0.11.2", NEWER);
  world.later(16 * 60);
  assert.equal((await world.ask()).guides.version, "0.11.2", "the next day, and less than one after the trouble");

  const ahead = setUp({ now: "2036-01-01T10:00:00" });
  ahead.maker.trouble = { tagged: { 1: "gone" } };
  await ahead.ask();
  ahead.clock.set("2026-03-10T10:00:00");
  assert.equal((await ahead.ask()).guides.state, "ready");
});

test("reading fetches nothing, and names what is there", async () => {
  const world = setUp();
  assert.deepEqual(said(await world.ask("read", { force: true })), ["missing", "not_fetched", null, []]);
  assert.deepEqual([world.maker.calls, world.shelf.sets.size, [...world.store.files.keys()]], [[], 0, ["offered-workappa"]]);
  await world.ask();
  assert.deepEqual(said(await world.ask("read")), ["ready", null, "0.11.1", files("0.11.1-bbbbbbb")]);
});

test("where no work follows, nothing is fetched", async () => {
  const none = setUp();
  none.app = { kind: "none", root: null, range: null, rangeInvalid: false };
  assert.deepEqual([(await none.ask()).guides.code, none.maker.calls], ["not_fetched", []]);
  none.below = ["/work/app-a", "/work/app-b"];
  assert.deepEqual([(await none.ask()).guides.code, none.maker.calls], ["not_fetched", []]);
  assert.equal((await none.ask("create")).guides.state, "ready", "a new app needs them");
  const bare = setUp({ toolchain: { can: { install: false } } });
  bare.toolchain.current = null;
  const told = await bare.ask();
  assert.deepEqual([told.steps, told.guides.code, bare.maker.calls], [["report_missing_toolchain"], "not_fetched", []]);
});

test("asked to leave the toolchain alone, the guides are those of the one that is there", async () => {
  const world = setUp();
  assert.deepEqual(said(await world.ask("change", { still: true })), ["ready", null, "0.10.1", files("0.10.1-aaaaaaa")]);
});

test("switched off, nobody looks, not even for what is there", async () => {
  const world = setUp();
  await world.ask();
  world.store.write("settings", { guides: false });
  assert.deepEqual((await world.ask("update")).guides, { state: "off", code: null, version: null, skills: [] });
});

test("an app that went back to an older build gets the guides of that one, for work and for answers", async () => {
  const world = setUp();
  await world.ask();
  const [kept] = world.store.read("update").kept;
  assert.equal(kept.id, "0.10.1-aaaaaaa");
  world.store.write("app-workappa", { fallback: { path: kept.path, id: kept.id, version: kept.version, failedOn: "0.11.1-bbbbbbb", pins: "p1", day: "2026-03-10" } });
  assert.deepEqual((await world.ask("read")).guides.code, "not_fetched");
  for (const [intent, step] of [["change", "use_fallback"], ["read", "read_only"]]) {
    const { steps, toolchain, guides } = await world.ask(intent);
    assert.deepEqual([steps[0], toolchain.path, toolchain.version, guides.version, guides.skills[1].file], [step, kept.path, "0.10.1", "0.10.1", files("0.10.1-aaaaaaa")[1]]);
  }
  assert.equal((await world.ask("update")).guides.version, "0.11.1", "an update is about the current one");
});

test("an older build of which nothing is known any more has only what is there already", async () => {
  const world = setUp();
  await world.ask("change", { still: true });
  await world.ask();
  world.store.write("app-workappa", { fallback: { path: "/kept/x/bin/tool", id: "0.10.1-aaaaaaa", version: "0.10.1", failedOn: "0.11.1-bbbbbbb", pins: "p1", day: "2026-03-10" } });
  assert.deepEqual(said(await world.ask()), ["ready", null, "0.10.1", files("0.10.1-aaaaaaa")]);
  world.shelf.sets.delete("0.10.1-aaaaaaa");
  assert.deepEqual(said(await world.ask()), ["missing", "unmatched", null, []]);
});

test("while the toolchain is being replaced, nothing is fetched for either", async () => {
  const world = setUp();
  world.toolchain.upgradeMs = 5 * 60_000;
  const { update, guides } = await world.ask();
  assert.deepEqual([update.state, guides.code, world.maker.calls], ["running", "not_fetched", []]);
  await world.settle();
  assert.deepEqual(said(await world.ask()), ["ready", null, "0.11.1", files("0.11.1-bbbbbbb")]);

  // This session's own part of the day is done, and another one has asked for more.
  const other = setUp();
  other.toolchain.published = null;
  other.maker.trouble = { repository: { 1: "offline" } };
  await other.ask();
  other.later(11);
  other.toolchain.upgradeMs = 60_000;
  const forced = other.ask("update");
  await other.clock.sleep(1000);
  const meanwhile = await other.ask();
  assert.deepEqual([meanwhile.update.state, meanwhile.guides.code], ["current", "not_fetched"]);
  assert.equal((await forced).guides.state, "ready");
});

test("an update that is done gives its lock back a moment later; one that keeps it is another one", async () => {
  for (const [ms, state] of [[200, "ready"], [60_000, "missing"]]) {
    const world = setUp();
    let since = null;
    world.deps.updating = () => world.clock.now() - (since ??= world.clock.now()) < ms;
    const { update, guides } = await world.ask();
    assert.deepEqual([update.state, guides.state], ["done", state]);
  }
});

test("an app that another session sends back to an older build during the fetch gets that one's guides", async () => {
  const world = setUp();
  await world.ask("change", { still: true });
  world.maker.during = async () => {
    const [kept] = world.store.read("update").kept;
    world.store.write("app-workappa", { fallback: { path: kept.path, id: kept.id, version: kept.version, failedOn: "0.11.1-bbbbbbb", pins: "p1", day: "2026-03-10" } });
  };
  const { steps, toolchain, guides } = await world.ask();
  assert.deepEqual([steps[0], toolchain.version, guides.state, guides.version], ["use_fallback", "0.10.1", "ready", "0.10.1"]);
});

test("an app that is edited while something is waited for is judged as it is afterwards", async () => {
  const world = setUp();
  world.maker.during = async () => void (world.app.range = ">=0.12");
  const told = await world.ask();
  assert.deepEqual([told.steps, told.app.range, told.app.fits, told.guides.state], [["repair", "proceed"], ">=0.12", false, "ready"]);

  const other = setUp();
  other.store.write("settings", { guides: false });
  const { upgrade } = other.toolchain;
  other.toolchain.upgrade = async (...given) => {
    other.app.range = ">=0.12";
    return upgrade(...given);
  };
  assert.deepEqual((await other.ask()).steps, ["repair", "proceed"]);
});

test("a repair that ends elsewhere while an app is looked at: the answer is about one and the same note", async () => {
  const world = setUp();
  await world.ask("change", { still: true });
  await world.ask();
  const [kept] = world.store.read("update").kept;
  const { pins } = world.deps.apps;
  for (const [intent, step] of [["read", "read_only"], ["change", "report_unfit"]]) {
    world.store.write("app-workappa", { unfit: { failedOn: "0.11.1-bbbbbbb", pins: "p1", day: "2026-03-10" } });
    world.deps.apps.pins = async (root) => {
      world.store.write("app-workappa", { fallback: { path: kept.path, id: kept.id, version: kept.version, failedOn: "0.11.1-bbbbbbb", pins: "p1", day: "2026-03-10" } });
      return pins(root);
    };
    const { steps, toolchain, guides } = await world.ask(intent);
    assert.deepEqual([steps[0], toolchain.version, guides.version], [step, "0.11.1", "0.11.1"]);
  }
});

test("the day after, an app on an older build is still answered about that one, until work begins", async () => {
  const world = setUp({ toolchain: { current: { channel: "nightly" } } });
  world.maker.release("nightly", OLD);
  await world.ask("change", { still: true });
  await world.ask();
  const [kept] = world.store.read("update").kept;
  world.toolchain.current.channel = "stable";
  world.store.write("app-workappa", { fallback: { path: kept.path, id: kept.id, version: kept.version, failedOn: "0.11.1-bbbbbbb", pins: "p1", day: "2026-03-10" } });
  world.later(24 * 60);
  world.pins = "p2";
  const read = await world.ask("read");
  assert.deepEqual([read.toolchain, read.guides.version], [{ path: kept.path, version: "0.10.1", channel: "nightly" }, "0.10.1"]);
  const work = await world.ask();
  assert.deepEqual([work.steps[0], work.toolchain.version, work.toolchain.channel, work.guides.version], ["repair", "0.11.1", "stable", "0.11.1"]);
});

test("trouble with one build is remembered beside trouble with another", async () => {
  const world = setUp();
  world.maker.trouble = { tagged: { all: "offline" } };
  await world.ask();
  world.toolchain.current = { ...world.toolchain.current, version: "0.10.1", build: OLD };
  await world.ask();
  world.toolchain.current = { ...world.toolchain.current, version: "0.11.1", build: NEW };
  await world.ask();
  assert.equal(world.tries(), 2);
  assert.deepEqual(Object.keys(world.store.read("guides").troubles), ["0.11.1-bbbbbbb", "0.10.1-aaaaaaa"]);
  world.later(11);
  world.maker.trouble = {};
  await world.ask();
  world.toolchain.current = { ...world.toolchain.current, version: "0.12.0", build: "b" };
  await world.ask();
  assert.deepEqual(Object.keys(world.store.read("guides").troubles), ["0.12.0-b"], "what is over is forgotten");
});

test("damaged notes on older builds do not keep the first step from being told", async () => {
  const world = setUp();
  await world.ask();
  world.store.write("update", { ...world.store.read("update"), kept: [null, 7, { id: 3 }] });
  world.store.write("guides", { troubles: { "0.11.1-bbbbbbb": null, x: 4 } });
  world.store.write("app-workappa", { fallback: { path: "/kept/x/bin/tool", id: "0.10.1-aaaaaaa", version: "0.10.1", failedOn: "0.11.1-bbbbbbb", pins: "p1", day: "2026-03-10" } });
  assert.deepEqual([(await world.ask()).steps[0], (await world.ask("read")).steps[0]], ["use_fallback", "read_only"]);
  world.store.remove("app-workappa");
  world.shelf.sets.clear();
  assert.equal((await world.ask()).guides.state, "ready", "nor from being fetched");
});

test("a toolchain that is replaced during the fetch: the answer is about the one that is there now", async () => {
  const world = setUp();
  world.app.range = ">=0.10, <0.12";
  world.maker.during = async () => {
    world.maker.during = null;
    world.toolchain.current = { ...world.toolchain.current, version: "0.12.0", build: NEWER };
  };
  const { steps, toolchain, guides } = await world.ask();
  assert.deepEqual([steps, toolchain.version, guides.state, guides.code], [["repair", "proceed"], "0.12.0", "missing", "not_fetched"]);
  assert.equal(world.tries(), 1);
  assert.deepEqual([...world.shelf.sets.keys()], ["0.11.1-bbbbbbb"], "what was fetched is kept under the name of its own build");
});

test("a start is over in time, whatever took long in it", async () => {
  const world = setUp();
  world.toolchain.upgradeMs = 65_000;
  world.maker.folder = async (_name, _commit, _place, { within }) => {
    await world.clock.sleep(within);
    return { ok: false, code: "offline" };
  };
  const { locate } = world.toolchain;
  let after = false;
  world.toolchain.locate = async () => {
    if (after) await world.clock.sleep(8_000);
    return locate();
  };
  const { tagged } = world.maker;
  world.maker.tagged = async (...given) => {
    after = true;
    return tagged(...given);
  };
  const began = world.clock.now();
  const told = await world.ask();
  const took = world.clock.now() - began;
  assert.deepEqual([told.steps, told.guides.code], [["proceed"], "offline"]);
  assert.ok(took > 88_000 && took <= 100_000, `${took} ms`);

  // One that takes longer is not waited for to its end, so that there is time to answer.
  const slow = setUp();
  slow.toolchain.upgradeMs = 5 * 60_000;
  const [before, still] = [slow.clock.now(), await slow.ask()];
  assert.deepEqual([still.update.state, still.guides.code], ["running", "not_fetched"]);
  assert.ok(slow.clock.now() - before <= 71_000, `${slow.clock.now() - before} ms`);

  // So little is left that it is not even begun.
  const late = setUp();
  late.store.write("update", { sequence: 1, doneOn: late.clock.day() });
  const { update, guides } = await late.ask("change", { until: late.clock.now() + 2_500 });
  assert.deepEqual([update.state, guides.code, late.maker.calls], ["current", "not_fetched", []]);
});

test("each question to the maker gets only what is left of the time", async () => {
  const world = setUp();
  const left = {};
  for (const kind of ["repository", "tagged", "folder"]) {
    const ask = world.maker[kind];
    world.maker[kind] = async (...given) => {
      left[kind] = given.at(-1).within;
      await world.clock.sleep(5_000);
      return ask(...given.slice(0, -1));
    };
  }
  assert.equal((await world.ask()).guides.state, "ready");
  assert.deepEqual([left.repository, left.tagged], [20_000, 20_000]);
  assert.ok(left.folder <= 15_000 && left.folder > 14_000, `${left.folder}`);
});

test("eight sessions at once: every one has its answer, and there is one set", async () => {
  const world = setUp();
  const all = await Promise.all(Array.from({ length: 8 }, () => world.ask()));
  assert.deepEqual(all.map(said), Array(8).fill(["ready", null, "0.11.1", files("0.11.1-bbbbbbb")]));
  assert.deepEqual([...world.shelf.sets.keys()], ["0.11.1-bbbbbbb"]);
});

test("a set that was damaged is fetched anew, and is not shown to a reader", async () => {
  const world = setUp();
  await world.ask();
  world.shelf.spoil("0.11.1-bbbbbbb");
  assert.equal((await world.ask("read")).guides.code, "not_fetched");
  assert.deepEqual([(await world.ask()).guides.state, world.tries()], ["ready", 2]);
});

test("a set goes when nobody was sent to it for thirty days, and only then", async () => {
  const world = setUp();
  await world.ask("change", { still: true });
  await world.ask();
  const ids = () => [...world.shelf.sets.keys()];
  assert.deepEqual(ids(), ["0.10.1-aaaaaaa", "0.11.1-bbbbbbb"]);
  world.later(29 * 24 * 60);
  await world.ask();
  assert.deepEqual(ids(), ["0.10.1-aaaaaaa", "0.11.1-bbbbbbb"]);
  world.later(2 * 24 * 60);
  await world.ask("read");
  assert.equal(ids().length, 2, "who only reads takes nothing away");
  await world.ask();
  assert.deepEqual(ids(), ["0.11.1-bbbbbbb"], "the one that was used two days ago is much older than thirty days, and stays");
});

test("a set that somebody only reads with is in use as well", async () => {
  const world = setUp();
  await world.ask("change", { still: true });
  world.later(29 * 24 * 60);
  const { file } = (await world.ask("read")).guides.skills[0];
  world.later(2 * 24 * 60);
  await world.ask();
  assert.deepEqual([...world.shelf.sets.keys()], ["0.10.1-aaaaaaa", "0.11.1-bbbbbbb"], file);

  await world.settle();
  world.shelf.used = async () => { throw new Error("read-only"); };
  world.store.broken = true;
  assert.equal((await world.ask("read")).guides.state, "ready", "where nothing can be written it is read all the same");
});

const TROUBLE = {
  "a state that cannot be written": [(world) => (world.store.broken = true), "state_unwritable"],
  "a full disk": [(world) => (world.shelf.putCode = "no_room"), "no_room"],
  "no word on where they are": [(world) => (world.deps.guides.source = () => JSON.parse("")), "failed"],
  "a maker that throws": [(world) => (world.maker.repository = async () => { throw new Error("odd"); }), "failed"],
  "a shelf that throws": [(world) => (world.shelf.look = async () => { throw new Error("odd"); }), "failed"],
};
for (const [what, [change, code]] of Object.entries(TROUBLE)) {
  test(`${what}: the first step is told all the same`, async () => {
    const world = setUp();
    change(world);
    const { steps, toolchain, guides } = await world.ask();
    assert.deepEqual([steps, typeof toolchain.path, guides], [["proceed"], "string", { state: "missing", code, version: null, skills: [] }]);
  });
}

test("trouble with clearing away does not spoil what was fetched", async () => {
  const world = setUp();
  world.shelf.clear = async () => { throw new Error("odd"); };
  assert.equal((await world.ask()).guides.state, "ready");
});
