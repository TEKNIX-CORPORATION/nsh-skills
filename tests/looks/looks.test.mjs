/** Holds every look in the skill to one shape, and what `references/looks.md` tells an agent to do to what it says will come of it. */
import assert from "node:assert/strict";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { filesOf } from "../../skills/nsh-app/scripts/lib/files-of.mjs";
import { pack, unpack } from "../../skills/nsh-app/scripts/lib/package.mjs";
import { connect, copyLook, layKit, lookIn, SKILL } from "./assemble.mjs";
import { inView, missing } from "./coverage.mjs";

const read = (...parts) => readFileSync(path.join(...parts), "utf8");
const KIT = JSON.parse(read(SKILL, "data", "kit.json"));
const BLOCKS = { "shell.tsx": ["Shell"], "row.tsx": ["Row", "RowsWaiting"], "mark.tsx": ["Mark"], "empty-art.tsx": ["EmptyArt"], "signature.tsx": ["Signature"] };
const FILES = ["theme.json", "motion.ts", "fonts.ts", ...Object.keys(BLOCKS)];
const MOST_KB = 350;
const MOST_FACES = 5;
const STATES = ["idle", "running", "good", "attention", "broken", "done"];
/** What the kit and the libraries ask a theme for. */
const COLOURS = ["background", "foreground", "card", "card-foreground", "popover", "popover-foreground", "primary", "primary-foreground", "secondary", "secondary-foreground", "muted", "muted-foreground", "accent", "accent-foreground", "destructive", "border", "input", "ring"];
const CORNERS = ["xs", "sm", "md", "lg", "xl", "2xl"].map((step) => `radius-${step}`);
const LINES = ["xs", "sm", "base", "lg", "xl", "2xl", "3xl", "4xl"].map((step) => `text-${step}--line-height`);

const sorted = (list) => [...list].sort();
const plain = (text) => text.replace(/\/\*[\s\S]*?\*\/|^\s*\/\/.*$/gm, "").replace(/\s+/g, " ").trim();
/** The props of a block, each with its type and without what is said of it. */
const propsOf = (text, block) => {
  const body = new RegExp(`export interface ${block}Props \\{\\n([\\s\\S]*?)\\n\\}`).exec(text)?.[1] ?? new RegExp(`export function ${block}\\(props: \\{([^}]*)\\}\\)`).exec(text)?.[1] ?? "";
  // One that is made of others is one of them all the same.
  return new Map([...plain(body).matchAll(/(\w+)\??:(?:[^;{]|\{[^}]*\})+/g)].map(([line, name]) => [name, line.trim()]));
};

/** Everything that is wrong with the looks of a copy of the skill. None of them is known here by its name. */
function faults(skill) {
  const found = [];
  const home = path.join(skill, "assets", "looks");
  const page = read(skill, "references", "looks.md");
  const names = readdirSync(home);
  const rows = [...page.matchAll(/^\| ([A-Z][a-z]+) \|.*\| `(assets\/looks\/[^`]+)` \|$/gm)].map(([, title, file]) => [title.toLowerCase(), file]);
  if (JSON.stringify(rows.sort()) !== JSON.stringify(sorted(names).map((name) => [name, `assets/looks/${name}/LOOK.md`]))) found.push(`the page names ${rows.map(([name]) => name)}`);
  /** What each block takes, by the first look that has it. */
  const agreed = new Map();
  for (const name of names) {
    const say = (what) => found.push(`${name}: ${what}`);
    const all = filesOf(path.join(home, name));
    const look = new Map([...all].filter(([file]) => file.startsWith("look/")).map(([file, bytes]) => [file.slice("look/".length), bytes]));
    const text = (file) => look.get(file)?.toString("utf8") ?? "";
    const faces = [...look.keys()].filter((file) => file.endsWith(".woff2"));
    if (JSON.stringify(sorted(look.keys())) !== JSON.stringify(sorted([...FILES, ...faces, "fonts/ofl.txt"])) || faces.some((file) => !file.startsWith("fonts/"))) say(`has ${sorted(look.keys())}`);
    if (JSON.stringify(sorted([...all.keys()].filter((file) => !file.startsWith("look/")))) !== JSON.stringify(["LOOK.md", "dark.jpg", "light.jpg"])) say("has other files beside its folder");
    if ([...all.values()].reduce((sum, bytes) => sum + bytes.length, 0) > MOST_KB * 1024) say("is too large");
    if (faces.length === 0 || faces.length > MOST_FACES || faces.some((file) => look.get(file).subarray(0, 4).toString("latin1") !== "wOF2")) say(`has ${faces.length} typefaces`);
    const imported = [...text("fonts.ts").matchAll(/^import "\.\/(fonts\/[^"]+)";$/gm)].map(([, file]) => file);
    if (JSON.stringify(sorted(imported)) !== JSON.stringify(sorted(faces))) say(`loads ${imported}`);

    for (const file of FILES.filter((one) => !one.endsWith(".json"))) {
      const [first] = text(file).split("\n");
      if (first !== `// From the look "${name}" of nsh-app; this copy is yours to change.` || !new RegExp(KIT.lookMark).test(first)) say(`${file} begins with ${first}`);
      for (const [, from] of text(file).matchAll(/^(?:import|export)\b[^"\n]*"([^"]+)";$/gm)) {
        const inLook = /^\.\/(.+)$/.exec(from)?.[1];
        const inKit = /^\.\.\/([\w-]+)$/.exec(from)?.[1];
        const there = inLook ? [inLook, `${inLook}.ts`, `${inLook}.tsx`].some((one) => look.has(one)) : inKit ? [...KIT.files, KIT.controls].some((one) => one.replace(/\.tsx?$/, "") === inKit) && inKit !== "index" : from === "nsh";
        if (!there || (file === "motion.ts" && from !== "nsh")) say(`${file} takes from ${from}`);
      }
    }
    for (const [file, blocks] of Object.entries(BLOCKS)) for (const block of blocks) {
      if (!new RegExp(`^export function ${block}\\(`, "m").test(text(file))) say(`has no ${block}`);
      const props = propsOf(text(file), block);
      if (block === "Signature") {
        const [, told = ""] = /\n## Signature\n([\s\S]*?)\n## /.exec(all.get("LOOK.md")?.toString("utf8") ?? "") ?? [];
        const listed = [...told.matchAll(/^\| `(\w+)` \|/gm)].map(([, prop]) => prop);
        if (JSON.stringify(sorted(listed)) !== JSON.stringify(sorted([...props.keys()].filter((prop) => prop !== "testID")))) say(`tells ${listed} of its Signature`);
        continue;
      }
      const takes = JSON.stringify([...props.values()].sort());
      if (takes !== (agreed.get(block) ?? agreed.set(block, takes).get(block))) say(`${block} takes something else than elsewhere`);
      const row = page.split("\n").find((line) => line.includes(`\`<place>/look/${file.replace(/\.tsx$/, "")}\``)) ?? "";
      for (const prop of props.keys()) if (!["testID", "children"].includes(prop) && !row.includes(`\`${prop}\``)) say(`the page does not tell of ${prop} of ${block}`);
    }
    const [, states = ""] = /^export type State = (.*);$/m.exec(text("mark.tsx")) ?? [];
    if (JSON.stringify([...states.matchAll(/"(\w+)"/g)].map(([, state]) => state)) !== JSON.stringify(STATES)) say(`knows ${states}`);

    const { theme = {}, light = {}, dark = {} } = JSON.parse(text("theme.json") || "{}").cssVars ?? {};
    for (const one of COLOURS) if (!(one in light)) say(`has no ${one}`);
    if (JSON.stringify(sorted(Object.keys(light))) !== JSON.stringify(sorted(Object.keys(dark)))) say("is not the same in light and dark");
    for (const one of ["font-sans", ...CORNERS, ...LINES]) if (!(one in theme)) say(`has no ${one}`);

    const about = all.get("LOOK.md")?.toString("utf8") ?? "";
    if (!/^```ts\nexport const ARRIVE = \{\n[\s\S]*?^\};\n```$/m.test(about)) say("does not say how things arrive");
    if (!/^```tsx\nimport "\.\/src\/ui\/look\/fonts";\n[\s\S]*?^mount\([\s\S]*?^```$/m.test(about)) say("has no whole screen");
    if (!/^## Tried on\n\nNSH \d+\.\d+\.\d+ on /m.test(about)) say("does not say where it was tried");
    for (const token of Object.keys(light).filter((one) => !COLOURS.includes(one) && !/^(?:sidebar|chart-\d)/.test(one))) if (!about.includes(`\`${token}\``)) say(`does not tell of ${token}`);
  }
  return found;
}

/** A folder of its own for each, with a space in its name. */
function aside(work) {
  const box = realpathSync(mkdtempSync(path.join(tmpdir(), "nsh look ")));
  try {
    return work(box);
  } finally {
    rmSync(box, { recursive: true, force: true });
  }
}
const change = (file, from, to) => {
  const text = readFileSync(file, "utf8");
  assert.ok(text.includes(from), `${file} no longer has ${from}`);
  writeFileSync(file, text.replaceAll(from, () => to));
};
/** The skill with a second look in it, made of the first: a folder and a row in the table, and nothing else. */
function withSecond(box) {
  const skill = path.join(box, "skill");
  cpSync(SKILL, skill, { recursive: true });
  const [first] = readdirSync(path.join(skill, "assets", "looks"));
  const second = path.join(skill, "assets", "looks", "second");
  cpSync(path.join(skill, "assets", "looks", first), second, { recursive: true });
  for (const file of FILES.filter((one) => !one.endsWith(".json"))) change(path.join(second, "look", file), `the look "${first}"`, 'the look "second"');
  const page = path.join(skill, "references", "looks.md");
  const row = read(page).split("\n").find((line) => line.includes(`\`assets/looks/${first}/LOOK.md\``));
  change(page, row, `${row}\n| Second | Anything | Nothing | \`assets/looks/second/LOOK.md\` |`);
  return { skill, second, page };
}

test("every look has the same files, the same blocks and all that its page promises", () => assert.deepEqual(faults(SKILL), []));

test("another look is another folder and another row, and what is wrong with one is told", () =>
  aside((box) => {
    const { skill, second, page } = withSecond(box);
    assert.deepEqual(faults(skill), []);
    const inLook = (file) => path.join(second, "look", file);
    const cases = [
      [inLook("row.tsx"), 'the look "second"', 'the look "other"', /^second: row\.tsx begins with/],
      [inLook("row.tsx"), "  note?: string;", "  about?: string;", /^second: Row takes something else/],
      [inLook("mark.tsx"), 'export type State = "idle"', 'export type State = "calm"', /^second: knows "calm"/],
      [inLook("shell.tsx"), 'from "../text"', 'from "../index"', /^second: shell\.tsx takes from \.\.\/index/],
      [inLook("shell.tsx"), 'from "./motion"', 'from "../../other/look/motion"', /^second: shell\.tsx takes from/],
      [inLook("fonts.ts"), ".woff2", ".ttf", /^second: loads /],
      [inLook("theme.json"), '"radius-xl"', '"radius-huge"', /^second: has no radius-xl/],
      [path.join(second, "LOOK.md"), "export const ARRIVE", "export const COME", /^second: does not say how things arrive/],
      [path.join(second, "LOOK.md"), "| Prop | It is |\n|---|---|\n", "| Prop | It is |\n|---|---|\n| `other` | nothing |\n", /^second: tells .* of its Signature/],
      [page, "assets/looks/second/LOOK.md", "assets/looks/third/LOOK.md", /^the page names/],
      [page, "`back`", "back", /the page does not tell of back of Shell/],
    ];
    for (const [file, from, to, expected] of cases) {
      const before = read(file);
      change(file, from, to);
      assert.ok(faults(skill).some((fault) => expected.test(fault)), `${from}: ${faults(skill)}`);
      writeFileSync(file, before);
    }
    writeFileSync(path.join(second, "notes.txt"), "x".repeat(MOST_KB * 1024));
    assert.deepEqual(faults(skill), ["second: has other files beside its folder", "second: is too large"]);
    rmSync(path.join(second, "notes.txt"));
    renameSync(inLook("empty-art.tsx"), inLook("empty.tsx"));
    assert.ok(faults(skill).includes("second: has no EmptyArt"));
  }));

/** An app with nothing but its manifest, its entry and the kit. */
function bare(root, place = "src/ui", skill = SKILL) {
  mkdirSync(root, { recursive: true });
  writeFileSync(path.join(root, "nsh.json"), '{ "name": "app", "nsh": ">=0.11, <0.12" }\n');
  writeFileSync(path.join(root, "App.tsx"), 'import { mount, View } from "nsh";\nmount(() => <View />);\n');
  layKit({ root, place, skill });
}
const NAMES = readdirSync(path.join(SKILL, "assets", "looks"));
const bytesOf = (folder) => [...filesOf(folder)].map(([name, bytes]) => [name, bytes.toString("base64")]);

test("the command of the page brings all of a look, from the package as it is brought to others", () =>
  aside((box) => {
    const packed = pack(filesOf(SKILL));
    const skill = path.join(box, "from the package");
    for (const [name, bytes] of unpack(packed).value) {
      mkdirSync(path.dirname(path.join(skill, name)), { recursive: true });
      writeFileSync(path.join(skill, name), bytes);
    }
    for (const look of NAMES) for (const place of ["src/ui", "src/ui/kit"]) {
      const root = path.join(box, `${look} ${place.replaceAll("/", " ")}`);
      bare(root, place, skill);
      copyLook({ root, place, look, skill });
      assert.deepEqual(bytesOf(path.join(root, place, "look")), bytesOf(path.join(SKILL, "assets", "looks", look, "look")));
      assert.deepEqual([existsSync(path.join(root, place, "look.new")), existsSync(path.join(root, place, "look", "look")), lookIn(root, place)], [false, false, look]);
    }
  }));

test("what a copy that was cut short has left is no look, and once it is gone the same command brings all of it", () =>
  aside((box) => {
    const [look] = NAMES;
    const place = "src/ui";
    bare(box);
    const whole = path.join(SKILL, "assets", "looks", look, "look");
    const half = path.join(box, place, "look.new");
    cpSync(whole, half, { recursive: true });
    const [face] = readdirSync(path.join(half, "fonts")).filter((name) => name.endsWith(".woff2"));
    writeFileSync(path.join(half, "fonts", face), readFileSync(path.join(half, "fonts", face)).subarray(0, 900));
    rmSync(path.join(half, "row.tsx"));
    assert.equal(lookIn(box, place), null, "whoever looks for one finds none");
    assert.match(read(SKILL, "references", "looks.md"), /`<place>\/look\.new` is what is left of a copy that was cut short: delete it first\./);
    rmSync(half, { recursive: true });
    copyLook({ root: box, place, look });
    assert.deepEqual(bytesOf(path.join(box, place, "look")), bytesOf(whole));
    assert.equal(statSync(path.join(box, place, "look", "fonts", face)).size > 900, true);
  }));

test("a look is connected in three places, each only where it is missing, and with what the look in the app says", () =>
  aside((box) => {
    const { skill } = withSecond(box);
    const about = path.join(skill, "assets", "looks", "second", "LOOK.md");
    writeFileSync(about, read(about).replace(/^( {2}duration: )\d+,$/m, "$1420,"));
    const place = "src/ui";
    const parts = ["nsh.json", "App.tsx", `${place}/motion.ts`];
    const root = path.join(box, "app");
    bare(root, place, skill);
    const before = parts.map((name) => read(root, name));
    copyLook({ root, place, look: "second", skill });
    connect({ root, place, skill });
    const whole = parts.map((name) => read(root, name));
    assert.equal(JSON.parse(whole[0]).theme, "src/ui/look/theme.json");
    assert.equal(whole[1].split("\n")[0], 'import "./src/ui/look/fonts";');
    assert.match(whole[2], /export const ARRIVE = \{\n  keyframes: .*\n  duration: 420,/);
    assert.equal(whole[2].match(/ARRIVE = /g).length, 1);
    // One of them after the other is still as it was, as after a session that was cut short there.
    for (const at of [null, 0, 1, 2]) {
      if (at !== null) writeFileSync(path.join(root, parts[at]), before[at]);
      connect({ root, place, skill });
      assert.deepEqual(parts.map((name) => read(root, name)).map((text, i) => (i === 0 ? JSON.parse(text) : text)), whole.map((text, i) => (i === 0 ? JSON.parse(text) : text)), String(at));
    }
    // What the app has made of it stays.
    change(path.join(root, place, "motion.ts"), "  duration: 420,", "  duration: 300,");
    connect({ root, place, skill });
    assert.match(read(root, place, "motion.ts"), /  duration: 300,/);
  }));

test("the page tells of every state an app can be in, and where its look is not named by what was chosen", () => {
  const page = read(SKILL, "references", "looks.md");
  const table = /\| `<place>\/look` \| .*\n[\s\S]*?\n\n/.exec(page)[0].split("\n").slice(2).filter(Boolean);
  assert.deepEqual(table.map((line) => line.split("|")[4].trim().split(/[ ,]/)[0]), ["go", "stop", "go", "stop", "stop"]);
  assert.match(page, /\*\*Which look an app has is said in the first line of `<place>\/look\/shell\.tsx`\*\*, whatever you have chosen above/);
  assert.match(page, /One session does all of this in one go\. Another one that works on the same app waits/);
});

test("a screen counts as seen only where a part of it lies in view, in its own file and at the size that was asked for", () => {
  const window = { name: "400x300", width: 400, height: 300 };
  const node = (id, [x, y, width, height], children = [], hidden = false) => ({ id, x, y, width, height, hidden, children });
  const tree = [node("page", [0, 0, 400, 300], [
    node("there", [10, 10, 50, 50]),
    node("below", [0, 300, 50, 50]),
    node("flat", [0, 300, 50, 0], [node("in-flat", [0, 0, 10, 10]), { ...node("dialog", [0, 0, 400, 300], [node("in-dialog", [100, 100, 50, 50])]), type: "modal" }]),
    node("unseen", [0, 0, 400, 300], [node("in-unseen", [0, 0, 10, 10])], true),
    node("narrow", [0, 0, 100, 100], [node("box", [40, 40, 200, 200], [node("beyond", [150, 150, 20, 20]), node("edge", [90, 90, 40, 40])])]),
    { ...node("layer", [0, 0, 0, 0], [node("on-top", [100, 100, 50, 50]), node("off-top", [500, 100, 50, 50])]), type: "modal" },
  ])];
  assert.deepEqual([...inView(tree, window)].sort(), ["box", "edge", "in-dialog", "narrow", "on-top", "page", "there"]);
  const other = { name: "360x640", width: 360, height: 640 };
  const given = { sizes: [window, other], tests: [{ name: "a" }, { name: "b" }], screens: [{ size: 0, test: 0, tree }, { size: 1, test: 1, tree }, { size: 1, test: 0, at: [500, 500], tree }] };
  assert.deepEqual(missing(given, { a: ["there"], b: ["there"] }), ["a › there at 360x640", "b › there at 400x300"]);
});
