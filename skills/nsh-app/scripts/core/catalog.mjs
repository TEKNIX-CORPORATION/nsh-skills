import { usableOwn } from "./components.mjs";
import { approvedOn, canDiscover, examine, keyFor, readDiscovery, readModules, recorded, switchedOff } from "./discovery.mjs";
import { akin, called, kindsOf, namesFor, plain } from "./names.mjs";
import { shelfKey } from "./record.mjs";
import { appAt } from "./target.mjs";
import { locateToolchain } from "./update.mjs";

/** Which library a missing component comes from. Few libraries beat a perfect match: two looks in one app is already one too many. */

export const MOST_LIBRARIES = 2;
const DAY = 24 * 60 * 60 * 1000;
const WAIT_MS = 60 * 1000;
const POLL_MS = 250;

function score(record, approved, now) {
  const age = record.createdAt ? Math.min((now - record.createdAt) / DAY, 180) / 180 : 0;
  const quiet = record.pushedAt ? Math.min((now - record.pushedAt) / DAY, 60) / 60 : 1;
  const coverage = Math.min(approved.components.length, 100) / 100;
  return coverage * 3 + Math.log10(1 + record.stars) + age - quiet;
}

/** Libraries that may be used here, in the order they are preferred. */
export function shelf({ shipped, chosen, records, key, app, prefer, now, off = false, differs = () => false }) {
  const byId = new Map(records.map((record) => [record.id, record]));
  const picks = new Map(chosen.map((item) => [item.id, item]));
  const uses = (module) => app.dependencies.includes(module);
  const asked = (repository) => prefer !== null && repository.toLowerCase() === prefer.toLowerCase();

  const list = [];
  const add = (item) => {
    const own = uses(item.module);
    const wanted = own || asked(item.repository);
    if (item.native && !wanted && !app.native) return;
    if ((item.setup || (off && item.rank >= 3)) && !wanted) return;
    list.push({ ...item, own, asked: asked(item.repository), differs: own && differs(item), rank: own ? 0 : asked(item.repository) ? 1 : item.rank });
  };

  for (const item of shipped) {
    const pick = picks.get(item.id);
    if (!pick) continue;
    const record = byId.get(item.id);
    const refusedHere = key !== null && record?.latest?.key === key && record.latest.status === "rejected";
    if (refusedHere && !uses(item.module)) continue;
    const here = approvedOn(record, key);
    add({
      id: item.id,
      repository: item.repository,
      module: item.module,
      commit: item.commit ?? null,
      version: item.version ?? null,
      components: here?.components ?? item.components,
      files: item.files ?? null,
      setup: null,
      native: item.native === true,
      checked: here !== null,
      rank: 2 + pick.priority / 1000,
    });
  }
  const found = records.map((record) => ({ record, approved: approvedOn(record, key) })).filter(({ record, approved }) => approved && !picks.has(record.id) && record.latest.code !== "gone");
  found.sort((a, b) => score(b.record, b.approved, now) - score(a.record, a.approved, now) || a.record.id - b.record.id);
  for (const [index, { record, approved }] of found.entries()) {
    const { commit, module, components, files, setup } = approved;
    add({ id: record.id, repository: record.name, module, commit, version: null, components, files, setup, native: false, checked: true, rank: 3 + index / 1000 });
  }
  return list.sort((a, b) => a.rank - b.rank);
}

/** What a session needs to know to install a library. */
export const offer = (index, item) => ({
  repository: item.repository,
  module: item.module,
  commit: item.commit,
  version: item.version,
  address: index.address(item.repository),
  installed: item.own,
  ...(item.differs && { installed_differs: true }),
  checked: item.checked,
  setup: item.setup,
  native: item.native,
});

/** What was kept under a name with a word of what was asked in it, and names in the usable libraries that contain all of it, for whoever asked to choose from. */
function near({ libraries, own }, need) {
  const asked = plain(need);
  const kept = [...new Set(own.map((item) => item.name).filter((name) => akin(name, need)))].slice(0, 6);
  const names = libraries.flatMap((item) => item.components.map((component) => component.name)).filter((name) => plain(name).includes(asked));
  return [...kept, ...[...new Set(names)].sort((a, b) => a.length - b.length).slice(0, 6)];
}

/** Whose name a thing goes by in the notes of a piece of work, to tell what was on offer when it began. */
export const sourceKeys = ({ libraries, own, kit }) => [...libraries.map((item) => `library:${item.id}`), ...own.map((item) => item.key), ...(kit ? ["kit"] : [])];

/** What of all that was on offer already at the time these keys were noted. What the app holds, it holds now. */
export function noted(sources, keys) {
  const known = (key) => keys.includes(key);
  const libraries = sources.libraries.filter((item) => known(`library:${item.id}`));
  return { libraries, held: sources.held, own: sources.own.filter((item) => known(item.key)), kit: known("kit") ? sources.kit : null };
}

/** Of what was written before, what belongs to the look asked for, and after it what belongs to none. */
export const forLook = (sources, look) => ({ ...sources, own: [...new Set([look, null])].flatMap((one) => sources.own.filter((item) => item.look === one)) });

/**
 * Whether an app that holds these libraries has room for more: why not, or what
 * it holds then. They go by the name they are imported under, which only one
 * can have.
 */
export function roomFor(held, more) {
  const then = new Map(held);
  for (const { own, module, id, commit, version } of more) {
    if (own) continue;
    const release = `${id}@${commit ?? version}`;
    if ((then.get(module) ?? release) !== release) return { code: "other_library", held };
    then.set(module, release);
  }
  return then.size > Math.max(MOST_LIBRARIES, held.size) ? { code: "too_many_libraries", held } : { code: null, held: then };
}
/** The libraries an app holds itself, whichever release of them that is. */
export const heldBy = (modules) => new Map(modules.map((module) => [module, null]));

/**
 * Where each need is met: by a library the person asked for, by what was
 * written before in place of a ready-made one, by the kit, and then by one
 * library after another, until every need is met or the app would hold too
 * many. What is written upon a library takes the room of that library. What
 * nothing goes by the name of is looked for once more as what it is at its
 * end: `plainer` says that a `BookingDatePicker` was met by a `DatePicker`.
 */
export function choose({ libraries, held: modules, own, kit }, needs, names) {
  const from = new Map();
  const kinds = new Map(needs.map((need) => [need, kindsOf(need, names)]));
  let held = heldBy(modules);
  const hold = (more) => {
    const then = roomFor(held, more);
    held = then.held;
    return then.code === null;
  };
  const meet = (at) => {
    const open = () => needs.filter((need) => !from.has(need) && kinds.get(need).length > at);
    const find = (list, need, nameOf) => called(list, kinds.get(need)[at], nameOf);
    const met = (need, by) => from.set(need, { ...by, plainer: at > 0 });
    const covers = (library) => open().filter((need) => find(library.components, need));
    const take = (library) => {
      const covered = covers(library);
      if (covered.length > 0 && hold([library])) for (const need of covered) met(need, { library, component: find(library.components, need) });
    };

    const asked = libraries.find((item) => item.asked);
    if (asked) take(asked);
    for (const need of open()) {
      const looks = [...new Set(own.map((item) => item.look))];
      const entries = looks.map((look) => find(own.filter((item) => item.look === look), need)).filter(Boolean);
      const entry = entries.find((item) => (!item.kit || kit) && hold([...item.add, ...(item.kit ? [kit.library] : [])]));
      if (entry) met(need, { entry });
    }
    for (const need of kit ? open() : []) {
      const block = find(kit.names, need, (name) => name);
      if (block && hold([kit.library])) met(need, { block });
    }
    const tiers = [...new Set(libraries.map((item) => Math.floor(item.rank)))].sort();
    for (const tier of tiers) {
      let left = libraries.filter((item) => Math.floor(item.rank) === tier);
      while (left.length > 0 && open().length > 0) {
        left = left.filter((item) => roomFor(held, [item]).code === null);
        if (left.length === 0) break;
        // Among found libraries the widest cover wins; elsewhere the given order does.
        const best = tier === 3 ? left.reduce((a, b) => (covers(b).length > covers(a).length ? b : a)) : left[0];
        left = left.filter((item) => item !== best);
        take(best);
      }
    }
  };
  for (let at = 0; at < Math.max(0, ...[...kinds.values()].map((list) => list.length)); at += 1) meet(at);
  return { from, missing: needs.filter((need) => !from.has(need)) };
}

/**
 * What the catalog has for a component of this name, going by the same rules as
 * for one that is asked for, or null. A library the app has in another release
 * does not count: nobody knows whether the component is in there.
 */
export function inPlaceOf(sources, name, names) {
  const found = choose({ ...sources, libraries: sources.libraries.filter((item) => !item.differs) }, [name], names).from.get(name);
  if (found?.entry) return { component: found.entry.name, where: `written before, for ${found.entry.from}` };
  if (found?.block) return { component: found.block, where: "the kit" };
  return found ? { component: found.component.name, where: found.library.module } : null;
}

/** Everything an app may take from, gathered once for whoever asks: a session by name, the audit for what was written. */
export async function sourcesFor(deps, { app, prefer = null }) {
  const { apps, store, chosen, shipped, probe, clock, keyOf, originOf, kit } = deps;
  const { key, info, older, version } = await shelfKey(deps, app.root ? keyOf(app.root) : null, app.range, probe.host());
  const { packages } = app.kind === "app" ? await apps.lock(app.root) : { packages: [] };
  const differs = heldAgainst(packages, originOf);
  const libraries = shelf({ shipped, chosen, records: readModules(store), key, app: { dependencies: app.dependencies ?? [], native: app.native ?? false }, prefer, now: clock.now(), off: switchedOff(store), differs });
  const base = libraries.find((item) => !item.differs && kit.bases.some(({ id }) => id === item.id));
  const { own, looks } = await usableOwn(deps, { packages, libraries, version });
  const held = [...new Set(libraries.filter((item) => item.own).map((item) => item.module))];
  return { libraries, held, own, looks, kit: base ? { names: kit.names, library: base } : null, packages, key, info, older, version };
}

/** Looks at one library the user named, now, unless today's verdict is already there. */
async function lookAt(deps, { name, info, key, job }) {
  const { index, store, lock, clock, updating } = deps;
  const until = clock.now() + WAIT_MS;
  while (updating() || !lock.acquire(job)) {
    if (clock.now() > until) return { status: null, code: "busy" };
    await clock.sleep(POLL_MS);
  }
  try {
    const repository = await index.repository(name);
    if (!repository.ok) return { status: null, code: repository.code };
    const row = repository.value;
    const record = store.read(`module-${row.id}`);
    const head = await index.head(row.name);
    if (!head.ok) return { status: null, code: head.code };
    const commit = head.value;
    if (record?.latest?.commit === commit && record.latest.key === key) return { ...record.latest, name: row.name };
    const verdict = await examine(deps, { name: row.name, commit }, info);
    if (verdict.status === null) return verdict;
    const now = await locateToolchain(deps.toolchains);
    if (!now || keyFor(now.info, deps.probe.host()) !== key || !lock.owns(job)) return { status: null, code: "toolchain_changed" };
    store.write(`module-${row.id}`, recorded(record, row, { commit, key, day: clock.day(), verdict }));
    return { status: verdict.status, code: verdict.code, name: row.name };
  } finally {
    lock.release(job);
  }
}

/**
 * Whether what the app has under a library's name is something else than what
 * the catalog describes: another release, or another library altogether.
 */
export function heldAgainst(packages, originOf) {
  return ({ module, repository, commit = null, version = null }) => {
    const held = packages.find((item) => item.name === module);
    if (!held) return false;
    return commit ? held.commit !== commit || held.origin !== originOf(repository) : version !== null && (held.version !== version || held.origin !== "registry");
  };
}

export async function catalog(deps, { target, needs, prefer, look = null, job }) {
  const { apps, store, chosen, groups, index } = deps;
  const { app: seen } = await appAt(apps, target);
  let sources = await sourcesFor(deps, { app: seen, prefer });

  let preferred = null;
  if (prefer !== null && !chosen.some((item) => item.name.toLowerCase() === prefer.toLowerCase())) {
    const { key, info, older } = sources;
    if (!info || !canDiscover(deps)) preferred = { status: null, code: older ? "older_toolchain" : info ? "unsupported" : "no_toolchain" };
    else if (!store.writable()) preferred = { status: null, code: "state_unwritable" };
    else preferred = await lookAt(deps, { name: prefer, info, key, job });
    sources = await sourcesFor(deps, { app: seen, prefer: preferred.name ?? prefer });
  }
  sources = forLook(sources, look);

  const { libraries, looks } = sources;
  const show = (item) => offer(index, item);
  const common = { discovery: readDiscovery(store).code, preferred: preferred && { status: preferred.status, code: preferred.code } };
  if (needs.length === 0) {
    const all = libraries.map((item) => ({ ...show(item), components: item.components.map((component) => component.name) }));
    return { status: "ok", code: "listed", libraries: all, kit: sources.kit?.names ?? [], written: looks, ...common };
  }
  const { from, missing } = choose(sources, needs, deps);
  const picks = [...from.values()];
  const entries = picks.flatMap(({ entry }) => entry ?? []);
  const usesKit = picks.some(({ block, entry }) => block || entry?.kit);
  const libs = [...picks.flatMap(({ library }) => library ?? []), ...entries.flatMap((entry) => entry.add), ...(usesKit ? [sources.kit.library] : [])];
  const add = new Set(libs.filter((item) => !item.own));
  const got = ({ library, component, entry, block }) => {
    if (entry) return { component: entry.name, take: true, look: entry.look, from: entry.from };
    if (block) return { component: block, kit: true };
    return { component: component.name, import: component.specifier, module: library.module, ...(library.differs && { installed_differs: true }) };
  };
  const use = ([need, found]) => ({ need, ...got(found), ...(found.plainer && { plainer: true }) });
  const unmet = needs.filter((need) => from.get(need)?.plainer !== false);
  const elsewhere = unmet.flatMap((need) => looks.filter((item) => item.look !== null && item.look !== look && called([item], namesFor(need, groups))).map(({ name, look: other }) => ({ need, component: name, look: other })));
  return {
    status: "ok",
    code: missing.length === 0 ? "covered" : "partly_covered",
    use: [...from].map(use),
    take: [...new Set(entries.map((entry) => entry.name))],
    kit: usesKit,
    add: [...add].map(show),
    missing: missing.map((need) => ({ need, near: near(sources, need) })),
    // Whoever designs a look anew names things in a way of its own, and these are few.
    same_look: sources.own.filter((item) => item.look !== null && !entries.includes(item)).map((item) => item.name),
    other_looks: elsewhere,
    ...common,
  };
}
