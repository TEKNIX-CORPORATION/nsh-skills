import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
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
