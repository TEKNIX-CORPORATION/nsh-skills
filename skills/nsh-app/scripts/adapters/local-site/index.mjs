import { createHash, randomUUID } from "node:crypto";
import { closeSync, constants, copyFileSync, lstatSync, mkdirSync, openSync, readFileSync, readSync, readdirSync, readlinkSync, realpathSync, renameSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { brotliCompressSync, gzipSync } from "node:zlib";

/** What the toolchain writes for an app on the web, and nothing else has together. */
const [PAGE, LIST] = ["index.html", "manifest.webmanifest"];
/** Beside the app: what its maker wants to have on the site as it is. */
const OWN = "public";
/** The small copies that a server may send in place of a file. */
const SMALL = { ".br": brotliCompressSync, ".gz": gzipSync };
const ENDINGS = Object.keys(SMALL);
/** Nobody is to keep the address, and the files of the app are found from every address. */
const HIDDEN = '<meta name="robots" content="noindex">\n';
const ROOTED = '\n<base href="/">';
/** Around what is written into a page. The toolchain writes none. */
const WORDS = 'id="page-text"';
const LARGEST = 32 * 1024 * 1024;
/** A desk puts it into every folder somebody opens. */
const DUST = ".DS_Store";
const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const facts = (file) => lstatSync(file, { throwIfNoEntry: false });
const isFile = (file) => facts(file)?.isFile() ?? false;
const isFolder = (file) => facts(file)?.isDirectory() ?? false;

function codeOf(error) {
  if (["ENOSPC", "EDQUOT"].includes(error.code)) return "no_room";
  return ["EACCES", "EPERM", "EROFS"].includes(error.code) ? "denied" : "failed";
}

const read = (file) => {
  try {
    return isFile(file) && facts(file).size <= LARGEST ? readFileSync(file, "utf8") : null;
  } catch {
    return null;
  }
};

/** A film need not fit into the memory. */
function digestOf(file) {
  const hash = createHash("sha256");
  const part = Buffer.alloc(1024 * 1024);
  const open = openSync(file, "r");
  try {
    for (let size; (size = readSync(open, part)) > 0; ) hash.update(part.subarray(0, size));
  } finally {
    closeSync(open);
  }
  return hash.digest("hex").slice(0, 16);
}

/** All that lies below a folder and is no folder itself: files, links as links, and what is neither. With `shut` a folder that nobody may look into is told as one of them. */
function* entriesIn(root, { at = "", shut = false } = {}) {
  let entries;
  try {
    entries = readdirSync(path.join(root, at), { withFileTypes: true });
  } catch (error) {
    if (!shut) throw error;
    return yield { name: at || ".", kind: "shut" };
  }
  for (const entry of entries) {
    const name = at ? `${at}/${entry.name}` : entry.name;
    if (entry.isDirectory()) yield* entriesIn(root, { at: name, shut });
    else if (entry.name !== DUST) yield { name, kind: entry.isFile() ? "file" : entry.isSymbolicLink() ? "link" : "odd" };
  }
}

/** What an entry says. The mark of one that cannot be read is that of no file. */
function saidBy(file, kind) {
  try {
    if (kind === "file") return digestOf(file);
    return kind === "link" ? `-> ${readlinkSync(file)}` : `? ${kind}`;
  } catch {
    return "? shut";
  }
}

/** What each entry of a folder says, as an object by name; empty where there is no such folder. */
const saidIn = (folder) => (isFolder(folder) ? Object.fromEntries([...entriesIn(folder, { shut: true })].sort((a, b) => (a.name < b.name ? -1 : 1)).map(({ name, kind }) => [name, saidBy(path.join(folder, name), kind)])) : {});
const isSame = (one, other) => JSON.stringify(one) === JSON.stringify(other);
const digest = (said) => createHash("sha256").update(JSON.stringify(said)).digest("hex");
/** The entries that are not as they were made, or were not made at all. */
const strangeIn = (said, files) => Object.keys(said).filter((name) => !Object.hasOwn(files, name) || said[name] !== files[name]);
/** Of what may have been made in a folder that which fits best to what is there. */
const closest = (said, made) => [...made].sort((a, b) => strangeIn(said, a).length - strangeIn(said, b).length)[0] ?? null;
/** The name of the file that a small copy stands for, or its own. */
const plainName = (name) => name.replace(/\.(?:br|gz)$/, "");
const isWithin = (folder, file) => file === folder || file.startsWith(folder + path.sep);

/** The parts of the empty page that something is put beside. All of them have to be there, and once. */
const PARTS = { top: /<head>/g, html: /<html\b[^>]*>/g, title: /<title>([^<]*)<\/title>/g, head: /<\/head>/g, status: /<div id="status"[\s\S]*?(?=<noscript>|<script type="application\/json" id="nsh-app">)/g, start: /<script type="application\/json" id="nsh-app">([\s\S]*?)<\/script>/g, end: /<\/body>/g };

function partsOf(page) {
  const found = {};
  for (const [name, part] of Object.entries(PARTS)) {
    const all = [...page.matchAll(part)];
    if (all.length !== 1) return null;
    found[name] = all[0][1] ?? all[0][0];
  }
  try {
    const { base, id } = JSON.parse(found.start);
    return { id: typeof id === "string" && id !== "" ? id : null, base: typeof base === "string" && /^\/(?:[^/?#]+\/)*$/.test(base) ? base : null, title: plain(found.title), lang: /\blang="([^"]*)"/.exec(found.html)?.[1] ?? "" };
  } catch {
    return null;
  }
}

const SIGNS = { "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&#39;": "'" };
const plain = (text) => text.replace(/&(?:amp|lt|gt|quot|#39);/g, (sign) => SIGNS[sign]);
const escaped = (text) => text.replace(/[&<>"]/g, (sign) => Object.keys(SIGNS).find((name) => SIGNS[name] === sign));

/** The packaged site of an app on this machine, which is only ever read, and the site that is made from it in a folder of its own. */
export function createLocalSite() {
  function look(folder) {
    let place;
    try {
      place = realpathSync(folder);
    } catch {
      return { ok: false, code: "not_packaged" };
    }
    const empty = read(path.join(place, PAGE));
    if (empty === null || !isFile(path.join(place, LIST)) || !empty.includes('id="nsh-app"') || empty.includes(WORDS)) return { ok: false, code: "not_packaged" };
    const parts = partsOf(empty);
    return parts ? { ok: true, value: { place, empty, ...parts } } : { ok: false, code: "unknown_page" };
  }

  return {
    /** The sites that were packaged for an app where the toolchain puts them. */
    async find(root) {
      const out = path.join(root, ".nsh", "out");
      if (!isFolder(out)) return [];
      return readdirSync(out, { withFileTypes: true })
        .filter((entry) => entry.isDirectory())
        .map((entry) => path.join(out, entry.name))
        .filter((folder) => isFile(path.join(folder, PAGE)) && isFile(path.join(folder, LIST)))
        .sort();
    },

    async look(root, folder) {
      const seen = look(folder);
      if (!seen.ok) return seen;
      const { place, id } = seen.value;
      const [out, sites] = ["out", "site"].map((name) => realOf(path.join(root, ".nsh", name)));
      // A site cannot be made from itself, or from the folder that it is made in.
      if (isWithin(sites, place) || isWithin(place, sites)) return { ok: false, code: "not_packaged" };
      return { ok: true, value: { place, home: path.join(sites, path.basename(place)), here: isWithin(out, place), id, at: facts(path.join(place, PAGE)).mtimeMs, stamp: digest([saidIn(place), saidIn(ownOf(root, place))]) } };
    },

    beside: OWN,

    own: async (root, place) => digest(saidIn(ownOf(root, place))),

    async state(home, made) {
      const said = saidIn(home);
      const files = closest(said, made) ?? { [PAGE]: "" };
      // What the tool of a host leaves in a hidden folder of its own is sent for no page.
      return { missing: Object.keys(files).filter((name) => !Object.hasOwn(said, name)), changed: strangeIn(said, files).filter((name) => Object.hasOwn(files, name) || !name.startsWith(".")) };
    },

    async begin(root, folder, home, { made }) {
      const seen = look(folder);
      if (!seen.ok) return seen;
      try {
        return { ok: true, value: draftOf(seen.value, { own: ownOf(root, seen.value.place), home, made }) };
      } catch (error) {
        return { ok: false, code: "not_written", why: codeOf(error) };
      }
    },
  };
}

/** The folder with what the app's maker wants on the site. One that holds the packaged site is not that. */
function ownOf(root, place) {
  const own = realOf(path.join(root, OWN));
  return isWithin(own, place) ? "" : own;
}

/** The real name of what is there, or is going to be. */
function realOf(file) {
  try {
    return realpathSync(file);
  } catch {
    return path.dirname(file) === file ? file : path.join(realOf(path.dirname(file)), path.basename(file));
  }
}

/**
 * Takes a site away that another one has replaced. All of it was made here and
 * can be made again, or it is kept beside the new one, whole. It is asked where
 * nobody writes to it any more, so nothing that was saved a moment ago is lost.
 */
function putAway(old, home, made) {
  const said = saidIn(old);
  const files = closest(said, made);
  const strange = files ? strangeIn(said, files) : Object.keys(said);
  // A link in the place of the whole site leads to somebody's own.
  if (strange.length === 0 && isFolder(old)) rmSync(old, { recursive: true, force: true, maxRetries: 3 });
  else renameSync(old, asideOf(home));
  return files ? strange : [];
}

/** Clears up after a run that was cut short. Nobody else is at work on this site now. */
function tidy(home, made) {
  const parent = path.dirname(home);
  const left = (kind) => {
    const begins = `.${path.basename(home)}.${kind}-`;
    return readdirSync(parent).filter((name) => name.startsWith(begins) && UUID.test(name.slice(begins.length))).map((name) => path.join(parent, name));
  };
  for (const draft of left("new")) rmSync(draft, { recursive: true, force: true });
  return left("old").flatMap((old) => (facts(home) ? putAway(old, home, made) : (renameSync(old, home), [])));
}

/** The sites from before that are kept beside one. */
function keptBeside(home) {
  const begins = `${path.basename(home)} before`;
  return readdirSync(path.dirname(home)).filter((name) => name.startsWith(begins) && /^(?: \d+)?$/.test(name.slice(begins.length))).sort().map((name) => path.join(path.dirname(home), name));
}

/** A free name beside a site, for the one before it. */
function asideOf(home) {
  for (let count = 1; ; count += 1) {
    const name = `${home} before${count > 1 ? ` ${count}` : ""}`;
    if (!facts(name)) return name;
  }
}

/** A new site: all of the packaged one, and what the app's maker has put beside the app for it. */
function draftOf({ place, empty, id, ...parts }, { own, home, made }) {
  const parent = path.dirname(home);
  mkdirSync(parent, { recursive: true });
  const edited = tidy(home, made);
  const besides = (kind) => path.join(parent, `.${path.basename(home)}.${kind}-${randomUUID()}`);
  const draft = besides("new");
  const fileAt = (name) => path.join(draft, ...name.split("/"));
  const foldersTo = (name) => name.split("/").slice(0, -1).map((_, at, all) => path.join(draft, ...all.slice(0, at + 1)));
  const copy = (from, name) => {
    mkdirSync(path.dirname(fileAt(name)), { recursive: true });
    copyFileSync(path.join(from, ...name.split("/")), fileAt(name), constants.COPYFILE_EXCL | constants.COPYFILE_FICLONE);
  };
  const isFree = (name) => foldersTo(name).every((folder) => !facts(folder) || isFolder(folder)) && !facts(fileAt(name));
  const has = (name) => foldersTo(name).every(isFolder) && isFile(fileAt(name));

  // What they say is asked first, so that whatever is changed while it is copied is seen by `same`.
  const packaged = saidIn(place);
  const owned = saidIn(own);
  const names = Object.keys(packaged);
  const endings = ENDINGS.filter((ending) => names.some((name) => name.endsWith(ending)));
  /** The app has that place itself. A small copy of one of its files would be sent instead of it, too. */
  const isTaken = (name) => names.includes(plainName(name)) || !isFree(name);
  /** What lies there and does not come to the site. */
  const unused = [];
  mkdirSync(draft);
  try {
    for (const { name, kind } of entriesIn(place)) if (kind === "file") copy(place, name);
    for (const { name, kind } of isFolder(own) ? entriesIn(own) : []) {
      if (kind !== "file" || isTaken(name)) unused.push(name);
      else copy(own, name);
    }
  } catch (error) {
    rmSync(draft, { recursive: true, force: true });
    throw error;
  }

  return {
    ...parts,
    empty,
    /** What `look` says of the same two folders. */
    stamp: digest([packaged, owned]),
    own: digest(owned),
    unused,
    unknown: empty.replace("<head>", (tag) => (parts.base === null ? tag + ROOTED : tag)).replace("</head>", (tag) => HIDDEN + tag),
    has,
    hasFolder: (name) => isFolder(fileAt(name)),
    text: (name) => (has(name) ? read(fileAt(name)) : null),
    asset: (name) => (has(name) ? readFileSync(fileAt(name)) : null),
    /** Whether somebody's own is in the place of a file. The first page is there to be written on. */
    theirs: (name) => name !== PAGE && !isFree(name),

    fill({ lang, title, head, body, style }) {
      const words = `<div ${WORDS}>\n${body}</div>\n`;
      return empty
        .replace(PARTS.html, (tag) => (lang ? tag.replace(/\slang="[^"]*"/, "").replace(/>$/, ` lang="${escaped(lang)}">`) : tag))
        .replace(PARTS.title, () => `<title>${escaped(title)}</title>`)
        .replace(PARTS.head, () => `<link rel="stylesheet" href="${escaped(style)}">\n${head}\n</head>`)
        // What stands there for a browser without scripts is not true any more.
        .replace(/<noscript>[\s\S]*?<\/noscript>\n?/, "")
        .replace(/(?=<script type="application\/json" id="nsh-app">)/, () => words);
    },

    /** Writes the new files, small as well where the others are. Nobody sees any of it yet. */
    lay(files) {
      try {
        for (const [name, content] of files) {
          mkdirSync(path.dirname(fileAt(name)), { recursive: true });
          const bytes = Buffer.from(content);
          writeFileSync(fileAt(name), bytes);
          for (const ending of ENDINGS) {
            // A small copy of somebody's own, without the file it stands for, would be sent for this one.
            if (has(name + ending) && !names.includes(name + ending)) unused.push(name + ending), rmSync(fileAt(name + ending));
            if (endings.includes(ending)) writeFileSync(fileAt(name + ending), SMALL[ending](bytes));
          }
        }
        return { ok: true, value: saidIn(draft) };
      } catch (error) {
        return { ok: false, code: codeOf(error) };
      }
    },

    same: () => isSame(saidIn(place), packaged) && isSame(saidIn(own), owned),

    /** Puts the new site in the place of the old one. */
    finish() {
      const old = besides("old");
      const was = facts(home) !== undefined;
      try {
        if (was) renameSync(home, old);
        try {
          renameSync(draft, home);
        } catch (error) {
          if (was) renameSync(old, home);
          throw error;
        }
      } catch (error) {
        return { ok: false, code: codeOf(error) };
      }
      try {
        if (was) edited.push(...putAway(old, home, made));
      } catch {
        // The site is made. The next run puts this one away.
      }
      return { ok: true, value: { before: keptBeside(home), edited: [...new Set(edited)].sort() } };
    },

    leave: () => rmSync(draft, { recursive: true, force: true, maxRetries: 3 }),
  };
}
