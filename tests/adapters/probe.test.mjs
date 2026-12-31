import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { homedir, tmpdir, userInfo } from "node:os";
import path from "node:path";
import { after, test } from "node:test";
import { createAstGrep } from "../../skills/nsh-app/scripts/adapters/ast-grep/index.mjs";
import { createLocalProbe } from "../../skills/nsh-app/scripts/adapters/local-probe/index.mjs";
import { canConfine, confined } from "../../skills/nsh-app/scripts/lib/confine.mjs";

/** With the real toolchain of this machine, in a home of its own. Skipped where there is none. */

const box = realpathSync(mkdtempSync(path.join(tmpdir(), "nsh probe ")));
after(() => rmSync(box, { recursive: true, force: true }));

function toolchain() {
  try {
    const file = realpathSync(execFileSync("which", ["nsh"], { encoding: "utf8" }).trim());
    return { path: file, root: path.dirname(path.dirname(file)) };
  } catch {
    return null;
  }
}
const real = toolchain();
const pin = JSON.parse(readFileSync(new URL("../../skills/nsh-app/data/tools.json", import.meta.url), "utf8")).scanner;
const programs = path.join(tmpdir(), "nsh-skills-test-tools");
const skip = !canConfine() ? "this machine cannot confine a command" : !real ? "no toolchain here" : false;

test("a confined command has no network, writes nowhere else, and cannot read the home directory", { skip: !canConfine() }, async () => {
  const inside = path.join(box, "in side");
  mkdirSync(inside);
  const server = createServer((_, response) => response.end("reached"));
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const run = (script) => {
    const [command, args] = confined("/bin/sh", ["-c", script], { write: [inside] });
    return spawnSync(command, args, { encoding: "utf8", cwd: inside });
  };
  try {
    assert.equal(run("echo ok > here && cat here").stdout, "ok\n");
    assert.notEqual(run(`echo no > "${box}/there"`).status, 0);
    assert.ok(!existsSync(path.join(box, "there")));
    assert.notEqual(run(`ln -s "${box}" out && echo no > out/there`).status, 0);
    assert.ok(!existsSync(path.join(box, "there")));
    assert.equal(run(`ls "${homedir()}"`).stdout, "");
    assert.doesNotMatch(run(`/usr/bin/curl -s -m 3 http://127.0.0.1:${server.address().port}`).stdout, /reached/);
  } finally {
    server.close();
  }
});

/** With another home for as long as `work` lasts, as a run in a home of its own has it. */
async function livingIn(home, work) {
  const { HOME } = process.env;
  process.env.HOME = home;
  try {
    return await work();
  } finally {
    process.env.HOME = HOME;
  }
}

test("a confined command reads what it is given in the home directory, and nothing beside it", { skip: !canConfine() }, async () => {
  const home = path.join(box, 'the "home" of one');
  const given = path.join(home, "a lib");
  for (const [file, text] of [["a lib/deep/in.ts", "given"], ["a lib-secret/key", "secret"], ["key", "secret"]]) {
    mkdirSync(path.dirname(path.join(home, file)), { recursive: true });
    writeFileSync(path.join(home, file), text);
  }
  symlinkSync(path.join(home, "key"), path.join(given, "link"));
  symlinkSync(path.join(home, "a lib-secret"), path.join(given, "folder"));
  await livingIn(home, () => {
    const read = (file, places) => {
      const [command, args] = confined("/bin/cat", [path.join(given, file)], places);
      return spawnSync(command, args, { encoding: "utf8" }).stdout;
    };
    for (const places of [{ read: [given] }, { write: [given] }]) {
      assert.equal(read("deep/in.ts", places), "given", JSON.stringify(places));
      for (const file of ["link", "folder/key", "../key", "../a lib-secret/key"]) assert.equal(read(file, places), "", file);
    }
    assert.equal(read("deep/in.ts", {}), "");
    for (const all of [home, path.dirname(home), "/"]) for (const places of [{ read: [all] }, { write: [given, all] }]) assert.throws(() => confined("/bin/cat", [], places), /home/, all);
  });
});

test("the home of the account stays closed while a command has another one", { skip: !canConfine() }, async () => {
  const other = path.join(box, "other home");
  mkdirSync(path.join(other, "given"), { recursive: true });
  await livingIn(other, () => {
    const [command, args] = confined("/bin/ls", [userInfo().homedir], { read: [path.join(other, "given")] });
    assert.equal(spawnSync(command, args, { encoding: "utf8" }).stdout, "");
    assert.throws(() => confined("/bin/ls", [], { read: [userInfo().homedir] }), /home/);
  });
});

test("a home directory that is written in other letters is the same one", { skip: !canConfine() || !existsSync(box.toUpperCase()) }, async () => {
  const home = path.join(box, "Letters");
  mkdirSync(home);
  writeFileSync(path.join(home, "key"), "secret");
  await livingIn(path.join(box, "lETTERS"), () => {
    const [command, args] = confined("/bin/cat", [path.join(home, "key")], {});
    assert.equal(spawnSync(command, args, { encoding: "utf8" }).stdout, "");
  });
});

function library(name, files) {
  const root = path.join(box, name);
  mkdirSync(root, { recursive: true });
  writeFileSync(path.join(root, "nsh.json"), JSON.stringify({ name: "lib", version: "0.1.0", exports: { lib: "index.ts" } }));
  for (const [file, text] of Object.entries(files)) writeFileSync(path.join(root, file), text);
  return root;
}
const good = 'import { View } from "nsh";\nexport function Good() { return <View class="p-4 bg-background" />; }\n';
const CASES = {
  good: [{ "index.ts": 'export * from "./good";\n' }, ["Good"], { checks: true, builds: true, failing: [], tokenFailing: [], unstyled: [] }],
  "type error": [{ "index.ts": 'export * from "./good";\nexport * from "./bad";\n', "bad.tsx": 'import { View } from "nsh";\nexport function Bad() { return <View nothing={1} />; }\n' }, ["Good", "Bad"], { checks: false, failing: ["bad.tsx"], tokenFailing: [] }],
  "own token": [{ "index.ts": 'export * from "./good";\nexport * from "./bad";\n', "bad.tsx": 'import { Text, type ColorToken } from "nsh";\nconst tone: ColorToken = "brand-of-its-own";\nexport function Bad() { return <Text>{tone}</Text>; }\n' }, ["Good", "Bad"], { checks: false, failing: ["bad.tsx"], tokenFailing: ["bad.tsx"] }],
  "own class": [{ "index.ts": 'export * from "./good";\nexport * from "./bad";\n', "bad.tsx": 'import { View } from "nsh";\nexport function Bad() { return <View class="bg-brand-of-its-own" />; }\n' }, ["Good", "Bad"], { checks: true, builds: true, unstyled: ["bad.tsx"] }],
  "missing name": [{ "index.ts": 'export * from "./good";\n' }, ["Good", "Gone"], { checks: false, failing: [] }],
};

const logged = [];
const directory = path.join(tmpdir(), "nsh-skills-test-tools", "probe");
const probe = createLocalProbe({ directory, log: { write: (topic, text) => logged.push(`${topic}: ${text}`) } });

for (const [what, [files, names, expected]] of Object.entries(CASES)) {
  test(`the real toolchain on a library with: ${what}`, { skip }, async () => {
    const root = library(what, { "good.tsx": good, ...files });
    const before = readdirSync(root).sort();
    const components = names.map((name) => ({ name, specifier: "lib" }));
    const tried = await probe.probe({ root, name: "lib", components, toolchain: real });
    assert.ok(tried.ok, tried.code);
    for (const [key, value] of Object.entries(expected)) assert.deepEqual(tried.value[key], value, `${key}: ${JSON.stringify(tried.value)} ${logged.at(-1)}`);
    assert.deepEqual(readdirSync(root).sort(), before, "the library is only read");
    assert.deepEqual(readdirSync(directory).filter((name) => name.startsWith("box-")), []);
  });
}

test("a library, the toolchain and what they keep may all lie in the home directory, and what is beside them stays closed", { skip }, async () => {
  const home = path.join(box, "lived in");
  const work = path.join(home, "work");
  mkdirSync(path.join(work, "bin"), { recursive: true });
  // Its folder's folder holds other projects as well.
  const file = path.join(work, "bin", "nsh");
  copyFileSync(real.path, file);
  mkdirSync(path.join(work, "other project"));
  writeFileSync(path.join(work, "other project", "secret.ts"), "export const secret = 1;\n");
  const root = library("lived in/state/snapshot", { "good.tsx": good, "index.ts": 'export * from "./good";\n' });
  const reaching = library("lived in/state/reaching", { "good.tsx": good, "index.ts": 'export * from "./good";\nexport { secret } from "../../work/other project/secret";\n' });
  const own = path.join(home, "state", "probe");
  await livingIn(home, async () => {
    const inHome = createLocalProbe({ directory: own, log: { write: (topic, text) => logged.push(`${topic}: ${text}`) } });
    const ask = (place) => inHome.probe({ root: place, name: "lib", components: [{ name: "Good", specifier: "lib" }], toolchain: { path: file, root: work } });
    const tried = await ask(root);
    assert.deepEqual([tried.code, tried.value?.checks, tried.value?.builds], [undefined, true, true], logged.at(-1));
    const reached = await ask(reaching);
    assert.equal(reached.value?.builds ?? false, false, "a file of another project would be in what it built");
  });
});

test("a library in the home directory is read by the scanner as well", { skip: !canConfine() }, async () => {
  const home = path.join(box, "read in");
  const root = library("read in/state/snapshot", { "good.tsx": good });
  await livingIn(home, async () => {
    // The program lies in the home directory, too.
    await createAstGrep({ directory: programs, workDir: path.join(box, "work"), pin, log: { write() {} } }).look(root, ["good.tsx"]);
    // Only the program: other tests put things there and take them away meanwhile.
    mkdirSync(path.join(home, "programs"));
    for (const name of readdirSync(programs).filter((item) => [`scanner-${pin.version}`, `scanner-${pin.version}.exe`].includes(item))) copyFileSync(path.join(programs, name), path.join(home, "programs", name));
    const scanner = createAstGrep({ directory: path.join(home, "programs"), workDir: path.join(home, "state", "work"), pin, log: { write: (topic, text) => logged.push(`${topic}: ${text}`) } });
    const read = await scanner.scan(root, ["good.tsx"]);
    assert.deepEqual([read.code, read.value?.get("good.tsx")?.complete], [undefined, true], logged.at(-1));
  });
});

test("a library does not run while it is tried out", { skip }, async () => {
  const mark = path.join(box, "ran");
  const root = library("runs", { "good.tsx": good, "index.ts": `export * from "./good";\n(globalThis as any).process?.exit?.(3);\nconsole.log(${JSON.stringify(mark)});\n` });
  const tried = await probe.probe({ root, name: "lib", components: [{ name: "Good", specifier: "lib" }], toolchain: real });
  assert.equal(tried.value.builds, true);
  assert.ok(!existsSync(mark) && readFileSync(path.join(root, "good.tsx"), "utf8") === good);
});

test("a toolchain that does not run closed in says nothing about the library", { skip }, async () => {
  // As a version manager puts it there: a script that calls the real one, which lies where nothing may be read.
  const shim = path.join(box, "shim", "bin", "nsh");
  mkdirSync(path.dirname(shim), { recursive: true });
  writeFileSync(shim, `#!/bin/sh\ncase "$HOME" in */box-*) echo "nsh: Operation not permitted" >&2; exit 126;; esac\nexec "${real.path}" "$@"\n`);
  chmodSync(shim, 0o755);
  // The type checker is there already: only the closed-in runs go through the shim's refusal.
  await probe.probe({ root: library("before", { "good.tsx": good, "index.ts": 'export * from "./good";\n' }), name: "lib", components: [{ name: "Good", specifier: "lib" }], toolchain: real });
  const root = library("through a shim", { "good.tsx": good, "index.ts": 'export * from "./good";\n' });
  const tried = await probe.probe({ root, name: "lib", components: [{ name: "Good", specifier: "lib" }], toolchain: { path: shim, root: path.dirname(path.dirname(shim)) } });
  assert.deepEqual(tried, { ok: false, code: "toolchain_closed" });
  assert.deepEqual(readdirSync(directory).filter((name) => name.startsWith("box-")), []);
});

test("a library that stops the toolchain before it checks anything is still refused", { skip }, async () => {
  const root = library("no such file", { "good.tsx": good });
  const tried = await probe.probe({ root, name: "lib", components: [{ name: "Good", specifier: "lib" }], toolchain: real });
  assert.deepEqual([tried.ok, tried.value?.checks, tried.value?.builds], [true, false, false]);
});
