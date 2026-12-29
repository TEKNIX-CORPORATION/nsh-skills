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

/** What to run instead of this version, for work that was begun with another one; null where this one is right, or the other is not there as it was. */
export async function begunWith({ apps, store, clock, keyOf, edition, editions, log }, { target, lease }) {
  if (lease === null) return null;
  try {
    const { app } = await appAt(apps, target);
    const note = app.kind === "app" ? store.read(noteName(keyOf(app.root), lease)) : null;
    if (typeof note?.edition !== "string" || note.edition === edition) return null;
    const kept = await editions.shelf.look(note.edition);
    if (!kept?.names.includes(ENTRY)) return null;
    // From here on nobody takes it away.
    await editions.shelf.used(note.edition, clock.now());
    return kept.place(ENTRY);
  } catch (error) {
    log.write(TOPIC, String(error?.stack ?? error));
    return null;
  }
}

/** Why a piece of work can no longer be held against its own note, or null. */
export function lostNote({ store, edition }, appKey, work, build) {
  const note = store.read(noteName(appKey, work));
  if (!note) return null;
  return note.edition !== edition ? "other_version" : note.build !== build ? "other_toolchain" : null;
}
