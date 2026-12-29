import { createHash, randomUUID } from "node:crypto";
import { lstatSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import path from "node:path";

/** What was put there, by name and checksum. It lies beside the files and is none of them, and its date is when the set was last used. */
const LIST = "files.json";
const FILES = "skills";
const ID = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;
/** A set lies under the build it is for and a name of its own: it is never moved, changed or replaced by another one. */
const SET = /^([A-Za-z0-9][A-Za-z0-9._-]*)@[0-9a-f]{8}$/;
const PART = /^[A-Za-z0-9_][A-Za-z0-9._-]*$/;
const DRAFT = /^\.new-[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

const digest = (bytes) => createHash("sha256").update(bytes).digest("hex");
const facts = (at) => lstatSync(at, { throwIfNoEntry: false });

function codeOf(error) {
  if (error.code === "ENOSPC" || error.code === "EDQUOT") return "no_room";
  if (["EACCES", "EPERM", "EROFS"].includes(error.code)) return "denied";
  return "failed";
}

/** Every file below a directory with its checksum, or null where something else lies among them. */
function contentOf(root) {
  const found = new Map();
  for (const waiting = [""]; waiting.length > 0; ) {
    const at = waiting.pop();
    for (const entry of readdirSync(path.join(root, at), { withFileTypes: true })) {
      const name = at ? `${at}/${entry.name}` : entry.name;
      if (entry.isDirectory()) waiting.push(name);
      else if (entry.isFile()) found.set(name, digest(readFileSync(path.join(root, name))));
      else return null;
    }
  }
  return found;
}

/** The names in a set, or null unless every file is as it was put there. Nothing is opened that is not a file of our own. */
function wholeAt(home) {
  try {
    if (!facts(home)?.isDirectory() || !facts(path.join(home, FILES))?.isDirectory() || !facts(path.join(home, LIST))?.isFile()) return null;
    const listed = Object.entries(JSON.parse(readFileSync(path.join(home, LIST), "utf8")));
    const found = contentOf(path.join(home, FILES));
    if (!found || listed.length === 0 || found.size !== listed.length || listed.some(([name, sum]) => found.get(name) !== sum)) return null;
    return listed.map(([name]) => name).sort();
  } catch {
    return null;
  }
}

/** One directory for each set. */
export function createLocalShelf({ directory }) {
  /** What lies in our own directory. A link in its place leads to somebody else's. */
  const entries = () => (facts(directory)?.isDirectory() ? readdirSync(directory).sort() : []);

  function find(id) {
    if (!ID.test(id)) throw new Error("bad name for a set of guides");
    for (const name of entries().filter((entry) => SET.exec(entry)?.[1] === id)) {
      const home = path.join(directory, name);
      const names = wholeAt(home);
      if (names) return { home, names };
    }
    return null;
  }

  function lay(files, draft) {
    const listed = [];
    for (const [name, bytes] of files) {
      if (!name.split("/").every((part) => PART.test(part))) throw new Error("bad name for a guide");
      const file = path.join(draft, FILES, ...name.split("/"));
      mkdirSync(path.dirname(file), { recursive: true });
      writeFileSync(file, bytes, { flag: "wx" });
      listed.push([name, digest(bytes)]);
    }
    writeFileSync(path.join(draft, LIST), JSON.stringify(Object.fromEntries(listed)), { flag: "wx" });
  }

  return {
    async look(id) {
      const set = find(id);
      return set && { names: set.names, place: (name) => path.join(set.home, FILES, ...name.split("/")) };
    },
    async put(id, files, { proof } = {}) {
      const draft = path.join(directory, `.new-${randomUUID()}`);
      try {
        mkdirSync(directory, { recursive: true, mode: 0o700 });
        if (!facts(directory).isDirectory()) return { ok: false, code: "denied" };
        lay(files, draft);
        if (proof && !(await proof((name) => path.join(draft, FILES, ...name.split("/"))))) return { ok: false, code: "does_not_run" };
        // Somebody else may have been faster, and one is enough.
        if (!find(id)) renameSync(draft, path.join(directory, `${id}@${randomUUID().slice(0, 8)}`));
        return { ok: true };
      } catch (error) {
        return { ok: false, code: codeOf(error) };
      } finally {
        if (facts(directory)?.isDirectory()) rmSync(draft, { recursive: true, force: true });
      }
    },
    async read(id) {
      const set = find(id);
      if (!set) return null;
      try {
        const listed = JSON.parse(readFileSync(path.join(set.home, LIST), "utf8"));
        const files = new Map(set.names.map((name) => [name, readFileSync(path.join(set.home, FILES, ...name.split("/")))]));
        return [...files].every(([name, bytes]) => digest(bytes) === listed[name]) ? files : null;
      } catch {
        // Somebody took it away in this very moment.
        return null;
      }
    },
    async list() {
      return [...new Set(entries().flatMap((entry) => SET.exec(entry)?.[1] ?? []))];
    },
    async drop(id) {
      for (const name of entries().filter((entry) => SET.exec(entry)?.[1] === id)) {
        const home = path.join(directory, name);
        if (facts(home)?.isDirectory()) rmSync(home, { recursive: true, force: true });
      }
    },
    async used(id, at) {
      const set = find(id);
      if (set) utimesSync(path.join(set.home, LIST), new Date(at), new Date(at));
    },
    async clear(before) {
      for (const name of entries().filter((entry) => SET.test(entry) || DRAFT.test(entry))) {
        const home = path.join(directory, name);
        const last = facts(path.join(home, LIST)) ?? facts(home);
        if (facts(home)?.isDirectory() && last.mtimeMs < before) rmSync(home, { recursive: true, force: true });
      }
    },
  };
}
