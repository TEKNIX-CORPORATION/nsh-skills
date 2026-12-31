import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import fs, { chmodSync, linkSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, renameSync, rmSync, symlinkSync, utimesSync, writeFileSync } from "node:fs";
import { syncBuiltinESMExports } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, test } from "node:test";
import { createFileLog } from "../../skills/nsh-app/scripts/adapters/file-log/index.mjs";
import { createGithub } from "../../skills/nsh-app/scripts/adapters/github/index.mjs";
import { createLocalApp, staysBelow } from "../../skills/nsh-app/scripts/adapters/local-app/index.mjs";
import { createLocalShelf } from "../../skills/nsh-app/scripts/adapters/local-shelf/index.mjs";
import { isForAll } from "../../skills/nsh-app/scripts/lib/agent-hooks.mjs";
import { isPlain } from "../../skills/nsh-app/scripts/lib/directories.mjs";
import { isStill, nameOf } from "../../skills/nsh-app/scripts/lib/identity.mjs";
import { installedIn } from "../../skills/nsh-app/scripts/lib/installed.mjs";
import { repositoryAt } from "../../skills/nsh-app/scripts/lib/repository.mjs";
import { outcomeOf, run } from "../../skills/nsh-app/scripts/lib/run.mjs";
import { createStateFiles } from "../../skills/nsh-app/scripts/adapters/state-files/index.mjs";
import { createSystemProcesses } from "../../skills/nsh-app/scripts/adapters/system-processes/index.mjs";
import { trustedBy } from "../../skills/nsh-app/scripts/core/mend.mjs";
import { createFakeClock, createFakeStore, createWorld } from "../fakes/world.mjs";

const home = process.env.HOME;
let box;

beforeEach(() => {
  box = realpathSync(mkdtempSync(path.join(tmpdir(), "nsh skill ")));
  process.env.HOME = box;
});

afterEach(() => {
  process.env.HOME = home;
  rmSync(box, { recursive: true, force: true });
});

const place = (file, text) => {
  mkdirSync(path.dirname(path.join(box, file)), { recursive: true });
  writeFileSync(path.join(box, file), text);
};

for (const [name, create] of [["files", () => createStateFiles(path.join(box, "state"))], ["the fake", createFakeStore]]) {
  test(`contract of a state store: ${name}`, () => {
    const store = create();
    assert.equal(store.writable(), true);
    assert.equal(store.read("nothing"), null);
    assert.equal(store.create("lock-1", { a: 1 }), true);
    assert.equal(store.create("lock-1", { a: 2 }), false);
    assert.deepEqual(store.read("lock-1"), { a: 1 });
    store.write("lock-1", { a: "Ễ" });
    assert.deepEqual(store.read("lock-1"), { a: "Ễ" });
    store.write("other", null);
    assert.deepEqual(store.list("lock-"), ["lock-1"]);
    store.remove("lock-1");
    store.remove("lock-1");
    assert.deepEqual(store.list("lock-"), []);
  });
}

test("state files: no half files are left, no name leaves the directory, a read-only place says so", () => {
  const store = createStateFiles(path.join(box, "state"));
  store.write("update", { done: true });
  assert.throws(() => store.write("../escape", {}));
  assert.throws(() => store.write("circular", (() => {
    const loop = {};
    loop.self = loop;
    return loop;
  })()));
  assert.deepEqual(readdirSync(path.join(box, "state")), ["update.json"]);
  mkdirSync(path.join(box, "locked"));
  chmodSync(path.join(box, "locked"), 0o500);
  assert.equal(createStateFiles(path.join(box, "locked", "state")).writable(), false);
  chmodSync(path.join(box, "locked"), 0o700);
});

test("what is written is never written through a link that lies in its place", { skip: process.platform === "win32" && "links need rights there" }, async () => {
  const clock = createFakeClock();
  const theirs = path.join(box, "theirs");
  mkdirSync(theirs);
  const precious = path.join(theirs, "precious");
  writeFileSync(precious, "mine");
  const untouched = (what) => assert.deepEqual([readFileSync(precious, "utf8"), readdirSync(theirs)], ["mine", ["precious"]], what);

  // The folder itself.
  symlinkSync(theirs, path.join(box, "linked"));
  const behind = createStateFiles(path.join(box, "linked"));
  assert.equal(behind.writable(), false);
  assert.throws(() => behind.write("update", {}));
  assert.throws(() => behind.create("lock", {}));
  createFileLog({ directory: path.join(box, "linked"), clock }).write("topic", "text");
  untouched("a folder");

  // The file, or the name that a draft of it used to have.
  mkdirSync(path.join(box, "state"));
  for (const name of ["update.json", `.update.${process.pid}.tmp`, `update.json.${process.pid}`]) symlinkSync(precious, path.join(box, "state", name));
  const store = createStateFiles(path.join(box, "state"));
  store.write("update", { done: true });
  assert.deepEqual(store.read("update"), { done: true });
  untouched("a record");

  mkdirSync(path.join(box, "log"));
  symlinkSync(precious, path.join(box, "log", `${clock.day()}.log`));
  const log = createFileLog({ directory: path.join(box, "log"), clock });
  log.write("topic", "text");
  assert.equal(log.path(), null, "and nobody is sent to a log that was not written");
  untouched("a log");

  mkdirSync(path.join(box, "work"));
  const sink = path.join(box, "work", "upgrade.txt");
  symlinkSync(precious, sink);
  const result = await run(process.execPath, ["-p", "'said'"], { sink });
  assert.deepEqual([result.exit, result.stdout.trim(), readFileSync(sink, "utf8").trim()], [0, "said", "said"]);
  untouched("what a command says");
});

test("a place this process may not write to is told as that, and not as a program that is missing", { skip: (process.platform === "win32" || process.getuid?.() === 0) && "everything can be written" }, async () => {
  const locked = path.join(box, "locked");
  mkdirSync(locked);
  chmodSync(locked, 0o500);
  try {
    assert.deepEqual(outcomeOf(await run(process.execPath, ["-v"], { cwd: path.join(locked, "work") })), { ok: false, code: "denied" });
    assert.deepEqual(outcomeOf(await run(process.execPath, ["-v"], { sink: path.join(locked, "out.txt") })), { ok: false, code: "denied" });
    assert.deepEqual(outcomeOf(await run(path.join(box, "nowhere"), [])), { ok: false, code: "unsupported" });
  } finally {
    chmodSync(locked, 0o700);
  }
});

test("an app says what it goes by, and by its folder where it says nothing that can be used", async () => {
  const apps = createLocalApp();
  for (const [text, expected] of [['{"id":" com.example.a ","name":"A b"}', ["com.example.a", "A b"]], ["{}", [null, "named"]], ['{"id":"","name":" "}', [null, "named"]], ['{"id":7,"name":["x"]}', [null, "named"]]]) {
    place("work/named/nsh.json", text);
    const { id, name } = await apps.inspect(path.join(box, "work", "named"));
    assert.deepEqual([id, name], expected, text);
  }
});

test("the names an app has added to its theme are told with where they are defined, and those every app has are not", async () => {
  const apps = createLocalApp();
  const tokens = async (manifest, theme) => {
    place("work/themed/nsh.json", JSON.stringify(manifest));
    if (theme !== undefined) place("work/themed/look/theme.json", theme);
    return (await apps.project(path.join(box, "work", "themed"))).tokens.map(({ name, place: at, value }) => [name, at, value]);
  };
  const shades = { 500: "#7c3aed", DEFAULT: "#7c3aed" };
  assert.deepEqual(await tokens({ tailwind: { colors: { brand: shades, primary: "#fff" }, radius: { card: 14 }, spacing: 5 } }), [["brand", "tailwind.colors", shades], ["card", "tailwind.radius", 14]]);
  assert.deepEqual(await tokens({ theme: "look/theme.json" }, '{"cssVars":{"theme":{"radius":"8px","text-title":"20px"},"light":{"up":"#0a0","muted-foreground":"#777"},"dark":{"up":"#0f0"}}}'), [["text-title", "theme.cssVars.theme", "20px"], ["up", "theme.cssVars.light", "#0a0"], ["up", "theme.cssVars.dark", "#0f0"]]);
  for (const [manifest, theme] of [[{}], [{ tailwind: "x", theme: 7 }], [{ tailwind: { colors: ["a"] }, theme: "look/none.json" }], [{ theme: "look/theme.json" }, "{"], [{ theme: "look/theme.json" }, '{"cssVars":[1]}']]) assert.deepEqual(await tokens(manifest, theme), [], JSON.stringify(manifest));
});

test("an app is found from a directory inside it, through a link, and not beyond the home directory", async () => {
  const apps = createLocalApp();
  place("work/app/nsh.json", '{"nsh":">=0.11"}');
  place("work/app/src/screens/a.tsx", "");
  symlinkSync(path.join(box, "work", "app"), path.join(box, "link"));
  const root = path.join(box, "work", "app");
  assert.deepEqual(await apps.inspect(path.join(root, "src", "screens")), { kind: "app", root, range: ">=0.11", rangeInvalid: false, dependencies: [], native: false, id: null, name: "app", design: { platforms: [], kinds: [], window: null } });
  assert.equal((await apps.inspect(path.join(box, "link"))).root, root);
  place("nsh.json", "{}");
  mkdirSync(path.join(box, "elsewhere"));
  for (const target of [box, path.join(box, "elsewhere"), path.join(box, "missing"), "/"]) {
    assert.equal((await apps.inspect(target)).kind, "none", target);
  }
});

test("an app for a watch is known by what Wear OS wants to be told, wherever and however that is written", async () => {
  const apps = createLocalApp();
  const name = "com.google.android.wearable.standalone";
  const of = async (android) => {
    place("watch/nsh.json", JSON.stringify({ android }));
    const root = path.join(box, "watch");
    const [seen, project] = [await apps.inspect(root), await apps.project(root)];
    assert.deepEqual(seen.design.kinds, project.design.kinds, "start and fit are told the same");
    return seen.design.kinds.join();
  };
  const page = readFileSync(new URL("../../skills/nsh-app/references/platforms/watch.md", import.meta.url), "utf8");
  assert.equal(await of(JSON.parse(`{${/```json\n(.*)\n```/.exec(page)[1]}}`).android), "watch", "what the page tells people to write");
  const tag = (attributes) => ({ application: [`<meta-data ${attributes}/>`] });
  assert.equal(await of(tag(`android:name="${name}" android:value="true"`)), "watch");
  assert.equal(await of(tag(`android:value='false'\n  android:name = '${name}' `)), "watch", "one that needs a phone is a watch app too");
  assert.equal(await of({ application: ["<activity />", `<meta-data android:name="${name}" android:value="true"/>`] }), "watch");
  assert.equal(await of({ application: `<meta-data android:name="${name}" android:value="true"/>` }), "watch");
  for (const other of [{}, null, "wear", { application: null }, { application: [null, 3, {}, []] }, { application: { a: name } }, tag(`android:name="${name}.not" android:value="true"`), tag(`android:value="${name}"`), { application: [`<!-- <meta-data android:name="${name}" android:value="true"/> -->`] }, { application: ["<!--", `<meta-data android:name="${name}"/>`, "-->"] }, { application: [`<service android:name=".Sync"><meta-data android:name="${name}" android:value="true"/></service>`] }, { application: ["<service>", `<meta-data android:name="${name}"/>`, "</service>"] }, { application: [`<meta-data android:name="${name}"`] }]) assert.equal(await of(other), "", JSON.stringify(other));
  assert.equal(await of({ application: ["<!-- a > b -->", '<service android:label="a > b"><intent-filter/></service>', "</odd>", `<meta-data android:value="/>" android:name="${name}"></meta-data>`] }), "watch", "beside all kinds of others");
  const start = performance.now();
  for (const long of ["<!--", '<a "', "<a ", "<a>", "</a>"]) await of({ application: [long.repeat(100_000)] });
  await of({ application: ["<meta-data ".repeat(100_000), `<meta-data ${"android:name ".repeat(100_000)}`, `<meta-data android:name${" ".repeat(200_000)}`] });
  assert.ok(performance.now() - start < 2000, "however long it is");
});

test("the apps below a folder: as deep as a repository keeps them, without libraries, and never all of a disk", async () => {
  const apps = createLocalApp();
  const work = path.join(box, "work");
  const below = async (at = work) => (await apps.below(at)).map((found) => path.relative(work, found));
  place("work/README.md", "");
  assert.deepEqual(await below(), []);
  place("work/apps/one/nsh.json", "{}");
  place("work/libs/kit/nsh.json", '{"exports":{}}');
  for (const passed of ["node_modules/x", ".cache/y", "target/z", "a/b/c/d", "apps/one/examples/within"]) place(`work/${passed}/nsh.json`, "{}");
  symlinkSync(path.join(work, "apps"), path.join(work, "linked"));
  assert.deepEqual(await below(), ["apps/one"]);
  place("work/two/nsh.json", "not even JSON");
  assert.deepEqual(await below(), ["apps/one", "two"]);
  place("work/libs/kit/example/nsh.json", "{}");
  assert.deepEqual(await below(), ["apps/one", "libs/kit/example", "two"], "a library's own example is an app like any other");
  for (const target of [box, path.dirname(box), "/", path.join(box, "missing"), path.join(work, "README.md")]) assert.deepEqual(await apps.below(target), [], target);
  for (let i = 0; i < 2001; i += 1) mkdirSync(path.join(box, "many", String(i)), { recursive: true });
  place("many/0/nsh.json", "{}");
  assert.deepEqual(await apps.below(path.join(box, "many")), [], "the only one so far may not be the only one");
});

test("what an app depends on is read by name, whatever else is written there", async () => {
  const apps = createLocalApp();
  const app = path.join(box, "lists");
  mkdirSync(app, { recursive: true });
  const read = async (manifest) => {
    writeFileSync(path.join(app, "nsh.json"), JSON.stringify(manifest));
    const { dependencies, native } = await apps.inspect(app);
    return { dependencies, native };
  };
  assert.deepEqual(await read({ dependencies: { kit: "^1", other: { git: "x" } } }), { dependencies: ["kit", "other"], native: false });
  assert.deepEqual(await read({ dependencies: null }), { dependencies: [], native: false });
  assert.deepEqual(await read({ dependencies: "kit" }), { dependencies: [], native: false });
  assert.deepEqual(await read({ rust: ["ext/a"] }), { dependencies: [], native: true });
  writeFileSync(path.join(app, "Cargo.toml"), "");
  assert.deepEqual(await read({}), { dependencies: [], native: true });
});

test("manifests that are not manifests are broken, not absent", async () => {
  const apps = createLocalApp();
  for (const text of ["", "{", "[]", "null", '"x"', '{"nsh": ">=0.11",}']) {
    place("app/nsh.json", text);
    assert.equal((await apps.inspect(path.join(box, "app"))).kind, "broken", text);
  }
  place("app/nsh.json", '{"nsh": 0.11}');
  assert.equal((await apps.inspect(path.join(box, "app"))).rangeInvalid, true);
});

test("the fingerprint follows the libraries taken from a directory as well, and theirs", async () => {
  const apps = createLocalApp();
  const root = path.join(box, "repo/app");
  place("repo/.git/HEAD", "");
  place("repo/app/nsh.json", '{"dependencies":{"one":{"path":"../libs/one"},"gone":{"path":"../never"},"near":{"path":"node_modules/near"}}}');
  place("repo/app/Cargo.toml", '[dependencies]\nown = { path = "../crates/own" }\n');
  place("repo/libs/one/nsh.json", '{"dependencies":{"two":{"path":"../two"},"app":{"path":"../../app"}}}');
  place("repo/libs/two/index.tsx", "a");
  place("repo/crates/own/src/lib.rs", "a");
  place("repo/libs/other/index.tsx", "a");
  place("repo/app/node_modules/near/index.tsx", "a");
  place("elsewhere.tsx", "a");
  symlinkSync("../../elsewhere.tsx", path.join(root, "linked.tsx"));
  const seen = [(await apps.fingerprint(root)).key];
  for (const noise of ["libs/other/index.tsx", "libs/two/dist/out.js", "libs/two/node_modules/x.js", "crates/own/target/x"]) place(`repo/${noise}`, "changed");
  place("repo/libs/two/package.json", "{}");
  seen.push((await apps.fingerprint(root)).key);
  assert.notEqual(seen[0], seen[1], "one more file in a library");
  place("repo/app/ext/own/nsh.json", "{}");
  seen.push((await apps.fingerprint(root)).key);
  place("repo/app/ext/own/dist/out.js", "made for a module within the app");
  assert.equal((await apps.fingerprint(root)).key, seen.pop());
  rmSync(path.join(root, "ext"), { recursive: true });
  place("repo/libs/two/dist/out.js", "changed again");
  assert.equal((await apps.fingerprint(root)).key, seen[1], "but not what its tools made");
  for (const file of ["repo/libs/two/index.tsx", "repo/crates/own/src/lib.rs", "repo/Cargo.toml", "repo/app/src/build/steps.tsx", "repo/app/node_modules/near/index.tsx", "elsewhere.tsx", "repo/libs/one/nsh.json"]) {
    place(file, `${file} is longer now`);
    const now = (await apps.fingerprint(root)).key;
    assert.equal(seen.includes(now), false, file);
    seen.push(now);
  }
});

test("the fingerprint follows folders behind links, wherever they lead and however often", async () => {
  const apps = createLocalApp();
  const root = path.join(box, "repo/app");
  place("repo/.git/HEAD", "");
  place("repo/app/nsh.json", '{"dependencies":{"one":{"path":"../one"}}}');
  place("repo/one/nsh.json", "{}");
  place("shared/part.tsx", "a");
  place("shared/node_modules/x/i.js", "a");
  symlinkSync("../../shared", path.join(box, "repo/one/src"));
  symlinkSync("../shared", path.join(box, "shared/again"));
  symlinkSync("..", path.join(box, "repo/app/up"));
  const before = (await apps.fingerprint(root)).key;
  assert.equal((await apps.fingerprint(root)).key, before);
  place("shared/node_modules/x/i.js", "changed");
  assert.equal((await apps.fingerprint(root)).key, before);
  place("shared/part.tsx", "changed");
  assert.notEqual((await apps.fingerprint(root)).key, before);
});

test("the fingerprint follows where a link leads, also to a file that looks the same", async () => {
  const apps = createLocalApp();
  const root = path.join(box, "app");
  place("app/nsh.json", "{}");
  for (const name of ["one.ts", "two.ts"]) {
    place(`theme/${name}`, name);
    utimesSync(path.join(box, "theme", name), 1_700_000_000, 1_700_000_000);
  }
  const seen = new Set();
  for (const target of ["../theme/one.ts", "../theme/two.ts", "../theme/none.ts", "../theme/never.ts"]) {
    rmSync(path.join(root, "theme.ts"), { force: true });
    symlinkSync(target, path.join(root, "theme.ts"));
    seen.add((await apps.fingerprint(root)).key);
  }
  assert.equal(seen.size, 4);
});

test("the fingerprint follows a link to another link, and a library's folder that is one", async () => {
  const apps = createLocalApp();
  const root = path.join(box, "app");
  place("app/nsh.json", '{"dependencies":{"one":{"path":"../good"},"two":{"path":"../broken"},"three":{"path":"../lib"}}}');
  for (const name of ["good", "broken"]) place(`${name}/x.ts`, name);
  // Both are looked at in any case, so that only the way there is another one.
  for (const [target, at] of [["../good", "a"], ["../broken", "b"], ["../switch", "src"]]) symlinkSync(target, path.join(root, at));
  const lead = (at, target) => {
    rmSync(path.join(box, at), { force: true });
    symlinkSync(target, path.join(box, at));
  };
  const seen = [];
  for (const [way, library] of [["good", "good"], ["broken", "good"], ["broken", "broken"], ["good", "good"]]) {
    lead("switch", way);
    lead("lib", library);
    seen.push((await apps.fingerprint(root)).key);
  }
  assert.deepEqual([new Set(seen).size, seen[3]], [3, seen[0]]);
});

test("a fingerprint of more than can be looked at says so", async () => {
  const root = path.join(box, "app");
  place("app/nsh.json", "{}");
  for (const name of ["a", "b", "c", "d"]) for (const at of ["app", "shared"]) place(`${at}/${name}.ts`, "x");
  assert.equal((await createLocalApp({ most: 3 }).fingerprint(root)).whole, true, "the app's own files are always looked at");
  symlinkSync("../shared", path.join(root, "shared"));
  assert.equal((await createLocalApp({ most: 3 }).fingerprint(root)).whole, false);
  assert.equal((await createLocalApp().fingerprint(root)).whole, true);
  // What is just too much is not the same as what was just enough.
  const enough = createLocalApp({ most: 10 });
  const [before, after] = [await enough.fingerprint(root), (place("shared/e.ts", "x"), await enough.fingerprint(root))];
  assert.deepEqual([before.whole, after.whole, before.key === after.key], [true, false, false]);
});

test("a directory is written plainly when it means the same in every copy", () => {
  for (const place of ["../libs/one", "./../libs/one/", "libs/one", ".", "..", "../..", "..one/two"]) assert.equal(isPlain(place), true, place);
  for (const place of ["/libs/one", "C:/libs", "c:libs", "..\\libs\\one", "libs\\one", "a/../b", "../a/..", "./a/./../b"]) assert.equal(isPlain(place), false, place);
});

test("the fingerprint follows sources, manifest and lock, not build output", async () => {
  const apps = createLocalApp();
  const root = path.join(box, "app");
  place("app/nsh.json", "{}");
  place("app/App.tsx", "a");
  place("app/node_modules/a/index.js", "x");
  const first = (await apps.fingerprint(root)).key;
  for (const noise of [".nsh/out/x.js", "node_modules/.cache/tool/x", "target/debug/x", ".git/HEAD"]) place(`app/${noise}`, "x");
  assert.equal((await apps.fingerprint(root)).key, first);
  const seen = new Set([first]);
  for (const [file, text] of [["App.tsx", "ab"], ["nsh.lock", "{}"], ["nsh.json", '{"a":1}'], ["src/ui/new.tsx", ""]]) {
    place(`app/${file}`, text);
    seen.add((await apps.fingerprint(root)).key);
  }
  assert.equal(seen.size, 5);
});

test("what agents keep in an app is no part of it", async () => {
  const apps = createLocalApp();
  const root = path.join(box, "app");
  place("app/nsh.json", '{ "entry": "src/App.tsx" }');
  place("app/src/App.tsx", "a");
  place("app/.cargo/config.toml", "a");
  const first = (await apps.fingerprint(root)).key;
  // The skill installed for one project, a link to it for another agent, settings with hooks, and a folder of an agent further down.
  place("app/.agents/skills/nsh-app/assets/ui/text.tsx", "export const Title = 1;");
  mkdirSync(path.join(root, ".claude/skills"), { recursive: true });
  symlinkSync("../../.agents/skills/nsh-app", path.join(root, ".claude/skills/nsh-app"));
  for (const noise of [".codex/hooks.json", ".gemini/settings.json", ".grok/hooks/nsh-app.json", ".cursor/hooks.json", "src/.cursor/rules/a.ts"]) place(`app/${noise}`, "{}");
  assert.equal((await apps.fingerprint(root)).key, first);
  assert.deepEqual((await apps.project(root)).files, ["src/App.tsx"]);
  // Names that only begin like one of them, and other hidden folders, are the app's.
  place("app/.agents-ui/a.tsx", "a");
  assert.deepEqual((await apps.project(root)).files, [".agents-ui/a.tsx", "src/App.tsx"]);
  const then = (await apps.fingerprint(root)).key;
  assert.notEqual(then, first);
  place("app/.cargo/config.toml", "ab");
  assert.notEqual((await apps.fingerprint(root)).key, then);
});

test("the mark of what was written follows what the files say, and not what tools, pictures and notes do", async () => {
  const apps = createLocalApp();
  const root = path.join(box, "work/app");
  place("work/app/nsh.json", '{ "dependencies": { "engine": { "path": "../engine" } } }');
  place("work/app/src/App.tsx", "one");
  place("work/engine/nsh.json", "{}");
  place("work/engine/src/lib.rs", "one");
  place("work/app/src/icon.svg", "<svg/>");
  place("work/app/words.txt", "one");
  const first = await apps.written(root);
  for (const beside of ["shots/light.png", "ui-map.md", "nsh.lock", "node_modules/a/index.js", ".nsh/x.js", "dist/a.js", "check.log", ".codex/hooks.json", "Photo.JPEG"]) place(`work/app/${beside}`, "x");
  assert.equal(await apps.written(root), first);
  // Touched, or changed and changed back.
  const file = path.join(root, "src/App.tsx");
  utimesSync(file, new Date(), new Date(Date.now() + 5000));
  assert.equal(await apps.written(root), first);
  const kept = fs.statSync(file).mtime;
  // When the newest of it was changed, wherever that lies, and without what is named.
  assert.equal((await apps.source(root)).at, kept.getTime());
  for (const besides of [["src/App.tsx"], ["src"], ["x", "src"]]) assert.ok((await apps.source(root, besides)).at < kept.getTime(), besides.join());
  const named = async (...besides) => (await apps.source(root, besides)).names.map((name) => name.split(path.sep).join("/")).sort();
  assert.deepEqual([await named(), await named("src", "words.txt")], [["../engine/nsh.json", "../engine/src/lib.rs", "nsh.json", "src/App.tsx", "src/icon.svg", "words.txt"], ["../engine/nsh.json", "../engine/src/lib.rs", "nsh.json"]]);
  for (const besides of [["src/App"], ["App.tsx"], ["sr"], []]) assert.equal((await apps.source(root, besides)).at, kept.getTime(), besides.join());
  const later = new Date(kept.getTime() + 5000);
  for (const name of ["ui-map.md", "nsh.lock", ".nsh/x.js"]) utimesSync(path.join(root, name), later, later);
  assert.equal((await apps.source(root)).at, kept.getTime(), "what tools and notes do is no change of the app");
  assert.equal((await apps.source(root)).says, first);
  const besides = (await apps.source(root, ["words.txt", "src"])).says;
  assert.notEqual(besides, first);
  place("work/app/src/more.ts", "x");
  assert.deepEqual([(await apps.source(root)).says === first, (await apps.source(root, ["words.txt", "src"])).says], [false, besides]);
  rmSync(path.join(root, "src/more.ts"));
  utimesSync(path.join(box, "work/engine/src/lib.rs"), later, later);
  assert.equal((await apps.source(root)).at, later.getTime());
  place("work/app/src/App.tsx", "two");
  utimesSync(file, kept, kept);
  assert.notEqual(await apps.written(root), first, "the same size and the same date");
  place("work/app/src/App.tsx", "one");
  assert.equal(await apps.written(root), first);
  for (const [name, text, back] of [["work/app/src/icon.svg", "<svg></svg>", "<svg/>"], ["work/app/words.txt", "two", "one"], ["work/engine/src/lib.rs", "two", "one"]]) {
    place(name, text);
    assert.notEqual(await apps.written(root), first, name);
    place(name, back);
  }
  assert.equal(await apps.written(root), first);
  // The lock written anew, in another order of fields, names the same; another commit is another library.
  const locked = (item) => place("work/app/nsh.lock", item);
  locked('{"packages":[{"name":"ui","version":"1.0.0","source":"git+https://github.com/o/ui","commit":"aaa"}]}');
  const withOne = await apps.written(root);
  assert.notEqual(withOne, first);
  locked('{\n "made": "now",\n "packages": [ { "commit": "aaa", "source": "git+https://github.com/o/ui", "version": "1.0.0", "name": "ui" } ] }');
  assert.equal(await apps.written(root), withOne);
  locked('{"packages":[{"name":"ui","version":"1.0.0","source":"git+https://github.com/o/ui","commit":"bbb"}]}');
  assert.notEqual(await apps.written(root), withOne);
  rmSync(path.join(root, "nsh.lock"));
  place("work/app/src/new.ts", "");
  assert.notEqual(await apps.written(root), first, "one that is empty is there all the same");
});

test("the mark follows what is written behind a linked folder, once, and out of a circle again", async () => {
  const apps = createLocalApp({ most: 50 });
  const root = path.join(box, "work/app");
  place("work/app/nsh.json", "{}");
  place("work/app/src/a.ts", "a");
  place("work/shared/b.ts", "b");
  symlinkSync("../../shared", path.join(root, "src/shared"));
  symlinkSync("..", path.join(root, "src/up"));
  symlinkSync("../app", path.join(box, "work/shared/back"));
  const first = await apps.written(root);
  assert.equal(await apps.written(root), first);
  place("work/shared/b.ts", "c");
  assert.notEqual(await apps.written(root), first);
  place("work/shared/b.ts", "b");
  assert.equal(await apps.written(root), first);
  // One that leads to all of a disk is not followed to its end.
  for (let at = 0; at < 120; at += 1) place(`work/shared/many/${at}.ts`, "x");
  assert.match(await apps.written(root), /^[0-9a-f]{64}$/);
});

test("a file that is closed or gone while it is read does not stop the mark", async () => {
  const apps = createLocalApp();
  place("app/nsh.json", "{}");
  place("app/closed.ts", "x");
  symlinkSync("nowhere", path.join(box, "app/lost.ts"));
  chmodSync(path.join(box, "app/closed.ts"), 0);
  assert.match(await apps.written(path.join(box, "app")), /^[0-9a-f]{64}$/);
  assert.match(await apps.written(path.join(box, "nothing")), /^[0-9a-f]{64}$/);
});

test("the fingerprint follows what was installed for the app, and the app's own crates wherever they lie", async () => {
  const apps = createLocalApp();
  const root = path.join(box, "app");
  const key = async () => (await apps.fingerprint(root)).key;
  place("app/nsh.json", '{ "rust": ["native", "../shared/core"] }');
  place("app/native/Cargo.toml", '[dependencies]\nhelper = { path = "../../shared/helper" }\n');
  for (const name of ["core", "helper"]) place(`shared/${name}/Cargo.toml`, "[package]");
  place("app/node_modules/plain/index.js", "1");
  place("app/node_modules/@scope/one/index.js", "1");
  const seen = [await key()];
  for (const change of [
    () => place("shared/core/src/lib.rs", "a"),
    () => place("shared/helper/src/lib.rs", "a"),
    () => {
      rmSync(path.join(root, "node_modules/@scope/one"), { recursive: true });
      place("app/node_modules/@scope/one/index.js", "2");
    },
    () => place("app/node_modules/.package-lock.json", "{}"),
    () => place("app/.nsh/vendor/lib/x", "1"),
    () => place("app/node_modules/plain/lib/deep.js", "1"),
    () => place("app/node_modules/plain/index.js", "written over"),
  ]) {
    change();
    seen.push(await key());
  }
  assert.equal(new Set(seen).size, 8);
  assert.equal(await key(), seen[7]);
});

test("the fingerprint follows what the workspace around an app says, also at the same size and time", async () => {
  const apps = createLocalApp();
  const root = path.join(box, "repo/apps/one");
  const key = async () => (await apps.fingerprint(root)).key;
  const date = new Date(1_700_000_000_000);
  const said = (text) => {
    place("repo/Cargo.toml", text);
    utimesSync(path.join(box, "repo/Cargo.toml"), date, date);
  };
  place("repo/.git/HEAD", "");
  place("repo/apps/one/nsh.json", "{}");
  said("[profile.dev]\nopt-level = 0\n");
  const first = await key();
  assert.equal(await key(), first);
  said("[profile.dev]\nopt-level = 3\n");
  assert.notEqual(await key(), first);
});

test("the fingerprint follows what a whole repository has installed in a folder that is a link", async () => {
  const apps = createLocalApp();
  const root = path.join(box, "repo/apps/one");
  const key = async () => (await apps.fingerprint(root)).key;
  place("repo/.git/HEAD", "");
  place("repo/apps/one/nsh.json", "{}");
  place("store/plain/index.js", "1");
  symlinkSync("../store", path.join(box, "repo/node_modules"));
  const first = await key();
  assert.equal(await key(), first);
  place("store/plain/index.js", "written over");
  assert.notEqual(await key(), first);
});

test("the fingerprint follows a package that is a link, and one installed for the whole repository, and not the projects that share it", async () => {
  const apps = createLocalApp();
  const root = path.join(box, "repo/apps/one");
  const key = async () => (await apps.fingerprint(root)).key;
  place("repo/.git/HEAD", "");
  place("repo/apps/one/nsh.json", "{}");
  place("repo/apps/two/App.tsx", "1");
  place("repo/node_modules/shared/index.js", "1");
  place("linked/index.js", "1");
  mkdirSync(path.join(root, "node_modules"));
  symlinkSync(path.join(box, "linked"), path.join(root, "node_modules/linked"));
  symlinkSync("..", path.join(root, "node_modules/self"));
  symlinkSync("../apps/two", path.join(box, "repo/node_modules/two"));
  const first = await key();
  for (const noise of ["repo/apps/one/.nsh/out/x.js", "repo/apps/one/dist/x.js", "repo/apps/one/target/x", "linked/target/x", "linked/.git/HEAD", "repo/apps/two/App.tsx"]) place(noise, "made since");
  assert.equal(await key(), first);
  place("linked/index.js", "written over");
  const second = await key();
  place("repo/node_modules/shared/index.js", "written over");
  assert.equal(new Set([first, second, await key()]).size, 3);
});

test("more packages than can be looked at are said to be more, and one changed to its equal in size and date is seen", () => {
  place("app/node_modules/one/index.js", "a");
  const look = (given) => installedIn(path.join(box, "app"), ["node_modules", ".nsh/vendor"], given);
  assert.deepEqual([look().whole, look({ most: 3 }).whole, look({ most: 2 }).whole], [true, true, false]);
  const file = path.join(box, "app/node_modules/one/index.js");
  const date = new Date(1_700_000_000_000);
  utimesSync(file, date, date);
  const { key } = look();
  assert.equal(look().key, key);
  // Another project that shares the store installs the same, and takes it out again.
  linkSync(file, path.join(box, "theirs.js"));
  assert.equal(look().key, key);
  rmSync(path.join(box, "theirs.js"));
  assert.equal(look().key, key);
  chmodSync(file, 0o600);
  const closed = look().key;
  assert.notEqual(closed, key, "what may not be run any more");
  chmodSync(file, 0o755);
  assert.notEqual(look().key, closed);
  writeFileSync(`${file}.new`, "b");
  utimesSync(`${file}.new`, date, date);
  renameSync(`${file}.new`, file);
  assert.notEqual(look().key, key);
});

test("the fingerprint follows the repository's own packages that the app asks for, theirs as well, and no other project", async () => {
  const apps = createLocalApp();
  const root = path.join(box, "repo/apps/one");
  const key = async () => (await apps.fingerprint(root)).key;
  place("repo/.git/HEAD", "");
  place("repo/apps/one/nsh.json", "{}");
  place("repo/apps/one/package.json", '{ "dependencies": { "@own/ui": "workspace:*", "gone": "1", "real": "1" }, "devDependencies": null }');
  place("repo/packages/ui/package.json", '{ "peerDependencies": { "words": "*" }, "dependencies": { "@own/ui": "*" } }');
  place("repo/packages/ui/dist/index.js", "1");
  place("repo/packages/words/index.js", "1");
  place("repo/packages/other/index.js", "1");
  place("repo/node_modules/real/index.js", "1");
  mkdirSync(path.join(box, "repo/node_modules/@own"));
  for (const [to, at] of [["../../packages/ui", "@own/ui"], ["../packages/words", "words"], ["../packages/other", "other"], ["../packages/nowhere", "gone"]]) symlinkSync(to, path.join(box, "repo/node_modules", at));
  const keys = [await key()];
  assert.equal(await key(), keys[0]);
  for (const noise of ["repo/packages/other/index.js", "repo/packages/ui/target/x", "repo/packages/ui/.git/HEAD"]) place(noise, "made since");
  assert.equal(await key(), keys[0]);
  for (const file of ["repo/packages/ui/dist/index.js", "repo/packages/words/index.js"]) {
    place(file, "written over");
    keys.push(await key());
  }
  // Without a manifest of its own the repository's says what it asks for.
  rmSync(path.join(root, "package.json"));
  place("repo/package.json", '{ "dependencies": { "other": "*" } }');
  keys.push(await key());
  place("repo/packages/other/index.js", "written over");
  keys.push(await key());
  assert.equal(new Set(keys).size, 5);
});

test("code behind links is the app's as well: once, in a circle or not, and never the libraries beside it", async () => {
  const root = path.join(box, "app");
  place("app/nsh.json", "{}");
  place("app/App.tsx", "");
  place("app/src/ui/own.tsx", "");
  place("shared/Home.tsx", "");
  place("blocks/deep/Card.tsx", "");
  place("library/package.json", "{}");
  place("library/index.tsx", "");
  mkdirSync(path.join(root, "src/screens"));
  for (const [to, at] of [["../../../shared/Home.tsx", "src/screens/Home.tsx"], ["../../blocks", "src/blocks"], ["../ui/own.tsx", "src/screens/Again.tsx"], ["../..", "src/around"], ["nowhere", "src/lost.tsx"], ["../../library", "src/library"], ["../../app/src/ui", "src/more"]]) symlinkSync(to, path.join(root, at));
  symlinkSync("..", path.join(box, "blocks/deep/up"));
  const { files, outside } = await createLocalApp().project(root);
  assert.deepEqual(files, ["App.tsx", "src/blocks/deep/Card.tsx", "src/screens/Home.tsx", "src/ui/own.tsx"]);
  assert.deepEqual(outside, ["src/blocks/deep/Card.tsx", "src/screens/Home.tsx"], "what only a link brings in is told apart");
});

test("a folder nobody may open is no empty one", async (t) => {
  if (process.getuid?.() === 0) return t.skip("root may open everything");
  const root = path.join(box, "app");
  place("app/nsh.json", "{}");
  place("app/src/screens/a.tsx", "");
  chmodSync(path.join(root, "src/screens"), 0o000);
  try {
    const { files, large } = await createLocalApp().project(root);
    assert.deepEqual([files, large], [["src/screens"], ["src/screens"]]);
  } finally {
    chmodSync(path.join(root, "src/screens"), 0o700);
  }
});

test("a link to more than anybody would read is said to be unread, and the app's own files are all there", async () => {
  const root = path.join(box, "app");
  place("app/nsh.json", "{}");
  for (let i = 0; i < 6; i += 1) place(`app/src/own-${i}.tsx`, "");
  for (let i = 0; i < 6; i += 1) place(`disk/other-${i}.tsx`, "");
  symlinkSync("../../disk", path.join(root, "src/all"));
  const { files, large } = await createLocalApp({ linked: 3 }).project(root);
  assert.deepEqual([large, files.filter((name) => name.startsWith("src/own-")).length, files.includes("src/all")], [["src/all"], 6, true]);
  assert.deepEqual((await createLocalApp({ linked: 6 }).project(root)).large, []);
});

test("a file has all of its text before it has its name, and what was made before it had to stop stays and is named", async () => {
  const root = path.join(box, "app");
  mkdirSync(root);
  const seen = [];
  const put = (draft, file) => {
    seen.push(readFileSync(draft, "utf8"));
    if (seen.length < 3) return renameSync(draft, file) ?? true;
    // Whoever has the first one by now keeps it, whatever they made of it.
    rmSync(path.join(root, "src/a.ts"));
    symlinkSync("b.ts", path.join(root, "src/a.ts"));
    return false;
  };
  const added = await createLocalApp({ put }).add(root, [["src/a.ts", "a"], ["src/b.ts", "b"], ["src/c.ts", "c"]]);
  assert.deepEqual([added, seen], [{ ok: false, code: "exists", made: ["src/a.ts", "src/b.ts"] }, ["a", "b", "c"]]);
  assert.deepEqual([readdirSync(path.join(root, "src")), readFileSync(path.join(root, "src/a.ts"), "utf8")], [["a.ts", "b.ts"], "b"]);
});

test("the places a repair may have been begun for: from here up, and not the home directory", () => {
  mkdirSync(path.join(box, "app/src"), { recursive: true });
  const places = createLocalApp().around(path.join(box, "app/src"));
  // The box is the home directory here.
  assert.deepEqual(places, ["app/src", "app"].map((name) => path.join(box, name)));
  assert.deepEqual(createLocalApp().around(path.join(box, "nowhere")), []);
});

test("processes: this one runs and is recognised, a dead number is not", () => {
  const processes = createSystemProcesses({ entry: "none", workDir: box });
  const self = processes.self();
  assert.deepEqual(processes.look(self.pid), { running: true, started: self.started });
  assert.ok(self.started);
  assert.equal(processes.look(2 ** 30).running, false);
});

test("processes: every session is told the same of when one began", { skip: process.platform === "win32" && "nobody can say" }, () => {
  const before = { ...process.env };
  const look = () => createSystemProcesses({ entry: "none", workDir: box, proc: path.join(box, "none") }).look(process.pid).started;
  const started = look();
  assert.ok(started);
  writeFileSync(path.join(box, "ps"), "#!/bin/sh\necho S another time\n", { mode: 0o755 });
  try {
    for (const PATH of [undefined, "", box, `${box}:${before.PATH}`]) {
      if (PATH === undefined) delete process.env.PATH;
      else process.env.PATH = PATH;
      assert.equal(look(), started, `programs from ${PATH}`);
    }
    process.env.PATH = before.PATH;
    for (const [name, value] of [["TZ", "America/New_York"], ["TZ", "Asia/Ho_Chi_Minh"], ["LC_TIME", "ja_JP.UTF-8"], ["LC_ALL", "de_DE.UTF-8"]]) {
      process.env[name] = value;
      assert.equal(look(), started, `${name}=${value}`);
    }
  } finally {
    for (const name of ["PATH", "TZ", "LC_ALL", "LC_TIME"]) {
      if (before[name] === undefined) delete process.env[name];
      else process.env[name] = before[name];
    }
  }
});

test("processes: Linux says itself when one began, whatever that one is called", { skip: process.platform === "win32" && "nobody can say" }, () => {
  const proc = path.join(box, "proc");
  const put = (file, text) => {
    mkdirSync(path.dirname(path.join(proc, file)), { recursive: true });
    writeFileSync(path.join(proc, file), text);
  };
  const rest = "1 1 1 0 -1 4194560 1 0 0 0 5 1 0 0 20 0 11 0 6217 1 2";
  const look = () => createSystemProcesses({ entry: "none", workDir: box, proc }).look(process.pid);
  put(`${process.pid}/stat`, `${process.pid} (a) Z 1 (b) S ${rest}\n`);
  assert.deepEqual(look(), { running: true, started: "6217" });
  put(`${process.pid}/stat`, `${process.pid} (node) Z ${rest}\n`);
  assert.deepEqual(look(), { running: false, started: null });
  put(`${process.pid}/stat`, "what nobody knows");
  assert.match(look().started, /\d{4}$/, "asked another way");
});

test("a set that is taken away while it is being read is none, and no trouble", async () => {
  const shelf = createLocalShelf({ directory: path.join(box, "sets") });
  await shelf.put("one", new Map([["0", Buffer.from("text")]]));
  const real = fs.readFileSync;
  let lists = 0;
  try {
    fs.readFileSync = (file, ...rest) => {
      // The first time it is looked through, the second time it is read.
      if (String(file).endsWith("files.json") && (lists += 1) === 2) rmSync(path.dirname(file), { recursive: true });
      return real(file, ...rest);
    };
    syncBuiltinESMExports();
    assert.equal(await shelf.read("one"), null);
  } finally {
    fs.readFileSync = real;
    syncBuiltinESMExports();
  }
  assert.deepEqual([lists, await shelf.list()], [2, []]);
});

test("processes: one that is over is over, also when nobody has asked how it ended", { skip: process.platform === "win32" && "a number is free as soon as the process is over" }, async () => {
  const processes = createSystemProcesses({ entry: "none", workDir: box });
  // The shell becomes another program, which never asks after the child it does not know of.
  const parent = spawn("/bin/sh", ["-c", "sleep 0.2 & echo $!; exec sleep 20"], { stdio: ["ignore", "pipe", "ignore"] });
  try {
    const pid = Number(await new Promise((resolve) => parent.stdout.once("data", (text) => resolve(String(text)))));
    assert.equal(processes.look(pid).running, true);
    for (let i = 0; i < 50 && processes.look(pid).running; i += 1) await new Promise((resolve) => setTimeout(resolve, 100));
    assert.deepEqual(processes.look(pid), { running: false, started: null });
    assert.doesNotThrow(() => process.kill(pid, 0), "its number is still taken");
  } finally {
    parent.kill("SIGKILL");
  }
});

test("whoever changes the kept components has the turn for as long as it runs", async () => {
  // Where components are kept does not move with the state, so that both are set here: nothing of the person's own is touched.
  const own = { NSH_SKILLS_STATE: path.join(box, "state of its own"), XDG_DATA_HOME: path.join(box, "programs of its own"), APPDATA: path.join(box, "programs of its own") };
  const before = Object.keys(own).map((name) => [name, process.env[name]]);
  Object.assign(process.env, own);
  try {
    const { compose } = await import("../../skills/nsh-app/scripts/composition.mjs");
    const { components, processes } = compose({ home: box });
    components.store.create("lock-components-1", { job: "slept", owner: { pid: processes.self().pid, started: null }, child: null, at: Date.now() - 9 * 60 * 60 * 1000, released: false });
    assert.equal(components.lock.holder(), "slept");
    assert.ok(fs.existsSync(path.join(own.XDG_DATA_HOME, "nsh-skills", "components", "lock-components-1.json")));
  } finally {
    for (const [name, value] of before) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  }
});

test("a pipe in the place of a file holds nobody up, whether it is read or written", { skip: process.platform === "win32" && "there are none" }, async () => {
  const places = path.join(box, "pipes");
  mkdirSync(path.join(places, "log"), { recursive: true });
  const clock = createFakeClock();
  for (const name of ["settings.json", `log/${clock.day()}.log`]) execFileSync("/usr/bin/mkfifo", [path.join(places, name)]);
  symlinkSync(path.join(places, "settings.json"), path.join(places, "linked.json"));
  symlinkSync("/dev/zero", path.join(places, "endless.json"));
  mkdirSync(path.join(places, "folder.json"));
  writeFileSync(path.join(box, "own.json"), '{"reminders":false}');
  symlinkSync(path.join(box, "own.json"), path.join(places, "far.json"));
  // In a program of its own: one that waits would wait for good, and no clock in it would run.
  const at = (name) => JSON.stringify(new URL(`../../skills/nsh-app/scripts/adapters/${name}/index.mjs`, import.meta.url).href);
  const text = `const { createStateFiles } = await import(${at("state-files")}); const { createFileLog: createLog } = await import(${at("file-log")});
    const store = createStateFiles(${JSON.stringify(places)}); const log = createLog({ directory: ${JSON.stringify(path.join(places, "log"))}, clock: { now: () => ${clock.now()}, day: () => "${clock.day()}" } });
    log.write("a", "b"); console.log(JSON.stringify([...["settings", "linked", "endless", "folder", "none", "far"].map((name) => store.read(name)), log.path()]));`;
  const said = execFileSync(process.execPath, ["--input-type=module", "-e", text], { encoding: "utf8", timeout: 10_000 });
  assert.deepEqual(JSON.parse(said), [null, null, null, null, null, { reminders: false }, null]);
});

test("a file of an app that is a pipe holds nobody up either, and is not taken for one that is not there", { skip: process.platform === "win32" && "there are none" }, async () => {
  const root = path.join(box, "piped");
  mkdirSync(path.join(root, "folder.json"), { recursive: true });
  execFileSync("/usr/bin/mkfifo", [path.join(root, "search.json")]);
  symlinkSync(path.join(root, "search.json"), path.join(root, "linked.json"));
  symlinkSync(path.join(root, "nowhere"), path.join(root, "broken.json"));
  writeFileSync(path.join(root, "plain.json"), "{}");
  const text = `const { createLocalApp } = await import(${JSON.stringify(new URL("../../skills/nsh-app/scripts/adapters/local-app/index.mjs", import.meta.url).href)});
    const apps = createLocalApp(); const said = [];
    for (const name of ["search.json", "linked.json", "folder.json", "broken.json", "none.json", "plain.json"]) said.push(await apps.read(${JSON.stringify(root)}, [name]).then((all) => all.get(name), () => "no file"));
    console.log(JSON.stringify(said));`;
  const said = execFileSync(process.execPath, ["--input-type=module", "-e", text], { encoding: "utf8", timeout: 10_000 });
  assert.deepEqual(JSON.parse(said), ["no file", "no file", "no file", null, null, "{}"]);
});

test("a copy of the skill goes by what is in it, and one that cannot be read whole has a name as well", { skip: process.platform === "win32" && "links and pipes" }, () => {
  const home = path.join(box, "copy");
  mkdirSync(path.join(home, "extra"), { recursive: true });
  writeFileSync(path.join(home, "GUIDE.md"), "one");
  const first = nameOf(home, "1.0.0");
  assert.match(first, /^1\.0\.0\+[0-9a-f]{16}$/);
  writeFileSync(path.join(home, ".DS_Store"), "x");
  writeFileSync(path.join(home, "extra", ".rule.mjs"), "x");
  assert.notEqual(nameOf(home, "1.0.0"), first, "a hidden file runs like any");
  writeFileSync(path.join(home, "GUIDE.md"), "two");
  assert.notEqual(nameOf(home, "1.0.0"), first);
  const plainly = nameOf(home, "1.0.0");
  assert.deepEqual([isStill(home, plainly), isStill(home, first)], [true, false]);
  for (const hidden of [".hidden", "._rule.mjs", ".DS_Store"]) {
    rmSync(path.join(home, hidden), { force: true });
    symlinkSync("GUIDE.md", path.join(home, hidden));
    assert.match(nameOf(home, "1.0.0"), /odd-/, hidden);
    rmSync(path.join(home, hidden));
  }
  // Whatever else lies in there says nothing of what would run. It never has one name twice, and none is waited for.
  const elsewhere = path.join(box, "elsewhere");
  mkdirSync(elsewhere);
  writeFileSync(path.join(elsewhere, "rule.mjs"), "one");
  const odd = path.join(home, "extra", "odd");
  const link = (to) => [() => symlinkSync(to, odd), () => rmSync(odd)];
  const closed = (name) => [() => chmodSync(path.join(home, name), 0o000), () => chmodSync(path.join(home, name), 0o700)];
  for (const [work, undo] of [
    [() => execFileSync("/usr/bin/mkfifo", [odd]), () => rmSync(odd)],
    ...[path.join(box, "nowhere"), path.join(elsewhere, "rule.mjs"), elsewhere, home].map(link),
    ...(process.getuid() === 0 ? [] : ["GUIDE.md", "extra"].map(closed)),
  ]) {
    work();
    const [one, other] = [nameOf(home, "1.0.0"), nameOf(home, "1.0.0")];
    undo();
    for (const name of [one, other]) assert.match(name, /^1\.0\.0\+odd-[0-9a-f]{16}$/);
    assert.notEqual(one, other);
    assert.deepEqual([nameOf(home, "1.0.0"), isStill(home, one)], [plainly, false]);
  }
  symlinkSync(elsewhere, odd);
  assert.deepEqual([isStill(home, nameOf(home, "1.0.0")), isStill(home, plainly)], [true, false], "its own jobs are done");
  assert.match(nameOf(path.join(box, "none"), "1.2.0"), /^1\.2\.0\+/);
});

test("hooks run a copy that is installed for all projects, by whichever way it is reached, and none in a project", () => {
  const home = path.join(box, "person");
  const kept = path.join(box, "kept", "nsh-app");
  const hook = (at) => path.join(at, "scripts", "hook.mjs");
  const inProject = path.join(home, "work", "app", ".agents", "skills", "nsh-app");
  for (const at of [kept, inProject, path.join(home, ".codex", "skills", "nsh-app")]) {
    mkdirSync(path.join(at, "scripts"), { recursive: true });
    writeFileSync(hook(at), "");
  }
  mkdirSync(path.join(home, ".claude", "skills"), { recursive: true });
  symlinkSync(kept, path.join(home, ".claude", "skills", "nsh-app"));
  assert.deepEqual([hook(kept), hook(path.join(home, ".codex", "skills", "nsh-app")), hook(inProject), path.join(box, "none")].map((entry) => isForAll(entry, home)), [true, true, false, false]);
});

test("the log keeps a week and never stops the work", () => {
  const clock = createFakeClock();
  const directory = path.join(box, "log");
  mkdirSync(directory);
  for (let day = 1; day <= 9; day += 1) writeFileSync(path.join(directory, `2026-03-0${day}.log`), "");
  writeFileSync(path.join(directory, "notes.txt"), "mine");
  const log = createFileLog({ directory, clock });
  log.write("topic", "text");
  assert.equal(log.path(), path.join(directory, "2026-03-10.log"));
  assert.equal(readdirSync(directory).length, 8);
  assert.ok(readdirSync(directory).includes("notes.txt"));
  createFileLog({ directory: "/dev/null/x", clock }).write("topic", "text");
});

test("contract of adding files to an app: never over another, never outside, and what is there when it stops is said", async () => {
  const world = createWorld();
  const root = path.join(box, "app");
  mkdirSync(root);
  for (const [name, apps, at] of [["files", createLocalApp(), root], ["the fake", world.deps.apps, "/work/app-a"]]) {
    assert.deepEqual(await apps.add(at, [["src/ui/a.ts", "a"], ["src/ui/b.ts", "Ễ"]]), { ok: true }, name);
    assert.deepEqual(await apps.add(at, [["src/ui/c.ts", "c"], ["src/ui/a.ts", "other"], ["src/ui/d.ts", "d"]]), { ok: false, code: "exists", made: ["src/ui/c.ts"] }, name);
    assert.deepEqual([...(await apps.read(at, ["a", "b", "c", "d"].map((file) => `src/ui/${file}.ts`))).values()], ["a", "Ễ", "c", null], name);
  }
  mkdirSync(path.join(box, "elsewhere"));
  symlinkSync(path.join(box, "elsewhere"), path.join(root, "linked"));
  const add = (name) => createLocalApp().add(root, [[name, "x"]]);
  // Not even a folder is made on the other side.
  symlinkSync(path.join(box, "elsewhere", "not made yet"), path.join(root, "nowhere"));
  for (const outside of ["linked/a.ts", "linked/kit/deep/a.ts", "nowhere/kit/a.ts"]) {
    assert.deepEqual([await add(outside), readdirSync(path.join(box, "elsewhere"))], [{ ok: false, code: "outside", made: [] }, []], outside);
  }
  mkdirSync(path.join(root, "locked"));
  chmodSync(path.join(root, "locked"), 0o500);
  // Within the app, and not where these files belong.
  mkdirSync(path.join(root, "src/screens/booking"), { recursive: true });
  mkdirSync(path.join(root, "src/ui"), { recursive: true });
  symlinkSync("../screens/booking", path.join(root, "src/ui/SeatPlan"));
  symlinkSync("nowhere", path.join(root, "src/ui/Lost"));
  assert.deepEqual([await createLocalApp().add(root, [["linked/Seat/a.ts", "x"]], { within: "linked" }), readdirSync(path.join(box, "elsewhere"))], [{ ok: false, code: "outside", made: [] }, []], "the shared folder itself leads out");
  const put = (name, within) => createLocalApp().add(root, [[name, "x"]], { within });
  for (const [name, within] of [["src/ui/SeatPlan/a.ts", "src/ui"], ["src/ui/SeatPlan/deep/a.ts", "src/ui"], ["src/ui/Lost/a.ts", "src/ui"], ["src/screens/booking/a.ts", "src/ui"], ["src/ui/../screens/a.ts", "src/ui"], ["src/ui-kit/a.ts", "src/ui"]]) {
    assert.deepEqual([await put(name, within), readdirSync(path.join(root, "src/screens/booking"))], [{ ok: false, code: "outside", made: [] }, []], name);
  }
  // A shared folder that is a link itself, and one that is not there yet.
  symlinkSync("screens/booking", path.join(root, "src/shared"));
  for (const [name, within] of [["src/shared/Seat/a.ts", "src/shared"], ["src/new/ui/Seat/a.ts", "src/new/ui"]]) assert.deepEqual([await put(name, within), readFileSync(path.join(root, name), "utf8")], [{ ok: true }, "x"], name);
  assert.deepEqual([await add("locked/a.ts"), readdirSync(path.join(root, "locked"))], [{ ok: false, code: "denied", made: [] }, []]);
});

const LOCKED = {
  version: 2,
  packages: [
    { name: "nsh-ui", version: "0.9.0", source: "crates.io", checksum: "x", module: "ui", dependencies: [] },
    { name: "kit", version: null, source: "git+https://GitHub.com/Acme/Kit.git?rev=abc", commit: "c1" },
    { name: "mine", version: "1.0.0", path: "../mine" },
    { name: "odd" },
  ],
};

test("two repositories on a host that tells names apart are two, and one address leads to one", () => {
  for (const address of ["https://git.example.com/Acme/Lib", "https://git.example.com/acme/lib.git", `ssh://${"git"}@github.com/acme/lib`, "not an address", "https://github.com/acme/lib?x=1", "https://github.com/acme"]) assert.equal(repositoryAt(address), address);
  for (const address of ["https://GitHub.com/Acme/Lib.git", "https://github.com:443/acme/lib", "https://github.com/acme/lib/"]) assert.equal(repositoryAt(address), "https://github.com/acme/lib");
});

test("a place on another drive is not below this one", () => {
  for (const [place, below] of [["src/a.ts", true], ["..a/b", true], ["", true], ["..", false], ["../a", false], ["D:/a", false], ["d:a", false], ["//server/a", false], ["\\\\server\\a", false]]) assert.equal(staysBelow(place), below, place);
});

test("what an app is locked to: where each library comes from, at which commit, and whether it compiles anything", async () => {
  const apps = createLocalApp();
  const root = path.join(box, "app");
  place("app/nsh.json", "{}");
  assert.deepEqual(await apps.lock(root), { state: "none", packages: [] });
  place("app/nsh.lock", JSON.stringify(LOCKED));
  assert.deepEqual((await apps.lock(root)).packages, [
    { name: "nsh-ui", version: "0.9.0", origin: "registry", commit: null, native: true },
    { name: "kit", version: null, origin: "https://github.com/acme/kit", commit: "c1", native: false },
    { name: "mine", version: "1.0.0", origin: "path:../mine", commit: null, native: false },
    { name: "odd", version: null, origin: "unknown", commit: null, native: false },
  ]);
  for (const text of ["", "{", "null", "[]", '{"packages":{}}', '{"packages":[{"version":"1"}]}', "<<<<<<< HEAD\n{}"]) {
    place("app/nsh.lock", text);
    assert.deepEqual(await apps.lock(root), { state: "unreadable", packages: [] }, text);
  }
});

test("the versions an app is made with are known by the files that say them, up to the edge of the repository", async () => {
  const apps = createLocalApp();
  place("repo/.git/HEAD", "");
  place("repo/Cargo.lock", "a");
  place("repo/apps/one/nsh.json", "{}");
  place("repo/apps/one/App.tsx", "a");
  place("Cargo.lock", "someone else's");
  const root = path.join(box, "repo", "apps", "one");
  const first = await apps.pins(root);
  const changes = { "repo/apps/one/App.tsx": false, "Cargo.lock": false, "repo/nsh.json": false, "repo/Cargo.lock": true, "repo/apps/Cargo.toml": true, "repo/apps/one/nsh.json": true, "repo/apps/one/nsh.lock": true };
  let before = first;
  for (const [file, matters] of Object.entries(changes)) {
    place(file, "changed");
    const now = await apps.pins(root);
    assert.equal(now !== before, matters, file);
    before = now;
  }
  place("repo/apps/one/nsh.json", '{ "rust": "../../native" }');
  place("repo/native/Cargo.toml", "[package]");
  before = await apps.pins(root);
  place("repo/native/Cargo.lock", "made for the crate");
  assert.notEqual(await apps.pins(root), before, "a crate of its own that lies elsewhere is locked there");
  place("outer/Cargo.toml", "a");
  place("outer/repo/.git/HEAD", "");
  place("outer/repo/app/nsh.json", "{}");
  const inner = path.join(box, "outer", "repo", "app");
  const now = await apps.pins(inner);
  place("outer/Cargo.toml", "changed");
  assert.equal(await apps.pins(inner), now, "what lies around the repository is another matter");
  // Without a repository it ends below the home directory and does not go on for ever.
  place("loose/app/nsh.json", "{}");
  assert.equal(typeof (await apps.pins(path.join(box, "loose", "app"))), "string");
  assert.equal(typeof (await apps.pins(box)), "string");
});

test("the manifest is changed in the one place that was meant, laid out as its owner has it", async () => {
  const apps = createLocalApp();
  const root = path.join(box, "app");
  const text = '{\n\t"name": "a",   "nsh": "^0.10",\n\t"dependencies": {\n\t\t"kit": { "github": "acme/kit", "tag": "v1", "targets": ["macos"] },\n\t\t"far": { "git": "https://example.com/x" }, "ui": "^1"\n\t}\n}\n';
  place("app/nsh.json", text);
  const read = () => readFileSync(path.join(root, "nsh.json"), "utf8");
  assert.deepEqual(await apps.sourced(root), [{ name: "kit", repository: "acme/kit" }]);
  await apps.raise(root, "^0.11");
  assert.equal(read(), text.replace('"^0.10"', '"^0.11"'));
  await apps.pin(root, "kit", "c9");
  assert.equal(read(), text.replace('"^0.10"', '"^0.11"').replace('"tag": "v1", "targets": ["macos"]', '"targets": [ "macos" ], "rev": "c9"'));
  // An app that names no version is not given one.
  place("app/nsh.json", '{ "name": "a" }');
  await apps.raise(root, "^0.11");
  assert.equal(read(), '{ "name": "a" }');
  assert.deepEqual(await apps.sourced(root), []);
});

test("which manifests are apps and which offer something to others", () => {
  const apps = createLocalApp();
  assert.deepEqual(["nsh.json", "a/b/nsh.json", "a/nsh.json.bak", "tnsh.json", "nsh.json/x"].map(apps.isManifest), [true, true, false, false, false]);
  assert.deepEqual(['{ "exports" : {} }', '{ "name": "exports" }', "", null].map(apps.isLibrary), [true, false, false, false]);
});

test("a library from a repository is the same one however its address is written", async () => {
  const apps = createLocalApp();
  const root = path.join(box, "app");
  place("app/nsh.json", "{}");
  const trusted = trustedBy({ published: [], originOf: createGithub().origin, chosen: [{ name: "Acme/Fixed", commit: "c1" }], records: [{ name: "Some/Checked", approved: { commit: "c5" } }] });
  for (const [source, commit, known] of [
    ["git+https://github.com/Acme/Fixed.git?rev=c1", "c1", true],
    ["git+https://github.com/acme/fixed?rev=c1", "c1", true],
    ["git+https://github.com/some/checked", "c5", true],
    ["git+https://github.com/some/checked", "c6", false],
    ["git+https://github.com/some/checked.git.git", "c5", false],
    ["git+https://example.com/some/checked.git", "c5", false],
    ["git+https://github.com:443/some/checked/", "c5", true],
    ["git+https://github.com:8443/some/checked", "c5", false],
    [`git+https://${"someone"}@github.com/some/checked`, "c5", false],
    ["git+http://github.com/some/checked", "c5", false],
    ["git+https://github.com/some/checked/tree", "c5", false],
    ["git+https://github.com.evil.example/some/checked", "c5", false],
  ]) {
    place("app/nsh.lock", JSON.stringify({ version: 2, packages: [{ name: "ui", version: "1.0.0", source, commit }] }));
    assert.equal(trusted((await apps.lock(root)).packages[0]), known, `${source} at ${commit}`);
  }
});

for (const [name, create] of [
  ["files", () => ({ apps: createLocalApp(), root: box, put: (file, text) => place(file, text) })],
  ["the fake", () => {
    const world = createWorld();
    return { apps: world.deps.apps, root: "/work/app-a", put: (file, text) => void world.files.set(file, text) };
  }],
]) {
  test(`contract of changing one file: ${name}`, async () => {
    const { apps, root, put } = create();
    const now = async (file) => (await apps.read(root, [file])).get(file);
    assert.deepEqual(await apps.revise(root, "a/b.txt", { from: null, to: "one\n" }), { ok: true });
    assert.equal(await now("a/b.txt"), "one\n");
    assert.deepEqual(await apps.revise(root, "a/b.txt", { from: null, to: "two\n" }), { ok: false, code: "changed_meanwhile" }, "somebody was first");
    assert.deepEqual(await apps.revise(root, "a/b.txt", { from: "zero\n", to: "two\n" }), { ok: false, code: "changed_meanwhile" });
    assert.equal(await now("a/b.txt"), "one\n");
    assert.deepEqual(await apps.revise(root, "a/b.txt", { from: "one\n", to: "ö\r\n" }), { ok: true });
    assert.equal(await now("a/b.txt"), "ö\r\n");
    assert.deepEqual(await apps.revise(root, "a/b.txt", { from: "one\n", to: null }), { ok: false, code: "changed_meanwhile" });
    put("kept.txt", "k");
    assert.deepEqual(await apps.revise(root, "a/b.txt", { from: "ö\r\n", to: null }), { ok: true });
    assert.deepEqual([await now("a/b.txt"), await now("kept.txt")], [null, "k"]);
    assert.deepEqual(await apps.revise(root, "a/b.txt", { from: "ö\r\n", to: "x" }), { ok: false, code: "changed_meanwhile" }, "it is gone");
    assert.equal(await now("a/b.txt"), null);
  });
}

test("a changed file keeps its rights and its link, and folders go only when they are empty", async () => {
  const apps = createLocalApp();
  place("app/real/notes.md", "one");
  chmodSync(path.join(box, "app/real/notes.md"), 0o640);
  symlinkSync("real/notes.md", path.join(box, "app/NOTES.md"));
  const root = path.join(box, "app");
  assert.deepEqual(await apps.revise(root, "NOTES.md", { from: "one", to: "two" }), { ok: true });
  assert.equal(fs.lstatSync(path.join(root, "NOTES.md")).isSymbolicLink(), true);
  assert.deepEqual([readFileSync(path.join(root, "real/notes.md"), "utf8"), fs.statSync(path.join(root, "real/notes.md")).mode & 0o777], ["two", 0o640]);
  assert.deepEqual(readdirSync(path.join(root, "real")), ["notes.md"], "no draft is left");
  assert.deepEqual(await apps.revise(root, "NOTES.md", { from: "two", to: null }), { ok: true });
  assert.equal(readFileSync(path.join(root, "NOTES.md"), "utf8"), "", "the link still leads somewhere");
  place("app/.x/mine", "m");
  await apps.revise(root, ".x/hooks/a", { from: null, to: "a" });
  await apps.revise(root, ".x/hooks/a", { from: "a", to: null });
  assert.deepEqual(readdirSync(path.join(root, ".x")), ["mine"]);
  await apps.revise(root, "only/this", { from: null, to: "a" });
  await apps.revise(root, "only/this", { from: "a", to: null });
  assert.equal(fs.existsSync(path.join(root, "only")), false);
});

test("nothing is written through a link that leads out of the app, or nowhere", async () => {
  const apps = createLocalApp();
  const root = path.join(box, "app");
  place("app/nsh.json", "{}");
  place("outside/a", "a");
  symlinkSync(path.join(box, "outside"), path.join(root, "folder"));
  symlinkSync(path.join(box, "outside/a"), path.join(root, "file"));
  symlinkSync(path.join(box, "nowhere"), path.join(root, "lost"));
  for (const [name, from] of [["folder/a", "a"], ["folder/new", null], ["file", "a"], ["lost", null], ["lost/new", null], ["../outside/a", "a"], ["../outside/new", null]]) {
    for (const to of ["b", null]) assert.deepEqual(await apps.revise(root, name, { from, to }), { ok: false, code: "outside" }, `${name} to ${to}`);
  }
  assert.deepEqual([readdirSync(path.join(box, "outside")), readFileSync(path.join(box, "outside/a"), "utf8"), readdirSync(box).sort()], [["a"], "a", ["app", "outside"]]);
});

test("a file that is saved while its successor is written is left as it was saved", async () => {
  const apps = createLocalApp();
  place("a.txt", "one");
  const real = fs.chmodSync;
  fs.chmodSync = (...given) => {
    real(...given);
    place("a.txt", "theirs");
  };
  syncBuiltinESMExports();
  try {
    assert.deepEqual(await apps.revise(box, "a.txt", { from: "one", to: "two" }), { ok: false, code: "changed_meanwhile" });
  } finally {
    fs.chmodSync = real;
    syncBuiltinESMExports();
  }
  assert.deepEqual([readFileSync(path.join(box, "a.txt"), "utf8"), readdirSync(box)], ["theirs", ["a.txt"]]);
});
