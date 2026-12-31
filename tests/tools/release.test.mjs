import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { once } from "node:events";
import { chmodSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { fileOf, tagOf } from "../../skills/nsh-app/scripts/adapters/github-releases/index.mjs";
import { examine } from "../../skills/nsh-app/scripts/core/releases.mjs";
import { filesOf } from "../../skills/nsh-app/scripts/lib/files-of.mjs";
import { pack, unpack } from "../../skills/nsh-app/scripts/lib/package.mjs";
import { digest, publicOf, signed, verifies } from "../../skills/nsh-app/scripts/lib/signed.mjs";
import { inRepository, renewed } from "../../tools/keys.mjs";
import { answersIn, DATA, release, Stop } from "../../tools/release/core.mjs";
import { fixedParts, partsOf } from "../../tools/release/parts.mjs";
import { createChecks, failedIn, freshKey } from "../../tools/release/checks.mjs";
import { alone, writeWhole } from "../../tools/release/disk.mjs";
import { createGithubHub } from "../../tools/release/github.mjs";
import { createKeychain } from "../../tools/release/keychain.mjs";
import { byFolderOnly, createRepository } from "../../tools/release/repository.mjs";

/** The owner's machine and the server. `breaks` is the step at which the power goes off. */
function createOwner({ version = "1.0.0", tried = "0.11.1" } = {}) {
  const [root, key] = [freshKey(), freshKey()];
  const start = renewed({ version, installed: "1.0.0", tried, source: "acme/tool", root: null }, root, { fresh: () => key }).says;
  const owner = {
    root, key, commit: "c1", upstream: "c1", branch: "main", clean: true, breaks: null, done: [], said: [], seen: [], tried, renew: async () => {}, stranger: { ok: true },
    tags: { here: new Map(), there: new Map() },
    releases: [],
    files: new Map(Object.entries({
      "SKILL.md": "# thin\n",
      "GUIDE.md": "| Code | Do |\n|---|---|\n| `clean` | Done |\n| `denied`, `failed` | Say so |\n",
      "scripts/nsh-app.mjs": 'import "./core/shell.mjs";\n',
      "scripts/core/shell.mjs": "export {};\n",
      "scripts/hook.mjs": 'const it = await import("./lib/hook.mjs");\n',
      "scripts/lib/hook.mjs": "export {};\n",
      "scripts/command.mjs": 'import "./core/start.mjs";\n',
      "scripts/core/start.mjs": "// one\n",
    }).map(([name, text]) => [name, Buffer.from(text)])),
  };
  const write = (values) => owner.files.set(DATA, Buffer.from(JSON.stringify({ ...JSON.parse(owner.files.get(DATA)?.toString() ?? "{}"), ...values })));
  write(start);
  owner.says = () => JSON.parse(owner.files.get(DATA).toString());
  owner.commits = (id, change = () => {}) => {
    change(owner.files);
    [owner.commit, owner.upstream, owner.clean] = [id, id, true];
  };
  const step = (name, work) => async (...given) => {
    if (owner.breaks === `before ${name}`) throw new Error("the power went off");
    owner.done.push(name);
    const result = await work(...given);
    if (owner.breaks === `after ${name}`) throw new Error("the power went off");
    return result;
  };
  const out = () => owner.releases.filter(({ draft }) => !draft);
  let ids = 0;
  owner.ports = {
    say: (line) => owner.said.push(line),
    repo: {
      branch: () => owner.branch, clean: () => owner.clean, fetch() {}, head: () => owner.commit, upstream: () => owner.upstream,
      tagged: (tag) => owner.tags.there.get(tag) ?? owner.tags.here.get(tag) ?? null,
      tag(tag, commit) {
        if (owner.breaks === "before tag") throw new Error("the power went off");
        owner.done.push("tag");
        owner.tags.here.set(tag, commit);
        if (owner.breaks === "after tag") throw new Error("the power went off");
      },
      apart: (commit, work) => work(`/apart/${commit}`),
      push(tag) {
        if (!owner.tags.there.has(tag)) owner.done.push("push");
        owner.tags.there.set(tag, owner.tags.there.get(tag) ?? owner.tags.here.get(tag));
        if (owner.breaks === "after push") throw new Error("the power went off");
      },
    },
    hub: {
      out: async () => structuredClone(out()),
      fetch: async (one) => unpack(out().find((item) => item.version === one).files[0].bytes).value,
      commitOf: async (tag) => owner.tags.there.get(tag),
      draft: async (tag) => owner.releases.find((one) => one.draft && one.tag === tag) ?? null,
      begin: step("begin", async (tag, one) => {
        owner.releases.push({ id: (ids += 1), tag, version: one, draft: true, files: [] });
        return owner.releases.at(-1);
      }),
      put: step("put", async (draft, name, bytes) => {
        const half = owner.breaks === "in put";
        draft.files.push({ id: (ids += 1), name, bytes, digest: half ? null : digest(bytes) });
        if (half) throw new Error("the power went off");
      }),
      drop: step("drop", async (draft, file) => void draft.files.splice(draft.files.findIndex(({ id }) => id === file.id), 1)),
      publish: step("publish", async (draft) => void (owner.releases.find(({ id }) => id === draft.id).draft = false)),
    },
    skill: { files: () => new Map(owner.files), write: (values) => { write(values); owner.clean = false; } },
    checks: {
      passed: (what) => owner.seen.includes(what),
      pass: (what) => void owner.seen.push(what),
      tests: step("tests", async (at) => assert.equal(at, `/apart/${owner.commit}`)),
      trial: step("trial", async (at) => (assert.equal(at, `/apart/${owner.commit}`), owner.tried)),
      renews: step("renews", async (given) => owner.renew(given)),
      renewsAfter: step("renewsAfter", async (given) => owner.renew(given)),
      stranger: step("stranger", async () => owner.stranger),
    },
    packages: {
      fileOf, tagOf, pack, digest,
      fixed: (files) => fixedParts(files, digest),
      trusted: (files) => examine({ verifies, digest, trust: { root: owner.says().root, grant: owner.says().grant }, records: { read: () => null, list: () => [] } }, files),
      keys: { sign: (text) => signed(owner.key, text) },
    },
  };
  owner.release = (version, more = {}) => release({ version, ...more }, owner.ports);
  owner.brings = async (version, change, more) => {
    await assert.rejects(owner.release(version, more), Stop);
    owner.commits(`c${version}`, change);
    owner.done.length = 0;
    return owner.release(version, more);
  };
  owner.out = () => out().map(({ version: one, files }) => [one, files.length]);
  return owner;
}
const why = async (work) => {
  const error = await work.then(() => null, (reason) => reason);
  assert.ok(error instanceof Stop, String(error?.stack ?? "it went on"));
  return error.message;
};
const POWER = /the power went off/;

test("the first version and the next: everything is looked at before the tag is set, and the tag before anything is out", async () => {
  const owner = createOwner();
  assert.equal((await owner.release("1.0.0")).version, "1.0.0");
  assert.deepEqual(owner.done, ["tests", "trial", "renewsAfter", "tag", "push", "begin", "put", "publish", "stranger"]);
  assert.match(await why(owner.release("1.0.1")), /says version 1\.0\.1 now\. Commit that/);
  assert.deepEqual([owner.says().version, owner.says().installed], ["1.0.1", "1.0.0"]);
  assert.match(await why(owner.release("1.0.1")), /not committed/);
  owner.commits("c2", (files) => files.set("scripts/core/start.mjs", Buffer.from("// two\n")));
  owner.done.length = 0;
  await owner.release("1.0.1");
  assert.deepEqual(owner.done, ["tests", "trial", "renews", "renewsAfter", "tag", "push", "begin", "put", "publish", "stranger"]);
  assert.deepEqual(owner.out(), [["1.0.0", 1], ["1.0.1", 1]]);
  assert.deepEqual([owner.tags.there.get("v1.0.0"), owner.tags.there.get("v1.0.1")], ["c1", "c2"]);
});

test("nothing goes out from elsewhere than main as it is on the server, nor under a number that is no newer", async () => {
  for (const [change, words] of [[{ branch: "other" }, /from main/], [{ clean: false }, /not committed/], [{ upstream: "c9" }, /pull or push/]]) {
    const owner = createOwner();
    Object.assign(owner, change);
    assert.match(await why(owner.release("1.0.0")), words);
    assert.deepEqual(owner.done, []);
  }
  const owner = createOwner();
  for (const version of [undefined, "", "1.0", "v1.0.0", "1.0.0-rc.1", "01.0.0"]) assert.match(await why(owner.release(version)), /is no number/);
  await owner.release("1.0.0");
  await owner.brings("1.1.0");
  assert.match(await why(owner.release("1.0.9")), /1\.1\.0 is out already/);
});

test("the power goes off anywhere: run again, it goes on where it was, and there is one release with one whole file", async () => {
  for (const breaks of ["before tests", "after trial", "before tag", "after tag", "after push", "before begin", "after begin", "before put", "in put", "after put", "before publish", "after publish", "before stranger"]) {
    const owner = createOwner();
    owner.breaks = breaks;
    await assert.rejects(owner.release("1.0.0"), POWER, breaks);
    [owner.breaks, owner.done.length] = [null, 0];
    await owner.release("1.0.0");
    assert.deepEqual([owner.out(), owner.releases.length], [[["1.0.0", 1]], 1], breaks);
    assert.equal(owner.releases[0].files[0].digest, digest(owner.releases[0].files[0].bytes), breaks);
    const looked = !["before tests", "after trial"].includes(breaks);
    assert.equal(owner.done.includes("tests"), !looked, `${breaks}: what was looked at once is not looked at again`);
    assert.equal(owner.done.at(-1), "stranger", breaks);
  }
});

test("a tag that somebody has set says nothing of the checks, nor do those of another commit or package", async () => {
  const owner = createOwner();
  owner.tags.there.set("v1.0.0", "c1");
  owner.seen.push("c0 x", "c1 x");
  await owner.release("1.0.0");
  assert.deepEqual(owner.done, ["tests", "trial", "renewsAfter", "begin", "put", "publish", "stranger"]);
});

test("a version that came out elsewhere since the checks has its copies looked at as well", async () => {
  const owner = createOwner();
  await owner.release("1.0.0");
  await assert.rejects(owner.release("1.0.2"), Stop);
  owner.commits("c3");
  owner.breaks = "after tag";
  await assert.rejects(owner.release("1.0.2"), POWER);
  owner.breaks = null;
  const [first] = owner.releases;
  owner.releases.push({ ...first, id: 99, tag: "v1.0.1", version: "1.0.1" });
  owner.done.length = 0;
  await owner.release("1.0.2");
  assert.deepEqual(owner.done.filter((name) => name === "renews"), ["renews", "renews"]);
});

test("what comes in while it is being looked at is not passed over", async () => {
  const owner = createOwner();
  await owner.release("1.0.0");
  await assert.rejects(owner.release("1.0.2"), Stop);
  owner.commits("c3");
  const { trial } = owner.ports.checks;
  const during = (work) => (owner.ports.checks.trial = async (at) => {
    const seen = await trial(at);
    owner.ports.checks.trial = trial;
    work();
    return seen;
  });
  const [first] = owner.releases;
  for (const [work, says] of [
    [() => owner.commits("c4"), /main has moved on/],
    [() => (owner.upstream = "c5"), /main has moved on/],
    [() => owner.releases.push({ ...first, id: 99, tag: "v1.0.1", version: "1.0.1" }), /another version has come out/],
  ]) {
    // Another commit, so that it is looked at anew.
    owner.commits(`${owner.commit}+`);
    during(work);
    assert.match(await why(owner.release("1.0.2")), says);
    assert.equal(owner.tags.here.has("v1.0.2"), false);
    owner.upstream = owner.commit;
  }
  owner.done.length = 0;
  await owner.release("1.0.2");
  assert.deepEqual(owner.done.filter((name) => name === "renews"), ["renews", "renews"]);
});

test("one that comes out at the last moment, or gets another file, is looked at before this one is out", async () => {
  const owner = createOwner();
  await owner.release("1.0.0");
  await assert.rejects(owner.release("1.0.2"), Stop);
  owner.commits("c3");
  const { put } = owner.ports.hub;
  const [first] = owner.releases;
  for (const work of [
    () => owner.releases.push({ ...first, id: 99, tag: "v1.0.1", version: "1.0.1", files: [{ ...first.files[0], name: "nsh-app-1.0.1.gz" }] }),
    () => (first.files = [{ ...first.files[0], digest: "another" }]),
  ]) {
    owner.releases = owner.releases.filter(({ draft }) => !draft);
    owner.ports.hub.put = async (...given) => (await put(...given), work());
    assert.match(await why(owner.release("1.0.2")), /another version has come out/);
    assert.equal(owner.out().some(([one]) => one === "1.0.2"), false);
  }
  owner.ports.hub.put = put;
  owner.done.length = 0;
  await owner.release("1.0.2");
  assert.deepEqual(owner.done.filter((name) => ["renews", "publish"].includes(name)), ["renews", "renews", "publish"]);
});

test("nothing comes out where the tag is on another commit, as in a copy of the repository", async () => {
  const owner = createOwner();
  owner.ports.hub.commitOf = async () => "c7";
  assert.match(await why(owner.release("1.0.0")), /Is "origin" the repository/);
  assert.deepEqual([owner.releases, owner.out()], [[], []]);
});

test("a file under another name would be found by nobody", async () => {
  const owner = createOwner();
  const { put } = owner.ports.hub;
  owner.ports.hub.put = (draft, name, bytes) => put(draft, `other-${name}`, bytes);
  assert.match(await why(owner.release("1.0.0")), /another one than this/);
  assert.deepEqual(owner.out(), []);
  owner.ports.hub.put = put;
  await owner.release("1.0.0");
  assert.deepEqual(owner.releases[0].files.map(({ name }) => name), [fileOf("1.0.0")]);
});

const boxed = async (work) => {
  const box = realpathSync(mkdtempSync(path.join(tmpdir(), "nsh release test ")));
  try {
    await work(box);
  } finally {
    rmSync(box, { recursive: true, force: true });
  }
};
const git = (cwd, ...args) => execFileSync("git", ["-c", "user.name=a", "-c", "user.email=a@example.com", "-c", "init.defaultBranch=main", ...args], { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();

test("a version holds what the commit has, and nothing that merely lies beside it", () =>
  boxed(async (box) => {
    const at = (name) => path.join(box, "skill", name);
    mkdirSync(at("scripts"), { recursive: true });
    git(box, "init");
    writeFileSync(path.join(box, ".gitignore"), "*.log\n");
    writeFileSync(at("GUIDE.md"), "one\n");
    writeFileSync(at("scripts/a b.mjs"), Buffer.from([0, 255, 10]));
    writeFileSync(at(".hidden"), "x");
    git(box, "add", "-A");
    git(box, "commit", "-m", "one");
    const repo = createRepository({ directory: box });
    // Ignored, so that the folder still counts as clean, and changed since.
    writeFileSync(at("private.log"), "x");
    assert.equal(repo.clean(), true);
    writeFileSync(at("GUIDE.md"), "two\n");
    const files = repo.filesAt(repo.head(), "skill");
    assert.deepEqual([...files], [["GUIDE.md", Buffer.from("one\n")], ["scripts/a b.mjs", Buffer.from([0, 255, 10])]]);
    // The tests get all of the commit and nothing else.
    mkdirSync(at("deep/.local"), { recursive: true });
    writeFileSync(at("deep/.local/x.json"), "{}");
    git(box, "add", "-A");
    git(box, "commit", "-m", "hidden");
    assert.deepEqual([...repo.filesAt(repo.head(), "skill").keys()], ["GUIDE.md", "scripts/a b.mjs"]);
    let copy = null;
    await repo.apart(repo.head(), async (directory) => {
      copy = directory;
      assert.deepEqual([existsSync(path.join(directory, "skill", "private.log")), readFileSync(path.join(directory, "skill", "GUIDE.md"), "utf8")], [false, "two\n"]);
      assert.equal(git(directory, "status", "--porcelain"), "");
    });
    assert.equal(existsSync(copy), false);
    assert.equal(repo.aside("x"), path.join(box, ".git", "x"));
    git(box, "worktree", "add", "--detach", path.join(box, "..", `${path.basename(box)}-linked`));
    try {
      assert.equal(createRepository({ directory: `${box}-linked` }).aside("x"), path.join(box, ".git", "x"));
    } finally {
      rmSync(`${box}-linked`, { recursive: true, force: true });
    }
    symlinkSync("GUIDE.md", at("link.md"));
    git(box, "add", "-A");
    git(box, "commit", "-m", "two");
    assert.throws(() => repo.filesAt(repo.head(), "skill"), /link\.md is no file/);
  }));

test("neither a hook of this machine nor where git was called from changes what is looked at", { skip: process.platform === "win32" && "a hook is a shell script" }, () =>
  boxed(async (box) => {
    const [mine, hooks, config] = ["mine", "hooks", "config"].map((name) => path.join(box, name));
    for (const at of [mine, hooks]) mkdirSync(at);
    git(mine, "init");
    writeFileSync(path.join(mine, "fails.test.mjs"), "x");
    git(mine, "add", "-A");
    git(mine, "commit", "-m", "one");
    writeFileSync(path.join(hooks, "post-checkout"), "#!/bin/sh\nrm -f fails.test.mjs\n", { mode: 0o755 });
    writeFileSync(config, `[core]\n\thooksPath = ${hooks}\n`);
    const before = { ...process.env };
    Object.assign(process.env, { GIT_CONFIG_GLOBAL: config, GIT_DIR: path.join(mine, ".git"), GIT_WORK_TREE: mine, GIT_CONFIG_PARAMETERS: "'core.sshcommand'='mine'" });
    try {
      byFolderOnly();
      const repo = createRepository({ directory: mine });
      await repo.apart(repo.head(), async (copy) => {
        assert.equal(existsSync(path.join(copy, "fails.test.mjs")), true);
        assert.equal(git(copy, "rev-parse", "--show-toplevel"), realpathSync(copy));
      });
      assert.deepEqual([repo.branch(), git(mine, "config", "core.sshCommand")], ["main", "mine"]);
    } finally {
      for (const name of Object.keys(process.env)) if (!(name in before)) delete process.env[name];
      Object.assign(process.env, before);
    }
  }));

test("the server is given a file, whose length it can be told, and nothing of it stays behind", { skip: process.platform === "win32" && "it is a shell script that stands in" }, () =>
  boxed(async (box) => {
    const command = path.join(box, "gh");
    writeFileSync(command, `#!/bin/sh\nif [ "$1" = "auth" ]; then [ "$4" = "keeper" ] && echo secret; exit 0; fi\necho "$*" > "${box}/words"\nfor last; do :; done\necho "$last" > "${box}/file"\ncp "$last" "${box}/kept"\necho "$GH_TOKEN" > "${box}/token"\n`);
    chmodSync(command, 0o755);
    const before = process.env.GH_TOKEN;
    delete process.env.GH_TOKEN;
    try {
      await createGithubHub({ repository: "acme/tool", account: "keeper", command }).put({ id: 7 }, "a b.gz", Buffer.from([1, 0, 255]));
    } finally {
      if (before !== undefined) process.env.GH_TOKEN = before;
    }
    const words = readFileSync(path.join(box, "words"), "utf8");
    assert.match(words, /releases\/7\/assets\?name=a%20b\.gz .*--input \//);
    assert.equal(words.includes("secret"), false);
    assert.deepEqual([[...readFileSync(path.join(box, "kept"))], readFileSync(path.join(box, "token"), "utf8").trim(), existsSync(readFileSync(path.join(box, "file"), "utf8").trim())], [[1, 0, 255], "secret", false]);
  }));

test("when the tests do not pass, it says which", () => {
  const text = "ok 1 - fine\n    not ok 2 - counts to three\n      ---\n      error: 'two'\n";
  assert.match(failedIn(text), /^ {4}not ok 2 - counts to three\n[^]*two/);
  assert.equal(failedIn("npm: no such script"), "npm: no such script");
});

test("the key at the root is not written into a repository", () =>
  boxed((box) => {
    mkdirSync(path.join(box, "repo", "deep"), { recursive: true });
    git(path.join(box, "repo"), "init");
    assert.deepEqual([path.join(box, "repo", "root.key"), path.join(box, "repo", "deep", "root.key"), path.join(box, "repo", ".git", "root.key"), path.join(box, "root.key")].map(inRepository), [true, true, true, false]);
    assert.throws(() => inRepository(path.join(box, "nowhere", "root.key")), /ENOENT/);
  }));

test("only one at a time brings a version out, and one that has died holds nobody up", async () => {
  const port = 28_462;
  const end = await alone({ port });
  await assert.rejects(alone({ port }), (error) => error instanceof Stop && /port 28462/.test(error.message));
  await end();
  await (await alone({ port }))();
  const text = `const { alone } = await import(${JSON.stringify(new URL("../../tools/release/disk.mjs", import.meta.url).href)}); await alone({ port: ${port} }); console.log("holds"); setInterval(() => {}, 1000);`;
  const other = spawn(process.execPath, ["--input-type=module", "-e", text], { stdio: ["ignore", "pipe", "inherit"] });
  await once(other.stdout, "data");
  await assert.rejects(alone({ port }), Stop);
  other.kill("SIGKILL");
  await once(other, "close");
  await (await alone({ port }))();
});

test("what was looked at is remembered, and what is written is whole", () =>
  boxed((box) => {
    const notes = path.join(box, "notes");
    const checks = createChecks({ folder: "", say() {}, notes });
    assert.equal(checks.passed("c d"), false);
    checks.pass("c d");
    assert.deepEqual([checks.passed("c d"), checks.passed("c d 1.0.1"), checks.passed("c")], [true, false, false]);
    writeFileSync(notes, "");
    assert.equal(checks.passed("c d"), false);
    // Whatever one that broke off has left does not stand in the way of the next one, which wants a clean repository.
    const mine = path.join(box, "mine");
    writeFileSync(mine, "keep");
    if (process.platform !== "win32") symlinkSync(mine, `${notes}.tmp`);
    writeWhole(notes, "whole");
    assert.deepEqual([readFileSync(notes, "utf8"), readFileSync(mine, "utf8"), lstatSync(notes).isFile()], ["whole", "keep", true]);
    execFileSync("git", ["check-ignore", "-q", `skills/nsh-app/${DATA}.1-2.tmp`], { cwd: new URL("../..", import.meta.url) });
  }));

test("a tag is followed to its commit, and a branch of that name is none", { skip: process.platform === "win32" && "it is a shell script that stands in" }, () =>
  boxed(async (box) => {
    const command = path.join(box, "gh");
    writeFileSync(command, `#!/bin/sh\ncase "$*" in "auth "*) echo t;; "api repos/acme/tool/git/ref/tags/v1.0.0") echo '{"object":{"type":"tag","sha":"a1"}}';; "api repos/acme/tool/git/tags/a1") echo '{"object":{"type":"commit","sha":"c1"}}';; *) echo "HTTP 404" >&2; exit 1;; esac\n`);
    chmodSync(command, 0o755);
    const hub = createGithubHub({ repository: "acme/tool", account: "keeper", command });
    assert.equal(await hub.commitOf("v1.0.0"), "c1");
    await assert.rejects(hub.commitOf("v1.0.1"), /404/);
  }));

test("main has moved on while it was half done: another commit is never put under the same number", async () => {
  const owner = createOwner();
  owner.breaks = "after push";
  await assert.rejects(owner.release("1.0.0"), POWER);
  owner.breaks = null;
  owner.commits("c2", (files) => files.set("scripts/core/start.mjs", Buffer.from("// two\n")));
  assert.match(await why(owner.release("1.0.0")), /on another commit than main\. Take the next number/);
  assert.deepEqual(owner.out(), []);
});

test("a version that is out is never changed: with the same files it is only looked at again, with others it stops", async () => {
  const owner = createOwner();
  owner.stranger = { ok: false, why: "nothing" };
  assert.match(await why(owner.release("1.0.0")), /is out, and a machine that is new to it does not get it.*bring out 1\.0\.1$/);
  owner.stranger = { ok: true };
  owner.done.length = 0;
  await owner.release("1.0.0");
  assert.deepEqual(owner.done, ["stranger"]);
  owner.files.set("GUIDE.md", Buffer.from("other"));
  assert.match(await why(owner.release("1.0.0")), /with other files than these/);
  assert.deepEqual(owner.out(), [["1.0.0", 1]]);
});

test("the NSH it was tried with is the one it says", async () => {
  const owner = createOwner();
  owner.tried = "0.12.0";
  assert.match(await why(owner.release("1.0.0")), /works with NSH 0\.12\.0.*Commit that/);
  assert.deepEqual([owner.says().tried, owner.tags.here.size], ["0.12.0", 0]);
  owner.commits("c2");
  await owner.release("1.0.0");
});

test("a part that only an installation can change: the owner says what becomes of the copies that are out there", async () => {
  for (const file of ["SKILL.md", "scripts/nsh-app.mjs", "scripts/core/shell.mjs", "scripts/lib/hook.mjs"]) {
    const owner = createOwner();
    await owner.release("1.0.0");
    await why(owner.release("1.0.1"));
    owner.commits("c2", (files) => files.set(file, Buffer.concat([files.get(file), Buffer.from("// more\n")])));
    assert.match(await why(owner.release("1.0.1")), new RegExp(`only changed by an installation: ${file.replaceAll(".", "\\.")}\\. Say`));
    assert.equal(owner.tags.here.size, 1);
    const other = structuredClone(owner.says());
    await owner.release("1.0.1", { installation: "same" });
    assert.equal(other.installed, "1.0.0");
  }
  const owner = createOwner();
  await owner.release("1.0.0");
  await why(owner.release("1.0.1"));
  owner.commits("c2", (files) => files.set("SKILL.md", Buffer.from("# new\n")));
  assert.match(await why(owner.release("1.0.1", { installation: "new" })), /version 1\.0\.1 and installed 1\.0\.1 now/);
  owner.commits("c3");
  owner.done.length = 0;
  await owner.release("1.0.1", { installation: "new" });
  assert.equal(owner.done.includes("renews"), false, "older copies are told to be installed anew");
  await owner.brings("1.0.2");
  assert.equal(owner.says().installed, "1.0.1");
});

test("an answer that the version before could give and the new guide does not know stops it", async () => {
  const owner = createOwner();
  await owner.release("1.0.0");
  await why(owner.release("1.0.1"));
  owner.commits("c2", (files) => files.set("GUIDE.md", Buffer.from("| Code | Do |\n|---|---|\n| `clean` | Done |\n| `failed` | Say so |\n")));
  assert.match(await why(owner.release("1.0.1")), /does not know: denied\./);
  await owner.release("1.0.1", { forgotten: ["denied"] });
  assert.deepEqual([...answersIn(new Map([["GUIDE.md", Buffer.from("| `a`, `b_c` | x `no` |\n| `d` as a whole | x |\n| a `e` | x |\n`f`\n")], ["assets/x.md", Buffer.from("| `g` | x |\n")]]))], ["a", "b_c", "d"]);
});

test("copies that cannot come to this version, or could not leave it, keep it in", async () => {
  const owner = createOwner();
  owner.renew = async ({ version }) => {
    throw new Stop(`a copy of ${version} stays where it is`);
  };
  assert.match(await why(owner.release("1.0.0")), /stays where it is/);
  assert.deepEqual([owner.tags.here.size, owner.releases], [0, []]);
});

test("a key that the grant does not name signs nothing that goes out", async () => {
  const owner = createOwner();
  owner.key = freshKey();
  assert.match(await why(owner.release("1.0.0")), /nobody would run this version: bad_signature/);
  assert.deepEqual(owner.done, []);
});

test("a new key for a lost one keeps what that has signed, and one for a leaked one does not; the root stays the same", async () => {
  const owner = createOwner();
  await owner.release("1.0.0");
  const old = owner.ports.hub.fetch("1.0.0");
  const judge = async (says) => examine({ verifies, digest, trust: { root: says.root, grant: says.grant }, records: { read: () => null, list: () => [] } }, await old);
  const before = owner.says();
  const lost = renewed(before, owner.root, { kept: JSON.parse(before.grant.text).keys });
  assert.deepEqual([JSON.parse(lost.says.grant.text).serial, lost.says.root, (await judge(lost.says)).ok], [2, before.root, true]);
  const leaked = renewed(before, owner.root, {});
  assert.deepEqual([JSON.parse(leaked.says.grant.text).keys, (await judge(leaked.says)).code], [[publicOf(leaked.key)], "bad_signature"]);
  owner.key = leaked.key;
  await owner.brings("1.0.1", (files) => files.set(DATA, Buffer.from(JSON.stringify({ ...leaked.says, version: "1.0.1" }))));
});

test("what a program takes along is found in its text, wherever it is named", () => {
  const files = { "a/x.mjs": 'import { b } from "../b.mjs";\n/* import "./no.mjs"; */\nconst c = await import("./c.mjs");\nimport fs from "node:fs";', "b.mjs": 'export * from "./a/x.mjs";', "a/c.mjs": "" };
  assert.deepEqual(partsOf("a/x.mjs", (name) => files[name]), ["a/x.mjs", "b.mjs", "a/c.mjs"]);
});

test("the key goes into the keychain and out of it, and no program that lists the others can see it", { skip: process.platform === "win32" && "it is a shell script that stands in" }, () => {
  const box = mkdtempSync(path.join(tmpdir(), "nsh keychain "));
  try {
    const command = path.join(box, "security");
    writeFileSync(command, `#!/bin/sh\necho "$*" >> "${box}/words"\nif [ "$1" = "-i" ]; then sed 's/.* -w //' > "${box}/kept"; else [ -f "${box}/kept" ] && cat "${box}/kept"; fi\n`);
    chmodSync(command, 0o755);
    const keychain = createKeychain({ service: "nsh-test", command });
    assert.equal(keychain.read(), null);
    const secret = freshKey();
    keychain.write(secret);
    assert.equal(keychain.read(), secret);
    assert.equal(readFileSync(path.join(box, "words"), "utf8").includes(secret), false);
    for (const odd of ["", "x", `${secret}\ndelete-keychain`, `${secret} -A`]) assert.throws(() => keychain.write(odd), /no key/);
    assert.throws(() => createKeychain({ service: "a b" }));
  } finally {
    rmSync(box, { recursive: true, force: true });
  }
});

test("this version, as it lies here, would be brought by a copy of itself, and would bring the one after it", async () => {
  const files = filesOf(path.resolve("skills/nsh-app"));
  const { version } = JSON.parse(files.get(DATA).toString("utf8"));
  const checks = createChecks({ folder: "", say() {} });
  await checks.renewsAfter({ files, version });
  await assert.rejects(checks.renewsAfter({ files: new Map(files).set("scripts/core/renew.mjs", Buffer.from('export const renew = async () => ({ state: "current", code: null, from: null });\nexport const switchedOff = () => false;\n')), version }), /would not come to the version after it/);
});
