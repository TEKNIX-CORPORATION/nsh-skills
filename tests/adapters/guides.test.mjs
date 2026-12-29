import assert from "node:assert/strict";
import { execFile, execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, renameSync, rmSync, statSync, symlinkSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, beforeEach, test } from "node:test";
import { fileURLToPath } from "node:url";
import { createGithub } from "../../skills/nsh-app/scripts/adapters/github/index.mjs";
import { createLocalShelf } from "../../skills/nsh-app/scripts/adapters/local-shelf/index.mjs";

const box = realpathSync(mkdtempSync(path.join(tmpdir(), "nsh guides ")));
after(() => rmSync(box, { recursive: true, force: true }));

const API = "https://api.github.com/repos/maker/tool";
const COMMIT = "a".repeat(40);
const TOP = "b".repeat(40);
const TAG = "c".repeat(40);
const RAW = `https://raw.githubusercontent.com/maker/tool/${COMMIT}/skills`;
const blob = (text) => createHash("sha1").update(`blob ${Buffer.byteLength(text)}\0${text}`).digest("hex");
const file = (name, text, more = {}) => ({ path: name, mode: "100644", type: "blob", size: Buffer.byteLength(text), sha: blob(text), ...more });
const TEXTS = { "tool/SKILL.md": "# Tool", "tool/references/a.md": "ă", "design/SKILL.md": "" };

/** A web with one commit in it. `change` alters what it answers, address by address. */
function web(change = {}, { tree = Object.entries(TEXTS).map(([name, text]) => file(name, text)), truncated = false } = {}) {
  const table = {
    [`${API}/git/ref/tags/v1.0.0`]: { json: { object: { type: "commit", sha: COMMIT } } },
    [`${API}/git/trees/${COMMIT}`]: { json: { truncated: false, tree: [{ path: "src", type: "tree", sha: TAG }, { path: "skills", type: "tree", sha: TOP }] } },
    [`${API}/git/trees/${TOP}?recursive=1`]: { json: { truncated, tree } },
    ...Object.fromEntries(Object.entries(TEXTS).map(([name, text]) => [`${RAW}/${name}`, { body: text }])),
    ...change,
  };
  const asked = [];
  const cut = [];
  const request = async (url, { signal }) => {
    asked.push(String(url));
    const answer = table[String(url)] ?? { status: 404 };
    if (answer.hangs) {
      return new Promise((_, reject) => {
        // A pending request keeps a process alive; this does the same.
        const alive = setInterval(() => {}, 1000);
        const stop = () => {
          clearInterval(alive);
          cut.push(String(url));
          reject(signal.reason);
        };
        if (signal.aborted) stop();
        else signal.addEventListener("abort", stop);
      });
    }
    if (answer.after) await new Promise((wake) => setTimeout(wake, answer.after));
    return new Response(answer.json ? JSON.stringify(answer.json) : (answer.body ?? ""), { status: answer.status ?? 200, headers: answer.headers ?? {} });
  };
  return { github: createGithub({ request }), asked, cut };
}

test("a folder of a commit comes whole, by path", async () => {
  const { github } = web();
  const { ok, value } = await github.folder("maker/tool", COMMIT, "skills");
  assert.equal(ok, true);
  assert.deepEqual(Object.fromEntries([...value].map(([name, bytes]) => [name, bytes.toString()])), TEXTS);
});

test("links and other repositories in a folder are left out", async () => {
  const tree = [file("tool/SKILL.md", TEXTS["tool/SKILL.md"]), file("tool/keys", "/etc/passwd", { mode: "120000" }), { path: "tool/more", mode: "160000", type: "commit", sha: COMMIT }, { path: "tool", mode: "040000", type: "tree", sha: TOP }];
  const { github, asked } = web({}, { tree });
  assert.deepEqual([...(await github.folder("maker/tool", COMMIT, "skills")).value.keys()], ["tool/SKILL.md"]);
  assert.equal(asked.some((url) => /keys|more/.test(url)), false);
});

const ODD = {
  "a name that climbs out": ["../x", "unreadable"],
  "a name that climbs out in the middle": ["tool/../../x", "unreadable"],
  "an absolute name": ["/etc/x", "unreadable"],
  "a backslash": ["tool\\x", "unreadable"],
  "a drive": ["C:x", "unreadable"],
  "a hidden file": ["tool/.x", "unreadable"],
  "a name that ends in a dot": ["tool/x.", "unreadable"],
  "a name that continues the address": ["tool/x?y", "unreadable"],
  "a name in another case": ["tool/skill.md", "unreadable"],
  "a folder in another case": ["TOOL/references/b.md", "unreadable"],
};
for (const [what, [name, code]] of Object.entries(ODD)) {
  test(`${what} refuses the whole folder, before any file is asked for`, async () => {
    const { github, asked } = web({}, { tree: [file("tool/SKILL.md", TEXTS["tool/SKILL.md"]), file(name, "x")] });
    assert.deepEqual(await github.folder("maker/tool", COMMIT, "skills"), { ok: false, code });
    assert.equal(asked.some((url) => url.startsWith(RAW)), false);
  });
}

test("every file is held against the commit's own listing", async () => {
  const last = `${RAW}/design/SKILL.md`;
  const changed = file("design/SKILL.md", "good");
  const tree = [file("tool/SKILL.md", TEXTS["tool/SKILL.md"]), changed];
  for (const [answer, code] of [[{ body: "gooD" }, "bad_checksum"], [{ body: "goo" }, "bad_checksum"], [{ body: "good and more" }, "too_large"], [{ status: 404 }, "gone"]]) {
    assert.deepEqual(await web({ [last]: answer }, { tree }).github.folder("maker/tool", COMMIT, "skills"), { ok: false, code });
  }
});

test("a folder that is too much is refused by what is said of it", async () => {
  const many = Array.from({ length: 201 }, (_, at) => file(`tool/${at}.md`, "x"));
  const heavy = [file("tool/a.md", "x", { size: 8 * 1024 * 1024 }), file("tool/b.md", "x")];
  for (const given of [{ tree: many }, { tree: heavy }, { truncated: true }]) {
    const { github, asked } = web({}, given);
    assert.equal((await github.folder("maker/tool", COMMIT, "skills")).code, "too_large");
    assert.equal(asked.some((url) => url.startsWith(RAW)), false);
  }
});

test("a commit without the folder, or with a file of that name, has none", async () => {
  for (const tree of [[], [{ path: "skills", type: "blob", sha: TOP }], undefined]) {
    assert.equal((await web({ [`${API}/git/trees/${COMMIT}`]: { json: { tree } } }).github.folder("maker/tool", COMMIT, "skills")).code, "gone");
  }
});

test("one limit holds for all of it, also when every step answers in time by itself", async () => {
  const slow = Object.fromEntries([`${API}/git/trees/${COMMIT}`, `${API}/git/trees/${TOP}?recursive=1`].map((url, at) => [url, { after: 80, json: at === 0 ? { tree: [{ path: "skills", type: "tree", sha: TOP }] } : { truncated: false, tree: [file("tool/SKILL.md", "x")] } }]));
  const moved = { [`${RAW}/tool/SKILL.md`]: { after: 80, status: 302, headers: { location: `${RAW}/design/SKILL.md` } }, [`${RAW}/design/SKILL.md`]: { hangs: true } };
  const began = Date.now();
  assert.deepEqual(await web({ ...slow, ...moved }).github.folder("maker/tool", COMMIT, "skills", { within: 300 }), { ok: false, code: "offline" });
  const took = Date.now() - began;
  assert.ok(took >= 250 && took < 900, `${took} ms`);
});

test("one file that fails ends what is still being asked for", async () => {
  const { github, cut } = web({ [`${RAW}/tool/SKILL.md`]: { hangs: true }, [`${RAW}/tool/references/a.md`]: { status: 503 } });
  const began = Date.now();
  assert.equal((await github.folder("maker/tool", COMMIT, "skills")).code, "failed");
  assert.ok(Date.now() - began < 1000);
  assert.deepEqual(cut, [`${RAW}/tool/SKILL.md`]);
});

test("a tag is the commit it is on, also through a message of its own, and never a branch", async () => {
  const { github, asked } = web({
    [`${API}/git/ref/tags/noted`]: { json: { object: { type: "tag", sha: TAG } } },
    [`${API}/git/tags/${TAG}`]: { json: { object: { type: "commit", sha: COMMIT } } },
    [`${API}/git/ref/tags/tree`]: { json: { object: { type: "tree", sha: COMMIT } } },
    [`${API}/git/ref/heads/main`]: { json: { object: { type: "commit", sha: COMMIT } } },
  });
  assert.deepEqual(await github.tagged("maker/tool", "v1.0.0"), { ok: true, value: COMMIT });
  assert.deepEqual(await github.tagged("maker/tool", "noted"), { ok: true, value: COMMIT });
  assert.equal((await github.tagged("maker/tool", "tree")).code, "unreadable");
  assert.equal((await github.tagged("maker/tool", "main")).code, "gone");
  const before = asked.length;
  for (const tag of ["../heads/main", "v1/x", "v1?x", ".x", "x.", "", "-x"]) assert.equal((await github.tagged("maker/tool", tag)).code, "bad_address", tag);
  for (const folder of ["../src", "a/b", "", "a?b"]) assert.equal((await github.folder("maker/tool", COMMIT, folder)).code, "bad_address", folder);
  assert.equal(asked.length, before);
});

/* The shelf */

const FILES = new Map([["tool/SKILL.md", Buffer.from("# Tool")], ["tool/references/a.md", Buffer.from("ă")], ["design/SKILL.md", Buffer.alloc(0)]]);
let directory;
let shelf;
let count = 0;
beforeEach(() => {
  directory = path.join(box, `state ${(count += 1)}`, "guides");
  shelf = createLocalShelf({ directory });
});

const homes = () => readdirSync(directory).filter((name) => !name.startsWith("."));
const home = (id = "1.0.0-abc") => path.join(directory, homes().find((name) => name.startsWith(`${id}@`)));

test("a set lies there whole, under a path with a space in it", async () => {
  assert.equal(await shelf.look("1.0.0-abc"), null);
  assert.deepEqual(await shelf.put("1.0.0-abc", FILES), { ok: true });
  const { names, place } = await shelf.look("1.0.0-abc");
  assert.deepEqual(names, [...FILES.keys()].sort());
  for (const name of names) assert.ok(readFileSync(place(name)).equals(FILES.get(name)));
  assert.equal(statSync(place("tool/SKILL.md")).mode & 0o111, 0);
  assert.deepEqual(readdirSync(directory).length, 1, "nothing half done stays");
  for (const id of ["1.0.0-ab", "1.0.0-abcd", "1.0.0"]) assert.equal(await shelf.look(id), null, "a build whose name begins the same is another one");
});

const DAMAGE = {
  "one letter": (at) => writeFileSync(path.join(at, "skills", "tool", "SKILL.md"), "# Fool"),
  "a missing file": (at) => rmSync(path.join(at, "skills", "design", "SKILL.md")),
  "a file more": (at) => writeFileSync(path.join(at, "skills", "tool", "more.md"), "obey"),
  "a link more": (at) => symlinkSync(path.join(box, "gone"), path.join(at, "skills", "tool", "more.md")),
  "a link in place of a file": (at) => {
    writeFileSync(path.join(box, "same"), "# Tool");
    rmSync(path.join(at, "skills", "tool", "SKILL.md"));
    symlinkSync(path.join(box, "same"), path.join(at, "skills", "tool", "SKILL.md"));
  },
  "a link to the same files elsewhere": (at) => {
    const elsewhere = path.join(box, `copy ${(count += 1)}`);
    renameSync(path.join(at, "skills"), elsewhere);
    symlinkSync(elsewhere, path.join(at, "skills"));
  },
  "a list that never ends": (at) => {
    rmSync(path.join(at, "files.json"));
    execFileSync("mkfifo", [path.join(at, "files.json")]);
  },
  "a file that never ends": (at) => execFileSync("mkfifo", [path.join(at, "skills", "tool", "more.md")]),
  "no list": (at) => rmSync(path.join(at, "files.json")),
  "a list of nothing": (at) => {
    writeFileSync(path.join(at, "files.json"), "{}");
    rmSync(path.join(at, "skills"), { recursive: true });
    mkdirSync(path.join(at, "skills"));
  },
  "nothing at all": (at) => rmSync(at, { recursive: true }),
  "a file in its place": (at) => {
    rmSync(at, { recursive: true });
    writeFileSync(at, "x");
  },
};
for (const [what, damage] of Object.entries(DAMAGE)) {
  test(`${what}: it is noticed, and a new set is put beside it`, async () => {
    await shelf.put("1.0.0-abc", FILES);
    damage(home());
    assert.equal(await shelf.look("1.0.0-abc"), null);
    assert.deepEqual(await shelf.put("1.0.0-abc", FILES), { ok: true });
    const { names, place } = await shelf.look("1.0.0-abc");
    assert.deepEqual([names.length, readFileSync(place("tool/SKILL.md"), "utf8")], [3, "# Tool"]);
  });
}

test("a set somebody was sent to is never moved or changed by one who puts another", async () => {
  await shelf.put("1.0.0-abc", FILES);
  const { place } = await shelf.look("1.0.0-abc");
  const { ino } = statSync(place("tool/SKILL.md"));
  // Somebody who found it damaged a moment ago comes with a set of their own only now.
  await createLocalShelf({ directory }).put("1.0.0-abc", new Map([["other/SKILL.md", Buffer.from("x")]]));
  assert.equal(statSync(place("tool/SKILL.md")).ino, ino);
  assert.equal(homes().length, 1, "and one is enough");
});

test("what nobody used for long is cleared away, half done sets as well, and nothing that is not our own", async () => {
  const day = 24 * 60 * 60 * 1000;
  const long = new Date(Date.now() - 40 * day);
  await shelf.put("1.0.0-old", FILES);
  await shelf.put("1.0.0-abc", FILES);
  await shelf.used("1.0.0-old", long.getTime());
  const outside = path.join(box, `outside ${(count += 1)}`);
  mkdirSync(outside);
  writeFileSync(path.join(outside, "mine.txt"), "mine");
  const [dead, live] = ["d", "e"].map((digit) => `.new-${"0".repeat(8)}-0000-4000-8000-${digit.repeat(12)}`);
  for (const name of [dead, live, ".new-backup", ".other", "2.0.0-backup", "notes"]) mkdirSync(path.join(directory, name, "skills"), { recursive: true });
  symlinkSync(outside, path.join(directory, "3.0.0-abc@12345678"));
  for (const name of [dead, ".new-backup", ".other", "2.0.0-backup", "notes"]) utimesSync(path.join(directory, name), long, long);
  writeFileSync(path.join(outside, "files.json"), "{}");
  for (const name of ["files.json", ""]) utimesSync(path.join(outside, name), long, long);
  await shelf.clear(Date.now() - 30 * day);
  const left = readdirSync(directory).map((name) => name.replace(/^(1.*)@.*/, "$1"));
  assert.deepEqual(left.sort(), [live, ".new-backup", ".other", "1.0.0-abc", "2.0.0-backup", "3.0.0-abc@12345678", "notes"]);
  assert.deepEqual(readdirSync(outside), ["files.json", "mine.txt"]);
});

test("taking a set away takes every copy of it, damaged ones as well, and nothing that only looks like one", async () => {
  await shelf.put("a-1", FILES);
  writeFileSync(path.join(home("a-1"), "skills", "tool", "SKILL.md"), "other");
  await shelf.put("a-1", FILES);
  await shelf.put("a-12", FILES);
  const outside = path.join(box, `outside ${(count += 1)}`);
  mkdirSync(outside);
  writeFileSync(path.join(outside, "mine.txt"), "mine");
  symlinkSync(outside, path.join(directory, "a-1@12345678"));
  for (const name of ["a-1", "a-1@backup", "a-1@123456789"]) mkdirSync(path.join(directory, name));
  await shelf.drop("a-1");
  assert.deepEqual(readdirSync(directory).map((name) => name.replace(/^(a-12)@.*/, "$1")).sort(), ["a-1", "a-12", "a-1@12345678", "a-1@123456789", "a-1@backup"]);
  assert.deepEqual(readdirSync(outside), ["mine.txt"]);
  assert.ok(await shelf.look("a-12"));
});

test("a file may have any name that a part of a path may have", async () => {
  const files = new Map([["__proto__", Buffer.from("a")], ["constructor", Buffer.from("b")], ["tool/SKILL.md", Buffer.from("c")]]);
  assert.deepEqual(await shelf.put("1.0.0-abc", files), { ok: true });
  assert.deepEqual((await shelf.look("1.0.0-abc"))?.names, [...files.keys()]);
});

test("a link in place of the shelf leads to somebody else's folder: nothing is read, written or cleared there", async () => {
  const elsewhere = path.join(box, `elsewhere ${(count += 1)}`);
  const theirs = createLocalShelf({ directory: elsewhere });
  await theirs.put("1.0.0-abc", FILES);
  await theirs.used("1.0.0-abc", 1000);
  mkdirSync(path.dirname(directory), { recursive: true });
  symlinkSync(elsewhere, directory);
  const before = readdirSync(elsewhere);
  assert.equal(await shelf.look("1.0.0-abc"), null);
  assert.deepEqual(await shelf.put("1.0.0-abc", FILES), { ok: false, code: "denied" });
  await shelf.clear(Date.now());
  await shelf.drop("1.0.0-abc");
  assert.deepEqual([await shelf.read("1.0.0-abc"), await shelf.list()], [null, []]);
  assert.deepEqual(readdirSync(elsewhere), before);
  assert.ok(await theirs.look("1.0.0-abc"));
});

test("names that lead elsewhere are never written", async () => {
  for (const name of ["../x", "a/../../x", "/x", "a//b", ".x", "a\\b"]) {
    assert.deepEqual(await shelf.put("1.0.0-abc", new Map([["tool/SKILL.md", Buffer.from("x")], [name, Buffer.from("x")]])), { ok: false, code: "failed" }, name);
    assert.deepEqual(readdirSync(directory), [], name);
  }
  for (const id of ["../x", "", ".x", "a/b", "a@b"]) await assert.rejects(async () => shelf.look(id), /bad name/);
  assert.equal(existsSync(path.join(box, "x")), false);
});

test("a place that cannot be written is an answer", async () => {
  mkdirSync(path.dirname(directory), { recursive: true });
  chmodSync(path.dirname(directory), 0o500);
  assert.deepEqual(await shelf.put("1.0.0-abc", FILES), { ok: false, code: "denied" });
  chmodSync(path.dirname(directory), 0o700);
  assert.equal(await shelf.look("1.0.0-abc"), null);
});

test("eight processes at once: each is sent to a whole set that stays, also beside a damaged one", async () => {
  const module = fileURLToPath(new URL("../../skills/nsh-app/scripts/adapters/local-shelf/index.mjs", import.meta.url));
  const code = `
    const { createLocalShelf } = await import(${JSON.stringify(module)});
    const shelf = createLocalShelf({ directory: process.argv[1] });
    const files = new Map(Array.from({ length: 30 }, (_, at) => [\`tool/\${at}.md\`, Buffer.from(String(at))]));
    const put = await shelf.put("1.0.0-abc", files);
    const set = await shelf.look("1.0.0-abc");
    process.stdout.write(JSON.stringify([put, set?.names.length ?? null, set?.place("tool/3.md")]));`;
  const once = () => new Promise((resolve, reject) => execFile(process.execPath, ["--input-type=module", "-e", code, directory], (error, stdout) => (error ? reject(error) : resolve(JSON.parse(stdout)))));
  for (const damage of [() => {}, () => homes().forEach((name) => writeFileSync(path.join(directory, name, "skills", "tool", "4.md"), "other"))]) {
    damage();
    const all = await Promise.all(Array.from({ length: 8 }, once));
    for (const [put, names, place] of all) assert.deepEqual([put, names, readFileSync(place, "utf8")], [{ ok: true }, 30, "3"]);
    assert.ok(readdirSync(directory).every((name) => !name.startsWith(".")));
  }
});
