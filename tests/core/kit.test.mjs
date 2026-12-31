import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { addKit } from "../../skills/nsh-app/scripts/core/kit.mjs";
import { createWorld } from "../fakes/world.mjs";

const NATIVE = { id: 1, repository: "acme/native", module: "native-kit", version: "1.0.0", native: true, components: [{ name: "Button" }] };
const PLAIN = { id: 2, repository: "acme/plain", module: "plain-kit", commit: "c".repeat(40), components: [{ name: "Button" }] };
const FILES = ["types.ts", "index.ts", "controls.tsx"];

function worldWith(files = {}, app = {}) {
  const world = createWorld();
  world.files = new Map(Object.entries(files));
  world.shipped.push(NATIVE, PLAIN);
  world.chosen.push({ id: 1, name: "acme/native", priority: 1, native: true }, { id: 2, name: "acme/plain", priority: 2 });
  Object.assign(world.app, app);
  world.project.files = Object.keys(files).filter((name) => /\.tsx?$/.test(name));
  world.kit = { mark: "// kit;", files: ["types.ts", "index.ts"], controls: "controls.tsx", bases: [{ id: 1, file: "for-native" }, { id: 2, file: "for-plain" }], text: (name) => `// kit; ${name}\n` };
  world.addKit = async () => {
    const deps = world.as(100);
    return addKit({ ...deps, ...deps.discovery, kit: world.kit, places: { ui: ["src/ui", "app/ui"], screens: ["src/screens"] } }, { target: "." });
  };
  return world;
}
const kitIn = (world, place) => FILES.map((name) => world.files.get(`${place}/${name}`));

test("a plain app gets the kit on the plain library, an app with native code on the native one", async () => {
  const plain = worldWith();
  const added = await plain.addKit();
  assert.deepEqual([added.status, added.code, added.place, added.added], ["ok", "added", "src/ui", FILES]);
  assert.deepEqual([added.library.module, added.library.installed, added.library.commit], ["plain-kit", false, PLAIN.commit]);
  assert.deepEqual(kitIn(plain, "src/ui"), ["// kit; types.ts\n", "// kit; index.ts\n", "// kit; for-plain\n"]);

  const native = worldWith({}, { native: true });
  assert.equal((await native.addKit()).library.module, "native-kit");
  assert.equal(native.files.get("src/ui/controls.tsx"), "// kit; for-native\n");

  const chosen = worldWith({}, { native: true, dependencies: ["plain-kit"] });
  const { library } = await chosen.addKit();
  assert.deepEqual([library.module, library.installed], ["plain-kit", true], "the library the app has already wins");
});

test("called again it adds nothing, and a file changed since stays changed", async () => {
  const world = worldWith();
  await world.addKit();
  world.files.set("src/ui/types.ts", "// kit; types.ts\nmine now\n");
  world.files.delete("src/ui/index.ts");
  const again = await world.addKit();
  assert.deepEqual([again.code, again.added], ["added", ["index.ts"]], "only what is missing");
  assert.equal(world.files.get("src/ui/types.ts"), "// kit; types.ts\nmine now\n");
  assert.equal((await world.addKit()).code, "already_there");
});

test("an app with an older kit is told what its own copies do not have, which the new files may need", async () => {
  const world = worldWith({ "src/ui/types.ts": "// kit;\nexport const WORDS = {\n  busy: \"Lädt\",\n};\nexport const mine = 1;\n", "src/ui/controls.tsx": "// kit;" });
  world.kit.text = (name) => (name === "types.ts" ? '// kit;\nexport const WORDS = {\n  busy: "Loading",\n  empty: "Nothing",\n  required: (label) => label,\n};\nexport function Skeleton() {}\n' : `// kit; ${name}\n`);
  const { added, lacks } = await world.addKit();
  assert.deepEqual([added, lacks], [["index.ts"], { "types.ts": ["Skeleton", "empty", "required"] }]);
  assert.match(world.files.get("src/ui/types.ts"), /Lädt/, "it is the app's");
  assert.deepEqual((await worldWith().addKit()).lacks, {});
});

const THERE = { "src/ui/types.ts": "// kit;", "src/ui/index.ts": "// kit;" };

test("called again it names the library its controls are built on, not the one that would be picked by now", async () => {
  const after = async (imports, { app = {}, text = "", read = {}, shipped } = {}) => {
    const world = worldWith({ ...THERE, "src/ui/controls.tsx": `// kit; ${text}` }, app);
    Object.assign(world.shop, { imports: { "src/ui/controls.tsx": imports } }, read);
    world.shop.can.look = read.look !== false;
    if (shipped) world.shipped.splice(0, 2, ...shipped);
    return (await world.addKit()).library;
  };
  const native = await after(["tool", "native-kit"]);
  assert.deepEqual([native.module, native.version, native.native, native.commit, native.installed], ["native-kit", "1.0.0", true, null, false], "also where it would not even be on offer");
  const plain = await after(["plain-kit"], { app: { native: true, dependencies: ["plain-kit"] } });
  assert.deepEqual([plain.module, plain.commit, plain.installed], ["plain-kit", PLAIN.commit, true]);
  assert.equal(await after(["my-plain-kit"]), null, "built on something of the user's own by now: nothing is said to be missing");
  assert.equal(await after(["native-kit"], { shipped: [] }), null);
  const both = ["native-kit", "plain-kit"];
  assert.deepEqual([(await after(both, { app: { dependencies: ["native-kit"] } })).module, (await after(both, { app: { dependencies: ["plain-kit"] } })).module], ["plain-kit", "native-kit"], "the one that is still missing");
  // Where nobody can read the file, its text is all there is to go by.
  const said = "import { Button } from 'plain-kit';";
  for (const read of [{ look: false }, { lookCode: "offline" }, { half: true }]) assert.deepEqual([(await after([], { text: said, read }))?.module, await after([], { text: "of plain-kit", read })], ["plain-kit", null], JSON.stringify(read));
});

test("a reader that fails is no reason not to answer", async () => {
  const world = worldWith({ ...THERE, "src/ui/controls.tsx": '// kit;\nimport "plain-kit";' });
  world.shop.can.look = true;
  world.shop.scanner.look = async () => {
    throw new Error("broken");
  };
  assert.equal((await world.addKit()).library.module, "plain-kit");
  assert.equal(world.logged.length, 1);
});

test("a library the app has in another release, or from somewhere else, is not said to be the one the kit was made for", async () => {
  const held = { name: "plain-kit", version: null, origin: "https://example.com/acme/plain", commit: PLAIN.commit };
  const told = async (packages, files = {}) => {
    const world = worldWith(files, { dependencies: ["plain-kit"] });
    world.shop.can.look = true;
    world.shop.imports["src/ui/controls.tsx"] = ["plain-kit"];
    world.lock = { state: "read", packages };
    const { library } = await world.addKit();
    return [library.installed, library.installed_differs ?? false];
  };
  for (const files of [{}, { ...THERE, "src/ui/controls.tsx": "// kit;" }]) {
    assert.deepEqual(await told([held], files), [true, false]);
    assert.deepEqual(await told([{ ...held, commit: "d".repeat(40) }], files), [true, true]);
    assert.deepEqual(await told([{ ...held, origin: "https://example.com/fork/plain" }], files), [true, true]);
  }
});

test("files of the app's own under the same names are left alone, and the kit goes beside them", async () => {
  const world = worldWith({ "src/ui/index.ts": "export const own = 1;\n" });
  const { place, added } = await world.addKit();
  assert.deepEqual([place, added], ["src/ui/kit", FILES]);
  assert.equal(world.files.get("src/ui/index.ts"), "export const own = 1;\n");
  assert.equal(world.files.has("src/ui/types.ts"), false);

  const full = worldWith({ "src/ui/index.ts": "own", "src/ui/kit/types.ts": "own" });
  assert.equal((await full.addKit()).code, "names_taken");
  assert.equal(full.files.size, 2);
});

test("the kit goes where the app keeps its shared blocks", async () => {
  assert.equal((await worldWith({ "app/ui/own.tsx": "x" }).addKit()).place, "app/ui");
  const world = worldWith();
  world.project.entry = "client/App.tsx";
  assert.equal((await world.addKit()).place, "client/ui");
  world.project.entry = "src/App.tsx";
  assert.equal((await world.addKit()).place, "src/ui");
});

test("nothing is added outside an app, without a library to stand on, or when writing fails", async () => {
  assert.equal((await worldWith({}, { kind: "none", root: null }).addKit()).code, "not_an_app");
  assert.equal((await worldWith({}, { kind: "broken" }).addKit()).code, "fix_manifest");
  const none = worldWith();
  none.shipped.length = 0;
  assert.equal((await none.addKit()).code, "no_base");
  const full = worldWith();
  full.addCode = "denied";
  assert.deepEqual([(await full.addKit()).code, full.files.size], ["denied", 0]);
});

test("cut short, it says what is there by now, and the same command again adds the rest", async () => {
  const world = worldWith();
  Object.assign(world, { addCode: "denied", addsOnly: 2 });
  const { status, code, added, place } = await world.addKit();
  assert.deepEqual([status, code, added, place, world.files.size], ["failed", "denied", ["types.ts", "index.ts"], "src/ui", 2]);
  world.files.set("src/ui/types.ts", "// kit; and more by somebody");
  world.addCode = undefined;
  const again = await world.addKit();
  assert.deepEqual([again.code, again.added, again.library.module, world.files.get("src/ui/types.ts")], ["added", ["controls.tsx"], "plain-kit", "// kit; and more by somebody"]);
});

/** The kit as it is handed out, and an app that got it before it could tell its version. */
const SKILL = new URL("../../skills/nsh-app/", import.meta.url);
function olderApp(files = {}) {
  const given = JSON.parse(readFileSync(new URL("data/kit.json", SKILL), "utf8"));
  const text = (name) => (name.startsWith("for-") ? `${given.mark}\n` : readFileSync(new URL(`assets/ui/${name}`, SKILL), "utf8"));
  const before = Object.fromEntries(given.files.filter((name) => !["updates.ts", "version.tsx"].includes(name)).map((name) => [`src/ui/${name}`, text(name)]));
  before["src/ui/words.ts"] = before["src/ui/words.ts"].replace('  version: "Version",\n', "").replace('undo: "Undo"', 'undo: "Rückgängig"');
  before["src/ui/index.ts"] = before["src/ui/index.ts"].replace(/^export .*"\.\/(?:updates|version)";\n/gm, "");
  before["src/ui/primitives.tsx"] = `${given.mark}\nimport "plain-kit";\n`;
  const world = worldWith({ ...before, ...files });
  world.kit = { mark: given.mark, files: given.files, controls: given.controls, bases: [{ id: 1, file: "for-native" }, { id: 2, file: "for-plain" }], text };
  return { world, before };
}

test("an app with an older kit gets the version and the updates beside its own words, and hears what to bring over", async () => {
  const { world, before } = olderApp();
  const { code, place, added, lacks } = await world.addKit();
  assert.deepEqual([code, place, added], ["added", "src/ui", ["updates.ts", "version.tsx"]]);
  assert.deepEqual(lacks, { "words.ts": ["version"], "index.ts": ["UpdateAnswer", "Updates", "updates", "VersionRowProps", "VersionRow"] });
  for (const [name, text] of Object.entries(before)) assert.equal(world.files.get(name), text, name);
  assert.match(world.files.get("src/ui/words.ts"), /Rückgängig/);
});

// What `ship.md` warns of: the answer names a second kit, which is not the one the screens of this app stand on.
test("where the app has an `updates.ts` of its own in its older kit, that one stays and a whole kit goes beside it", async () => {
  const { world, before } = olderApp({ "src/ui/updates.ts": "export const updates = theirs;\n" });
  const { code, place, lacks } = await world.addKit();
  assert.deepEqual([code, place, lacks], ["added", "src/ui/kit", {}]);
  assert.equal(world.files.get("src/ui/updates.ts"), "export const updates = theirs;\n");
  for (const [name, text] of Object.entries(before)) assert.equal(world.files.get(name), text, name);
});
