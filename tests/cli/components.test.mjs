import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, test } from "node:test";
import { fileURLToPath } from "node:url";
import { shareReaders } from "../fakes/readers.mjs";
import { layDistribution, linkInto } from "../fakes/stub-toolchain.mjs";

/** The real command on two apps of one person: what one of them had to write is there for the other. */

const ENTRY = fileURLToPath(new URL("../../skills/nsh-app/scripts/nsh-app.mjs", import.meta.url));
let box;
let home;
const put = (file, text) => {
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, text);
};
const app = (name) => path.join(home, "work", name);

beforeEach(() => {
  box = realpathSync(mkdtempSync(path.join(tmpdir(), "nsh own ")));
  home = path.join(box, "home");
  linkInto(path.join(box, "bin"), layDistribution(path.join(home, ".nsh"), { version: "0.11.1" }));
  for (const name of ["cinema", "theatre"]) {
    put(path.join(app(name), "nsh.json"), JSON.stringify({ name: `The ${name}`, id: `com.example.${name}`, nsh: ">=0.11" }));
    put(path.join(app(name), "App.tsx"), 'import { mount, View } from "nsh";\nmount(() => <View class="p-4" />);\n');
  }
  const state = path.join(home, ".local", "state", "nsh-skills");
  put(path.join(state, "state", "settings.json"), '{"discovery":false,"guides":false,"self_update":false}');
  shareReaders(home);
});
afterEach(() => rmSync(box, { recursive: true, force: true }));

function call(words, env = {}) {
  const options = { cwd: box, env: { HOME: home, PATH: `${path.join(box, "bin")}:/usr/bin:/bin`, NODE_OPTIONS: `--import ${JSON.stringify(new URL("../fakes/newest.mjs", import.meta.url).href)}`, ...env }, encoding: "utf8" };
  return new Promise((resolve, reject) => {
    execFile(process.execPath, [ENTRY, ...words], options, (error, stdout, stderr) => {
      if (error) return reject(error);
      assert.equal(stderr, "");
      return resolve(JSON.parse(stdout));
    });
  });
}
const verify = (name, phase, lease) => call(["verify", "--target", app(name), "--phase", phase, ...(lease ? ["--lease", lease] : [])]);
const catalog = (name, ...words) => call(["catalog", "--target", app(name), ...words]);
const SEATS = 'import { Text, View } from "nsh";\nimport { rows } from "./rows";\n\n/** Every seat of a hall. */\nexport function SeatPlan() {\n  return (\n    <View class="gap-2 bg-velvet">\n      <Text>{rows}</Text>\n    </View>\n  );\n}\n';

test("what one app had to write is kept once it is clean, and another app takes it from the catalog", async (t) => {
  const { lease, steps } = await verify("cinema", "before");
  if (steps.audit === "unsupported") return t.skip("no build of the reader for this machine");
  assert.deepEqual((await catalog("cinema", "--needs", "SeatPlan")).missing.map(({ need }) => need), ["SeatPlan"]);
  put(path.join(app("cinema"), "nsh.json"), JSON.stringify({ name: "The cinema", id: "com.example.cinema", nsh: ">=0.11", tailwind: { colors: { velvet: "#7a1020", gold: "#d4af37" } } }));
  put(path.join(app("cinema"), "src/ui/seats/SeatPlan.tsx"), SEATS);
  put(path.join(app("cinema"), "src/ui/seats/rows.ts"), "export const rows = 12;\n");
  const done = await verify("cinema", "after", lease);
  assert.deepEqual([done.code, done.saved, done.not_saved, done.written_instead], ["clean", [{ name: "SeatPlan", look: null }], [], []]);

  const kept = path.join(home, ".local", "share", "nsh-skills", "components");
  assert.deepEqual([statSync(kept).mode & 0o077, readdirSync(path.join(kept, "sets")).length], [0, 1]);
  const offered = await catalog("theatre", "--needs", "Seat Plan");
  assert.deepEqual([offered.code, offered.use, offered.take], ["covered", [{ need: "Seat Plan", component: "SeatPlan", take: true, look: null, from: "The cinema" }], ["SeatPlan"]]);

  const { lease: next } = await verify("theatre", "before");
  // A folder of that name that leads into a screen is not written into.
  mkdirSync(path.join(app("theatre"), "src/ui"), { recursive: true });
  mkdirSync(path.join(app("theatre"), "src/screens/booking"), { recursive: true });
  const linked = path.join(app("theatre"), "src/ui/SeatPlan");
  symlinkSync("../screens/booking", linked);
  assert.deepEqual([(await catalog("theatre", "--take", "SeatPlan")).refused, readdirSync(linked)], [[{ component: "SeatPlan", code: "outside", place: "src/ui/SeatPlan" }], []]);
  rmSync(linked);
  const taken = await catalog("theatre", "--take", "SeatPlan");
  assert.deepEqual([taken.code, taken.taken[0].place, taken.theme], ["taken", "src/ui/SeatPlan/SeatPlan.tsx", [{ name: "velvet", place: "tailwind.colors", value: "#7a1020" }]]);
  assert.equal(readFileSync(path.join(app("theatre"), "src/ui/SeatPlan/SeatPlan.tsx"), "utf8"), `// nsh-app: taken SeatPlan from the catalog; this copy is yours to change.\n${SEATS}`);
  assert.equal(readFileSync(path.join(app("theatre"), "src/ui/SeatPlan/rows.ts"), "utf8"), "export const rows = 12;\n");
  const clean = await verify("theatre", "after", next);
  assert.deepEqual([clean.code, clean.saved], ["clean", []], "it is not kept a second time");

  assert.equal((await call(["catalog", "--forget", "SeatPlan"])).code, "forgotten");
  assert.equal((await catalog("theatre", "--needs", "SeatPlan")).code, "partly_covered");
  assert.ok(existsSync(path.join(app("theatre"), "src/ui/SeatPlan/SeatPlan.tsx")), "what an app has stays its own");
});

test("writing anew what the catalog has is wrong until the person's reason stands above it", async (t) => {
  const { lease, steps } = await verify("cinema", "before");
  if (steps.audit === "unsupported") return t.skip("no build of the reader for this machine");
  const file = path.join(app("cinema"), "src/ui/BookingDialog.tsx");
  const source = (note = "") => `import { Text, View } from "nsh";\n\n${note}export function BookingDialog() {\n  return <View class="p-4"><Text>x</Text></View>;\n}\n`;
  put(file, source());
  const wrong = await verify("cinema", "after", lease);
  assert.deepEqual([wrong.code, wrong.new.map(({ rule, text }) => [rule, text])], ["new_problems", [["catalog_has_it", "BookingDialog: there is Dialog, the kit"]]]);
  assert.match(wrong.fixes.catalog_has_it, /nsh-app: allow catalog_has_it because/);
  put(file, source("// nsh-app: allow catalog_has_it for cinematic because the page is to look like a film\n"));
  const done = await verify("cinema", "after", lease);
  assert.deepEqual([done.code, done.saved, done.written_instead], ["clean", [{ name: "BookingDialog", look: "cinematic" }], [{ component: "BookingDialog", instead_of: "Dialog", from: "the kit", because: "the page is to look like a film", look: "cinematic" }]]);
  assert.deepEqual((await catalog("theatre", "--needs", "BookingDialog")).other_looks, [{ need: "BookingDialog", component: "BookingDialog", look: "cinematic" }]);
  assert.equal((await catalog("theatre", "--needs", "BookingDialog", "--look", "cinematic")).code, "covered");
});

test("requests about kept components that make no sense", async () => {
  for (const words of [["--take", "A", "--needs", "B"], ["--take", "A", "--forget", "A"], ["--take", ""], ["--take", " , "], ["--forget", ""], ["--take", "../x"], ["--take", "A/B"], ["--forget", "$(id)"], ["--needs", "A", "--look", "Cinematic"], ["--needs", "A", "--look", "../x"], ["--needs", "A", "--look", ""], ["--take", "A", "--prefer", "acme/ui"], ["--take"], ["--take", Array(61).fill("A").join(",")]]) {
    assert.deepEqual([words, (await catalog("cinema", ...words)).code], [words, "bad_request"]);
  }
  assert.equal(existsSync(path.join(home, ".local", "share", "nsh-skills", "components")), false, "nothing is laid down for a question");
});

test("the kept components lie where the person's data goes, also where the state was moved", async (t) => {
  const usual = path.join(home, ".local", "share", "nsh-skills", "components");
  shareReaders(home, path.join(box, "data"));
  put(path.join(box, "all", "state", "settings.json"), '{"discovery":false,"guides":false,"self_update":false}');
  for (const [block, env, place] of [["Hall", { XDG_DATA_HOME: path.join(box, "data") }, path.join(box, "data", "nsh-skills", "components")], ["Stage", { NSH_SKILLS_STATE: path.join(box, "all") }, usual], ["Foyer", { XDG_DATA_HOME: "relative" }, usual]]) {
    const name = `app of ${block}`;
    put(path.join(app(name), "nsh.json"), "{}");
    put(path.join(app(name), "App.tsx"), 'import { mount, View } from "nsh";\nmount(() => <View class="p-4" />);\n');
    const { lease, steps } = await call(["verify", "--target", app(name), "--phase", "before"], env);
    if (steps.audit === "unsupported") return t.skip("no build of the reader for this machine");
    put(path.join(app(name), `src/ui/${block}.tsx`), `import { View } from "nsh";\nexport const ${block} = () => <View class="p-4" />;\n`);
    assert.deepEqual((await call(["verify", "--target", app(name), "--phase", "after", "--lease", lease], env)).saved, [{ name: block, look: null }]);
    assert.ok(existsSync(path.join(place, `part-${block.toLowerCase()}.json`)), place);
  }
  assert.deepEqual(readdirSync(path.join(box, "all")).filter((name) => ["components", "tools", "toolchains", "releases"].includes(name)), [], "nothing that is run or must not be lost goes where the state does");
  assert.equal(readdirSync(box).includes("relative"), false);
});

test("a look at an app as it is changes nothing in it and holds nothing", async (t) => {
  put(path.join(app("cinema"), "src/screens/home/Home.tsx"), 'import { Text } from "nsh";\nexport const Home = () => <Text class="text-xs font-bold">Hi</Text>;\n');
  put(path.join(app("cinema"), "App.tsx"), 'import { mount } from "nsh";\nimport { Home } from "./src/screens/home/Home";\nmount(Home);\n');
  const state = path.join(home, ".local", "state", "nsh-skills", "state");
  const held = (at) => readdirSync(at, { recursive: true }).sort().map((name) => [name, statSync(path.join(at, name)).isFile() ? readFileSync(path.join(at, name), "utf8") : null]);
  const before = [held(app("cinema")), held(state)];
  const seen = await call(["audit", "--target", app("cinema")]);
  if (seen.audit === "unsupported") return t.skip("no build of the reader for this machine");
  assert.deepEqual([seen.status, seen.code, Object.keys(seen.rules).sort(), seen.places], ["ok", "found", ["basic_in_screen", "raw_text_style"], 1]);
  assert.deepEqual([held(app("cinema")), held(state)], before);
  assert.equal((await call(["audit", "--target", app("cinema"), "--rule", "raw_color"])).code, "nothing_found");
  assert.equal((await call(["audit", "--target", app("cinema"), "--rule", "no_such"])).code, "bad_request");
});
