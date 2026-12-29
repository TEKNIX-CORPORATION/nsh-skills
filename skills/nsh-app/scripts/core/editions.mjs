/**
 * Which version of this skill a piece of work is measured by. Another one may
 * look for other things, and old mistakes would pass for new ones; so work ends
 * with the version it was begun with, also when a newer one came in the middle
 * of it. The next work begins with the new one.
 */
import { FORGOTTEN_MS } from "./leases.mjs";
import { appAt } from "./target.mjs";

const TOPIC = "editions";

/** What was noted when a piece of work began, for each piece by itself. */
export const noteName = (appKey, work) => `base-${appKey}-${work}`;

/** What to run instead of this version: null where that is `other`, or where `other` is not to be had any more. */
export async function insteadOf({ edition, open, log }, other) {
  if (typeof other !== "string" || other === edition) return null;
  try {
    return await open(other);
  } catch (error) {
    log.write(TOPIC, String(error?.stack ?? error));
    return null;
  }
}

/** The version a piece of work was begun with. Its note says so, and as long as there is none its lease. */
const beganIt = ({ store, leases }, appKey, work) => store.read(noteName(appKey, work))?.edition ?? leases.editionOf(appKey, work);

/** For a piece of work that was begun with another version. */
export async function begunWith(deps, { target, lease }) {
  if (lease === null) return null;
  const { app } = await appAt(deps.apps, target);
  return app.kind === "app" ? insteadOf(deps, beganIt(deps, deps.keyOf(app.root), lease)) : null;
}

/** The version that is at the repair of an app, from the moment it was asked for until its answer was heard. */
export function mending({ store }, appKey) {
  const asked = store.read(`repair-${appKey}`);
  return store.read(`app-${appKey}`)?.repair?.edition ?? (asked && !asked.taken ? asked.edition : null) ?? null;
}

/** Every version that some work on any app of this machine has to be ended with. */
export function needed({ store, clock }) {
  const lately = (value) => Math.abs(clock.now() - value?.at) <= FORGOTTEN_MS;
  const begun = ["lease-", "base-"].flatMap((prefix) => store.list(prefix).map((name) => store.read(name)).filter(lately));
  const mended = ["app-", "repair-"].flatMap((prefix) => store.list(prefix).map((name) => mending({ store }, name.slice(prefix.length))));
  return [...new Set([...begun.map(({ edition }) => edition), ...mended])].filter((edition) => typeof edition === "string");
}

/** Why a piece of work cannot be held against what was noted for it, or null. */
export function lostNote(deps, appKey, work, build) {
  const began = beganIt(deps, appKey, work);
  if (began !== null && began !== deps.edition) return "other_version";
  const note = deps.store.read(noteName(appKey, work));
  return note !== null && note.build !== build ? "other_toolchain" : null;
}
