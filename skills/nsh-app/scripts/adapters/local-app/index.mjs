import { createHash, randomUUID } from "node:crypto";
import { chmodSync, existsSync, lstatSync, mkdirSync, readFileSync, readlinkSync, realpathSync, renameSync, rmdirSync, rmSync, statSync, writeFileSync } from "node:fs";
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
/** Here agents keep their settings and skills, which bring code of their own. */
const OF_AGENTS = new Set([".agents", ".claude", ".codex", ".cursor", ".gemini", ".grok"]);
/** Made by tools at the top of a project. Further down a folder of this name is the app's own. */
const OUTPUT = new Set(["dist", "build"]);
/** A file longer than this was made by a program. */
const LONGEST_CODE = 1024 * 1024;
/** Pictures taken of the app and notes made about it. */
const BESIDE = /\.(png|jpe?g|gif|webp|mp4|pdf|log|md)$/i;
/** The toolchain writes this one anew whenever it runs. */
const LOCK = "nsh.lock";
/** Beyond this many files links are not followed any more: one may lead to all of a disk. */
const MOST_FOLLOWED = 20_000;
const MOST_LINKED = 5000;
const ASKING = /(^|\/)(nsh\.(json|lock)|Cargo\.(toml|lock))$/;
const CODE = /\.tsx?$/;
const NOT_APP_CODE = /(\.d\.ts|\.(test|spec|stories)\.tsx?)$/;
const TEST = /\.test\.tsx?$/;
/** The kinds of device a manifest has a part of its own for. */
const PLATFORMS = ["macos", "windows", "linux", "ios", "android", "web"];
/** Where packages are installed, for the app and for all of its repository. */
const INSTALLED = ["node_modules", ".nsh/vendor"];
/** The files that say which versions an app is made for and with. */
const PINS = [MANIFEST, LOCK, "Cargo.toml", "Cargo.lock"];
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

/** The files below a directory, without what tools made, and links as such where `linked` asks for them. `closed` is told of directories nobody may read, and `aside` is one that is none of the app's though it may lie in it. */
async function* sources(root, { own = null, linked = false, closed = () => {}, aside = null } = {}) {
  const left = aside && resolved(aside);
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
      if (NOT_SOURCES.has(entry.name) || OF_AGENTS.has(entry.name) || ((project || dir === root) && OUTPUT.has(entry.name) && entry.isDirectory())) continue;
      const file = path.join(dir, entry.name);
      if (left !== null && (file === left || (entry.isSymbolicLink() && inside(left, resolved(file) ?? file)))) continue;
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
async function written(root, own, { closed, most, aside }) {
  const files = [];
  const links = [];
  const seen = new Set([resolved(root)]);
  for (const waiting = [root]; waiting.length > 0; ) {
    const at = waiting.shift();
    let count = 0;
    for await (const file of sources(at, { own, linked: true, closed, aside })) {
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

const entriesOf = (value) => (typeof value === "object" && value !== null && !Array.isArray(value) ? Object.entries(value) : []);

/** What an app says it is made for: kinds of devices, and a window with its sizes. */
/** How an app for a watch says so: Wear OS asks each for it, and those that need a phone say "false" there. */
const WATCH = /^<meta-data\s(?:.*\s)?android:name\s*=\s*(["'])com\.google\.android\.wearable\.standalone\1/s;
function kindsOf({ android }) {
  const lines = [Object(android).application].flat().filter((line) => typeof line === "string");
  return outermost(lines.join("\n")).some((tag) => WATCH.test(tag)) ? ["watch"] : [];
}

/** The tags of some markup that lie in no other one, without what is only noted there. */
function outermost(text) {
  const found = [];
  let depth = 0;
  for (let at = text.indexOf("<"); at >= 0; at = text.indexOf("<", at)) {
    const note = text.startsWith("<!--", at);
    let end = note ? text.indexOf("-->", at + 4) : at + 1;
    for (let quote = null; !note && end < text.length && (quote !== null || text[end] !== ">"); end += 1) {
      if (quote === null ? `"'`.includes(text[end]) : text[end] === quote) quote = quote === null ? text[end] : null;
    }
    if (end < 0 || end >= text.length) break;
    const tag = text.slice(at, end + 1);
    if (tag.startsWith("</")) depth = Math.max(0, depth - 1);
    else if (!note && !/^<[?!]/.test(tag)) {
      if (depth === 0) found.push(tag);
      if (!tag.endsWith("/>")) depth += 1;
    }
    at = end;
  }
  return found;
}
const madeFor = (manifest) => ({ platforms: PLATFORMS.filter((name) => Object(manifest[name]) === manifest[name]), kinds: kindsOf(manifest), window: Object(manifest.window) === manifest.window ? manifest.window : null });

/** What an app's theme says for each appearance, and on which line of which file. */
function themeOf(root, manifest) {
  const apart = typeof manifest.theme === "string";
  const file = path.resolve(root, apart ? manifest.theme : MANIFEST);
  const text = textOf(file);
  const { cssVars } = Object(apart ? readJson(file) : manifest.theme);
  const lineOf = (part, name) => {
    const quoted = (word, from) => text.indexOf(JSON.stringify(word), from);
    const at = quoted(name, Math.max(0, quoted(part, Math.max(0, quoted("cssVars", 0)))));
    return at < 0 ? 1 : text.slice(0, at).split("\n").length;
  };
  const side = (part) => Object.fromEntries(entriesOf(Object(cssVars)[part]).map(([name, value]) => [name, { value, line: lineOf(part, name) }]));
  return { file: relativeTo(root, file), both: side("theme"), light: side("light"), dark: side("dark") };
}

/** Every typeface that the theme and the classes of an app name. */
function fontsOf(root, manifest, theme) {
  const themed = [theme.both, theme.light, theme.dark].flatMap((side) => Object.entries(side)).filter(([name]) => /^font-(?!weight|size|feature|variation|variant|style|stretch|smooth|kerning|synthesis)/.test(name));
  const text = textOf(path.join(root, MANIFEST));
  const lineOf = (name) => {
    const at = text.indexOf(JSON.stringify(name), Math.max(0, text.indexOf('"fontFamily"')));
    return at < 0 ? 1 : text.slice(0, at).split("\n").length;
  };
  const classes = entriesOf(Object(manifest.tailwind).fontFamily).map(([name, value]) => ({ file: MANIFEST, line: lineOf(name), name: `font-${name}`, value }));
  return [...themed.map(([name, { value, line }]) => ({ file: theme.file, line, name, value })), ...classes];
}

/** The names an app has added to its theme, each with where it is defined and what it stands for. */
function tokensOf(root, manifest) {
  const theme = typeof manifest.theme === "string" ? readJson(path.resolve(root, manifest.theme)) : manifest.theme;
  const groups = [
    ...entriesOf(manifest.tailwind).map(([kind, names]) => [`tailwind.${kind}`, names, kind === "colors"]),
    ...entriesOf(theme?.cssVars).map(([part, names]) => [`theme.cssVars.${part}`, names, true]),
  ];
  return groups.flatMap(([place, names, usual]) => entriesOf(names).filter(([name]) => !(usual && USUAL.has(name))).map(([name, value]) => ({ name, place, value })));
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

function lockedIn(root) {
  const file = path.join(root, LOCK);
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
}

/** What went wrong with a file, in the words of the core. */
const codeOf = (error) => (["EACCES", "EPERM", "EROFS"].includes(error.code) ? "denied" : "failed");

/** Takes away the folders that have nothing in them any more, from here up to the app's own. */
function clearAway(directory, root) {
  try {
    for (let at = directory; at !== root && inside(root, at); at = path.dirname(at)) rmdirSync(at);
  } catch {
    // There is something in this one.
  }
}

export function createLocalApp({ most = MOST_FOLLOWED, linked = MOST_LINKED, put = placeNew, aside = null } = {}) {
  /** All that whoever works on an app writes, without the files and folders in `besides`: a digest of what it says, when the newest of it was changed, and which files there are. */
  async function sourceOf(root, besides = []) {
    const hash = createHash("sha256").update(JSON.stringify(lockedIn(root).packages));
    const directories = builtFrom(root);
    let [count, at] = [0, 0];
    const isBeside = (name) => besides.some((item) => `${name.split(path.sep).join("/")}/`.startsWith(`${item}/`));
    const names = [];
    for (const directory of directories) {
      for await (const file of sources(directory, { linked: true, aside })) {
        if (BESIDE.test(file) || path.basename(file) === LOCK) continue;
        if ((count += 1) > most) break;
        const name = path.relative(root, file);
        if (isBeside(name)) continue;
        names.push(name);
        hash.update(`${name}\0`);
        try {
          if (lstatSync(file).isSymbolicLink()) hash.update(`${readlinkSync(file)}\0`);
          const facts = statSync(file);
          if (facts.isFile()) at = Math.max(at, facts.mtimeMs);
          // By what it says, so that one that was only touched, or changed and changed back, is the same.
          if (facts.isFile()) hash.update(facts.size > LONGEST_CODE ? `${facts.size}\0${facts.mtimeMs}` : readFileSync(file)).update("\0");
          // The app is built from what a link leads to, unless that is read anyway.
          else if (!directories.some((known) => inside(known, resolved(file)))) directories.push(resolved(file));
        } catch {
          // Gone or closed since it was listed: its name says that it was there.
        }
      }
    }
    return { says: hash.digest("hex"), at, names };
  }

  return {
    isManifest: (name) => path.posix.basename(name) === MANIFEST,
    asks: (name) => ASKING.test(name),
    isLibrary,

    /** Every library the app is locked to, also those it did not ask for itself. */
    lock: async (root) => lockedIn(root),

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
      const tests = [];
      const large = [];
      const outside = [];
      const home = resolved(root);
      const closed = [];
      for (const file of await written(root, path.join(root, entry), { most: linked, aside, closed: (dir) => closed.push(relativeTo(root, dir)) })) {
        const test = TEST.test(file);
        if (!CODE.test(file) || (NOT_APP_CODE.test(file) && !test)) continue;
        const facts = await stat(file).catch(() => null);
        if (!facts) continue;
        const real = resolved(file);
        const own = Boolean(real) && inside(home, real);
        // What a link brings in from elsewhere is tested there.
        if (test && !own) continue;
        (test ? tests : names).push(relativeTo(root, file));
        if (!own) outside.push(relativeTo(root, file));
        if (facts.size > LONGEST_CODE) large.push(relativeTo(root, file));
      }
      const aliases = aliasesOf(root, manifest, path.dirname(path.join(root, entry)));
      // Nobody can say what lies in a folder that could not be opened.
      const theme = themeOf(root, manifest);
      const design = { ...madeFor(manifest), appearance: ["light", "dark"].includes(manifest.appearance) ? manifest.appearance : null, theme, fonts: fontsOf(root, manifest, theme) };
      return { files: [...names, ...closed].sort(), tests: tests.sort(), large: [...large, ...closed], outside, entry, aliases, tokens: tokensOf(root, manifest), design };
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
        return { kind: "app", root, range: text ? range : null, rangeInvalid: range !== null && !text, dependencies: named, native, id: said(manifest.id), name: said(manifest.name) ?? path.basename(root), design: madeFor(manifest) };
      } catch {
        return { ...NONE, kind: "broken", root };
      }
    },

    /** The text of each file, null where there is none. */
    async read(root, names) {
      return new Map(
        names.map((name) => {
          const file = path.join(root, ...name.split("/"));
          const facts = statSync(file, { throwIfNoEntry: false });
          // A pipe would keep whoever reads it waiting for ever.
          if (facts && !facts.isFile()) throw new Error(`${name} is no file`);
          return [name, facts ? readFileSync(file, "utf8") : null];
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
        return stopped(codeOf(error));
      }
    },

    /**
     * Changes one file from exactly what somebody has read in it to something
     * else, where null is no file. It is looked at once more right before it
     * changes hands; an editor that saves within that moment cannot be kept out.
     * What a link leads to is emptied and not taken away.
     */
    async revise(root, name, { from, to }) {
      const home = resolved(root);
      const named = path.join(root, ...name.split("/"));
      const stopped = (code) => ({ ok: false, code });
      const still = (file) => (from === null ? !lstatSync(file, { throwIfNoEntry: false }) : existsSync(file) && readFileSync(file).equals(Buffer.from(from)));
      let draft = null;
      try {
        // A link inside the app is followed. One that leads out of it, or nowhere, is not.
        const there = lstatSync(named, { throwIfNoEntry: false });
        const file = there ? resolved(named) : path.join(whereabouts(path.dirname(named)) ?? "", path.basename(named));
        if (home === null || file === null || !inside(home, file) || file === home) return stopped("outside");
        if (!still(file)) return stopped("changed_meanwhile");
        // A link to nothing would be left of one whose file is gone.
        if (to === null && !there.isSymbolicLink()) {
          rmSync(file);
          clearAway(path.dirname(file), home);
          return { ok: true };
        }
        mkdirSync(path.dirname(file), { recursive: true });
        const next = path.join(path.dirname(file), `.${path.basename(file)}.${randomUUID().slice(0, 8)}.new`);
        writeFileSync((draft = next), to ?? "", { flag: "wx" });
        if (from === null) return put(draft, file) ? { ok: true } : stopped("changed_meanwhile");
        chmodSync(draft, statSync(file).mode & 0o7777);
        if (!still(file)) return stopped("changed_meanwhile");
        renameSync(draft, file);
        return { ok: true };
      } catch (error) {
        return stopped(codeOf(error));
      } finally {
        if (draft !== null) rmSync(draft, { force: true });
      }
    },

    written: async (root) => (await sourceOf(root)).says,
    source: sourceOf,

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
        for await (const file of sources(directory, { linked: true, aside })) {
          if (at >= own && count >= most) {
            whole = false;
            break;
          }
          await add(file);
        }
      }
      for (const at of above(root)) {
        for (const name of ["Cargo.toml", "Cargo.lock"]) {
          await add(path.join(at, name));
          // `written` does not go up there, and size and time alone may be what they were.
          hash.update(`${textOf(path.join(at, name))}\0`);
        }
      }
      const shared = above(root).flatMap((at) => INSTALLED.map((name) => path.relative(root, path.join(at, name))));
      const installed = [installedIn(root, INSTALLED, { follow: true, linked: linkedTo(root) }), installedIn(root, shared)];
      whole = whole && installed.every((item) => item.whole);
      return { key: hash.update(`${installed.map((item) => item.key).join()}\0${whole}`).digest("hex"), whole };
    },
  };
}
