/**
 * Which versions of this skill may be run, and which one is. The copy that is
 * installed never changes by itself; newer ones lie on a shelf, and one of
 * those is only ever run after its signature was looked at, each time anew.
 *
 * Who may sign is said by a grant, which another key signs that is used for
 * nothing else. A version brings along the newest grant there was, and what a
 * newer grant no longer names has signed nothing that counts, also not what
 * lies on the shelf already.
 */
import { compareVersions, parseVersion } from "./version.mjs";

const TOPIC = "skill";
/** Grants that were seen, each under its own number: whoever writes one down cannot take another away, however late it comes. */
const GRANT = "grant-";
/** The kinds of version this copy knows how to run. */
const SHELLS = [1];
/** What a version says of itself, and who has signed that. It lies among its files. */
export const SIGNED = "signed.json";
export const ENTRY = "scripts/command.mjs";
export const GUIDE = "GUIDE.md";
const NUMBER = /^(0|[1-9]\d{0,5})(\.(0|[1-9]\d{0,5})){2}$/;
const PART = /^[A-Za-z0-9_][A-Za-z0-9._-]{0,99}$/;
/** Names that mean something else on one of the systems. */
const RESERVED = /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i;
const MOST_BYTES = 8 * 1024 * 1024;
const UNUSED_MS = 7 * 24 * 60 * 60 * 1000;
/** So many of the newest stay, whether they are used or not. */
const KEPT = 2;

export const isNumber = (text) => typeof text === "string" && NUMBER.test(text);
export const compare = (one, other) => compareVersions(parseVersion(one), parseVersion(other));

const isText = (value) => typeof value === "string";

function parsed(text) {
  try {
    return Object(JSON.parse(text));
  } catch {
    return {};
  }
}

/** Whether these names make the same files on every disk: none leads elsewhere, and no two are one where capitals do not count. */
export function soundNames(names) {
  const taken = new Map();
  return names.every((name) => {
    const parts = name.split("/");
    if (!parts.every((part) => PART.test(part) && !part.endsWith(".") && !RESERVED.test(part))) return false;
    return parts.every((_, at) => {
      const place = parts.slice(0, at + 1).join("/");
      const kind = at === parts.length - 1 ? "file" : "folder";
      const before = taken.get(place.toLowerCase());
      taken.set(place.toLowerCase(), { place, kind });
      return before === undefined || (before.place === place && before.kind === kind && kind === "folder");
    });
  });
}

/** What a grant says, or null where the one key that may has not signed it. */
function grantIn({ verifies, trust }, given) {
  if (!isText(given?.text) || !isText(given.signature) || !verifies(trust.root, given.text, given.signature)) return null;
  const { serial, keys } = parsed(given.text);
  return Number.isSafeInteger(serial) && serial > 0 && Array.isArray(keys) && keys.length > 0 && keys.every(isText) ? { serial, keys, given } : null;
}

/** The newest grant this machine has seen. */
function grantHere(deps) {
  const { records, trust } = deps;
  const known = [trust.grant, ...records.list(GRANT).map((name) => records.read(name))].map((given) => grantIn(deps, given)).filter(Boolean);
  return known.sort((one, other) => other.serial - one.serial)[0] ?? null;
}

/** Keeps a grant that is newer than all before, also where the version that brought it is of no use: what it takes back is taken back from now on. */
export function heed(deps, files) {
  const brought = grantIn(deps, parsed(files.get(SIGNED)).grant);
  if (brought && brought.serial > (grantHere(deps)?.serial ?? 0)) deps.records.write(`${GRANT}${brought.serial}`, brought.given);
}

/** Looks at all files of a version: `{ ok: true, value: { version, installed } }`, or why nothing of it may be run. */
export function examine(deps, files) {
  const no = (code) => ({ ok: false, code });
  const { manifest: text, signature, grant } = parsed(files.get(SIGNED));
  const [here, brought] = [grantHere(deps), grantIn(deps, grant)];
  const newest = brought && (!here || brought.serial > here.serial) ? brought : here;
  if (!isText(text) || !isText(signature) || !newest?.keys.some((key) => deps.verifies(key, text, signature))) return no("bad_signature");
  const { version, shell, installed, files: listed } = parsed(text);
  const names = Object.keys(Object(listed));
  if (!isNumber(version) || !isNumber(installed) || !Number.isSafeInteger(shell)) return no("bad_archive");
  if (!SHELLS.includes(shell)) return no("other_shell");
  if (names.length !== files.size - 1 || names.includes(SIGNED) || !soundNames([...names, SIGNED]) || ![ENTRY, GUIDE].every((name) => names.includes(name))) return no("bad_archive");
  let size = 0;
  for (const name of names) {
    const bytes = files.get(name);
    if (!bytes || deps.digest(bytes) !== listed[name]) return no("bad_archive");
    if ((size += bytes.length) > MOST_BYTES) return no("too_large");
  }
  return { ok: true, value: { version, installed } };
}

/** What is told of a version that may be run. `needs` is the number of the oldest installed copy that goes with it. */
const entryOf = (name, version, place, needs) => ({ name, version, needs, file: place(ENTRY), guide: place(GUIDE) });
/** Its name is made from all of its files, and only for whoever wants it: a newer version comes whatever is the matter with them. */
const installedEntry = ({ installed }) => ({ ...entryOf(null, installed.version, installed.place, installed.version), get name() { return installed.name(); } });

/** One from the shelf, if all of it is as it was signed. From here on nobody takes it away. */
async function fromShelf(deps, number) {
  const { shelf, clock, log } = deps;
  try {
    const files = await shelf.read(number);
    const seen = files && examine(deps, files);
    if (!seen) return null;
    if (!seen.ok || seen.value.version !== number) {
      log.write(TOPIC, `${number}: ${seen.code ?? "another version"}`);
      return null;
    }
    await shelf.used(number, clock.now()).catch(() => {});
    const set = await shelf.look(number);
    return set && entryOf(number, number, set.place, seen.value.installed);
  } catch (error) {
    log.write(TOPIC, String(error?.stack ?? error));
    return null;
  }
}

/** The numbers on the shelf, the highest first. */
async function numbersOn({ shelf, log }) {
  try {
    return (await shelf.list()).filter(isNumber).sort((one, other) => compare(other, one));
  } catch (error) {
    log.write(TOPIC, String(error?.stack ?? error));
    return [];
  }
}

/** The version that goes by this name, or null. An older one than the installed is one as well: work that it began has to be ended by it. */
export async function named(deps, name) {
  if (isNumber(name)) return fromShelf(deps, name);
  const { installed } = deps;
  return isText(name) && name.startsWith(`${installed.version}+`) && name === installed.name() ? installedEntry(deps) : null;
}

/** What may be run for new work, the best first, and last the copy that is installed. */
export async function* choices(deps) {
  for (const number of await numbersOn(deps)) {
    if (compare(number, deps.installed.version) < 0) break;
    const entry = await fromShelf(deps, number);
    if (entry) yield entry;
  }
  yield installedEntry(deps);
}

/** Whether this number is on the shelf and may be run. One that is there and may not is taken away, or it would stand in the way for good. */
export async function has(deps, number) {
  if (await fromShelf(deps, number)) return true;
  await deps.shelf.drop(number);
  return false;
}

/** Puts one there that was looked at. `works` is asked when all of it lies on the disk, and before anybody else can find it. */
export const take = ({ shelf, works }, files, version) => shelf.put(version, files, { proof: (place) => works(place(ENTRY)) });

/** Takes away what nobody has used for long. The newest stay, and those in `needed`. */
export async function tidy(deps, needed) {
  const { shelf, clock, log } = deps;
  try {
    const numbers = await numbersOn(deps);
    const staying = [];
    for (const number of numbers) if (staying.length < KEPT && (await fromShelf(deps, number))) staying.push(number);
    for (const number of numbers) if (needed.includes(number)) await shelf.used(number, clock.now());
    await shelf.clear(clock.now() - UNUSED_MS);
  } catch (error) {
    log.write(TOPIC, String(error?.stack ?? error));
  }
}
