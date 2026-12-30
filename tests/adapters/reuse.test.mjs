import assert from "node:assert/strict";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";
import { createAstGrep } from "../../skills/nsh-app/scripts/adapters/ast-grep/index.mjs";
import { createLocalApp } from "../../skills/nsh-app/scripts/adapters/local-app/index.mjs";
import { audit, readOwn } from "../../skills/nsh-app/scripts/core/audit.mjs";
import { packed } from "../../skills/nsh-app/scripts/core/components.mjs";

/** What whole small apps write anew, and what of theirs may go to another app. Read by the real reader. */

const data = (name) => JSON.parse(readFileSync(new URL(`../../skills/nsh-app/data/${name}.json`, import.meta.url), "utf8"));
const ASSETS = fileURLToPath(new URL("../../skills/nsh-app/assets/ui", import.meta.url));
const rules = data("audit");
const kit = { ...data("kit"), text: (name) => readFileSync(path.join(ASSETS, name), "utf8") };
const { groups, kinds, foundations } = data("names");
const scanner = createAstGrep({ directory: path.join(tmpdir(), "nsh-skills-test-tools"), workDir: path.join(tmpdir(), "nsh-skills-test-tools"), pin: data("tools").scanner, log: { write: console.error } });
const apps = createLocalApp();

const library = (id, module, names, more = {}) => ({ id, module, rank: 2, own: false, asked: false, differs: false, components: names.map((name) => ({ name, specifier: module })), ...more });
const BASE = library(1, "acme-ui", ["Button", "Card", "Checkbox", "DatePicker", "Dialog", "DropdownMenu", "Input", "Item", "Switch", "Table", "Textarea", "Tooltip"], { own: true });
const OWN = (name, more = {}) => ({ key: `part-${name}`, name, look: null, from: "Cinema", owner: "them", kit: false, add: [], ...more });
const LOCKED = [{ name: "acme-ui", version: "0.3.0", origin: "https://example.com/acme/ui", commit: "c1" }, { name: "near-ui", version: null, origin: "path:../near", commit: null }];

const VIEW = 'import { Text, View } from "nsh";\n';
/** A shared component drawn from nothing but the platform. */
const plain = (name, note = "") => `${VIEW}${note}export function ${name}() {\n  return <View><Text>x</Text></View>;\n}\n`;
const REASON = "nsh-app: allow catalog_has_it";
/** One of the looks that come with the skill, as an app has it once it is copied in. */
const LOOK = '// From the look "harbor" of nsh-app; this copy is yours to change.\n';
const ROW = { "look/row.tsx": `${LOOK}${plain("Row")}` };

/** `finds`: every finding of the two rules, as "rule component". `keeps`: the shared components that could be kept. */
const CASES = {
  "the very name": { ui: { "Tooltip.tsx": plain("Tooltip") }, finds: ["catalog_has_it Tooltip"] },
  "another name for the same": { ui: { "a.tsx": plain("HelpTip"), "b.tsx": plain("Modal"), "c.tsx": plain("CheckBox") }, finds: ["catalog_has_it CheckBox", "catalog_has_it HelpTip", "catalog_has_it Modal"] },
  "a longer name that says what it is at its end": { ui: { "a.tsx": plain("BookingDatePicker"), "b.tsx": plain("ProfileCard"), "c.tsx": plain("ConfirmLeaveModal") }, finds: ["catalog_has_it BookingDatePicker", "catalog_has_it ConfirmLeaveModal", "catalog_has_it ProfileCard"] },
  "in a screen": { files: { "src/screens/home/Home.tsx": plain("Home").replace("export function Home", "const SeatTable = () => <View />;\nexport function Home") }, finds: ["catalog_has_it SeatTable"], keeps: [] },
  "words that only look like it, and names nobody can place": {
    ui: { "a.tsx": plain("Stable"), "b.tsx": plain("Discard"), "c.tsx": plain("RevenueChart"), "d.tsx": plain("ColorPicker"), "e.tsx": plain("TableOfContents"), "f.tsx": plain("PriceLabel") },
    finds: [],
    keeps: ["ColorPicker", "Discard", "PriceLabel", "RevenueChart", "Stable", "TableOfContents"],
  },
  "a name that stands for no component": {
    ui: { "a.tsx": `${VIEW}import { createContext } from "nsh";\nexport const TABLE = ["a"];\nexport const Table = createContext(null);\nexport type Card = { a: string };\nexport interface Dialog { a: string }\nexport const renderInput = () => <View />;\n` },
    finds: [],
    keeps: [],
  },
  "put together from the library's own": {
    ui: { "a.tsx": 'import { Dialog } from "acme-ui";\nexport const LeaveDialog = () => <Dialog />;\n', "b.tsx": 'import * as Kit from "acme-ui";\nexport const SeatTable = () => <Kit.Table />;\n', "c.tsx": 'import { Dialog as Base } from "acme-ui";\nexport const StayDialog = () => <Base.Content />;\n' },
    finds: [],
    keeps: ["LeaveDialog", "SeatTable", "StayDialog"],
  },
  "put together from what stands under many of its kind": {
    ui: { "a.tsx": 'import { Textarea } from "acme-ui";\nexport const ChatInput = () => <Textarea />;\n', "b.tsx": 'import { Item } from "acme-ui";\nexport const MovieCard = () => <Item />;\n' },
    finds: [],
    keeps: ["ChatInput", "MovieCard"],
  },
  "put together from a shared one, in another file and in the same": {
    ui: { "base.tsx": 'import { Dialog as Theirs } from "acme-ui";\nexport const Dialog = () => <Theirs />;\n', "a.tsx": 'import { Dialog } from "./base";\nconst Frame = () => <Dialog />;\nexport const LeaveDialog = () => <Frame />;\n' },
    finds: [],
    keeps: ["LeaveDialog"],
  },
  "beside something put together from the library's own": {
    ui: { "a.tsx": `${VIEW}import { Table } from "acme-ui";\nexport const Toolbar = () => <Table />;\nexport const SeatTable = () => {\n  // Unlike Table it knows about aisles.\n  return <View />;\n};\n` },
    finds: ["catalog_has_it SeatTable"],
    keeps: ["Toolbar"],
  },
  "on what the platform itself draws, or a screen": {
    ui: { "a.tsx": 'import { Button as Bare } from "nsh/base";\nexport const PayButton = () => <Bare />;\n' },
    files: { "src/screens/home/Home.tsx": 'import { PayButton } from "../../ui/a";\nexport const Home = () => <PayButton />;\n' },
    finds: ["catalog_has_it PayButton"],
  },
  "two that draw each other": { ui: { "a.tsx": `${VIEW}export const SeatTable = () => <Rows />;\nexport const Rows = () => <View><SeatTable /></View>;\n` }, finds: ["catalog_has_it SeatTable"], keeps: ["Rows"] },

  "a library the app has in another release": { sources: { libraries: [{ ...BASE, differs: true }] }, ui: { "Tooltip.tsx": plain("Tooltip") }, finds: [], keeps: ["Tooltip"] },
  "an app that has no room for the library": { sources: { libraries: [library(1, "one", [], { own: true }), library(2, "two", [], { own: true }), library(3, "acme-ui", ["Tooltip"])] }, ui: { "Tooltip.tsx": plain("Tooltip") }, finds: [], keeps: ["Tooltip"] },
  "a library that would be a third, where one of the two there are is in another release": { sources: { libraries: [library(1, "one", [], { own: true, differs: true }), library(2, "two", [], { own: true }), library(3, "acme-ui", ["Tooltip"])] }, ui: { "Tooltip.tsx": plain("Tooltip") }, finds: [], keeps: ["Tooltip"] },
  "a library that would be a third, where one of the two there are came in during the work": { sources: { held: ["one", "two"], libraries: [library(1, "one", [], { own: true }), library(3, "acme-ui", ["Tooltip"])] }, ui: { "Tooltip.tsx": plain("Tooltip") }, finds: [], keeps: ["Tooltip"] },
  "nothing on offer at all": { sources: { libraries: [] }, ui: { "Tooltip.tsx": plain("Tooltip") }, finds: [], keeps: ["Tooltip"] },

  "what another app has written": { sources: { own: [OWN("SeatPlan")] }, ui: { "SeatPlan.tsx": plain("SeatPlan"), "b.tsx": plain("BalconySeatPlan") }, finds: ["catalog_has_it SeatPlan"], keeps: ["BalconySeatPlan"] },
  "what this app has written itself": { sources: { own: [OWN("SeatPlan", { owner: "me" })] }, ui: { "SeatPlan.tsx": plain("SeatPlan") }, finds: [], keeps: ["SeatPlan"] },
  "what this app has written itself, where a library has one as well": { sources: { own: [OWN("Tooltip", { owner: "me" })] }, ui: { "Tooltip.tsx": plain("Tooltip") }, finds: [], keeps: ["Tooltip"] },
  "the kit's own": { sources: { kit: { names: kit.names, library: BASE } }, ui: { "a.tsx": plain("PageHeader"), "b.tsx": plain("SecretField") }, finds: ["catalog_has_it PageHeader", "catalog_has_it SecretField"] },

  "turned down by the person": { ui: { "Tooltip.tsx": plain("Tooltip", `// ${REASON} because they find the arrow ugly\n`) }, finds: [], keeps: ["Tooltip"], instead: ["Tooltip for Tooltip: they find the arrow ugly"] },
  "turned down, with what it does written in between": { ui: { "Tooltip.tsx": plain("Tooltip", `// ${REASON} because they find the arrow ugly\n/** Says more about a thing. */\n// And more.\n`) }, finds: [], keeps: ["Tooltip"] },
  "a reason that is none": { ui: { "Tooltip.tsx": plain("Tooltip", `// ${REASON} because no\n`) }, finds: ["catalog_has_it Tooltip", "exception_without_reason "] },
  "a reason above something else": {
    ui: { "a.tsx": `${VIEW}// ${REASON} because they find the arrow ugly\nexport const Hint = () => <View />;\nexport const Tooltip = () => <View />;\n`, "b.tsx": `// ${REASON} because of the whole file, they said\n${plain("Modal")}` },
    finds: ["catalog_has_it Modal", "catalog_has_it Tooltip"],
  },
  "a look of its own": { ui: { "Tooltip.tsx": plain("Tooltip", `// ${REASON} for cinematic because the page is to look like a film\n`) }, finds: [], keeps: ["Tooltip cinematic"], instead: ["Tooltip for Tooltip: the page is to look like a film"] },
  "the controls of the kit, drawn anew for the design the person named": {
    sources: { kit: { names: kit.names, library: BASE } },
    ui: { [kit.controls]: `${kit.mark} yours.\n${VIEW}export const Button = () => <View />;\nexport const TextField = () => <View />;\nexport const Dialog = () => <View />;\n` },
    finds: [],
    keeps: [],
  },
  "the navigation of the design the person named": {
    sources: { libraries: [library(1, "acme-ui", ["Sidebar", "Tabs"], { own: true })] },
    ui: { "a.tsx": plain("Sidebar", `// ${REASON} for halden-stories because the person wants the app to follow that design\n`), "b.tsx": plain("BottomTabs", `// ${REASON} for halden-stories because the person wants the app to follow that design\n`) },
    finds: [],
    keeps: ["BottomTabs halden-stories", "Sidebar halden-stories"],
  },
  "the navigation of a design without the line that says so": { sources: { libraries: [library(1, "acme-ui", ["Sidebar"], { own: true })] }, ui: { "a.tsx": plain("Sidebar") }, finds: ["catalog_has_it Sidebar"] },
  "a look of its own that has one already": { sources: { own: [OWN("Tooltip", { look: "cinematic" })] }, ui: { "Tooltip.tsx": plain("Tooltip", `// ${REASON} for cinematic because the page is to look like a film\n`) }, finds: ["catalog_has_it Tooltip"] },
  "one for a look that has what its name says at its end": {
    sources: { own: [OWN("Dialog", { look: "cinematic" })] },
    ui: { "a.tsx": plain("BookingDialog", `// ${REASON} for cinematic because the page is to look like a film\n`), "b.tsx": plain("BookingCard", `// ${REASON} for cinematic because the page is to look like a film\n`) },
    finds: ["catalog_has_it BookingDialog"],
    keeps: ["BookingCard cinematic"],
  },
  "one for a look, where whoever asks for it is offered one that belongs to none": {
    sources: { own: [OWN("BookingDialog"), OWN("Dialog", { look: "cinematic" })] },
    ui: { "a.tsx": plain("BookingDialog", `// ${REASON} for cinematic because the page is to look like a film\n`) },
    finds: [],
    keeps: ["BookingDialog cinematic"],
    instead: ["BookingDialog for BookingDialog: the page is to look like a film"],
  },
  "one for a look, where whoever asks for it is offered the app's own that belongs to none": {
    sources: { own: [OWN("BookingDialog", { owner: "me" }), OWN("Dialog", { look: "cinematic" })] },
    ui: { "a.tsx": plain("BookingDialog", `// ${REASON} for cinematic because the page is to look like a film\n`) },
    finds: [],
    keeps: ["BookingDialog cinematic"],
  },
  "one for a look that is the app's own there as well": {
    sources: { own: [OWN("Tooltip", { owner: "me", look: "cinematic" })] },
    ui: { "Tooltip.tsx": plain("Tooltip", `// ${REASON} for cinematic because the page is to look like a film\n`) },
    finds: [],
    keeps: ["Tooltip cinematic"],
    instead: ["Tooltip for Tooltip: the page is to look like a film"],
  },
  "a look of its own whose one needs a library there is no room for": { sources: { held: ["one", "two"], own: [OWN("SeatPlan", { look: "cinematic", add: [library(9, "third-ui", [])] })] }, ui: { "SeatPlan.tsx": plain("SeatPlan", `// ${REASON} for cinematic because the page is to look like a film\n`) }, finds: [], keeps: ["SeatPlan cinematic"] },
  "a look of its own whose one needs a kit there is not": { sources: { own: [OWN("SeatPlan", { look: "cinematic", kit: true })] }, ui: { "SeatPlan.tsx": plain("SeatPlan", `// ${REASON} for cinematic because the page is to look like a film\n`) }, finds: [], keeps: ["SeatPlan cinematic"] },
  "a look of its own that has one already, and that is turned down as well": {
    sources: { own: [OWN("Tooltip", { look: "cinematic" })] },
    ui: { "Tooltip.tsx": plain("Tooltip", `// ${REASON} for cinematic because the page is to look like a film\n// ${REASON} because they find that one too dark\n`) },
    finds: [],
    keeps: ["Tooltip cinematic"],
  },
  "a look of its own that another look has one for": { sources: { own: [OWN("SeatPlan", { look: "brutalist" })] }, ui: { "SeatPlan.tsx": plain("SeatPlan") }, finds: [], keeps: ["SeatPlan"] },
  "a look given to another rule": { ui: { "Tooltip.tsx": plain("Tooltip", "// nsh-app: allow raw_color for cinematic because the page is to look like a film\n") }, finds: ["catalog_has_it Tooltip", "exception_without_reason "] },

  "a block of the kit, and one written into its file": {
    sources: { kit: { names: kit.names, library: BASE } },
    ui: { "text.tsx": `${kit.mark} yours.\n${VIEW}export const Title = () => <View />;\nexport const DatePicker = () => <View />;\n`, "index.ts": `${kit.mark} yours.\nexport { Title } from "./text";\n` },
    finds: ["catalog_has_it DatePicker"],
    keeps: [],
  },
  "a file under the kit's name that is not of the kit": { sources: { kit: { names: kit.names, library: BASE } }, ui: { "text.tsx": plain("Title") }, finds: ["catalog_has_it Title"] },
  "one taken from the catalog, and one written into its file": {
    sources: { own: [OWN("SeatPlan"), OWN("Legend")] },
    ui: { "SeatPlan/SeatPlan.tsx": `// nsh-app: taken SeatPlan, Legend from the catalog; this copy is yours to change.\n${VIEW}export const SeatPlan = () => <View><Legend /></View>;\nexport const Legend = () => <View />;\nexport const Tooltip = () => <View />;\n` },
    finds: ["catalog_has_it Tooltip"],
    keeps: [],
  },
  "a wrapper that only gives the ready-made one its name": { ui: { "Tooltip.tsx": 'import { Tooltip as Theirs } from "acme-ui";\nexport const Tooltip = () => <Theirs />;\n' }, finds: [], keeps: [] },
  "the ready-made one passed on": { ui: { "a.tsx": 'export { Tooltip } from "acme-ui";\n' }, finds: [], keeps: [] },
  "one that is used only in its own file": { ui: { "a.tsx": `${VIEW}const Row = () => <View />;\nexport const SeatPlan = () => <Row />;\n` }, finds: [], keeps: ["SeatPlan"] },
  "one given out as the file's default": { ui: { "a.tsx": `${VIEW}export default function SeatPlan() {\n  return <View />;\n}\n` }, finds: [], keeps: ["SeatPlan"] },
  "one that only stands beside the file's default": { ui: { "a.tsx": `${VIEW}function Legend() {\n  return <View />;\n}\nexport default function SeatPlan() {\n  return <View><Legend /></View>;\n}\n` }, finds: [], keeps: ["SeatPlan"] },
  "a default that is made of several, and one that is wrapped": { ui: { "a.tsx": `${VIEW}const Legend = () => <View />;\nconst SeatPlan = () => <View />;\nexport default { SeatPlan, Legend };\n`, "b.tsx": `${VIEW}import { memo } from "nsh";\nconst Hall = () => <View />;\nconst Dot = () => <View />;\nexport default memo(Hall);\n` }, finds: [], keeps: ["Hall"] },
  "a default that is wrapped, with another one named beside it": { ui: { "a.tsx": `${VIEW}import { memo } from "nsh";\nconst Legend = () => <View />;\nconst SeatPlan = () => <View><Legend /></View>;\nexport default memo(SeatPlan /* draws a Legend */);\n` }, finds: [], keeps: ["SeatPlan"] },
  "defaults wrapped in every way there is": {
    ui: {
      "a.tsx": `${VIEW}const SeatPlan = () => <View />;\nexport default (SeatPlan);\n`,
      "b.tsx": `${VIEW}import { connect, memo } from "nsh";\ntype Shown = () => unknown;\nconst Legend = () => <View />;\nexport default memo<Shown>(connect(Legend.name)(/* the one */ Legend), (a, b) => a === b) as Shown;\n`,
      "c.tsx": `${VIEW}const Row = () => <View />;\nconst Hall = () => <Row />;\nexport default Object.assign(Hall, { Row }) satisfies unknown;\n`,
      "d.tsx": `${VIEW}import * as Kit from "nsh";\nconst Stage = () => <View />;\nexport /* for all */ default Kit.withFrame (Stage);\n`,
      "e.tsx": `${VIEW}export /* for all */ default function Aisle() {\n  return <View />;\n}\n`,
    },
    finds: [],
    keeps: ["Aisle", "Hall", "Legend", "SeatPlan", "Stage"],
  },
  "defaults that are something else than the component they name": {
    ui: {
      "a.tsx": `${VIEW}const SeatPlan = () => <View />;\nconst Dot = () => <View />;\nexport default Object.assign(SeatPlan, { label: Dot.name }).label;\n`,
      "b.tsx": `${VIEW}import { wide } from "nsh";\nconst Legend = () => <View />;\nconst Hall = () => <View />;\nexport default wide ? Legend : Hall;\n`,
      "c.tsx": `${VIEW}import { memo } from "nsh";\nconst Row = () => <View />;\nexport default memo(() => <Row />, Row);\n`,
      "d.tsx": `${VIEW}const Stage = () => <View />;\nexport default (Object.keys(Stage));\n`,
      "e.tsx": `${VIEW}import { memos } from "nsh";\nconst Aisle = () => <View />;\nexport default memos(Aisle);\n`,
      "g.tsx": `${VIEW}const Foyer = () => <View />;\nconst labelFor = (of: { name: string }) => of.name;\nexport default Object.assign(labelFor, { kind: "hall" })(Foyer);\n`,
      "f.tsx": `${VIEW}import { withFrame } from "nsh";\nconst Lobby = () => <View />;\nexport default withFrame("balcony").labelFor(Lobby);\n`,
    },
    finds: [],
    keeps: [],
  },
  "a default that only has the component in it": { ui: { "a.tsx": `${VIEW}const SeatPlan = () => <View />;\nexport default { SeatPlan };\n`, "b.tsx": `${VIEW}const Legend = () => <View />;\nexport default () => <View><Legend /></View>;\n` }, finds: [], keeps: [] },
  "a default that is written elsewhere in the file": { ui: { "a.tsx": `${VIEW}const Row = () => <View />;\nconst SeatPlan = () => <Row />;\nexport default SeatPlan;\n`, "b.tsx": `${VIEW}const Dot = () => <View />;\nconst Legend = () => <Dot />;\nexport { Legend as default };\n` }, finds: [], keeps: ["Legend", "SeatPlan"] },

  "a shared component that needs the app's own code": { ui: { "SeatPlan.tsx": `import { seats } from "../state";\n${plain("SeatPlan")}` }, files: { "src/state.ts": "export const seats = 1;\n" }, finds: ["not_reusable SeatPlan"], says: "src/ui/SeatPlan.tsx needs src/state.ts" },
  "one whose helper does": { ui: { "SeatPlan.tsx": `import { a } from "./a";\n${plain("SeatPlan")}`, "a.ts": 'export { seats as a } from "../state";\n' }, files: { "src/state.ts": "export const seats = 1;\n" }, finds: ["not_reusable SeatPlan"], says: "src/ui/a.ts needs src/state.ts" },
  "one with a picture": { ui: { "SeatPlan.tsx": `${VIEW}import { Image } from "nsh";\nexport const SeatPlan = () => <Image src="stage.png" />;\n` }, finds: ["not_reusable SeatPlan"], says: "src/ui/SeatPlan.tsx needs stage.png" },
  "one that goes through the list of all shared blocks": { ui: { "SeatPlan.tsx": `import { Dot } from ".";\n${plain("SeatPlan")}`, "index.ts": 'export { Dot } from "./Dot";\nexport { SeatPlan } from "./SeatPlan";\n', "Dot.tsx": plain("Dot") }, finds: ["not_reusable SeatPlan"], says: "src/ui/SeatPlan.tsx imports from src/ui/index.ts instead of the file the component is in", keeps: ["Dot"] },
  "one that needs a library nobody has locked": { ui: { "SeatPlan.tsx": `import { a } from "lost-ui";\n${plain("SeatPlan")}` }, finds: ["not_reusable SeatPlan"], says: "src/ui/SeatPlan.tsx needs lost-ui" },
  "one that needs a library from this machine": { ui: { "SeatPlan.tsx": `import { a } from "near-ui/deep";\n${plain("SeatPlan")}` }, finds: ["not_reusable SeatPlan"], says: "src/ui/SeatPlan.tsx needs near-ui/deep" },
  "one with most of an app behind it": { ui: { "SeatPlan.tsx": `import "./a0";\n${plain("SeatPlan")}`, ...Object.fromEntries(Array.from({ length: 24 }, (_, at) => [`a${at}.ts`, at === 23 ? "export {};\n" : `import "./a${at + 1}";\n`])) }, finds: ["not_reusable SeatPlan"], says: "it needs more than 24 files" },
  "one that names a type by its place": { ui: { "SeatPlan.tsx": `${VIEW}export const SeatPlan = (p: { a: import("@/ui/a").Seat }) => <View />;\n`, "a.ts": "export type Seat = string;\n" }, files: { "tsconfig.json": '{ "compilerOptions": { "paths": { "@/*": ["./src/*"] } } }' }, finds: ["not_reusable SeatPlan"], says: "src/ui/SeatPlan.tsx names @/ui/a outside its imports" },
  "one that can only ever serve this app": { ui: { "SeatPlan.tsx": `${VIEW}import { Image } from "nsh";\n// nsh-app: allow not_reusable because it shows this cinema's own stage\nexport const SeatPlan = () => <Image src="stage.png" />;\nexport const Dot = () => <View />;\n` }, finds: ["not_reusable Dot"], keeps: [] },
  "one beside another that is to stay": { ui: { "SeatPlan.tsx": `${VIEW}// nsh-app: allow not_reusable because it is this cinema's own sign\nexport const VenueBrand = () => <View />;\nexport const SeatPlan = () => <View />;\n`, "Hall.tsx": `import { SeatPlan } from "./SeatPlan";\nexport const Hall = () => <SeatPlan />;\n` }, finds: ["not_reusable Hall", "not_reusable SeatPlan"], says: "src/ui/SeatPlan.tsx holds VenueBrand, which is to stay in this app", keeps: [] },
  "a block that only this app's kit has": { ui: { "text.tsx": `${kit.mark} yours.\n${VIEW}export const Title = () => <View />;\nexport const PriceTag = () => <View />;\n`, "a.tsx": `${VIEW}import { Title } from "./text";\nexport const Hall = () => <View><Title /></View>;\n`, "b.tsx": `${VIEW}import { PriceTag as Tag } from "./text";\nexport const SeatPlan = () => <View><Tag /></View>;\n` }, finds: ["not_reusable PriceTag", "not_reusable SeatPlan"], says: "src/ui/b.tsx needs PriceTag, which only this app's text.tsx has", keeps: ["Hall"] },
  "one written into a file of the kit": { ui: { "text.tsx": `${kit.mark} yours.\n${VIEW}export const Title = () => <View />;\nexport const PriceTag = () => <View />;\n` }, finds: ["not_reusable PriceTag"], says: "src/ui/text.tsx is a file of the kit", keeps: [] },
  "a type that only this app's kit has": { ui: { "types.ts": `${kit.mark} yours.\nexport type Tone = "a";\nexport type Seat = "b";\n`, "a.tsx": `${VIEW}import { type Tone } from "./types";\nexport const Hall = (p: { a: Tone }) => <View />;\n`, "b.tsx": `${VIEW}import { type Seat } from "./types";\nexport const SeatPlan = (p: { a: Seat }) => <View />;\n` }, finds: ["not_reusable SeatPlan"], says: "src/ui/b.tsx needs Seat, which only this app's types.ts has", keeps: ["Hall"] },
  "one that loads all of a file of the kit": { ui: { "text.tsx": `${kit.mark} yours.\n${VIEW}export const Title = () => <View />;\n`, "a.tsx": `${VIEW}import * as Words from "./text";\nexport const SeatPlan = () => <View><Words.Title /></View>;\n` }, finds: ["not_reusable SeatPlan"], says: "src/ui/a.tsx loads all of the kit's text.tsx instead of what it needs of it", keeps: [] },
  "a file whose name other systems do not allow": { ui: { "a:b.tsx": plain("SeatPlan") }, finds: ["not_reusable SeatPlan"], says: "src/ui/a:b.tsx has a name that not every system allows" },
  "files that need each other": { ui: { "SeatPlan.tsx": `import { Dot } from "./Dot";\n${plain("SeatPlan")}`, "Dot.tsx": `import type { A } from "./SeatPlan";\n${plain("Dot")}` }, finds: [], keeps: ["Dot", "SeatPlan"] },

  "a look, whose blocks are its own whatever the catalog has": { sources: { own: [OWN("Row"), OWN("Shell")] }, ui: { ...ROW, "look/shell.tsx": `${LOOK}${plain("Shell")}`, "look/tooltip.tsx": `${LOOK}${plain("Tooltip")}` }, finds: [], keeps: [] },
  "what is drawn with a look, however it gets there": {
    ui: {
      ...ROW,
      "a.tsx": `import { Row } from "./look/row";\nexport const Hall = () => <Row />;\n`,
      "b.tsx": `import { Hall } from "./a";\nexport const Foyer = () => <Hall />;\n`,
      "c.ts": 'export * from "./look/row";\n',
      "d.ts": 'export { Row as Line } from "./look/row";\n',
      "e.tsx": `import { Row } from "./c";\nexport const Lobby = () => <Row />;\n`,
      "f.tsx": `import { Line } from "./d";\nexport const Aisle = () => <Line />;\n`,
      "g.tsx": `${VIEW}import type { RowProps } from "./look/row";\nexport const Stage = (p: RowProps) => <View />;\n`,
      "h.tsx": `import * as Rows from "./look/row";\nexport const Balcony = () => <Rows.Row />;\n`,
      "i.tsx": plain("SeatPlan"),
    },
    finds: [],
    keeps: ["SeatPlan"],
  },
  "two that need each other, one of them drawn with a look": {
    ui: { ...ROW, "a.tsx": `import type { B } from "./b";\nimport { Row } from "./look/row";\nexport type A = B;\nexport const Hall = () => <Row />;\n`, "b.tsx": `${VIEW}import type { A } from "./a";\nexport type B = A;\nexport const Foyer = () => <View />;\n` },
    finds: [],
    keeps: [],
  },
  "what is drawn with a look and could not go elsewhere for another reason either": {
    ui: {
      ...ROW,
      "a.tsx": `import { Image } from "nsh";\nimport { Row } from "./look/row";\nexport const Hall = () => <Image src="stage.svg" />;\nexport const Foyer = () => <Row />;\n`,
      "b.tsx": `import { a } from "near-ui/deep";\nimport { Row } from "./look/row";\nexport const Lobby = () => <Row />;\n`,
      "c.tsx": `import { lost } from "./nowhere";\nimport { Hall } from "./a";\nexport const Aisle = () => <Hall />;\n`,
      "d.tsx": `import { seats } from "../state";\nimport { Hall } from "./a";\nexport const Stage = () => <Hall />;\n`,
    },
    files: { "src/state.ts": "export const seats = 1;\n" },
    finds: [],
    keeps: [],
  },
  "the same without a look in it": { ui: { ...ROW, "a.tsx": `${VIEW}import { Image } from "nsh";\nexport const Hall = () => <Image src="stage.svg" />;\n` }, finds: ["not_reusable Hall"], says: "src/ui/a.tsx needs stage.svg", keeps: [] },
  "one drawn with a look that the catalog has all the same": { sources: { own: [OWN("SeatPlan")] }, ui: { ...ROW, "a.tsx": `import { Row } from "./look/row";\nexport const SeatPlan = () => <Row />;\n` }, finds: ["catalog_has_it SeatPlan"], keeps: [] },
  "what draws a block of the kit that this app has drawn with a look": {
    ui: { ...ROW, "layout.tsx": `${kit.mark} yours.\nimport { Row } from "./look/row";\nexport const SettingsRow = () => <Row />;\n`, "a.tsx": `import { SettingsRow } from "./layout";\nexport const Hall = () => <SettingsRow />;\n` },
    finds: [],
    keeps: ["Hall"],
  },
  "files that only speak of a look": {
    ui: {
      "a.tsx": `${VIEW}${LOOK}export const Hall = () => <View />;\n`,
      "b.tsx": `export const words = ${JSON.stringify(LOOK.trim())};\n${plain("Foyer")}`,
      "c.tsx": `// Drawn like the look "harbor" of nsh-app; see there.\n${plain("Lobby")}`,
      "look/d.tsx": plain("Aisle"),
    },
    finds: [],
    keeps: ["Aisle", "Foyer", "Hall", "Lobby"],
  },
  "a shared component that a link brings in": { ui: {}, links: { "src/ui/SeatPlan.tsx": plain("SeatPlan") }, finds: ["not_reusable SeatPlan"], says: "src/ui/SeatPlan.tsx lies outside the app" },
};

const slug = (name) => name.replace(/[^a-z]+/gi, "-");
let box;
let read;
const filesOf = ({ ui = {}, files = {} }) => ({ ...Object.fromEntries(Object.entries(ui).map(([name, text]) => [`src/ui/${name}`, text])), ...files });

before(async () => {
  box = realpathSync(mkdtempSync(path.join(tmpdir(), "nsh reuse ")));
  const put = (file, text) => {
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, text);
  };
  const names = [];
  for (const [name, given] of Object.entries(CASES)) {
    const root = path.join(box, slug(name));
    put(path.join(root, "nsh.json"), '{ "name": "a" }');
    put(path.join(root, "App.tsx"), 'import "nsh";\n');
    mkdirSync(path.join(root, "src/ui"), { recursive: true });
    for (const [file, text] of Object.entries(filesOf(given))) put(path.join(root, file), text);
    for (const [file, text] of Object.entries(given.links ?? {})) {
      const real = path.join(box, `outside ${slug(name)}.tsx`);
      put(real, text);
      symlinkSync(real, path.join(root, file));
    }
    for (const file of (await apps.project(root)).files) names.push(`${slug(name)}/${file}`);
  }
  if (scanner.capabilities().look) read = await scanner.look(box, names);
});
after(() => rmSync(box, { recursive: true, force: true }));

const NEW = { all: [], shared: {} };
/** All that is on offer, and what the app holds of it. */
function offeredBy(sources) {
  const all = { libraries: [BASE], own: [], kit: null, ...sources };
  return { held: all.libraries.filter(({ own }) => own).map(({ module }) => module), ...all };
}
async function reuseOf(root, { look, sources = {}, since = NEW, keeps = true }) {
  const project = await apps.project(root);
  const facts = await readOwn({ project, rules, look });
  assert.equal(facts.ok, true, facts.code);
  const known = { sources: offeredBy(sources), mine: (sources.own ?? []).filter(({ owner }) => owner === "me"), owner: "me", kit, packages: LOCKED, outside: project.outside, groups, kinds, foundations, keeps };
  return audit({ project, facts: facts.value, repeats: [], rules, known, since });
}
const caseOf = (name, more = {}) => {
  const place = `${slug(name)}/`;
  const look = async (names) => ({ ok: true, value: new Map(names.map((file) => [file, read.value.get(place + file)])) });
  return reuseOf(path.join(box, slug(name)), { look, sources: CASES[name].sources, ...more });
};
const OURS = ["catalog_has_it", "not_reusable", "exception_without_reason"];
const shownOf = ({ findings }) => findings.filter(({ rule }) => OURS.includes(rule)).map(({ rule, key }) => `${rule} ${key}`).sort();
const keptOf = ({ items }) => items.filter(({ skip }) => !skip).map(({ name, look }) => (look ? `${name} ${look}` : name)).sort();

for (const [name, { finds, keeps, instead, says }] of Object.entries(CASES)) {
  test(`reuse: ${name}`, async (t) => {
    if (!read) return t.skip("no build of the reader for this machine");
    assert.equal(read.ok, true, read.code);
    const outcome = await caseOf(name);
    assert.deepEqual(shownOf(outcome), [...finds].sort());
    if (keeps) assert.deepEqual(keptOf(outcome), keeps);
    if (instead) assert.deepEqual(outcome.instead.map((item) => `${item.component} for ${item.instead_of}: ${item.because}`), instead);
    if (says) assert.match(outcome.findings.find(({ rule }) => rule === "not_reusable").detail, new RegExp(`${says.replaceAll(/[.@]/g, "\\$&")}$`));
  });
}

test("only what is new since the work began can be wrong, and nothing where that is not known to be shared", async (t) => {
  if (!read) return t.skip("no build of the reader for this machine");
  const all = ["src/ui/Tooltip.tsx\0Tooltip"];
  assert.deepEqual(shownOf(await caseOf("the very name", { since: { all, shared: {} } })), []);
  assert.deepEqual(shownOf(await caseOf("the very name", { since: null })), ["catalog_has_it Tooltip"], "nobody looked before the work");
  const spoiled = "one with a picture";
  const [key] = (await caseOf(spoiled)).items.map((item) => item.key);
  for (const since of [null, { all: [key], shared: { [key]: null } }, { all: null, shared: {} }]) assert.deepEqual(shownOf(await caseOf(spoiled, { since })), []);
  assert.deepEqual(shownOf(await caseOf(spoiled, { keeps: false })), [], "nothing is kept, so nothing has to be fit for it");
  assert.deepEqual(keptOf(await caseOf(spoiled)), []);
});

test("what the audit names is what the catalog would give for that name", async (t) => {
  if (!read) return t.skip("no build of the reader for this machine");
  const { choose } = await import("../../skills/nsh-app/scripts/core/catalog.mjs");
  for (const [name, { sources = {}, finds }] of Object.entries(CASES)) {
    for (const { detail } of (await caseOf(name)).findings.filter(({ rule }) => rule === "catalog_has_it")) {
      const [, asked, there] = /^(\w+): there is (\w+),/.exec(detail);
      const { entry, block, component } = choose(offeredBy(sources), [asked], { groups, kinds }).from.get(asked);
      assert.equal(entry?.name ?? block ?? component.name, there, `${name}: ${detail}`);
    }
    assert.ok(Array.isArray(finds));
  }
});

test("what is kept of a component is its own files, and reads the same wherever it is taken", async (t) => {
  if (!read) return t.skip("no build of the reader for this machine");
  const root = path.join(box, "whole");
  const put = (file, text) => {
    mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
    writeFileSync(path.join(root, file), text);
  };
  put("nsh.json", '{ "name": "a" }');
  put("tsconfig.json", '{ "compilerOptions": { "paths": { "@ui/*": ["./src/ui/*"] } } }');
  put("src/ui/text.tsx", `${kit.mark} yours.\nexport const Title = () => null;\n`);
  put("src/ui/seats/SeatPlan.tsx", `import { Title } from "@ui/text";\nimport { Button } from "acme-ui";\nimport { Dot } from "@ui/dots/Dot";\n${plain("SeatPlan")}`);
  put("src/ui/dots/Dot.tsx", `import type { Size } from "../sizes";\n${plain("Dot")}`);
  put("src/ui/sizes.ts", "export type Size = number;\n");
  put("src/ui/other.tsx", plain("Other"));
  const { items, findings } = await reuseOf(root, { look: (names) => scanner.look(root, names) });
  assert.deepEqual(findings.filter(({ rule }) => OURS.includes(rule)), []);
  const item = items.find(({ name }) => name === "SeatPlan");
  assert.deepEqual([item.kit, item.modules, item.files.map(({ name }) => name)], [{ "text.tsx": ["Title"] }, [LOCKED[0]], ["src/ui/seats/SeatPlan.tsx", "src/ui/dots/Dot.tsx", "src/ui/sizes.ts"]]);
  const texts = await apps.read(root, item.files.map(({ name }) => name));
  const bundle = packed({ keyOf: (text) => text }, item, texts);
  assert.deepEqual([bundle.folder, bundle.files.map(({ path: place, names }) => [place, names])], ["SeatPlan", [["dots/Dot.tsx", ["Dot"]], ["sizes.ts", []], ["seats/SeatPlan.tsx", ["SeatPlan"]]]]);
  assert.match(bundle.files.at(-1).text, /^import \{ Title \} from "nsh-app-kit:text";\nimport \{ Button \} from "acme-ui";\nimport \{ Dot \} from "\.\.\/dots\/Dot";\n/);
  assert.match(bundle.files[0].text, /^import type \{ Size \} from "\.\.\/sizes";\n/);
});

test("only what an import loads is written anew, wherever it stands and whatever stands beside it", async (t) => {
  if (!read) return t.skip("no build of the reader for this machine");
  const root = path.join(box, "spelled");
  const put = (file, text) => {
    mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
    writeFileSync(path.join(root, file), text);
  };
  put("nsh.json", '{ "name": "a" }');
  put("tsconfig.json", '{ "compilerOptions": { "paths": { "@/*": ["./src/*"] } } }');
  put("src/ui/text.tsx", `${kit.mark} yours.\nexport const Title = () => null;\n`);
  put("src/ui/panels/Icon.tsx", plain("Icon"));
  put("src/ui/panels/helper.ts", "export const seats = 1;\n");
  const line = (icon, helper, title) => `\uFEFF// 🎬 ế\r\nimport { View } from "nsh"; import { Icon } from /* "@/ui/panels/Icon" */ '${icon}'; const sign = "@/ui/panels/Icon"; // from "@/ui/panels/Icon"\r\nimport { seats } from "${helper}";\r\nimport {\r\n  // Title from "@/ui/text"\r\n  Title,\r\n} from "${title}";\r\nexport const SeatPlan = () => <View title="@/ui/text">from "@/ui/text" {seats}{sign}<Icon /><Title /></View>;\r\n`;
  const own = line("@/ui/panels/Icon", "../panels/helper", "@/ui/text");
  put("src/ui/panels/SeatPlan.tsx", own);
  const { items, findings } = await reuseOf(root, { look: (names) => scanner.look(root, names) });
  assert.deepEqual(findings.filter(({ rule }) => OURS.includes(rule)), []);
  const item = items.find(({ name }) => name === "SeatPlan");
  const looked = await scanner.look(root, item.files.map(({ name }) => name));
  assert.equal(looked.value.get("src/ui/panels/SeatPlan.tsx").text, own, "the reader gives the text as it is");
  const { files } = packed({ keyOf: (text) => text }, item, new Map([...looked.value].map(([name, { text }]) => [name, text])));
  assert.deepEqual(files.map((file) => file.path), ["Icon.tsx", "helper.ts", "SeatPlan.tsx"], "the folder all of them share is left out");
  assert.equal(files.at(-1).text, line("./Icon", "./helper", "nsh-app-kit:text"));
});

test("the kit breaks neither rule, on both bases, and none of it is kept", async (t) => {
  if (!read) return t.skip("no build of the reader for this machine");
  const shipped = data("catalog").libraries;
  const exported = readdirSync(ASSETS).filter((file) => file.endsWith(".tsx")).flatMap((file) => [...readFileSync(path.join(ASSETS, file), "utf8").matchAll(/^export (?:const|function) ([A-Z]\w*)/gm)].map((match) => match[1]));
  assert.deepEqual([...new Set(exported)].sort(), [...kit.names].sort(), "the list of its blocks is what its files give out");
  for (const { id, file } of kit.bases) {
    const root = path.join(box, `kit ${id}`);
    mkdirSync(path.join(root, "src/ui"), { recursive: true });
    writeFileSync(path.join(root, "nsh.json"), '{ "name": "a" }');
    for (const name of kit.files) cpSync(path.join(ASSETS, name), path.join(root, "src/ui", name));
    cpSync(path.join(ASSETS, file), path.join(root, "src/ui", kit.controls));
    const { repository, module, components } = shipped.find((item) => item.id === id);
    const base = { ...library(id, module, [], { own: true }), repository, components };
    const { findings, items } = await reuseOf(root, { look: (names) => scanner.look(root, names), sources: { libraries: [base], kit: { names: kit.names, library: base } } });
    assert.deepEqual([findings, items], [[], []], file);
  }
});
