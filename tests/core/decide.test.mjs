import assert from "node:assert/strict";
import { test } from "node:test";
import { start } from "../../skills/nsh-app/scripts/core/start.mjs";
import { verify } from "../../skills/nsh-app/scripts/core/verify.mjs";
import { createWorld } from "../fakes/world.mjs";

const ask = (world, intent, extra = {}) => start(world.deps, { target: "/x", intent, force: false, job: `j${Math.random()}`, until: world.clock.now() + 90_000, ...extra });
const OLD = { kind: "app", root: "/work/app-a", range: ">=0.9, <0.10", rangeInvalid: false };
const NO_APP = { kind: "none", root: null, range: null, rangeInvalid: false };

function troubled(repairState = "staged") {
  const world = createWorld();
  world.app = { ...OLD };
  world.store.write("app-workappa", { repair: { state: repairState, path: "/kept/old/bin/tool" } });
  return world;
}

test("everything due at once: the unfinished repair comes first, with its own toolchain and no upgrade", async () => {
  const world = troubled();
  const result = await ask(world, "change");
  assert.deepEqual(result.steps, ["resume_repair", "proceed"]);
  assert.equal(result.toolchain.path, "/kept/old/bin/tool");
  assert.equal(result.toolchain.version, "0.10.1");
  assert.deepEqual(world.toolchain.calls, []);
});

test("a build that lies where none are kept is neither tried nor named, whoever wrote it down", async () => {
  for (const path of ["/tmp/anybody/bin/tool", "/state/records/tool", "", 7, null]) {
    const kept = createWorld();
    kept.app = { ...OLD };
    await ask(kept, "change");
    kept.store.write("app-workappa", { fallback: { path, id: "0.9.0-old", version: "0.9.0", failedOn: "0.11.1-bbb", pins: "p1", day: kept.clock.day() } });
    const served = await ask(kept, "change");
    assert.deepEqual([served.toolchain.path, served.toolchain.version, kept.toolchain.tried], ["/opt/tool/bin/tool", "0.11.1", []], String(path));

    const mended = troubled();
    mended.store.write("app-workappa", { repair: { state: "staged", path } });
    const resumed = await ask(mended, "change");
    assert.deepEqual([resumed.steps, resumed.toolchain.path, mended.toolchain.tried], [["resume_repair", "proceed"], "/opt/tool/bin/tool", []], String(path));
  }
});

test("asked only to update, a broken app with an unfinished repair is left alone and the reason is told", async () => {
  const world = troubled("applying");
  assert.deepEqual((await ask(world, "update")).steps, ["report_blocked_update"]);
  assert.deepEqual(world.toolchain.calls, []);
});

test("asked only to update, an app that no longer fits is not repaired", async () => {
  const world = createWorld();
  world.app = { ...OLD };
  const result = await ask(world, "update");
  assert.deepEqual(result.steps, ["report_update"]);
  assert.equal(result.update.code, "upgraded");
});

test("reading has no side effect even when everything is due", async () => {
  // One app has an unfinished repair, which alone would hold the update back; the other has nothing.
  for (const world of [troubled(), createWorld()]) await readsOnly(world);
});

async function readsOnly(world) {
  const before = JSON.stringify([...world.store.files]);
  assert.deepEqual((await ask(world, "read", { force: true })).steps, ["read_only"]);
  assert.equal(JSON.stringify([...world.store.files]), before);
  assert.deepEqual([world.toolchain.calls, world.processes.launches], [[], 0]);
}

test("a conflict left by a repair is settled before anything else, and the toolchain waits for it", async () => {
  const world = troubled("conflict");
  assert.deepEqual((await ask(world, "change")).steps, ["report_conflict"]);
  assert.deepEqual((await ask(world, "update", { force: true })).steps, ["report_blocked_update"]);
  assert.deepEqual(world.toolchain.calls, []);
});

test("an app that was last fine on another build is looked at again, whether it declares a range or not", async () => {
  for (const range of [null, ">=0.10"]) {
    const world = createWorld();
    world.app = { ...OLD, range };
    await ask(world, "change");
    world.store.write("app-workappa", { clean: { build: "0.10.1-aaa", known: {} } });
    assert.deepEqual((await ask(world, "change")).steps, ["repair", "proceed"]);
    world.store.write("app-workappa", { clean: { build: "0.11.1-bbb", known: {} } });
    assert.deepEqual((await ask(world, "change")).steps, ["proceed"], "once is enough");
  }
});

test("a repair that cannot be done is told, and tried again when something about it changed", async () => {
  const world = createWorld();
  world.app = { ...OLD };
  await ask(world, "change");
  world.store.write("app-workappa", { unfit: { failedOn: "0.11.1-bbb", pins: "p1", day: "2026-03-10", code: "leads_outside" } });
  assert.deepEqual((await ask(world, "change")).steps, ["report_unfit", "proceed"]);
  world.pins = "p2";
  assert.deepEqual((await ask(world, "change")).steps, ["repair", "proceed"]);
});

test("outside an app only creating and updating do anything", async () => {
  const world = createWorld();
  world.app = NO_APP;
  assert.deepEqual((await ask(world, "change")).steps, ["nothing_to_do"]);
  assert.deepEqual(world.toolchain.calls, []);
  assert.deepEqual((await ask(world, "create")).steps, ["proceed"]);
});

test("asked from the top of a repository: the only app below is the one that is meant, and of several none is guessed", async () => {
  const world = createWorld();
  world.at = { "/x": NO_APP };
  world.below = ["/work/app-a"];
  const { steps, app, apps } = await ask(world, "change");
  assert.deepEqual([steps, app.root, apps], [["proceed"], "/work/app-a", undefined]);
  assert.equal((await ask(world, "read")).app.root, "/work/app-a");
  assert.equal((await ask(world, "create")).app.root, null, "a new one beside it is not the one that is there");
  const call = { target: "/x", job: "j1" };
  assert.equal((await verify(world.deps, { ...call, phase: "before", only: null })).code, "noted");
  assert.deepEqual(world.processes.kinds.filter((kind) => kind === "verify").length, 1);

  const many = createWorld();
  many.at = { "/x": NO_APP };
  many.below = ["/work/app-a", "/work/app-b"];
  const asked = await ask(many, "change");
  assert.deepEqual([asked.status, asked.code, asked.steps, asked.apps, asked.app.root], ["ok", "which_app", ["which_app"], many.below, null]);
  const looked = await ask(many, "read");
  assert.deepEqual([looked.steps, looked.apps], [["read_only"], many.below]);
  assert.equal((await verify(many.deps, { ...call, phase: "before", only: null })).code, "nothing_to_do");
  assert.deepEqual(many.toolchain.calls, []);
});

test("a manifest that cannot be read is fixed before anything is judged by it", async () => {
  const world = createWorld();
  world.app = { kind: "broken", root: "/work/app-a", range: null, rangeInvalid: false };
  assert.deepEqual((await ask(world, "change")).steps, ["fix_manifest", "proceed"]);
  world.app = { ...OLD, range: ">=0.10 <0.12" };
  const npmStyle = await ask(world, "change");
  assert.deepEqual([npmStyle.steps[0], npmStyle.app.range, npmStyle.app.fits], ["fix_manifest", null, null]);
});

test("the answer names the kinds of devices an app is made for, as its manifest has them", async () => {
  const world = createWorld();
  const named = async (design) => {
    world.app = { ...OLD, design };
    return (await ask(world, "read")).app.platforms;
  };
  assert.deepEqual(await named({ platforms: ["phone", "desk"], window: null }), ["desk", "phone"]);
  assert.deepEqual(await named({ platforms: ["phone"], window: { title: "It" } }), ["phone"]);
  assert.deepEqual(await named({ platforms: [], window: {} }), ["desk"]);
  // It does not say, or nobody could read it.
  assert.deepEqual(await named({ platforms: [], window: null }), []);
  world.app = { kind: "broken", root: "/work/app-a", range: null, rangeInvalid: false };
  assert.deepEqual((await ask(world, "change")).app.platforms, []);
});

test("the answer gives the pages to read about its screens: the common one, the one about words, and only those of its own devices", async () => {
  const world = createWorld();
  const page = (name) => `/skill/references/${name}.md`;
  const pages = async (app, intent = "read") => {
    world.app = app;
    return (await ask(world, intent)).app.pages;
  };
  const made = (platforms, window = null) => ({ ...OLD, design: { platforms, window } });
  assert.deepEqual(await pages(made(["phone"])), [page("design"), page("add-ons/words"), page("platforms/phone")]);
  assert.deepEqual(await pages(made([], {}), "change"), [page("design"), page("add-ons/words"), page("platforms/desk")]);
  assert.deepEqual(await pages(made(["phone", "desk"])), [page("design"), page("add-ons/words"), page("platforms/desk"), page("platforms/phone")]);
  // The common page says how to tell where the app does not.
  assert.deepEqual(await pages(made([])), [page("design"), page("add-ons/words")]);
  assert.deepEqual(await pages({ kind: "broken", root: "/work/app-a", range: null, rangeInvalid: false }, "change"), [page("design"), page("add-ons/words")]);
  assert.deepEqual(await pages(NO_APP, "create"), [page("design"), page("add-ons/words")]);
  assert.deepEqual([await pages(NO_APP, "change"), await pages(NO_APP)], [[], []], "no app, nothing to read");
});

test("an app that declares no range fits", async () => {
  const world = createWorld();
  world.app = { ...OLD, range: null };
  assert.deepEqual((await ask(world, "change")).steps, ["proceed"]);
});

test("a fallback is reused, until the toolchain, the app or the day changes", async () => {
  const world = createWorld();
  world.app = { ...OLD };
  await ask(world, "change");
  const fallback = { path: "/kept/0.9/bin/tool", id: "0.9.0-old", version: "0.9.0", failedOn: "0.11.1-bbb", pins: "p1", day: "2026-03-10" };
  world.store.write("app-workappa", { fallback });
  const held = await ask(world, "change");
  assert.deepEqual([held.steps, held.toolchain.path, held.toolchain.version], [["use_fallback", "proceed"], "/kept/0.9/bin/tool", "0.9.0"]);
  world.fingerprint = "f2";
  assert.deepEqual((await ask(world, "change")).steps, ["use_fallback", "proceed"], "work on its code is no reason to try again");

  world.pins = "p2";
  assert.deepEqual((await ask(world, "change")).steps, ["repair", "proceed"]);
  world.pins = "p1";
  world.toolchain.runs = async () => false;
  assert.deepEqual((await ask(world, "change")).steps, ["repair", "proceed"]);
  world.toolchain.runs = async () => true;
  world.toolchain.published = { version: "0.11.2", build: "ccc" };
  assert.deepEqual((await ask(world, "change", { force: true })).steps, ["repair", "proceed"]);
  world.store.write("app-workappa", { fallback: { ...fallback, failedOn: "0.11.2-ccc" } });
  assert.deepEqual((await ask(world, "change")).steps, ["use_fallback", "proceed"]);
  world.clock.set("2026-03-11T09:00:00");
  assert.deepEqual((await ask(world, "change")).steps, ["repair", "proceed"]);
});

test("no toolchain and no way to get one is said plainly", async () => {
  const world = createWorld({ toolchain: { missing: true, can: { install: false } } });
  const result = await ask(world, "change");
  assert.deepEqual([result.status, result.steps, result.toolchain], ["degraded", ["report_missing_toolchain"], null]);
});

test("an unknown intent is refused before anything happens", async () => {
  const world = createWorld();
  for (const intent of [undefined, "", "delete", "READ"]) {
    assert.equal((await ask(world, intent)).code, "bad_intent");
  }
  assert.deepEqual(world.toolchain.calls, []);
});
