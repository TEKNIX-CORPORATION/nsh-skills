import { createHash, randomUUID } from "node:crypto";
import { chmodSync, constants, copyFileSync, existsSync, linkSync, lstatSync, mkdirSync, readFileSync, readdirSync, readlinkSync, realpathSync, renameSync, rmSync, rmdirSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { cp } from "node:fs/promises";
import { homedir } from "node:os";
import path from "node:path";
import { cratesIn, isWorkspace } from "../../lib/crates.mjs";
import { directoriesIn, isPlain } from "../../lib/directories.mjs";
import { flushDirectory, flushFile, makeDirectory, placeNew } from "../../lib/disk.mjs";
import { installedIn } from "../../lib/installed.mjs";
import { run } from "../../lib/run.mjs";

const LIMITS = { files: 50_000, bytes: 1024 * 1024 * 1024 };
/** Made by tools, not by people: never taken along and never brought back. */
const MADE = new Set([".git", ".nsh", "node_modules", "target"]);
/** Ignored by the repository and still needed to build. */
const NEEDED = ["node_modules", ".nsh/vendor"];
/** What an app is locked to decides how it is built, also where the repository ignores the lock. */
const LOCKS = ["nsh.lock", "Cargo.lock"];
const CRATE = "Cargo.toml";
/** The same goes for what tells Cargo how to build, which it looks for in every directory above as well. */
const SETTINGS = [".cargo/config.toml", ".cargo/config", "rust-toolchain.toml", "rust-toolchain"];
const MOST_LISTING = 64 * 1024 * 1024;
const SUBMODULE = "160000";
const REDIRECTED = /^GIT_(DIR|WORK_TREE|INDEX_FILE|COMMON_DIR|PREFIX|OBJECT_DIRECTORY|NAMESPACE)$/;

class Refused extends Error {
  constructor(code) {
    super(code);
    this.code = code;
  }
}

const hashOf = (bytes) => createHash("sha256").update(bytes).digest("hex");
const slashed = (name) => name.split(path.sep).join("/");
const placed = (root, name) => path.join(root, ...name.split("/"));
const parentOf = (name) => name.slice(0, Math.max(0, name.lastIndexOf("/")));
const inside = (root, file) => file === root || file.startsWith(root + path.sep);
const made = (name) => name.split("/").some((part) => MADE.has(part));
const codeOf = (error, otherwise) => {
  if (error instanceof Refused) return error.code;
  if (error.code === "ENOSPC" || error.code === "EDQUOT") return "no_room";
  return ["EACCES", "EPERM", "EROFS"].includes(error.code) ? "denied" : otherwise;
};

/** The facts of what lies at a place, a link itself being one; null for nothing, also where a file stands in the way. */
function factsAt(file) {
  try {
    return lstatSync(file);
  } catch (error) {
    if (error.code === "ENOENT" || error.code === "ENOTDIR") return null;
    throw error;
  }
}

/** Tells of a name below a directory whether the way there leads through a link: what lies behind one is not the repository's. */
function linksOn(root) {
  const known = new Map([["", false]]);
  const linked = (at) => {
    if (!known.has(at)) known.set(at, linked(parentOf(at)) || (factsAt(placed(root, at))?.isSymbolicLink() ?? false));
    return known.get(at);
  };
  return (name) => linked(parentOf(name));
}

/** What lies at a place: nothing, a plain file by its content and mode, a link by its target, or something else. */
export function entryAt(file) {
  const facts = factsAt(file);
  if (!facts) return null;
  if (facts.isSymbolicLink()) return { hash: hashOf(readlinkSync(file)), mode: "link" };
  if (!facts.isFile()) return { hash: "", mode: "other" };
  return { hash: hashOf(readFileSync(file)), mode: facts.mode & 0o777 };
}
export const sameEntry = (a, b) => (a === null || b === null ? a === b : a.hash === b.hash && a.mode === b.mode);

/** Git without the settings that make it run a program or look at another repository. */
async function git(directory, args, { input, accept = [0] } = {}) {
  const env = { ...process.env, GIT_OPTIONAL_LOCKS: "0" };
  for (const name of Object.keys(env)) if (REDIRECTED.test(name)) delete env[name];
  const result = await run("git", ["-c", "core.fsmonitor=false", "-c", "core.quotePath=false", ...args], { cwd: directory, env, timeoutMs: 60_000, most: MOST_LISTING, input });
  return accept.includes(result.exit) ? result.stdout.split("\0").filter(Boolean) : null;
}

function walk(root) {
  const names = [];
  const waiting = [""];
  while (waiting.length > 0) {
    const at = waiting.pop();
    for (const entry of readdirSync(path.join(root, at), { withFileTypes: true })) {
      if (MADE.has(entry.name)) continue;
      const name = path.join(at, entry.name);
      if (entry.isDirectory()) waiting.push(name);
      else names.push(slashed(name));
      if (names.length > LIMITS.files) throw new Refused("too_large");
    }
  }
  return names;
}

/** Every file a repository is made of, as it lies on the disk, and the repositories within it that were fetched. */
async function listing(top) {
  const repositories = [];
  const absent = [];
  const names = new Set();
  const waiting = [""];
  while (waiting.length > 0) {
    const at = waiting.pop();
    const directory = at ? placed(top, at) : top;
    const below = (name) => (at ? `${at}/${name}` : name);
    const tracked = await git(directory, ["ls-files", "-z", "--stage"]);
    const others = await git(directory, ["ls-files", "-z", "--others", "--exclude-standard"]);
    if (!tracked || !others) throw new Refused("unreadable");
    repositories.push(at);
    for (const line of tracked) {
      const name = below(line.slice(line.indexOf("\t") + 1));
      if (!line.startsWith(SUBMODULE)) names.add(name);
      else if (existsSync(path.join(placed(top, name), ".git"))) waiting.push(name);
      else absent.push(name);
    }
    for (const name of others) {
      if (made(name)) continue;
      // Another repository that merely lies here is listed as one directory.
      if (name.endsWith("/")) waiting.push(below(name.slice(0, -1)));
      else names.add(below(name));
    }
    if (names.size > LIMITS.files) throw new Refused("too_large");
  }
  return { repositories, absent, names: [...names].sort() };
}

/** These names beside the app and in every directory around it, up to the repository's top. */
function around(inTop, names) {
  const found = [];
  for (let at = inTop; ; at = parentOf(at)) {
    found.push(...names.map((name) => (at ? `${at}/${name}` : name)));
    if (at === "") return found;
  }
}

const besideCrates = (names) => names.filter((name) => path.posix.basename(name) === CRATE).map((name) => path.posix.join(path.posix.dirname(name), "Cargo.lock"));
/** Every place of a lock the app may be built with: around it, and beside a crate it may take from anywhere in the repository. */
const locksFor = (inTop, names) => [...around(inTop, LOCKS), ...besideCrates(names)];

/** Every file a copy is made of: those of the repository, and those it is built with though the repository ignores them. */
async function filesOf(top, inTop, named) {
  const listed = named ? await listing(top) : { repositories: [], absent: [], names: walk(top) };
  const needed = [...locksFor(inTop, listed.names), ...around(inTop, SETTINGS)].filter((name) => factsAt(placed(top, name)));
  return { ...listed, names: [...new Set([...listed.names, ...needed])].sort() };
}

const holdsWorkspace = (at) => Boolean(factsAt(placed(at, CRATE))) && isWorkspace(readFileSync(placed(at, CRATE), "utf8"));

/** Whether Cargo is told how to build from above the repository, by settings or as part of a workspace. A copy lies elsewhere, where that does not hold. */
function toldFromAbove(top, names) {
  const crates = names.filter((name) => path.posix.basename(name) === CRATE).map(parentOf);
  if (crates.length === 0) return false;
  const home = realpathSync(homedir());
  // It looks for a workspace from the crate upwards, and the first one counts.
  const free = crates.some((at) => !around(at, [""]).some((place) => holdsWorkspace(placed(top, place))));
  for (let at = path.dirname(top); ; at = path.dirname(at)) {
    // What the settings at home say holds for the copies as well.
    if (at !== home && SETTINGS.some((name) => factsAt(placed(at, name)))) return true;
    if (free && holdsWorkspace(at)) return true;
    if (at === home || path.dirname(at) === at) return false;
  }
}

/** A link is taken along only when it means the same inside the copy. */
function checkLink(top, file) {
  const target = readlinkSync(file);
  if (path.isAbsolute(target)) throw new Refused("leads_outside");
  let real;
  try {
    real = realpathSync(file);
  } catch {
    real = path.resolve(path.dirname(file), target);
  }
  if (!inside(top, real)) throw new Refused("leads_outside");
  return target;
}

/** A copy is made only of a repository whose libraries by directory lie in it. */
function checkReferences(top, name, text, absent) {
  for (const place of directoriesIn(name, text)) {
    // Written in any other way it would lead from the copy to somewhere else than from here.
    if (!isPlain(place)) throw new Refused("leads_outside");
    const file = path.resolve(top, path.dirname(name), place);
    const real = existsSync(file) ? realpathSync(file) : file;
    if (!inside(top, file) || !inside(top, real)) throw new Refused("leads_outside");
    if (absent.some((at) => inside(placed(top, at), file))) throw new Refused("submodule_missing");
  }
}

/** Where tools put what an app is built from, for the repository and for the app in it. */
const neededBy = (inTop) => [...new Set([...NEEDED, ...NEEDED.map((name) => (inTop ? `${inTop}/${name}` : name))])];

/** Copies of a user's repository to work in, and the way back into it, one file at a time. */
export function createLocalWorkspace({ directory, link = linkSync, rename = renameSync, copy = copyFileSync }) {
  const isId = (name) => /^[a-z0-9-]+$/.test(name);
  const placeOf = (id) => {
    if (!isId(id)) throw new Error("bad workspace name");
    return path.join(directory, id);
  };
  const treeOf = (id) => path.join(placeOf(id), "tree");
  const factsOf = (id) => JSON.parse(readFileSync(path.join(placeOf(id), "facts.json"), "utf8"));
  const describe = (id, facts) => {
    writeFileSync(path.join(placeOf(id), "facts.json"), JSON.stringify(facts), { mode: 0o600 });
    const tree = realpathSync(treeOf(id));
    return { id, top: facts.top, inTop: facts.inTop, tree, app: facts.inTop ? placed(tree, facts.inTop) : tree };
  };
  const newPlace = (kind) => {
    const id = `${kind}-${randomUUID()}`;
    makeDirectory(placeOf(id), { mode: 0o700 });
    return id;
  };

  const place = (draft, file) => placeNew(draft, file, { link, copy });

  /** Puts back what was taken out, unless there is a newer one. That works on a full disk too. */
  function giveBack(side, file) {
    try {
      return place(side, file);
    } catch (error) {
      if (factsAt(file)) throw error;
      renameSync(side, file);
      return true;
    }
  }

  function partsOf(id, name) {
    const file = placed(factsOf(id).top, name);
    const short = id.slice(-8);
    return { file, parent: path.dirname(file), side: path.join(path.dirname(file), `.${path.basename(file)}.${short}.old`), draft: path.join(path.dirname(file), `.${path.basename(file)}.${short}.new`) };
  }

  /** Whether the way to a file leads through no link. */
  function straight(top, parent) {
    let at = parent;
    while (!existsSync(at) && at !== path.dirname(at)) at = path.dirname(at);
    return realpathSync(at) === path.join(realpathSync(top), path.relative(top, at));
  }

  const port = {
    /** Copies the repository around `root`. The copy is never worked in: work happens in clones of it. */
    async stage(root) {
      let id = null;
      try {
        const app = realpathSync(root);
        const named = (await git(app, ["rev-parse", "--show-toplevel"]))?.[0]?.replace(/\r?\n$/, "");
        const top = named ? realpathSync(named) : app;
        const inTop = slashed(path.relative(top, app));
        const { repositories, absent, names } = await filesOf(top, inTop, Boolean(named));
        if (toldFromAbove(top, names)) throw new Refused("leads_outside");
        // Looked at before it is copied: what is installed while that goes on makes it another one.
        const installed = installedIn(top, neededBy(inTop));
        id = newPlace("copy");
        const tree = treeOf(id);
        mkdirSync(tree);
        const entries = {};
        const behindLink = linksOn(top);
        let bytes = 0;
        for (const name of names) {
          const from = placed(top, name);
          const facts = behindLink(name) ? null : factsAt(from);
          if (!facts || !(facts.isFile() || facts.isSymbolicLink())) continue;
          const to = placed(tree, name);
          mkdirSync(path.dirname(to), { recursive: true });
          if (facts.isSymbolicLink()) {
            const target = checkLink(top, from);
            symlinkSync(target, to);
            entries[name] = { hash: hashOf(target), mode: "link" };
            continue;
          }
          bytes += facts.size;
          if (bytes > LIMITS.bytes) throw new Refused("too_large");
          const content = readFileSync(from);
          if (/(^|\/)(Cargo\.toml|nsh\.json)$/.test(name)) checkReferences(top, name, content.toString("utf8"), absent);
          const mode = facts.mode & 0o777;
          writeFileSync(to, content);
          chmodSync(to, mode);
          entries[name] = { hash: hashOf(content), mode };
        }
        const linked = [];
        for (const needed of neededBy(inTop)) {
          const from = placed(top, needed);
          if (!factsAt(from) || existsSync(placed(tree, needed))) continue;
          // Behind a link it would lie at another depth in the copy, and links within it would lead elsewhere.
          if (!straight(top, path.dirname(from))) throw new Refused("leads_outside");
          const follow = (file) => {
            const target = checkLink(top, file);
            // One that led nowhere to begin with is no worse off in the copy.
            if (existsSync(file)) linked.push(path.join(tree, path.relative(top, file)));
            return target;
          };
          if (lstatSync(from).isSymbolicLink()) {
            const target = follow(from);
            mkdirSync(path.dirname(placed(tree, needed)), { recursive: true });
            symlinkSync(target, placed(tree, needed));
            continue;
          }
          for (const waiting = [from]; waiting.length > 0; ) {
            for (const entry of readdirSync(waiting[0], { withFileTypes: true })) {
              const file = path.join(waiting[0], entry.name);
              if (entry.isDirectory()) waiting.push(file);
              else if (entry.isSymbolicLink()) follow(file);
              else bytes += statSync(file).size;
              if (bytes > LIMITS.bytes) throw new Refused("too_large");
            }
            waiting.shift();
          }
          await cp(from, placed(tree, needed), { recursive: true, verbatimSymlinks: true, mode: constants.COPYFILE_FICLONE });
        }
        // What a link stands for may be something the repository ignores, and that was not taken along.
        if (linked.some((file) => !existsSync(file))) throw new Refused("leads_outside");
        if (!installed.whole) throw new Refused("too_large");
        return { ok: true, value: describe(id, { top, inTop, git: Boolean(named), repositories, entries, installed: installed.key }) };
      } catch (error) {
        if (id) rmSync(placeOf(id), { recursive: true, force: true });
        return { ok: false, code: codeOf(error, "unreadable") };
      }
    },

    /** Another copy of a copy, as it is now. */
    async clone(from) {
      const id = newPlace("copy");
      try {
        await cp(treeOf(from), treeOf(id), { recursive: true, verbatimSymlinks: true, preserveTimestamps: true, mode: constants.COPYFILE_FICLONE });
        return { ok: true, value: describe(id, factsOf(from)) };
      } catch (error) {
        rmSync(placeOf(id), { recursive: true, force: true });
        return { ok: false, code: codeOf(error, "unreadable") };
      }
    },

    /** What was copied when the repository was staged. */
    original: (id) => factsOf(id).entries,

    /** The files of a copy as they are now, without what the repository ignores or the tools made; null when they cannot be told apart. */
    async entries(id) {
      try {
        const { top, inTop, repositories, entries: known } = factsOf(id);
        const tree = treeOf(id);
        const found = {};
        const behindLink = linksOn(tree);
        const add = (name) => {
          const entry = behindLink(name) ? null : entryAt(placed(tree, name));
          if (entry) found[name] = entry;
        };
        Object.keys(known).forEach(add);
        const fresh = walk(tree).filter((name) => !Object.hasOwn(known, name));
        const ignored = new Set();
        // Also one that was made since the copy was: without it the app would be built from other versions than were tried.
        const locks = locksFor(inTop, [...Object.keys(found), ...fresh]);
        // Each repository answers for its own files only.
        const owner = (name) => repositories.filter((at) => at === "" || name.startsWith(`${at}/`)).sort((a, b) => b.length - a.length)[0];
        for (const at of repositories) {
          const home = at ? placed(top, at) : top;
          const own = fresh.filter((name) => owner(name) === at).map((name) => (at ? name.slice(at.length + 1) : name));
          // Where the repository has a link, git has no answer. Such a file counts, and with it that the link is gone.
          const outOfReach = linksOn(home);
          const asked = own.filter((name) => !outOfReach(name));
          if (asked.length === 0) continue;
          const answer = await git(home, ["check-ignore", "-z", "--stdin"], { input: `${asked.join("\0")}\0`, accept: [0, 1] });
          // Taken for "nothing is ignored", what a build left behind would end up in the user's repository.
          if (answer === null) return null;
          for (const name of answer) ignored.add(at ? `${at}/${name}` : name);
        }
        fresh.filter((name) => !ignored.has(name) || locks.includes(name)).forEach(add);
        return found;
      } catch {
        return null;
      }
    },

    /** The files of the repository a copy was made from, as they are now; null when they cannot be read. */
    async live(id) {
      const { top, inTop, git: named } = factsOf(id);
      try {
        const { names } = await filesOf(top, inTop, named);
        const found = {};
        const behindLink = linksOn(top);
        for (const name of names) {
          const entry = behindLink(name) ? null : entryAt(placed(top, name));
          if (entry && entry.mode !== "other") found[name] = entry;
        }
        return found;
      } catch {
        return null;
      }
    },

    /** Whether what tools had installed for the app is still what was copied. */
    async installed(id) {
      const { top, inTop, installed } = factsOf(id);
      try {
        return installedIn(top, neededBy(inTop)).key === installed;
      } catch {
        return false;
      }
    },

    async texts(id, names) {
      const tree = treeOf(id);
      return new Map(names.map((name) => [name, factsAt(placed(tree, name))?.isFile() ? readFileSync(placed(tree, name), "utf8") : null]));
    },

    /**
     * The directories these files of a copy name as libraries, as places in the
     * repository; null for one that leads out of it or is written so that it may.
     */
    async references(id, names) {
      const tree = treeOf(id);
      const texts = await port.texts(id, names);
      return names.flatMap((name) =>
        directoriesIn(name, texts.get(name) ?? "").map((place) => {
          const file = path.resolve(placed(tree, name), "..", place);
          return { name, place: isPlain(place) && inside(tree, file) ? slashed(path.relative(tree, file)) : null };
        }),
      );
    },

    /** The packages these files of a copy have fetched and compiled, and from where, beside those in the app's own lock. */
    async fetched(id, names) {
      const manifests = names.filter((name) => path.posix.basename(name) === CRATE);
      const texts = await port.texts(id, manifests);
      return manifests.flatMap((name) => cratesIn(texts.get(name) ?? "").map((item) => ({ name, ...item })));
    },

    /**
     * Makes the repository's files of one copy those of another, which somebody
     * may be working in meanwhile. The answer is what was taken over, by the
     * content that was read. A new or changed link is told of and not made.
     */
    async mirror(from, to) {
      const [wanted, there] = [await port.entries(from), await port.entries(to)];
      if (wanted === null || there === null) return { ok: false, code: "unreadable" };
      const [source, tree] = [treeOf(from), treeOf(to)];
      const same = (name) => Object.hasOwn(wanted, name) && Object.hasOwn(there, name) && sameEntry(wanted[name], there[name]);
      try {
        for (const name of Object.keys(there).filter((item) => typeof wanted[item]?.mode !== "number" && !same(item))) {
          const file = placed(tree, name);
          rmSync(file, { force: true });
          for (let at = path.dirname(file); at !== tree && readdirSync(at).length === 0; at = path.dirname(at)) rmdirSync(at);
        }
        const taken = { ...wanted };
        for (const [name, entry] of Object.entries(wanted)) {
          if (typeof entry.mode !== "number" || same(name)) continue;
          const file = placed(tree, name);
          const content = readFileSync(placed(source, name));
          mkdirSync(path.dirname(file), { recursive: true });
          rmSync(file, { force: true });
          writeFileSync(file, content);
          chmodSync(file, entry.mode);
          taken[name] = { hash: hashOf(content), mode: entry.mode };
        }
        return { ok: true, value: taken };
      } catch (error) {
        return { ok: false, code: codeOf(error, "unreadable") };
      }
    },

    /**
     * Brings files from one copy into another. With `over`, what is there has
     * to be what that says. The answer names the files that were not brought:
     * those where somebody has just saved another one, and those behind a link.
     */
    async carry(from, to, names, over = null) {
      const tree = treeOf(to);
      const behindLink = linksOn(tree);
      return names.filter((name) => {
        if (behindLink(name)) return true;
        const [source, file] = [placed(treeOf(from), name), placed(tree, name)];
        const known = over === null ? entryAt(file) : (over[name] ?? null);
        const as = (at) => sameEntry(entryAt(at), known);
        if (!as(file)) return true;
        const short = randomUUID().slice(0, 8);
        const [draft, side] = [`${file}.${short}.new`, `${file}.${short}.old`];
        mkdirSync(path.dirname(file), { recursive: true });
        try {
          copyFileSync(source, draft);
          // Taken out first and looked at then, so that a file saved in between is not written over.
          if (known !== null) rename(file, side);
          const brought = as(side) && place(draft, file);
          if (brought && as(side)) {
            rmSync(side, { force: true });
            return false;
          }
          // A program that still had the old file open may have written to it since.
          if (brought) renameSync(side, file);
          return true;
        } catch (error) {
          if (error.code === "ENOENT") return true;
          throw error;
        } finally {
          rmSync(draft, { force: true });
          // Whatever went wrong: this may be the only place where somebody's work still is.
          if (factsAt(side)) {
            giveBack(side, file);
            rmSync(side, { force: true });
          }
        }
      });
    },

    /** A text beside the copy, for whoever works in it. */
    async note(id, name, text) {
      const file = path.join(placeOf(id), name);
      writeFileSync(file, text, { mode: 0o600 });
      return file;
    },

    /**
     * Sets aside both sides of every change, on the disk, before anything is changed.
     * `before` and `after` are entries, null where there is no file.
     */
    async bundle({ original, work, changes }) {
      const id = newPlace("bundle");
      try {
        const { top } = factsOf(original);
        mkdirSync(path.join(placeOf(id), "saved"));
        for (const { name, before, after } of changes) {
          for (const [from, entry] of [[original, before], [work, after]]) {
            if (entry === null) continue;
            if (typeof entry.mode !== "number") throw new Refused("unsupported");
            const content = readFileSync(placed(treeOf(from), name));
            if (hashOf(content) !== entry.hash) throw new Refused("moved");
            const file = path.join(placeOf(id), "saved", entry.hash);
            writeFileSync(file, content, { mode: 0o600 });
            flushFile(file);
          }
        }
        const directories = new Set();
        for (const { name } of changes.filter((change) => change.before === null)) {
          for (let at = path.posix.dirname(name); at !== "."; at = path.posix.dirname(at)) if (!existsSync(placed(top, at))) directories.add(at);
        }
        writeFileSync(path.join(placeOf(id), "facts.json"), JSON.stringify({ top, directories: [...directories] }), { mode: 0o600 });
        flushFile(path.join(placeOf(id), "facts.json"));
        for (const at of [path.join(placeOf(id), "saved"), placeOf(id)]) flushDirectory(at);
        return { ok: true, value: id };
      } catch (error) {
        rmSync(placeOf(id), { recursive: true, force: true });
        return { ok: false, code: codeOf(error, "unreadable") };
      }
    },

    /** How far one change has come: "before", "after", "taken" out in between, or "other": somebody else's. */
    async stateOf(id, { name, before, after }) {
      const { file, side } = partsOf(id, name);
      const now = entryAt(file);
      const aside = entryAt(side);
      if (aside !== null && !sameEntry(aside, before)) return "other";
      if (now === null && aside !== null) return after === null ? "after" : "taken";
      if (sameEntry(now, before)) return "before";
      return sameEntry(now, after) ? "after" : "other";
    },

    /**
     * Makes one change where the file is still as it was: takes it out, looks at
     * it, and puts the new one in a place that must be empty. Whoever saves the
     * file in between keeps what they saved.
     */
    async put(id, change) {
      const { name, before, after } = change;
      const { top, directories } = factsOf(id);
      const { file, parent, side, draft } = partsOf(id, name);
      try {
        const state = await port.stateOf(id, change);
        if (state === "other" || !straight(top, parent)) return { ok: false, code: "moved" };
        if (state === "after") {
          rmSync(side, { force: true });
          return { ok: true };
        }
        if (after !== null) {
          const content = readFileSync(path.join(placeOf(id), "saved", after.hash));
          if (hashOf(content) !== after.hash) return { ok: false, code: "damaged" };
          makeDirectory(parent);
          rmSync(draft, { force: true });
          writeFileSync(draft, content, { mode: 0o600 });
          chmodSync(draft, after.mode);
          flushFile(draft);
        }
        if (state === "before" && before !== null) {
          rmSync(side, { force: true });
          rename(file, side);
        }
        const kept = () => before === null || sameEntry(entryAt(side), before);
        if (!kept()) {
          // Saved in the instant before it was taken out: it goes back unless there is a newer one.
          if (place(side, file)) return { ok: false, code: "moved" };
          return { ok: false, code: "moved", aside: side };
        }
        if (after !== null) {
          let done;
          try {
            done = place(draft, file);
          } catch (error) {
            if (before !== null) giveBack(side, file);
            throw error;
          }
          if (!done) {
            rmSync(side, { force: true });
            return { ok: false, code: "moved" };
          }
        }
        // A program that still had the old file open may have written to it since.
        if (!kept()) return { ok: false, code: "moved", aside: side };
        rmSync(side, { force: true });
        if (after === null) {
          for (const at of directories.filter((item) => name.startsWith(`${item}/`)).sort((a, b) => b.length - a.length)) {
            try {
              rmdirSync(placed(top, at));
            } catch {
              break;
            }
          }
        }
        flushDirectory(parent);
        return { ok: true };
      } catch (error) {
        return { ok: false, code: codeOf(error, "denied") };
      } finally {
        rmSync(draft, { force: true });
      }
    },

    /**
     * Brings a change that was cut short to one of its two sides, with nothing
     * left beside the file, so that it can be made in either direction. A file
     * somebody else wrote is left as it is.
     */
    async settle(id, change) {
      const { file, parent, side } = partsOf(id, change.name);
      try {
        if (!straight(factsOf(id).top, parent)) return { ok: true };
        // Somebody may put the very same file back in the meantime: then there is only the one beside it to clear away.
        if ((await port.stateOf(id, change)) === "taken") giveBack(side, file);
        if (["before", "after"].includes(await port.stateOf(id, change))) rmSync(side, { force: true });
        flushDirectory(parent);
        return { ok: true };
      } catch (error) {
        return { ok: false, code: codeOf(error, "denied") };
      }
    },

    /** Where both sides of a change are kept, for a person to look at. */
    kept(id, { name, before, after }) {
      const { side } = partsOf(id, name);
      const saved = (entry) => (entry === null ? null : path.join(placeOf(id), "saved", entry.hash));
      return { before: saved(before), after: saved(after), aside: existsSync(side) ? side : null };
    },

    list() {
      let names = [];
      try {
        names = readdirSync(directory);
      } catch {
        // There have been no copies yet.
      }
      // A file browser leaves files of its own here, and another job may be removing a copy right now.
      return names.filter(isId).flatMap((id) => {
        const facts = statSync(placeOf(id), { throwIfNoEntry: false });
        return facts ? [{ id, at: facts.mtimeMs }] : [];
      });
    },

    async remove(id) {
      rmSync(placeOf(id), { recursive: true, force: true });
    },
  };
  return port;
}
