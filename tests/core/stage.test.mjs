import assert from "node:assert/strict";
import { test } from "node:test";
import { DESIGN_FILE, readDesign } from "../../skills/nsh-app/scripts/core/design.mjs";
import { privateLines } from "../../skills/nsh-app/scripts/core/private.mjs";
import { HEADINGS, missingIn, stage } from "../../skills/nsh-app/scripts/core/stage.mjs";
import { start } from "../../skills/nsh-app/scripts/core/start.mjs";
import { verify } from "../../skills/nsh-app/scripts/core/verify.mjs";
import { createWorld } from "../fakes/world.mjs";

const CONTEXT = `# Till\n\n${HEADINGS.map((heading) => `## ${heading}\nSomething about it.\n`).join("\n")}`;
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
  world.draw = (file, ...names) => world.checks.facts.set(file, drawing(world, ...names));
  for (const [file, names] of Object.entries(screens)) world.draw(file, ...names);
  if (colours) world.project.design.theme.light = { primary: { value: "#0055aa", line: 7 } };
  // What the app says changes with its files.
  world.writtenAt = new Proxy({}, { get: () => JSON.stringify([...world.files].filter(([name]) => !name.endsWith(".md"))) });
  world.saysBesides = (besides) => JSON.stringify([...world.files].filter(([name]) => !name.endsWith(".md") && !besides.includes(name)));
  world.saved = () => JSON.parse(world.files.get(DESIGN_FILE) ?? "null");
  let jobs = 0;
  world.stage = (to, facts = {}, as = world.as(100)) => stage(as, { target: "/work/app-a", to, job: `stage-${(jobs += 1)}`, ...facts });
  world.start = async (intent = "change", target = "/work/app-a") => (await start({ ...world.deps, whenTold: (work) => work() }, { target, intent, force: false, still: true, job: "s", until: Infinity })).app.stage;
  world.verify = (phase, lease = null) => verify(world.deps, { target: "/work/app-a", phase, only: null, lease, job: `verify-${(jobs += 1)}` });
  return world;
}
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
  const done = await world.stage("themed", { theme: "coral" });
  assert.deepEqual([done.code, done.stage, await world.start()], ["themed", { state: "done", theme: "coral" }, { state: "done", theme: "coral" }]);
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
  assert.equal((await done.stage("themed", { theme: "daisy-days" })).stage.theme, "daisy-days", "another theme later on");
  for (const [to, facts] of [["done"], [undefined], ["layout", { said: "ok" }], ["approved", { said: "ok", theme: "coral" }], ["themed", { theme: "coral", said: "ok" }]]) assert.equal((await done.stage(to, facts)).code, "bad_request");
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
  const back = await world.stage("layout");
  assert.equal(back.stage.state, "layout");
  assert.deepEqual(world.saved(), { layout: "draft", approved: "2026-03-10", theme: null, own_font: "use our Lexend", began_with_theme: true });
  world.draw(ORDERS, "Table");
  world.clock.set("2026-03-12T09:00:00");
  assert.equal((await world.stage("approved", { said: "better" })).stage.state, "theme", "the theme is gone through once more");
  assert.equal(world.saved().approved, "2026-03-12");
});

test("a file that cannot be used is said to be so, and is never written over", async () => {
  const bad = { "{": DESIGN_FILE, "[]": DESIGN_FILE, "null": DESIGN_FILE, '{"layout":"draft","colour":1}': "colour", '{"layout":"yes"}': "layout", "{}": undefined, '{"theme":null}': "layout", '{"layout":"approved","screens":{}}': "approved", '{"layout":"approved","approved":"2026-03-10"}': "screens", '{"layout":"approved","approved":"2026-03-10","screens":{"a":"x"}}': "screens", '{"layout":"approved","approved":"2026-03-10","screens":{"a":123456}}': "screens", '{"layout":"approved","approved":"2026-03-10","screens":{}}': "said", '{"layout":"approved","approved":"2026-03-10","screens":{},"said":" "}': "said", '{"layout":"draft","theme":"coral"}': "theme", '{"layout":"draft","own_font":""}': "own_font", '{"layout":"draft","began_with_theme":"yes"}': "began_with_theme", '{"layout":"draft","approved":"today"}': "approved", '{"layout":"draft","said":7}': "said" };
  for (const [text, field] of Object.entries(bad)) {
    const read = readDesign(text);
    assert.deepEqual([read.state, read.field], field === undefined ? ["none", undefined] : ["bad_design_file", field], text);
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
  for (const [to, facts] of [["approved", { said: "ok" }], ["themed", { theme: "coral" }]]) {
    const world = to === "themed" ? await approved() : worldWith({ design: { layout: "draft", theme: null } });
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
  const other = await approved();
  await other.stage("themed", { theme: "none" });
  assert.equal("stage" in (await other.verify("after")), false, "nothing is due any more");
});
