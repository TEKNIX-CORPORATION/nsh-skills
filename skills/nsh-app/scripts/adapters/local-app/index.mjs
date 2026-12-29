import { createHash, randomUUID } from "node:crypto";
import { existsSync, lstatSync, mkdirSync, readFileSync, readlinkSync, realpathSync, rmSync, statSync, writeFileSync } from "node:fs";
import { readdir, stat } from "node:fs/promises";
import { homedir } from "node:os";
import path from "node:path";
import { directoriesIn } from "../../lib/directories.mjs";
import { placeNew } from "../../lib/disk.mjs";
import { installedIn } from "../../lib/installed.mjs";
import { withValue } from "../../lib/json-edit.mjs";
import { repositoryAt } from "../../lib/repository.mjs";

const MANIFEST = "nsh.json";
const REGISTRY = "crates.io";
/** Another project lies below a folder with one of these. */
const PROJECTS = [MANIFEST, "package.json"];
const NOT_SOURCES = new Set([".git", ".nsh", "node_modules", "target"]);
/** Made by tools at the top of a project. Further down a folder of this name is the app's own. */
const OUTPUT = new Set(["dist", "build"]);
/** A file longer than this was made by a program. */
const LONGEST_CODE = 1024 * 1024;
/** Beyond this many files links are not followed any more: one may lead to all of a disk. */
const MOST_FOLLOWED = 20_000;
const MOST_LINKED = 5000;
const ASKING = /(^|\/)(nsh\.(json|lock)|Cargo\.(toml|lock))$/;
const CODE = /\.tsx?$/;
const NOT_APP_CODE = /(\.d\.ts|\.(test|spec|stories)\.tsx?)$/;
/** Where packages are installed, for the app and for all of its repository. */
const INSTALLED = ["node_modules", ".nsh/vendor"];
/** The files that say which versions an app is made for and with. */
const PINS = [MANIFEST, "nsh.lock", "Cargo.toml", "Cargo.lock"];
/** An app is looked for below a folder as deep as repositories keep theirs, and not on all of a disk. */
const DEEPEST = 3;
const MOST_FOLDERS = 2000;
const NONE = { kind: "none", root: null, range: null, rangeInvalid: false, dependencies: [], native: false, id: null, name: null };

const inside = (at, file) => file === at || file.startsWith(at.endsWith(path.sep) ? at : at + path.sep);

function resolved(target) {
  try {
    return realpathSync(target);
  } catch {
    return null;
  }
}

/** The nearest directory with a manifest, as the toolchain looks for it, but never the home directory or above it. */
function rootOf(start) {
  const home = resolved(homedir());
  for (let dir = start; dir !== home && dir !== path.dirname(dir); dir = path.dirname(dir)) {
    if (existsSync(path.join(dir, MANIFEST))) return dir;
  }
  return null;
}

/** The files below a directory, without what tools made, and links as such where `linked` asks for them. `closed` is told of directories nobody may read. */
async function* sources(root, { own = null, linked = false, closed = () => {} } = {}) {
  const waiting = [root];
  while (waiting.length > 0) {
    const dir = waiting.pop();
    const entries = await readdir(dir, { withFileTypes: true }).catch((error) => {
      if (error.code !== "ENOENT" && error.code !== "ENOTDIR") closed(dir);
      return [];
    });
    // A module kept inside the app, or another project beside it, has rules of its own.
    const project = entries.some((entry) => PROJECTS.includes(entry.name));
    if (project && own && !own.startsWith(`${dir}${path.sep}`)) continue;
    for (const entry of entries.sort((a, b) => (a.name < b.name ? -1 : 1))) {
      if (NOT_SOURCES.has(entry.name) || ((project || dir === root) && OUTPUT.has(entry.name) && entry.isDirectory())) continue;
      const file = path.join(dir, entry.name);
      if (entry.isDirectory()) waiting.push(file);
      else if (entry.isFile() || (linked && entry.isSymbolicLink())) yield file;
    }
  }
}

/**
 * The files an app is written in, by the path the app has for them. A link
 * leads to one like any other: the toolchain follows it, so whoever looks at
 * the app has to. What is there twice, once by its own name, counts once.
 */
async function written(root, own, { closed, most }) {
  const files = [];
  const links = [];
  const seen = new Set([resolved(root)]);
  for (const waiting = [root]; waiting.length > 0; ) {
    const at = waiting.shift();
    let count = 0;
    for await (const file of sources(at, { own, linked: true, closed })) {
      // A link may lead to all of a disk. What was not looked at is said, like a folder that is closed.
      if (at !== root && (count += 1) > most) {
        closed(at);
        break;
      }
      if (!lstatSync(file, { throwIfNoEntry: false })?.isSymbolicLink()) {
        files.push(file);
        continue;
      }
      const real = resolved(file);
      if (real === null) continue;
      if (!statSync(real).isDirectory()) links.push({ file, real });
      // Neither one that was read already, nor one that this very place lies in.
      else if (!seen.has(real) && !inside(real, resolved(root)) && !inside(resolved(root), real)) {
        seen.add(real);
        waiting.push(file);
      }
    }
  }
  const known = new Set(files.map(resolved));
  return [...files, ...links.filter(({ real }) => !known.has(real)).map(({ file }) => file)];
}

/** JSON as editors allow it in settings: with comments and trailing commas. */
function looseJson(text) {
  const plain = text.replace(/("(?:[^"\\]|\\.)*")|\/\/[^\n]*|\/\*[\s\S]*?\*\//g, (_all, string) => string ?? "");
  return JSON.parse(plain.replace(/("(?:[^"\\]|\\.)*")|,(\s*[}\]])/g, (_all, string, end) => string ?? end));
}

function readJson(file) {
  try {
    const read = looseJson(readFileSync(file, "utf8"));
    return typeof read === "object" && read !== null ? read : {};
  } catch {
    return {};
  }
}

const textOf = (file) => {
  try {
    return readFileSync(file, "utf8");
  } catch {
    return "";
  }
};

/** Directories from the app's own up to the one with the repository, which may hold settings for all of its crates. */
function above(root) {
  const home = resolved(homedir());
  const found = [];
  for (let at = root; !existsSync(path.join(at, ".git")) && path.dirname(at) !== at && path.dirname(at) !== home; ) {
    at = path.dirname(at);
    found.push(at);
  }
  return found;
}

/** The app's directory and every one it takes libraries from, those of the libraries included. */
function builtFrom(root, note = () => {}) {
  const found = [root];
  for (const at of found) {
    for (const name of [MANIFEST, "Cargo.toml"]) {
      for (const place of directoriesIn(name, textOf(path.join(at, name)))) {
        const real = resolved(path.resolve(at, place));
        const directory = real && path.basename(real) === "Cargo.toml" ? path.dirname(real) : real;
        // One that lies in another is not always read with it: that may be a folder which is passed over there.
        note(place, directory);
        if (directory && statSync(directory).isDirectory() && !found.includes(directory)) found.push(directory);
      }
    }
  }
  return found;
}

const namesIn = (manifest) => ["dependencies", "devDependencies", "optionalDependencies", "peerDependencies"].flatMap((field) => Object.keys(Object(manifest[field])));

/**
 * The packages an app asks for that were installed for all of its repository as
 * links, as the repository's own are, with those they ask for in turn: people
 * work on them where they lie. The other projects that share the folder are not
 * among them.
 */
function linkedTo(root) {
  const found = new Set([root]);
  for (const at of found) {
    // One with a history of its own still finds what was installed around it.
    const around = [at, ...above(at), ...above(root)];
    const manifest = around.map((dir) => path.join(dir, "package.json")).find((file) => existsSync(file));
    for (const name of manifest ? namesIn(readJson(manifest)) : []) {
      const place = around.map((dir) => path.join(dir, "node_modules", name)).find((file) => existsSync(file));
      if (place && lstatSync(place).isSymbolicLink()) found.add(resolved(place));
    }
  }
  return [...found].slice(1);
}

const relativeTo = (root, file) => path.relative(root, file).split(path.sep).join("/");

/** Short names for places in the app, from the bundler's settings and the editor's. */
function aliasesOf(root, manifest, home) {
  const found = [];
  for (const [short, place] of Object.entries(manifest.resolve?.alias ?? {})) {
    if (typeof place === "string" && /^\.\.?\//.test(place)) found.push({ short, place: relativeTo(root, path.resolve(root, place)), open: false });
  }
  const settings = [path.join(home, "tsconfig.json"), path.join(root, "tsconfig.json")].find((file) => existsSync(file));
  const { paths = {}, baseUrl = "." } = (settings && readJson(settings).compilerOptions) || {};
  for (const [short, places] of Object.entries(paths ?? {})) {
    for (const place of Array.isArray(places) ? places : []) {
      if (typeof place !== "string") continue;
      const open = short.endsWith("*");
      const base = relativeTo(root, path.resolve(path.dirname(settings), baseUrl, place.replace(/\*$/, "")));
      if (!base.startsWith("..")) found.push({ short: short.replace(/\*$/, ""), place: open && base !== "" ? `${base}/` : base, open });
    }
  }
  return found;
}

const NAMED_COLORS = ["background", "foreground", "card", "popover", "primary", "secondary", "muted", "accent", "destructive", "border", "input", "ring", "sidebar", "sidebar-primary", "sidebar-accent", "sidebar-border", "sidebar-ring"];
/** What the theme of every app has. An app that gives one of these another value still means the same by it. */
const USUAL = new Set([...NAMED_COLORS, ...NAMED_COLORS.map((name) => `${name}-foreground`), ...[1, 2, 3, 4, 5].map((at) => `chart-${at}`), "radius", "font-sans", "font-mono"]);

/** The names an app has added to its theme, each with where it is defined and what it stands for. */
function tokensOf(root, manifest) {
  const entries = (value) => (typeof value === "object" && value !== null && !Array.isArray(value) ? Object.entries(value) : []);
  const theme = typeof manifest.theme === "string" ? readJson(path.resolve(root, manifest.theme)) : manifest.theme;
  const groups = [
    ...entries(manifest.tailwind).map(([kind, names]) => [`tailwind.${kind}`, names, kind === "colors"]),
    ...entries(theme?.cssVars).map(([part, names]) => [`theme.cssVars.${part}`, names, true]),
  ];
  return groups.flatMap(([place, names, usual]) => entries(names).filter(([name]) => !(usual && USUAL.has(name))).map(([name, value]) => ({ name, place, value })));
}

/** Where a locked library comes from, however its version was chosen. */
function originOf({ source, path: place }) {
  if (typeof place === "string") return `path:${place}`;
  if (typeof source !== "string") return "unknown";
  if (source === REGISTRY) return "registry";
  return repositoryAt(source.replace(/^git\+/, "").replace(/\?.*$/, ""));
}

/** Whether a relative path stays below where it starts; to another drive it is no relative one. */
export const staysBelow = (relative) => relative !== ".." && !relative.startsWith("../") && !/^([\\/]|[a-z]:)/i.test(relative);

/** Where a directory really is, or would be once it is made: seen through whatever links lead to it. Null behind one that leads nowhere. */
function whereabouts(directory) {
  let at = directory;
  while (!lstatSync(at, { throwIfNoEntry: false })) at = path.dirname(at);
  const real = resolved(at);
  return real && path.join(real, path.relative(at, directory));
}

/** A manifest that offers something to other apps instead of being one. */
const isLibrary = (text) => /"exports"\s*:/.test(text ?? "");

export function createLocalApp({ most = MOST_FOLLOWED, linked = MOST_LINKED, put = placeNew } = {}) {
  return {
    isManifest: (name) => path.posix.basename(name) === MANIFEST,
    asks: (name) => ASKING.test(name),
    isLibrary,

    /** Every library the app is locked to, also those it did not ask for itself. */
    async lock(root) {
      const file = path.join(root, "nsh.lock");
      if (!existsSync(file)) return { state: "none", packages: [] };
      try {
        const { packages } = JSON.parse(readFileSync(file, "utf8"));
        const text = (value) => (typeof value === "string" ? value : null);
        const read = packages.map((item) => ({ name: item.name, version: text(item.version), origin: originOf(item), commit: text(item.commit), native: item.module !== undefined }));
        if (read.some((item) => typeof item.name !== "string")) throw new Error("no name");
        return { state: "read", packages: read };
      } catch {
        return { state: "unreadable", packages: [] };
      }
    },

    /** Changes when the versions the app asks for or is locked to do, also in the Cargo workspace around it and in crates of its own elsewhere. */
    async pins(root) {
      const hash = createHash("sha256");
      const add = (file) => hash.update(`${path.relative(root, file)}\0`).update(existsSync(file) ? readFileSync(file) : "").update("\0");
      for (const name of PINS) add(path.join(root, name));
      for (const at of [...above(root), ...builtFrom(root).slice(1)]) for (const name of ["Cargo.toml", "Cargo.lock"]) add(path.join(at, name));
      return hash.digest("hex");
    },

    /** The toolchain versions the manifest declares, changed; nothing else in it moves. */
    async raise(root, range) {
      const file = path.join(root, MANIFEST);
      const text = withValue(readFileSync(file, "utf8"), ["nsh"], JSON.stringify(range));
      if (text !== null) writeFileSync(file, text);
    },

    /** Libraries the manifest takes from a repository: `{ name, repository }`. */
    async sourced(root) {
      const { dependencies } = readJson(path.join(root, MANIFEST));
      return Object.entries(dependencies ?? {})
        .filter(([, from]) => typeof from?.github === "string")
        .map(([name, from]) => ({ name, repository: from.github }));
    },

    /** One of those libraries, taken at an exact commit from now on. */
    async pin(root, name, commit) {
      const file = path.join(root, MANIFEST);
      const text = readFileSync(file, "utf8");
      const { version: _version, tag: _tag, ...from } = JSON.parse(text).dependencies[name];
      const value = JSON.stringify({ ...from, rev: commit }, null, 1).replace(/\n\s*/g, " ");
      writeFileSync(file, withValue(text, ["dependencies", name], value));
    },

    /** The app's own TypeScript, wherever in the app it lies, and how its parts are named. Reads only. */
    async project(root) {
      const manifest = readJson(path.join(root, MANIFEST));
      const entry = typeof manifest.entry === "string" ? relativeTo(root, path.resolve(root, manifest.entry)) : "App.tsx";
      const names = [];
      const large = [];
      const outside = [];
      const home = resolved(root);
      const closed = [];
      for (const file of await written(root, path.join(root, entry), { most: linked, closed: (dir) => closed.push(relativeTo(root, dir)) })) {
        if (!CODE.test(file) || NOT_APP_CODE.test(file)) continue;
        const facts = await stat(file).catch(() => null);
        if (!facts) continue;
        names.push(relativeTo(root, file));
        const real = resolved(file);
        if (!real || !inside(home, real)) outside.push(relativeTo(root, file));
        if (facts.size > LONGEST_CODE) large.push(relativeTo(root, file));
      }
      const aliases = aliasesOf(root, manifest, path.dirname(path.join(root, entry)));
      // Nobody can say what lies in a folder that could not be opened.
      return { files: [...names, ...closed].sort(), large: [...large, ...closed], outside, entry, aliases, tokens: tokensOf(root, manifest) };
    },

    /** The places a transaction may have been begun for, from here up: the directory itself first. */
    around(target) {
      const found = [];
      const home = resolved(homedir());
      for (let at = resolved(target); at !== null && at !== home; at = path.dirname(at)) {
        found.push(at);
        if (path.dirname(at) === at) break;
      }
      return found;
    },

    async below(target) {
      const start = resolved(target);
      const home = resolved(homedir());
      if (!start || start === home || home?.startsWith(start.endsWith(path.sep) ? start : start + path.sep)) return [];
      const found = [];
      let level = [start];
      let looked = 0;
      for (let depth = 0; depth < DEEPEST; depth += 1) {
        const next = [];
        for (const dir of level) {
          for (const entry of await readdir(dir, { withFileTypes: true }).catch(() => [])) {
            if (!entry.isDirectory() || entry.name.startsWith(".") || NOT_SOURCES.has(entry.name)) continue;
            // Half a look could take the first app it comes upon for the only one.
            if ((looked += 1) > MOST_FOLDERS) return [];
            const at = path.join(dir, entry.name);
            const manifest = path.join(at, MANIFEST);
            // A library may keep an app below it that shows what it can do.
            if (existsSync(manifest) && !isLibrary(textOf(manifest))) found.push(at);
            else next.push(at);
          }
        }
        level = next;
      }
      return found.sort();
    },

    async inspect(target) {
      const start = resolved(target);
      const root = start ? rootOf(start) : null;
      if (!root) return NONE;
      try {
        const manifest = JSON.parse(readFileSync(path.join(root, MANIFEST), "utf8"));
        if (typeof manifest !== "object" || manifest === null || Array.isArray(manifest)) throw new Error("not an object");
        const range = manifest.nsh ?? null;
        const text = typeof range === "string";
        const said = (value) => (typeof value === "string" && value.trim() !== "" ? value.trim() : null);
        const { dependencies } = manifest;
        const named = typeof dependencies === "object" && dependencies !== null ? Object.keys(dependencies) : [];
        const native = manifest.rust !== undefined || existsSync(path.join(root, "Cargo.toml"));
        return { kind: "app", root, range: text ? range : null, rangeInvalid: range !== null && !text, dependencies: named, native, id: said(manifest.id), name: said(manifest.name) ?? path.basename(root) };
      } catch {
        return { ...NONE, kind: "broken", root };
      }
    },

    /** The text of each file, null where there is none. */
    async read(root, names) {
      return new Map(
        names.map((name) => {
          const file = path.join(root, ...name.split("/"));
          return [name, existsSync(file) ? readFileSync(file, "utf8") : null];
        }),
      );
    },

    /**
     * Puts new files into the app, one after the other, and never in the place
     * of one that is there. Where that cannot go on, what was made stays and is
     * named: by then somebody may have it open, or may have built on it.
     */
    async add(root, files, { within = "." } = {}) {
      const made = [];
      const stopped = (code) => ({ ok: false, code, made });
      const below = (place, directory) => place !== null && directory !== null && staysBelow(relativeTo(place, directory));
      try {
        const home = whereabouts(path.join(root, ...within.split("/")));
        for (const [name, text] of files) {
          const file = path.join(root, ...name.split("/"));
          // A linked directory may lead somewhere else, and nothing is made there.
          if (!below(resolved(root), home) || !below(home, whereabouts(path.dirname(file)))) return stopped("outside");
          mkdirSync(path.dirname(file), { recursive: true });
          // Written whole before it has its name, so that nobody finds half of one.
          const draft = path.join(path.dirname(file), `.${path.basename(file)}.${randomUUID().slice(0, 8)}.new`);
          try {
            writeFileSync(draft, text, { flag: "wx" });
            if (!put(draft, file)) return stopped("exists");
          } finally {
            rmSync(draft, { force: true });
          }
          made.push(name);
        }
        return { ok: true };
      } catch (error) {
        return stopped(["EACCES", "EPERM", "EROFS"].includes(error.code) ? "denied" : "failed");
      }
    },

    async fingerprint(root) {
      const hash = createHash("sha256");
      const directories = builtFrom(root, (place, directory) => hash.update(`${place}\0${directory}\0`));
      const own = directories.length;
      let count = 0;
      let whole = true;
      const add = async (file) => {
        // What it says, and where that ends: there may be another link on the way.
        const target = lstatSync(file, { throwIfNoEntry: false })?.isSymbolicLink() ? `${readlinkSync(file)}\0${resolved(file)}` : "";
        const facts = await stat(file).catch(() => null);
        if (!facts && !target) return;
        count += 1;
        hash.update(`${path.relative(root, file)}\0${target}\0`);
        if (!facts) return;
        if (!facts.isDirectory()) hash.update(`${facts.size}\0${facts.mtimeMs}\0`);
        // Only a link comes here as a directory: the app is built from what it leads to.
        else if (!directories.includes(resolved(file))) directories.push(resolved(file));
      };
      for (const [at, directory] of directories.entries()) {
        for await (const file of sources(directory, { linked: true })) {
          if (at >= own && count >= most) {
            whole = false;
            break;
          }
          await add(file);
        }
      }
      for (const at of above(root)) for (const name of ["Cargo.toml", "Cargo.lock"]) await add(path.join(at, name));
      const shared = above(root).flatMap((at) => INSTALLED.map((name) => path.relative(root, path.join(at, name))));
      const installed = [installedIn(root, INSTALLED, { follow: true, linked: linkedTo(root) }), installedIn(root, shared)];
      whole = whole && installed.every((item) => item.whole);
      return { key: hash.update(`${installed.map((item) => item.key).join()}\0${whole}`).digest("hex"), whole };
    },
  };
}
