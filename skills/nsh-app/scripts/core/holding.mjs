/**
 * Whether the newest NSH may come to this machine yet. The toolchain is young
 * and most of its releases change something, so one that this version of the
 * skill was not tried with waits for a week: by then there is a newer skill, or
 * nobody waits any longer. It is a rule to spare work, not one of safety.
 */
import { compareVersions, parseVersion, satisfies } from "./version.mjs";

/** The newest release as it was last asked for, on its own: what came of an update says nothing of it. */
const NEWEST = "update-newest";
/** The release somebody was told is waited for. */
const HEARD = "update-waiting-heard";
const WAIT_MS = 7 * 24 * 60 * 60 * 1000;

const line = (version) => parseVersion(version).slice(0, 2).join(".");
const later = (one, other) => compareVersions(parseVersion(one), parseVersion(other)) > 0;
/** The same release or an earlier one, whatever the last of its numbers. */
const within = (version, other) => line(version) === line(other) || !later(version, other);

/** Whether this version of the skill was tried with that release, or with a later one. */
export const isTried = ({ tried }, version) => within(version, tried);

/** What is known of the newest: `since` is when one was first seen that has to wait, and null while none has. */
export function readNewest(store) {
  const { version, askedOn, since } = Object(store.read(NEWEST));
  return parseVersion(version) ? { version, askedOn, since: Number.isSafeInteger(since) ? since : null } : null;
}

/** Whether one that nobody has asked for has to wait. `range` is what the app needs that the work is about, or null. */
function waits({ tried, clock }, { version, since }, { installed, range }) {
  if (!later(version, installed) || within(version, tried) || within(version, installed)) return false;
  // The app cannot go on with the one that is here, and can with that one.
  if (range !== null && satisfies(range, installed) === false && satisfies(range, version)) return false;
  return clock.now() - since < WAIT_MS;
}

/**
 * Writes down what the newest one is and says whether it has to wait. The week
 * begins with the first one that has to: were it to begin anew with each that
 * comes after that, and one comes every week, it would never end.
 */
export function heardOf(deps, version, { installed, range }) {
  const { store, clock, tried } = deps;
  const before = readNewest(store);
  const now = clock.now();
  const strange = later(version, installed) && !within(version, tried) && !within(version, installed);
  // A clock that was set back must not make it longer.
  const since = !strange ? null : before?.since != null && before.since <= now ? before.since : now;
  const newest = { version, askedOn: clock.day(), since };
  store.write(NEWEST, newest);
  return waits(deps, newest, { installed, range });
}

/** What was asked today, judged for this app and this version of the skill: the one that is waited for and until when, or null. */
export function waitedFor(deps, { installed, range }) {
  const newest = readNewest(deps.store);
  if (!newest || newest.askedOn !== deps.clock.day() || newest.since === null || newest.since > deps.clock.now() || !waits(deps, newest, { installed, range })) return null;
  return { to: newest.version, by: deps.clock.day(newest.since + WAIT_MS) };
}

/** Whether nobody was told of this one yet. That is ticked off once the answer is out. */
export function firstWord({ store, whenTold }, version) {
  if (store.read(HEARD)?.line === line(version)) return false;
  whenTold(() => store.write(HEARD, { line: line(version) }));
  return true;
}
