import assert from "node:assert/strict";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";
import { createAstGrep } from "../../skills/nsh-app/scripts/adapters/ast-grep/index.mjs";
import { createLocalApp } from "../../skills/nsh-app/scripts/adapters/local-app/index.mjs";
import { keyOf } from "../../skills/nsh-app/scripts/hook-composition.mjs";
import { HEADINGS, stage } from "../../skills/nsh-app/scripts/core/stage.mjs";
import { toolchainFor } from "../../skills/nsh-app/scripts/core/record.mjs";
import { auditStep, noteCheck } from "../../skills/nsh-app/scripts/core/verify.mjs";
import { createWorld } from "../fakes/world.mjs";

/** The rules about a layout, its leading buttons and its typeface, on small apps that the real tools read. */

const data = (name) => JSON.parse(readFileSync(new URL(`../../skills/nsh-app/data/${name}.json`, import.meta.url), "utf8"));
const KIT = fileURLToPath(new URL("../../skills/nsh-app/assets/ui", import.meta.url));
const directory = path.join(tmpdir(), "nsh-skills-test-tools");
const scanner = createAstGrep({ directory, workDir: directory, pin: data("tools").scanner, log: { write: console.error } });
const apps = createLocalApp();
const skip = !scanner.capabilities().look && "no build of the reader for this machine";
const HOME = "src/screens/home/Home.tsx";
let box;
let made = 0;

before(() => {
  box = realpathSync(mkdtempSync(path.join(tmpdir(), "nsh layout ")));
});
after(() => rmSync(box, { recursive: true, force: true }));

function appWith(files) {
  const root = path.join(box, `app ${(made += 1)}`);
  const app = {
    root,
    put(all) {
      for (const [name, text] of Object.entries(all)) {
        const file = path.join(root, name);
        if (text === null) {
          rmSync(file);
          continue;
        }
        mkdirSync(path.dirname(file), { recursive: true });
        writeFileSync(file, text);
      }
    },
    deps: { ...createWorld().deps, apps, scanner, auditRules: data("audit"), kit: { ...data("kit"), text: () => "" }, keyOf, repeats: { capabilities: () => ({ repeats: false }) } },
    async finds(...rules) {
      const { findings } = await auditStep(app.deps, root, { phase: "after", note: null });
      return findings.filter(({ rule }) => rules.includes(rule)).map(({ rule, file, line, text }) => [rule, `${file}:${line}`, text]);
    },
    stage: (to, facts = {}) => stage(app.deps, { target: root, to, job: `job-${(made += 1)}`, ...(to === "finished" && { measured: "Normal: no frame late" }), ...facts }),
  };
  mkdirSync(path.join(root, "src/ui"), { recursive: true });
  for (const file of readdirSync(KIT).filter((name) => !name.startsWith("primitives."))) cpSync(path.join(KIT, file), path.join(root, "src/ui", file));
  cpSync(path.join(KIT, "primitives.nsh-ui.tsx"), path.join(root, "src/ui/primitives.tsx"));
  app.put({ "nsh.json": '{ "name": "a" }', "tests/app.test.tsx": 'import { test } from "nsh/test";\ntest("opens", async () => {});\n', ...files });
  return app;
}

/** As a check writes it down that has found the app clean. */
async function foundClean({ root, deps }) {
  const { key, whole } = await apps.fingerprint(root);
  const { build } = await toolchainFor(deps, keyOf(root), null);
  noteCheck(deps, keyOf(root), { build, key, whole, written: await apps.written(root), clean: true, failing: [] });
}

const screen = (body, head = "", rest = "") => `import { Animated, Scroll, View } from "nsh";
import { Body, Button, Caption, Dialog, Enter, Heading, Media, PageHeader, Section } from "../../ui";
import { Badge, Card, Table } from "acme-ui";
${head}
export function Home(props: { rows: string[]; open: boolean }) {
${body}
}
${rest}`;
const drawn = (jsx, head, rest) => screen(`  return (\n    <View class="flex-1 gap-4 p-6">\n${jsx}\n    </View>\n  );`, head, rest);

const DRAFT = { "design.json": '{ "layout": "draft", "theme": null }' };
const LAYOUT = '      <PageHeader title="Orders" actions={<Button>New</Button>} />\n      <Section title="Today"><Table /></Section>\n      <Section title="Later"><Body>Nothing</Body></Section>';

test("what a theme does to a screen does not count as another layout, and what stands elsewhere does", { skip }, async () => {
  const app = appWith({ ...DRAFT, [HOME]: drawn(LAYOUT) });
  assert.equal((await app.stage("approved", { said: "ok" })).code, "approved");
  const moved = async (files, expected, why) => {
    app.put(files);
    assert.deepEqual((await app.finds("layout_moved")).map(([, at]) => at), expected, why);
  };
  const same = {
    "other classes and words": drawn(LAYOUT.replace("Orders", "All orders").replace("<Section title", '<Section variant="soft" title')).replace("gap-4 p-6", "gap-8 rounded-3xl bg-card"),
    "another box, and one more around": drawn(`<Animated.View><Scroll>${LAYOUT}</Scroll></Animated.View>`),
    "the same boxes by other names": drawn(`<Box>${LAYOUT}</Box>`, 'import { View as Box } from "nsh";'),
    "a picture by another name": drawn(`<Photo source="a.png" />${LAYOUT}`, 'import { Media as Photo } from "../../ui";'),
    "a picture of the platform's": drawn(`<Picture source="a.png" />${LAYOUT}`, 'import * as Nsh from "nsh";').replaceAll("<Picture", "<Nsh.Image"),
    "something comes in": drawn(LAYOUT.replace("<Table />", "<Enter><Table /></Enter>")),
    "a picture": drawn(`<Media source="a.png"><Caption>none</Caption></Media>${LAYOUT}`),
    "a part of it with a name of its own": drawn(LAYOUT.replace('<Section title="Today"><Table /></Section>', "<Today />"), "", 'function Today() {\n  return <Section title="Today"><Table /></Section>;\n}\n'),
  };
  for (const [why, text] of Object.entries(same)) await moved({ [HOME]: text }, [], why);
  const Today = 'import { Section } from "../../ui";\nimport { Table } from "acme-ui";\nexport function Today() {\n  return <Section title="Today"><Table /></Section>;\n}\n';
  await moved({ "src/screens/home/ATable.tsx": Today, [HOME]: drawn(LAYOUT.replace('<Section title="Today"><Table /></Section>', "<Part />"), 'import { Today as Part } from "./ATable";') }, [], "in a file of its own");
  await moved({ "src/screens/home/ATable.tsx": `${Today.replace("export function", "function")}export default Today;\n`, [HOME]: drawn(LAYOUT.replace('<Section title="Today"><Table /></Section>', "<Part />"), 'import Part from "./ATable";') }, [], "as the default of its file");
  await moved({ "src/screens/home/ATable.tsx": `import { memo } from "nsh";\n${Today.replace("export function", "function")}export default memo(Today);\n` }, [], "wrapped where it is given out");
  await moved({ "src/screens/home/ATable.tsx": null, [HOME]: drawn(LAYOUT), "src/ui/layout.tsx": readFileSync(path.join(KIT, "layout.tsx"), "utf8").replace("<Heading>", "<Heading><Caption>x</Caption>") }, [], "a shared block");

  await moved({ [HOME]: drawn(`<Stack />${LAYOUT}`, 'import { Card as Stack } from "acme-ui";') }, [`${HOME}:1`], "what is no box, by another name");
  await moved({ "src/ui/box.ts": 'export { View as Box } from "nsh";\n', [HOME]: drawn(`<Box>${LAYOUT}</Box>`, 'import { Box } from "../../ui/box";') }, [], "a box that the shared folder gives out under another name");
  const Files = 'import { Button } from "./primitives";\nexport function Media() {\n  return <Button>Attach</Button>;\n}\n';
  await moved({ "src/ui/box.ts": null, "src/ui/files.tsx": Files, [HOME]: drawn(`<Media />${LAYOUT}`, 'import { Media as Files } from "../../ui/files";').replace("<Media />", "<Files />") }, [`${HOME}:1`], "what the app has made itself is no picture, whatever it is called");
  await moved({ "src/ui/files.tsx": null, [HOME]: drawn(`<Image />${LAYOUT}`, "", 'function Image() {\n  return <Button>Attach</Button>;\n}\n') }, [`${HOME}:1`], "nor is what this file has made");
  await moved({ [HOME]: `// nsh-app: allow layout_moved because the person has seen it\n${drawn(LAYOUT.replace("<Table />", ""))}` }, [`${HOME}:1`], "a line in the file is no yes");
  assert.equal((await app.finds("exception_without_reason")).length, 1);
  await moved({ [HOME]: drawn(LAYOUT.split("\n").reverse().join("\n")) }, [`${HOME}:1`], "the other way round");
  await moved({ [HOME]: drawn(LAYOUT.replace("<Table />", "")) }, [`${HOME}:1`], "something is missing");
  await moved({ [HOME]: drawn(LAYOUT.replace("<Table /></Section>", "</Section><Table />")) }, [`${HOME}:1`], "beside it and not in it");
  await moved({ [HOME]: `${drawn(LAYOUT.replace("<Table />", ""))}\nconst x = \n` }, [], "what cannot be read is not said to have moved");
  assert.deepEqual((await app.finds("unread_file")).map(([, at]) => at), [`${HOME}:1`], "it is told as that");
  await moved({ [HOME]: drawn(LAYOUT), "src/screens/about/About.tsx": drawn("<Body>x</Body>") }, ["src/screens/about/About.tsx:1"], "one more screen");
  await moved({ "src/screens/about/About.tsx": null, "App.tsx": 'import { SplitView } from "nsh/base";\nexport const App = () => <SplitView />;\n' }, ["App.tsx:1"], "the frame around all screens");
  app.put({ "App.tsx": null });
  assert.equal((await app.stage("themed", { theme: "coral" })).code, "themed");
  await moved({ [HOME]: drawn("<Body>x</Body>") }, [], "later the app goes its own way");
});

test("pictures that were there at the yes may go, and what a file calls one of its own may not", { skip }, async () => {
  const own = "function Image() {\n  return <Button>Attach</Button>;\n}\n";
  const app = appWith({ ...DRAFT, [HOME]: drawn(`<Media source="a.png" />${LAYOUT}<Image />`, "", own) });
  assert.equal((await app.stage("approved", { said: "ok" })).code, "approved");
  app.put({ [HOME]: drawn(`${LAYOUT}<Image />`, "", own) });
  assert.deepEqual(await app.finds("layout_moved"), []);
  app.put({ [HOME]: drawn(`<Image />${LAYOUT}`, "", own) });
  assert.equal((await app.finds("layout_moved")).length, 1);
});

test("one of the app's own that nobody can follow to where it is made counts all the same", { skip }, async () => {
  const Files = 'import { Button } from "./primitives";\nexport function Image() {\n  return <Button>Attach</Button>;\n}\n';
  const wrapped = "const Image = memo(AttachButton);\n";
  for (const [with_, without, head, rest] of [["<Files.Image />", "", 'import { Files } from "../../ui/all";', ""], ["<Image />", "", 'import { AttachButton, memo } from "acme-ui";', wrapped]]) {
    const app = appWith({ ...DRAFT, "src/ui/files.tsx": Files, "src/ui/all.ts": 'export * as Files from "./files";\n', [HOME]: drawn(`${LAYOUT}${with_}`, head, rest) });
    assert.equal((await app.stage("approved", { said: "ok" })).code, "approved");
    app.put({ [HOME]: drawn(`${LAYOUT}${without}`, head, rest) });
    assert.equal((await app.finds("layout_moved")).length, 1, with_);
  }
});

test("an app without a folder for its screens has one in each file, and one that draws itself comes to an end", { skip }, async () => {
  const app = appWith({ ...DRAFT, "App.tsx": 'import { Section } from "./src/ui";\nimport { Tree } from "./Tree";\nexport const App = () => <Section title="a"><Tree /></Section>;\n', "Tree.tsx": 'import { Body } from "./src/ui";\nexport function Tree() {\n  return <><Body>x</Body><Tree /></>;\n}\n' });
  assert.deepEqual((await app.stage("approved", { said: "ok" })).screens, ["App.tsx", "Tree.tsx"]);
  assert.equal((await app.stage("themed", { theme: "none" })).code, "themed");
  assert.equal((await appWith({ ...DRAFT }).stage("approved", { said: "ok" })).code, "no_screens");
  const odd = appWith({ ...DRAFT, [HOME]: "export function Home() {\n  return <View>;\n}\nconst x = \n" });
  assert.deepEqual((await odd.stage("approved", { said: "ok" })).files, [HOME]);
});

test("a theme that comes before the yes is told, and one that was there before is not", { skip }, async () => {
  const COLOURS = '{\n  "name": "a",\n  "theme": {\n    "cssVars": {\n      "theme": { "radius": "1rem" },\n      "light": { "primary": "#0055aa" },\n      "dark": { "primary": "#88bbff" }\n    }\n  }\n}\n';
  const early = async (files) => (await appWith({ "nsh.json": COLOURS, [HOME]: drawn(LAYOUT), ...files }).finds("theme_too_early")).map(([, at]) => at);
  assert.deepEqual(await early(DRAFT), ["nsh.json:6"]);
  assert.deepEqual(await early({ ...DRAFT, "nsh.json": COLOURS.replace(/"(light|dark)": [^\n]*\n/g, "").replace('"1rem" },', '"1rem" }') }), [], "a corner is no colour");
  assert.deepEqual(await early({ ...DRAFT, "nsh.json": COLOURS.replace("#0055aa", "#52525b").replace("#88bbff", "#a1a1aa") }), [], "a name that a library needs has a grey until then");
  assert.deepEqual(await early({}), [], "an app like any other");
  assert.deepEqual(await early({ "design.json": '{ "layout": "draft", "approved": "2026-01-01", "theme": null }' }), [], "the layout is gone through once more");
  assert.deepEqual(await early({ "design.json": '{ "layout": "draft", "theme": null, "began_with_theme": true }' }), []);
});

const LEADS = '<Button variant="primary">Go</Button>';
const LEADING = {
  "one of a screen and one of a section": [`${LEADS}<Section title="a">${LEADS}</Section>`, 0],
  "two of a screen, wherever they lie": [`<View>${LEADS}</View><View><View>${LEADS}</View></View>`, 1],
  "three": [`${LEADS}${LEADS}${LEADS}`, 2],
  "one says nothing of itself and is the kit's": [`<Button>One</Button>${LEADS}`, 1],
  "the other one follows": ['<Button>One</Button><Button variant="secondary">Two</Button><Button variant={"ghost"}>Three</Button>', 0],
  "nobody knows which one it is": [`${LEADS}<Button variant={props.open ? "primary" : "ghost"}>Go</Button>`, 0],
  "one that is worked out from a word": [`${LEADS}<Button variant={"primary" === props.kind ? "secondary" : "ghost"}>Go</Button>`, 0],
  "one written out in every way there is": [`${LEADS}<Button variant={ 'primary' /* the main one */ }>Go</Button>`, 1],
  "with a word about it before": [`${LEADS}<Button variant={/* the main one */ "primary"}>Go</Button>`, 1],
  "worked out between two such words": [`${LEADS}<Button variant={"primary" /* or */ === props.kind ? "secondary" : "ghost" /* else */}>Go</Button>`, 0],
  "two conditions beside each other": [`<If when={props.open}>${LEADS}</If><If when={!props.open}>${LEADS}</If>`, 0],
  "the two sides of one": [`<If when={props.open} else={${LEADS}}>${LEADS}</If>`, 0],
  "one always there, and one now and then": [`${LEADS}<If when={props.open}>${LEADS}</If>`, 1],
  "both under the same condition": [`<If when={props.open}><View>${LEADS}</View>${LEADS}</If>`, 1],
  "either this or that": [`{props.open ? ${LEADS} : <View>${LEADS}</View>}`, 0],
  "this and perhaps that": [`{props.open && ${LEADS}}${LEADS}`, 1],
  "one in each row": [`<Each of={props.rows}>{() => ${LEADS}}</Each>`, 0],
  "one above rows that each have one": [`${LEADS}<Each of={props.rows}>{() => ${LEADS}}</Each>`, 1],
  "a card for each": [`<Card>${LEADS}</Card><Card>${LEADS}</Card>`, 0],
  "two rows of one card": [`<Card><View>${LEADS}</View><View>${LEADS}</View></Card>`, 1],
  "a card by another name": [`<OrderCard>${LEADS}</OrderCard>${LEADS}`, 0],
  "a dialog over the screen": [`${LEADS}<Dialog open title="a">${LEADS}</Dialog>`, 0],
  "what an attribute holds belongs to its area": [`<PageHeader title="a" actions={<>${LEADS}${LEADS}</>} />`, 1],
};
for (const [name, [jsx, count]] of Object.entries(LEADING)) {
  test(`leading buttons: ${name}`, { skip }, async () => {
    const found = await appWith({ [HOME]: drawn(jsx, 'import { OrderCard } from "../../ui/cards";') }).finds("two_leading");
    assert.equal(found.length, count, JSON.stringify(found));
  });
}

test("leading buttons: a function that is over is another case, and so is another component", { skip }, async () => {
  const early = screen(`  if (props.open) return ${LEADS};\n  if (props.rows.length === 0) {\n    return (\n      <View>${LEADS}</View>\n    );\n  }\n  return <View>${LEADS}</View>;`);
  const switched = screen(`  switch (props.rows[0]) {\n    case "a":\n      return ${LEADS};\n    default:\n      return ${LEADS};\n  }`);
  const apart = drawn(LEADS, "", `function Empty() {\n  return <View>${LEADS}</View>;\n}\n`);
  const noted = screen(`  if (props.open) {\n    return ${LEADS};\n    // The rest waits.\n  }\n  return <View>${LEADS}</View>;`);
  const otherwise = screen(`  if (props.open) {\n    console.log(1);\n  } else {\n    return ${LEADS};\n  }\n  return <View>${LEADS}</View>;`);
  const short = screen(`  if (props.open) console.log(1);\n  else return ${LEADS};\n  return <View>${LEADS}</View>;`);
  for (const text of [early, switched, apart, noted, otherwise, short]) assert.deepEqual(await appWith({ [HOME]: text }).finds("two_leading"), []);
  const kept = screen(`  let extra = null;\n  if (props.open) {\n    extra = ${LEADS};\n  }\n  return <View>{extra}${LEADS}</View>;`);
  assert.equal((await appWith({ [HOME]: kept }).finds("two_leading")).length, 1, "this one goes on");
  const keptElse = screen(`  let extra = null;\n  if (props.open) {\n    console.log(1);\n  } else {\n    extra = ${LEADS};\n  }\n  return <View>{extra}${LEADS}</View>;`);
  assert.equal((await appWith({ [HOME]: keptElse }).finds("two_leading")).length, 1, "and so does this one");
});

test("leading buttons: one that the app has made counts only where it says so, and a reason is taken", { skip }, async () => {
  const own = { "src/ui/index.ts": 'export { Button } from "./own";\n', "src/ui/own.tsx": 'import { View } from "nsh";\nexport const Button = () => <View />;\n' };
  assert.equal((await appWith({ ...own, [HOME]: drawn("<Button>a</Button><Button>b</Button>") }).finds("two_leading")).length, 0);
  assert.equal((await appWith({ ...own, [HOME]: drawn(`${LEADS}${LEADS}`) }).finds("two_leading")).length, 1);
  const library = drawn("<Button>a</Button><Button>b</Button>").replace("Button, Caption", "Caption").replace("{ Badge", "{ Badge, Button");
  assert.deepEqual(await appWith({ [HOME]: library }).finds("two_leading"), [["two_leading", `${HOME}:8`, "in Home"]]);
  const base = library.replace("Badge, Button", "Badge").replace("import { Animated", 'import { Button } from "nsh/base";\nimport { Animated');
  assert.deepEqual(await appWith({ [HOME]: base }).finds("two_leading"), [], "the platform's has no look at all");
  const excused = drawn(`${LEADS}\n{/* nsh-app: allow two_leading because both ends of the counter are used at once */}\n${LEADS}`);
  assert.deepEqual(await appWith({ [HOME]: excused }).finds("two_leading", "exception_without_reason"), []);
});

test("a typeface that is not the system's is told once, wherever it is named", { skip }, async () => {
  const finds = async (files) => (await appWith(files).finds("own_font", "raw_text_style")).map(([rule, at, text]) => `${rule} ${at} ${text}`);
  const manifest = '{\n  "name": "a",\n  "tailwind": {\n    "fontFamily": {\n      "display": "Pacifico",\n      "body": ["system-ui", "Inter"]\n    }\n  },\n  "theme": {\n    "cssVars": {\n      "theme": { "font-sans": "Inter, sans-serif", "font-mono": "ui-monospace", "font-weight-bold": "650", "font-style": "normal", "font-smoothing": "antialiased", "font-stretch": "condensed" },\n      "light": {},\n      "dark": { "font-sans": "\'Be Vietnam Pro\', system-ui" }\n    }\n  }\n}\n';
  assert.deepEqual(await finds({ "nsh.json": manifest }), ["own_font nsh.json:5 font-display: Pacifico", "own_font nsh.json:11 font-sans: Inter", "own_font nsh.json:13 font-sans: Be Vietnam Pro"]);
  const named = drawn('<View class="font-[Inter] font-[650] font-[system-ui]" />\n<View style={{ fontFamily: "Inter" }} />\n<View style={{ fontFamily: "ui-rounded" }} />', 'import Lexend from "../../fonts/Lexend.ttf";\nimport { registerFont } from "nsh";');
  assert.deepEqual(await finds({ [HOME]: named }), [
    `own_font ${HOME}:4 ../../fonts/Lexend.ttf`,
    `own_font ${HOME}:5 registerFont`,
    `own_font ${HOME}:9 font-[Inter]`,
    `raw_text_style ${HOME}:9 font-[650]`,
    `raw_text_style ${HOME}:9 font-[system-ui]`,
    `own_font ${HOME}:10 fontFamily: Inter`,
    `raw_text_style ${HOME}:11 fontFamily: "ui-rounded"`,
  ]);
  const later = 'import { Text } from "nsh";\nconst font = import("./a.woff2");\nexport const A = () => <Text style={{ fontFamily: "Georgia, serif" }}>x</Text>;\n';
  assert.deepEqual(await finds({ "src/ui/a.tsx": later }), ["own_font src/ui/a.tsx:2 ./a.woff2", "own_font src/ui/a.tsx:3 fontFamily: Georgia, serif"], "in a shared block as well");
  for (const family of ["system-ui", "sans-serif", "ui-sans-serif", "-apple-system", "serif", "ui-serif", "monospace", "ui-monospace", "ui-rounded", "System-UI, Inter", "var(--font-sans)"]) assert.deepEqual(await finds({ "src/ui/a.tsx": later.replace("Georgia, serif", family).replace("./a.woff2", "./a") }), [], family);
  const wanted = { "nsh.json": manifest, "design.json": '{ "own_font": "use Be Vietnam Pro, it is our brand" }' };
  assert.deepEqual(await finds(wanted), []);
  assert.deepEqual(await finds({ ...wanted, [HOME]: drawn('<View class="font-[Inter]" />') }), [`raw_text_style ${HOME}:8 font-[Inter]`], "and a screen names none all the same");
});

test("design.json that leads out of the app is not written", { skip }, async () => {
  const { symlinkSync } = await import("node:fs");
  const app = appWith({ [HOME]: drawn(LAYOUT) });
  const away = path.join(box, `away ${made}.json`);
  writeFileSync(away, DRAFT["design.json"]);
  symlinkSync(away, path.join(app.root, "design.json"));
  assert.deepEqual([(await app.stage("approved", { said: "ok" })).code, readFileSync(away, "utf8")], ["outside", DRAFT["design.json"]]);
});

test("what an app runs on is followed through every way there is to load it, and types and tests load nothing", { skip }, async () => {
  const CONTEXT = `# A\n\n${HEADINGS.map((heading) => `## ${heading}\nSomething.\n`).join("\n")}`;
  const design = { layout: "approved", approved: "2026-03-01", said: "ok", screens: {}, theme: "none" };
  const PANEL = 'import { View } from "nsh";\nexport function PerformancePanel() {\n  return <View />;\n}\n';
  const entry = (head, tag = "PerformancePanel") => `import { PerformancePanel } from "./ui/performance-panel";\nimport { Home } from "./screens/home/Home";\n${head}\nexport const App = () => <><Home rows={[]} open /><${tag} /></>;\n`;
  const app = appWith({
    "nsh.json": '{ "name": "a", "entry": "src/App.tsx" }',
    "tsconfig.json": '{ "extends": "./.nsh/tsconfig.json", "compilerOptions": { "paths": { "@/*": ["./src/*"] } } }',
    "product.md": CONTEXT,
    "design.json": JSON.stringify(design),
    [HOME]: drawn(LAYOUT),
    "src/App.tsx": entry(""),
    "src/ui/performance-panel.tsx": PANEL,
    "src/data/index.ts": "export const goods = async () => [];\n",
    "src/data/examples.ts": "export type Good = { name: string };\nexport const GOODS: Good[] = [];\n",
    "src/data/examples.json": "[]",
    "tests/app.test.tsx": 'import { test } from "nsh/test";\nimport { GOODS } from "../src/data/examples";\ntest("opens", async () => void GOODS);\n',
  });
  const ends = async (files) => {
    app.put({ ...files, "design.json": JSON.stringify(design) });
    await foundClean(app);
    const { code, files: named } = await app.stage("finished");
    return [code, ...(named ?? [])];
  };
  const EXAMPLE = ["example_data", "src/data/examples.ts"];
  for (const [index, expected] of Object.entries({
    'import { GOODS } from "./examples";\nexport const goods = async () => GOODS;\n': EXAMPLE,
    'export * from "./examples";\n': EXAMPLE,
    'export { GOODS as goods } from "./examples";\n': EXAMPLE,
    'import "./examples";\nexport const goods = 1;\n': EXAMPLE,
    'export const goods = async () => (await import("./examples")).GOODS;\n': EXAMPLE,
    'import { GOODS } from "@/data/examples";\nexport const goods = GOODS;\n': EXAMPLE,
    'import goods from "./examples.json";\nexport { goods };\n': ["example_data", "src/data/examples.json"],
    'import type { Good } from "./examples";\nexport const goods = async (): Promise<Good[]> => [];\n': ["finished"],
    'export type { Good } from "./examples";\nexport const goods = async () => [];\n': ["finished"],
    'export const goods = async () => "./examples";\n': ["finished"],
  })) assert.deepEqual(await ends({ "src/App.tsx": entry('import { goods } from "./data";\nvoid goods;'), "src/data/index.ts": index }), expected, index);
  app.put({ "src/data/index.ts": "export const goods = async () => [];\n" });
  assert.deepEqual(await ends({ "src/App.tsx": entry("", "View").replace("import { Performance", 'import { View } from "nsh";\nimport { Performance') }), ["no_panel"], "asked for and not drawn");
  assert.deepEqual(await ends({ "src/App.tsx": entry("", "Figures").replace("{ PerformancePanel }", "{ PerformancePanel as Figures }") }), ["finished"]);
  assert.deepEqual(await ends({ "src/App.tsx": entry("", "Panels.PerformancePanel").replace("{ PerformancePanel }", "* as Panels") }), ["finished"]);
  assert.deepEqual(await ends({ "src/App.tsx": entry("").replace("<PerformancePanel />", "{/* <PerformancePanel /> */}") }), ["no_panel"], "taken out for a while");
  // By the name it is given on the way, however often that changes.
  const listed = (head) => entry("", "Metrics").replace('import { PerformancePanel } from "./ui/performance-panel";', head);
  const inside = 'import { View } from "nsh";\n';
  app.put({ "src/ui/shown.ts": 'export { PerformancePanel as Metrics, Other as Rest } from "./performance-panel";\n', "src/ui/shown-as.ts": 'export * as Panels from "./shown";\n' });
  for (const [panel, list, head, tag] of [
    [PANEL, 'export { PerformancePanel as Metrics } from "./performance-panel";\n', 'import { Metrics } from "./ui/list";'],
    [PANEL, 'export { PerformancePanel as Shown } from "./performance-panel";\n', 'import { Shown as Metrics } from "./ui/list";'],
    [`${inside}export default function PerformancePanel() {\n  return <View />;\n}\n`, 'export { default as Metrics } from "./performance-panel";\n', 'import { Metrics } from "./ui/list";'],
    [PANEL, 'export * as Panels from "./performance-panel";\n', 'import { Panels } from "./ui/list";', "Panels.PerformancePanel"],
    [PANEL, 'import { PerformancePanel as Shown } from "./performance-panel";\nexport default Shown;\n', 'import Metrics from "./ui/list";'],
    [PANEL, 'import { Metrics as Shown } from "./shown";\nexport { Shown };\n', 'import { Shown as Metrics } from "./ui/list";'],
    [PANEL, 'export * as Panels from "./shown";\n', 'import { Panels } from "./ui/list";', "Panels.Metrics"],
    [PANEL, 'export * from "./shown";\n', 'import * as Panels from "./ui/list";', "Panels.Metrics"],
    [PANEL, 'export * as All from "./shown-as";\n', 'import { All } from "./ui/list";', "All.Panels.Metrics"],
    [`${inside}function PerformancePanel() {\n  return <View />;\n}\nexport default PerformancePanel;\n`, 'export { default } from "./performance-panel";\n', 'import Metrics from "./ui/list";'],
  ]) assert.deepEqual(await ends({ "src/ui/performance-panel.tsx": panel, "src/ui/list.ts": list, "src/App.tsx": tag ? listed(head).replace("<Metrics />", `<${tag} />`) : listed(head) }), ["finished"], `${list}${head}`);
  const other = { "src/ui/performance-panel.tsx": `${PANEL}export const Other = () => <View />;\n`, "src/ui/list.ts": 'export { Other as PerformancePanel } from "./performance-panel";\n', "src/App.tsx": entry("").replace("./ui/performance-panel", "./ui/list") };
  assert.deepEqual(await ends(other), ["no_panel"], "another one under its name");
  const beside = { ...other, "src/ui/list.ts": 'export * as Panels from "./shown";\n', "src/App.tsx": entry("", "Panels.Rest").replace('import { PerformancePanel } from "./ui/performance-panel";', 'import { Panels } from "./ui/list";') };
  assert.deepEqual(await ends(beside), ["no_panel"], "what lies beside it");
  app.put({ "src/ui/performance-panel.tsx": PANEL, "src/ui/list.ts": null, "src/ui/shown.ts": null, "src/ui/shown-as.ts": null });
  app.put({ "src/App.tsx": entry(""), "design.json": JSON.stringify(design) });
  app.put({ "src/data/index.ts": "export const goods = async () => [1];\n" });
  assert.deepEqual((await app.stage("finished")).code, "not_checked", "saved since the check");
  app.put({ "node_modules/a/index.js": "1" });
  assert.deepEqual(await ends({}), ["finished"]);
  // A picture says nothing of the app's code, and is a part of it all the same.
  assert.deepEqual(await ends({ "src/assets/logo.png": "1", "src/App.tsx": entry('import logo from "./assets/logo.png";\nvoid logo;') }), ["finished"]);
  app.put({ "design.json": JSON.stringify(design), "src/assets/logo.png": null });
  assert.deepEqual((await app.stage("finished")).code, "not_checked", "gone since the check, and still asked for");
  assert.deepEqual(await ends({ "src/App.tsx": entry("") }), ["finished"]);
  app.put({ "design.json": JSON.stringify(design), "node_modules/a/index.js": "of another version" });
  assert.deepEqual((await app.stage("finished")).code, "not_checked", "with another library than the one it was checked with");
  assert.deepEqual(await ends({ "tests/app.test.tsx": null }), ["no_tests"]);
});

test("a screen that is loaded later is read like any other, on every step of a new app, and what nobody can tell is not", { skip }, async () => {
  const CONTEXT = `# A\n\n${HEADINGS.map((heading) => `## ${heading}\nSomething.\n`).join("\n")}`;
  const PANEL = 'import { View } from "nsh";\nexport function PerformancePanel() {\n  return <View />;\n}\n';
  const entry = (what) => `import { PerformancePanel } from "./ui/performance-panel";\nconst home = () => import(${what});\nexport const App = () => <PerformancePanel onOpen={home} />;\n`;
  const app = appWith({
    ...DRAFT,
    "nsh.json": '{ "name": "a", "entry": "src/App.tsx" }',
    "product.md": CONTEXT,
    "src/App.tsx": entry('"./screens/home/Home"'),
    "src/ui/performance-panel.tsx": PANEL,
    [HOME]: drawn(LAYOUT),
  });
  assert.deepEqual(await app.finds("unread_file"), []);
  const yes = await app.stage("approved", { said: "ok" });
  assert.deepEqual([yes.code, yes.screens], ["approved", ["src/App.tsx", "src/screens/home"]]);
  assert.equal((await app.stage("themed", { theme: "none" })).code, "themed");
  const checked = () => foundClean(app);
  // Beside the folder of the entry, where only this leads to.
  app.put({ "src/App.tsx": entry('"../data/load"'), "data/load.ts": 'import { ROWS } from "./examples";\nexport const load = async () => ROWS;\n', "data/examples.ts": "export const ROWS = [];\n" });
  await checked();
  const told = await app.stage("finished");
  assert.deepEqual([told.code, told.files], ["example_data", ["data/examples.ts"]]);
  app.put({ "data/load.ts": "export const load = async () => [];\n" });
  await checked();
  assert.equal((await app.stage("finished")).code, "finished");
  // Fetched ahead, in a line of its own.
  app.put({ "src/App.tsx": `${entry('"../data/load"')}import("./screens/home/Home").then(() => {});\n` });
  assert.deepEqual(await app.finds("unread_file"), []);
  await checked();
  assert.equal((await app.stage("finished")).code, "finished");
  for (const what of ["`./screens/${name}`", "name", '"./screens/" + name']) {
    app.put({ "src/App.tsx": entry(what) });
    assert.deepEqual((await app.finds("unread_file")).map(([, at]) => at), ["src/App.tsx:1"], what);
  }
});
