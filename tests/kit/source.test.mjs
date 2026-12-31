import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import nodeModule from "node:module";
import { test } from "node:test";

// The toolchain's test API cannot see whether a field is masked, so the source is held to it here.
const UI = new URL("../../skills/nsh-app/assets/ui/", import.meta.url);
const read = (name) => readFileSync(new URL(name, UI), "utf8");

/** Everything in the kit that would show or keep a secret, by the texts of its files. */
function faults(text) {
  const found = [];
  const field = /export function SecretField\b[\s\S]*?\n}\n/.exec(text("forms.tsx"))?.[0] ?? "";
  if (!/const revealed = signal\(false\);/.test(field)) found.push("starts revealed");
  if (!/\bsecure=\{!revealed\(\)\}/.test(field)) found.push("the field is not masked");
  if (!/onFocusOut=\{\(\) => revealed\.set\(false\)\}/.test(field)) found.push("stays revealed after focus is gone");
  for (const base of readdirSync(UI).filter((name) => name.startsWith("primitives."))) {
    if (!/\bmasked=\{props\.secure\}/.test(text(base))) found.push(`${base} drops the masking`);
  }
  for (const name of readdirSync(UI)) if (/\bconsole\s*\.|\blog\(/.test(text(name))) found.push(`${name} writes to a log`);
  return found;
}

test("secrets are masked on every base and never logged", () => {
  assert.deepEqual(faults(read), []);
});

test("each fault is noticed", () => {
  const cases = [
    ["forms.tsx", "secure={!revealed()}", "secure={revealed()}", "the field is not masked"],
    ["forms.tsx", "const revealed = signal(false);", "const revealed = signal(true);", "starts revealed"],
    ["forms.tsx", "onFocusOut={() => revealed.set(false)}", "", "stays revealed after focus is gone"],
    ["primitives.nsh-ui.tsx", "masked={props.secure}", "", "primitives.nsh-ui.tsx drops the masking"],
    ["primitives.tsx-base.tsx", "masked={props.secure}", "", "primitives.tsx-base.tsx drops the masking"],
    ["actions.tsx", "export function CopyButton", "console.log(1);\nexport function CopyButton", "actions.tsx writes to a log"],
  ];
  for (const [file, from, to, expected] of cases) {
    assert.ok(read(file).includes(from), `${file} no longer has ${from}`);
    const changed = (name) => (name === file ? read(name).replace(from, to) : read(name));
    assert.ok(faults(changed).includes(expected), expected);
  }
});

// A picture that fails in a test does so for good, and no test can let a clip play.
test("what a picture or a clip has said of itself goes with that load of it", () => {
  const text = read("media.tsx");
  assert.match(text, /const image = computed\(\(\) => \(asked\(\) === lost\(\) \? undefined : asked\(\)\)\);/, "by the load and not by its address");
  assert.match(text, /onError=\{\(\) => own === asked\(\) && lost\.set\(own\)\}/, "one that was given up says nothing of the next");
  const [clip] = /function Clip\b[\s\S]*?\n}\n/.exec(text);
  assert.deepEqual([...clip.matchAll(/const (\w+) = signal\(false\);/g)].map((match) => match[1]), ["ready", "lost"], "both begin anew with each one");
  assert.match(clip, /onLoad=\{\(\) => ready\.set\(true\)\}\s+onError=\{\(\) => lost\.set\(true\)\}/);
  // `If` with a function keeps what is in it while its value changes; `Each` makes another one for another load.
  assert.equal(text.match(/<Video\b/g).length, 1);
  assert.match(text, /<Each of=\{\[clip\(\)\][^\n]*\{\(load\) => <Clip source=\{load\(\)\.source\}/);
});

// What a test reads of a style is where it ends, however it came there.
test("a place that is shown lights up at once for people who asked for less motion", () => {
  assert.match(read("places.tsx"), /transition-opacity duration-180 motion-reduce:transition-none \$\{lit\(\) \? "opacity-100" : "opacity-0"\}/);
});

test("the list of the kit's files is the folder, and each file carries the mark it is known by", () => {
  const { mark, files, bases } = JSON.parse(readFileSync(new URL("../../skills/nsh-app/data/kit.json", import.meta.url), "utf8"));
  assert.deepEqual([...files, ...bases.map((base) => base.file)].sort(), readdirSync(UI).sort());
  for (const name of readdirSync(UI)) assert.ok(read(name).startsWith(mark), name);
});

/** What `updates.ts` does when it runs: the kit gives out one fixed answer, and nothing in it could reach out or keep something. */
const NOT_SET_UP = 'export const updates = {isSetUp: false,check: async () => ({code: "not_set_up"})};';
const strip = nodeModule.stripTypeScriptTypes;
const skip = strip ? false : "this Node cannot run TypeScript";
const runs = (text) =>
  strip(text)
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/^\s*\/\/.*$/gm, "")
    .replace(/\s+/g, " ")
    .replace(/,? ?([{}]) ?/g, "$1")
    .replace(/, /g, ",")
    .replace(/^[; ]+|[; ]+$/g, "")
    .concat(";")
    .replace(/=\{/, "= {");

test("the updates of the kit are one fixed answer, and whatever reaches out, keeps something or claims more is noticed", { skip }, () => {
  const text = read("updates.ts");
  assert.equal(runs(text), NOT_SET_UP);
  const inside = (words) => text.replace("async () => (", `async () => (${words}, `);
  const faulty = [
    inside('fetch("https://example.com")'),
    inside('Storage.set("asked", "1")'),
    inside('localStorage["asked"] = "1"'),
    `import { writeFile } from "nsh:fs";\n${text}`,
    `import { checkForUpdate } from "nsh/updater";\n${text}`,
    text.replace('({ code: "not_set_up" })', '({ code: "up_to_date" })'),
    text.replace("isSetUp: false", "isSetUp: true"),
    `${text}\nsetInterval(() => updates.check(), 1000);\n`,
    text.replace("export interface Updates {", 'export type Extra = string; globalThis.asked = 1;\nexport interface Updates {'),
  ];
  for (const changed of faulty) {
    assert.notEqual(changed, text, "the fault was put in");
    assert.notEqual(runs(changed), NOT_SET_UP, changed.slice(0, 80));
  }
});

test("no block of the kit names who brings the updates, and only the row of the version speaks of them", () => {
  for (const name of readdirSync(UI)) {
    assert.doesNotMatch(read(name), /nsh\/updater|sparkle|velopack|app store|google play|testflight/i, name);
    if (!["updates.ts", "version.tsx", "index.ts"].includes(name)) assert.doesNotMatch(read(name), /up.?to.?date|not_set_up|isSetUp/i, name);
  }
  assert.doesNotMatch(read("version.tsx"), /up.?to.?date|\.check\(/i, "the row says nothing of its own about them");
});

test("a manifest without a number shows none, and never one that nobody wrote", { skip }, () => {
  const [source] = /const numberOf\b[\s\S]*?;\n/.exec(read("version.tsx")) ?? assert.fail("numberOf is not there");
  const numberOf = new Function(`${strip(source)}\nreturn numberOf;`)();
  assert.equal(numberOf({ version: "3.7.41", build: 52 }), "3.7.41 (52)");
  assert.equal(numberOf({ version: "3.7.41", build: 0 }), "3.7.41 (0)");
  assert.equal(numberOf({ version: "3.7.41", build: null }), "3.7.41");
  assert.equal(numberOf({ version: null, build: null }), "–");
  assert.equal(numberOf({ version: "", build: 52 }), "–", "a build alone says nothing to anybody");
});
