import assert from "node:assert/strict";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";
import { createAstGrep, factsOf } from "../../skills/nsh-app/scripts/adapters/ast-grep/index.mjs";
import { createJscpd } from "../../skills/nsh-app/scripts/adapters/jscpd/index.mjs";
import { createLocalApp } from "../../skills/nsh-app/scripts/adapters/local-app/index.mjs";
import { audit, layoutOf, readOwn, repeatable } from "../../skills/nsh-app/scripts/core/audit.mjs";
import { addKit } from "../../skills/nsh-app/scripts/core/kit.mjs";
import { createWorld } from "../fakes/world.mjs";

/** The audit of whole small apps, read by the real tools. */

const data = (name) => JSON.parse(readFileSync(new URL(`../../skills/nsh-app/data/${name}.json`, import.meta.url), "utf8"));
const KIT = fileURLToPath(new URL("../../skills/nsh-app/assets/ui", import.meta.url));
const rules = data("audit");
const directory = path.join(tmpdir(), "nsh-skills-test-tools");
const log = { write: console.error };
const scanner = createAstGrep({ directory, workDir: directory, pin: data("tools").scanner, log });
const repeats = createJscpd({ directory, workDir: directory, pin: data("tools").repeats, log });
const apps = createLocalApp();

const HOME = "src/screens/home/Home.tsx";
const UI = { "src/ui/index.ts": 'export { Button } from "acme-ui";\nexport * from "./text";\n', "src/ui/text.tsx": 'import { Text } from "nsh";\nexport const Title = (p: { children: string }) => <Text class="text-lg font-bold">{p.children}</Text>;\n' };
const home = (head, body, rest = "") => ({ ...UI, [HOME]: `import { View } from "nsh";\n${head}\nexport function Home() {\n  return (\n    <View class="gap-2 p-4">\n${body}\n    </View>\n  );\n}\n${rest}` });
const BLOCK = (title, list) => `import { View } from "nsh";
export function Screen(props: { rows: string[] }) {
  return (
    <View class="flex-1 gap-4 p-6">
      <View class="gap-2 rounded-lg border border-border bg-card p-4">
        <View class="flex-row items-center justify-between">
          <Heading>${title}</Heading>
          <Action variant="primary" onPress={() => ${list}.open()}>Add to ${title}</Action>
        </View>
        <Hint>All of ${title}</Hint>
        <Each of={props.rows}>{(${list}) => <Row label={${list}().name} hint={${list}().note} />}</Each>
      </View>
    </View>
  );
}
`;

/** `finds`: every finding, as "rule file:line". Nothing else may be found. */
const CASES = {
  "a screen put together from shared blocks": {
    files: home('import { Button, Title } from "../../ui";', '      <Title>Home</Title>\n      <Button onPress={() => {}}>Go</Button>'),
    finds: [],
  },
  "a library used directly": { files: home('import { Button } from "acme-ui";', "      <Button>Go</Button>"), finds: [`library_in_screen ${HOME}:6`] },
  "a whole library under one name": { files: home('import * as Kit from "acme-ui";', "      <Kit.Button>Go</Kit.Button>"), finds: [`library_in_screen ${HOME}:6`] },
  "shared blocks under one name": { files: home('import * as Kit from "../../ui";', "      <Kit.Button>Go</Kit.Button>"), finds: [] },
  "a library's function, where the app draws with that library": {
    files: { ...home('import { toast } from "acme-ui";', "      <View />", "export const go = () => toast(1);"), "src/screens/away/Away.tsx": 'import { Button } from "acme-ui";\nexport const Away = () => <Button />;\n' },
    finds: ["library_in_screen src/screens/away/Away.tsx:2", `library_in_screen ${HOME}:1`],
  },
  "a file beside the usual places that a screen draws with": {
    files: {
      "nsh.json": '{ "name": "a", "entry": "app/Main.tsx" }',
      "app/Main.tsx": 'import { Home } from "./screens/Home";\nexport const Main = () => <Home />;\n',
      "app/screens/Home.tsx": 'import { Row } from "../../shared/rows";\nexport const Home = () => <Row />;\n',
      "shared/rows.ts": 'export { Row } from "./row";\n',
      "shared/row.tsx": 'import { View } from "nsh";\nexport const Row = () => <View style={{ color: "#ff0000" }} />;\n',
      "site/page.tsx": 'import { View } from "nsh";\nexport const Page = () => <View style={{ color: "#00ff00" }} />;\n',
    },
    finds: ["component_outside_ui app/screens/Home.tsx:2", "raw_color shared/row.tsx:2"],
  },
  "the same frame in code that is no part of the app": {
    repeats: true,
    files: {
      "nsh.json": '{ "name": "a", "entry": "app/Main.tsx" }',
      "app/Main.tsx": 'import { Screen } from "./screens/Home";\nexport const Main = () => <Screen rows={[]} />;\n',
      "app/screens/Home.tsx": BLOCK("Orders", "orders"),
      "site/page.tsx": BLOCK("Orders", "orders"),
    },
    finds: [],
  },
  "screens beside the entry and at the top": {
    files: {
      "nsh.json": '{ "name": "a", "entry": "app/Main.tsx" }',
      "app/Main.tsx": 'import { Home } from "./screens/Home";\nexport const Main = () => <Home />;\n',
      "app/screens/Home.tsx": 'import { View } from "nsh";\nimport { Card } from "../ui/card";\nexport const Home = () => <View class="bg-red-500"><Card /></View>;\n',
      "app/ui/card.tsx": 'import { View } from "nsh";\nexport const Card = () => <View class="p-2" />;\n',
      "src/screens/Home.tsx": 'import { View } from "nsh";\nimport { Home as Other } from "../../app/screens/Home";\nexport const Home = () => <View class="bg-red-600"><Other /></View>;\n',
    },
    finds: ["raw_color app/screens/Home.tsx:3", "raw_color src/screens/Home.tsx:3", "other_screen src/screens/Home.tsx:3"],
  },
  "a package that draws nothing": { files: home('import { parse } from "date-tools";', "      <View label={parse(1)} />"), finds: [] },
  "a library passed on by a file outside the shared folder": {
    files: { ...home('import { Button } from "../../lib/widgets";', "      <Button>Go</Button>"), "src/lib/widgets.ts": 'export { Button } from "acme-ui";\n' },
    finds: [`library_in_screen ${HOME}:6`],
  },
  "a library passed on twice, by star and under another name": {
    files: { ...home('import { Press } from "../../lib/one";', "      <Press>Go</Press>"), "src/lib/one.ts": 'export * from "./two";\n', "src/lib/two.ts": 'export { Button as Press } from "acme-ui";\n' },
    finds: [`library_in_screen ${HOME}:6`],
  },
  "a shared block passed on by another file": {
    files: { ...home('import { Button } from "../../lib/all";', "      <Button>Go</Button>"), "src/lib/all.ts": 'export * from "../ui";\n' },
    finds: [],
  },
  "the file that switches between the screens": {
    files: { ...home("", "      <View />"), "src/screens/away/Away.tsx": "export const Away = () => <Shape />;\n", "src/screens/router.tsx": 'import { Home } from "./home/Home";\nimport { Away } from "./away/Away";\nexport const Router = () => <If when={at()} fallback={<Away />}><Home /></If>;\n' },
    finds: [],
  },
  "a library behind an alias of the editor": {
    files: { ...home('import { Button } from "@/lib/widgets";', "      <Button>Go</Button>"), "src/lib/widgets.ts": 'export { Button } from "acme-ui";\n', "tsconfig.json": '{\n  // places\n  "compilerOptions": { "paths": { "@/*": ["./src/*"], }, },\n}\n' },
    finds: [`library_in_screen ${HOME}:6`],
  },
  "shared blocks behind an alias of the bundler": {
    files: { ...home('import { Button } from "#ui";', "      <Button>Go</Button>"), "nsh.json": '{ "name": "a", "resolve": { "alias": { "#ui": "./src/ui/index.ts" } } }' },
    finds: [],
  },
  "something of another screen": {
    files: { ...home('import { Card } from "../away/Card";\nimport { limit } from "../away/limits";', "      <Card size={limit} />"), "src/screens/away/Card.tsx": "export const Card = (p: { size: number }) => <Shape />;\n", "src/screens/away/limits.ts": "export const limit = 3;\n" },
    finds: [`other_screen ${HOME}:7`, `other_screen ${HOME}:1`],
  },
  "a type of another screen": { files: { ...home('import type { Size } from "../away/limits";', "      <View />", "export const size: Size = 1;"), "src/screens/away/limits.ts": "export type Size = 1;\n" }, finds: [] },
  "parts of its own": { files: { ...home('import { Card } from "./Card";', "      <Card />"), "src/screens/home/Card.tsx": "export const Card = () => <Shape />;\n" }, finds: [] },
  "a component beside the screens": { files: { ...home('import { Card } from "../../parts/Card";', "      <Card />"), "src/parts/Card.tsx": "export const Card = () => <Shape />;\n" }, finds: [`component_outside_ui ${HOME}:6`] },
  "the app's data": { files: { ...home('import { users } from "../../data/users";', "      <View label={users.length} />"), "src/data/users.ts": "export const users = [1];\n" }, finds: [] },
  "a list of the screens": { files: { ...home("", "      <View />"), "src/screens/index.ts": 'export { Home } from "./home/Home";\n', "App.tsx": 'import { mount } from "nsh";\nimport { Home } from "./src/screens";\nmount(Home);\n' }, finds: [] },
  "a shared block that reaches for the app's data": {
    files: { ...UI, "src/ui/people.tsx": 'import { users } from "../data/users";\nexport const People = () => <Row label={users[0]} />;\n', "src/data/users.ts": "export const users = [1];\n", [HOME]: "export const Home = () => <Shape />;\n" },
    finds: ["ui_knows_app src/ui/people.tsx:1"],
  },
  "a shared block that reaches for the app's data later": {
    files: { ...UI, "src/ui/people.tsx": 'export const load = () => import("../data/users");\nexport const People = () => <Row label="" />;\n', "src/data/users.ts": "export const users = [1];\n", [HOME]: "export const Home = () => <Shape />;\n" },
    finds: ["ui_knows_app src/ui/people.tsx:1"],
  },
  "a shared block that knows a type of a screen": {
    files: { ...UI, "src/ui/people.tsx": 'import type { Person } from "../screens/home/types";\nexport const People = (p: { one: Person }) => <Row label={p.one} />;\n', "src/screens/home/types.ts": "export type Person = string;\n" },
    finds: ["ui_knows_app src/ui/people.tsx:1"],
  },
  "the platform's own text and controls": {
    files: home('import { Text } from "nsh";\nimport { Input, NavStack } from "nsh/base";', "      <Text>Hi</Text>\n      <Text>Ho</Text>\n      <NavStack><Input /></NavStack>"),
    finds: [`basic_in_screen ${HOME}:7`, `basic_in_screen ${HOME}:8`, `basic_in_screen ${HOME}:9`],
  },
  "a surface made into a control": {
    files: home("", '      <View onPress={() => {}} class="p-2"><Label /></View>\n      <View role="button" />\n      <View role="list" onLayout={() => {}} />'),
    finds: [`homemade_control ${HOME}:6`, `homemade_control ${HOME}:7`],
  },
  "a surface that is a shared block": { files: { ...UI, "src/ui/index.ts": 'export { View } from "acme-ui";\n', [HOME]: 'import { View } from "../../ui";\nexport const Home = () => <View onPress={() => {}} />;\n' }, finds: [] },
  "colours written by hand": {
    files: home('const paint = { warm: "#ffaa00", cold: "rgb(0, 0, 255)" };', '      <View class="bg-[#123456] p-2" />\n      <View class="hover:bg-red-500 dark:text-white border-t-slate-200/50" />\n      <View style={{ backgroundColor: "red", color: paint.warm }} />'),
    finds: [`raw_color ${HOME}:2`, `raw_color ${HOME}:2`, `raw_color ${HOME}:6`, `raw_color ${HOME}:7`, `raw_color ${HOME}:7`, `raw_color ${HOME}:7`, `raw_color ${HOME}:8`],
  },
  "what only looks like a colour": {
    files: home("", '      <View class="bg-card text-muted-foreground border-border/50 bg-(--tint)" label="Order #1234 in red" id="#section" />\n      <View label="the leading-edge red-500 line" />'),
    finds: [],
  },
  "colours in the theme and in a shared block": {
    files: { ...home("", "      <View />"), "src/ui/theme.ts": 'export const theme = { primary: "#112233" };\n', "src/theme.ts": 'export const t = "#112233";\n', "src/ui/chip.tsx": 'import { View } from "nsh";\nexport const Chip = () => <View class="bg-black/40 bg-[#fff]" />;\n' },
    finds: ["raw_color src/ui/chip.tsx:2"],
  },
  "the size of text written by hand": {
    files: home('const big = { fontSize: 22, fontWeight: "700", lineHeight: base * 2 };', '      <View class="text-sm md:text-[13px] font-semibold leading-6 text-foreground" />'),
    finds: [`raw_text_style ${HOME}:2`, `raw_text_style ${HOME}:2`, ...Array(4).fill(`raw_text_style ${HOME}:6`)],
  },
  "classes finished while the app runs": {
    files: home("const tone = () => 1;", "      <View class={`gap-2 bg-${tone()}-500`} />\n      <View class={\"p-\" + tone()} />\n      <View class={`gap-2 ${tone() ? \"p-2\" : \"p-4\"} m-1`} />\n      <View class={tone() ? \"p-1\" : \"p-2\"} label={`a-${tone()}`} />"),
    finds: [`unreadable_class ${HOME}:6`, `unreadable_class ${HOME}:7`],
  },
  "an exception with its reason": {
    files: home("", '      {/* nsh-app: allow raw_color because the brand mark keeps its own colour */}\n      <View class="bg-[#123456]" />\n      <View class="bg-[#123457]" />\n      <View\n        // nsh-app: allow raw_color, raw_text_style because the preview shows it as printed\n        class="bg-white text-sm"\n      />\n      <View class="bg-black" />'),
    finds: [`raw_color ${HOME}:8`, `raw_color ${HOME}:13`],
  },
  "exceptions that give no reason, no rule or a wrong one": {
    files: home("", '      {/* nsh-app: allow raw_color */}\n      <View class="bg-white" />\n      {/* nsh-app: allow raw_color because x */}\n      <View class="bg-white" />\n      {/* nsh-app: allow everything because I really want to */}\n      <View class="bg-white" />\n      {/* nsh-app: allow exception_without_reason because it is in the way */}'),
    finds: [6, 8, 10, 12].map((line) => `exception_without_reason ${HOME}:${line}`).concat([7, 9, 11].map((line) => `raw_color ${HOME}:${line}`)),
  },
  "an exception for another rule": {
    files: home("", '      {/* nsh-app: allow raw_text_style because the preview shows it as printed */}\n      <View class="bg-white" />'),
    finds: [`raw_color ${HOME}:7`],
  },
  "a file that switches the reader off": { files: home("", "      {/* ast-grep-ignore */}\n      <View />"), finds: [`unread_file ${HOME}:1`] },
  "a file that switches the reader off and asks for leave to": {
    files: Object.fromEntries(Object.entries(home("", "      {/* ast-grep-ignore */}\n      <View />")).map(([name, text]) => [name, name === HOME ? `// nsh-app: allow unread_file because it loads what the person picks\n${text}` : text])),
    finds: [`unread_file ${HOME}:1`],
  },
  "an app without a shared folder or screens": {
    files: { "App.tsx": 'import { mount, View } from "nsh";\nimport { Card } from "./Card";\nimport { Button } from "acme-ui";\nmount(() => <View><Card /><Button /></View>);\n', "Card.tsx": 'import { View } from "nsh";\nexport const Card = () => <View class="p-2" />;\n' },
    finds: ["library_in_screen App.tsx:4"],
  },
  "one frame written on two screens": {
    files: { ...UI, "src/screens/users/Users.tsx": BLOCK("Users", "user"), "src/screens/files/Files.tsx": BLOCK("Files", "file") },
    repeats: true,
    finds: ["repeated_block src/screens/files/Files.tsx:2"],
  },
  "one frame on two screens, for a reason": {
    files: { ...UI, "src/screens/users/Users.tsx": BLOCK("Users", "user").replace("  return (", "  // nsh-app: allow repeated_block because the two are about to part ways\n  return ("), "src/screens/files/Files.tsx": BLOCK("Files", "file") },
    repeats: true,
    finds: [],
  },
  "a shared block copied into a screen": { files: { ...UI, "src/ui/frame.tsx": BLOCK("Users", "user"), "src/screens/files/Files.tsx": BLOCK("Files", "file") }, repeats: true, finds: ["repeated_block src/screens/files/Files.tsx:2"] },
  "two shared blocks alike": { files: { ...UI, "src/ui/one.tsx": BLOCK("Users", "user"), "src/ui/two.tsx": BLOCK("Files", "file") }, repeats: true, finds: [] },
  "two screens rightly built from the same blocks": {
    files: Object.fromEntries(
      [["general", ["Open at login", "Show in menu bar", "Keep on top"]], ["privacy", ["Share usage", "Send crashes", "Lock on sleep"]]].map(([name, labels]) => [
        `src/screens/${name}/Screen.tsx`,
        `import {\n  PageHeader,\n  Section,\n  SettingsRow,\n  Toggle,\n  Title,\n  Body,\n  Label,\n  Caption,\n  AppRoot,\n  Button,\n  Chip,\n  Menu,\n  Tabs,\n  Tab,\n  Row,\n  List,\n  Item,\n  Card,\n  Link,\n  Form,\n  Field,\n  Input,\n  Radio,\n  Check,\n  Select,\n  Option,\n  Group,\n  Panel,\n  Split,\n} from "../../ui";\nexport function Screen() {\n  return (\n    <>\n      <PageHeader title="${name}" />\n      <Section title="All of ${name}">\n${labels.map((label) => `        <SettingsRow label="${label}" control={<Toggle value={a()} onChange={setA} />} />`).join("\n")}\n      </Section>\n    </>\n  );\n}\n`,
      ]),
    ),
    repeats: true,
    finds: [],
  },
};

const slug = (name) => name.replace(/[^a-z]+/gi, "-");
let box;
let read;

before(async () => {
  box = realpathSync(mkdtempSync(path.join(tmpdir(), "nsh audit ")));
  const put = (file, text) => {
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, text);
  };
  const names = [];
  for (const [name, { files }] of Object.entries(CASES)) {
    const root = path.join(box, slug(name));
    for (const [file, text] of Object.entries({ "nsh.json": '{ "name": "a" }', ...files })) put(path.join(root, file), text);
    for (const file of (await apps.project(root)).files) names.push(`${slug(name)}/${file}`);
  }
  if (scanner.capabilities().look) read = await scanner.look(box, names);
});

after(() => rmSync(box, { recursive: true, force: true }));

async function auditOf(root, { look, withRepeats = false }) {
  const project = await apps.project(root);
  const read = await readOwn({ project, rules, look });
  assert.equal(read.ok, true, read.code);
  const facts = read.value;
  const found = withRepeats ? await repeats.repeats(root, repeatable(facts)) : { ok: true, value: [] };
  assert.equal(found.ok, true, found.code);
  return audit({ project, facts, repeats: found.value, rules });
}

for (const [name, { finds, repeats: withRepeats = false }] of Object.entries(CASES)) {
  test(`audit: ${name}`, async (t) => {
    if (!read) return t.skip("no build of the reader for this machine");
    assert.equal(read.ok, true, read.code);
    const place = `${slug(name)}/`;
    const look = async (names) => ({ ok: true, value: new Map(names.map((file) => [file, read.value.get(place + file)])) });
    const { findings } = await auditOf(path.join(box, slug(name)), { look, withRepeats });
    assert.deepEqual(findings.map(({ rule, file, line }) => `${rule} ${file}:${line}`).sort(), [...finds].sort());
  });
}

test("the kit passes its own audit, on both bases", async (t) => {
  if (!read) return t.skip("no build of the reader for this machine");
  for (const base of ["nsh-ui", "tsx-base"]) {
    const root = path.join(box, `kit ${base}`);
    mkdirSync(path.join(root, "src/ui"), { recursive: true });
    writeFileSync(path.join(root, "nsh.json"), '{ "name": "a" }');
    for (const file of readdirSync(KIT).filter((file) => !file.startsWith("primitives."))) cpSync(path.join(KIT, file), path.join(root, "src/ui", file));
    cpSync(path.join(KIT, `primitives.${base}.tsx`), path.join(root, "src/ui/primitives.tsx"));
    assert.deepEqual((await auditOf(root, { look: (names) => scanner.look(root, names), withRepeats: true })).findings, []);
  }
});

test("only the app's own files are read, layer by layer, whatever else lies in the project", async (t) => {
  if (!read) return t.skip("no build of the reader for this machine");
  const root = path.join(box, "layers");
  const put = (name, text) => {
    mkdirSync(path.dirname(path.join(root, name)), { recursive: true });
    writeFileSync(path.join(root, name), text);
  };
  const long = `export const rows = [\n${'  "x",\n'.repeat(300_000)}];\n`;
  put("nsh.json", '{ "entry": "src/App.tsx" }');
  put("src/App.tsx", 'import { one } from "../lib/one";\none();\n');
  put("lib/one.ts", 'import { two } from "./two";\nexport const one = () => two;\n');
  put("lib/two.ts", 'import { rows } from "./rows";\nimport { one } from "./one";\nexport const two = [rows, one];\n');
  put("tools/generated.ts", long);
  put("tools/script.tsx", 'export const a = <View class="text-[#ffffff]" />;\n');
  const asked = [];
  const look = (names) => {
    asked.push(names);
    return scanner.look(root, names);
  };
  assert.deepEqual((await auditOf(root, { look, withRepeats: true })).findings, []);
  assert.deepEqual(asked, [["src/App.tsx"], ["lib/one.ts"], ["lib/two.ts"]]);
  put("lib/rows.ts", long);
  asked.length = 0;
  assert.deepEqual((await auditOf(root, { look, withRepeats: true })).findings.map(({ rule, file }) => [rule, file]), [["unread_file", "lib/rows.ts"]], "one the app does build from is told of, and the rest is read all the same");
  assert.equal(asked.flat().includes("lib/rows.ts"), false);
});

test("what is only loaded later is told with its place in the text, and what cannot be known is left out", async (t) => {
  if (!scanner.capabilities().look) return t.skip("no build of the reader for this machine");
  const root = realpathSync(mkdtempSync(path.join(tmpdir(), "nsh later ")));
  try {
    const text = [
      'import { a } from "./a";',
      "const chữ = \"đèn\";",
      'type Kind = import("./types").Kind;',
      'const b = await import("../src/b");',
      "const c = () => import(/* later */ './c', { with: {} }).then((all) => all.c);",
      "const d = import(`./d`);",
      "const e = (name: string) => import(`./${name}`);",
      "const f = import(chữ);",
      'const g = `import("./g")`;',
    ].join("\n");
    writeFileSync(path.join(root, "a.test.tsx"), text);
    const { links, loads } = (await scanner.look(root, ["a.test.tsx"])).value.get("a.test.tsx");
    assert.deepEqual(loads.map(({ from }) => from), ["../src/b", "./c", "./d"]);
    for (const { from, at } of loads) assert.equal(text.slice(at, at + from.length), from);
    assert.deepEqual(links.filter(({ at }) => at !== undefined).map(({ from }) => from), ["./a"], "they are no imports of the file itself");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("a line of its own that loads a module later is a line like any other", async (t) => {
  if (!scanner.capabilities().look) return t.skip("no build of the reader for this machine");
  const root = realpathSync(mkdtempSync(path.join(tmpdir(), "nsh alone ")));
  /** Each as the only line of a file: what it loads, or null where nobody can say. */
  const lines = {
    'import("./a");': ["./a"],
    'import("./a").then(keep);': ["./a"],
    'import("./a")\n  .then(keep)\n  .catch(() => {});': ["./a"],
    'import /* ahead */ ("./a").then(keep);': ["./a"],
    'import // ahead\n("./a");': ["./a"],
    'import("./a"), import("./b");': ["./a", "./b"],
    'void import("./a");': ["./a"],
    'if (on) import("./a");': ["./a"],
    'export default import("./a");': ["./a"],
    'const a = await import("./a");': ["./a"],
    "import.meta.hot?.accept();": [],
    "import(name);": null,
    "import(name).then(keep);": null,
    'import("./" + name).then(keep);': null,
    "import(`./${name}`);": null,
    'import a = require("./a");': null,
    'import defer * as a from "./a";': null,
  };
  try {
    const names = Object.keys(lines).map((_, at) => `line${at}.tsx`);
    Object.keys(lines).forEach((text, at) => writeFileSync(path.join(root, names[at]), `${text}\n`));
    const { value } = await scanner.look(root, names);
    Object.entries(lines).forEach(([text, expected], at) => {
      const { complete, odd, loads, links, parts } = value.get(names[at]);
      assert.deepEqual([complete, odd, links], [true, expected === null, []], text);
      if (expected === null) return;
      assert.deepEqual(loads.map(({ from }) => from), expected, text);
      assert.equal(parts.length, 1, text);
    });
    writeFileSync(path.join(root, "last.tsx"), 'import { a } from "./a";\nexport const b = a;\nimport("./c").then(() => {});\n');
    assert.equal((await scanner.look(root, ["last.tsx"])).value.get("last.tsx").look.codeFrom, 2, "what stands above it is code");
    const { acts, line } = value.get("line1.tsx").parts[0];
    assert.deepEqual([acts, line], [true, 1], "it does something as the file loads");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("a module that is loaded later is read as it is written, or not at all", () => {
  const read = (...texts) => {
    const source = Buffer.from(texts.join("\n"));
    const starts = texts.map((text, at) => Buffer.byteLength(texts.slice(0, at).map((item) => `${item}\n`).join("")));
    return { all: texts.join("\n"), ...factsOf(texts.map((text, at) => ({ id: "dynamic", text, start: starts[at], end: starts[at] + Buffer.byteLength(text) })), source) };
  };
  const { all, loads } = read('import("./đường/a")', 'import(// lazy\r\n  "./b")', 'import("./$shared")', "import(`./$c`)", 'import("./d" /* all of it */)', 'import("./e", { with: { type: "json" } })', "import('./f',)");
  assert.deepEqual(loads.map(({ from }) => from), ["./đường/a", "./b", "./$shared", "./$c", "./d", "./e", "./f"]);
  for (const { from, at } of loads) assert.equal(all.slice(at, at + from.length), from);
  const text = 'import { a } from "./đ";\nimport("./b");\nimport { c } from "./c";\n';
  const at = (words) => Buffer.byteLength(text.slice(0, text.indexOf(words)));
  const found = (id, words) => ({ id, text: words, start: at(words), end: at(words) + Buffer.byteLength(words), line: 1, lastLine: 1 });
  const facts = factsOf([found("part", 'import { a } from "./đ";'), found("dynamic", 'import("./b")'), found("part", 'import { c } from "./c";')], Buffer.from(text));
  for (const link of [...facts.links, ...facts.loads]) assert.equal(text.slice(link.at, link.at + link.from.length), link.from);
  assert.deepEqual(read('import("./" + name)', 'import(// one\r  prefix + // two\n  "./helper")', "import(`./${name}`)", 'import("./a" ?? b)', "import(name)", 'import("./\\u0061")').loads, []);
});

test("many modules loaded later are read as fast as a few", () => {
  const line = 'import("./đ");\n';
  const source = Buffer.from(line.repeat(40_000));
  const size = Buffer.byteLength(line);
  const began = performance.now();
  const { loads } = factsOf(Array.from({ length: 40_000 }, (_, at) => ({ id: "dynamic", text: 'import("./đ")', start: at * size, end: at * size + size - 2 })), source);
  assert.deepEqual([loads.length, loads.at(-1).at], [40_000, 39_999 * line.length + 8]);
  assert.ok(performance.now() - began < 2000);
});

test("a row of comments where a module is loaded is read in no time, however long it is", () => {
  const between = `${"/** a * b **/".repeat(4000)}${"// c\n".repeat(4000)}`;
  const dynamic = (text) => ({ id: "dynamic", text, start: 0, end: text.length });
  const began = performance.now();
  const { loads } = factsOf([dynamic(`import(${between}x)`), dynamic(`import(${between}"./y")`)], Buffer.alloc(0));
  assert.deepEqual(loads.map(({ from }) => from), ["./y"]);
  assert.ok(performance.now() - began < 1000);
});

test("a file too long to be read is not searched for repeats either", () => {
  const facts = new Map([["a.tsx", { look: { codeFrom: 3 } }], ["b.tsx", { long: true, look: { codeFrom: 1 } }], ["c.ts", { look: { codeFrom: 1 } }]]);
  assert.deepEqual(repeatable(facts), [{ name: "a.tsx", from: 3 }]);
});

test("an app with too much code of its own is not half looked at", async () => {
  const project = { files: Array.from({ length: 3001 }, (_, at) => `src/a${at}.ts`), large: [], entry: "src/a0.ts", aliases: [] };
  const look = async () => assert.fail("nothing is read");
  assert.deepEqual(await readOwn({ project, rules, look }), { ok: false, code: "too_large" });
  assert.deepEqual(await readOwn({ project: { ...project, files: ["src/a.ts"], entry: "src/a.ts" }, rules, look: async () => ({ ok: false, code: "failed" }) }), { ok: false, code: "failed" });
  const none = await readOwn({ project: { ...project, entry: "App.tsx", files: [] }, rules, look });
  assert.deepEqual([none.ok, none.value.size], [true, 0]);
});

test("nothing is written into the app that is read", async (t) => {
  if (!read) return t.skip("no build of the reader for this machine");
  const root = path.join(box, slug("one frame written on two screens"));
  writeFileSync(path.join(root, ".gitignore"), "*\n");
  writeFileSync(path.join(root, ".jscpd.json"), '{ "minTokens": 5000 }');
  const listed = () => readdirSync(root, { recursive: true }).sort();
  const earlier = listed();
  const { files } = await apps.project(root);
  const facts = await scanner.look(root, files);
  const found = await repeats.repeats(root, repeatable(facts.value));
  assert.ok(found.value.length > 0, "a setting of the app must not switch the search off");
  assert.deepEqual(listed(), earlier);
});

test("the places beside the entry come first, whatever that folder is called", () => {
  const places = (names, entry) => {
    const { ui, screens } = layoutOf(names, rules, entry);
    return [ui, screens];
  };
  const both = ["src/ui/a.tsx", "app/ui/a.tsx", "src/screens/a.tsx", "app/screens/a.tsx"];
  assert.deepEqual(places(both, "app/Main.tsx"), ["app/ui", "app/screens"]);
  assert.deepEqual(places(both, "src/Main.tsx"), ["src/ui", "src/screens"]);
  assert.deepEqual(places([...both, "ui/a.tsx", "pages/a.tsx"], "App.tsx"), ["ui", "pages"]);
  assert.deepEqual(places(["client/ui/a.tsx", "client/pages/a.tsx", "src/ui/a.tsx"], "client/Main.tsx"), ["client/ui", "client/pages"]);
  assert.deepEqual(places(["client/ui/a.tsx"], "App.tsx"), [null, null]);
  assert.deepEqual(places(["src/ui/a.tsx", "src/components/b.tsx"], "src/App.tsx"), ["src/ui", null], "one of a kind in each folder");
  const { kindOf } = layoutOf(["src/ui/a.tsx", "src/screens/a.tsx", "src/pages/b.tsx", "src/features/c/C.tsx", "src/components/d.tsx"], rules, "src/App.tsx");
  assert.deepEqual(["src/screens/a.tsx", "src/pages/b.tsx", "src/features/c/C.tsx"].map((file) => kindOf(file)), [{ kind: "screen", name: "src/screens/a" }, { kind: "screen", name: "src/pages/b" }, { kind: "screen", name: "src/features/c" }], "screens may lie in several folders at once");
  assert.equal(kindOf("src/components/d.tsx").kind, "other");
});

test("the library a kit's controls stand on is read from what the file imports, however it is set, and from nothing that only looks like it", async (t) => {
  if (!scanner.capabilities().look) return t.skip("no build of the reader for this machine");
  const root = realpathSync(mkdtempSync(path.join(tmpdir(), "nsh kit ")));
  const NAME = "src/ui/primitives.tsx";
  const { mark, bases, files, controls } = data("kit");
  assert.equal(`src/ui/${controls}`, NAME);
  const [one, two] = data("catalog").libraries.filter((item) => bases.some(({ id }) => id === item.id)).map((item) => item.module);
  const library = async (text) => {
    for (const name of files) writeFileSync(path.join(root, "src/ui", name), mark);
    writeFileSync(path.join(root, NAME), `${mark}\n${text}`);
    const world = createWorld();
    const { discovery, ...deps } = world.as(100);
    const kit = { mark, bases, files, controls, text: () => mark };
    const answer = await addKit({ ...deps, ...discovery, log, apps, scanner, shipped: data("catalog").libraries, chosen: data("trusted").libraries, kit, places: rules }, { target: root });
    assert.equal(answer.code, "already_there");
    return answer.library?.module ?? null;
  };
  try {
    mkdirSync(path.join(root, "src/ui"), { recursive: true });
    writeFileSync(path.join(root, "nsh.json"), '{ "name": "a" }');
    const cases = [
      [`import { Button } from "${one}";`, one],
      [`const helper = () => 1;\n  import {\n    Button,\n  } from '${two}';\n`, two],
      [`const a = 1; import { Button } from "${two}";`, two],
      [`export { Button } from "${two}";\nconst was = "${one}";`, two],
      [`/* import x from "${one}"; */\n// import "${one}"\nimport { Button } from "${two}"; // "${one}"`, two],
      [`import { Button } from "${two}";\nexport const Sample = () => (\n  <pre>\nimport x from "${one}"\n  </pre>\n);`, two],
      [`import { Button } from "${two}";\nconst help = \`\nimport { Button } from "${one}";\n\`;`, two],
      [`// import { Button } from "${one}";\nexport const Button = 1;`, null],
      [`export type { ButtonProps } from "${two}";\nconst was = "${one}";`, two],
      [`export type{ ButtonProps } from "${two}";`, two],
      [`export type { ButtonProps };\ntype ButtonProps = "${one}";`, null],
    ];
    for (const [text, module] of cases) assert.equal(await library(text), module, text);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
