import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, test } from "node:test";
import { gzipSync } from "node:zlib";
import { createAstGrep } from "../../skills/nsh-app/scripts/adapters/ast-grep/index.mjs";
import { createGithub } from "../../skills/nsh-app/scripts/adapters/github/index.mjs";
import { createJscpd } from "../../skills/nsh-app/scripts/adapters/jscpd/index.mjs";
import { createLocalBox } from "../../skills/nsh-app/scripts/adapters/local-box/index.mjs";
import { createLocalShelf } from "../../skills/nsh-app/scripts/adapters/local-shelf/index.mjs";
import { createLocalProbe } from "../../skills/nsh-app/scripts/adapters/local-probe/index.mjs";
import { createFakeIndex, createFakeShelf, createFakeWorkshop, release } from "../fakes/library.mjs";
import { createFakeChecks, createFakeClock } from "../fakes/world.mjs";

/** The same questions put to a fake and to what it stands in for. A fake that drifts makes every other test worthless. */

const box = realpathSync(mkdtempSync(path.join(tmpdir(), "nsh contracts ")));
after(() => rmSync(box, { recursive: true, force: true }));
const tools = JSON.parse(readFileSync(new URL("../../skills/nsh-app/data/tools.json", import.meta.url), "utf8"));
const directory = path.join(tmpdir(), "nsh-skills-test-tools");
const log = { write: console.error };

const FILES = { "nsh.json": '{"name":"lib","exports":{"lib":"src/index.ts"}}', "src/index.ts": 'export { Good } from "./good";\n', "src/good.tsx": 'import { View } from "nsh";\nexport const Good = () => <View />;\n' };
const COMMIT = "a".repeat(40);
const ROW = { id: 7, full_name: "acme/lib", fork: false, archived: false, disabled: false, stargazers_count: 3, created_at: "2026-01-01T00:00:00Z", pushed_at: "2026-02-01T00:00:00Z" };

function archive() {
  const parts = Object.entries(FILES).flatMap(([name, text]) => {
    const header = Buffer.alloc(512);
    header.write(`lib-1/${name}`, 0);
    header.write(Buffer.byteLength(text).toString(8).padStart(11, "0"), 124);
    header.write("0", 156);
    const body = Buffer.alloc(Math.ceil(text.length / 512) * 512);
    body.write(text);
    return [header, body];
  });
  return gzipSync(Buffer.concat([...parts, Buffer.alloc(1024)]));
}

const GUIDES = { "tool/SKILL.md": "# Tool", "tool/references/a.md": "a" };
const TOP = "b".repeat(40);
const listed = Object.entries(GUIDES).map(([name, text]) => ({ path: name, mode: "100644", type: "blob", size: text.length, sha: createHash("sha1").update(`blob ${text.length}\0${text}`).digest("hex") }));

const served = async (url) => {
  const at = new URL(url);
  const known = {
    "/search/repositories": () => ({ items: [ROW] }),
    "/repos/acme/lib": () => ROW,
    "/repos/acme/lib/commits/HEAD": () => ({ sha: COMMIT }),
    [`/acme/lib/${COMMIT}/nsh.json`]: () => JSON.parse(FILES["nsh.json"]),
    "/acme/lib/HEAD/nsh.json": () => JSON.parse(FILES["nsh.json"]),
    [`/acme/lib/tar.gz/${COMMIT}`]: archive,
    "/repos/acme/lib/git/ref/tags/v1": () => ({ object: { type: "commit", sha: COMMIT } }),
    [`/repos/acme/lib/git/trees/${COMMIT}`]: () => ({ tree: [{ path: "guides", type: "tree", sha: TOP }] }),
    [`/repos/acme/lib/git/trees/${TOP}`]: () => ({ truncated: false, tree: listed }),
    ...Object.fromEntries(Object.entries(GUIDES).map(([name, text]) => [`/acme/lib/${COMMIT}/guides/${name}`, () => Buffer.from(text)])),
  }[at.pathname]?.();
  if (!known) return new Response("", { status: 404 });
  return new Response(Buffer.isBuffer(known) ? known : JSON.stringify(known), { status: 200 });
};

const PAIRS = {
  "the fakes": () => {
    const index = createFakeIndex(createFakeClock());
    index.add({ id: 7, name: "acme/lib", head: COMMIT, commits: { [COMMIT]: release({ module: "lib" }) }, tags: { v1: COMMIT }, folders: { [COMMIT]: { guides: GUIDES } } });
    const shop = createFakeWorkshop();
    return { index, boxes: shop.boxesPort, scanner: shop.scanner, probe: shop.probe };
  },
  "the real ones": () => ({
    index: createGithub({ request: served }),
    boxes: createLocalBox({ directory: path.join(box, "work") }),
    scanner: createAstGrep({ directory, workDir: directory, pin: tools.scanner, log }),
    probe: createLocalProbe({ directory: path.join(box, "probe"), log }),
  }),
};

const types = (value) => Object.fromEntries(Object.entries(value).map(([key, held]) => [key, Array.isArray(held) ? "array" : typeof held]));
const FACTS = { complete: "boolean", odd: "boolean", links: "array", loads: "array", exports: "array", imported: "object", parts: "array" };

for (const [which, make] of Object.entries(PAIRS)) {
  test(`contract from a search to the facts of a file: ${which}`, async (t) => {
    const { index, boxes, scanner, probe } = make();
    const rows = await index.search("lib");
    assert.equal(rows.ok, true);
    const [row] = rows.value;
    assert.deepEqual(types(row), { id: "number", name: "string", fork: "boolean", archived: "boolean", stars: "number", createdAt: "number", pushedAt: "number" });
    assert.deepEqual((await index.repository(row.name)).value, row);
    const head = await index.head(row.name);
    assert.equal(head.value, COMMIT);
    assert.equal((await index.manifest(row.name, head.value)).value.name, "lib");
    assert.equal((await index.manifest(row.name, null)).value.name, "lib");
    assert.match(index.address(row.name), /^https:\/\//);
    assert.deepEqual([index.origin(row.name), index.origin(row.name.toUpperCase())], [index.origin(row.name.toLowerCase()), index.origin(row.name.toLowerCase())]);
    for (const missing of [index.repository("acme/none"), index.head("acme/none"), index.manifest("acme/none", null), index.snapshot("acme/none", COMMIT), index.tagged("acme/none", "v1"), index.tagged(row.name, "v2"), index.folder(row.name, COMMIT, "other"), index.folder(row.name, "f".repeat(40), "guides")]) {
      assert.deepEqual(await missing, { ok: false, code: "gone" });
    }

    assert.deepEqual((await index.repository(row.name, { within: 5000 })).value, row);
    assert.deepEqual(await index.tagged(row.name, "v1", { within: 5000 }), { ok: true, value: COMMIT });
    const folder = await index.folder(row.name, COMMIT, "guides", { within: 5000 });
    assert.deepEqual([...folder.value].map(([name, bytes]) => [name, Buffer.from(bytes).toString()]), Object.entries(GUIDES));

    const opened = await boxes.open((await index.snapshot(row.name, head.value)).value);
    assert.equal(opened.ok, true);
    const { root, names, digest, close } = opened.value;
    assert.deepEqual([typeof root, Array.isArray(names), typeof digest(names[0])], ["string", true, "string"]);
    assert.equal(typeof probe.host(), "string");
    assert.equal(typeof probe.capabilities().probe, "boolean");
    if (scanner.capabilities().scan) {
      const code = names.filter((name) => /\.tsx?$/.test(name));
      const scanned = await scanner.scan(root, code);
      assert.equal(scanned.ok, true, scanned.code);
      assert.deepEqual([...scanned.value.keys()].sort(), [...code].sort());
      for (const facts of scanned.value.values()) {
        assert.deepEqual(types(facts), FACTS);
        for (const link of facts.links) assert.deepEqual(types(link), { from: "string", names: "array", types: "array", whole: "boolean", typeOnly: "boolean", exportsAll: "boolean", ...(which === "the real ones" && { at: "number" }) });
        for (const part of facts.parts) assert.deepEqual(types(part), { names: "array", words: "array", globals: "array", calls: "array", acts: "boolean", urls: "array", ...(which === "the real ones" && { gives: types(part).gives, line: "number", lastLine: "number" }) });
      }
    } else t.diagnostic("this machine cannot confine the scanner");
    close();
  });
}

for (const [which, make] of [["the fake", () => createFakeChecks(createFakeClock()).ports], ["the real ones", () => ({ scanner: createAstGrep({ directory, workDir: directory, pin: tools.scanner, log }), repeats: createJscpd({ directory, workDir: directory, pin: tools.repeats, log }) })]]) {
  test(`contract of reading the user's own app: ${which}`, async (t) => {
    const { scanner, repeats } = make();
    assert.deepEqual([typeof scanner.capabilities().look, typeof repeats.capabilities().repeats], ["boolean", "boolean"]);
    if (!scanner.capabilities().look || !repeats.capabilities().repeats) return t.skip("no build of the tools for this machine");
    const none = [await scanner.look(box, []), await repeats.repeats(box, [])];
    assert.deepEqual(none, [{ ok: true, value: new Map() }, { ok: true, value: [] }]);
  });
}

const SHELVES = {
  "the fake": () => {
    const shelf = createFakeShelf(createFakeClock());
    return { shelf, spoil: shelf.spoil };
  },
  "the real one": () => {
    const at = path.join(box, "shelf");
    return { shelf: createLocalShelf({ directory: at }), spoil: (id) => writeFileSync(path.join(at, readdirSync(at).find((name) => name.startsWith(id)), "skills", "tool", "references", "a.md"), "b") };
  },
};
for (const [which, make] of Object.entries(SHELVES)) {
  test(`contract of keeping sets of files: ${which}`, async () => {
    const { shelf, spoil } = make();
    const files = new Map(Object.entries(GUIDES).map(([name, text]) => [name, Buffer.from(text)]));
    assert.deepEqual([await shelf.look("1.0.0-a"), await shelf.read("1.0.0-a"), await shelf.list()], [null, null, []]);
    await shelf.drop("1.0.0-a");
    await shelf.used("1.0.0-a", 1);
    await shelf.clear(1);
    assert.deepEqual(await shelf.put("1.0.0-a", files), { ok: true });
    assert.deepEqual(await shelf.put("1.0.0-a", files), { ok: true });
    const set = await shelf.look("1.0.0-a");
    assert.deepEqual([set.names, path.isAbsolute(set.place("tool/SKILL.md")), set.place("tool/SKILL.md").includes("1.0.0-a")], [Object.keys(GUIDES), true, true]);
    const textsOf = (held) => Object.fromEntries([...held].map(([name, bytes]) => [name, Buffer.from(bytes).toString()]));
    assert.deepEqual(textsOf(await shelf.read("1.0.0-a")), GUIDES);
    // One file that is not as it was, and not the first one: the whole set counts as gone, until it is put there again.
    spoil("1.0.0-a");
    assert.deepEqual([await shelf.look("1.0.0-a"), await shelf.read("1.0.0-a"), await shelf.list()], [null, null, ["1.0.0-a"]]);
    assert.deepEqual(await shelf.put("1.0.0-a", files), { ok: true });
    assert.deepEqual((await shelf.look("1.0.0-a")).names, Object.keys(GUIDES));
    // Only what was last used before the time that is named goes.
    await shelf.put("2.0.0-b", files);
    await shelf.used("1.0.0-a", Date.parse("2026-01-01"));
    await shelf.used("2.0.0-b", Date.parse("2026-02-01"));
    await shelf.clear(Date.parse("2026-01-15"));
    assert.deepEqual([await shelf.look("1.0.0-a"), (await shelf.look("2.0.0-b"))?.names], [null, Object.keys(GUIDES)]);
    // What is not proved stays out, and is proved before anybody can find it.
    const seen = [];
    const proof = (says) => async (place) => {
      seen.push([path.isAbsolute(place("tool/SKILL.md")), (await shelf.list()).includes("3.0.0"), which === "the fake" || readFileSync(place("tool/SKILL.md"), "utf8") === GUIDES["tool/SKILL.md"]]);
      return says;
    };
    assert.deepEqual([await shelf.put("3.0.0", files, { proof: proof(false) }), (await shelf.list()).includes("3.0.0")], [{ ok: false, code: "does_not_run" }, false]);
    assert.deepEqual([await shelf.put("3.0.0", files, { proof: proof(true) }), (await shelf.look("3.0.0"))?.names], [{ ok: true }, Object.keys(GUIDES)]);
    assert.deepEqual(seen, [[true, false, true], [true, false, true]]);
    // One is taken away by its whole name.
    await shelf.put("2.0.0-bc", files);
    await shelf.drop("2.0.0-b");
    assert.deepEqual([await shelf.read("2.0.0-b"), (await shelf.list()).filter((id) => id.startsWith("2"))], [null, ["2.0.0-bc"]]);
  });
}
