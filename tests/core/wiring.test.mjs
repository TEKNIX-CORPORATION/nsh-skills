import assert from "node:assert/strict";
import { test } from "node:test";
import { start } from "../../skills/nsh-app/scripts/core/start.mjs";
import { reminders } from "../../skills/nsh-app/scripts/core/wiring.mjs";
import { createWorld } from "../fakes/world.mjs";

const SHIM = ".agents/hooks/ask.mjs";
const LINE = "Use the skill `the-skill`. <!-- the-skill -->";
let jobs = 0;
const run = (world, { remove = false, pid = 100 } = {}) => reminders(world.as(pid), { target: "/work/app-a", remove, job: `put-${(jobs += 1)}` });
/** Only the agent called one says where its settings are, unless a test wants more. */
function app(files = {}, agents = ["one", "two"]) {
  const world = createWorld();
  world.agents = world.agents.filter(({ id }) => agents.includes(id));
  for (const [name, text] of Object.entries(files)) world.files.set(name, text);
  return world;
}
const filesIn = (world) => Object.fromEntries([...world.files].sort());

test("everything is put into an app at once, and is taken out again without a trace", async () => {
  const world = app();
  const done = await run(world);
  assert.deepEqual([done.status, done.code, done.files, done.left, done.trust], ["ok", "added", [SHIM, ".one/settings", ".two/settings", "AGENTS.md"], [], ["trust it"]]);
  assert.deepEqual(filesIn(world), { [SHIM]: "// Ours. 2\n", ".one/settings": "hook one\n", ".two/settings": "hook two\n", "AGENTS.md": `${LINE}\n` });
  assert.deepEqual(world.store.read("place-workappa"), { root: "/work/app-a", entry: "/skill/scripts/hook.mjs" }, "the file in the app finds the skill by this");
  const again = await run(world);
  assert.deepEqual([again.code, again.files, again.trust], ["nothing_to_do", [], []]);
  const gone = await run(world, { remove: true });
  assert.deepEqual([gone.status, gone.code, gone.files.at(-1)], ["ok", "removed", SHIM], "the file goes last: until then something runs it");
  assert.deepEqual(filesIn(world), {});
  assert.deepEqual([(await run(world, { remove: true })).code], ["nothing_to_do"]);
});

test("the line stands apart from what is there, and comes out as if it had never been", async () => {
  for (const text of ["# Mine\n", "# Mine", "# Mine\r\n\r\n- a\r\n", "a\r\nb", "\n", "# Mine\n\n\n", "﻿# Mine\n"]) {
    const world = app({ "AGENTS.md": text });
    await run(world);
    const now = world.files.get("AGENTS.md");
    assert.ok(now.startsWith(text) && now.includes(LINE), JSON.stringify(now));
    assert.match(now.slice(text.length), /^(\r?\n){1,2}Use/);
    assert.equal(now.includes("\r\n"), text.includes("\r\n"));
    await run(world, { remove: true });
    assert.equal(world.files.get("AGENTS.md"), text, JSON.stringify(text));
  }
});

test("what was written after the line stays when it goes", async () => {
  const world = app({ "AGENTS.md": "# Mine\n" });
  await run(world);
  world.files.set("AGENTS.md", `${world.files.get("AGENTS.md")}\n## More\n`);
  await run(world, { remove: true });
  assert.equal(world.files.get("AGENTS.md"), "# Mine\n\n## More\n");
});

test("a text that shows the mark, or our line set in, keeps both when ours goes", async () => {
  const shown = "# How\n\n```md\n<!-- the-skill -->\nNotes <!-- the-skill -->\n  - `the-skill` <!-- the-skill -->\n`the-skill` <!-- the-skill --> and more\n```\n";
  const bare = app({ "AGENTS.md": shown });
  const gone = await run(bare, { remove: true });
  assert.deepEqual([gone.code, gone.left, bare.files.get("AGENTS.md")], ["nothing_to_do", [], shown], "nothing was ever put in");
  const world = app({ "AGENTS.md": "# Mine\n" });
  await run(world);
  world.files.set("AGENTS.md", `${world.files.get("AGENTS.md")}${shown}`);
  assert.equal((await run(world, { remove: true })).status, "ok");
  assert.equal(world.files.get("AGENTS.md"), `# Mine\n${shown}`);
  // As another version put it.
  for (const line of ["An older line on `the-skill`. <!-- the-skill -->", "`the-skill` is for this app. <!-- the-skill --> "]) {
    const old = app({ "AGENTS.md": `# Mine\n\n${line}\n` });
    await run(old, { remove: true });
    assert.equal(old.files.get("AGENTS.md"), "# Mine\n", line);
  }
});

test("instructions that lead to the skill already are left as they are, and none are made but the common ones", async () => {
  const files = { "AGENTS.md": "See the `the-skill` skill.\n", "ONE.md": "@AGENTS.md\n", "TWO.md": "# Two\n" };
  const world = app(files);
  const done = await run(world);
  assert.deepEqual(done.files.filter((name) => name.endsWith(".md")), ["TWO.md"]);
  assert.deepEqual([world.files.get("AGENTS.md"), world.files.get("ONE.md")], [files["AGENTS.md"], files["ONE.md"]]);
  for (const text of ["read @./AGENTS.md first", "use the-skill"]) {
    const other = app({ "ONE.md": text });
    await run(other);
    assert.equal(other.files.get("ONE.md"), text);
  }
  // Something else of nearly that name says nothing about the skill.
  const near = app({ "ONE.md": "This is my-the-skill-app, see AGENTS.md\n" });
  assert.ok((await run(near)).files.includes("ONE.md"));
  assert.equal(near.files.has("TWO.md"), false);
});

test("a line the person has put in other words is theirs, and still goes when they ask", async () => {
  const world = app({ "AGENTS.md": "# Mine\n\nPlease go by `the-skill`. <!-- the-skill -->\n" });
  const text = world.files.get("AGENTS.md");
  await run(world);
  assert.equal(world.files.get("AGENTS.md"), text);
  await run(world, { remove: true });
  assert.equal(world.files.get("AGENTS.md"), "# Mine\n");
});

test("what cannot be added to is left and named, and the rest is done", async () => {
  const world = app({ ".one/settings": "broken", "AGENTS.md": "ab\u0000c", "ONE.md": "a\uFFFDb" });
  const before = filesIn(world);
  const done = await run(world);
  assert.deepEqual([done.status, done.code], ["degraded", "partly"]);
  assert.deepEqual(done.left, [{ file: ".one/settings", code: "unreadable" }, { file: "AGENTS.md", code: "unreadable" }, { file: "ONE.md", code: "unreadable" }]);
  assert.deepEqual([done.files, done.trust], [[SHIM, ".two/settings"], []]);
  for (const name of Object.keys(before)) assert.equal(world.files.get(name), before[name]);
  const gone = await run(world, { remove: true });
  assert.deepEqual([gone.status, gone.code, filesIn(world)], ["ok", "removed", before], "nothing of ours was in those");
});

test("nothing is told to run a file that could not be placed or is somebody else's", async () => {
  const foreign = app({ [SHIM]: "// Mine.\n" });
  const done = await run(foreign);
  assert.deepEqual([done.left, done.files], [[{ file: SHIM, code: "not_ours" }], ["AGENTS.md"]]);
  assert.equal(foreign.files.get(SHIM), "// Mine.\n");
  await run(foreign, { remove: true });
  assert.deepEqual(filesIn(foreign), { [SHIM]: "// Mine.\n" });
  const denied = app();
  denied.refuses = { [SHIM]: "outside" };
  assert.deepEqual([(await run(denied)).left, denied.files.has(".one/settings")], [[{ file: SHIM, code: "outside" }], false]);
});

test("cut short in the middle, the same command brings the rest", async () => {
  const world = app();
  world.refuses = { ".two/settings": "denied" };
  const first = await run(world);
  assert.deepEqual([first.code, first.left], ["partly", [{ file: ".two/settings", code: "denied" }]]);
  world.refuses = {};
  const second = await run(world);
  assert.deepEqual([second.code, second.files], ["added", [".two/settings"]]);
});

test("an older file of ours is replaced", async () => {
  const world = app({ [SHIM]: "// Ours. 1\n" });
  assert.ok((await run(world)).files.includes(SHIM));
  assert.equal(world.files.get(SHIM), "// Ours. 2\n");
});

test("what the person saves in that very moment is not written over", async () => {
  const world = app({ ".one/settings": "a\n" });
  world.onRevise = (name) => name === ".one/settings" && world.files.set(name, "a\nb\n");
  assert.deepEqual((await run(world)).left, [{ file: ".one/settings", code: "changed_meanwhile" }]);
  assert.equal(world.files.get(".one/settings"), "a\nb\n");
});

test("a hook of ours that cannot be taken out is named, also where it does not run the file", async () => {
  const world = app();
  await run(world);
  world.refuses = { ".one/settings": "denied" };
  const gone = await run(world, { remove: true });
  assert.deepEqual([gone.status, gone.code, gone.left], ["degraded", "partly", [{ file: ".one/settings", code: "denied" }]]);
  assert.deepEqual([world.files.has(SHIM), world.files.get(".one/settings")], [false, "hook one\n"]);
  // An editor that still had the old text puts it back right after it was taken out.
  const other = app();
  await run(other);
  const { take } = other.agents[0].wiring;
  let asked = 0;
  other.agents[0].wiring.take = (text) => {
    if ((asked += 1) === 1) queueMicrotask(() => queueMicrotask(() => queueMicrotask(() => other.files.set(".one/settings", text))));
    return take(text);
  };
  assert.deepEqual((await run(other, { remove: true })).left, [{ file: ".one/settings", code: "changed_meanwhile" }]);
});

test("a hook of ours in a file that is not plain text is named as left", async () => {
  const world = app();
  await run(world);
  world.files.set(".one/settings", "hook one\nmine: \uFFFD\n");
  world.files.set("ONE.md", "nothing of ours \uFFFD\n");
  const gone = await run(world, { remove: true });
  assert.deepEqual([gone.code, gone.left], ["partly", [{ file: ".one/settings", code: "unreadable" }]]);
  assert.equal(world.files.get(".one/settings"), "hook one\nmine: \uFFFD\n");
});

test("the file stays while anything still runs it, or nobody can tell", async () => {
  const stays = [
    ["one that cannot be read any more", (world) => world.files.set(".one/settings", "broken ask.mjs"), "unreadable"],
    ["one that may not be written", (world) => {
      world.files.set(".one/settings", "hook one\nask.mjs\n");
      world.refuses = { ".one/settings": "denied" };
    }, "denied"],
    ["a hook of the person's own that runs it", (world) => world.files.set(".one/settings", "hook one\nmine: ask.mjs\n"), null],
  ];
  for (const [what, prepare, code] of stays) {
    const world = app();
    await run(world);
    prepare(world);
    const gone = await run(world, { remove: true });
    assert.deepEqual(gone.left, [...(code ? [{ file: ".one/settings", code }] : []), { file: SHIM, code: "still_used" }], what);
    assert.equal(world.files.has(SHIM), true, what);
    assert.equal(world.files.has(".two/settings"), false, what);
  }
});

test("two sessions at once: one of them does it", async () => {
  const world = app();
  let other = null;
  world.onRevise = async () => {
    world.onRevise = null;
    other = await run(world, { pid: 200 });
  };
  const done = await run(world);
  assert.deepEqual([done.code, other.status, other.code], ["added", "failed", "busy"]);
  assert.equal((await run(world, { pid: 200 })).code, "nothing_to_do", "and the lock is free again");
});

test("it is not done where it cannot or must not be", async () => {
  const cases = [
    [(world) => (world.app = { ...world.app, kind: "none", root: null }), "not_an_app"],
    [(world) => (world.app = { ...world.app, kind: "broken" }), "fix_manifest"],
    [(world) => world.store.write("settings", { reminders: false }), "switched_off"],
    [(world) => world.store.write("app-workappa", { v: 1, repair: { state: "open" } }), "repair_open"],
    [(world) => (world.store.broken = true), "state_unwritable"],
  ];
  for (const [prepare, code] of cases) {
    const world = app();
    prepare(world);
    const result = await run(world);
    assert.deepEqual([result.status, result.code, filesIn(world)], ["failed", code, {}]);
  }
  const off = app();
  await run(off);
  off.store.write("settings", { reminders: false });
  assert.equal((await run(off, { remove: true })).code, "removed", "what is there can go all the same");
});

test("the person is asked about an app once, and not before they could hear it", async () => {
  const world = createWorld({ unasked: true, toolchain: { current: { version: "0.11.1", build: "bbb" } } });
  const begin = (change = {}, intent = "change") => start({ ...world.as(100), ...change }, { target: "/work/app-a", intent, force: false, job: `ask-${(jobs += 1)}`, until: world.clock.now() + 90_000 });
  // The answer was lost on its way.
  assert.deepEqual((await begin({ whenTold: () => {} })).steps, ["proceed", "offer_reminders"]);
  for (const intent of ["read", "create", "update"]) assert.equal((await begin({}, intent)).steps.includes("offer_reminders"), false, intent);
  assert.deepEqual((await begin()).steps, ["proceed", "offer_reminders"]);
  assert.deepEqual((await begin()).steps, ["proceed"]);
});

test("nobody is asked where the answer is known, something else comes first, or it could not be remembered", async () => {
  const cases = [
    ["it is there", (world) => world.files.set(SHIM, "x")],
    ["it is switched off", (world) => world.store.write("settings", { reminders: false })],
    ["a repair is due", (world) => (world.app.range = ">=0.1, <0.2"), "repair"],
    ["a repair is open", (world) => world.store.write("app-workappa", { v: 1, repair: { state: "open", path: "/x" } })],
    ["the manifest is broken", (world) => (world.app = { ...world.app, kind: "broken" })],
    ["there is no app", (world) => (world.app = { ...world.app, kind: "none", root: null })],
    ["the state cannot be written", (world) => (world.store.broken = true)],
  ];
  for (const [what, prepare, first] of cases) {
    const world = createWorld({ unasked: true, toolchain: { current: { version: "0.11.1", build: "bbb" } } });
    prepare(world);
    const { steps } = await start(world.as(100), { target: "/work/app-a", intent: "change", force: false, job: "ask-x", until: world.clock.now() + 90_000 });
    assert.ok(steps.length > 0 && !steps.includes("offer_reminders") && [undefined, steps[0]].includes(first), `${what}: ${steps}`);
  }
});
