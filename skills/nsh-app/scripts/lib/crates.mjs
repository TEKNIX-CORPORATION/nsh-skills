/** The crates a Cargo manifest asks for. What Cargo fetches is compiled with the user's rights, build scripts included. */

/** A key may be written in several parts, each of them in quotes or without. */
const PART = String.raw`(?:"(?:[^"\\\n]|\\.)*"|'[^'\n]*'|[\w-]+)`;
const KEY = String.raw`(${PART}(?:\s*\.\s*${PART})*)`;
const TABLE = new RegExp(String.raw`^\s*\[\[?\s*${KEY}\s*\]\]?\s*(?:#.*)?$`);
const LINE = new RegExp(String.raw`^\s*${KEY}\s*=\s*(.*)$`);
/** Below these names a manifest says which crates it wants: for patches by where they come from, elsewhere by their names. */
const ASKING = /^(?:(?:dev[-_]|build[-_])?dependencies|patch|replace)$/;
const FROM = /\b(package|git|registry|registry-index|path)["']?\s*=\s*(?:"([^"\n]*)"|'([^'\n]*)')/g;

/** What a quoted part says: in double quotes a letter may be written as its code. */
function plainPart(part) {
  if (!part.startsWith('"')) return part.replace(/^'|'$/g, "");
  try {
    return JSON.parse(part.replace(/\\U([0-9a-fA-F]{8})/g, (_all, code) => String.fromCodePoint(Number.parseInt(code, 16))));
  } catch {
    // Cargo does not read it either.
    return part;
  }
}

const partsOf = (key) => key.match(new RegExp(PART, "g")).map(plainPart);

/** Each table and each key of a manifest, as the parts of its whole path. */
function* keysIn(text) {
  let table = [];
  for (const line of text.split(/\r?\n/)) {
    const header = TABLE.exec(line)?.[1];
    if (header !== undefined) table = partsOf(header);
    const key = header === undefined ? LINE.exec(line)?.[1] : undefined;
    if (header !== undefined || key !== undefined) yield { parts: [...table, ...(key === undefined ? [] : partsOf(key))], line, header: header !== undefined };
  }
}

/** Whether other crates take their lock and settings from this manifest. */
export function isWorkspace(text) {
  for (const { parts } of keysIn(text)) if (parts[0] === "workspace") return true;
  return false;
}

/** The crate a line speaks of, by all the names that lead to it; the line itself where it names several at once, null where it names none. */
function crateOf(parts, line) {
  const at = parts.findIndex((part) => ASKING.test(part));
  if (at >= 0) return parts[at + (parts[at] === "patch" ? 2 : 1)] ?? line;
  return /^[^=]*=\s*\{.*(?:dependencies|patch|replace)/.test(line) ? line : null;
}

/**
 * Each crate by its name in the manifest, with where it is taken from. The
 * version is no part of that, and one in a directory is not fetched. A line
 * that names several stands for all of them, whatever it says of one.
 */
export function cratesIn(text) {
  const found = new Map();
  for (const { parts, line, header } of keysIn(text)) {
    const name = crateOf(parts, line.trim());
    if (name === null || (header && name === line.trim())) continue;
    const from = !header && name !== line.trim() ? [...line.matchAll(FROM)].map((match) => `${match[1]}=${match[2] ?? match[3]}\n`).join("") : "";
    found.set(name, (found.get(name) ?? "") + from);
  }
  return [...found].filter(([, from]) => !/^path=[^\n]*\n$/.test(from)).map(([name, from]) => ({ package: name, from }));
}
