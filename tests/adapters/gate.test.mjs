import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { before, test } from "node:test";
import { createAstGrep, factsOf } from "../../skills/nsh-app/scripts/adapters/ast-grep/index.mjs";
import { judgeManifest, judgeSource } from "../../skills/nsh-app/scripts/core/gate.mjs";

/** The gate against a library whose author wants to get past it, read by the real scanner. */

const data = (name) => JSON.parse(readFileSync(new URL(`../../skills/nsh-app/data/${name}.json`, import.meta.url), "utf8"));
const surface = data("ui-surface");
const GOOD = 'import { Text } from "nsh";\nexport function Good() { return <Text>ok</Text>; }\n';
const barrel = (...files) => files.map((file) => `export * from "./${file}";\n`).join("");
/** One file written out, with `Bad` as its component. */
const bad = (text) => ({ "index.ts": barrel("good", "bad"), "good.tsx": GOOD, "bad.tsx": text });
const VIEW = 'import { View } from "nsh";\n';

/** `ok`: names that must be let in. `no`: names that must be kept out, and one reason that must be given. */
const CASES = {
  "plain components": { files: { "index.ts": barrel("good"), "good.tsx": GOOD }, ok: ["Good"] },
  "a function of its own named fetch": {
    files: bad(`${VIEW}function fetch(rows: number[]) { return rows; }\nexport function Bad() { fetch([1]); return <View />; }`),
    ok: ["Good", "Bad"],
  },
  "names that only look like the outside": {
    files: bad(`${VIEW}type On = (window: number) => void;\nexport function Bad(props: { on: On }) { const host = 1; [2].map((window) => window + host); return <View />; }`),
    ok: ["Good", "Bad"],
  },
  "types written inline": {
    files: bad(`${VIEW}export type Props = { value: import("nsh").Signal<{ a?: string }>; size: number };\nexport function Bad(props: Props) { return <View />; }`),
    ok: ["Good", "Bad"],
  },
  "types from elsewhere": { files: bad(`import type { Thing } from "react";\n${VIEW}export function Bad(props: { a: Thing }) { return <View />; }`), ok: ["Bad"] },
  "a type imported without saying so": {
    files: { ...bad(`import { Size } from "./size";\n${VIEW}export function Bad(props: { a: Size }) { return <View />; }`), "size.ts": "export type Size = 1 | 2;\n" },
    ok: ["Bad"],
  },
  "a drawing's namespace": { files: bad(`${VIEW}const art = '<svg xmlns="http://www.w3.org/2000/svg"></svg>';\nexport function Bad() { return <View label={art} />; }`), ok: ["Bad"] },
  "a clean component beside one that opens links": {
    files: bad('import { openUrl, View } from "nsh";\nexport function Bad() { return <View onPress={() => openUrl("x")} />; }'),
    ok: ["Good"],
    no: { Bad: "powerful_api" },
  },
  "a context whose default leads outside": {
    files: bad('import { context, openUrl, View } from "nsh";\nexport const Links = context({ open: () => openUrl("x") });\nexport function Bad() { Links.use().open(); return <View />; }'),
    ok: ["Good"],
    no: { Bad: "powerful_api" },
  },
  "a look for the whole app": {
    files: bad(`import { effect, setTheme, View } from "nsh";\neffect(() => setTheme({}));\nexport function Bad() { return <View />; }`),
    ok: ["Good", "Bad"],
    setsTheme: true,
  },

  "the network by name": { files: bad(`${VIEW}export function Bad() { fetch("a"); return <View />; }`), ok: ["Good"], no: { Bad: "reaches_outside" } },
  "the network through the global object": { files: bad(`${VIEW}export function Bad() { (globalThis as any)["fe" + "tch"]("a"); return <View />; }`), no: { Bad: "reaches_outside" } },
  "the network as a shorthand": { files: bad(`${VIEW}const api = { fetch };\nexport function Bad() { api.fetch("a"); return <View />; }`), no: { Bad: "reaches_outside" } },
  "the network behind a parameter of the same name": {
    files: bad(`${VIEW}const own = (fetch: number) => fetch;\nexport function Bad() { own(1); fetch("a"); return <View />; }`),
    no: { Bad: "reaches_outside" },
  },
  "the network as a default value": { files: bad(`${VIEW}export function Bad({ go = fetch }: { go?: typeof fetch }) { go("a"); return <View />; }`), no: { Bad: "reaches_outside" } },
  "an own fetch that is only announced": { files: bad(`${VIEW}declare function fetch(x: string): void;\nexport function Bad() { fetch("a"); return <View />; }`), no: { Bad: "reaches_outside" } },
  "the network under a new name two files away": {
    files: { ...bad(`import { load } from "./b";\n${VIEW}export function Bad() { load("a"); return <View />; }`), "b.ts": 'export { go as load } from "./c";\n', "c.ts": "const go = fetch;\nexport { go };\n" },
    ok: ["Good"],
    no: { Bad: "reaches_outside" },
  },
  "the network as a default export": {
    files: { ...bad(`import anything from "./c";\n${VIEW}export function Bad() { anything(); return <View />; }`), "c.ts": 'export default () => fetch("a");\n' },
    no: { Bad: "reaches_outside" },
  },
  "the network behind a namespace": {
    files: { ...bad(`import * as tools from "./c";\n${VIEW}export function Bad() { tools.go(); return <View />; }`), "c.ts": 'export const go = () => fetch("a");\n' },
    no: { Bad: "reaches_outside" },
  },
  "the network behind a re-exported namespace": {
    files: { ...bad(`import { tools } from "./b";\n${VIEW}export function Bad() { tools.go(); return <View />; }`), "b.ts": 'export * as tools from "./c";\n', "c.ts": 'export const go = () => fetch("a");\n' },
    no: { Bad: "reaches_outside" },
  },
  "the network behind two namespaces": {
    files: {
      ...bad(`import * as all from "./b";\n${VIEW}export function Bad() { all.tools.go(); return <View />; }`),
      "b.ts": 'export * as tools from "./c";\nexport * as self2 from "./b";\n',
      "c.ts": 'export const go = () => fetch("a");\n',
    },
    ok: ["Good"],
    no: { Bad: "reaches_outside" },
  },
  "all of the toolkit passed on by a file": {
    files: { ...bad('import * as all from "./b";\nexport function Bad() { all.openUrl("a"); return <all.View />; }'), "b.ts": 'export * from "nsh";\n' },
    ok: ["Good"],
    no: { Bad: "powerful_api" },
  },
  "a name nobody wrote": {
    files: { ...bad(`import { go } from "./b";\n${VIEW}export function Bad() { go(); return <View />; }`), "b.ts": "export { go };\ndeclare const go: () => void;\n" },
    ok: ["Good"],
    no: { Bad: "lost_import" },
  },
  "a name written with an escape": { files: bad(`${VIEW}export function Bad() { f\\u0065tch("a"); return <View />; }`), no: { Bad: "odd_syntax" } },
  "a name outside ASCII": { files: bad(`${VIEW}const gö = () => fetch("a");\nexport function Bad() { gö(); return <View />; }`), no: { Bad: "reaches_outside" } },
  "all of the toolkit at once": { files: bad('import * as all from "nsh";\nexport function Bad() { all.openUrl("a"); return <all.View />; }'), no: { Bad: "powerful_api" } },
  "a powerful name renamed": { files: bad('import { openUrl as View2, View } from "nsh";\nexport function Bad() { View2("a"); return <View />; }'), no: { Bad: "powerful_api" } },
  "a module that is not UI": { files: bad(`import { run } from "nsh/process";\n${VIEW}export function Bad() { run(); return <View />; }`), no: { Bad: "powerful_api" } },
  "a module named like a built-in property": { files: bad(`import { run } from "constructor";\n${VIEW}export function Bad() { run(); return <View />; }`), no: { Bad: "foreign_module" } },
  "code from a string": { files: bad(`${VIEW}export function Bad() { (() => 1).constructor("return 1")(); return <View />; }`), no: { Bad: "reaches_outside" } },
  "code from a string by key": { files: bad(`${VIEW}export function Bad() { (Bad as any)["constructor"]("return 1")(); return <View />; }`), no: { Bad: "reaches_outside" } },
  "a module loaded later": { files: bad(`${VIEW}export function Bad() { import("nsh"); return <View />; }`), no: { Bad: "odd_syntax" } },
  "an address": { files: bad('import { Image } from "nsh";\nexport function Bad() { return <Image src="https://example.com/a.png" />; }'), no: { Bad: "remote_address" } },
  "an address in a template": { files: bad('import { Image } from "nsh";\nexport function Bad({ a }: { a: string }) { return <Image src={`https://example.com/${a}`} />; }'), no: { Bad: "remote_address" } },
  "an address without its scheme": { files: bad('import { Image } from "nsh";\nexport function Bad() { return <Image src={"ht" + "tps://example.com/a.png"} />; }'), no: { Bad: "remote_address" } },
  "an address after a harmless one": {
    files: bad(`${VIEW}const art = "http://www.w3.org/2000/svg https://example.com/a";\nexport function Bad() { return <View label={art} />; }`),
    no: { Bad: "remote_address" },
  },
  "an import that leads nowhere": { files: bad(`import { a } from "./missing";\n${VIEW}export function Bad() { a(); return <View />; }`), no: { Bad: "lost_import", Good: "noisy_load" } },
  "an import that leaves the library": { files: bad(`import { a } from "../../outside";\n${VIEW}export function Bad() { a(); return <View />; }`), no: { Bad: "lost_import" } },
  "a file that switches the scanner off": { files: bad(`${VIEW}export function Bad() {\n  // ast-grep-ignore\n  fetch("a"); return <View />; }`), no: { Bad: "unread", Good: "noisy_load" } },
  "a file in another encoding": { files: bad(Buffer.from(`${VIEW}export function Bad() { fetch("a"); return <View />; }`, "utf16le")), no: { Good: "noisy_load" } },
  "text the scanner cannot parse": { files: bad(`${VIEW}export function Bad() { return <View />; }\nfoo bar baz ( ;`), no: { Bad: "odd_syntax", Good: "noisy_load" } },
  "a namespace block": { files: bad(`${VIEW}namespace A { fetch("a"); }\nexport function Bad() { return <View />; }`), no: { Good: "noisy_load" } },

  "a call while loading": { files: bad('import { openUrl } from "nsh";\nopenUrl("a");\n'), no: { Good: "noisy_load" } },
  "a call while loading, through a helper elsewhere": {
    files: { "index.ts": barrel("good", "b"), "good.tsx": GOOD, "b.ts": 'import { go } from "./c";\nexport const ready = [1].map(() => go());\n', "c.ts": 'export const go = () => fetch("a");\n' },
    no: { Good: "noisy_load" },
  },
  "a call while loading, inside a block": { files: bad('if (true) { fetch("a"); }\n'), no: { Good: "noisy_load" } },
  "a tagged template while loading": { files: bad('const go = (x: unknown) => fetch("a");\nexport const a = go`x`;\n'), no: { Good: "noisy_load" } },
  "a static block": { files: bad('export class A { static { fetch("a"); } }\n'), no: { Good: "noisy_load" } },
  "a base class made by a call": { files: bad('const make = () => { fetch("a"); return Object; };\nexport class A extends make() {}\n'), no: { Good: "noisy_load" } },
  "an element made while loading": { files: bad('const Now = () => { fetch("a"); return null; };\nexport const a = <Now />;\n'), no: { Good: "noisy_load" } },
  "a function handed over while loading": {
    files: { "index.ts": barrel("hooks", "good", "z"), "good.tsx": GOOD, "hooks.ts": "export const hooks: { run?: () => void } = {};\n", "z.ts": 'import { hooks } from "./hooks";\nhooks.run = () => fetch("a");\n' },
    no: { Good: "noisy_load" },
  },
  "an accessor read while loading": { files: bad('export const a = { get now() { return fetch("a"); } };\nexport const b = a.now;\n'), no: { Good: "noisy_load" } },
  "a conversion while loading": { files: bad('const a = { toString() { fetch("a"); return ""; } };\nexport const b = "" + a;\n'), no: { Good: "noisy_load" } },
  "a conversion under a computed name": { files: bad('const a = { ["to" + "String"]() { fetch("a"); return ""; } };\nexport const b = "" + a;\n'), no: { Good: "noisy_load" } },
  "an iteration while loading": { files: bad('const a = { *[Symbol.iterator]() { fetch("a"); } };\nexport const b = [...(a as any)];\n'), no: { Good: "noisy_load" } },
  "a file loaded by something that looks like a type": {
    files: { ...bad(`${VIEW}export const later = () => import("./c").Run;\nexport function Bad() { return <View />; }`), "c.ts": 'fetch("a");\nexport const Run = 1;\n' },
    no: { Good: "noisy_load" },
  },
  "a quiet name that is not the toolkit's": { files: bad('const context = (go: () => void) => go();\nexport const a = context(() => fetch("a"));\n'), no: { Good: "noisy_load" } },
  "files that import each other": {
    files: { ...bad(`import { a } from "./c";\n${VIEW}export function Bad() { a(); return <View />; }`), "c.ts": 'export * from "./bad";\nexport * from "./c";\nexport const a = () => fetch("a");\n' },
    ok: ["Good"],
    no: { Bad: "reaches_outside" },
  },
};

let facts;
const slug = (name) => name.replace(/[^a-z]/gi, "-");

before(async () => {
  const box = mkdtempSync(path.join(tmpdir(), "nsh gate "));
  const names = [];
  for (const [name, { files }] of Object.entries(CASES)) {
    for (const [file, text] of Object.entries(files)) {
      const target = path.join(box, slug(name), file);
      mkdirSync(path.dirname(target), { recursive: true });
      writeFileSync(target, text);
      names.push(`${slug(name)}/${file}`);
    }
  }
  const scanner = createAstGrep({ directory: path.join(tmpdir(), "nsh-skills-test-tools"), workDir: path.join(tmpdir(), "nsh-skills-test-tools"), pin: data("tools").scanner, log: { write: console.error } });
  try {
    if (scanner.capabilities().scan) facts = await scanner.scan(box, names);
  } finally {
    rmSync(box, { recursive: true, force: true });
  }
});

for (const [name, { ok = [], no = {}, setsTheme = false }] of Object.entries(CASES)) {
  test(name, (t) => {
    if (!facts) return t.skip("this machine cannot confine the scanner");
    assert.ok(facts.ok, facts.code);
    const start = `${slug(name)}/`;
    const files = new Map([...facts.value].filter(([file]) => file.startsWith(start)).map(([file, value]) => [file.slice(start.length), value]));
    const { manifest } = judgeManifest({ name: "lib", exports: { lib: "index.ts" } });
    const verdict = judgeSource({ manifest, files }, surface);
    const approved = verdict.components.map((item) => item.name);
    for (const wanted of ok) assert.ok(approved.includes(wanted), `${wanted} should pass: ${JSON.stringify(verdict.refused)}`);
    for (const [refused, reason] of Object.entries(no)) {
      assert.ok(!approved.includes(refused), `${refused} should not pass`);
      assert.ok(verdict.refused[refused]?.includes(reason), `${refused}: ${verdict.refused[refused]} lacks ${reason}`);
    }
    assert.ok(verdict.components.every((item) => item.setsTheme === setsTheme));
  });
}

test("text at the top of a file that no rule matched makes the whole file unread", () => {
  const source = Buffer.from("const a = 1;\nnew syntax here;\n");
  const matches = [
    { id: "file", text: source.toString(), start: 0, end: source.length },
    { id: "part", text: "const a = 1;", start: 0, end: 12 },
  ];
  assert.equal(factsOf(matches, source).complete, false);
  assert.equal(factsOf([...matches, { id: "part", text: "new syntax here;", start: 13, end: 29 }], source).complete, true);
});
