import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { chmodSync, closeSync, copyFileSync, existsSync, linkSync, mkdirSync, mkdtempSync, openSync, readFileSync, readdirSync, realpathSync, renameSync, rmSync, statSync, symlinkSync, utimesSync, writeFileSync, writeSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, test } from "node:test";
import { createLocalWorkspace } from "../../skills/nsh-app/scripts/adapters/local-workspace/index.mjs";
import { createFakeWorkspace } from "../fakes/repository.mjs";
import { canConfine, shielded } from "../../skills/nsh-app/scripts/lib/confine.mjs";
import { cratesIn } from "../../skills/nsh-app/scripts/lib/crates.mjs";
import { flushDirectory, flushFile, makeDirectory, placeNew } from "../../skills/nsh-app/scripts/lib/disk.mjs";
import { run } from "../../skills/nsh-app/scripts/lib/run.mjs";

let box;
let top;
let space;

beforeEach(() => {
  box = realpathSync(mkdtempSync(path.join(tmpdir(), "nsh copies ")));
  top = path.join(box, "repo");
  mkdirSync(top);
  space = createLocalWorkspace({ directory: path.join(box, "work") });
});
afterEach(() => rmSync(box, { recursive: true, force: true }));

const put = (name, text = name, root = top) => {
  mkdirSync(path.dirname(path.join(root, name)), { recursive: true });
  writeFileSync(path.join(root, name), text);
};
const read = (name, root = top) => readFileSync(path.join(root, name), "utf8");
const git = (args, cwd = top) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.com", "-c", "protocol.file.allow=always", ...args], { cwd, stdio: "pipe" });
const commit = (cwd = top) => {
  git(["add", "-A"], cwd);
  git(["commit", "-qm", "x", "--allow-empty"], cwd);
};
const stage = async (root = top) => {
  const staged = await space.stage(root);
  assert.equal(staged.ok, true, staged.code);
  return staged.value;
};
/** What two lists of files disagree on. */
const changed = (before, after) =>
  [...new Set([...Object.keys(before), ...Object.keys(after)])]
    .sort()
    .map((name) => ({ name, before: before[name] ?? null, after: after[name] ?? null }))
    .filter((item) => item.before?.hash !== item.after?.hash || item.before?.mode !== item.after?.mode);
const left = () => (existsSync(path.join(box, "work")) ? readdirSync(path.join(box, "work")) : []);

test("the copy holds what the user has: unsaved to git, odd names, submodules within submodules, and no ignored files", async () => {
  const [deep, other] = ["deep", "other"].map((name) => path.join(box, name));
  for (const [root, name] of [[deep, "deep.ts"], [other, "lib.ts"]]) {
    put(name, "committed", root);
    put("gone.ts", "", root);
    git(["init", "-q"], root);
    commit(root);
  }
  git(["submodule", "add", "-q", deep, "in"], other);
  commit(other);
  git(["init", "-q"]);
  put(".gitignore", "secret.env\ndist/\nnode_modules/\n");
  put("app/nsh.json", "{}");
  put("app/App.tsx", "committed");
  put("app/gone.ts");
  put("src/target/kept.ts", "a folder with a tool's name");
  git(["add", "-f", "."]);
  git(["submodule", "add", "-q", other, "app/sub"]);
  git(["submodule", "add", "-q", other, "never fetched"]);
  git(["submodule", "update", "-q", "--init", "--recursive"]);
  commit();
  git(["submodule", "deinit", "-f", "never fetched"]);
  put("app/App.tsx", "edited since");
  rmSync(path.join(top, "app/gone.ts"));
  for (const name of ["app/two  spaces.ts", "app/line\nbreak.ts", "app/Ễ Ậ.ts", 'app/"quoted".ts', "app/tab\there.ts"]) put(name);
  put("app/sub/lib.ts", "edited since");
  put("app/sub/in/deep.ts", "edited since");
  put("app/sub/in/new.ts");
  rmSync(path.join(top, "app/sub/in/gone.ts"));
  put("secret.env");
  put("dist/out.js");
  put("app/node_modules/pkg/index.js", "needed");
  put("app/.nsh/vendor/crate/lib.rs", "needed");
  put("app/.nsh/out/bundle.js");
  put("beside/theirs.ts");
  git(["init", "-q"], path.join(top, "beside"));
  chmodSync(path.join(top, "app/App.tsx"), 0o755);

  const { id, app, inTop } = await stage(path.join(top, "app"));
  const tree = path.dirname(app);
  const entries = space.original(id);
  assert.equal(inTop, "app");
  assert.equal(statSync(path.join(app, "App.tsx")).mode & 0o777, 0o755);
  for (const name of ["app/App.tsx", "app/sub/lib.ts", "app/sub/in/deep.ts"]) assert.equal(read(name, tree), "edited since", name);
  for (const name of ["app/two  spaces.ts", "app/line\nbreak.ts", "app/Ễ Ậ.ts", 'app/"quoted".ts', "app/tab\there.ts", "src/target/kept.ts", "app/sub/in/new.ts", "app/sub/gone.ts", "beside/theirs.ts"]) assert.ok(Object.hasOwn(entries, name) && existsSync(path.join(tree, name)), name);
  for (const name of ["app/node_modules/pkg/index.js", "app/.nsh/vendor/crate/lib.rs"]) assert.equal(read(name, tree), "needed");
  for (const name of ["app/gone.ts", "app/sub/in/gone.ts", "secret.env", "dist/out.js", "app/.nsh/out/bundle.js", ".git", "beside/.git", "never fetched/lib.ts"]) assert.equal(existsSync(path.join(tree, name)), false, name);
  assert.deepEqual(changed(entries, await space.entries(id)), []);
  assert.deepEqual(changed(entries, await space.live(id)), []);
});

test("without git the app's own directory is copied", async () => {
  put("nsh.json", "{}");
  put("src/a.ts");
  put("target/debug/x");
  const { id, inTop } = await stage();
  assert.deepEqual([Object.keys(space.original(id)), inTop], [["nsh.json", "src/a.ts"], ""]);
});

test("a setting of the repository does not make git run a program", async () => {
  git(["init", "-q"]);
  put("nsh.json", "{}");
  put("hook.sh", `#!/bin/sh\ntouch "${box}/ran"\n`);
  chmodSync(path.join(top, "hook.sh"), 0o755);
  git(["config", "core.fsmonitor", `"${path.join(top, "hook.sh")}"`]);
  git(["ls-files"]);
  assert.equal(existsSync(path.join(box, "ran")), true, "git itself would");
  rmSync(path.join(box, "ran"));
  const { id } = await stage();
  await space.live(id);
  put("tree/new.ts", "", path.join(box, "work", id));
  await space.entries(id);
  assert.equal(existsSync(path.join(box, "ran")), false);
});

const REFUSED = {
  "a link out through another link": () => {
    mkdirSync(path.join(box, "outside"));
    symlinkSync("../outside", path.join(top, "one"));
    symlinkSync("one", path.join(top, "two"));
    rmSync(path.join(top, "one"));
    symlinkSync("../outside", path.join(top, "zz"));
    rmSync(path.join(top, "two"));
    symlinkSync("zz", path.join(top, "aa"));
  },
  "a link by its whole path, even into the repository": () => symlinkSync(path.join(top, "nsh.json"), path.join(top, "again")),
  "a link to nothing outside": () => symlinkSync("../never", path.join(top, "again")),
  "a library outside, named in the app's manifest": () => put("nsh.json", '{"dependencies":{"a":{"path":"../a"}}}'),
  "a crate outside, named by a crate inside": () => put("ext/own/Cargo.toml", '[dependencies]\nserde = "1"\na = { version = "1", path = \'../../../a\' }\n'),
  "a library named by its whole path, even in the repository": () => {
    put("libs/a/nsh.json", "{}");
    put("nsh.json", JSON.stringify({ dependencies: { a: { path: path.join(top, "libs/a") } } }));
  },
  "a library named by a way through another folder": () => {
    put("libs/a/nsh.json", "{}");
    put("scratch/x");
    put("nsh.json", '{"dependencies":{"a":{"path":"scratch/../libs/a"}}}');
  },
  "a library inside that is a link out": () => {
    mkdirSync(path.join(box, "a"));
    put(".gitignore", "libs\n");
    mkdirSync(path.join(top, "libs"));
    symlinkSync("../../a", path.join(top, "libs/a"));
    put("nsh.json", '{"dependencies":{"a":{"path":"./libs/a"}}}');
    git(["init", "-q"]);
  },
  "a package linked in from elsewhere": () => {
    mkdirSync(path.join(box, "pkg"));
    mkdirSync(path.join(top, "node_modules"));
    symlinkSync(path.join(box, "pkg"), path.join(top, "node_modules/pkg"));
  },
  "its packages all somewhere else": () => {
    put("pkg/index.js", "x", box);
    symlinkSync(path.join(box, "pkg"), path.join(top, "node_modules"));
  },
  "its packages all somewhere else, by a relative link": () => {
    put("pkg/index.js", "x", box);
    symlinkSync("../pkg", path.join(top, "node_modules"));
  },
  "its crates below a folder that is somewhere else": () => {
    put("made/vendor/crate/lib.rs", "x", box);
    symlinkSync(path.join(box, "made"), path.join(top, ".nsh"));
  },
  "its crates below a folder that is elsewhere in it": () => {
    put("deep/er/made/vendor/crate/lib.rs", "x");
    symlinkSync("deep/er/made", path.join(top, ".nsh"));
  },
  "a package linked to what is not taken along": () => {
    git(["init", "-q"]);
    put(".gitignore", "node_modules\ncache/\n");
    put("cache/pkg/index.js");
    put("node_modules/real/index.js");
    symlinkSync("../cache/pkg", path.join(top, "node_modules/pkg"));
  },
  "its packages in a folder that is not taken along": () => {
    git(["init", "-q"]);
    put(".gitignore", "node_modules\ncache/\n");
    put("cache/index.js");
    symlinkSync("cache", path.join(top, "node_modules"));
  },
};
for (const [name, make] of Object.entries(REFUSED)) {
  test(`no copy is made of a repository with ${name}`, async () => {
    put("nsh.json", "{}");
    make();
    assert.deepEqual(await space.stage(top), { ok: false, code: "leads_outside" });
    assert.deepEqual(left(), [], "and nothing is left behind");
  });
}

test("a library in a submodule that was never fetched is named as what is missing", async () => {
  const other = path.join(box, "other");
  put("nsh.json", "{}", other);
  git(["init", "-q"], other);
  commit(other);
  put("nsh.json", '{"dependencies":{"a":{"path":"libs/a/ui"}}}');
  git(["init", "-q"]);
  git(["submodule", "add", "-q", other, "libs/a"]);
  commit();
  put("libs/a/ui/nsh.json", "{}");
  assert.equal((await space.stage(top)).ok, true);
  git(["submodule", "deinit", "-q", "-f", "libs/a"]);
  const before = left();
  assert.deepEqual(await space.stage(top), { ok: false, code: "submodule_missing" });
  assert.deepEqual(left(), before);
});

test("copies are known by name and age, whatever else lies beside them", async () => {
  assert.deepEqual(space.list(), []);
  put("nsh.json", "{}");
  const { id } = await stage();
  writeFileSync(path.join(box, "work", ".DS_Store"), "");
  symlinkSync("removed-just-now", path.join(box, "work", "copy-gone"));
  assert.deepEqual(space.list().map((item) => item.id), [id]);
  assert.ok(Math.abs(space.list()[0].at - Date.now()) < 60_000);
  await space.remove(id);
  await space.remove(id);
  assert.deepEqual(space.list(), []);
});

test("a link and a library inside the repository are fine", async () => {
  put("libs/a/nsh.json", "{}");
  put("app/nsh.json", '{"dependencies":{"a":{"path":"../libs/a"}}}');
  symlinkSync("../libs/a", path.join(top, "app/linked"));
  git(["init", "-q"]);
  const tree = path.dirname((await stage(path.join(top, "app"))).app);
  assert.equal(read("app/linked/nsh.json", tree), "{}");
  put("libs/a/new.ts", "x", tree);
  assert.equal(existsSync(path.join(top, "libs/a/new.ts")), false);
});

test("packages that several apps of a repository share by a link are shared in the copy as well", async () => {
  git(["init", "-q"]);
  put(".gitignore", "node_modules\n");
  put("apps/one/nsh.json", "{}");
  put("node_modules/pkg/index.js", "needed");
  symlinkSync("../../node_modules", path.join(top, "apps/one/node_modules"));
  const { app, tree } = await stage(path.join(top, "apps/one"));
  assert.equal(read("node_modules/pkg/index.js", app), "needed");
  assert.equal(realpathSync(path.join(app, "node_modules")), path.join(tree, "node_modules"), "and not in the user's repository");
  // One that led nowhere before is nothing to refuse a copy for.
  rmSync(path.join(top, "node_modules"), { recursive: true });
  assert.equal((await space.stage(path.join(top, "apps/one"))).ok, true);
});

test("entries: changed, new and removed files, but nothing the tools made or any repository ignores", async () => {
  const other = path.join(box, "other");
  put("lib.ts", "sub", other);
  put(".gitignore", "made.js\n", other);
  git(["init", "-q"], other);
  commit(other);
  git(["init", "-q"]);
  put(".gitignore", "*.log\nout/\n");
  for (const name of ["nsh.json", "a.ts", "b.ts", "src/target/kept.ts", "kept.log"]) put(name);
  git(["add", "-f", "."]);
  git(["submodule", "add", "-q", other, "sub"]);
  const { id, app } = await stage();
  put("a.ts", "changed", app);
  put("new.ts", "new", app);
  put("sub/new.ts", "new", app);
  put("src/target/kept.ts", "changed", app);
  put("kept.log", "tracked all the same", app);
  chmodSync(path.join(app, "nsh.json"), 0o755);
  rmSync(path.join(app, "b.ts"));
  for (const name of ["run.log", "out/x.js", "sub/made.js", ".nsh/out/y.js", "target/debug/z"]) put(name, "made", app);
  assert.deepEqual(changed(space.original(id), await space.entries(id)).map(({ name, before, after }) => [name, before !== null, after !== null]), [
    ["a.ts", true, true],
    ["b.ts", true, false],
    ["kept.log", true, true],
    ["new.ts", false, true],
    ["nsh.json", true, true],
    ["src/target/kept.ts", true, true],
    ["sub/new.ts", false, true],
  ]);
  assert.deepEqual(changed(space.original(id), await space.live(id)), [], "the repository itself is as it was");
});

test("the repository as it is now: every kind of change shows, also in files nobody meant to write", async () => {
  git(["init", "-q"]);
  for (const name of ["nsh.json", "a.ts", "run.sh", "gone.ts"]) put(name);
  symlinkSync("a.ts", path.join(top, "linked"));
  const { id } = await stage();
  chmodSync(path.join(top, "run.sh"), 0o755);
  rmSync(path.join(top, "gone.ts"));
  rmSync(path.join(top, "linked"));
  symlinkSync("run.sh", path.join(top, "linked"));
  put("more.ts");
  assert.deepEqual(changed(space.original(id), await space.live(id)).map(({ name }) => name), ["gone.ts", "linked", "more.ts", "run.sh"]);
  rmSync(top, { recursive: true });
  assert.equal(await space.live(id), null, "gone altogether is not the same as empty");
});

test("a clone goes its own way, and files are carried between copies with their modes", async () => {
  put("nsh.json", "{}");
  put("a.ts", "old");
  const { id } = await stage();
  const one = (await space.clone(id)).value;
  put("a.ts", "one", one.app);
  put("src/new.sh", "one", one.app);
  chmodSync(path.join(one.app, "src/new.sh"), 0o755);
  const two = (await space.clone(id)).value;
  assert.equal(read("a.ts", two.app), "old");
  await space.carry(one.id, two.id, ["src/new.sh"]);
  assert.deepEqual([read("src/new.sh", two.app), statSync(path.join(two.app, "src/new.sh")).mode & 0o777, read("a.ts", two.app)], ["one", 0o755, "old"]);
  assert.deepEqual([...(await space.texts(one.id, ["a.ts", "none"]))], [["a.ts", "one"], ["none", null]]);
  assert.equal(readFileSync(await space.note(one.id, "notes.md", "words"), "utf8"), "words");
  assert.deepEqual(space.list().map((item) => item.id).sort(), [id, one.id, two.id].sort());
});

test("a folder git knows that has become a file since: the copy has the file, and can be read again", async () => {
  git(["init", "-q"]);
  put("nsh.json", "{}");
  put("parts/one.ts");
  commit();
  rmSync(path.join(top, "parts"), { recursive: true });
  put("parts", "a file now");
  const { id, app } = await stage();
  assert.equal(read("parts", app), "a file now");
  assert.deepEqual(Object.keys(space.original(id)).sort(), ["nsh.json", "parts"]);
  for (const now of [await space.entries(id), await space.live(id)]) assert.deepEqual(changed(space.original(id), now), []);
  assert.equal((await space.texts(id, ["parts/one.ts"])).get("parts/one.ts"), null);
});

test("a folder that has become a link: what lies behind it is not the repository's", async () => {
  git(["init", "-q"]);
  for (const name of ["nsh.json", "libs/one/nsh.json", "libs/one/deep/a.ts"]) put(name);
  commit();
  put("nsh.json", "theirs", path.join(box, "theirs"));
  put("deep/a.ts", "theirs", path.join(box, "theirs"));
  const { id, app } = await stage();
  const bench = (await space.clone(id)).value;
  rmSync(path.join(app, "libs/one"), { recursive: true });
  symlinkSync(path.join(box, "theirs"), path.join(app, "libs/one"));
  const seen = await space.entries(id);
  assert.deepEqual([Object.keys(seen).sort(), seen["libs/one"].mode], [["libs/one", "nsh.json"], "link"]);
  const taken = await space.mirror(id, bench.id);
  assert.deepEqual([taken.ok, existsSync(path.join(bench.app, "libs"))], [true, false], "nothing of it comes to the bench");
  assert.deepEqual(await space.carry(bench.id, id, ["nsh.json"], await space.entries(id)), []);
  put("libs/one/nsh.json", "made", bench.app);
  assert.deepEqual(await space.carry(bench.id, id, ["libs/one/nsh.json"]), ["libs/one/nsh.json"], "nor is anything written through it");
  put("libs/one/new/b.ts", "made", bench.app);
  assert.deepEqual(await space.carry(bench.id, id, ["libs/one/new/b.ts"]), ["libs/one/new/b.ts"]);
  assert.deepEqual([read("nsh.json", path.join(box, "theirs")), readdirSync(path.join(box, "theirs")).sort()], ["theirs", ["deep", "nsh.json"]]);

  rmSync(path.join(top, "libs/one"), { recursive: true });
  symlinkSync("../other", path.join(top, "libs/one"));
  put("other/nsh.json", "inside the repository");
  assert.deepEqual(Object.keys(await space.live(id)).sort(), ["libs/one", "nsh.json", "other/nsh.json"]);
  assert.deepEqual(Object.keys(space.original((await stage()).id)).sort(), ["libs/one", "nsh.json", "other/nsh.json"]);
});

test("a file is carried over only while what is there is what was expected", async () => {
  for (const name of ["nsh.json", "a.ts", "b.ts", "run.sh"]) put(name);
  const { id, app } = await stage();
  const other = (await space.clone(id)).value;
  const known = await space.entries(id);
  for (const name of ["a.ts", "b.ts", "run.sh", "new.ts", "taken.ts"]) put(name, "made by a tool", other.app);
  chmodSync(path.join(other.app, "run.sh"), 0o755);
  put("b.ts", "saved just now", app);
  put("taken.ts", "saved just now", app);
  assert.deepEqual(await space.carry(other.id, id, ["a.ts", "b.ts", "run.sh", "new.ts", "taken.ts"], known), ["b.ts", "taken.ts"]);
  assert.deepEqual(["a.ts", "b.ts", "run.sh", "new.ts", "taken.ts"].map((name) => read(name, app)), ["made by a tool", "saved just now", "made by a tool", "made by a tool", "saved just now"]);
  assert.equal(statSync(path.join(app, "run.sh")).mode & 0o777, 0o755);
  assert.deepEqual(readdirSync(app).sort(), ["a.ts", "b.ts", "new.ts", "nsh.json", "run.sh", "taken.ts"], "no half files");
});

test("whoever saves a file while another one is carried over it keeps what they saved", async () => {
  for (const name of ["nsh.json", "a.ts", "new.ts"]) put(name);
  rmSync(path.join(top, "new.ts"));
  const { id, app } = await stage();
  const other = (await space.clone(id)).value;
  const known = await space.entries(id);
  for (const name of ["a.ts", "new.ts"]) put(name, "made by a tool", other.app);
  const moments = {
    "just before the new one is put there": (file) => writeFileSync(file, "saved just now"),
    "in the old file, which their program still has open": (file) => {
      const aside = readdirSync(app).find((name) => name.startsWith(`${path.basename(file)}.`) && name.endsWith(".old"));
      if (aside) writeFileSync(path.join(app, aside), "saved just now");
      else writeFileSync(file, "saved just now");
    },
  };
  for (const [moment, save] of Object.entries(moments)) {
    for (const name of ["a.ts", "new.ts"]) {
      const racing = createLocalWorkspace({ directory: path.join(box, "work"), link: (draft, file) => (save(file), linkSync(draft, file)) });
      assert.deepEqual(await racing.carry(other.id, id, [name], known), [name], moment);
      assert.equal(read(name, app), "saved just now", `${moment}: ${name}`);
      assert.deepEqual(readdirSync(app).filter((item) => /\.(old|new)$/.test(item)), []);
      if (name === "new.ts") rmSync(path.join(app, name));
      else put(name, read(name, top), app);
    }
  }
  const racing = createLocalWorkspace({ directory: path.join(box, "work"), rename: (file, side) => (writeFileSync(file, "saved just now"), renameSync(file, side)) });
  assert.deepEqual([await racing.carry(other.id, id, ["a.ts"], known), read("a.ts", app)], [["a.ts"], "saved just now"], "before the old one is taken out");
});

test("what is installed for the app is no part of the repository, and it is known when it changes", async () => {
  git(["init", "-q"]);
  put(".gitignore", "node_modules\n.nsh\n");
  put("app/nsh.json", "{}");
  put("app/node_modules/one/index.js", "a");
  put("app/.nsh/vendor/two/index.tsx", "a");
  put("node_modules/shared/index.js", "a");
  commit();
  const { value } = await space.stage(path.join(top, "app"));
  const { id } = value;
  assert.equal(await space.installed(id), true);
  for (const noise of ["app/.nsh/out/x.js", "app/target/x", "app/App.tsx"]) put(noise);
  assert.equal(await space.installed(id), true);
  for (const file of ["app/node_modules/one/index.js", "app/.nsh/vendor/two/more.tsx", "node_modules/shared/index.js"]) {
    const again = (await space.stage(path.join(top, "app"))).value;
    put(file, "something longer");
    assert.equal(await space.installed(again.id), false, file);
  }
  rmSync(path.join(top, "app/node_modules"), { recursive: true });
  assert.equal(await space.installed((await space.stage(path.join(top, "app"))).value.id), true);
  assert.equal(await space.installed(id), false);
});

test("a copy that is gone, or that cannot be read, has no files anyone can tell", async () => {
  put("nsh.json", "{}");
  const { id, app } = await stage();
  put("closed.ts", "", app);
  chmodSync(path.join(app, "closed.ts"), 0);
  if (process.getuid?.() !== 0) assert.equal(await space.entries(id), null);
  rmSync(path.join(box, "work", id), { recursive: true });
  assert.equal(await space.entries(id), null);
});

test("one copy made like another: files, modes, folders that became files, and nothing through a link", async () => {
  git(["init", "-q"]);
  put(".gitignore", "cache/\n");
  for (const name of ["nsh.json", "a.ts", "deep/er/b.ts", "swap", "folder/c.ts", "plain.ts", "kept.ts", "run.sh"]) put(name);
  symlinkSync("a.ts", path.join(top, "link"));
  symlinkSync("folder", path.join(top, "way"));
  const { id } = await stage();
  const work = (await space.clone(id)).value;
  const bench = (await space.clone(id)).value;
  put("cache/made.js", "by a tool", bench.app);
  put("left/over.ts", "by a tool", bench.app);
  mkdirSync(path.join(box, "outside"));
  put("way/d.ts", "outside", path.join(box, "outside"));
  put("a.ts", "changed", work.app);
  put("cache/theirs.js", "ignored", work.app);
  chmodSync(path.join(work.app, "run.sh"), 0o755);
  rmSync(path.join(work.app, "deep"), { recursive: true });
  rmSync(path.join(work.app, "swap"));
  put("swap/now/a/folder.ts", "x", work.app);
  rmSync(path.join(work.app, "folder"), { recursive: true });
  put("folder", "now a file", work.app);
  rmSync(path.join(work.app, "plain.ts"));
  symlinkSync(path.join(box, "outside"), path.join(work.app, "plain.ts"));
  rmSync(path.join(work.app, "way"));
  put("way/own.ts", "now a folder", work.app);
  symlinkSync(path.join(box, "outside"), path.join(work.app, "new-link"));
  const taken = await space.mirror(work.id, bench.id);
  assert.equal(taken.ok, true, taken.code);
  assert.deepEqual(changed(await space.entries(work.id), taken.value), [], "what was taken over is what was there");
  const odd = ["new-link", "plain.ts"];
  assert.deepEqual(changed(taken.value, await space.entries(bench.id)).map(({ name, after }) => [name, after]), odd.map((name) => [name, null]), "a link is told of and not made");
  assert.deepEqual([read("cache/made.js", bench.app), existsSync(path.join(bench.app, "cache/theirs.js")), existsSync(path.join(bench.app, "deep"))], ["by a tool", false, false]);
  assert.deepEqual(readdirSync(path.join(box, "outside")), ["way"], "and nothing was written behind one");
  assert.deepEqual(changed(space.original(id), await space.entries(id)), []);
  assert.deepEqual((await space.mirror(work.id, bench.id)).value, taken.value, "again makes no difference");
  rmSync(path.join(box, "work", work.id, "tree"), { recursive: true });
  assert.equal((await space.mirror(work.id, bench.id)).ok, false);
});

/** A repository, a copy in which `edit` was made, and the bundle that brings it back. */
async function ready(files, edit, options = {}) {
  space = createLocalWorkspace({ directory: path.join(box, "work"), ...options });
  put("nsh.json", "{}");
  for (const [name, text] of Object.entries(files)) put(name, text);
  options.prepare?.();
  const { id } = await stage();
  const work = (await space.clone(id)).value;
  edit(work.app);
  const changes = changed(space.original(id), await space.entries(work.id));
  const bundle = await space.bundle({ original: id, work: work.id, changes });
  assert.equal(bundle.ok, true, bundle.code);
  const [change] = changes;
  return { id: bundle.value, change, changes, back: ({ name, before, after }) => ({ name, before: after, after: before }) };
}
const mode = (name) => statSync(path.join(top, name)).mode & 0o777;
const rest = () => readdirSync(path.join(top, "src")).sort();

test("a file is put back byte for byte, with its own mode, and undone the same way", async () => {
  const text = "no newline at the end\r\n\u0000Ễ";
  const { id, change, back } = await ready({ "src/run.sh": text }, (app) => {
    put("src/run.sh", "next", app);
    chmodSync(path.join(app, "src/run.sh"), 0o700);
  }, { prepare: () => chmodSync(path.join(top, "src/run.sh"), 0o751) });
  assert.equal(await space.stateOf(id, change), "before");
  assert.deepEqual(await space.put(id, change), { ok: true });
  assert.deepEqual([read("src/run.sh"), mode("src/run.sh"), await space.stateOf(id, change), rest()], ["next", 0o700, "after", ["run.sh"]]);
  assert.deepEqual(await space.put(id, change), { ok: true }, "said twice, done once");
  assert.deepEqual(await space.put(id, back(change)), { ok: true });
  assert.deepEqual([read("src/run.sh"), mode("src/run.sh"), rest()], [text, 0o751, ["run.sh"]]);
});

test("a new file is made only where there is none, and undone only while it is as made", async () => {
  const { id, change, back } = await ready({}, (app) => put("src/deep/new.ts", "made", app));
  put("src/deep/new.ts", "the user was first");
  assert.equal((await space.put(id, change)).code, "moved");
  assert.equal(read("src/deep/new.ts"), "the user was first");
  rmSync(path.join(top, "src"), { recursive: true });
  assert.deepEqual(await space.put(id, change), { ok: true });
  put("src/deep/new.ts", "made, then edited");
  assert.equal((await space.put(id, back(change))).code, "moved");
  assert.equal(read("src/deep/new.ts"), "made, then edited");
  put("src/deep/new.ts", "made");
  chmodSync(path.join(top, "src/deep/new.ts"), change.after.mode);
  assert.deepEqual(await space.put(id, back(change)), { ok: true });
  assert.deepEqual(readdirSync(top), ["nsh.json"], "with the directories that were made for it");
});

test("a file that moved on is left alone: edited, another mode, gone, a link, a directory, or below a link", async () => {
  const { id, change } = await ready({ "src/a.ts": "old" }, (app) => put("src/a.ts", "next", app));
  const file = path.join(top, "src/a.ts");
  const outside = path.join(box, "outside");
  put("a.ts", "old", outside);
  chmodSync(path.join(outside, "a.ts"), change.before.mode);
  const attempt = async () => (await space.put(id, change)).code;

  put("src/a.ts", "edited");
  assert.deepEqual([await attempt(), read("src/a.ts")], ["moved", "edited"]);
  put("src/a.ts", "old");
  chmodSync(file, 0o755);
  assert.deepEqual([await attempt(), mode("src/a.ts")], ["moved", 0o755]);
  rmSync(file);
  assert.deepEqual([await attempt(), existsSync(file)], ["moved", false]);
  symlinkSync(path.join(outside, "a.ts"), file);
  assert.equal(await attempt(), "moved");
  rmSync(file);
  mkdirSync(file);
  assert.equal(await attempt(), "moved");
  rmSync(path.join(top, "src"), { recursive: true });
  symlinkSync(outside, path.join(top, "src"));
  assert.equal(await attempt(), "moved");
  assert.deepEqual([read("a.ts", outside), readdirSync(outside)], ["old", ["a.ts"]]);
});

test("whoever saves the file while it is being replaced keeps what they saved", async () => {
  let meanwhile = () => {};
  const link = (from, to) => {
    meanwhile(to);
    linkSync(from, to);
  };
  const file = () => path.join(top, "src/a.ts");
  const { id, change } = await ready({ "src/a.ts": "old" }, (app) => put("src/a.ts", "next", app), { link });

  // An editor that writes a new file, just when ours was about to go in.
  meanwhile = (to) => to === file() && writeFileSync(to, "theirs");
  assert.deepEqual(await space.put(id, change), { ok: false, code: "moved" });
  assert.deepEqual([read("src/a.ts"), rest()], ["theirs", ["a.ts"]]);

  // Saved between the look and the taking out: the look at what was taken finds it.
  meanwhile = () => {};
  put("src/a.ts", "old");
  chmodSync(file(), change.before.mode);
  const late = { ...change, after: { mode: change.after.mode, get hash() { put("src/a.ts", "just now"); return change.after.hash; } } };
  assert.deepEqual(await space.put(id, late), { ok: false, code: "moved" });
  assert.deepEqual([read("src/a.ts"), rest()], ["just now", ["a.ts"]]);

  // A program that held the old file open and wrote to it after it was taken out.
  put("src/a.ts", "old");
  chmodSync(file(), change.before.mode);
  const handle = openSync(file(), "r+");
  meanwhile = (to) => to === file() && writeSync(handle, "OLD but longer", 0);
  const told = await space.put(id, change);
  closeSync(handle);
  assert.equal(told.code, "moved");
  assert.equal(readFileSync(told.aside, "utf8"), "OLD but longer");
  assert.equal(space.kept(id, change).aside, told.aside);
  assert.equal(await space.stateOf(id, change), "other");
});

test("a death between any two steps leaves a state that is known, and going on finishes it", async () => {
  const { id, change, back } = await ready({ "src/a.ts": "old" }, (app) => put("src/a.ts", "next", app));
  const file = path.join(top, "src/a.ts");
  const side = path.join(top, "src", `.a.ts.${id.slice(-8)}.old`);
  const draft = path.join(top, "src", `.a.ts.${id.slice(-8)}.new`);

  writeFileSync(draft, "half of i");
  assert.equal(await space.stateOf(id, change), "before");
  renameSync(file, side);
  assert.equal(await space.stateOf(id, change), "taken");
  assert.deepEqual(await space.put(id, change), { ok: true });
  assert.deepEqual([read("src/a.ts"), rest()], ["next", ["a.ts"]]);

  // In, but the old one not cleared away yet.
  writeFileSync(side, "old");
  chmodSync(side, change.before.mode);
  assert.equal(await space.stateOf(id, change), "after");
  assert.deepEqual(await space.put(id, change), { ok: true });
  assert.deepEqual(rest(), ["a.ts"]);

  // Taken out, and then gone from the side too: nobody can tell what happened.
  rmSync(file);
  assert.equal(await space.stateOf(id, change), "other");
  assert.equal(await space.stateOf(id, back(change)), "other");
});

test("one that was cut short can be made whole and then turned round, wherever it stopped", async () => {
  const { id, change, back } = await ready({ "src/a.ts": "old" }, (app) => put("src/a.ts", "next", app));
  const file = path.join(top, "src/a.ts");
  const side = path.join(top, "src", `.a.ts.${id.slice(-8)}.old`);
  const aside = (text) => {
    writeFileSync(side, text);
    chmodSync(side, change.before.mode);
  };
  const stops = {
    "taken out": () => renameSync(file, side),
    "put in, the old one still beside it": () => (writeFileSync(file, "next"), aside("old")),
    "put back, the old one still beside it": () => aside("old"),
    "nothing done yet": () => {},
    "all done": () => writeFileSync(file, "next"),
  };
  for (const [name, stop] of Object.entries(stops)) {
    writeFileSync(file, "old");
    stop();
    assert.deepEqual(await space.settle(id, change), { ok: true }, name);
    assert.deepEqual(rest(), ["a.ts"], name);
    assert.deepEqual(await space.put(id, back(change)), { ok: true }, name);
    assert.deepEqual([read("src/a.ts"), rest()], ["old", ["a.ts"]], name);
  }
  // The user's editor puts the very same file back at the last moment.
  writeFileSync(file, "old");
  stops["taken out"]();
  const late = createLocalWorkspace({ directory: path.join(box, "work"), link: (from, to) => (copyFileSync(from, to), linkSync(from, to)) });
  assert.deepEqual(await late.settle(id, change), { ok: true });
  assert.deepEqual([read("src/a.ts"), rest()], ["old", ["a.ts"]]);
  // Somebody else's work, in the file or beside it, is nobody's to clear away.
  writeFileSync(file, "theirs");
  aside("old");
  await space.settle(id, change);
  assert.deepEqual([read("src/a.ts"), readFileSync(side, "utf8")], ["theirs", "old"]);
  writeFileSync(file, "next");
  aside("written to since");
  await space.settle(id, change);
  assert.equal(readFileSync(side, "utf8"), "written to since");
});

test("a file system without hard links still never writes over a file", async () => {
  const link = () => {
    throw Object.assign(new Error("not here"), { code: "ENOTSUP" });
  };
  const { id, change, changes, back } = await ready({ "src/a.ts": "old" }, (app) => {
    put("src/a.ts", "next", app);
    put("src/b.sh", "new", app);
    chmodSync(path.join(app, "src/b.sh"), 0o755);
  }, { link });
  for (const item of changes) assert.deepEqual(await space.put(id, item), { ok: true });
  assert.deepEqual([read("src/a.ts"), read("src/b.sh"), mode("src/b.sh"), rest()], ["next", "new", 0o755, ["a.ts", "b.sh"]]);
  assert.deepEqual(await space.put(id, back(change)), { ok: true });
  assert.equal(read("src/a.ts"), "old");
});

test("without hard links, too, whoever saves in the last moment keeps what they saved", async () => {
  const link = (_from, to) => {
    if (!existsSync(to)) writeFileSync(to, "the user's");
    throw Object.assign(new Error("not here"), { code: "ENOTSUP" });
  };
  const { id, change } = await ready({ "src/a.ts": "old" }, (app) => put("src/a.ts", "next", app), { link });
  assert.equal((await space.put(id, change)).code, "moved");
  assert.deepEqual([read("src/a.ts"), rest()], ["the user's", ["a.ts"]]);
});

test("the new file is lost on its way in: the old one goes back to its place", async () => {
  let calls = 0;
  const link = (from, to) => {
    if ((calls += 1) > 1) return linkSync(from, to);
    rmSync(from);
    throw Object.assign(new Error("input/output error"), { code: "EIO" });
  };
  const { id, change } = await ready({ "src/a.ts": "old" }, (app) => put("src/a.ts", "next", app), { link });
  assert.equal((await space.put(id, change)).ok, false);
  assert.deepEqual([read("src/a.ts"), rest()], ["old", ["a.ts"]]);
  assert.deepEqual(await space.put(id, change), { ok: true });
});

test("a repository that is gone cannot say what it ignores, and nothing is taken for wanted", async () => {
  git(["init", "-q"]);
  put(".gitignore", "secret.env\n");
  put("nsh.json", "{}");
  const { id } = await stage();
  put("tree/secret.env", "made by a build", path.join(box, "work", id));
  assert.deepEqual(Object.keys(await space.entries(id)), [".gitignore", "nsh.json"]);
  rmSync(path.join(top, ".git"), { recursive: true });
  assert.equal(await space.entries(id), null);
});

test("a place that cannot be written says so and keeps the file", async () => {
  const { id, change } = await ready({ "src/a.ts": "old" }, (app) => put("src/a.ts", "next", app));
  chmodSync(path.join(top, "src"), 0o500);
  assert.deepEqual(await space.put(id, change), { ok: false, code: "denied" });
  chmodSync(path.join(top, "src"), 0o700);
  assert.deepEqual([read("src/a.ts"), rest()], ["old", ["a.ts"]]);
});

test("nothing is bundled that is not what was seen, and nothing damaged is ever put anywhere", async () => {
  const { id, change } = await ready({ "a.ts": "old" }, (app) => put("a.ts", "next", app));
  writeFileSync(space.kept(id, change).after, "something else");
  assert.equal((await space.put(id, change)).code, "damaged");
  assert.equal(read("a.ts"), "old");

  const { id: original } = await stage();
  const work = (await space.clone(original)).value;
  put("a.ts", "seen", work.app);
  symlinkSync("a.ts", path.join(work.app, "linked"));
  const changes = changed(space.original(original), await space.entries(work.id));
  const before = left().length;
  assert.deepEqual(await space.bundle({ original, work: work.id, changes }), { ok: false, code: "unsupported" }, "a link is no plain file");
  put("a.ts", "changed after it was seen", work.app);
  assert.deepEqual(await space.bundle({ original, work: work.id, changes: changes.slice(0, 1) }), { ok: false, code: "moved" });
  assert.equal(left().length, before, "and nothing is left of either");
});

test("a command run in the copy cannot write into the repository", async (t) => {
  if (!canConfine()) return t.skip("this machine cannot confine a command");
  put("a.ts", "old");
  const script = `echo changed > "${top}/a.ts"; echo made > "${top}/b.ts"; echo fine > "${box}/c.ts"`;
  await run(...shielded("/bin/sh", ["-c", script], top), { cwd: box });
  assert.deepEqual([read("a.ts"), existsSync(path.join(top, "b.ts")), read("c.ts", box)], ["old", false, "fine\n"]);
});

/** The same questions put to the fake that every test of the repair stands on. */
const KINDS = {
  "the fake": () => {
    const fake = createFakeWorkspace({ inTop: "app" });
    const tree = (id) => fake.tree(`/copies/${id}`);
    return { port: fake, write: fake.write, text: fake.text, erase: (name) => fake.files.delete(name), edit: (id, name, text) => (text === null ? tree(id).delete(name) : tree(id).set(name, { text, mode: tree(id).get(name)?.mode ?? 0o644 })) };
  },
  "the real one": () => {
    git(["init", "-q"]);
    const at = (id, name) => path.join(box, "work", id, "tree", name);
    return {
      port: space,
      write: (name, text, mode = 0o644) => {
        put(name, text);
        chmodSync(path.join(top, name), mode);
      },
      text: (name) => (existsSync(path.join(top, name)) ? read(name) : null),
      erase: (name) => rmSync(path.join(top, name)),
      edit: (id, name, text) => (text === null ? rmSync(at(id, name)) : (mkdirSync(path.dirname(at(id, name)), { recursive: true }), writeFileSync(at(id, name), text))),
    };
  },
};
for (const [which, make] of Object.entries(KINDS)) {
  test(`contract of a workspace: ${which}`, async () => {
    const { port, write, text, erase, edit } = make();
    write(".gitignore", "dist/\n");
    write("app/nsh.json", "{}");
    write("app/a.ts", "a", 0o755);
    write("app/gone.ts", "gone");
    const staged = await port.stage(path.join(top, "app"));
    assert.equal(staged.ok, true);
    const original = staged.value;
    assert.deepEqual(Object.keys(original).sort(), ["app", "id", "inTop", "top", "tree"]);
    assert.deepEqual([original.inTop, original.app], ["app", `${original.tree}/app`]);
    const first = port.original(original.id);
    assert.deepEqual(Object.keys(first), [".gitignore", "app/a.ts", "app/gone.ts", "app/nsh.json"]);
    assert.equal(first["app/a.ts"].mode, 0o755);
    assert.deepEqual(await port.live(original.id), first);
    assert.deepEqual(await port.entries(original.id), first);

    const { id } = (await port.clone(original.id)).value;
    assert.notEqual(id, original.id);
    edit(id, "app/a.ts", "b");
    edit(id, "app/new.ts", "new");
    edit(id, "app/gone.ts", null);
    edit(id, "app/dist/out.js", "made");
    assert.deepEqual(port.original(id), first);
    const changes = changed(first, await port.entries(id));
    assert.deepEqual(changes.map((item) => [item.name, item.before?.mode ?? null, item.after?.mode ?? null]), [["app/a.ts", 0o755, 0o755], ["app/gone.ts", 0o644, null], ["app/new.ts", null, 0o644]]);
    assert.deepEqual([...(await port.texts(id, ["app/a.ts", "app/gone.ts"]))], [["app/a.ts", "b"], ["app/gone.ts", null]]);
    edit(id, "libs/one/nsh.json", '{ "dependencies": { "a": { "path": "../../app" }, "b": { "path": "../../../away" }, "c": "^1.0" } }');
    edit(id, "app/nsh.json", '{ "dependencies": { "one": { "path": "../libs/one/" }, "top": { "path": ".." } } }');
    const named = await port.references(id, ["app/a.ts", "app/nsh.json", "libs/one/nsh.json", "none/nsh.json"]);
    assert.deepEqual(named, [{ name: "app/nsh.json", place: "libs/one" }, { name: "app/nsh.json", place: "" }, { name: "libs/one/nsh.json", place: "app" }, { name: "libs/one/nsh.json", place: null }]);
    for (const [place, leads] of [["../libs/one", "libs/one"], ["./../libs/./one", "libs/one"], ["dist/../../libs/one", null], ["dist/..", null], [`${original.tree}/libs/one`, null], ["/", null]]) {
      edit(id, "app/nsh.json", JSON.stringify({ dependencies: { one: { path: place } } }));
      assert.deepEqual(await port.references(id, ["app/nsh.json"]), [{ name: "app/nsh.json", place: leads }], place);
    }
    edit(id, "app/nsh.json", "{}");
    edit(id, "libs/one/nsh.json", null);
    const third = (await port.clone(original.id)).value;
    await port.carry(id, third.id, ["app/a.ts", "app/new.ts"]);
    assert.deepEqual([...(await port.texts(third.id, ["app/a.ts", "app/new.ts"])).values()], ["b", "new"]);
    const there = await port.entries(third.id);
    edit(third.id, "app/a.ts", "saved since");
    assert.deepEqual(await port.carry(id, third.id, ["app/a.ts", "app/new.ts"], there), ["app/a.ts"], "what was saved since is left alone");
    assert.deepEqual([...(await port.texts(third.id, ["app/a.ts"])).values()], ["saved since"]);
    assert.equal(typeof (await port.note(id, "notes.md", "words")), "string");
    edit(third.id, "app/late.ts", "late");
    edit(third.id, "app/dist/own.js", "made");
    const taken = await port.mirror(id, third.id);
    assert.deepEqual([taken.ok, taken.value, await port.entries(third.id)], [true, await port.entries(id), await port.entries(id)]);
    assert.deepEqual([...(await port.texts(third.id, ["app/late.ts", "app/dist/own.js"])).values()], [null, "made"], "what a tool made there is left alone");

    const bundle = (await port.bundle({ original: original.id, work: id, changes })).value;
    assert.deepEqual(port.list().map((item) => item.id).sort(), [original.id, id, third.id, bundle].sort());
    const states = async (list) => Promise.all(list.map((change) => port.stateOf(bundle, change)));
    const back = changes.map(({ name, before, after }) => ({ name, before: after, after: before }));
    assert.deepEqual(await states(changes), ["before", "before", "before"]);
    for (let twice = 0; twice < 2; twice += 1) for (const change of changes) assert.deepEqual(await port.put(bundle, change), { ok: true });
    assert.deepEqual(await states(changes), ["after", "after", "after"]);
    for (const change of changes) assert.deepEqual(await port.settle(bundle, change), { ok: true });
    assert.deepEqual(await states(changes), ["after", "after", "after"], "one that is whole stays as it is");
    assert.deepEqual(["app/a.ts", "app/gone.ts", "app/new.ts", "app/dist/out.js"].map(text), ["b", null, "new", null]);
    for (const change of back) assert.deepEqual(await port.put(bundle, change), { ok: true });
    assert.deepEqual(await port.live(original.id), first);

    write("app/a.ts", "saved by the user", 0o755);
    erase("app/gone.ts");
    write("app/new.ts", "another new one");
    assert.deepEqual(await states(changes), ["other", "after", "other"]);
    assert.equal((await port.put(bundle, changes[0])).code, "moved");
    assert.equal(text("app/a.ts"), "saved by the user");
    const kept = port.kept(bundle, changes[1]);
    assert.deepEqual([typeof kept.before, kept.after, kept.aside], ["string", null, null]);

    edit(id, "app/a.ts", "edited since");
    assert.deepEqual(await port.bundle({ original: original.id, work: id, changes }), { ok: false, code: "moved" });
    for (const { id: each } of port.list()) await port.remove(each);
    assert.deepEqual(port.list(), []);
  });
}

test("a full disk, where there are no hard links either: nobody's file is lost for it", async () => {
  const link = () => {
    throw Object.assign(new Error("not here"), { code: "ENOTSUP" });
  };
  const copy = () => {
    throw Object.assign(new Error("no space left"), { code: "ENOSPC" });
  };
  const { id, change } = await ready({ "src/a.ts": "old" }, (app) => put("src/a.ts", "next", app), { link, copy });
  assert.deepEqual(await space.put(id, change), { ok: false, code: "no_room" });
  assert.deepEqual([read("src/a.ts"), rest(), await space.stateOf(id, change)], ["old", ["a.ts"], "before"]);

  const from = await stage();
  const agents = (await space.clone(from.id)).value;
  const known = await space.entries(agents.id);
  put("src/a.ts", "made by a tool", from.app);
  await assert.rejects(space.carry(from.id, agents.id, ["src/a.ts"], known), { code: "ENOSPC" });
  assert.deepEqual([read("src/a.ts", agents.app), readdirSync(path.join(agents.app, "src"))], ["old", ["a.ts"]]);

  // Cut short when the file was already out: it goes back as well.
  renameSync(path.join(top, "src/a.ts"), path.join(top, `src/.a.ts.${id.slice(-8)}.old`));
  assert.equal(await space.stateOf(id, change), "taken");
  assert.deepEqual([await space.settle(id, change), read("src/a.ts"), rest()], [{ ok: true }, "old", ["a.ts"]]);
});

test("the lock an app is built with is part of the copy, also where the repository ignores it", async () => {
  git(["init", "-q"]);
  put(".gitignore", "*.lock\ndist/\n");
  put("app/nsh.json", "{}");
  put("app/nsh.lock", "stale");
  put("Cargo.lock", "around it");
  put("other/nsh.lock", "another app's");
  commit();
  const { id, app, tree } = await stage(path.join(top, "app"));
  assert.deepEqual([read("nsh.lock", app), read("Cargo.lock", tree), existsSync(path.join(tree, "other/nsh.lock"))], ["stale", "around it", false]);
  assert.deepEqual(changed(space.original(id), await space.live(id)), []);
  const work = (await space.clone(id)).value;
  put("nsh.lock", "anew", work.app);
  put("dist/x.js", "built", work.app);
  const changes = changed(space.original(id), await space.entries(work.id));
  assert.deepEqual(changes.map(({ name }) => name), ["app/nsh.lock"]);
  const bundle = (await space.bundle({ original: id, work: work.id, changes })).value;
  assert.deepEqual([await space.put(bundle, changes[0]), read("app/nsh.lock")], [{ ok: true }, "anew"]);
  assert.deepEqual(changed(space.original(id), await space.live(id)).map(({ name }) => name), ["app/nsh.lock"], "and it is seen when it changes in the app");
});

test("something is installed anew while the app is being copied: the copy is not taken for what lies there now", async () => {
  put("app/nsh.json", "{}");
  put("node_modules/one/index.js", "a");
  for (let i = 0; i < 1500; i += 1) put(`app/node_modules/big/${i}.js`, "x");
  git(["init", "-q"]);
  put(".gitignore", "node_modules\n");
  let over = false;
  const going = space.stage(path.join(top, "app")).then((staged) => ((over = true), staged));
  const copied = () => left().some((id) => {
    const file = path.join(box, "work", id, "tree/node_modules/one/index.js");
    return existsSync(file) && readFileSync(file, "utf8") === "a";
  });
  while (!over && !copied()) await new Promise((resolve) => setImmediate(resolve));
  assert.equal(over, false, "in the middle of it");
  put("node_modules/one/index.js", "installed since");
  const { ok, value } = await going;
  assert.deepEqual([ok, read("node_modules/one/index.js", value.tree), await space.installed(value.id)], [true, "a", false]);
});

test("a lock that the checks have made is part of the change, also where the repository ignores it", async () => {
  git(["init", "-q"]);
  put(".gitignore", "*.lock\ndist/\n");
  put("app/nsh.json", "{}");
  commit();
  const { id } = await stage(path.join(top, "app"));
  const bench = (await space.clone(id)).value;
  for (const name of ["nsh.lock", "dist/x.js", "other.lock"]) put(name, "made", bench.app);
  put("Cargo.lock", "made", bench.tree);
  assert.deepEqual(changed(space.original(id), await space.entries(bench.id)).map(({ name }) => name), ["Cargo.lock", "app/nsh.lock"]);
});

test("what tells the compiler how to build is copied and held on to, also where the repository ignores it", async () => {
  git(["init", "-q"]);
  put(".gitignore", ".cargo/\nrust-toolchain*\n");
  put("app/nsh.json", "{}");
  commit();
  const FILES = [".cargo/config.toml", "app/.cargo/config", "app/rust-toolchain.toml", "rust-toolchain"];
  for (const name of FILES) put(name, "as it is");
  put("elsewhere/.cargo/config.toml", "for something else");
  const { id, tree } = await stage(path.join(top, "app"));
  for (const name of FILES) assert.equal(read(name, tree), "as it is", name);
  assert.equal(existsSync(path.join(tree, "elsewhere/.cargo")), false);
  for (const name of FILES) {
    put(name, "another way");
    assert.deepEqual(changed(space.original(id), await space.live(id)).map((item) => item.name), [name]);
    put(name, "as it is");
  }
  rmSync(path.join(top, ".cargo"), { recursive: true });
  assert.deepEqual(changed(space.original(id), await space.live(id)).map((item) => item.name), [".cargo/config.toml"]);
});

test("the lock of a crate that lies elsewhere in the repository goes with the copy, and one made there comes back", async () => {
  git(["init", "-q"]);
  put(".gitignore", "Cargo.lock\n");
  put("apps/demo/nsh.json", '{ "rust": "../../native" }');
  put("native/Cargo.toml", "[package]");
  put("native/Cargo.lock", "as it is");
  put("other/Cargo.lock", "no crate here");
  commit();
  const root = path.join(top, "apps/demo");
  const { id, tree } = await stage(root);
  assert.deepEqual([read("native/Cargo.lock", tree), existsSync(path.join(tree, "other/Cargo.lock"))], ["as it is", false]);
  put("native/Cargo.lock", "another way");
  assert.deepEqual(changed(space.original(id), await space.live(id)).map(({ name }) => name), ["native/Cargo.lock"]);
  rmSync(path.join(top, "native/Cargo.lock"));
  const without = await stage(root);
  const bench = (await space.clone(without.id)).value;
  put("native/Cargo.lock", "made", bench.tree);
  put("native/new/Cargo.toml", "[package]", bench.tree);
  put("native/new/Cargo.lock", "made", bench.tree);
  assert.deepEqual(changed(space.original(without.id), await space.entries(bench.id)).map(({ name }) => name), ["native/Cargo.lock", "native/new/Cargo.lock", "native/new/Cargo.toml"]);
});

test("a repository with crates that is told from above how to build is not copied to where that does not hold", async () => {
  put("nsh.json", "{}");
  put("rust-toolchain", "nightly", box);
  assert.equal((await space.stage(top)).ok, true, "nothing in it is compiled");
  const { HOME } = process.env;
  process.env.HOME = path.join(box, "no home");
  try {
    assert.equal((await space.stage(top)).ok, true, "and nobody asks where home is");
  } finally {
    if (HOME === undefined) delete process.env.HOME;
    else process.env.HOME = HOME;
  }
  put("native/Cargo.toml", "[package]");
  assert.deepEqual(await space.stage(top), { ok: false, code: "leads_outside" });
  rmSync(path.join(box, "rust-toolchain"));
  assert.equal((await space.stage(top)).ok, true);
  put(".cargo/config.toml", "", box);
  assert.deepEqual(await space.stage(top), { ok: false, code: "leads_outside" });
  rmSync(path.join(box, ".cargo"), { recursive: true });
  // Cargo takes the lock and the settings of the workspace a crate is part of, and passes over any other manifest.
  for (const [text, ok] of [['[package]\nname = "x" # [workspace]\n', true], ['[workspace]\nmembers = ["repo"]\n', false], ["[ workspace.package ]\n", false], ['["workspace"]\n', false], ['workspace.members = ["repo"]\n', false]]) {
    put("Cargo.toml", text, box);
    assert.equal((await space.stage(top)).ok, ok, text);
  }
  // A crate with a workspace of its own, or below one in the repository, is not part of the one above.
  put("native/Cargo.toml", "[workspace]\n[package]");
  assert.equal((await space.stage(top)).ok, true);
  put("other/deep/Cargo.toml", "[package]");
  assert.equal((await space.stage(top)).ok, false, "one of them is");
  put("Cargo.toml", "[workspace]");
  assert.equal((await space.stage(top)).ok, true);
  rmSync(path.join(top, "Cargo.toml"));
  assert.equal((await space.stage(top)).ok, false);
  // What the user has at home holds for every place below it, the copies' as well.
  rmSync(path.join(box, "Cargo.toml"));
  put(".cargo/config.toml", "", box);
  const home = process.env.HOME;
  process.env.HOME = box;
  try {
    assert.equal((await space.stage(top)).ok, true);
    put("Cargo.toml", "[workspace]", box);
    assert.equal((await space.stage(top)).ok, false, "a workspace is another matter");
  } finally {
    process.env.HOME = home;
  }
});

test("the same size at the same time is not the same file: what was installed anew is seen", async () => {
  put("nsh.json", "{}");
  put("node_modules/one/index.js", "a");
  git(["init", "-q"]);
  put(".gitignore", "node_modules\n");
  const { id } = await stage();
  const file = path.join(top, "node_modules/one/index.js");
  const { atime, mtime } = statSync(file);
  writeFileSync(`${file}.new`, "b");
  utimesSync(`${file}.new`, atime, mtime);
  renameSync(`${file}.new`, file);
  assert.equal(await space.installed(id), false);
});

test("the crates a manifest asks for: all ways to write one, where it comes from, and none that is a folder", () => {
  const manifest = `
[package]
name = "app"
version = "1"
[dependencies]
plain = "1"
'quoted' = { version = "1", features = ["git"] }
renamed = { package = "real", version = "1" }
moved = { git = 'https://example.com/moved', rev = "a" } # git = "https://example.com/comment"
here = { path = "../here" }
dotted.version = "1"
# off = "1"
[dependencies.table]
version = "1"
registry = "other"
[target.'cfg(unix)'.build-dependencies]
unix = "1"
[dev-dependencies.dev]
path = "dev"
[workspace.dependencies]
shared = "1"
[patch.crates-io]
patched = { git = "https://example.com/patched" }
[[bin]]
name = "tool"
path = "src/tool.rs"
[profile.release]
lto = true
[features]
default = ["plain"]
`;
  const found = Object.fromEntries(cratesIn(manifest).map((item) => [item.package, item.from.trim()]));
  assert.deepEqual(Object.keys(found).sort(), ["dotted", "moved", "patched", "plain", "quoted", "renamed", "shared", "table", "unix"]);
  assert.deepEqual([found.plain, found.renamed, found.table, found.patched], ["", "package=real", "registry=other", "git=https://example.com/patched"]);
  assert.match(found.moved, /^git=https:\/\/example\.com\/moved/);
});

test("a crate is known however its key is written: in one line at the top, in quotes, in codes, several at once", () => {
  const names = (text) => cratesIn(text).map((item) => item.package);
  const once = [
    ['build-dependencies.evil = "1"', ["evil"]],
    ['build_dependencies."evil" = "1"', ["evil"]],
    ['"build-dependencies" . evil . version = "1"', ["evil"]],
    ["target.'cfg(any(unix, target_os = \"x\"))'.dependencies.evil = { version = '1' }", ["evil"]],
    ['workspace.dependencies.evil = "1"', ["evil"]],
    ['[target.\'cfg(target_os = "x")\']\ndependencies.evil = "1"', ["evil"]],
    ['["dependencies"]\nevil = "1"\r\n[ dependencies . "worse" ] # one\r\nversion = "1"', ["evil", "worse"]],
    ['patch.crates-io.evil = { git = "https://example.com/evil" }', ["evil"]],
    ['patch."https://example.com/a.b".evil.path = "../evil"\npatch.\'https://example.com\'.worse = { git = "x" }', ["worse"]],
    ['[replace]\n"evil:0.1.0" = { git = "https://example.com/evil" }', ["evil:0.1.0"]],
    ['dependencies = { evil = "1" }', ['dependencies = { evil = "1" }']],
    ['patch.crates-io = { evil = { git = "x" } }', ['patch.crates-io = { evil = { git = "x" } }']],
    ['target = { "cfg(unix)" = { dependencies = { evil = "1" } } }', ['target = { "cfg(unix)" = { dependencies = { evil = "1" } } }']],
    // One of several that lies in a folder does not speak for the others.
    ['build-dependencies = { own = { path = "../own" }, evil = "1" }', ['build-dependencies = { own = { path = "../own" }, evil = "1" }']],
    ['"\\u0064ependencies".evil = "1"', ["evil"]],
    ['"\\U00000064ependencies"."\\"q\\"" = "1"', ['"q"']],
    ['[target."cfg(target_os = \\"linux\\")".dependencies]\nown = { path = "../own" }\nevil = "1"', ["evil"]],
    ['[target."cfg(target_os = \\"linux\\")"]\nbuild-dependencies = { own = { path = "../own" }, evil = "1" }', ['build-dependencies = { own = { path = "../own" }, evil = "1" }']],
    ['[dependencies]\npatch = "1"\nevil = {\n  git = "https://example.com/evil"\n}', ["patch", "evil", "git"]],
  ];
  for (const [text, wanted] of once) assert.deepEqual(names(text), wanted, text);
  for (const text of ['[package]\nname = "dependencies"\ndescription = "patch = 1"', "[features]\ndefault = [\"dependencies\"]", '[package.metadata.tool]\nkinds = ["dependencies"]', "[lints.rust]\nunsafe_code = 'forbid'", '# dependencies.evil = "1"']) assert.deepEqual(names(text), [], text);
  const [{ from }] = cratesIn('dependencies.evil = { "git" = "https://example.com/evil", rev = "a" }');
  assert.equal(from, "git=https://example.com/evil\n");
});

test("only the manifests asked about are read for their crates, and one that is gone asks for none", async () => {
  put("nsh.json", "{}");
  put("rust/Cargo.toml", '[dependencies]\nevil = "1"\n');
  put("rust/Other.toml", '[dependencies]\nother = "1"\n');
  const { id } = await stage();
  assert.deepEqual(await space.fetched(id, ["rust/Cargo.toml", "rust/Other.toml", "gone/Cargo.toml", "nsh.json"]), [{ name: "rust/Cargo.toml", package: "evil", from: "" }]);
  assert.deepEqual(await space.fetched(id, ["nsh.json"]), []);
});

test("what cannot be brought to the disk is an error, and what the system has no word for is none", () => {
  put("a.txt", "a");
  const file = path.join(top, "a.txt");
  const failing = (code) => ({ flush: () => { throw Object.assign(new Error(code), { code }); } });
  for (const code of ["EIO", "ENOSPC", "EPERM"]) assert.throws(() => flushFile(file, { platform: "linux", ...failing(code) }), { code });
  for (const code of ["EINVAL", "ENOTSUP"]) flushFile(file, { platform: "linux", ...failing(code) });
  // Windows wants the file open for writing, and says no for one that is read-only.
  const asked = [];
  const open = (at, flags) => (asked.push(flags), openSync(at, "r"));
  for (const platform of ["win32", "darwin"]) flushFile(file, { platform, open });
  assert.deepEqual(asked, ["r+", "r"]);
  flushFile(file, { platform: "win32", ...failing("EPERM") });
  assert.throws(() => flushFile(file, { platform: "win32", ...failing("EIO") }), { code: "EIO" });
  for (const code of ["EIO", "ENOSPC", "EDQUOT"]) assert.throws(() => flushDirectory(top, failing(code)), { code });
  for (const code of ["EINVAL", "EISDIR", "EPERM", "EACCES"]) flushDirectory(top, failing(code));
});

test("a directory that was just made is not lost with the power either, nor is a file that had to be copied", () => {
  const flushed = [];
  const flush = (at) => flushed.push(path.relative(box, at));
  makeDirectory(path.join(box, "state/of/it"), { flush });
  assert.deepEqual([flushed.splice(0), existsSync(path.join(box, "state/of/it"))], [["", "state", "state/of"], true]);
  makeDirectory(path.join(box, "state/of/it"), { flush });
  assert.deepEqual(flushed, [], "nothing was made");
  const opened = [];
  flushDirectory(path.join(box, "state/of/gone/too"), { open: (at, flags) => (opened.push(path.relative(box, at)), openSync(at, flags)) });
  assert.deepEqual(opened, ["state/of/gone/too", "state/of/gone", "state/of"], "that one is gone stands in the one above");
  put("draft", "a", box);
  const link = () => {
    throw Object.assign(new Error("no links here"), { code: "EPERM" });
  };
  assert.deepEqual([placeNew(path.join(box, "draft"), path.join(box, "file"), { link, flush }), flushed], [true, ["file"]]);
});
