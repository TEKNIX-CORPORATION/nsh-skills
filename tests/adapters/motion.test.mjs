import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, test } from "node:test";
import { createAstGrep } from "../../skills/nsh-app/scripts/adapters/ast-grep/index.mjs";
import { audit } from "../../skills/nsh-app/scripts/core/audit.mjs";
import { motionFindings } from "../../skills/nsh-app/scripts/core/motion.mjs";

/** What moves, how long it takes and what is shown meanwhile, read by the real tool: one file for each case, all of them at once. */

const data = (name) => JSON.parse(readFileSync(new URL(`../../skills/nsh-app/data/${name}.json`, import.meta.url), "utf8"));
const rules = data("audit");
const scanner = createAstGrep({ directory: path.join(tmpdir(), "nsh-skills-test-tools"), workDir: path.join(tmpdir(), "nsh-skills-test-tools"), pin: data("tools").scanner, log: { write: console.error } });
const OURS = ["raw_duration", "still_moves", "load_without_states", "too_wide"];
const box = realpathSync(mkdtempSync(path.join(tmpdir(), "nsh motion ")));
after(() => rmSync(box, { recursive: true, force: true }));

const draw = (classes) => `export const A = () => <View class="${classes}" />;`;
/** Each `finds` is "rule line: detail"; nothing else of these four may be found. */
const CASES = {
  "a time that the motion file does not have": [draw("transition-opacity duration-300 opacity-50"), ["raw_duration 1: duration-300"]],
  "a time that it has, also with a prefix and in square brackets": [draw("transition-opacity hover:duration-240 duration-[240ms] duration-[0.18s] duration-0"), []],
  "times in seconds and behind a prefix": [draw("md:duration-[2s] duration-[333ms] duration-[.3s]"), ["raw_duration 1: md:duration-[2s]", "raw_duration 1: duration-[333ms]", "raw_duration 1: duration-[.3s]"]],
  "a time written into a call that moves something": ['import { MOTION } from "../motion";\nconst run = () => {\n  Animated.timing(fade, { toValue: 1, duration: 850 });\n  fade.timing(1, { duration: 1_600, easing });\n  createMotion({ enter: "fade", duration: 90 });\n  fade.timing(1, { duration: MOTION.base });\n  fade.timing(1, { duration: 0 });\n};', ["raw_duration 3: duration: 850", "raw_duration 4: duration: 1_600", "raw_duration 5: duration: 90"]],
  "a number that the motion file has for something else": [draw("duration-16 transition-opacity"), ["raw_duration 1: duration-16"]],
  "how long a song is, beside something that moves": ['const songs = [{ name: "a", duration: 215 }];\nconst run = () => fade.timing(1, { duration: ms("base") });\nplayer.load({ duration: 90 });', []],
  "times in a style": ["export const A = () => <View style={{ transitionDuration: 300, animationDuration: \"1s\", opacity: 1 }} />;", ["raw_duration 1: transitionDuration: 300", "raw_duration 1: animationDuration: 1s"]],

  "a button that shrinks whatever the person has asked for": [draw("transition-transform duration-120 active:scale-[0.97]"), ["still_moves 1: active:scale-[0.97]"]],
  "one that does not then": [draw("transition-transform duration-120 active:scale-[0.97] motion-reduce:transition-none"), []],
  "one that only moves when that is fine": [draw("motion-safe:transition active:scale-95"), []],
  "one guarded move beside another that nobody guards": [draw("animate-bounce motion-safe:animate-pulse"), ["still_moves 1: animate-bounce"]],
  "one that a guard for something else does not stop": [draw("transition-transform duration-120 active:scale-95 animate-pulse motion-reduce:opacity-50"), ["still_moves 1: active:scale-95"]],
  "one whose way back is for another move, or for another state": ['export const A = () => (\n  <View>\n    <View class="transition-transform hover:scale-105 motion-reduce:hover:rotate-0" />\n    <View class="transition-transform hover:scale-105 motion-reduce:active:scale-100" />\n    <View class="transition-transform hover:scale-105 hover:rotate-6 motion-reduce:hover:scale-100" />\n    <View class="transition-transform hover:translate-x-2 motion-reduce:hover:translate-y-0" />\n    <View class="hover:animate-bounce motion-reduce:focus:animate-none" />\n    <View class="transition-transform hover:scale-x-105 motion-reduce:hover:scale-100" />\n    <View class="transition-transform hover:-rotate-6 motion-reduce:hover:transform-none" />\n  </View>\n);', ["still_moves 6: hover:translate-x-2", "still_moves 7: hover:animate-bounce", "still_moves 3: hover:scale-105", "still_moves 4: hover:scale-105", "still_moves 5: hover:rotate-6"]],
  "one stopped where the window is as wide as it has to be for it": [draw("transition-transform md:hover:scale-105 motion-reduce:md:transition-none"), []],
  "one stopped at a width that the app has a name of its own for": [draw("transition-transform tablet:hover:scale-105 motion-reduce:tablet:transition-none"), []],
  "one stopped only while it is there, or only in a wider window": ['export const A = () => (\n  <View>\n    <View class="transition-transform hover:scale-105 motion-reduce:hover:transition-none" />\n    <View class="transition-transform hover:scale-110 motion-reduce:md:transition-none" />\n    <View class="md:transition-transform hover:scale-125 motion-reduce:transition-none" />\n    <View class="transition-transform md:hover:scale-150 motion-reduce:hover:md:scale-100" />\n    <View class="transition-transform dark:hover:scale-75 motion-reduce:dark:transition-none" />\n  </View>\n);', ["still_moves 3: hover:scale-105", "still_moves 4: hover:scale-110", "still_moves 5: hover:scale-125", "still_moves 7: dark:hover:scale-75"]],
  "one stopped for whoever wants less": [draw("animate-pulse motion-reduce:animate-none transition active:scale-95 motion-reduce:transition-colors"), []],
  "a press that changes at once": [draw("active:scale-95 bg-card"), []],
  "something turned for good, that changes colour": [draw("rotate-45 transition-colors duration-120 hover:bg-card"), []],
  "something turned for good, that a press darkens": [draw("rotate-45 transition duration-120 active:bg-card"), []],
  "a press whose transition is spelled out": [draw("transition-[transform,opacity] duration-120 active:scale-95"), ["still_moves 1: active:scale-95"]],
  "a colour that changes slowly on a thing that jumps": [draw("transition-[background-color] duration-120 active:scale-95"), []],
  "a switch, a group and a menu": ['export const A = () => (\n  <View\n    thumbClass="transition duration-180 checked:translate-x-[18px]"\n    class="transition-all group-hover:-translate-y-1"\n  />\n);', ["still_moves 3: checked:translate-x-[18px]", "still_moves 4: group-hover:-translate-y-1"]],
  "a pulse, and a wheel that says something runs": ['export const A = () => (\n  <View class="animate-pulse">\n    <View class="animate-spin" />\n    <View class="motion-safe:animate-pulse" />\n    <View class="animate-none" />\n  </View>\n);', ["still_moves 2: animate-pulse"]],
  "a class put together from pieces on one line": ['export const A = (p) => <View class={`transition active:scale-95 ${p.tone} motion-reduce:active:scale-100`} />;', []],
  "a move in code that asks nobody": ['import { View } from "nsh";\nexport const A = () => {\n  const go = () => Animated.timing(shift, { toValue: 10, duration: ms("base") });\n  return <View onPress={go} />;\n};', ["still_moves 3: Animated.timing"]],
  "one that asks, one that fades": ['import { reduceMotion } from "nsh";\nexport const A = () => {\n  const go = () => (reduceMotion() ? x.set(1) : x.spring(1));\n  return <View onPress={go} />;\n};\nexport const B = () => {\n  opacity.timing(1, {});\n  Animated.timing(haloOpacity, {});\n  return null;\n};', []],
  "one that asks through the motion file, or through a function beside it": ['import { ms } from "../motion";\nconst calm = () => ms("base") === 0;\nexport const A = () => {\n  if (ms("base") > 0) x.spring(1);\n  return null;\n};\nexport const B = () => {\n  if (!calm()) y.keyframes([0, 1], {});\n  return null;\n};', []],
  "one whose neighbour asks, and one that takes something else from the motion file": ['import { reduceMotion } from "nsh";\nimport { MOTION } from "../motion";\nexport const A = () => reduceMotion();\nexport const B = () => {\n  x.spring(MOTION.base);\n  LayoutAnimation.configureNext({ duration: MOTION.base });\n  return null;\n};', ["still_moves 5: x.spring", "still_moves 6: LayoutAnimation.configureNext"]],
  "motions of the platform, which follow the setting themselves": ["const m = createMotion({ enter: motions.fadeInUp });\nexport const A = () => {\n  m.play({ x: [0, 10] });\n  return null;\n};", []],

  "a list that is blank while it loads and when it fails": ["export const A = () => {\n  const posts = resource(url, load);\n  return <List each={posts() ?? []} />;\n};", ["load_without_states 2: nothing says that posts is still loading or could not be loaded"]],
  "one whose name also stands in strings": ['import { load } from "../api/posts";\nexport const A = () => {\n  const posts = resource(load);\n  return <List testID="posts" label={t("posts")} each={posts()} />;\n};', ["load_without_states 3: nothing says that posts is still loading or could not be loaded"]],
  "one that says only half of it": ["export const A = () => {\n  const posts = computed(async () => load());\n  return posts.loading() ? <Spinner /> : <List each={posts()} />;\n};", ["load_without_states 2: nothing says that posts could not be loaded"]],
  "one that waits with the platform's own block": ["export const A = () => {\n  const posts = resource<Post[]>(load);\n  return <Loading fallback={<Spinner />}><List each={posts()} /></Loading>;\n};", ["load_without_states 2: nothing says that posts could not be loaded"]],
  "one that waits beside what another component shows": ["const Busy = () => <Loading fallback={<Spinner />}><Other /></Loading>;\nexport const A = () => {\n  const posts = resource(load);\n  if (posts.error()) return <Oops />;\n  return <List each={posts()} />;\n};", ["load_without_states 3: nothing says that posts is still loading"]],
  "the platform's function by another name, and another function by the same name": ['import { resource as remote, View } from "nsh";\nimport { resource } from "../parts/paint";\nexport const A = () => {\n  // const old = remote(load);\n  const posts: Data = remote<Post[]>(load);\n  const paint = resource("red");\n  return <List each={posts()} color={paint()} />;\n};', ["load_without_states 5: nothing says that posts is still loading or could not be loaded"]],
  "both, by name or by state": ["export const A = () => {\n  const posts = resource(load);\n  const users = resource(load);\n  if (posts.loading() || users.state() === \"errored\") return <Spinner />;\n  if (posts.error()) return <Oops />;\n  return <List each={[...posts(), ...users()]} />;\n};", []],
  "two of them, one well and one not": ["export const A = () => {\n  const good = resource(load);\n  const poor = resource(load);\n  if (good.loading() || good.error()) return null;\n  return <Row a={good()} b={poor()} />;\n};", ["load_without_states 3: nothing says that poor is still loading or could not be loaded"]],
  "one handed on whole, given back, or given out": ["export const useIt = () => {\n  const posts = resource(load);\n  const users = resource(load);\n  users();\n  posts();\n  return { posts, all: users };\n};\nexport const A = () => {\n  const items = resource(load);\n  return <DataState source={items}>{() => <List each={items()} />}</DataState>;\n};\nexport const shared = resource(load);\nexport const B = () => <Text>{shared()}</Text>;", []],
  "the words of a comment that also stand in a string before it": ['export const A = () => {\n  const users = resource(load);\n  if (users.loading()) return null;\n  const hint = "// users.error()"; // users.error()\n  return <List each={users()} hint={hint} />;\n};', ["load_without_states 2: nothing says that users could not be loaded"]],
  "a string that speaks of a type, behind letters of more than one byte": ["export const A = () => {\n  const posts = resource(load);\n  const hint = \"\u{1f600} \u00e9 \u2014\";\n  const more = \"posts from import('sdk').Thing\" + \"!\";\n  return <List each={posts()} hint={hint} more={more} />;\n};", ["load_without_states 2: nothing says that posts is still loading or could not be loaded"]],
  "words about it in a comment are no answer": ["export const A = () => {\n  const posts = resource(load);\n  // TODO posts.loading() and posts.error()\n  /* <DataState source={posts}> */\n  return <List each={posts()} />;\n};", ["load_without_states 2: nothing says that posts is still loading or could not be loaded"]],
  "a plain computed, and one that nothing shows": ["const sum = computed(() => a() + b());\nconst later = resource(load);\nexport const A = () => <Text>{sum()}</Text>;", []],

  "a width the narrowest window has no room for": ['export const A = () => (\n  <View class="w-[420px] p-2">\n    <View style={{ minWidth: 400 }} />\n    <View class="w-96 h-4" />\n    <View class="min-w-[500px]" />\n  </View>\n);', ["too_wide 2: w-[420px]", "too_wide 4: w-96", "too_wide 5: min-w-[500px]", "too_wide 3: minWidth: 400"]],
  "widths that give way": ['export const A = () => (\n  <View class="w-[420px] max-w-full">\n    <View style={{ width: 400, maxWidth: "100%" }} />\n    <View class="md:w-[420px] w-full" />\n    <View class="w-80 h-[900px]" />\n    <View class="w-[90%] w-screen w-1/2" />\n    <View class="w-[420px] shrink" />\n    <Chart data={{ width: 900 }} />\n  </View>\n);', []],
  "widths that something beside them does not let shrink": ['export const A = () => (\n  <View style={{ width: 500, flexShrink: 0 }}>\n    <View style={{ width: 501, flexShrink: 1 }} />\n    <View style={{ minWidth: 502, maxWidth: "100%" }} />\n    <View class="min-w-[503px] max-w-full shrink" />\n    <View style={{ width: 504, flex: 0.5 }} />\n  </View>\n);', ["too_wide 2: width: 500", "too_wide 4: minWidth: 502", "too_wide 5: min-w-[503px]"]],
  "a width chosen elsewhere in the component": ['export const A = (p) => {\n  const wide = () => (p.big ? "w-[560px]" : "w-[420px]");\n  return <View class={`m-auto ${wide()} max-w-[92%]`} />;\n};\nexport const B = () => <View class="w-[420px]" />;', ["too_wide 5: w-[420px]"]],
  "an exception with a reason": ['// nsh-app: allow too_wide because it lies in a strip that scrolls sideways\nexport const A = () => <View class="w-[900px]" />;\n// nsh-app: allow raw_duration, still_moves because the logo plays its own film\nexport const B = () => <View class="animate-pulse duration-777" />;', []],
};

let found = null;
async function read() {
  const files = Object.entries(CASES).map(([, [text]], at) => [`src/parts/case${at}.tsx`, `${text}\n`]);
  files.push(["src/motion.ts", 'import { reduceMotion } from "nsh";\nexport const DISTANCE = 16;\nexport const MOTION = { instant: 120, fast: 180, base: 240 } as const;\nexport const ms = (token: keyof typeof MOTION) => (reduceMotion() ? 0 : MOTION[token]);\nexport const rise = () => createMotion({ enter: "fadeInUp", duration: 777_000 });\n']);
  mkdirSync(path.join(box, "src/parts"), { recursive: true });
  for (const [name, text] of files) writeFileSync(path.join(box, name), text);
  const names = files.map(([name]) => name);
  const facts = await scanner.look(box, names);
  assert.ok(facts.ok, facts.code);
  const project = { files: names, large: [], outside: [], entry: "src/App.tsx", aliases: [], tokens: [], design: {} };
  const { findings } = audit({ project, facts: facts.value, repeats: [], rules, room: 328 });
  assert.deepEqual(findings.filter(({ rule, file }) => rule === "unread_file" || (file === "src/motion.ts" && OURS.includes(rule))), [], "where times get their names they are numbers");
  return Map.groupBy ? Map.groupBy(findings, ({ file }) => file) : findings.reduce((all, item) => all.set(item.file, [...(all.get(item.file) ?? []), item]), new Map());
}

for (const [at, [name, [, finds]]] of Object.entries(CASES).entries()) {
  test(`motion: ${name}`, async (t) => {
    if (!scanner.capabilities().look) return t.skip("no build of the reader for this machine");
    found ??= read();
    const own = ((await found).get(`src/parts/case${at}.tsx`) ?? []).filter(({ rule }) => OURS.includes(rule));
    assert.deepEqual(own.map(({ rule, line, detail }) => `${rule} ${line}: ${detail}`).sort(), [...finds].sort());
  });
}

test("an app that has no motion file has no time by name but none at all", async (t) => {
  if (!scanner.capabilities().look) return t.skip("no build of the reader for this machine");
  const root = path.join(box, "bare");
  mkdirSync(path.join(root, "src"), { recursive: true });
  writeFileSync(path.join(root, "src/a.tsx"), `${draw("transition-opacity duration-0 hover:duration-240")}\n`);
  const facts = await scanner.look(root, ["src/a.tsx"]);
  const { findings } = audit({ project: { files: ["src/a.tsx"], large: [], outside: [], entry: "App.tsx", aliases: [], tokens: [], design: {} }, facts: facts.value, repeats: [], rules });
  assert.deepEqual(findings.filter(({ rule }) => OURS.includes(rule)).map(({ rule, detail }) => `${rule}: ${detail}`), ["raw_duration: hover:duration-240"]);
});

test("the kit keeps to all of it", async (t) => {
  if (!scanner.capabilities().look) return t.skip("no build of the reader for this machine");
  const kit = new URL("../../skills/nsh-app/assets/ui/", import.meta.url);
  const names = readdirSync(kit).filter((name) => /\.tsx?$/.test(name));
  const root = path.join(box, "kit");
  mkdirSync(path.join(root, "src/ui"), { recursive: true });
  for (const name of names) writeFileSync(path.join(root, "src/ui", name), readFileSync(new URL(name, kit)));
  const files = names.map((name) => `src/ui/${name}`);
  const facts = await scanner.look(root, files);
  const { findings } = audit({ project: { files, large: [], outside: [], entry: "App.tsx", aliases: [], tokens: [], design: {} }, facts: facts.value, repeats: [], rules });
  assert.deepEqual(findings.filter(({ rule }) => OURS.includes(rule)).map(({ rule, file, line, detail }) => `${rule} ${file}:${line} ${detail}`), []);
});

test("a long line that looks like the beginning of many comments is read in no time", () => {
  const long = `"${"/*a".repeat(80_000)}"`;
  const text = `const posts = resource(${long});\n// posts.error()\nposts();`;
  const look = { texts: [], notes: [{ text: "// posts.error()", line: 2, at: text.indexOf("// posts"), lastLine: 2 }], loads: [{ name: "posts", call: "resource", line: 1 }], tags: [] };
  const facts = { text, look, imported: {}, parts: [] };
  const from = performance.now();
  const found = motionFindings({ files: new Map([["a.tsx", facts]]) }, "a.tsx", { times: new Set(), room: 328, platform: "nsh" });
  assert.deepEqual([found.map(({ detail }) => detail), performance.now() - from < 500], [["nothing says that posts is still loading or could not be loaded"], true]);
});
