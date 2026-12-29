/** What tells a copy of this skill that nobody has signed from another one of the same number. */
import { createHash, randomBytes } from "node:crypto";
import { closeSync, constants, fstatSync, openSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";

const ODD = "odd-";
/** What the system puts there when somebody opens the folder to look at it. */
const BESIDE = ".DS_Store";
const digest = (bytes) => createHash("sha256").update(bytes).digest("hex");

function read(at) {
  // Whatever has come to lie there since it was looked at: it is not waited for, and no link is followed.
  const handle = openSync(at, constants.O_RDONLY | (constants.O_NONBLOCK ?? 0) | (constants.O_NOFOLLOW ?? 0));
  try {
    if (!fstatSync(handle).isFile()) throw new Error("no file");
    return readFileSync(handle);
  } finally {
    closeSync(handle);
  }
}

/** All files with what is in them; null where that does not say what would run: a link leads elsewhere, and what cannot be read may be anything. */
function contentOf(home) {
  const lines = [];
  try {
    for (const waiting = [""]; waiting.length > 0; ) {
      const at = waiting.pop();
      for (const entry of readdirSync(path.join(home, at), { withFileTypes: true })) {
        if (entry.name === BESIDE && entry.isFile()) continue;
        const name = at ? `${at}/${entry.name}` : entry.name;
        if (entry.isDirectory()) waiting.push(name);
        else if (entry.isFile()) lines.push(`${name}\0${digest(read(path.join(home, name)))}\n`);
        else return null;
      }
    }
  } catch {
    return null;
  }
  return lines.sort().join("");
}

/**
 * The same name means the same content. A copy that is more than plain files
 * gets another name each time, so that nothing it has found is ever taken for
 * the finding of a later one; it does its work and gets newer versions like any.
 */
export function nameOf(home, version) {
  const content = contentOf(home);
  return `${version}+${content === null ? `${ODD}${randomBytes(8).toString("hex")}` : digest(content).slice(0, 16)}`;
}

/** Whether what lies there now is the copy of this name, as far as anybody can tell. */
export function isStill(home, name) {
  const [version] = name.split("+");
  const odd = (one) => one.startsWith(`${version}+${ODD}`);
  const now = nameOf(home, version);
  return now === name || (odd(now) && odd(name));
}
