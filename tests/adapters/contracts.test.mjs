import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, test } from "node:test";
import { gzipSync } from "node:zlib";
import { createAstGrep } from "../../skills/nsh-app/scripts/adapters/ast-grep/index.mjs";
import { createGithub } from "../../skills/nsh-app/scripts/adapters/github/index.mjs";
import { createJscpd } from "../../skills/nsh-app/scripts/adapters/jscpd/index.mjs";
import { createLocalBox } from "../../skills/nsh-app/scripts/adapters/local-box/index.mjs";
import { createLocalProbe } from "../../skills/nsh-app/scripts/adapters/local-probe/index.mjs";
import { createFakeIndex, createFakeWorkshop, release } from "../fakes/library.mjs";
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

const served = async (url) => {
  const at = new URL(url);
  const known = {
    "/search/repositories": () => ({ items: [ROW] }),
    "/repos/acme/lib": () => ROW,
    "/repos/acme/lib/commits/HEAD": () => ({ sha: COMMIT }),
    [`/acme/lib/${COMMIT}/nsh.json`]: () => JSON.parse(FILES["nsh.json"]),
    "/acme/lib/HEAD/nsh.json": () => JSON.parse(FILES["nsh.json"]),
    [`/acme/lib/tar.gz/${COMMIT}`]: archive,
  }[at.pathname]?.();
  if (!known) return new Response("", { status: 404 });
  return new Response(Buffer.isBuffer(known) ? known : JSON.stringify(known), { status: 200 });
};

const PAIRS = {
  "the fakes": () => {
    const index = createFakeIndex(createFakeClock());
    index.add({ id: 7, name: "acme/lib", head: COMMIT, commits: { [COMMIT]: release({ module: "lib" }) } });
    const shop = createFakeWorkshop();
    return { index, boxes: shop.boxesPort, scanner: shop.scanner, probe: shop.probe };
  },
  "the real ones": () => ({
    index: createGithub({ request: served }),
    boxes: createLocalBox({ directory: path.join(box, "work") }),
    scanner: createAstGrep({ directory, pin: tools.scanner, log }),
    probe: createLocalProbe({ directory: path.join(box, "probe"), log }),
  }),
};

const types = (value) => Object.fromEntries(Object.entries(value).map(([key, held]) => [key, Array.isArray(held) ? "array" : typeof held]));
const FACTS = { complete: "boolean", odd: "boolean", links: "array", exports: "array", imported: "object", parts: "array" };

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
    for (const missing of [index.repository("acme/none"), index.head("acme/none"), index.manifest("acme/none", null), index.snapshot("acme/none", COMMIT)]) {
      assert.deepEqual(await missing, { ok: false, code: "gone" });
    }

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
        for (const link of facts.links) assert.deepEqual(types(link), { from: "string", names: "array", whole: "boolean", typeOnly: "boolean", exportsAll: "boolean" });
        for (const part of facts.parts) assert.deepEqual(types(part), { names: "array", words: "array", globals: "array", calls: "array", acts: "boolean", urls: "array" });
      }
    } else t.diagnostic("this machine cannot confine the scanner");
    close();
  });
}

for (const [which, make] of [["the fake", () => createFakeChecks(createFakeClock()).ports], ["the real ones", () => ({ scanner: createAstGrep({ directory, pin: tools.scanner, log }), repeats: createJscpd({ directory, pin: tools.repeats, log }) })]]) {
  test(`contract of reading the user's own app: ${which}`, async (t) => {
    const { scanner, repeats } = make();
    assert.deepEqual([typeof scanner.capabilities().look, typeof repeats.capabilities().repeats], ["boolean", "boolean"]);
    if (!scanner.capabilities().look || !repeats.capabilities().repeats) return t.skip("no build of the tools for this machine");
    const none = [await scanner.look(box, []), await repeats.repeats(box, [])];
    assert.deepEqual(none, [{ ok: true, value: new Map() }, { ok: true, value: [] }]);
  });
}
