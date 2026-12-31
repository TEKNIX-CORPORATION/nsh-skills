/** What tools have installed for an app: no part of its repository, and the app is built from it all the same. */
import { createHash } from "node:crypto";
import { lstatSync, readdirSync, realpathSync } from "node:fs";
import path from "node:path";

/** Beyond this many files nobody can say in reasonable time whether they are the same. */
const MOST = 100_000;
/** Written to by whoever builds the app, and only to be faster the next time. */
const CACHES = new Set([".cache", ".vite", ".vite-temp"]);
/** What tools make in a project, which a link among the packages may lead to. */
const MADE = new Set([...CACHES, ".git", ".nsh", "target"]);

const inside = (at, file) => file === at || file.startsWith(at.endsWith(path.sep) ? at : at + path.sep);

function under(at) {
  try {
    return readdirSync(at).sort();
  } catch (error) {
    if (error.code === "ENOENT" || error.code === "ENOTDIR") return [];
    throw error;
  }
}

/**
 * Changes when any file below these places does, and with `follow` also when one
 * does in a package that is a link to another place; a place that is a link itself is always followed. `linked` are directories
 * that such links are known to lead to. A file's number on the disk tells of one
 * that was replaced by its equal in size and date. The time of its last change
 * of any kind is left out: where all projects share one store, that moves when
 * another of them installs the same. `whole` is false where there is too much to
 * look at.
 */
export function installedIn(root, places, { follow = false, linked = [], most = MOST } = {}) {
  const hash = createHash("sha256");
  const homes = places.map((place) => path.join(root, place));
  const seen = new Set();
  let count = 0;
  for (const waiting = [...homes, ...linked]; waiting.length > 0; ) {
    const at = waiting.pop();
    const facts = seen.has(at) ? undefined : lstatSync(at, { throwIfNoEntry: false });
    if (!facts) continue;
    seen.add(at);
    if ((count += 1) > most) return { key: hash.digest("hex"), whole: false };
    hash.update(`${path.relative(root, at)}\0${facts.isDirectory() ? "" : `${facts.size}\0${facts.mtimeMs}\0${facts.ino}\0${facts.mode}`}\0`);
    if (facts.isDirectory()) {
      const passed = homes.some((home) => inside(home, at)) ? CACHES : MADE;
      waiting.push(...under(at).filter((name) => !passed.has(name)).map((name) => path.join(at, name)));
    }
    if (!facts.isSymbolicLink()) continue;
    let real = null;
    try {
      real = realpathSync(at);
    } catch {
      // It leads nowhere, and what it says is all there is.
    }
    hash.update(`${real}\0`);
    // One that leads to the app itself adds nothing: that is looked at for its own sake.
    if ((follow || homes.includes(at)) && real !== null && !inside(real, root)) waiting.push(real);
  }
  return { key: hash.digest("hex"), whole: true };
}
