import { approvedOn, canDiscover, examine, keyFor, readDiscovery, readModules, recorded, switchedOff } from "./discovery.mjs";
import { shelfKey } from "./record.mjs";
import { appAt } from "./target.mjs";
import { locateToolchain } from "./update.mjs";

/** Which library a missing component comes from. Few libraries beat a perfect match: two looks in one app is already one too many. */

const MOST_LIBRARIES = 2;
const DAY = 24 * 60 * 60 * 1000;
const WAIT_MS = 60 * 1000;
const POLL_MS = 250;

const plain = (name) => name.toLowerCase().replace(/[^a-z0-9]/g, "");

/** Names that mean the same thing, the asked one first. */
export function namesFor(need, groups) {
  const asked = plain(need);
  const group = groups.find((names) => names.some((name) => plain(name) === asked)) ?? [];
  return [...new Set([asked, ...group.map(plain)])];
}

/** The library's own name for what is needed, or null. */
export function match(library, need, groups) {
  for (const wanted of namesFor(need, groups)) {
    const found = library.components.find((item) => plain(item.name) === wanted);
    if (found) return found;
  }
  return null;
}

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
    list.push({ ...item, own, differs: own && differs(item), rank: own ? 0 : asked(item.repository) ? 1 : item.rank });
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

/** Names in the usable libraries that contain what was asked, for whoever asked to choose from. */
function near(libraries, need) {
  const asked = plain(need);
  const names = libraries.flatMap((item) => item.components.map((component) => component.name)).filter((name) => plain(name).includes(asked));
  return [...new Set(names)].sort((a, b) => a.length - b.length).slice(0, 6);
}

/** One library after another until every need is met or the app would hold too many. */
export function choose(libraries, needs, groups) {
  const from = new Map();
  let open = [...needs];
  let room = MOST_LIBRARIES - libraries.filter((item) => item.own).length;
  const take = (library) => {
    const met = open.filter((need) => match(library, need, groups));
    for (const need of met) from.set(need, { library, component: match(library, need, groups) });
    open = open.filter((need) => !met.includes(need));
    return met.length > 0;
  };
  const tiers = [...new Set(libraries.map((item) => Math.floor(item.rank)))].sort();
  for (const tier of tiers) {
    let left = libraries.filter((item) => Math.floor(item.rank) === tier);
    while (left.length > 0 && open.length > 0) {
      if (tier > 0 && room <= 0) break;
      const covers = (library) => open.filter((need) => match(library, need, groups)).length;
      // Among found libraries the widest cover wins; elsewhere the given order does.
      const best = tier === 3 ? left.reduce((a, b) => (covers(b) > covers(a) ? b : a)) : left[0];
      left = left.filter((item) => item !== best);
      if (take(best) && !best.own) room -= 1;
    }
  }
  return { from, missing: open };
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

export async function catalog(deps, { target, needs, prefer, job }) {
  const { apps, store, chosen, shipped, probe, clock, groups, index, keyOf, originOf } = deps;
  const { app: seen } = await appAt(apps, target);
  const app = { dependencies: seen.dependencies ?? [], native: seen.native ?? false };
  const { key, info, older } = await shelfKey(deps, seen.root ? keyOf(seen.root) : null, seen.range, probe.host());

  let preferred = null;
  let wanted = prefer;
  if (prefer !== null && !chosen.some((item) => item.name.toLowerCase() === prefer.toLowerCase())) {
    if (!info || !canDiscover(deps)) preferred = { status: null, code: older ? "older_toolchain" : info ? "unsupported" : "no_toolchain" };
    else if (!store.writable()) preferred = { status: null, code: "state_unwritable" };
    else preferred = await lookAt(deps, { name: prefer, info, key, job });
    wanted = preferred.name ?? prefer;
  }

  const libraries = shelf({ shipped, chosen, records: readModules(store), key, app, prefer: wanted, now: clock.now(), off: switchedOff(store), differs: heldAgainst(seen.kind === "app" ? (await apps.lock(seen.root)).packages : [], originOf) });
  const show = (item) => offer(index, item);
  const common = { discovery: readDiscovery(store).code, preferred: preferred && { status: preferred.status, code: preferred.code } };
  if (needs.length === 0) {
    const all = libraries.map((item) => ({ ...show(item), components: item.components.map((component) => component.name) }));
    return { status: "ok", code: "listed", libraries: all, ...common };
  }
  const { from, missing } = choose(libraries, needs, groups);
  const used = [...new Set([...from.values()].map((item) => item.library))];
  return {
    status: "ok",
    code: missing.length === 0 ? "covered" : "partly_covered",
    use: [...from].map(([need, { library, component }]) => ({ need, component: component.name, import: component.specifier, module: library.module, ...(library.differs && { installed_differs: true }) })),
    add: used.filter((item) => !item.own).map(show),
    missing: missing.map((need) => ({ need, near: near(libraries, need) })),
    ...common,
  };
}
