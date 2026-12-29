/**
 * Which version of this skill a piece of work is measured by. Another one may
 * look for other things, and old mistakes would pass for new ones; so work ends
 * with the version it was begun with, also when the skill was updated in the
 * middle of it. The next work begins with the new one.
 */
import { appAt } from "./target.mjs";

const TOPIC = "editions";
/** What is run of a version that was kept. */
const ENTRY = "scripts/nsh-app.mjs";
/** Work nobody has gone on with for so long is over. */
const UNUSED_MS = 7 * 24 * 60 * 60 * 1000;

/** What was noted when a piece of work began, for each piece by itself. */
export const noteName = (appKey, work) => `base-${appKey}-${work}`;

/** Keeps a copy of this version for as long as somebody may come back to it. Without one everything goes on as well, as long as the skill is not updated. */
export async function keepEdition({ clock, edition, editions, log }) {
  const { shelf, files } = editions;
  try {
    if (!(await shelf.look(edition))) {
      const put = await shelf.put(edition, files());
      if (!put.ok) log.write(TOPIC, `${edition}: ${put.code}`);
    }
    await shelf.used(edition, clock.now());
    await shelf.clear(clock.now() - UNUSED_MS);
  } catch (error) {
    log.write(TOPIC, String(error?.stack ?? error));
  }
}

const wrong = ({ log }) => (error) => {
  log.write(TOPIC, String(error?.stack ?? error));
  return null;
};

/** What to run instead of this version; null where that is `other`, or where `other` is not there as it was. */
async function insteadFor({ clock, edition, editions, log }, other) {
  if (typeof other !== "string" || other === edition) return null;
  const { shelf, nameOf } = editions;
  // From here on nobody takes it away. Where that cannot be noted it is run all the same.
  await shelf.used(other, clock.now()).catch(wrong({ log }));
  const files = await shelf.read(other);
  if (!files || nameOf(files) !== other) return null;
  return (await shelf.look(other))?.place(ENTRY) ?? null;
}

/** For a piece of work that was begun with another version. Its lease says so from the start, its note only once there is one. */
export async function begunWith(deps, { target, lease }) {
  if (lease === null) return null;
  const { apps, store, leases, keyOf } = deps;
  const find = async () => {
    const { app } = await appAt(apps, target);
    if (app.kind !== "app") return null;
    const appKey = keyOf(app.root);
    return insteadFor(deps, leases.editionOf(appKey, lease) ?? store.read(noteName(appKey, lease))?.edition);
  };
  return find().catch(wrong(deps));
}

/** For a look in the background that another version has asked for, just before this one came in its place. */
export async function askedBy(deps, { app, job }) {
  const asked = deps.store.read(`verify-${app}`);
  return asked?.job === job ? insteadFor(deps, asked.edition).catch(wrong(deps)) : null;
}

/** Why a piece of work can no longer be held against its own note, or null. */
export function lostNote({ store, edition }, appKey, work, build) {
  const note = store.read(noteName(appKey, work));
  if (!note) return null;
  return note.edition !== edition ? "other_version" : note.build !== build ? "other_toolchain" : null;
}
