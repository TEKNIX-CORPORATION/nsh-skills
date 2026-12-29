import { readUpdate } from "./update.mjs";
import { buildId, commitOf } from "./version.mjs";

/**
 * What the toolchain's maker tells agents about it, of exactly the build an app
 * is worked on with. A build's guides never change, so they are fetched once
 * and nobody has to take turns. Nothing here keeps any work from being done.
 */

const STATE = "guides";
/** For everything that is asked of the network together. */
const FETCH_MS = 20_000;
/** With less time than this, it is not begun. */
const LEAST_MS = 3_000;
const MINUTE = 60 * 1000;
/** Trouble that passes by itself. Everything else is as it is until somebody releases something. */
const RETRY_MS = { offline: 10 * MINUTE, failed: 10 * MINUTE, rate_limited: 60 * MINUTE };
const DAY_MS = 24 * 60 * MINUTE;
/** When it may be tried again: sooner than usual where the other side has said so, but not at once. */
const retryAt = (now, { code, until }) => Math.min(now + (RETRY_MS[code] ?? DAY_MS), Math.max(until ?? Infinity, now) + MINUTE);
/** A set nobody was sent to for this long goes. */
const UNUSED_MS = 30 * DAY_MS;
/** What is told to anybody outside is a number and nothing else, whatever was written down for it here. */
const RELEASE = /^\d{1,6}(\.\d{1,6}){2}$/;
const SKILL = /^([a-z0-9][a-z0-9-]{0,63})\/SKILL\.md$/;

const missing = (code) => ({ state: "missing", code, version: null, skills: [] });

function ready(set, version) {
  const skills = set.names.flatMap((name) => {
    const skill = SKILL.exec(name)?.[1];
    return skill ? [{ name: skill, file: set.place(name) }] : [];
  });
  return { state: "ready", code: null, version, skills: skills.sort((a, b) => (a.name < b.name ? -1 : 1)) };
}

/** The build behind the executable that an answer names, as far as anything is known of it. */
export function buildAt({ store }, { path, toolchain, record }) {
  if (path === null) return null;
  if (path === toolchain?.path) return { id: buildId(toolchain), ...toolchain };
  const kept = readUpdate(store).kept.find((item) => item?.path === path);
  if (kept) return kept;
  const { fallback } = record ?? {};
  return fallback?.path === path ? { id: fallback.id, version: fallback.version, build: "", channel: null } : null;
}

/** Only from the repository that is meant, and only of the commit this very build was made from. */
async function fetchGuides({ clock, guides }, used, within) {
  const { index, source } = guides;
  const { id, name, folder, tags, needs } = source();
  const commit = commitOf(used.build);
  const tag = RELEASE.test(used.version) && Object.hasOwn(tags, used.channel ?? "") ? tags[used.channel].replace("{version}", used.version) : null;
  if (!commit || !tag) return { ok: false, code: "unmatched" };
  const until = clock.now() + within;
  const left = () => ({ within: Math.max(1, until - clock.now()) });
  const [repository, tagged] = await Promise.all([index.repository(name, left()), index.tagged(name, tag, left())]);
  if (!repository.ok) return repository;
  if (repository.value.id !== id) return { ok: false, code: "moved" };
  if (!tagged.ok) return tagged;
  if (!tagged.value.startsWith(commit)) return { ok: false, code: "unmatched" };
  const found = await index.folder(name, tagged.value, folder, left());
  if (!found.ok) return found;
  return needs.every((skill) => found.value.has(`${skill}/SKILL.md`)) ? found : { ok: false, code: "incomplete" };
}

/** Trouble there was lately, by build. */
function troubles({ store, clock }) {
  const told = Object.entries(store.read(STATE)?.troubles ?? {});
  return Object.fromEntries(told.filter(([, last]) => last?.retryAt > clock.now() && last.retryAt - clock.now() <= DAY_MS));
}

/** Says that this set is in use, also for one that only reads, and takes away those that no longer are. What goes wrong here is no reason not to use it. */
async function keepOrder({ clock, guides, log }, id, reads) {
  try {
    await guides.shelf.used(id, clock.now());
    if (!reads) await guides.shelf.clear(clock.now() - UNUSED_MS);
  } catch (error) {
    log.write(STATE, String(error?.stack ?? error));
  }
}

async function provide(deps, { used, reads, may, force, until }) {
  const { store, clock, guides, log } = deps;
  if (!used) return { answer: missing("not_fetched"), asked: false };
  const here = await guides.shelf.look(used.id);
  if (here) {
    await keepOrder(deps, used.id, reads);
    return { answer: ready(here, used.version), asked: false };
  }
  const lately = troubles(deps);
  if (!force && lately[used.id]) return { answer: missing(lately[used.id].code), asked: false };
  const within = Math.min(FETCH_MS, until - clock.now());
  if (!may || within < LEAST_MS) return { answer: missing("not_fetched"), asked: false };
  if (!store.writable()) return { answer: missing("state_unwritable"), asked: false };

  const found = await fetchGuides(deps, used, within);
  const put = found.ok ? await guides.shelf.put(used.id, found.value) : found;
  const set = put.ok ? await guides.shelf.look(used.id) : null;
  if (!set) {
    const { code = "failed", until } = put;
    log.write(STATE, `${used.id}: ${code}`);
    store.write(STATE, { troubles: { ...troubles(deps), [used.id]: { code, retryAt: retryAt(clock.now(), { code, until }) } } });
    return { answer: missing(code), asked: true };
  }
  await keepOrder(deps, used.id, reads);
  return { answer: ready(set, used.version), asked: true };
}

/**
 * `reads` is for one that takes nothing away either, `may` is false where
 * nothing is to be fetched, and by `until` it has to be over. `asked` in the
 * answer says that the network was, which takes long enough for the toolchain
 * to be another one by now.
 */
export async function ensureGuides(deps, request) {
  if (deps.store.read("settings")?.guides === false) return { answer: { ...missing(null), state: "off" }, asked: false };
  try {
    return await provide(deps, request);
  } catch (error) {
    deps.log.write(STATE, String(error?.stack ?? error));
    return { answer: missing("failed"), asked: true };
  }
}
