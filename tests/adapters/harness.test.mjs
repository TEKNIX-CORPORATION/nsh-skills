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

/** Opens a pretended app through the harness: `calls` is what reached it, `said` what the harness told. */
async function opened(run = {}, options = {}, parts = null, { controls = [], ...change } = {}) {
  const said = [];
  const calls = [];
  let width = 0;
  const step = (name) => (...words) => {
    calls.push([name, ...words]);
    width += 1;
    return Promise.resolve(name);
  };
  const app = {
    layoutTree: () => parts ?? [{ type: "view", frame: { x: 0, y: 0, width, height: 1 } }],
    texts: () => [],
    press: step("press"),
    setReservedRegions: step("setReservedRegions"),
    count: (role) => controls.filter(([own]) => role === `role:${own}`).length,
    layout: (asked) => {
      const [, role, at] = /^role:(\w+) >> nth=(\d+)$/.exec(asked);
      return controls.filter(([own]) => own === role)[at][1];
    },
    ...change,
    setViewport: step("setViewport"),
    clock: { runFor: step("runFor") },
    keyboard: null,
    window: (id) => ({ pressClose: step(`close ${id}`), state: () => "open" }),
  };
  const name = `harness-${(count += 1)}`;
  globalThis[name] = { say: (line) => said.push(JSON.parse(line)), open: async (...words) => (calls.push(["open", ...words]), app) };
  const text = readFileSync(new URL("../../skills/nsh-app/scripts/adapters/local-fit/harness.ts", import.meta.url), "utf8")
    .replace(/^import .*;\nexport \* .*;$/m, `const openApp = globalThis[${JSON.stringify(name)}].open;`)
    .replace("__RUN__", () => JSON.stringify({ ...RUN, ...run }))
    .replace("console.log(", `globalThis[${JSON.stringify(name)}].say(`);
  const file = path.join(box, `${name}.mjs`);
  writeFileSync(file, nodeModule.stripTypeScriptTypes(text));
  const { open } = await import(pathToFileURL(file));
  return { app: await open("../App.tsx", options), calls, said };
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

test("harness: where something can be pressed is told at a size with a fold, also of two with the same name, and nowhere else", { skip }, async () => {
  const frame = (x, more = {}) => ({ x, y: 0, width: 44.04, height: 44, hidden: false, clipped: false, ...more });
  const controls = [["button", frame(1)], ["button", frame(456)], ["tab", frame(3)], ["button", frame(9, { hidden: true })], ["header", frame(5)]];
  const { said } = await opened({ regions: FOLD }, {}, null, { controls });
  assert.deepEqual(said[0].controls, [[1, 0, 44, 44], [456, 0, 44, 44], [3, 0, 44, 44]]);
  assert.equal("controls" in (await opened({}, {}, null, { controls })).said[0], false);
  const again = await opened({ regions: FOLD, again: true }, {}, null, { controls });
  await again.app.setViewport(500, 400);
  assert.equal("controls" in again.said[0], false, "its window has no fold there");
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
