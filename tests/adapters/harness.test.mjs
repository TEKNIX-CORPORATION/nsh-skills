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
async function opened(run = {}, options = {}, parts = null) {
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
