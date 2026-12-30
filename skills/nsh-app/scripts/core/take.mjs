/** Brings kept components into an app. There they are the app's own, like the kit's blocks. */
import { heldBy, offer, roomFor, sourcesFor } from "./catalog.mjs";
import { isWhole, markOf, recordsIn, standing, switchedOffOwn, takenIn, unpacked } from "./components.mjs";
import { kitIn, sharedPlace } from "./kit.mjs";
import { givenIn } from "./modules.mjs";
import { plain } from "./names.mjs";
import { appAt } from "./target.mjs";

/** The record that goes by a name in this one look, or in none, and what is kept of it. */
async function find({ components }, name, look) {
  const read = () => recordsIn(components).list.map(({ record }) => record).find((record) => !record.gone && record.look === look && plain(record.name) === plain(name));
  const record = read();
  if (!record) return { code: "not_in_catalog" };
  const load = async ({ set, files }) => {
    const bundle = await components.shelf.read(set);
    return bundle && isWhole({ files }, [...bundle.keys()]) ? bundle : null;
  };
  const bundle = await load(record);
  if (bundle) return { code: null, record, bundle };
  // Another session may have replaced it between the two, or forgotten it.
  const again = read();
  if (!again) return { code: "not_in_catalog" };
  const second = await load(again);
  return second ? { code: null, record: again, bundle: second } : { code: "damaged" };
}

const MODES = ["theme.cssVars.light", "theme.cssVars.dark"];
/** What a name in the theme is there for. A colour that belongs to no mode is there for both, and a width of that name is no colour. */
const usesOf = ({ name, place }) => (["tailwind.colors", "theme.cssVars.theme"].includes(place) ? MODES : [place]).map((use) => `${use} ${name}`);

/** What the kit in an app lacks of what a component draws from it. */
async function lacking(apps, root, place, wanted) {
  const files = Object.entries(wanted);
  const texts = await apps.read(root, files.map(([file]) => `${place}/${file}`));
  const absent = files.filter(([file]) => texts.get(`${place}/${file}`) === null);
  if (absent.length > 0) return { code: "needs_kit" };
  const needs = files.flatMap(([file, names]) => {
    const given = givenIn(texts.get(`${place}/${file}`));
    return names.filter((name) => !given.includes(name)).map((name) => ({ name, file }));
  });
  return needs.length > 0 ? { code: "kit_changed", needs } : { code: null };
}

/** Every file that an import of this one may lead to: with another of them beside it, it may lead there instead. */
function answering(file) {
  const base = file.replace(/\.tsx?$/, "").replace(/\/index$/, "");
  return [".ts", ".tsx", "/index.ts", "/index.tsx"].map((end) => `${base}${end}`);
}

/** Each goes into a folder of its own in the shared folder, and never over a file. */
export async function takeOwn(deps, { target, names, look }) {
  const { apps, index, kit, places, originOf } = deps;
  const { app } = await appAt(apps, target);
  if (app.kind !== "app") return { status: "failed", code: app.kind === "none" ? "not_an_app" : "fix_manifest" };
  if (switchedOffOwn(deps.store)) return { status: "failed", code: "switched_off" };
  const sources = await sourcesFor(deps, { app });
  const project = await apps.project(app.root);
  const shared = sharedPlace(project, places);
  const kitPlace = await kitIn(apps, app.root, shared, kit);
  let held = heldBy(sources.held);
  const add = new Set();
  const known = new Set((project.tokens ?? []).flatMap(usesOf));
  const theme = new Map();
  const others = [];

  /** Whether one can be used here, going by what the catalog goes by when it offers one. */
  const fits = (record) => {
    const needs = standing({ ...sources, record, originOf });
    if (needs.code) return needs;
    if (record.kit && !kitPlace && !sources.kit) return { code: "needs_kit" };
    const room = roomFor(held, [...needs.add, ...(record.kit && sources.kit ? [sources.kit.library] : [])]);
    return { ...needs, code: room.code, then: room.held };
  };
  /** The one for the look that was asked for, or where that cannot be had the one that belongs to none. */
  const pick = async (name) => {
    let refused = null;
    for (const one of new Set([look, null])) {
      const found = await find(deps, name, one);
      const fit = found.code ? found : fits(found.record);
      if (fit.code === null) return { ...found, ...fit };
      if (fit.code !== "not_in_catalog") refused ??= { code: fit.code };
    }
    return refused ?? { code: "not_in_catalog" };
  };

  const take = async (name) => {
    const { code, record, bundle, add: more, other, then } = await pick(name);
    if (code) return { code };
    if (record.kit) {
      const lack = kitPlace ? await lacking(apps, app.root, kitPlace, record.kit) : { code: "needs_kit" };
      if (lack.code) return lack;
    }

    const place = `${shared}/${record.folder}`;
    const files = record.files.map((file, at) => {
      const to = `${place}/${file.path}`;
      const text = unpacked(new TextDecoder().decode(bundle.get(String(at))), to, kitPlace);
      return [to, file.names.length > 0 ? `${markOf(file.names)}${text}` : text];
    });
    const there = await apps.read(app.root, files.map(([to]) => to));
    const absent = files.filter(([to]) => there.get(to) === null);
    // Its own file comes last: once that is there, everything it needs is as well.
    const main = files.at(-1)[0];
    const [mark, ...rest] = (there.get(main) ?? "").split("\n");
    const brought = takenIn(mark).includes(record.name) && new RegExp(`\\b${record.name}\\b`).test(rest.join("\n"));
    // What has been changed since is whole as it is, and is never mixed with files of another one.
    const fine = (brought && absent.length === 0) || files.every(([to, text]) => [null, text].includes(there.get(to)));
    if (!fine) return { code: "name_taken", place };
    const own = new Set(files.map(([to]) => to));
    const beside = await apps.read(app.root, absent.flatMap(([to]) => answering(to)).filter((file) => !own.has(file)));
    if ([...beside.values()].some((text) => text !== null)) return { code: "name_taken", place };
    const added = await apps.add(app.root, absent, { within: shared });
    if (!added.ok) return { code: added.code, place };
    held = then;
    for (const item of more.filter((library) => !library.own)) add.add(item);
    others.push(...other.map((item) => ({ component: record.name, ...item })));
    for (const item of record.tokens) if (!usesOf(item).every((use) => known.has(use))) theme.set(`${item.place} ${item.name}`, item);
    return { code: null, component: record.name, look: record.look, place: main, added: absent.map(([to]) => to) };
  };

  const taken = [];
  const refused = [];
  for (const name of names) {
    const { code, ...rest } = await take(name);
    if (code === null) taken.push(rest);
    else refused.push({ component: name, code, ...rest });
  }
  const code = refused.length === 0 ? "taken" : taken.length > 0 ? "partly_taken" : "not_taken";
  return { status: refused.length === 0 ? "ok" : "degraded", code, taken, refused, add: [...add].map((item) => offer(index, item)), made_with: others, theme: [...theme.values()] };
}
