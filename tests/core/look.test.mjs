import assert from "node:assert/strict";
import { test } from "node:test";
import { look } from "../../skills/nsh-app/scripts/core/look.mjs";
import { createWorld } from "../fakes/world.mjs";

const RULES = ["raw_text_style", "repeated_block", "library_in_screen", "unread_file"];
/** An app of screens whose texts are what each test says: `{ file: [[line, class words]] }`. */
function app(screens = {}) {
  const world = createWorld();
  const { facts, plain, ports } = world.checks;
  ports.auditRules.fixes = { ...ports.auditRules.fixes, ...Object.fromEntries(RULES.map((rule) => [rule, `Mend ${rule}.`])) };
  world.project = { ...world.project, files: ["App.tsx", ...Object.keys(screens)] };
  for (const [file, texts] of Object.entries(screens)) facts.set(file, { ...plain, look: { ...plain.look, texts: texts.map(([line, text]) => ({ line, text })) } });
  world.deps = world.as(100);
  return world;
}
const run = (world, rule = null) => look(world.as(100), { target: "/work/app-a", rule });

test("a look says how often each rule is broken, where most, and what to do, and leaves nothing behind", async () => {
  const world = app({ "src/screens/a/A.tsx": [[3, "text-xs font-bold leading-4"], [3, "text-xs"], [9, "text-xs"]], "src/screens/b/B.tsx": [[1, "text-sm"]] });
  world.checks.repeats = { ok: true, value: [] };
  const before = JSON.stringify([...world.store.files]);
  const seen = await run(world);
  assert.deepEqual([seen.status, seen.code, seen.audit, seen.app, seen.places, seen.more], ["ok", "found", "done", "/work/app-a", 3, 0]);
  assert.deepEqual(seen.rules, { raw_text_style: { places: 3, files: { "src/screens/a/A.tsx": 2, "src/screens/b/B.tsx": 1 }, more_files: 0, fix: "Mend raw_text_style." } });
  assert.deepEqual(seen.found[0], { rule: "raw_text_style", file: "src/screens/a/A.tsx", lines: [3, 9], count: 3, text: "text-xs" });
  assert.equal(JSON.stringify([...world.store.files]), before, "no note, no lease, nobody owes a check");
  assert.deepEqual([world.processes.kinds, world.checks.calls], [[], []], "nothing of the toolchain is run");
});

test("one rule at a time, and what is not listed is counted", async () => {
  const many = Object.fromEntries(Array.from({ length: 130 }, (_, at) => [`src/screens/s${at}/S.tsx`, [[1, "text-xs"]]]));
  const world = app(many);
  const seen = await run(world);
  assert.deepEqual([seen.found.length, seen.more, seen.places], [100, 30, 130]);
  assert.deepEqual([Object.keys(seen.rules.raw_text_style.files).length, seen.rules.raw_text_style.more_files], [12, 118]);
  assert.deepEqual([(await run(world, "raw_text_style")).places, (await run(world, "repeated_block")).code], [130, "nothing_found"]);
  assert.deepEqual([(await run(world, "nonsense")).code, (await run(world, "constructor")).code], ["bad_request", "bad_request"]);
});

test("a look at part of an app is not called more than that", async () => {
  const world = app({ "src/screens/a/A.tsx": [[3, "text-xs"]] });
  world.checks.facts.set("App.tsx", { ...world.checks.plain, complete: false });
  const seen = await run(world);
  assert.deepEqual([seen.status, seen.code, seen.audit, seen.places], ["degraded", "partly_looked", "unread_file", 2]);
  const half = app({});
  half.checks.ports.repeats.repeats = async () => ({ ok: false, code: "offline" });
  const other = await run(half);
  assert.deepEqual([other.code, other.audit, other.found], ["partly_looked", "repeats_offline", []]);
  const none = app({});
  none.checks.ports.scanner.capabilities = () => ({ scan: false, look: false });
  assert.deepEqual([(await run(none)).code, (await run(none)).audit], ["partly_looked", "unsupported"]);
});

test("interface that nothing in the app leads to is named, for nobody has looked at it", async () => {
  const world = app({ "src/screens/a/A.tsx": [[3, "p-4"]], "side/Forgotten.tsx": [[3, "text-xs"]], "side/plain.ts": [] });
  world.project.entry = "src/App.tsx";
  world.project.files = ["src/App.tsx", "src/screens/a/A.tsx", "side/Forgotten.tsx", "side/plain.ts"];
  const seen = await run(world);
  assert.deepEqual([seen.code, seen.apart, seen.more_apart], ["nothing_found", ["side/Forgotten.tsx"], 0]);
  world.project.files.push(...Array.from({ length: 20 }, (_, at) => `side/F${at}.tsx`));
  assert.deepEqual([(await run(world)).apart.length, (await run(world)).more_apart], [12, 9]);
});

test("where there is no app to look at, that is said", async () => {
  for (const [change, code] of [[{ kind: "none", root: null }, "nothing_to_do"], [{ kind: "broken" }, "fix_manifest"]]) {
    const world = app({});
    Object.assign(world.app, change);
    assert.equal((await run(world)).code, code);
  }
  const shut = app({ "src/screens/a/A.tsx": [[3, "text-xs"]] });
  shut.store.broken = true;
  assert.deepEqual(await run(shut), { status: "failed", code: "state_unwritable" }, "an agent that may not write there is told what is in the way");
  const mended = app({});
  mended.store.write("app-workappa", { v: 1, repair: { state: "open" } });
  assert.equal((await run(mended)).code, "repair_open");
});
