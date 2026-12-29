import { keyFor } from "./discovery.mjs";
import { locateToolchain, readUpdate } from "./update.mjs";
import { buildId, satisfies } from "./version.mjs";

/**
 * What an open repair and what is kept for undoing one look like. Two versions
 * of this skill share the state: one that finds another number here leaves both
 * alone. It goes up whenever a version before this one would misread them.
 */
export const FORMAT = 1;

/** What is remembered about one app between commands. */
export function readRecord(store, appKey) {
  const saved = appKey ? store.read(`app-${appKey}`) : null;
  return saved && typeof saved === "object" ? saved : null;
}

export function changeRecord(store, appKey, change) {
  store.write(`app-${appKey}`, { ...readRecord(store, appKey), ...change });
}

/**
 * Under which key libraries have been looked at for the toolchain this app
 * uses. `info` is null where that is an older one: what was approved on it
 * counts, and nothing new is tried out on it.
 */
export async function shelfKey(deps, appKey, range, host) {
  const found = await locateToolchain(deps.toolchains);
  if (!found) return { key: null, info: null, older: false, version: null };
  const used = await toolchainFor(deps, appKey, range);
  if (!used?.fallback) return { key: keyFor(found.info, host), info: found.info, older: false, version: found.info.version };
  const kept = readUpdate(deps.store).kept.find((item) => item.id === used.build);
  return { key: kept?.version && kept.build ? keyFor(kept, host) : null, info: null, older: true, version: used.version };
}

/** Whether an app that declares this range may be used with a version it was on before. */
export const accepts = (range, version) => range === null || satisfies(range, version) !== false;

/**
 * The executable this app's commands use, and which build it is. An app whose
 * repair did not work out stays on the build it does work with, for as long as
 * the toolchain it failed on is the current one and its manifest accepts that
 * build. A library added to it, or another day, changes nothing about that: they
 * only make `start` ask for another try. Who has read the record already gives
 * it along, and is answered about that one.
 */
export async function toolchainFor({ toolchains, store }, appKey, range, record = readRecord(store, appKey)) {
  const found = await locateToolchain(toolchains);
  if (!found) return null;
  const build = buildId(found.info);
  const fallback = record?.fallback;
  if (fallback && accepts(range, fallback.version) && fallback.failedOn === build && found.adapter.keeps(fallback.path) && (await found.adapter.runs(fallback.path))) {
    return { path: fallback.path, build: fallback.id, version: fallback.version, fallback: true };
  }
  return { path: found.info.path, build, version: found.info.version, fallback: false };
}
