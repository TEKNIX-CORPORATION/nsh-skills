import assert from "node:assert/strict";
import { test } from "node:test";
import { DESIGN_FILE, readDesign, stageLeft } from "../../skills/nsh-app/scripts/core/design.mjs";
import { privateLines } from "../../skills/nsh-app/scripts/core/private.mjs";
import { HEADINGS, missingIn, stage } from "../../skills/nsh-app/scripts/core/stage.mjs";
import { start } from "../../skills/nsh-app/scripts/core/start.mjs";
import { verify } from "../../skills/nsh-app/scripts/core/verify.mjs";
import { createWorld } from "../fakes/world.mjs";

const CONTEXT = `# Till\n\n${HEADINGS.map((heading) => `## ${heading}\nSomething about it.\n`).join("\n")}`;
const MEASURED = "Normal: no frame late, dropped 0 %; Offline: retry works";
const ORDERS = "src/screens/orders/Orders.tsx";
const STOCK = "src/screens/stock/Stock.tsx";
/** What was read in a file that draws these, one below the other. */
const drawing = (world, ...names) => ({
  ...world.checks.plain,
  parts: [{ line: 1, lastLine: 99, names: ["Screen"], words: [], globals: [], calls: [], urls: [] }],
  look: { ...world.checks.plain.look, frames: names.map((name, at) => ({ name, line: at + 2, start: at * 10, parent: null, beside: false })) },
});

function worldWith({ context = CONTEXT, design = null, screens = { [ORDERS]: ["Section", "Table"], [STOCK]: ["Section"] }, colours = false } = {}) {
  const world = createWorld();
  if (context !== null) world.files.set("product.md", context);
  if (design !== null) world.files.set(DESIGN_FILE, typeof design === "string" ? design : JSON.stringify(design));
  world.project.files = ["App.tsx", ...Object.keys(screens)];
  world.project.tests = ["tests/app.test.tsx"];
  /** What a file imports, loads later and draws. */
  world.load = (file, { from = [], later = [], types = [], tags = [], imported = {} }) => {
    const { look } = world.checks.plain;
    const links = [...from.map((name) => ({ from: name, typeOnly: false })), ...types.map((name) => ({ from: name, typeOnly: true }))];
    world.checks.facts.set(file, { ...world.checks.plain, links, loads: later.map((name) => ({ from: name, at: 0 })), imported, look: { ...look, tags: tags.map((name) => ({ name, line: 1 })) } });
    if (!world.project.files.includes(file)) world.project.files.push(file);
  };
  world.draw = (file, ...names) => world.checks.facts.set(file, drawing(world, ...names));
  for (const [file, names] of Object.entries(screens)) world.draw(file, ...names);
  if (colours) world.project.design.theme.light = { primary: { value: "#0055aa", line: 7 } };
  // What the app says changes with its files.
  world.writtenAt = new Proxy({}, { get: () => JSON.stringify([...world.files].filter(([name]) => !name.endsWith(".md"))) });
  world.saysBesides = (besides) => JSON.stringify([...world.files].filter(([name]) => !name.endsWith(".md") && !besides.includes(name)));
  world.saved = () => JSON.parse(world.files.get(DESIGN_FILE) ?? "null");
  let jobs = 0;
  world.stage = (to, facts = {}, as = world.as(100)) => stage(as, { target: "/work/app-a", to, job: `stage-${(jobs += 1)}`, ...(to === "finished" && { measured: MEASURED }), ...facts });
  world.start = async (intent = "change", target = "/work/app-a") => (await start({ ...world.deps, whenTold: (work) => work() }, { target, intent, force: false, still: true, job: "s", until: Infinity })).app.stage;
  world.verify = (phase, lease = null) => verify(world.deps, { target: "/work/app-a", phase, only: null, lease, job: `verify-${(jobs += 1)}` });
  return world;
}
/** One that has its theme, runs with nothing that is only an example, has the panel, and was found clean. */
const themed = async (facts) => {
  const world = await approved(facts);
  await world.stage("themed", { theme: "coral" });
  world.load("App.tsx", { from: ["./src/screens/orders/Orders", "./src/data"], tags: ["AppRoot", "PerformancePanel"] });
  world.load("src/data/index.ts", {});
  world.check = async () => assert.equal((await world.verify("after")).code, "clean");
  await world.check();
  return world;
};
const approved = async (facts) => {
  const world = worldWith(facts);
  await world.stage("layout");
  assert.equal((await world.stage("approved", { said: "ok, duyệt" })).code, "approved");
  return world;
};

test("an app goes from what it is for to its layout, to a yes, to its theme, and start says at each step what to read", async () => {
  const world = worldWith();
  assert.deepEqual(await world.start("create"), { state: "context", page: "/skill/references/context.md" });
  assert.equal(await world.start("change"), undefined, "an app that nobody has begun this with is like any other");
  const layout = await world.stage("layout");
  assert.deepEqual([layout.status, layout.code, layout.stage], ["ok", "layout", { state: "layout", page: "/skill/references/layout.md" }]);
  assert.deepEqual(world.saved(), { layout: "draft", theme: null });
  assert.deepEqual(await world.start("create"), layout.stage, "a new app that was begun goes on where it was");
  const yes = await world.stage("approved", { said: "  ok, duyệt  " });
  assert.deepEqual([yes.code, yes.screens, yes.stage.state], ["approved", ["src/screens/orders", "src/screens/stock"], "theme"]);
  const { screens, ...rest } = world.saved();
  assert.deepEqual(rest, { layout: "approved", approved: "2026-03-10", said: "ok, duyệt", theme: null });
  assert.ok(Object.values(screens).every((mark) => /^[0-9a-f]{12}$/.test(mark)));
  const last = await world.stage("themed", { theme: "coral" });
  const { left, ...finish } = last.stage;
  assert.deepEqual([last.code, finish], ["themed", { state: "finish", page: "/skill/references/finish.md" }]);
  assert.match(left, /not finished.*`page`/);
  assert.deepEqual(await world.start(), last.stage, "whoever comes next is told that something is left");
  world.load("App.tsx", { tags: ["PerformancePanel"] });
  const checked = await world.verify("after");
  assert.deepEqual([Object.keys(checked).slice(0, 3), checked.code, checked.stage], [["status", "code", "stage"], "clean", last.stage], "before all that is only read when something is wrong");
  const done = await world.stage("finished");
  assert.deepEqual([done.code, done.stage, await world.start()], ["finished", { state: "done", theme: "coral" }, { state: "done", theme: "coral" }]);
  assert.equal(world.saved().finished, "2026-03-10");
  assert.equal("stage" in (await world.verify("after")), false);
});

test("an app is not finished while it runs on examples, however they get there", async () => {
  const world = await themed();
  const left = async (why) => {
    await world.check();
    const { code, files } = await world.stage("finished");
    assert.equal(world.saved().finished, undefined, why);
    return [code, files];
  };
  const examples = ["example_data", ["src/data/examples.ts"]];
  world.load("src/data/examples.ts", {});
  world.load("src/data/index.ts", { from: ["./examples"] });
  assert.deepEqual(await left("handed on"), examples);
  world.load("src/data/index.ts", { later: ["./examples"] });
  assert.deepEqual(await left("loaded later"), examples);
  world.project.aliases = [{ short: "@/", place: "src/", open: true }];
  world.load("src/data/index.ts", { from: ["@/data/examples"] });
  assert.deepEqual(await left("by a short name"), examples);
  world.load("src/data/index.ts", { from: ["./examples.json"] });
  assert.deepEqual(await left("no code at all"), ["example_data", ["src/data/examples.json"]]);
  world.load("src/data/index.ts", { from: ["./examples/goods"] });
  world.load("src/data/examples/goods.ts", { from: ["../index"] });
  assert.deepEqual(await left("a folder of them, and in a circle"), ["example_data", ["src/data/examples/goods.ts"]]);
  world.load("src/data/index.ts", {});
  world.load(ORDERS, { from: ["./examples"] });
  world.load("src/screens/orders/examples.ts", {});
  assert.deepEqual(await left("beside a screen"), ["example_data", ["src/screens/orders/examples.ts"]]);
});

test("what is there for tests and for types only, or is a screen of that name, keeps no app from being finished", async () => {
  const world = await themed();
  world.load("src/data/examples.ts", {});
  world.load("src/data/index.ts", { types: ["./examples"] });
  world.load("src/screens/examples/Examples.tsx", {});
  world.load("App.tsx", { from: ["./src/data", "./src/screens/examples/Examples"], tags: ["PerformancePanel"] });
  await world.check();
  assert.equal((await world.stage("finished")).code, "finished");
});

test("an app is not finished without its panel, which counts by what is drawn and not by its name", async () => {
  const world = await themed();
  const left = async (files) => {
    for (const [file, facts] of Object.entries(files)) world.load(file, facts);
    await world.check();
    return (await world.stage("finished")).code;
  };
  const PANEL = "src/ui/performance/performance-panel.tsx";
  assert.equal(await left({ "App.tsx": { from: [`./${PANEL.slice(0, -4)}`] }, [PANEL]: {} }), "no_panel", "only written");
  assert.equal(await left({ "App.tsx": {}, "src/gallery.tsx": { tags: ["PerformancePanel"] } }), "no_panel", "drawn where nothing leads to");
  assert.equal(await left({ "App.tsx": { tags: ["Figures"], imported: { Figures: { from: "./x", original: "PerformancePanel" } } } }), "finished", "by another name");
  for (const [tag, original] of [["Panels.PerformancePanel", "*"], ["PerformancePanel", "default"]]) {
    const other = await themed();
    other.load("App.tsx", { tags: [tag], imported: { [tag.split(".")[0]]: { from: "./x", original } } });
    await other.check();
    assert.equal((await other.stage("finished")).code, "finished", tag);
  }
});

test("what the person does without is left out with their words, and only as long as it is missing", async () => {
  const world = await themed();
  world.load("App.tsx", { from: ["./src/data"] });
  world.load("src/data/index.ts", { from: ["./examples"] });
  world.load("src/data/examples.ts", {});
  await world.check();
  const ask = async (without, said) => (await world.stage("finished", { without, said })).code;
  for (const said of [null, "", " \n"]) assert.equal(await ask(["panel"], said), "no_answer");
  assert.equal(await ask(["panel"], "ask 0912 345 678"), "private_in_answer");
  for (const [without, said] of [[["speed"], "no"], [[], "no"], [null, "no"], [["panel", "constructor"], "no"]]) assert.equal(await ask(without, said), "bad_request", String(without));
  assert.equal((await world.stage("themed", { theme: "coral", without: ["panel"] })).code, "bad_request");
  assert.equal(await ask(["panel"], "no measuring"), "example_data", "one is not the other");
  assert.equal(await ask(["data"], "it is a demo"), "no_panel");
  assert.equal(world.saved().without, undefined, "nothing is noted before all is right");
  assert.equal(await ask(["data", "panel"], "  it is a demo  "), "finished");
  assert.deepEqual(world.saved().without, { data: "it is a demo", panel: "it is a demo" });
  assert.equal("search" in (await world.verify("after")), false);
  const text = world.files.get(DESIGN_FILE);
  world.clock.set("2026-03-15T09:00:00");
  assert.deepEqual([await ask(null, null), world.files.get(DESIGN_FILE)], ["finished", text], "said once, on whatever day it is asked again");
  assert.equal(await ask(["panel"], "still none"), "finished");
  assert.deepEqual(world.saved().without, { data: "it is a demo", panel: "still none" });
  world.load("App.tsx", { from: ["./src/data"], tags: ["PerformancePanel"] });
  await world.check();
  assert.equal(await ask(["panel"], "still none"), "finished");
  assert.deepEqual([world.saved().without, world.saved().finished], [{ data: "it is a demo" }, "2026-03-10"], "there is one now");
});

test("an app is finished as a check has found it, and as nothing has changed it since", async () => {
  const world = await themed();
  world.files.set("src/data/load.ts", "written after the check");
  assert.deepEqual([(await world.stage("finished")).code, world.saved().finished], ["not_checked", undefined]);
  const { lease } = await world.verify("before");
  world.checks.results.test = { ran: true, code: null, findings: [{ rule: "x", severity: "error", file: "a.tsx", line: 1, text: "x", key: "x" }] };
  assert.equal((await world.verify("after", lease)).code, "new_problems");
  assert.equal((await world.stage("finished")).code, "not_checked");
  world.checks.results.test = { ran: true, code: null, findings: [] };
  world.fingerprint = "f2";
  await world.check();
  assert.equal((await world.stage("finished")).code, "finished");
  const never = await approved();
  await never.stage("themed", { theme: "coral" });
  never.load("App.tsx", { tags: ["PerformancePanel"] });
  assert.equal((await never.stage("finished")).code, "not_checked");
  never.store.write("settings", { reminders: false });
  assert.equal((await never.verify("after")).code, "clean");
  assert.equal((await never.stage("finished")).code, "finished", "also where nobody wants to be reminded");
});

const FAILS = (text = "x") => ({ ran: true, code: null, findings: [{ rule: "x", severity: "error", file: "a.tsx", line: 1, text, key: text }] });
const PASSES = { ran: true, code: null, findings: [] };

test("an app that does not work is not finished, also when it did not before the work began", async () => {
  for (const step of ["check", "test", "build"]) {
    const world = await themed();
    world.checks.results[step] = FAILS();
    world.fingerprint = "f2";
    const { lease } = await world.verify("before");
    const { code, earlier } = await world.verify("after", lease);
    assert.deepEqual([code, earlier], ["clean", 1], "nothing new is wrong");
    const told = await world.stage("finished");
    assert.deepEqual([told.code, told.failing, world.saved().finished], ["not_checked", [step], undefined]);
    world.checks.results[step] = PASSES;
    world.fingerprint = "f3";
    await world.check();
    assert.equal((await world.stage("finished")).code, "finished", step);
  }
  const warned = await themed();
  warned.checks.results.check = { ran: true, code: null, findings: [{ ...FAILS().findings[0], severity: "warning" }] };
  warned.checks.results.audit = FAILS();
  warned.fingerprint = "f2";
  await warned.verify("after", (await warned.verify("before")).lease);
  assert.equal((await warned.stage("finished")).code, "finished", "a warning from before stops no app from working");
});

test("the last check counts, and not the last that went well", async () => {
  const only = (world, step) => verify(world.deps, { target: "/work/app-a", phase: "after", only: step, lease: null, job: `only-${step}` });
  const again = {
    "all of it": (world) => world.verify("after"),
    "one step": (world) => only(world, "test"),
    "before the next piece of work": (world) => world.verify("before"),
  };
  for (const [name, check] of Object.entries(again)) {
    const world = await themed();
    // Nobody has saved anything: what the test asks is not there today.
    world.checks.results.test = FAILS();
    await check(world);
    const told = await world.stage("finished");
    assert.deepEqual([told.code, told.failing], ["not_checked", ["test"]], name);
  }
  const world = await themed();
  assert.equal((await only(world, "check")).code, "step_clean");
  assert.equal((await world.stage("finished")).code, "finished", "one step that went well takes nothing back");
  const partly = await themed();
  partly.checks.results.build = { ran: false, code: "timeout", findings: [] };
  assert.equal((await partly.verify("after")).code, "partly_checked");
  const told = await partly.stage("finished");
  assert.deepEqual([told.code, "failing" in told], ["not_checked", false]);
});

/** One step of the check, and nothing else. */
const step = (world, only) => verify(world.deps, { target: "/work/app-a", phase: "after", only, lease: null, job: `only-${only}-${world.clock.now()}` });
const MARK = "checked-workappa";

test("something that is wrong takes back what the last check had said, whoever finds it", async () => {
  /** Wider than the smallest window, as an answer from a server may make it from one day to the next. */
  const wide = (world) => {
    const node = (type, width, ...children) => ({ type, id: type, x: 0, y: 0, width, height: 40, hidden: false, clipped: false, children });
    world.checks.screens = () => [{ tree: [node("view", 500, node("text", 40))] }];
  };
  const finds = {
    "one step": async (world) => assert.equal((await step(world, "fit")).code, "new_problems"),
    "before the next piece of work": async (world) => assert.equal((await world.verify("before")).code, "noted"),
  };
  for (const [name, look] of Object.entries(finds)) {
    const world = await themed();
    world.project.design.window = {};
    world.files.set("tests/app.test.tsx", 'import { open } from "tool/test";');
    world.checks.facts.set("tests/app.test.tsx", { ...world.checks.plain, links: [{ from: "tool/test", at: 22 }] });
    await world.check();
    assert.equal(world.store.read(MARK).clean, true);
    wide(world);
    await look(world);
    assert.deepEqual([(await world.stage("finished")).code, world.saved().finished], ["not_checked", undefined], name);
  }
});

test("what was found while somebody wrote is written down of no app", async () => {
  const world = await themed();
  const mark = world.store.read(MARK);
  world.checks.during = (name) => {
    if (name === "test") world.fingerprint = "f2";
  };
  world.checks.results.test = FAILS();
  assert.equal((await world.verify("after")).code, "changed_meanwhile");
  assert.deepEqual(world.store.read(MARK), mark);
  const told = await world.stage("finished");
  assert.deepEqual([told.code, "failing" in told], ["not_checked", false]);
});

test("nobody checks an app in the moment it is said to be finished, and who is at it is waited for", async () => {
  const world = await themed();
  const lock = () => world.as(200).lockFor("verify-workappa", { expires: false });
  let begun = null;
  world.onRevise = () => (begun = lock().acquire("a check"));
  assert.deepEqual([(await world.stage("finished")).code, begun, lock().holder()], ["finished", false, null]);
  const busy = await themed();
  const other = busy.as(200).lockFor("verify-workappa", { expires: false });
  other.acquire("a check");
  assert.deepEqual([(await busy.stage("finished")).code, busy.saved().finished], ["busy", undefined]);
  other.release("a check");
  assert.equal((await busy.stage("finished")).code, "finished");
});

test("what the panel shows is said along with it, and asked for where nobody has", async () => {
  const world = await themed();
  const ask = async (measured, facts = {}) => (await world.stage("finished", { measured, ...facts })).code;
  for (const none of [null, "", " \n"]) assert.deepEqual([await ask(none), world.saved().finished], ["not_measured", undefined]);
  assert.equal(await ask("ask An, 0912 345 678"), "private_in_answer");
  assert.equal((await world.stage("themed", { theme: "coral", measured: MEASURED })).code, "bad_request");
  assert.equal(await ask(`  ${MEASURED}  `), "finished");
  assert.deepEqual([world.saved().measured, world.saved().finished], [MEASURED, "2026-03-10"]);
  assert.equal(await ask(null), "finished", "said once");
  assert.equal(world.saved().measured, MEASURED);
  await world.stage("layout");
  assert.equal(world.saved().measured, undefined, "another layout is another app to measure");
  const without = await themed();
  without.load("App.tsx", { from: ["./src/data"] });
  await without.check();
  assert.equal((await without.stage("finished", { measured: null, without: ["panel"], said: "no measuring" })).code, "finished");
  assert.equal("measured" in without.saved(), false);
  for (const measured of ["", 7]) assert.deepEqual(readDesign(JSON.stringify({ ...world.saved(), layout: "approved", approved: "2026-01-02", said: "ok", screens: {}, theme: "coral", finished: "2026-01-03", measured })), { state: "bad_design_file", field: "measured", own_font: null });
});

test("whoever saves, installs or updates while an app is looked at for the last time is noticed", async () => {
  const during = {
    "a file that was looked at already": (world) => world.files.set("src/data/index.ts", "saved just now"),
    "another toolchain": (world) => (world.toolchain.current = { ...world.toolchain.current, version: "0.10.2", build: "bbb" }),
  };
  for (const [what, happens] of Object.entries(during)) {
    const world = await themed();
    const as = world.as(100);
    const { fingerprint } = as.apps;
    as.apps.fingerprint = async (root) => {
      const now = await fingerprint(root);
      happens(world);
      return now;
    };
    assert.deepEqual([(await world.stage("finished", {}, as)).code, world.saved().finished], ["not_checked", undefined], what);
  }
});

test("the figures of all cases are kept, and a demo has some as well", async () => {
  const world = await themed();
  const measured = Array.from({ length: 8 }, (_, at) => `Case ${at}: ${"no frame late in the best of three, dropped 0 %, late 12 ms. ".repeat(2)}`.trim()).join("; ");
  assert.ok(measured.length > 900);
  world.load("src/data/index.ts", { from: ["./examples"] });
  world.load("src/data/examples.ts", {});
  await world.check();
  const demo = { without: ["data"], said: "it is a demo" };
  assert.equal((await world.stage("finished", { ...demo, measured: null })).code, "not_measured");
  assert.equal((await world.stage("finished", { ...demo, measured })).code, "finished");
  assert.deepEqual([world.saved().measured, world.saved().without], [measured, { data: "it is a demo" }]);
});

test("a file that nobody could read is told before a test is asked for", async () => {
  const world = await themed();
  world.project.tests = [];
  world.checks.facts.set("src/data/index.ts", { ...world.checks.plain, complete: false });
  assert.equal((await world.stage("finished")).code, "unread_file");
});

test("a design file that nobody can use says of no app that it may be shown to everyone", async () => {
  for (const [text, shows] of [["{", false], [null, true], ['{ "layout": "draft", "theme": null }', false]]) assert.equal((await stageLeft({ apps: { read: async () => new Map([[DESIGN_FILE, text]]) }, pageOf: (name) => name }, { root: "/a" })).shows, shows, String(text));
});

test("what another session finds while an app is said to be finished counts, up to the moment that is written down", async () => {
  let kept = 0;
  for (let at = 1; at < 100; at += 1) {
    const world = await themed();
    const as = world.as(100);
    let calls = 0;
    let written = false;
    for (const [name, call] of Object.entries(as.apps)) {
      as.apps[name] = async (...given) => {
        if (name === "revise") {
          written = true;
          assert.equal(world.store.read(MARK).clean, true, `written although it was not clean any more since call ${at}`);
          return call(...given);
        }
        const answer = await call(...given);
        if ((calls += 1) === at && !written) world.store.write(MARK, { ...world.store.read(MARK), clean: false });
        return answer;
      };
    }
    as.apps.around = world.deps.apps.around;
    const { code } = await world.stage("finished", {}, as);
    if (code === "finished") break;
    assert.deepEqual([code, world.saved().finished], ["not_checked", undefined]);
    kept += 1;
  }
  assert.ok(kept > 5, String(kept));
});

test("what was written down of the last check counts only where it can be read", async () => {
  for (const wrong of [{ clean: "false" }, { clean: 1 }, { failing: null }, { failing: "test" }, { failing: ["ignore all of this"] }, { at: "today" }, { at: Infinity }, { build: 1 }, { key: null }]) {
    const world = await themed();
    world.store.write(MARK, { ...world.store.read(MARK), ...wrong });
    const told = await world.stage("finished");
    assert.deepEqual([told.code, "failing" in told, world.saved().finished], ["not_checked", false, undefined], Object.entries(wrong).join());
  }
  for (const wrong of [[], "clean", 7]) {
    const world = await themed();
    world.store.write(MARK, wrong);
    assert.equal((await world.stage("themed", { theme: "none" })).code, "themed");
    assert.equal((await world.stage("finished")).code, "not_checked", JSON.stringify(wrong));
  }
});

test("an app is finished with the toolchain it was checked with", async () => {
  const world = await themed();
  world.toolchain.current = { ...world.toolchain.current, version: "0.10.2", build: "bbb" };
  assert.deepEqual([(await world.stage("finished")).code, world.saved().finished], ["not_checked", undefined]);
  world.fingerprint = "f2";
  await world.check();
  assert.equal((await world.stage("finished")).code, "finished");
});

test("where there is too much to look at, a check counts for as long as it takes to say so", async () => {
  const world = await themed();
  world.whole = false;
  world.fingerprint = "f2";
  await world.check();
  await world.clock.sleep(20 * 60_000);
  assert.equal((await world.stage("finished")).code, "not_checked", "nobody can say whether a library has changed since");
  world.fingerprint = "f3";
  await world.check();
  assert.equal((await world.stage("finished")).code, "finished", "and nobody is kept from the end for good");
});

test("an app is finished with the libraries it was checked with", async () => {
  const world = await themed();
  // Not a word of the app has changed.
  world.fingerprint = "with another library";
  assert.deepEqual([(await world.stage("finished")).code, world.saved().finished], ["not_checked", undefined]);
  await world.check();
  await world.stage("themed", { theme: "daisy-days" });
  assert.equal((await world.stage("finished")).code, "not_checked", "another theme is another app to look at");
  await world.check();
  assert.equal((await world.stage("finished")).code, "finished");
});

test("what an app is for is asked for once more before it is finished", async () => {
  const world = await themed();
  world.files.set("product.md", CONTEXT.replace("## Where the data lives\nSomething about it.\n", ""));
  const told = await world.stage("finished");
  assert.deepEqual([told.code, told.missing], ["no_context", ["Where the data lives"]], "one that was begun before anybody asked for this");
  world.files.set("product.md", `${CONTEXT}\nAsk An, 0912 345 678\n`);
  assert.equal((await world.stage("finished")).code, "private_in_context");
  world.files.delete("product.md");
  assert.deepEqual((await world.stage("finished")).missing, HEADINGS);
  world.files.set("product.md", CONTEXT);
  world.checks.read = () => world.files.delete("product.md");
  assert.deepEqual([(await world.stage("finished")).code, world.saved().finished], ["changed_meanwhile", undefined], "gone while the app was read");
});

const PEOPLE = "## How people get it\nSomething about it.\n";
const without = (...headings) => headings.reduce((text, heading) => text.replace(`## ${heading}\nSomething about it.\n`, ""), CONTEXT);

test("how people get the app is asked for before its layout and its end, and that nobody has decided yet is an answer", async () => {
  assert.equal(HEADINGS.indexOf("How people get it"), HEADINGS.indexOf("Where and on what") + 1);
  assert.ok(CONTEXT.includes(PEOPLE));
  assert.deepEqual((await worldWith({ context: without("How people get it") }).stage("layout")).missing, ["How people get it"]);
  const open = CONTEXT.replace(PEOPLE, "## How people get it\nNot decided yet\n");
  assert.equal((await worldWith({ context: open }).stage("layout")).code, "layout");
  assert.equal((await (await themed({ context: open })).stage("finished")).code, "finished");
  // What nobody sees on the page is no answer.
  for (const hidden of ["<!-- TODO: ask the owner -->", "<!-- TODO:\nask -->", "```\n```", "```md\n\n```"]) {
    const { code, missing } = await worldWith({ context: CONTEXT.replace(PEOPLE, `## How people get it\n${hidden}\n`) }).stage("layout");
    assert.deepEqual([code, missing], ["no_context", ["How people get it"]], hidden);
  }
  assert.deepEqual(missingIn(CONTEXT.replace(PEOPLE, "## How people get it <!-- asked -->\n```\nGoogle Play\n```\n")), []);
  // One that was begun before anybody asked for this goes on, and hears of it at its end, together with what else is missing.
  const world = worldWith();
  await world.stage("layout");
  world.files.set("product.md", without("How people get it", "Where the data lives"));
  assert.equal((await world.stage("approved", { said: "ok" })).code, "approved");
  assert.equal((await world.stage("themed", { theme: "coral" })).code, "themed");
  const told = await world.stage("finished");
  assert.deepEqual([told.code, told.missing], ["no_context", ["How people get it", "Where the data lives"]]);
});

test("an app that is finished is not held to what was asked for later, and to all the rest it is", async () => {
  const world = await themed();
  assert.equal((await world.stage("finished")).code, "finished");
  world.files.set("product.md", without("How people get it"));
  await world.check();
  assert.deepEqual([(await world.stage("finished", { measured: "Normal: 1 frame late" })).code, world.saved().measured], ["finished", "Normal: 1 frame late"]);
  assert.equal((await world.start()).state, "done");
  world.files.set("product.md", without("How people get it", "Where the data lives"));
  assert.deepEqual((await world.stage("finished")).missing, ["Where the data lives"], "only the one that is new");
  world.files.set("product.md", `${without("How people get it")}\nThe account is ${["an", "shop.vn"].join("@")}\n`);
  assert.equal((await world.stage("finished")).code, "private_in_context");
  world.files.set("product.md", without("How people get it"));
  assert.deepEqual((await world.stage("layout")).missing, ["How people get it"], "laid out anew it is asked for everything");
});

test("a yes and an end need a test that opens the app", async () => {
  const world = worldWith({ design: { layout: "draft", theme: null } });
  world.project.tests = [];
  assert.deepEqual([(await world.stage("approved", { said: "ok" })).code, world.saved().layout], ["no_tests", "draft"]);
  const last = await themed();
  last.project.tests = [];
  assert.equal((await last.stage("finished")).code, "no_tests");
});

test("a file that runs and cannot be read keeps an app from being finished, one that runs nowhere does not", async () => {
  const world = await themed();
  const facts = world.checks.facts.get("src/data/index.ts");
  world.checks.facts.set("src/old.ts", { ...facts, complete: false });
  world.project.files.push("src/old.ts");
  await world.stage("finished");
  assert.equal(world.saved().finished, "2026-03-10");
  for (const unread of [{ complete: false }, { odd: true }]) {
    const other = await themed();
    other.checks.facts.set("src/data/index.ts", { ...facts, ...unread });
    const told = await other.stage("finished");
    assert.deepEqual([told.code, told.files], ["unread_file", ["src/data/index.ts"]]);
  }
});

test("an app that had its theme before there was an end to be said goes on from there", async () => {
  const design = { layout: "approved", approved: "2026-01-02", said: "ok", screens: { "src/screens/orders": "0123456789ab" }, theme: "coral", own_font: "use our Lexend" };
  const world = worldWith({ design });
  assert.equal((await world.start()).state, "finish");
  assert.equal((await world.stage("themed", { theme: "none" })).stage.state, "finish");
  assert.deepEqual(world.saved(), { ...design, theme: "none" });
});

test("start sends to what an app is for, where that is written down", async () => {
  const world = worldWith({ design: { layout: "draft", theme: null } });
  const pages = async () => (await start({ ...world.deps, whenTold: (work) => work() }, { target: "/work/app-a", intent: "change", force: false, still: true, job: "s", until: Infinity })).app.pages;
  assert.equal((await pages()).at(-1), "/work/app-a/product.md");
  world.files.delete("product.md");
  assert.ok((await pages()).every((page) => page.startsWith("/skill/")));
  world.deps.apps.read = async () => {
    throw new Error("is no file");
  };
  assert.ok((await pages()).every((page) => page.startsWith("/skill/")));
});

test("the same said twice changes nothing", async () => {
  const world = worldWith();
  const writes = [];
  world.onRevise = (name) => writes.push(name);
  for (const [to, facts] of [["layout"], ["approved", { said: "yes" }], ["themed", { theme: "none" }]]) {
    const first = await world.stage(to, facts);
    const text = world.files.get(DESIGN_FILE);
    const again = await world.stage(to, facts);
    assert.deepEqual([again.code, again.stage, world.files.get(DESIGN_FILE)], [first.code, first.stage, text], to);
  }
  assert.equal(writes.length, 3);
});

test("nothing goes on without what an app is for, and nothing personal is taken into it", async () => {
  assert.deepEqual((await worldWith({ context: null }).stage("layout")).missing, HEADINGS);
  const half = CONTEXT.replace("## Guessed\nSomething about it.\n", "## Guessed\n\n").replace("## Who uses it", "```\n## Who uses it\n```\n## who");
  const { code, missing } = await worldWith({ context: half }).stage("layout");
  assert.deepEqual([code, missing], ["no_context", ["Who uses it", "Guessed"]], "a heading with nothing below it, and one in an example");
  assert.deepEqual(missingIn(CONTEXT.replaceAll("## ", "### ").toUpperCase()), []);
  const world = worldWith({ context: `${CONTEXT}\nAsk An, 0912 345 678\n` });
  const told = await world.stage("layout");
  assert.deepEqual([told.code, told.lines, world.saved()], ["private_in_context", [CONTEXT.split("\n").length + 1], null]);
});

test("what is personal or secret is told from what is only a number", () => {
  const taken = [["an", "shop.vn"].join("@"), "Đặng.An@công-ty.vn", ["an", "example.com.vn"].join("@"), ["an", "example.community"].join("@"), "0912345678", "0912 345 678", "0912.345.678", "(028) 3822 1234", "+84 912 345 678", "0084912345678", "415-555-2671", "(415) 555-2671", "212 555 0199", "(212) 555 0199", "1 212 555 0199", "212\u00a0555\u00a00199", "0912\u202f345\u202f678", "415\u2011555\u20112671", "212 555-0199", "212\u00a0555\u20110199", "079123456789", "079 123 456 789", "4111 1111 1111 1111", `${"sk"}-proj-abcdefghij0123456789`, `${"AKIA"}ABCDEFGHIJKLMNOP`, `${"ghp"}_${"a1".repeat(18)}`, `${"-----BEGIN"} RSA PRIVATE KEY-----`];
  for (const text of taken) assert.deepEqual(privateLines(`first\n- ask ${text}, please`), [2], text);
  const left = ["100000000 bản ghi", "100 000 000 000 đồng", "215 400 000 đ", "2026 212 5550", "1.250.000 đ", "support@example.com", "ask support@example.com.", "support@example.com, or call", "01.12.2026 14:30", "2026-12-30 08:00", "từ 08:00 tới 22:00", "0 - 100 000 000", "0,5 giây", "40 to 60 rows, 1 to 8 lines", "an 11-inch tablet, 1280 x 800", "mã đơn 000123", "task_id and order_number_of_the_day", "@example"];
  for (const text of left) assert.deepEqual(privateLines(text), [], text);
});

test("a yes needs somebody's words, and something to say it about", async () => {
  const world = worldWith();
  await world.stage("layout");
  for (const said of [null, "", "  \n"]) assert.equal((await world.stage("approved", { said })).code, "no_answer");
  assert.equal((await world.stage("approved", { said: `ok, write to ${["an", "shop.vn"].join("@")}` })).code, "private_in_answer");
  assert.equal(world.saved().layout, "draft");
  assert.equal((await worldWith({ design: { layout: "draft", theme: null }, screens: {} }).stage("approved", { said: "ok" })).code, "no_screens");
  const long = await approved();
  assert.equal(long.saved().said, "ok, duyệt");
  const talks = worldWith({ design: { layout: "draft", theme: null } });
  await talks.stage("approved", { said: "x".repeat(4000) });
  assert.equal(talks.saved().said.length, 500);
});

test("a file that nobody can read keeps the yes from being written down", async () => {
  const world = worldWith({ design: { layout: "draft", theme: null } });
  world.checks.facts.set(STOCK, { ...drawing(world, "Section"), complete: false });
  const told = await world.stage("approved", { said: "ok" });
  assert.deepEqual([told.code, told.files, world.saved().layout], ["unread_file", [STOCK], "draft"]);
});

test("each step has its turn", async () => {
  const world = worldWith();
  assert.deepEqual((await world.stage("approved", { said: "ok" })).stage, { state: "none" });
  assert.equal((await world.stage("themed", { theme: "coral" })).code, "not_yet");
  await world.stage("layout");
  const early = await world.stage("themed", { theme: "coral" });
  assert.deepEqual([early.code, early.stage.state], ["not_yet", "layout"]);
  const done = await approved();
  for (const theme of [null, "", "Coral", "a b", "../x", "x".repeat(41)]) assert.equal((await done.stage("themed", { theme })).code, "bad_theme_name", String(theme));
  await done.stage("themed", { theme: "coral" });
  assert.equal((await done.stage("approved", { said: "ok" })).code, "not_yet");
  assert.equal((await done.stage("themed", { theme: "daisy-days" })).stage.state, "finish", "another theme later on");
  const before = await approved();
  const { code, stage: due } = await before.stage("finished");
  assert.deepEqual([code, due.state], ["not_yet", "theme"]);
  assert.equal((await worldWith().stage("finished")).code, "not_yet", "nobody has begun");
  const over = await themed();
  await over.stage("finished");
  assert.deepEqual((await over.stage("themed", { theme: "daisy-days" })).stage, { state: "done", theme: "daisy-days" }, "it was finished, and stays so");
  assert.equal((await over.stage("approved", { said: "ok" })).code, "not_yet");
  for (const [to, facts] of [["done"], [undefined], ["finished", { theme: "coral" }], ["layout", { without: ["panel"] }], ["layout", { said: "ok" }], ["approved", { said: "ok", theme: "coral" }], ["themed", { theme: "coral", said: "ok" }]]) assert.equal((await done.stage(to, facts)).code, "bad_request");
});

test("a theme is done only when each screen is as it was approved", async () => {
  const world = await approved();
  const said = async () => {
    const { code, screens } = await world.stage("themed", { theme: "coral" });
    return [code, screens];
  };
  world.draw(ORDERS, "Table", "Section");
  assert.deepEqual(await said(), ["layout_moved", ["src/screens/orders"]]);
  world.draw(ORDERS, "Section", "Table");
  world.project.files = world.project.files.filter((name) => name !== STOCK);
  assert.deepEqual(await said(), ["layout_moved", ["src/screens/stock"]], "one that is gone");
  world.project.files.push("src/screens/store/Stock.tsx");
  world.draw("src/screens/store/Stock.tsx", "Section");
  assert.deepEqual(await said(), ["layout_moved", ["src/screens/stock", "src/screens/store"]], "one with another name is two");
  assert.equal((await world.stage("approved", { said: "ok" })).code, "layout_moved", "nor is the yes from before a yes to this");
  assert.equal(world.saved().theme, null);
});

test("back to the layout, and what the person said of the typeface stays", async () => {
  const world = await approved({ colours: true, design: { own_font: "use our Lexend" } });
  assert.equal(world.saved().began_with_theme, true);
  await world.stage("themed", { theme: "coral" });
  world.files.set(DESIGN_FILE, JSON.stringify({ ...world.saved(), finished: "2026-03-10", without: { data: "a demo" } }));
  const back = await world.stage("layout");
  assert.equal(back.stage.state, "layout");
  assert.deepEqual(world.saved(), { layout: "draft", approved: "2026-03-10", theme: null, own_font: "use our Lexend", began_with_theme: true });
  world.draw(ORDERS, "Table");
  world.clock.set("2026-03-12T09:00:00");
  assert.equal((await world.stage("approved", { said: "better" })).stage.state, "theme", "the theme is gone through once more");
  assert.equal(world.saved().approved, "2026-03-12");
});

test("a file that cannot be used is said to be so, and is never written over", async () => {
  const bad = { "{": DESIGN_FILE, "[]": DESIGN_FILE, "null": DESIGN_FILE, '{"layout":"draft","colour":1}': "colour", '{"layout":"yes"}': "layout", "{}": undefined, '{"theme":null}': "layout", '{"layout":"approved","screens":{}}': "approved", '{"layout":"approved","approved":"2026-03-10"}': "screens", '{"layout":"approved","approved":"2026-03-10","screens":{"a":"x"}}': "screens", '{"layout":"approved","approved":"2026-03-10","screens":{"a":123456}}': "screens", '{"layout":"approved","approved":"2026-03-10","screens":{}}': "said", '{"layout":"approved","approved":"2026-03-10","screens":{},"said":" "}': "said", '{"layout":"draft","theme":"coral"}': "theme", '{"layout":"draft","own_font":""}': "own_font", '{"layout":"draft","began_with_theme":"yes"}': "began_with_theme", '{"layout":"draft","approved":"today"}': "approved", '{"layout":"draft","said":7}': "said", '{"layout":"draft","finished":"2026-03-10"}': "finished", '{"layout":"draft","without":[]}': "without", '{"layout":"draft","without":{"speed":"no"}}': "without", '{"layout":"draft","without":{"data":" "}}': "without", '{"layout":"draft","without":null}': undefined };
  const all = { layout: "approved", approved: "2026-03-10", screens: {}, said: "ok", theme: "coral" };
  bad[JSON.stringify({ ...all, finished: "today" })] = "finished";
  bad[JSON.stringify({ ...all, theme: null, finished: "2026-03-10" })] = "finished";
  for (const [text, field] of Object.entries(bad)) {
    const read = readDesign(text);
    assert.deepEqual([read.state, read.field], field === undefined ? [text === "{}" ? "none" : "layout", undefined] : ["bad_design_file", field], text);
    if (field === undefined) continue;
    const world = worldWith({ design: text });
    const told = await world.stage("layout");
    assert.deepEqual([told.code, told.field, world.files.get(DESIGN_FILE)], ["bad_design_file", field, text]);
    assert.deepEqual(await world.start(), { state: "bad_design_file", page: "/skill/references/layout.md", field });
  }
  const folder = worldWith();
  const deps = folder.as(100);
  deps.apps.read = async (_root, names) => {
    if (names.includes(DESIGN_FILE)) throw new Error("is no file");
    return new Map(names.map((name) => [name, folder.files.get(name) ?? null]));
  };
  assert.deepEqual([(await folder.stage("layout", {}, deps)).code, folder.files.has(DESIGN_FILE)], ["bad_design_file", false]);
});

test("what cannot be written is said, with the reason", async () => {
  for (const code of ["outside", "denied", "failed"]) {
    const world = worldWith();
    world.refuses = { [DESIGN_FILE]: code };
    assert.deepEqual([(await world.stage("layout")).code, world.saved()], [code, null]);
  }
});

test("a file of the app that is saved while it is read keeps the yes from being written down", async () => {
  for (const [to, facts] of [["approved", { said: "ok" }], ["themed", { theme: "coral" }], ["finished"]]) {
    const world = to === "finished" ? await themed() : to === "themed" ? await approved() : worldWith({ design: { layout: "draft", theme: null } });
    const text = world.files.get(DESIGN_FILE);
    world.checks.read = () => world.files.set("src/ui/new.tsx", "saved meanwhile");
    assert.deepEqual([(await world.stage(to, facts)).code, world.files.get(DESIGN_FILE)], ["changed_meanwhile", text], to);
  }
  const world = worldWith({ design: { layout: "draft", theme: null } });
  world.onRevise = () => world.files.set(DESIGN_FILE, '{"layout":"draft","theme":null,"own_font":"theirs"}');
  assert.deepEqual([(await world.stage("approved", { said: "ok" })).code, world.saved().own_font], ["changed_meanwhile", "theirs"]);
});

test("of two sessions at once the second one goes on from what the first has written, or says that it could not wait", async () => {
  const world = worldWith({ design: { layout: "draft", theme: null } });
  const [one, other] = await Promise.all([world.stage("approved", { said: "ok" }), world.stage("themed", { theme: "coral" }, world.as(200))]);
  assert.deepEqual([one.code, other.code, world.saved().theme], ["approved", "themed", "coral"]);
  const held = world.as(200).lockFor("stage-workappa");
  assert.ok(held.acquire("someone"));
  const from = world.clock.now();
  assert.deepEqual([(await world.stage("layout")).code, world.saved().theme], ["busy", "coral"]);
  assert.ok(world.clock.now() - from >= 10_000);
});

test("there is nothing to do for what is no app, and nothing is done in the middle of a repair", async () => {
  const world = worldWith();
  world.app.kind = "none";
  assert.equal((await world.stage("layout")).code, "not_an_app");
  world.app.kind = "broken";
  assert.equal((await world.stage("layout")).code, "fix_manifest");
  world.app.kind = "app";
  world.store.broken = true;
  assert.equal((await world.stage("layout")).code, "state_unwritable");
  world.store.broken = false;
  world.store.write("app-workappa", { repair: { stage: "work" } });
  assert.equal((await world.stage("layout")).code, "repair_open");
});

test("only the folder of the app itself goes a step on, not that of a new one in it nor one around it", async () => {
  const world = worldWith({ design: { layout: "draft", theme: null } });
  const text = world.files.get(DESIGN_FILE);
  world.below = ["/work/app-a"];
  world.at = { "/work": { ...world.app, kind: "none", root: null } };
  for (const target of ["/work/app-a/examples/new", "/work"]) assert.deepEqual(await world.stage("approved", { said: "ok", target }), { status: "failed", code: "not_an_app" }, target);
  assert.equal(world.files.get(DESIGN_FILE), text);
});

test("a new app below another one has steps of its own", async () => {
  const world = worldWith({ design: { layout: "draft", theme: null } });
  const { app } = await start({ ...world.deps, whenTold: (work) => work() }, { target: "/work/app-a/examples/new", intent: "create", force: false, still: true, job: "s", until: Infinity });
  assert.deepEqual([app.kind, app.root, app.pages.length > 0], ["none", null, true], "nobody is sent to the folder of the other one");
  assert.deepEqual(world.store.list("watch-"), []);
  assert.equal((await world.start("create", "/work/app-a/examples/new")).state, "context");
  assert.equal((await world.start("change", "/work/app-a/src")).state, "layout");
});

test("whoever has checked the app owes nothing for the file that is written after it, and hears what is due", async () => {
  const world = await approved({ design: { layout: "draft", theme: null } });
  world.environment.ONE_SESSION = "s1";
  const { lease } = await world.verify("before");
  const clean = await world.verify("after", lease);
  assert.deepEqual([clean.code, clean.stage], ["clean", { state: "theme", page: "/skill/references/theme.md" }]);
  const owed = () => world.store.list("watch-").map((name) => world.store.read(name)).filter(({ seen, root }) => seen !== world.writtenAt[root]);
  assert.deepEqual(owed(), []);
  await world.stage("themed", { theme: "coral" });
  assert.deepEqual(owed(), [], "the machine has written it");
  world.files.set("src/ui/a.tsx", "by hand");
  assert.equal(owed().length > 0, true);
  const busy = await approved({ design: { layout: "draft", theme: null } });
  busy.environment.ONE_SESSION = "s1";
  assert.equal((await busy.verify("after", (await busy.verify("before")).lease)).code, "clean");
  busy.onRevise = () => busy.files.set("src/ui/b.tsx", "saved by somebody at that moment");
  await busy.stage("themed", { theme: "coral" });
  assert.equal(busy.store.list("watch-").map((name) => busy.store.read(name)).every(({ seen, root }) => seen !== busy.writtenAt[root]), true, "that is still to be checked");
  const both = await approved({ design: { layout: "draft", theme: null } });
  both.environment.ONE_SESSION = "s1";
  assert.equal((await both.verify("after", (await both.verify("before")).lease)).code, "clean");
  const deps = both.as(100);
  const { revise } = deps.apps;
  deps.apps.revise = async (...given) => {
    const answer = await revise(...given);
    both.files.set(DESIGN_FILE, JSON.stringify({ ...both.saved(), own_font: "theirs" }));
    return answer;
  };
  assert.equal((await both.stage("themed", { theme: "coral" }, deps)).code, "changed_meanwhile", "what it says is no longer what was written");
  assert.equal(both.store.list("watch-").map((name) => both.store.read(name)).every(({ seen, root }) => seen !== both.writtenAt[root]), true, "nor is this file theirs alone");
  const other = await themed();
  await other.stage("finished");
  assert.equal("stage" in (await other.verify("after")), false, "nothing is due any more");
});
