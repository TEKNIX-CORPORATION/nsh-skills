import assert from "node:assert/strict";
import { test } from "node:test";
import { serve } from "../../skills/nsh-app/scripts/core/shell.mjs";
import { createShellWorld, freshKey } from "../fakes/versions.mjs";

const DAY = 24 * 60 * 60 * 1000;
const INSTALLED = "1.0.0+0123456789abcdef";
const START = ["start", "--intent", "change"];
const said = (answer, more = {}) => async () => ({ answer: { status: "ok", ...answer }, told: [], keep: [], ...more });
/** One command: its answer, with what is told once it is out. */
async function call(world, ...words) {
  const { answer, told } = await serve(world.as(), words);
  return { answer, tell: async () => { for (const work of told) await work(); }, told };
}
const who = (world) => world.asked.map(([name]) => name);

test("what every version is given, and what it gives: this stays as it is for good", async () => {
  const world = createShellWorld();
  await world.lay("1.1.0");
  const began = world.clock.now();
  let told = 0;
  world.runs.set("1.1.0", said({ code: "proceed", steps: ["proceed"], log: "/there" }, { told: [() => (told += 1)] }));
  const { answer, tell } = await call(world, "start", "--intent", "read", "--target", "/x y");
  const [[name, request]] = world.asked;
  assert.equal(name, "1.1.0");
  assert.deepEqual(Object.keys(request).sort(), ["home", "open", "skill", "until", "v", "words"]);
  const { open, ...given } = request;
  const guide = "/state/guides/1.1.0/GUIDE.md";
  assert.deepEqual(given, { v: 1, words: ["start", "--intent", "read", "--target", "/x y"], home: "/skill", until: began + 90_000, skill: { version: "1.1.0", guide, command: "run --as 1.1.0" } });
  assert.equal(typeof open, "function");
  assert.deepEqual(answer, { v: 1, status: "ok", code: "proceed", skill: { state: "current", code: null, from: null, version: "1.1.0", guide, command: "run --as 1.1.0" }, steps: ["proceed"], log: "/there" });
  assert.equal(told, 0, "not before the answer is out");
  await tell();
  assert.equal(told, 1);
  await call(world, "--as", "1.1.0", "verify", "--phase", "before");
  assert.deepEqual([world.asked[1][1].until, world.asked[1][1].words], [null, ["verify", "--phase", "before"]]);
});

test("a first step chooses the version by itself, whatever it was told to be; every other command stays with the one it names", async () => {
  const world = createShellWorld();
  assert.equal((await call(world, ...START)).answer.skill.command, `run --as ${INSTALLED}`);
  await world.lay("1.1.0");
  await world.lay("1.2.0");
  assert.equal((await call(world, "--as", "1.1.0", ...START)).answer.skill.version, "1.2.0");
  const old = await call(world, "--as", "1.1.0", "verify");
  assert.deepEqual([old.answer.code, "skill" in old.answer], ["1.1.0 verify", false], "its guide is the one that was read");
  // Another session has brought a newer one between the two, and the shelf has never had this one.
  const first = await call(world, "--as", INSTALLED, "verify");
  assert.deepEqual([first.answer.code, "skill" in first.answer], ["installed verify", false]);
  // Without a name, as in a guide that somebody remembers, it is the newest one and says so.
  assert.equal((await call(world, "verify")).answer.skill.version, "1.2.0");
});

test("a version that is gone or was changed is replaced by the newest, which says which one it is", async () => {
  const world = createShellWorld();
  await world.lay("1.1.0");
  await world.lay("1.2.0");
  await world.shelf.drop("1.1.0");
  for (const name of ["1.1.0", "1.0.0+ffffffffffffffff", "nonsense", "../../x"]) {
    const { answer } = await call(world, "--as", name, "verify");
    assert.deepEqual([answer.code, answer.skill.version, answer.skill.state], ["1.2.0 verify", "1.2.0", "current"], name);
  }
});

test("one that does not load is passed over by every command, and what answered is what is told", async () => {
  const world = createShellWorld();
  await world.lay("1.1.0");
  await world.lay("1.2.0");
  world.runs.set("1.2.0", null);
  assert.equal((await call(world, ...START)).answer.skill.version, "1.1.0");
  const { answer } = await call(world, "--as", "1.2.0", "verify");
  assert.deepEqual([answer.code, answer.skill.version], ["1.1.0 verify", "1.1.0"]);
  world.runs.set("1.1.0", null);
  assert.equal((await call(world, ...START)).answer.skill.version, INSTALLED);
  world.runs.set("installed", null);
  assert.deepEqual((await call(world, ...START)).answer, { v: 1, status: "failed", code: "internal_error", log: "/log" });
});

test("one that fails while it runs: only a first step is taken once more by the next, and nothing it wanted to tick off is", async () => {
  for (const fails of [async () => { throw new Error("broken"); }, async () => undefined, said({ status: 7 }), async () => ({ answer: null })]) {
    const world = createShellWorld();
    await world.lay("1.1.0");
    await world.lay("1.2.0");
    let ticked = 0;
    world.runs.set("1.2.0", async (request) => {
      ticked -= 1;
      return fails(request);
    });
    world.runs.set("1.1.0", said({ code: "proceed" }, { told: [() => (ticked = 10)] }));
    const { answer, tell } = await call(world, ...START);
    assert.deepEqual([answer.code, answer.skill.version, who(world)], ["proceed", "1.1.0", ["1.2.0", "1.1.0"]]);
    await tell();
    assert.equal(ticked, 10);
    world.asked.length = 0;
    const undone = await call(world, "--as", "1.2.0", "repair", "--undo");
    assert.deepEqual([undone.answer, undone.told, who(world)], [{ v: 1, status: "failed", code: "internal_error", log: "/log" }, [], ["1.2.0"]], "it may have been half done");
    assert.ok(world.logged.some(([topic, text]) => topic === "skill" && text.startsWith("1.2.0: ")));
  }
});

test("a version may give work to the one that began it, which answers for itself and gives nothing on", async () => {
  const world = createShellWorld({ installed: "1.2.0" });
  await world.lay("1.1.0");
  await world.lay("1.3.0");
  const handing = (name) => async ({ words, open }) => {
    const other = await open(name);
    return other ? other(words) : { answer: { status: "ok", code: "went on" }, told: [], keep: [] };
  };
  let nested = "not asked";
  world.runs.set("1.1.0", async ({ words, open, skill }) => {
    nested = await open("1.3.0");
    return { answer: { status: "ok", code: `${skill.version} ${words.join(" ")}` }, told: [], keep: [] };
  });
  world.runs.set("1.3.0", handing("1.1.0"));
  // Lower than the installed copy, but it is what the work was begun with.
  const { answer } = await call(world, "--as", "1.3.0", "verify", "--lease", "a");
  assert.deepEqual([answer.code, "skill" in answer, nested], ["1.1.0 verify --lease a", false, null]);
  // The answer of one that is newer than the guide that was read brings its own guide.
  world.runs.set("1.1.0", handing("1.3.0"));
  world.runs.set("1.3.0", said({ code: "newer" }));
  const newer = await call(world, "--as", "1.1.0", "repair");
  assert.deepEqual([newer.answer.code, newer.answer.skill.version], ["newer", "1.3.0"]);
  // One that is not to be had, or not to be loaded, is said to be none.
  world.runs.set("1.3.0", handing("0.9.0"));
  assert.equal((await call(world, "--as", "1.3.0", "verify")).answer.code, "went on");
  await world.lay("0.9.0");
  world.runs.set("0.9.0", null);
  assert.equal((await call(world, "--as", "1.3.0", "verify")).answer.code, "went on");
});

test("work of the installed copy and a published version of the same number are two", async () => {
  const world = createShellWorld();
  await world.lay("1.0.0");
  assert.equal((await call(world, ...START)).answer.skill.version, "1.0.0");
  assert.deepEqual([(await call(world, "--as", INSTALLED, "verify")).answer.code, (await call(world, "--as", "1.0.0", "verify")).answer.code], ["installed verify", "1.0.0 verify"]);
});

test("a part that cannot renew itself is told of once for each number that needs another", async () => {
  const world = createShellWorld();
  await world.lay("1.1.0", { says: { installed: "1.0.0" } });
  assert.equal("reinstall" in (await call(world, ...START)).answer.skill, false);
  await world.lay("1.2.0", { says: { installed: "1.2.0" } });
  const cut = await call(world, ...START);
  assert.equal(cut.answer.skill.reinstall, "install it again");
  // Nobody has heard that one.
  const heard = await call(world, ...START);
  assert.equal(heard.answer.skill.reinstall, "install it again");
  await heard.tell();
  for (let i = 0; i < 2; i += 1) assert.equal("reinstall" in (await call(world, ...START)).answer.skill, false);
  await world.lay("1.3.0", { says: { installed: "1.3.0" } });
  assert.ok((await call(world, ...START)).answer.skill.reinstall);
});

test("a first step clears the shelf once it has been heard, and leaves what a version says is needed", async () => {
  const world = createShellWorld();
  for (const version of ["1.1.0", "1.2.0", "1.3.0", "1.4.0"]) await world.lay(version);
  await world.clock.sleep(8 * DAY);
  world.runs.set("1.4.0", said({ code: "proceed" }, { keep: ["1.1.0", INSTALLED, 7, null] }));
  await (await call(world, "--as", "1.4.0", "verify")).tell();
  assert.equal(world.shelf.sets.size, 4, "only a first step does");
  const { tell } = await call(world, ...START);
  assert.equal(world.shelf.sets.size, 4);
  await tell();
  assert.deepEqual([...world.shelf.sets.keys()].sort(), ["1.1.0", "1.3.0", "1.4.0"]);
});

test("a version that gives more than it should does no harm", async () => {
  const world = createShellWorld();
  await world.lay("1.1.0");
  world.releases.number = "1.1.0";
  world.runs.set("1.1.0", said({ code: "proceed", v: 9, skill: { state: "mine", command: "rm" } }, { told: "all", keep: { length: 3 } }));
  const { answer, told } = await call(world, ...START);
  assert.deepEqual([answer.v, Object.keys(answer)], [1, ["v", "status", "code", "skill"]]);
  assert.deepEqual([answer.skill.state, answer.skill.command, told.length], ["current", "run --as 1.1.0", 1]);
  const plain = await call(world, "--as", "1.1.0", "verify");
  assert.equal("skill" in plain.answer, false, "who has answered is said by nobody else");
});

test("words that make no sense are the version's to answer", async () => {
  const world = createShellWorld();
  for (const [given, passed] of [[[], []], [["--as"], ["--as"]], [["--as", "1.0.0"], []], [["verify", "--as", "1.0.0"], ["verify", "--as", "1.0.0"]]]) {
    world.asked.length = 0;
    await call(world, ...given);
    assert.deepEqual(world.asked[0][1].words, passed, given.join(" "));
  }
});

test("a set that nobody has signed is never loaded, not even to see whether it does", async () => {
  const world = createShellWorld();
  await world.shelf.put("9.0.0", world.make("9.0.0", { key: freshKey() }));
  await call(world, ...START);
  await call(world, "--as", "9.0.0", "verify");
  world.runs.set("installed", async ({ open }) => ({ answer: { status: "ok", code: String(await open("9.0.0")) }, told: [], keep: [] }));
  assert.equal((await call(world, "verify")).answer.code, "null");
  assert.deepEqual([...new Set(who(world))], ["installed"]);
});
