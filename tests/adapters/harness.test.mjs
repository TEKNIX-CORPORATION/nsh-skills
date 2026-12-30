import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import * as nodeModule from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, test } from "node:test";
import { pathToFileURL } from "node:url";

/** What stands in for the toolchain's test module, with an app that is only a list of trees. */

const box = mkdtempSync(path.join(tmpdir(), "nsh harness "));
after(() => rmSync(box, { recursive: true, force: true }));
const skip = nodeModule.stripTypeScriptTypes ? false : "this Node cannot read TypeScript";
const RUN = { mark: "", size: 0, test: 0, width: 900, height: 600, text: 1, safe: null, as: "macos", names: ["macos", "linux"], again: false, beside: "/app/tests" };
let count = 0;

const declared = (kind, calls) => (...words) => calls.push([kind, ...words]);
const grouped = (kind, calls) => (name, body) => {
  calls.push([`group ${kind}`, name]);
  body();
};

/** Opens a pretended app through the harness: `calls` is what reached it, `said` what the harness told. */
async function opened(run = {}, options = {}, parts = null, { controls = [], opens = (app) => app, ...change } = {}) {
  const said = [];
  const calls = [];
  let width = 0;
  const step = (name) => (...words) => {
    calls.push([name, ...words]);
    width += 1;
    return Promise.resolve(name);
  };
  const app = {
    workCounts: () => ({ commits: width }),
    layoutTree: () => parts ?? [{ type: "view", frame: { x: 0, y: 0, width, height: 1 } }],
    texts: () => [],
    press: step("press"),
    setReservedRegions: step("setReservedRegions"),
    count: (role) => controls.filter(([own]) => role === `role:${own}`).length,
    layout: (asked) => {
      const [, role, at] = /^role:(\w+) >> nth=(\d+)$/.exec(asked);
      return controls.filter(([own]) => own === role)[at][1];
    },
    clock: { runFor: step("runFor") },
    ...change,
    setViewport: step("setViewport"),
    keyboard: null,
    window: (id) => ({ pressClose: step(`close ${id}`), state: () => "open" }),
  };
  const name = `harness-${(count += 1)}`;
  const tests = declared("test", calls);
  globalThis[name] = { say: (line) => said.push(JSON.parse(line)), open: async (...words) => (calls.push(["open", ...words]), opens(app)), run: Object.assign(tests, { only: declared("only", calls), fails: declared("fails", calls), skip: declared("skip", calls), todo: declared("todo", calls) }), group: Object.assign(grouped("describe", calls), { skip: grouped("skip", calls), only: grouped("only", calls) }), afterEvery: (body) => calls.push(["afterAll", body]), beforeEvery: declared("beforeAll", calls), beforeOne: declared("beforeEach", calls), afterOne: declared("afterEach", calls) };
  const text = readFileSync(new URL("../../skills/nsh-app/scripts/adapters/local-fit/harness.ts", import.meta.url), "utf8")
    .replace(/^import .*;\nexport \* .*;$/m, `const { open: openApp, run, group, afterEvery, beforeEvery, beforeOne, afterOne } = globalThis[${JSON.stringify(name)}];`)
    .replace("__RUN__", () => JSON.stringify({ ...RUN, ...run }))
    .replace("console.log(", `globalThis[${JSON.stringify(name)}].say(`);
  const file = path.join(box, `${name}.mjs`);
  writeFileSync(file, nodeModule.stripTypeScriptTypes(text));
  const module = await import(pathToFileURL(file));
  return { app: options === null ? null : await module.open("../App.tsx", options), calls, said, module };
}
const steps = (said) => said.filter((line) => line.tree).map(({ step, at }) => (at ? `${step} at ${at}` : step));

test("harness: every step is seen, also those of the clock and of a window", { skip }, async () => {
  const { app, said, calls } = await opened();
  assert.equal(await app.press("id:a"), "press");
  await app.clock.runFor(200);
  await app.window("main").pressClose();
  assert.deepEqual([app.window("main").state(), app.keyboard], ["open", null]);
  assert.deepEqual(steps(said), ["open", "press id:a", "clock.runFor", "window.pressClose"]);
  assert.deepEqual(calls[0], ["open", "/app/tests/../App.tsx", { platform: "macos", width: 900, height: 600, fontScale: 1 }]);
});

test("harness: a size that the test gives is told of, and given only where the run is there for it", { skip }, async () => {
  const usual = await opened();
  await usual.app.setViewport(400, 300);
  await usual.app.press("id:menu");
  assert.deepEqual([usual.said.filter((line) => line.resized).length, steps(usual.said), usual.calls.map(([name]) => name)], [1, ["open", "press id:menu"], ["open", "press"]]);
  const again = await opened({ again: true });
  await again.app.press("id:early");
  await again.app.setViewport(400, 300);
  await again.app.press("id:menu");
  assert.deepEqual([again.said.some((line) => line.resized), steps(again.said)], [false, ["setViewport at 400,300", "press id:menu at 400,300"]]);
});

test("harness: the real network is never asked for, and what a test answers itself is", { skip }, async () => {
  const live = await opened({}, { network: "live", colorScheme: "dark" });
  assert.deepEqual([live.calls[0][2].network, live.calls[0][2].colorScheme], [undefined, "dark"]);
  const other = await opened({}, { network: "live", platform: "ios" });
  assert.deepEqual([other.calls[0][2], other.said], [{ platform: "ios" }, [{ size: 0, test: 0, other: true }]]);
  assert.deepEqual((await opened({ again: true }, { platform: "ios" })).said, [], "counted once");
  const routes = { "GET /a": { body: "b" } };
  assert.equal((await opened({}, { network: routes })).calls[0][2].network, routes);
});

test("harness: a test without an end is cut off, and that is said once", { skip }, async () => {
  const { app, said } = await opened();
  for (let at = 0; at < 2005; at += 1) await app.press("id:a");
  assert.deepEqual([said.filter((line) => line.tree).length, said.filter((line) => line.cut).length], [2000, 1]);
});

test("harness: what is hidden and what is cut off is said of each part", { skip }, async () => {
  const frame = { x: 0, y: 0, width: 5, height: 5 };
  const { said } = await opened({}, {}, [{ type: "view", frame, hidden: true, clipped: false }, { type: "view", frame, hidden: false, clipped: true, children: [{ type: "text", frame, hidden: true, clipped: true }] }]);
  const flags = ([, , , , , , flag, children]) => [flag, ...children.map(flags)];
  assert.deepEqual(said.find((line) => line.tree).tree.map(flags), [[1], [2, [3]]]);
});

const FOLD = [{ kind: "division", bounds: { origin: { x: 460, y: 0 }, size: { width: 31, height: 669 } } }];

test("harness: a fold comes from the size and not from the test, unless the test has given the window its own size", { skip }, async () => {
  const given = (calls) => calls[0][2].reservedRegions;
  assert.deepEqual(given((await opened({ regions: FOLD })).calls), FOLD);
  assert.deepEqual(given((await opened({ regions: FOLD }, { reservedRegions: [] })).calls), FOLD);
  const flat = await opened({ regions: null }, { reservedRegions: FOLD });
  assert.deepEqual(given(flat.calls), [], "the test has another size in mind");
  await flat.app.setReservedRegions(FOLD);
  assert.deepEqual([flat.calls.length, steps(flat.said)], [1, ["open"]], "nor later");
  assert.equal("reservedRegions" in (await opened()).calls[0][2], false, "a toolchain that knows of none is not asked for one");
  const again = await opened({ again: true }, { reservedRegions: FOLD });
  await again.app.setViewport(951, 669);
  await again.app.setReservedRegions([]);
  assert.deepEqual([given(again.calls), again.calls.map(([name]) => name), steps(again.said)], [FOLD, ["open", "setViewport", "setReservedRegions"], ["setViewport at 951,669", "setReservedRegions at 951,669"]]);
});

test("harness: where something can be pressed is told where a device keeps something of the screen, also of two with the same name, and nowhere else", { skip }, async () => {
  const frame = (x, more = {}) => ({ x, y: 0, width: 44.04, height: 44, hidden: false, clipped: false, ...more });
  const controls = [["button", frame(1)], ["button", frame(456)], ["tab", frame(3)], ["button", frame(9, { hidden: true })], ["header", frame(5)]];
  for (const kept of [{ regions: FOLD }, { safe: { top: 59, bottom: 34, left: 0, right: 0 } }]) {
    const { said } = await opened(kept, {}, null, { controls });
    assert.deepEqual(said[0].controls, [[1, 0, 44, 44], [456, 0, 44, 44], [3, 0, 44, 44]]);
  }
  assert.equal("controls" in (await opened({}, {}, null, { controls })).said[0], false);
  for (const kept of [{ regions: FOLD }, { safe: { top: 59 } }]) {
    const again = await opened({ ...kept, again: true }, {}, null, { controls });
    await again.app.setViewport(500, 400);
    assert.equal("controls" in again.said[0], false, "nobody knows what a window of that size keeps");
  }
});

test("harness: a toolchain without folds shows nothing at such a size, and the test goes on", { skip }, async () => {
  const none = { setReservedRegions: undefined };
  const folded = await opened({ regions: FOLD }, {}, null, none);
  assert.equal(await folded.app.press("id:a"), "press");
  assert.deepEqual(folded.said, []);
  assert.deepEqual(steps((await opened({}, {}, null, none)).said), ["open"], "the other sizes are measured");
});

test("harness: something that can be pressed from now on is seen, though the picture is the same", { skip }, async () => {
  const controls = [];
  const parts = [{ type: "view", frame: { x: 456, y: 0, width: 44, height: 44 } }];
  const { app, said } = await opened({ regions: FOLD }, {}, parts, { controls });
  await app.press("id:a");
  controls.push(["button", { x: 456, y: 0, width: 44, height: 44, hidden: false }]);
  await app.press("id:b");
  assert.deepEqual(said.map(({ step, controls: seen }) => [step, seen.length]), [["open", 0], ["press id:a", 1]], "before the next step, as it may have come by itself");
});

test("harness: a run for the sizes a test gives has the test's fold, also where it goes on from a size with one, and any toolchain can do it", { skip }, async () => {
  const own = [{ ...FOLD[0], kind: "occlusion" }];
  const given = async (options, change) => (await opened({ regions: FOLD, again: true }, options, null, change)).calls[0][2];
  assert.deepEqual((await given({ reservedRegions: own })).reservedRegions, own);
  assert.equal("reservedRegions" in (await given({})), false);
  const old = await opened({ regions: FOLD, again: true }, {}, null, { setReservedRegions: undefined });
  await old.app.setViewport(500, 400);
  assert.deepEqual(steps(old.said), ["setViewport at 500,400"]);
});

const MOTION = { motion: true, regions: FOLD, test: 7 };
/** What was told, without what is the same in each line. */
const heard = (said) => said.splice(0).map(({ size, test: at, ...rest }) => rest);
/** The same without how often was drawn, and without what turned out to be no step. */
const words = (said) => {
  const all = heard(said).filter((line) => !line.since);
  return all.filter((line, at) => !line.asked && !all[at + 1]?.asked).map(({ drew, ...rest }) => rest);
};
const bodyOf = (calls, kind, at = 0) => calls.filter(([own]) => own === kind)[at].find((word) => typeof word === "function");

test("harness: a run that is there to see what moves opens the app as it is for most, and tells of each step before and after it", { skip }, async () => {
  const { app, calls, said } = await opened(MOTION, { reducedMotion: false, width: 300, height: 200, network: "live", colorScheme: "dark" }, null, { waitFor: () => Promise.reject(new Error("not there")) });
  await app.press("id:a");
  await app.setViewport(400, 300);
  assert.deepEqual(app.texts(), []);
  await app.clock.runFor(200);
  await assert.rejects(app.waitFor("text:x"), /not there/);
  assert.throws(() => app.layout("nothing"));
  assert.equal(app.window("main").state(), "open");
  await app.window("main").pressClose();
  assert.deepEqual(calls.slice(-5), [["open", "/app/tests/../App.tsx", { platform: "macos", width: 300, height: 200, fontScale: 1, reservedRegions: FOLD, colorScheme: "dark", reducedMotion: false }], ["press", "id:a"], ["setViewport", 400, 300], ["runFor", 200], ["close main"]], "the test does what it does");
  assert.ok(said.every(({ test: at }) => at === 7), "with the file it is about");
  assert.equal(said.some(({ tree }) => tree), false, "nobody looks at the layout then");
  const step = (begins, drawn, how = "done") => [[begins, drawn], [how, drawn + (how === "done" ? 1 : 0)]];
  const asks = (begins, drawn) => [[begins, drawn], ["asked", null]];
  const told = heard(said).map(({ begins, done, asked, drew }) => [begins ?? (asked ? "asked" : done ? "done" : "failed"), drew?.length ? drew[0][1] : null]);
  assert.deepEqual(told, [["open", null], ["done", 0], ...step("press id:a", 0), ...step("setViewport", 1), ...asks("texts", 2), ...step("clock.runFor", 2), ...step("waitFor text:x", 3, "failed"), ...asks("layout nothing", 3), ...asks("window main", 3), ...asks("window.state", 3), ...asks("window main", 3), ...step("window.pressClose", 3)], "each time with how often the app has drawn by then, and before anybody begins with it; what answers at once is said to be no step");
});

test("harness: how often each app has drawn is told of all that are open, also of those the step is not about", { skip }, async () => {
  const waits = [];
  const drawn = [5, 7, 11];
  const { module, said } = await opened(MOTION, null, null, { opens: () => new Promise((done, failed) => waits.push({ done, failed })) });
  const made = (at) => ({ press: async () => void (drawn[at] += 1), workCounts: () => {
    if (drawn[at] === null) throw new Error("the app is closed: the test that opened it ended");
    return { commits: drawn[at] };
  } });
  const [first, second, third] = [0, 1, 2].map(() => module.open("./App.tsx", {}));
  waits[0].done(made(0));
  await (await first).press("id:a");
  assert.deepEqual(heard(said).map(({ drew }) => drew), [[], [], [], [[1, 5]], [[1, 5]], [[1, 6]]]);
  waits[1].failed(new Error("it throws"));
  await assert.rejects(second, /it throws/);
  waits[2].done(made(2));
  const app = await third;
  assert.deepEqual(heard(said), [{ app: 2, number: 1, failed: true, drew: [[1, 6]] }, { app: 3, number: 1, done: true, drew: [[1, 6], [3, 11]] }]);
  drawn[0] = null;
  await app.press("id:b");
  assert.deepEqual(heard(said).map(({ drew }) => drew), [[[3, 11]], [[3, 12]]], "nor of one that is closed by now");
});

test("harness: whether something is a step is only known when it has been asked for, each time anew", { skip }, async () => {
  let answer = () => "here";
  const { app, said } = await opened(MOTION, {}, null, { find: () => answer(), press: () => { throw new Error("nothing there"); } });
  said.length = 0;
  assert.equal(app.find("id:a"), "here");
  assert.deepEqual(heard(said), [{ app: 1, number: 2, begins: "find id:a", idle: true, drew: [[1, 0]] }, { asked: true }]);
  assert.throws(() => app.press("id:a"), /nothing there/);
  assert.deepEqual(heard(said).map(({ begins, asked }) => begins ?? asked), ["press id:a", true]);
  answer = () => Promise.resolve("later");
  assert.equal(await app.find("id:c"), "later");
  assert.deepEqual(heard(said).map(({ begins, done }) => begins ?? done), ["find id:c", true], "what was a question before is a step where it goes on now");
  answer = () => Promise.reject(new Error("gone"));
  await assert.rejects(app.find("id:c"), /gone/);
  assert.deepEqual(heard(said).map(({ begins, failed }) => begins ?? failed), ["find id:c", true]);
});

test("harness: what an app draws while something is told is told right after it", { skip }, async () => {
  const counts = [0, 0, 1, 1, 1, 2, 2];
  const { app, said } = await opened(MOTION, {}, null, { workCounts: () => ({ commits: counts.length > 1 ? counts.shift() : counts[0] }) });
  await app.press("id:a");
  assert.deepEqual(heard(said).map(({ app: at, number, ...rest }) => rest), [
    { begins: "open", idle: true, drew: [] }, { done: true, drew: [[1, 0]] },
    { begins: "press id:a", idle: true, drew: [[1, 1]] },
    { done: true, drew: [[1, 1]] }, { since: [[1, 2]] },
  ]);
});

test("harness: a test whose time was over and that ends all the same says that its app is closed", { skip }, async () => {
  let closed = false;
  const change = { workCounts: () => {
    if (closed) throw new Error("the app is closed: the test that opened it ended");
    return { commits: 3 };
  } };
  const { module, calls, said } = await opened(MOTION, null, null, change);
  module.test("a", async () => {
    await module.open("./App.tsx", {});
    closed = true;
  });
  await bodyOf(calls, "test")();
  assert.deepEqual(heard(said).slice(-2), [{ app: 1, number: 1, done: true, drew: [[1, 3]] }, { over: true, drew: [] }]);
});

test("harness: an app for another device, or for somebody who has asked for less motion, is opened as it is written, and said to be none of this run's", { skip }, async () => {
  for (const options of [{ reducedMotion: true, width: 300 }, { platform: "ios", width: 300 }]) {
    const { app, calls, said, module } = await opened(MOTION, options);
    assert.deepEqual(calls.at(-1), ["open", "/app/tests/../App.tsx", options]);
    await app.press("id:a");
    await (await module.open("./App.tsx", {})).press("id:b");
    assert.deepEqual(words(said).filter(({ begins }) => begins).map(({ app: at, number, begins, off = false }) => [at, number, begins, off]), [[1, 1, "open", true], [1, 2, "press id:a", true], [2, 1, "open", false], [2, 2, "press id:b", false]], "and what is opened after it counts");
  }
  assert.equal((await opened(MOTION, { platform: "linux" })).calls.at(-1)[2].platform, "linux");
  assert.equal((await opened({}, { reducedMotion: true })).calls[0][2].reducedMotion, true, "at the sizes it is run as it is written");
});

test("harness: tests are told by their whole name, when they are declared, begin and end, and those that are left out for what they are", { skip }, async () => {
  const { module, calls, said } = await opened(MOTION, null);
  module.describe("list", () => {
    module.test("opens", async () => "given", 500);
    module.describe.skip("later", () => module.test("closes", () => {}));
  });
  module.test.only("one", () => {
    throw new Error("no");
  });
  module.test.skip("two", () => {});
  module.test.todo("three");
  assert.deepEqual(said.map(({ declares, skips }) => declares ?? skips), ["list › opens", true, "one", true, true]);
  const bodies = calls.filter(([kind]) => ["test", "only"].includes(kind));
  assert.deepEqual(bodies.map(([kind, name, , ...rest]) => [kind, name, rest]), [["test", "opens", [500]], ["test", "closes", []], ["only", "one", []]]);
  said.length = 0;
  await bodies[0][2]();
  await assert.rejects(bodies[2][2](), /^Error: no$/);
  calls.find(([kind]) => kind === "afterAll")[1]();
  assert.deepEqual(words(said), [{ fresh: true, case: "list › opens" }, { over: true }, { fresh: true, case: "one" }, { over: false }, { ended: true }]);
  module.describe("wall", () => module.test.quiet("board", () => {}));
  module.test.fails("broken", () => {
    throw new Error("as it should");
  });
  const [[, name, board], [, , broken]] = calls.slice(-2);
  await board();
  await assert.rejects(broken(), /as it should/);
  assert.deepEqual([name, words(said)], ["board", [{ declares: "wall › board" }, { declares: "broken" }, { fresh: true, case: "wall › board", quiet: true }, { over: true }, { fresh: true, case: "broken" }, { over: true }]], "the toolchain hears nothing of its being quiet, and one that is there to fail has come to its end");
  module.test.fails.quiet("torn", () => {
    throw new Error("as it should");
  });
  await assert.rejects(calls.at(-1)[2](), /as it should/);
  assert.deepEqual(words(said).slice(1), [{ fresh: true, case: "torn", quiet: true }, { over: true }]);
  const plain = await opened({}, null);
  plain.module.test("a", () => {});
  assert.deepEqual([plain.calls.map(([kind]) => kind), plain.said], [["test"], []], "at the sizes nothing of it is told");
});

test("harness: a step says whether it belongs to a test: one of its own or of what makes it ready does, and one of what clears up or comes before them all does not", { skip }, async () => {
  const { module, calls, said } = await opened(MOTION, null);
  let app;
  module.beforeAll(async () => void (await (await module.open("./App.tsx", {})).press("id:first")), 100);
  module.beforeEach(async () => void (app = await module.open("./App.tsx", {})), 700);
  module.test("a", () => app.press("id:a"));
  module.afterEach(async () => {
    await app.press("id:reset");
    throw new Error("no");
  });
  module.afterAll(() => app.press("id:last"));
  const kinds = ["beforeAll", "beforeEach", "test", "afterEach"];
  assert.deepEqual(kinds.map((kind) => calls.find(([own]) => own === kind).slice(kind === "test" ? 3 : 2)), [[100], [700], [], []], "with the time they are given");
  const [all, ready, body, clear] = kinds.map((kind) => bodyOf(calls, kind));
  await all();
  await ready();
  await body();
  await assert.rejects(clear(), /^Error: no$/);
  await app.press("id:late");
  await bodyOf(calls, "afterAll", 1)();
  assert.deepEqual(said.filter(({ begins }) => begins).map(({ begins, idle = false }) => [begins, idle]), [["open", true], ["press id:first", true], ["open", false], ["press id:a", false], ["press id:reset", true], ["press id:late", true], ["press id:last", true]]);
  assert.deepEqual(words(said).filter(({ number, declares }) => !number && !declares), [{}, {}, { fresh: true }, {}, { case: "a" }, { over: true }, {}, {}, {}, {}], "between them it is only told how often was drawn");
  const plain = await opened({}, null);
  const own = () => {};
  for (const kind of ["beforeAll", "beforeEach", "afterEach"]) plain.module[kind](own, 5);
  assert.deepEqual(plain.calls, [["beforeAll", own, 5], ["beforeEach", own, 5], ["afterEach", own, 5]], "at the sizes they are the toolchain's");
});

test("harness: what goes wrong while a test is made ready is over with that, and is as wrong as it was", { skip }, async () => {
  const { module, calls, said } = await opened(MOTION, null);
  module.beforeEach(async () => {
    await (await module.open("./App.tsx", {})).press("id:a");
    throw new Error("no data");
  });
  await assert.rejects(bodyOf(calls, "beforeEach")(), /^Error: no data$/);
  assert.deepEqual(words(said).map(({ app, number, ...rest }) => rest), [{ fresh: true }, { begins: "open" }, { done: true }, { begins: "press id:a" }, { done: true }, { over: false }]);
});

/** The hooks and tests of a file, each by its kind and place or its name: `run` does one to its end and says what was told of it, `starts` leaves it going. What it waits for has the name that `of` gave it. */
async function staged(declares) {
  const { module, calls, said } = await opened(MOTION, null);
  const going = new Map();
  const last = [];
  const of = (name) => () =>
    new Promise((done, failed) => {
      going.set(name, { done, failed });
      last.push(done);
    });
  declares(module, of);
  const bodies = new Map();
  const times = {};
  for (const [kind, ...rest] of calls.filter(([own]) => ["beforeAll", "beforeEach", "test", "afterEach"].includes(own))) {
    times[kind] = (times[kind] ?? -1) + 1;
    bodies.set(kind === "test" ? rest[0] : `${kind} ${times[kind]}`, rest.find((word) => typeof word === "function"));
  }
  words(said);
  const starts = (name) => bodies.get(name)();
  const run = async (name) => {
    const over = starts(name);
    last.at(-1)();
    await over;
    return words(said);
  };
  return { going, starts, run, told: () => words(said) };
}

test("harness: what makes a test ready goes on from the outside in, and whatever does not is for another test", { skip }, async () => {
  const { run } = await staged(({ describe, beforeEach, afterEach, test: declare }, of) => {
    beforeEach(of("outer"));
    describe("in", () => {
      beforeEach(of("one"));
      beforeEach(of("two"));
      declare("a", of("a"));
      afterEach(of("clear"));
    });
    describe("beside", () => {
      beforeEach(of("other"));
      declare("b", of("b"));
    });
    declare("c", of("c"));
  });
  const all = async (...names) => {
    const told = [];
    for (const name of names) told.push(...(await run(name)));
    return told.filter((line) => Object.keys(line).length > 0);
  };
  const [outer, one, two, other] = [0, 1, 2, 3].map((at) => `beforeEach ${at}`);
  assert.deepEqual(await all(outer, one, two, "a"), [{ fresh: true }, { case: "in › a" }, { over: true }]);
  assert.deepEqual(await all(outer, other, "b"), [{ fresh: true }, { case: "beside › b" }, { over: true }]);
  // Nobody says that a hook took too long, when it has come to its end all the same before the next one begins.
  assert.deepEqual(await all(outer, one, outer, one, two, "a"), [{ fresh: true }, { fresh: true }, { case: "in › a" }, { over: true }], "the same test once more, or the next one beside it");
  assert.deepEqual(await all(outer, one, outer, other, "b"), [{ fresh: true }, { fresh: true }, { case: "beside › b" }, { over: true }]);
  assert.deepEqual(await all(outer, one, two, "afterEach 0", outer, "c"), [{ fresh: true }, { over: false }, { fresh: true }, { case: "c" }, { over: true }], "what clears up says that it was given up");
  assert.deepEqual(await all(outer, "c", "c"), [{ fresh: true }, { case: "c" }, { over: true }, { fresh: true, case: "c" }, { over: true }], "and it is there for one test only");
});

test("harness: also where nothing is done around all of the tests, what was made ready for one is not for the next", { skip }, async () => {
  const { run } = await staged(({ describe, beforeEach, test: declare }, of) => {
    describe("in", () => {
      beforeEach(of("one"));
      declare("a", of("a"));
    });
    describe("beside", () => {
      beforeEach(of("other"));
      declare("b", of("b"));
    });
    declare("c", of("c"));
  });
  await run("beforeEach 0");
  assert.deepEqual(await run("c"), [{ fresh: true, case: "c" }, { over: true }]);
  await run("beforeEach 0");
  assert.deepEqual([...(await run("beforeEach 0")), ...(await run("a"))], [{ fresh: true }, {}, { case: "in › a" }, { over: true }], "nor where the same is done once more");
  await run("beforeEach 0");
  assert.deepEqual([...(await run("beforeEach 1")), ...(await run("b"))], [{ fresh: true }, {}, { case: "beside › b" }, { over: true }]);
});

test("harness: what goes on when its time is over is told with what begins next, and that it ends is told no more", { skip }, async () => {
  const declares = ({ beforeAll, beforeEach, afterEach, test: declare }, of) => {
    beforeAll(of("all"));
    beforeEach(of("ready"));
    declare("a", of("a"));
    declare("b", of("b"));
    afterEach(of("clear"));
  };
  for (const [name, own] of [["beforeAll 0", "all"], ["beforeEach 0", "ready"], ["a", "a"], ["afterEach 0", "clear"]]) {
    for (const how of ["done", "failed"]) {
      const { going, starts, told, run } = await staged(declares);
      const slow = starts(name);
      told();
      const after = starts("b");
      assert.deepEqual(told(), [{ stray: true, ...(own === "ready" ? {} : { fresh: true }), case: "b" }], name);
      going.get(own)[how](new Error("too late"));
      await (how === "done" ? slow : assert.rejects(slow, /too late/));
      assert.deepEqual(told(), [], "nobody asks any more");
      going.get("b").done();
      await after;
      assert.deepEqual(told(), [{ over: true }], "it is not the one that went on that has ended");
      assert.deepEqual(await run("b"), [{ fresh: true, case: "b" }, { over: true }], "and once it is told, that is that");
    }
  }
});

test("harness: a step is called by the first sixty signs of what it is about", { skip }, async () => {
  const { app, said } = await opened();
  for (const length of [60, 61]) await app.press("y".repeat(length));
  assert.deepEqual(steps(said), ["open", `press ${"y".repeat(60)}`, `press ${"y".repeat(60)}`]);
});

test("harness: of a step that is looked at for what moves all is told", { skip }, async () => {
  const { app, said } = await opened(MOTION);
  await app.press("y".repeat(5000));
  assert.deepEqual(words(said).map(({ begins }) => begins).filter(Boolean), ["open", `press ${"y".repeat(5000)}`]);
});

test("harness: a step in a window says in which, and each step whether the clock of its app stands just then", { skip }, async () => {
  const { app, said } = await opened(MOTION, {}, null, { clock: { runFor: async () => {}, pause: () => {}, resume: () => {} } });
  said.length = 0;
  await app.window("tools").pressClose();
  await app.window("main").pressClose();
  await app.press("id:a");
  app.clock.pause();
  await app.press("id:b");
  await app.clock.runFor(16);
  app.clock.resume();
  await app.press("id:c");
  const told = words(said).filter(({ begins }) => begins).map(({ begins, window = null, held = false }) => [begins, window, held]);
  assert.deepEqual(told, [["window.pressClose", "tools", false], ["window.pressClose", "main", false], ["press id:a", null, false], ["press id:b", null, true], ["clock.runFor", null, true], ["press id:c", null, false]]);
  const other = await opened(MOTION, {}, null, { clock: { pause: () => {} } });
  await other.app.press("id:a");
  assert.equal(other.said.some(({ held }) => held), false, "another app has a clock of its own");
});
