/**
 * Puts the kit's shared blocks into an app, once. From then on they belong to
 * the app: what is there is never written over.
 */
import { layoutOf } from "./audit.mjs";
import { heldAgainst, offer, shelf } from "./catalog.mjs";
import { readModules, switchedOff } from "./discovery.mjs";
import { givenIn } from "./modules.mjs";
import { shelfKey } from "./record.mjs";
import { appAt } from "./target.mjs";

/** The app's own shared folder, or where one belongs beside its entry. */
export function sharedPlace(project, places) {
  const { ui } = layoutOf(project.files, places, project.entry);
  if (ui) return ui;
  const [top, ...rest] = project.entry.split("/");
  return rest.length > 0 && top !== "src" ? `${top}/ui` : "src/ui";
}

/** Where in the app the kit lies: in the shared folder, or in one below it. Null where it is not there. */
export async function kitIn(apps, root, shared, kit) {
  for (const place of [shared, `${shared}/kit`]) {
    const held = await apps.read(root, [...kit.files, kit.controls].map((name) => `${place}/${name}`));
    if ([...held.values()].some((text) => text?.startsWith(kit.mark))) return place;
  }
  return null;
}

/** The modules a file imports; where nobody can read it, those of the libraries in question whose names it holds. */
async function importedBy({ scanner, log }, root, file, text, bases) {
  const read = scanner.capabilities().look
    ? await scanner.look(root, [file]).catch((error) => {
        log.write("kit", String(error?.stack ?? error));
        return { ok: false };
      })
    : { ok: false };
  const facts = read.ok ? read.value.get(file) : null;
  if (facts?.complete) return facts.links.map(({ from }) => from);
  return bases.map(({ module }) => module).filter((module) => text.includes(`"${module}"`) || text.includes(`'${module}'`));
}

/** What a file gives out by name, and the words it has, which the other files reach for as well. */
const has = (text) => [...givenIn(text), ...[...text.matchAll(/^ {2}(\w+)(?=: |\()/gm)].map((match) => match[1])];

/** What the kit of today has and the app's own copies do not: files that are new to the app may need it. */
function lacking(kit, held, place) {
  const found = kit.files.flatMap((name) => {
    const text = held.get(`${place}/${name}`);
    const own = text === null ? null : new Set(has(text));
    const missing = own === null ? [] : [...new Set(has(kit.text(name)))].filter((item) => !own.has(item));
    return missing.length > 0 ? [[name, missing]] : [];
  });
  return Object.fromEntries(found);
}

export async function addKit(deps, { target }) {
  const { apps, store, clock, index, probe, shipped, chosen, kit, places, keyOf, originOf } = deps;
  const { app } = await appAt(apps, target);
  if (app.kind !== "app") return { status: "failed", code: app.kind === "none" ? "not_an_app" : "fix_manifest" };
  const { key } = await shelfKey(deps, keyOf(app.root), app.range, probe.host());
  const differs = heldAgainst((await apps.lock(app.root)).packages, originOf);
  const libraries = shelf({ shipped, chosen, records: readModules(store), key, app, prefer: null, now: clock.now(), off: switchedOff(store), differs });
  const bases = shipped.filter((item) => kit.bases.some((base) => base.id === item.id));
  const picked = libraries.find((item) => bases.some((base) => base.id === item.id)) ?? null;
  /** What controls that are there already stand on: the library they import, whichever would be picked today. */
  const under = async (file, text) => {
    const imported = await importedBy(deps, app.root, file, text, bases);
    const used = bases.filter(({ module }) => imported.includes(module));
    // Halfway from one library to another, the one that is still missing is what has to be said.
    const base = used.find(({ module }) => !app.dependencies.includes(module)) ?? used[0];
    if (!base) return null;
    const own = app.dependencies.includes(base.module);
    return libraries.find((item) => item.id === base.id) ?? { commit: null, version: null, setup: null, ...base, own, differs: own && differs(base), checked: false, native: base.native === true };
  };
  const names = [...kit.files, kit.controls];
  const shared = sharedPlace(await apps.project(app.root), places);
  // Files of the app's own under the kit's names: the kit goes into a folder beside them.
  for (const place of [shared, `${shared}/kit`]) {
    const held = await apps.read(app.root, names.map((name) => `${place}/${name}`));
    if ([...held.values()].some((text) => text !== null && !text.startsWith(kit.mark))) continue;
    const controls = held.get(`${place}/${kit.controls}`);
    const library = controls === null ? picked : await under(`${place}/${kit.controls}`, controls);
    if (controls === null && !picked) return { status: "failed", code: "no_base" };
    const textOf = (name) => kit.text(name === kit.controls ? kit.bases.find((base) => base.id === picked.id).file : name);
    const absent = names.filter((name) => held.get(`${place}/${name}`) === null);
    const added = await apps.add(app.root, absent.map((name) => [`${place}/${name}`, textOf(name)]), { within: shared });
    // What is there by now is the app's. The same command again adds the rest.
    if (!added.ok) return { status: "failed", code: added.code, place, added: added.made.map((name) => name.slice(place.length + 1)) };
    return { status: "ok", code: absent.length > 0 ? "added" : "already_there", place, added: absent, lacks: lacking(kit, held, place), library: library && offer(index, library) };
  }
  return { status: "degraded", code: "names_taken", place: shared };
}
