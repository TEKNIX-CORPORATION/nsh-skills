import assert from "node:assert/strict";
import { test } from "node:test";
import { catalog } from "../../skills/nsh-app/scripts/core/catalog.mjs";
import { forgetOwn, keepAll, owedBy, packed } from "../../skills/nsh-app/scripts/core/components.mjs";
import { takeOwn } from "../../skills/nsh-app/scripts/core/take.mjs";
import { createWorld } from "../fakes/world.mjs";

const NOW = "0.11.1";
const LIBRARIES = { 1: "plain-kit", 2: "second-kit", 3: "third-kit" };

/** What the kit gives out: its controls stand on either of two libraries. */
const BUTTON = "// From the kit; x\nexport function Button() {}\n";
const STOCK = { one: `${BUTTON}export const Only = 1;\n`, other: BUTTON, "text.tsx": "// From the kit; x\nexport const Title = 1;\n" };

/** Two apps on one machine. `keep` is what a clean run does with a component. */
function setUp() {
  const world = createWorld();
  world.toolchain.current = { ...world.toolchain.current, version: NOW, build: "bbb" };
  for (const [id, module] of Object.entries(LIBRARIES)) {
    world.chosen.push({ id: Number(id), name: `acme/${module}`, priority: Number(id) });
    world.shipped.push({ id: Number(id), repository: `acme/${module}`, module, commit: `c${id}`, components: [["Dialog", "Input"], ["Gauge"], ["Map"]][id - 1].map((name) => ({ name, specifier: module })) });
  }
  world.app.root = "/work/app-b";
  Object.assign(world.kit, { bases: [{ id: 99, file: "one" }, { id: 98, file: "other" }], text: (name) => STOCK[name] ?? "// From the kit; x\n" });
  world.as_ = (pid) => ({ ...world.as(pid), ...world.as(pid).discovery });
  world.keep = (items, { owner = "one", as = world.as_(100), appKey = `key-${owner}`, job = `keep-${owner}` } = {}) => keepAll(as, { appKey, job, items: [items].flat(), owner, from: `app ${owner}`, version: NOW });
  world.ask = (needs = [], look = null) => catalog(world.as_(100), { target: "/work/app-b", needs, prefer: world.prefer ?? null, look, job: "ask" });
  world.take = (names, look = null) => takeOwn(world.as_(100), { target: "/work/app-b", names, look });
  world.forget = (names, look = null, as = world.as_(100)) => forgetOwn(as, { names, look, job: `forget-${names}` });
  world.records = () => Object.fromEntries(world.kept.store.list("part-").map((key) => [key, world.kept.store.read(key)]));
  world.sets = () => [...world.kept.shelf.sets.keys()];
  return world;
}

/** A shared component as the audit hands it on, with its text. */
function made(name, { text = `export const ${name} = 1;\n`, look = null, fresh = true, preferred = false, files, kit = null, modules = [], reason = null, tokens = [] } = {}) {
  const given = files ?? [{ name: `src/ui/${name}.tsx`, names: [name], links: [], text }];
  const item = { key: `${given[0].name}\0${name}`, name, look, reason, preferred, kit, modules, files: given };
  return { ...item, fresh, ...packed(createWorld().deps, item, new Map(given.map((file) => [file.name, file.text])), tokens) };
}
const saved = (...names) => ({ saved: names.map((name) => ({ name, look: null })), not_saved: [] });
const NOTHING = { saved: [], not_saved: [] };
const refused = (name, code, look = null) => ({ saved: [], not_saved: [{ name, look, code }] });
const textOf = (world, key) => Buffer.from(world.kept.shelf.sets.get(world.records()[key].set).files.get("0")).toString();

test("who may keep what under a name", async () => {
  const world = setUp();
  assert.deepEqual(await world.keep(made("SeatPlan", { text: "a" })), saved("SeatPlan"), "nobody has one");
  assert.deepEqual(await world.keep(made("SeatPlan", { text: "b", fresh: false })), saved("SeatPlan"), "its own app has changed it");
  assert.equal(textOf(world, "part-seatplan"), "b");

  assert.deepEqual(await world.keep(made("SeatPlan", { text: "c" }), { owner: "two" }), refused("SeatPlan", "other_there"), "one that came about without a word on why");
  assert.deepEqual(await world.keep(made("SeatPlan", { text: "c", fresh: false, preferred: true }), { owner: "two" }), refused("SeatPlan", "other_there"), "one that was there before the work and was only changed");
  assert.deepEqual([textOf(world, "part-seatplan"), world.records()["part-seatplan"].owner], ["b", "one"]);
  assert.deepEqual(await world.keep(made("SeatPlan", { text: "c", preferred: true, reason: "too plain for them" }), { owner: "two" }), saved("SeatPlan"), "the person turned the kept one down");
  assert.deepEqual([textOf(world, "part-seatplan"), world.records()["part-seatplan"].owner, world.records()["part-seatplan"].reason], ["c", "two", "too plain for them"]);
  assert.deepEqual(await world.keep(made("SeatPlan", { text: "b2", fresh: false })), refused("SeatPlan", "other_there"), "from then on it is the other app's");

  await world.forget(["SeatPlan"]);
  assert.deepEqual(await world.keep(made("SeatPlan", { text: "d", fresh: false }), { owner: "two" }), NOTHING, "the person does not want it, and a change to it is no reason");
  assert.equal(world.records()["part-seatplan"].gone, true);
  assert.deepEqual(await world.keep(made("SeatPlan", { text: "e" })), saved("SeatPlan"), "a new one may have the name");
  assert.equal(world.sets().length, 1, "nothing lies there that no record leads to");
});

test("each look has a component of its own under the same name", async () => {
  const world = setUp();
  await world.keep(made("Button", { text: "plain", preferred: true }));
  assert.deepEqual(await world.keep(made("Button", { text: "wide", look: "cinematic" }), { owner: "two" }), { saved: [{ name: "Button", look: "cinematic" }], not_saved: [] });
  assert.deepEqual(Object.keys(world.records()).sort(), ["part-button", "part-button-cinematic"]);
  await world.forget(["Button"], "cinematic");
  assert.deepEqual((await world.ask()).written.map(({ name, look }) => [name, look]), [["Button", null]]);
});

test("two apps at once: one has the name, the other hears so", async () => {
  const world = setUp();
  const slow = world.kept.shelf.put;
  world.kept.shelf.put = async (...given) => {
    await world.clock.sleep(300);
    return slow(...given);
  };
  const answers = await Promise.all(["one", "two"].map((owner, at) => world.keep(made("SeatPlan", { text: owner }), { owner, as: world.as_([100, 200][at]) })));
  assert.deepEqual(answers, [saved("SeatPlan"), refused("SeatPlan", "other_there")]);
  assert.deepEqual([textOf(world, "part-seatplan"), world.sets().length], ["one", 1]);
  assert.deepEqual([owedBy(world.store, "key-one"), owedBy(world.store, "key-two")], [{}, {}]);
});

test("what is kept already is not kept again, and going back to an earlier one is a change", async () => {
  const world = setUp();
  await world.keep(made("SeatPlan", { text: "a" }));
  const { at } = world.records()["part-seatplan"];
  world.clock.set("2026-03-11T09:00:00");
  assert.deepEqual(await world.keep(made("SeatPlan", { text: "a" })), NOTHING);
  assert.equal(world.records()["part-seatplan"].at, at);
  await world.keep(made("SeatPlan", { text: "b", fresh: false }));
  assert.deepEqual(await world.keep(made("SeatPlan", { text: "a", fresh: false })), saved("SeatPlan"));
  assert.deepEqual([textOf(world, "part-seatplan"), world.sets().length], ["a", 1]);
});

test("a set that is damaged is not given out, and any app may put a good one there", async () => {
  const world = setUp();
  await world.keep([made("SeatPlan"), made("Legend")]);
  for (const id of world.sets()) world.kept.shelf.spoil(id);
  const answer = await world.ask(["SeatPlan"]);
  assert.deepEqual([answer.use, answer.missing.length], [[], 1]);
  assert.deepEqual((await world.take(["SeatPlan"])).refused, [{ component: "SeatPlan", code: "damaged" }]);
  assert.deepEqual(await world.keep(made("SeatPlan")), saved("SeatPlan"), "also when it is the very same");
  assert.deepEqual(await world.keep(made("Legend", { text: "other" }), { owner: "two" }), saved("Legend"));
  assert.equal((await world.ask(["SeatPlan", "Legend"])).code, "covered");
});

test("a record nobody can read stands for itself: its name is not used, and no set is taken away", async () => {
  const spoil = {
    "no files": { files: [] },
    "a file that is none": { files: [null] },
    "a place outside": { files: [{ path: "../../x.tsx", names: [] }] },
    "a component with more in its name": { files: [{ path: "x.tsx", names: ["A from the catalog\nboom()"] }] },
    "a folder outside": { folder: "../legacy" },
    "a folder below another": { folder: "a/b" },
    "the shared folder itself": { folder: "." },
    "tokens that are none": { tokens: [{ name: 1 }] },
    "modules that are none": { modules: [null] },
    "blocks that are none": { kit: { "text.tsx": [null] } },
    "a look that is none": { look: ["cinematic"] },
  };
  const odd = { nothing: "", "a later format": JSON.stringify({ format: 2 }), "a list": "[]", ...spoil };
  for (const [what, text] of Object.entries(odd)) {
    const world = setUp();
    await world.keep([made("SeatPlan"), made("Legend")]);
    world.kept.store.files.set("part-seatplan", typeof text === "string" ? text : JSON.stringify({ ...world.records()["part-seatplan"], ...text }));
    assert.deepEqual((await world.ask()).written.map(({ name }) => name), ["Legend"], what);
    assert.deepEqual((await world.take(["SeatPlan"])).refused, [{ component: "SeatPlan", code: "not_in_catalog" }], what);
    assert.deepEqual(await world.keep(made("SeatPlan", { text: "new" })), refused("SeatPlan", "unreadable"), what);
    assert.deepEqual((await world.forget(["SeatPlan"])).refused, [{ component: "SeatPlan", code: "unreadable" }], what);
    await world.keep(made("Legend", { text: "changed", fresh: false }));
    assert.equal(world.sets().length, 3, `${what}: one of these may be the one it leads to`);
  }
});

test("cut short at any point, the next clean run finishes it and leaves nothing lying about", async () => {
  for (const [what, cut] of Object.entries({
    "after the files": (world) => (world.kept.store.write = () => new Promise(() => {})),
    "after the record": (world) => (world.kept.shelf.list = () => new Promise(() => {})),
  })) {
    const world = setUp();
    await world.keep(made("SeatPlan", { text: "a" }));
    const { write } = world.kept.store;
    const { list } = world.kept.shelf;
    const item = made("SeatPlan", { text: "b", fresh: false });
    cut(world);
    if (what === "after the files") {
      world.kept.store.write = (key, value) => {
        if (key.startsWith("part-")) throw Object.assign(new Error("gone"), { code: "KILLED" });
        return write(key, value);
      };
      await world.keep(item);
      assert.deepEqual([textOf(world, "part-seatplan"), world.sets().length], ["a", 1], "nothing half done is given out");
    } else {
      void world.keep(item);
      await world.clock.sleep(1);
      assert.equal(world.sets().length, 2);
      // Its process has ended, and with it what it held.
      world.processes.table.delete(100);
      world.processes.table.set(100, "start-again");
    }
    assert.deepEqual(owedBy(world.store, "key-one"), { [item.key]: false }, what);
    Object.assign(world.kept.store, { write });
    Object.assign(world.kept.shelf, { list });
    await world.keep(item, { as: world.as_(200) });
    assert.deepEqual([textOf(world, "part-seatplan"), world.sets().length, owedBy(world.store, "key-one")], ["b", 1, {}], what);
  }
});

test("trouble with keeping is told, is owed, and passes", async () => {
  const world = setUp();
  const item = made("SeatPlan");
  for (const code of ["no_room", "denied", "failed"]) {
    world.kept.shelf.putCode = code;
    assert.deepEqual(await world.keep(item), refused("SeatPlan", code));
    assert.deepEqual(owedBy(world.store, "key-one"), { [item.key]: true }, code);
  }
  world.kept.shelf.putCode = null;
  const { write } = world.kept.store;
  for (const [given, code] of [["ENOSPC", "no_room"], ["EROFS", "denied"], [undefined, "failed"]]) {
    world.kept.store.write = (key, value) => {
      if (key.startsWith("part-")) throw Object.assign(new Error("no"), { code: given });
      write(key, value);
    };
    assert.deepEqual(await world.keep(item), refused("SeatPlan", code));
  }
  world.kept.store.write = write;

  const other = world.as_(200);
  assert.ok(other.components.lock.acquire("theirs"));
  assert.deepEqual(await world.keep(item), refused("SeatPlan", "busy"), "somebody holds on to it for longer than is waited");
  assert.deepEqual(owedBy(world.store, "key-one"), { [item.key]: true });
  assert.deepEqual((await world.forget(["SeatPlan"])).code, "busy");
  other.components.lock.release("theirs");

  world.kept.store.broken = true;
  assert.deepEqual(await world.keep(item), refused("SeatPlan", "failed"), "a place that throws");
  assert.equal((await world.forget(["SeatPlan"])).status, "failed");
  world.kept.store.broken = false;
  assert.deepEqual(await world.keep(item), saved("SeatPlan"));
  assert.deepEqual(owedBy(world.store, "key-one"), {});
  // What another try would not change is not owed.
  await world.keep(made("SeatPlan", { text: "x" }), { owner: "two" });
  assert.deepEqual(owedBy(world.store, "key-two"), {});
});

test("one of several that cannot be kept does not hold up the others", async () => {
  const world = setUp();
  // Fewer letters than are allowed, and more than that on a disk.
  const heavy = made("Atlas", { text: "ế".repeat(200 * 1024) });
  assert.deepEqual(await world.keep([heavy, made("SeatPlan")]), { saved: [{ name: "SeatPlan", look: null }], not_saved: [{ name: "Atlas", look: null, code: "too_large" }] });
});

test("what was written in place of another comes before the libraries, and what belongs to a look only where that is asked for", async () => {
  const world = setUp();
  assert.deepEqual((await world.ask(["Modal"])).use.map((item) => item.module), ["plain-kit"]);
  await world.keep(made("Dialog", { preferred: true, reason: "the shadow is ugly" }));
  await world.keep(made("Input", { look: "cinematic" }));
  const usual = await world.ask(["Modal", "Input"]);
  assert.deepEqual(usual.use, [{ need: "Modal", component: "Dialog", take: true, look: null, from: "app one" }, { need: "Input", component: "Input", import: "plain-kit", module: "plain-kit" }]);
  assert.deepEqual([usual.take, usual.other_looks], [["Dialog"], []], "nothing is missing, so there is nothing to look for elsewhere");
  const styled = await world.ask(["Modal", "Input"], "cinematic");
  assert.deepEqual(styled.use.map(({ component, look, take }) => [component, look, take]), [["Dialog", null, true], ["Input", "cinematic", true]]);
  assert.deepEqual([styled.add, styled.code], [[], "covered"]);

  await world.keep(made("SeatPlan", { look: "cinematic" }));
  await world.keep(made("Marquee", { look: "poster" }));
  assert.deepEqual([styled.same_look, usual.same_look], [[], []]);
  assert.deepEqual([(await world.ask(["HeroInput"], "cinematic")).same_look, (await world.ask(["Input"], "cinematic")).same_look], [["SeatPlan"], ["SeatPlan"]], "under whatever name, and not what is offered already");
  await world.forget(["Marquee"], "poster");
  assert.deepEqual((await world.ask(["Seat plan"])).other_looks, [{ need: "Seat plan", component: "SeatPlan", look: "cinematic" }]);
  assert.deepEqual((await world.ask()).written.map(({ name, look, from, reason }) => [name, look, from, reason]).sort(), [["Dialog", null, "app one", "the shadow is ugly"], ["Input", "cinematic", "app one", null], ["SeatPlan", "cinematic", "app one", null]]);

  world.prefer = "acme/plain-kit";
  assert.deepEqual((await world.ask(["Modal"])).use.map((item) => item.module), ["plain-kit"], "a library the person names wins over all of it");
});

test("the switch: nothing is offered and nothing brought, and the libraries still are", async () => {
  const world = setUp();
  await world.keep(made("Dialog", { preferred: true }));
  world.store.write("settings", { components: false });
  const answer = await world.ask(["Dialog"]);
  assert.deepEqual([answer.use[0].module, (await world.ask()).written], ["plain-kit", []]);
  assert.deepEqual(await world.take(["Dialog"]), { status: "failed", code: "switched_off" });
});

test("what a kept component needs counts as one of the two libraries an app may have", async () => {
  const world = setUp();
  const origin = (module) => `https://example.com/acme/${module}`;
  const map = made("RouteMap", { modules: [{ name: "third-kit", origin: origin("third-kit"), version: null, commit: "c3" }] });
  await world.keep(map);
  const alone = await world.ask(["RouteMap"]);
  assert.deepEqual([alone.use[0].take, alone.add.map((item) => item.module)], [true, ["third-kit"]]);
  const both = await world.ask(["RouteMap", "Dialog", "Gauge"]);
  assert.deepEqual([both.add.map((item) => item.module).sort(), both.missing.map(({ need }) => need)], [["plain-kit", "third-kit"], ["Gauge"]]);

  world.app.dependencies = ["plain-kit", "second-kit"];
  world.lock = { state: "read", packages: ["plain-kit", "second-kit"].map((name, at) => ({ name, version: null, origin: origin(name), commit: `c${at + 1}`, native: false })) };
  assert.deepEqual((await world.ask(["RouteMap"])).use, [], "there is no room for a third");
  assert.deepEqual((await world.take(["RouteMap"])).refused, [{ component: "RouteMap", code: "too_many_libraries" }]);

  world.app.dependencies = ["third-kit"];
  world.lock.packages = [{ name: "third-kit", version: null, origin: "https://example.com/somebody/third-kit", commit: "c3", native: false }];
  assert.deepEqual((await world.ask(["RouteMap"])).use, [], "a library of the same name from elsewhere");
  assert.deepEqual((await world.take(["RouteMap"])).refused, [{ component: "RouteMap", code: "other_library" }]);
  world.lock.packages[0].origin = origin("third-kit");
  const there = await world.take(["RouteMap"]);
  assert.deepEqual([there.code, there.add], ["taken", []]);

  world.app.dependencies = [];
  world.lock.packages = [];
  await world.keep(made("Sky", { modules: [{ name: "nobody-knows", origin: "registry", version: "1.0.0", commit: null }] }));
  assert.deepEqual((await world.take(["Sky"])).refused, [{ component: "Sky", code: "library_unknown" }]);
});

test("one that was written for a newer toolchain is not offered to an app that stays behind", async () => {
  const world = setUp();
  await world.keep(made("SeatPlan"));
  world.toolchain.current = { ...world.toolchain.current, version: "0.10.9", build: "aaa" };
  assert.equal((await world.ask(["SeatPlan"])).missing.length, 1);
  assert.deepEqual((await world.take(["SeatPlan"])).refused, [{ component: "SeatPlan", code: "newer_toolchain" }]);
});

const PLAN = [
  { name: "src/ui/seats/SeatPlan.tsx", names: ["SeatPlan"], text: 'import { Button } from "../primitives";\nimport {\n  shape,\n} from "@ui/seats/shape";\nimport "nsh";\nexport const SeatPlan = (said = "@ui/seats/shape") => said;\n', links: [{ from: "../primitives", at: 24, to: "src/ui/primitives.tsx", kit: "primitives.tsx" }, { from: "@ui/seats/shape", at: 66, to: "src/ui/seats/shape.ts", kit: null }] },
  { name: "src/ui/seats/shape.ts", names: [], text: 'export { a as shape } from "../lib/a";\n', links: [{ from: "../lib/a", at: 28, to: "src/ui/lib/a.ts", kit: null }] },
  { name: "src/ui/lib/a.ts", names: [], text: "export const a = 1;\n", links: [] },
];
const withKit = (world, place = "src/ui") => {
  for (const [name, stock] of [["text.tsx", "text.tsx"], ["index.ts", "index.ts"], ["primitives.tsx", "one"]]) world.files.set(`${place}/${name}`, world.kit.text(stock));
  world.project.files = [...world.files.keys()];
};

test("taken into an app it lies in a folder of its own, and finds the kit wherever that is there", async () => {
  for (const place of ["src/ui", "src/ui/kit"]) {
    const world = setUp();
    await world.keep(made("SeatPlan", { files: PLAN, kit: { "primitives.tsx": ["Button"] } }));
    assert.deepEqual((await world.take(["SeatPlan"])).refused, [{ component: "SeatPlan", code: "needs_kit" }]);
    withKit(world, place);
    const answer = await world.take(["seat plan"]);
    assert.deepEqual([answer.status, answer.code, answer.taken], ["ok", "taken", [{ component: "SeatPlan", look: null, place: "src/ui/SeatPlan/seats/SeatPlan.tsx", added: ["src/ui/SeatPlan/seats/shape.ts", "src/ui/SeatPlan/lib/a.ts", "src/ui/SeatPlan/seats/SeatPlan.tsx"] }]], "its own file comes last");
    const to = place === "src/ui" ? "../../primitives" : "../../kit/primitives";
    assert.equal(world.files.get("src/ui/SeatPlan/seats/SeatPlan.tsx"), `// nsh-app: taken SeatPlan from the catalog; this copy is yours to change.\nimport { Button } from "${to}";\nimport {\n  shape,\n} from "./shape";\nimport "nsh";\nexport const SeatPlan = (said = "@ui/seats/shape") => said;\n`, "only what an import says is written anew");
    assert.equal(world.files.get("src/ui/SeatPlan/seats/shape.ts"), PLAN[1].text);
  }
});

test("the app's own names for colours and sizes go along with what uses them, and an app that has them is not told", async () => {
  const world = setUp();
  const at = (place) => (name) => ({ name, place, value: `${name}!` });
  const tokens = [...["ember", "brand", "ember-glow", "ink", "veil", "night"].map(at("tailwind.colors")), ...["wide"].map(at("tailwind.breakpoints")), at("theme.cssVars.light")("up"), at("theme.cssVars.dark")("up"), at("theme.cssVars.theme")("gap-card"), { ...at("tailwind.colors")("huge"), value: "x".repeat(2000) }];
  const text = 'const a = "border-ember/60 bg-brand-500 wide:p-4 p-(--gap-card) text-huge"; const b = token("up"); // the ink is not veiled\n';
  assert.deepEqual(made("Glow", { text, tokens }).tokens.map(({ name, place }) => `${place} ${name}`), ["tailwind.colors ember", "tailwind.colors brand", "tailwind.breakpoints wide", "theme.cssVars.light up", "theme.cssVars.dark up", "theme.cssVars.theme gap-card"]);
  await world.keep(made("Glow", { text, tokens }));
  world.project.tokens = [{ name: "brand", place: "tailwind.colors", value: "#000" }];
  const { theme } = await world.take(["Glow"]);
  assert.deepEqual([theme.length, theme[0], theme.some(({ name }) => name === "brand")], [5, { name: "ember", place: "tailwind.colors", value: "ember!" }, false]);
  world.project.tokens = [{ name: "brand", place: "tailwind.breakpoints", value: "40rem" }, { name: "ember", place: "theme.cssVars.dark", value: "#000" }];
  world.files.clear();
  const shown = async (...held) => {
    world.project.tokens = held.map(([name, place]) => ({ name, place, value: "#000" }));
    world.files.clear();
    return (await world.take(["Glow"])).theme.map(({ name, place }) => `${place.split(".").at(-1)} ${name}`);
  };
  assert.deepEqual((await world.take(["Glow"])).theme.map(({ name }) => name), ["ember", "brand", "wide", "up", "up", "gap-card"], "a width of that name is no colour, and a colour in the dark is none by day");
  const [LIGHT, DARK] = ["theme.cssVars.light", "theme.cssVars.dark"];
  assert.deepEqual(await shown(["ember", LIGHT], ["ember", DARK], ["brand", "theme.cssVars.theme"], ["up", LIGHT]), ["breakpoints wide", "dark up", "theme gap-card"], "both modes are all there is, and one of them is not");
  assert.deepEqual(await shown(["up", "tailwind.colors"], ["ember", "tailwind.colors"], ["brand", "tailwind.colors"]), ["breakpoints wide", "theme gap-card"], "one for no mode is there for both");
  // The colour was changed, and nothing else.
  assert.deepEqual(await world.keep(made("Glow", { text, tokens: [{ ...tokens[0], value: "#fff" }, ...tokens.slice(1)], fresh: false })), saved("Glow"));
});

test("asked for by a name that is not quite it, what was kept is named", async () => {
  const world = setUp();
  await world.keep([made("SeatPlan"), made("Legend"), made("SeatFilm", { look: "cinematic" })]);
  assert.deepEqual((await world.ask(["SeatMap", "In"])).missing, [{ need: "SeatMap", near: ["SeatPlan"] }, { need: "In", near: ["Input"] }]);
});

test("an app whose shared folder is elsewhere gets it there", async () => {
  const world = setUp();
  await world.keep(made("SeatPlan"));
  world.project = { ...world.project, files: ["app/Main.tsx", "app/screens/Home.tsx"], entry: "app/Main.tsx" };
  assert.equal((await world.take(["SeatPlan"])).taken[0].place, "app/ui/SeatPlan/SeatPlan.tsx");
});

test("taking never writes over anything, and goes on where it was cut short", async () => {
  const world = setUp();
  withKit(world);
  await world.keep(made("SeatPlan", { files: PLAN, kit: { "primitives.tsx": ["Button"] } }));
  Object.assign(world, { addsOnly: 1, addCode: "denied" });
  assert.deepEqual((await world.take(["SeatPlan"])).refused, [{ component: "SeatPlan", code: "denied", place: "src/ui/SeatPlan" }]);
  assert.equal(world.files.has("src/ui/SeatPlan/seats/SeatPlan.tsx"), false, "what would not work yet is not there yet");
  world.addsOnly = 99;
  assert.deepEqual((await world.take(["SeatPlan"])).taken[0].added, ["src/ui/SeatPlan/lib/a.ts", "src/ui/SeatPlan/seats/SeatPlan.tsx"]);
  assert.deepEqual((await world.take(["SeatPlan"])).taken[0].added, []);

  const main = "src/ui/SeatPlan/seats/SeatPlan.tsx";
  const mine = world.files.get(main).replace("said", "mine");
  world.files.delete("src/ui/SeatPlan/lib/a.ts");
  assert.deepEqual((await world.take(["SeatPlan"])).taken[0].added, ["src/ui/SeatPlan/lib/a.ts"], "a file of it that went missing");
  world.files.set(main, mine);
  assert.deepEqual([(await world.take(["SeatPlan"])).taken[0].added, world.files.get(main)], [[], mine], "changed since: it stays changed");

  await world.keep(made("Legend"));
  world.files.set("src/ui/Legend/Legend.tsx", "export const Legend = 2;\n");
  const answer = await world.take(["Legend", "Nothing", "SeatPlan"]);
  assert.deepEqual([answer.status, answer.code, answer.refused, answer.taken.length], ["degraded", "partly_taken", [{ component: "Legend", code: "name_taken", place: "src/ui/Legend" }, { component: "Nothing", code: "not_in_catalog" }], 1]);
  assert.equal(world.files.get("src/ui/Legend/Legend.tsx"), "export const Legend = 2;\n");
});

test("nothing is brought that would come between an import and what it leads to", async () => {
  const world = setUp();
  const files = [{ ...PLAN[1], text: "export const shape = 1;\n", links: [], name: "src/ui/look/seats/index.ts" }, { name: "src/ui/look/row.ts", names: [], text: "export const row = 1;\n", links: [] }, { ...PLAN[0], name: "src/ui/look/Plan.tsx", names: ["Plan"], text: 'import "./seats";\nimport "./row";\nexport const Plan = 1;\n', links: [{ from: "./seats", at: 8, to: "src/ui/look/seats/index.ts", kit: null }, { from: "./row", at: 26, to: "src/ui/look/row.ts", kit: null }] }].reverse();
  await world.keep(made("Plan", { files }));
  const folder = world.records()["part-plan"].folder;
  for (const theirs of ["row.tsx", "row/index.tsx", "row/index.ts", "seats.tsx", "seats/index.tsx", "Plan.ts", "Plan/index.ts"]) {
    world.files.clear();
    world.files.set(`src/ui/${folder}/${theirs}`, "theirs");
    const answer = await world.take(["Plan"]);
    assert.deepEqual([answer.refused, [...world.files]], [[{ component: "Plan", code: "name_taken", place: `src/ui/${folder}` }], [[`src/ui/${folder}/${theirs}`, "theirs"]]], theirs);
  }
  world.files.clear();
  for (const theirs of ["rows.tsx", "row.test.tsx", "seats/shape.tsx", "row/deep/index.ts"]) world.files.set(`src/ui/${folder}/${theirs}`, "theirs");
  assert.equal((await world.take(["Plan"])).taken[0].added.length, 3, "what only looks like it is in nobody's way");
  world.files.set(`src/ui/${folder}/row.tsx`, "theirs");
  assert.deepEqual((await world.take(["Plan"])).taken[0].added, [], "what came there later is the app's own affair");
});

test("a component that has two files under one name in itself is brought as it was", async () => {
  const world = setUp();
  const files = [{ name: "src/ui/seats/Plan.tsx", names: ["Plan"], text: 'import "./row";\nimport "./row/index";\nexport const Plan = 1;\n', links: [{ from: "./row", at: 8, to: "src/ui/seats/row.ts", kit: null }, { from: "./row/index", at: 24, to: "src/ui/seats/row/index.ts", kit: null }] }, { name: "src/ui/seats/row.ts", names: [], text: "export {};\n", links: [] }, { name: "src/ui/seats/row/index.ts", names: [], text: "export {};\n", links: [] }];
  await world.keep(made("Plan", { files }));
  assert.equal((await world.take(["Plan"])).taken[0].added.length, 3);
});

test("replaced by another session between being found and being read, the new one is taken", async () => {
  const world = setUp();
  await world.keep(made("SeatPlan", { text: "old" }));
  const { read } = world.kept.shelf;
  world.kept.shelf.read = async (id) => {
    world.kept.shelf.read = read;
    await world.keep(made("SeatPlan", { text: "new", fresh: false }), { as: world.as_(200) });
    return read(id);
  };
  await world.take(["SeatPlan"]);
  assert.match(world.files.get("src/ui/SeatPlan/SeatPlan.tsx"), /new$/);
});

test("nothing is taken into what is no app", async () => {
  const world = setUp();
  world.app.kind = "none";
  assert.equal((await world.take(["SeatPlan"])).code, "not_an_app");
  world.app.kind = "broken";
  assert.equal((await world.take(["SeatPlan"])).code, "fix_manifest");
});

test("what the person does not want any more is offered to no app, and the others stay", async () => {
  const world = setUp();
  await world.keep([made("SeatPlan"), made("Legend")]);
  assert.deepEqual(await world.forget(["seat-plan", "Nothing"]), { status: "degraded", code: "partly_forgotten", forgotten: ["SeatPlan"], refused: [{ component: "Nothing", code: "not_in_catalog" }] });
  assert.deepEqual((await world.ask()).written.map(({ name }) => name), ["Legend"]);
  assert.deepEqual((await world.take(["SeatPlan"])).refused, [{ component: "SeatPlan", code: "not_in_catalog" }]);
  assert.deepEqual((await world.forget(["Legend"])).code, "forgotten");
  assert.equal((await world.forget(["Legend"])).code, "partly_forgotten");
});

test("a session that slept in the middle still has its turn, wherever that was and whatever the machine can tell of it", async () => {
  const HOUR = 60 * 60 * 1000;
  for (const dated of [true, false]) {
    for (const where of ["put", "list", "drop"]) {
      const what = `${where}, ${dated ? "with" : "without"} the time its process began`;
      const world = setUp();
      if (!dated) for (const pid of [100, 200]) world.processes.table.set(pid, null);
      await world.keep(made("Legend", { text: "one" }));
      const real = world.kept.shelf[where];
      let early;
      await new Promise((asleep) => {
        world.kept.shelf[where] = async (...given) => {
          world.kept.shelf[where] = real;
          asleep();
          await world.clock.sleep(9 * HOUR);
          return real(...given);
        };
        early = world.keep(made("Legend", { text: "two", fresh: false }));
      });
      await world.clock.sleep(8 * HOUR);
      const other = () => world.keep(made("Legend", { text: "one", preferred: true }), { owner: "two", as: world.as_(200) });
      assert.deepEqual(await other(), refused("Legend", "busy"), what);
      assert.deepEqual([await early, textOf(world, "part-legend"), world.sets().length], [saved("Legend"), "two", 1], what);
      assert.deepEqual([await other(), textOf(world, "part-legend"), world.sets().length], [saved("Legend"), "one", 1], what);
    }
  }
});

test("a set that is whole in itself and not the one that was noted is laid down anew", async () => {
  const world = setUp();
  const hall = () => made("Hall", { files: [{ name: "src/ui/Hall.tsx", names: ["Hall"], text: "export const Hall = 1;\n", links: [] }, { name: "src/ui/rows.ts", names: [], text: "rows", links: [] }] });
  await world.keep(hall());
  for (const [at, names] of [["0"], ["0", "2"], ["0", "1", "2"]].entries()) {
    const [id] = world.sets();
    world.kept.shelf.sets.set(id, { files: new Map(names.map((name) => [name, Buffer.from("rows")])), at: 0 });
    world.files.clear();
    assert.deepEqual([(await world.ask(["Hall"])).use, (await world.take(["Hall"])).refused], [[], [{ component: "Hall", code: "damaged" }]], names.join());
    assert.deepEqual(await world.keep(hall(), { job: `the next ${at}` }), saved("Hall"));
    assert.deepEqual([(await world.ask(["Hall"])).code, (await world.take(["Hall"])).code, world.sets().length], ["covered", "taken", 1]);
  }
});

test("forgotten by another session while it is being taken, the others are brought all the same", async () => {
  const world = setUp();
  await world.keep([made("SeatPlan", { look: "cinematic", text: "a film" }), made("SeatPlan", { text: "export const SeatPlan = 1;\n" }), made("Legend")]);
  const { read } = world.kept.shelf;
  world.kept.shelf.read = async () => {
    world.kept.shelf.read = read;
    await world.forget(["SeatPlan"], "cinematic", world.as_(200));
    return null;
  };
  const answer = await world.take(["SeatPlan", "Legend"], "cinematic");
  assert.deepEqual([answer.code, answer.taken.map(({ component, look }) => [component, look])], ["taken", [["SeatPlan", null], ["Legend", null]]]);
});

test("files and what is noted of them have to be as many", async () => {
  const world = setUp();
  await world.keep(made("SeatPlan"));
  const record = world.records()["part-seatplan"];
  world.kept.store.write("part-seatplan", { ...record, files: [{ path: "rows.ts", names: [] }, ...record.files] });
  assert.deepEqual([(await world.ask(["SeatPlan"])).use, (await world.take(["SeatPlan"])).refused, world.files.size], [[], [{ component: "SeatPlan", code: "damaged" }], 0]);
  assert.deepEqual(await world.keep(made("SeatPlan")), saved("SeatPlan"), "and its app may put it right");
});

test("a copy that is not whole any more is not mended with the files of another one", async () => {
  const world = setUp();
  const helped = (helper) => made("SeatPlan", { fresh: helper === "Old", files: [{ name: "src/ui/SeatPlan.tsx", names: ["SeatPlan"], text: `import "./${helper}";\nexport const SeatPlan = 1;\n`, links: [{ from: `./${helper}`, at: 8, to: `src/ui/${helper}.ts`, kit: null }] }, { name: `src/ui/${helper}.ts`, names: [], text: helper, links: [] }] });
  await world.keep(helped("Old"));
  await world.take(["SeatPlan"]);
  world.files.delete("src/ui/SeatPlan/Old.ts");
  await world.keep(helped("New"));
  const before = [...world.files];
  assert.deepEqual((await world.take(["SeatPlan"])).refused, [{ component: "SeatPlan", code: "name_taken", place: "src/ui/SeatPlan" }]);
  assert.deepEqual([...world.files], before);
  // Its own file is as it was brought, and one it needs is not.
  world.files.clear();
  await world.keep(made("Hall", { files: [{ name: "src/ui/Hall.tsx", names: ["Hall"], text: "export const Hall = 1;\n", links: [] }, { name: "src/ui/rows.ts", names: [], text: "rows", links: [] }, { name: "src/ui/fmt.ts", names: [], text: "fmt", links: [] }] }));
  await world.take(["Hall"]);
  world.files.set("src/ui/Hall/rows.ts", "my rows");
  assert.deepEqual((await world.take(["Hall"])).taken[0].added, []);
  world.files.delete("src/ui/Hall/fmt.ts");
  assert.deepEqual([(await world.take(["Hall"])).refused[0].code, world.files.has("src/ui/Hall/fmt.ts")], ["name_taken", false]);
  // Taken once, and by now the file has something else in it.
  world.files.clear();
  await world.take(["SeatPlan"]);
  world.files.set("src/ui/SeatPlan/SeatPlan.tsx", "// nsh-app: taken SeatPlan from the catalog; this copy is yours to change.\nexport const Hall = 1;\n");
  assert.equal((await world.take(["SeatPlan"])).refused[0].code, "name_taken");
});

test("what is brought is what was offered, also where the one for the look cannot be had", async () => {
  const world = setUp();
  await world.keep(made("SeatPlan", { text: "plain" }));
  await world.keep(made("SeatPlan", { text: "styled", look: "cinematic", kit: { "text.tsx": ["Title"] } }));
  const { use } = await world.ask(["SeatPlan"], "cinematic");
  assert.deepEqual([use[0].look, (await world.take(["SeatPlan"], "cinematic")).taken.map(({ look }) => look)], [null, [null]], "there is no kit to be had here");

  // With a library for it, the kit only has to be brought first.
  const other = setUp();
  await other.keep(made("SeatPlan", { text: "plain" }));
  await other.keep(made("SeatPlan", { text: "styled", look: "cinematic", kit: { "text.tsx": ["Title"] } }));
  other.kit.bases = [{ id: 1, file: "one" }];
  assert.equal((await other.ask(["SeatPlan"], "cinematic")).use[0].look, "cinematic");
  assert.deepEqual((await other.take(["SeatPlan"], "cinematic")).refused, [{ component: "SeatPlan", code: "needs_kit" }]);
  withKit(other);
  assert.equal((await other.take(["SeatPlan"], "cinematic")).taken[0].look, "cinematic");
});

test("a component is not brought where the kit lacks what it draws, and none is offered that no kit has", async () => {
  const world = setUp();
  withKit(world);
  world.kit.bases = [{ id: 1, file: "one" }, { id: 2, file: "other" }];
  await world.keep([made("Hero", { kit: { "text.tsx": ["Title"], "primitives.tsx": ["Button"] } }), made("Odd", { kit: { "text.tsx": ["Glow"] } }), made("Half", { kit: { "primitives.tsx": ["Only"] } }), made("Away", { kit: { "../x.tsx": [] } })]);
  assert.deepEqual((await world.ask(["Hero", "Odd", "Half"])).use.map(({ component }) => component), ["Hero"]);
  const { files } = world;
  const text = files.get("src/ui/text.tsx");
  files.set("src/ui/text.tsx", text.replace("Title", "Headline"));
  assert.deepEqual((await world.take(["Hero"])).refused, [{ component: "Hero", code: "kit_changed", needs: [{ name: "Title", file: "text.tsx" }] }]);
  files.delete("src/ui/text.tsx");
  assert.deepEqual((await world.take(["Hero"])).refused, [{ component: "Hero", code: "needs_kit" }], "the marked files that are there are not all of it");
  files.set("src/ui/text.tsx", 'const Title = 1;\nexport type { A } from "./types";\nexport {\n  type B,\n  Title as default,\n  Title,\n};\n');
  assert.equal((await world.take(["Hero"])).code, "taken", "however it is given out");
});

test("a library of another release: an older one than it was written on is refused, any other is told of", async () => {
  const world = setUp();
  const registry = { id: 7, repository: "acme/widgets", module: "widgets", version: "1.4.0", components: [{ name: "Knob", specifier: "widgets" }] };
  world.shipped.push(registry);
  world.chosen.push({ id: 7, name: "acme/widgets", priority: 7 });
  const on = (name, module) => made(name, { text: name, modules: [module] });
  await world.keep([on("Dial", { name: "widgets", origin: "registry", version: "1.4.1", commit: null }), on("Meter", { name: "widgets", origin: "registry", version: "1.3.0", commit: null }), on("Pad", { name: "plain-kit", origin: "https://example.com/acme/plain-kit", version: null, commit: "older" }), on("Same", { name: "plain-kit", origin: "https://example.com/acme/plain-kit", version: null, commit: "c1" })]);
  assert.deepEqual((await world.ask(["Dial"])).use, [], "nor would the one that can be added do");
  const answer = await world.take(["Dial", "Meter", "Pad", "Same"]);
  assert.deepEqual([answer.refused, answer.made_with], [[{ component: "Dial", code: "older_library" }], [{ component: "Meter", module: "widgets", version: "1.3.0", commit: null }, { component: "Pad", module: "plain-kit", version: null, commit: "older" }]]);
  world.app.dependencies = ["widgets"];
  world.lock = { state: "read", packages: [{ name: "widgets", version: "2.0.0", origin: "registry", commit: null, native: false }] };
  assert.equal((await world.take(["Dial"])).code, "taken");
});

test("a library counts once however many need it, and one name stands for one library", async () => {
  const world = setUp();
  world.app.dependencies = ["second-kit"];
  world.lock = { state: "read", packages: [{ name: "second-kit", version: null, origin: "https://example.com/acme/second-kit", commit: "c2", native: false }] };
  withKit(world);
  world.kit.bases = [{ id: 1, file: "one" }];
  const base = { name: "plain-kit", origin: "https://example.com/acme/plain-kit", version: null, commit: "c1" };
  await world.keep(made("Hero", { kit: { "text.tsx": ["Title"] }, modules: [base] }));
  const { use, add } = await world.ask(["Hero"]);
  assert.deepEqual([use.length, add.map(({ module }) => module)], [1, ["plain-kit"]], "it needs it itself, and the kit does");
  assert.equal((await world.take(["Hero"])).code, "taken");

  const twins = setUp();
  twins.shipped.push({ id: 8, repository: "else/plain-kit", module: "plain-kit", commit: "c8", components: [{ name: "Knob", specifier: "plain-kit" }] });
  twins.chosen.push({ id: 8, name: "else/plain-kit", priority: 8 });
  await twins.keep([made("Hero", { modules: [base] }), made("Dial", { text: "dial", modules: [{ ...base, origin: "https://example.com/else/plain-kit", commit: "c8" }] })]);
  const both = await twins.ask(["Hero", "Dial"]);
  assert.deepEqual([both.use.map(({ component }) => component), both.add.length, both.missing.map(({ need }) => need)], [["Hero"], 1, ["Dial"]]);
  const taken = await twins.take(["Hero", "Dial"]);
  assert.deepEqual([taken.add.length, taken.refused], [1, [{ component: "Dial", code: "other_library" }]]);
});
