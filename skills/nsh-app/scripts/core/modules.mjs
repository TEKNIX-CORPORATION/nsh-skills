/**
 * How the files of a library or an app hang together: where an import leads,
 * and where a name that was passed on is really written.
 */

export const CODE = /\.tsx?$/;
const LEAF = /\.(json|png|jpe?g|webp|gif|svg|ttf|otf|woff2?)$/i;

export function normal(parts) {
  const out = [];
  for (const part of parts) {
    if (part === "" || part === ".") continue;
    if (part === "..") {
      if (out.length === 0) return null;
      out.pop();
    } else out.push(part);
  }
  return out.join("/");
}

export const held = (record, key) => (Object.hasOwn(record, key) ? record[key] : undefined);

function fileAt(files, base) {
  if (files.has(base) && CODE.test(base)) return base;
  return [`${base}.ts`, `${base}.tsx`, `${base}/index.ts`, `${base}/index.tsx`].find((file) => files.has(file));
}

/** A name written short for a place of the app: `{ short: "@/", place: "src/", open: true }`, `open` when more follows it. */
function spelledOut(files, aliases, name) {
  for (const { short, place, open } of aliases) {
    if (open ? !name.startsWith(short) : name !== short) continue;
    const base = normal(`${place}${name.slice(short.length)}`.split("/"));
    if (base === null) continue;
    const found = fileAt(files, base) ?? (LEAF.test(base) ? base : undefined);
    if (found) return LEAF.test(found) ? { leaf: found } : { file: found };
  }
  return null;
}

/** Where an import leads: a file of the library, a module, a harmless asset, or nowhere known. */
export function lead({ files, manifest, aliases = [] }, from, name) {
  if (!name.startsWith(".")) {
    const own = held(manifest.exports, name);
    return own ? { file: normal(own.split("/")) } : (spelledOut(files, aliases, name) ?? { module: name });
  }
  const base = normal([...from.split("/").slice(0, -1), ...name.split("/")]);
  if (base === null) return { unknown: name };
  const found = fileAt(files, base);
  if (found) return { file: found };
  return LEAF.test(base) ? { leaf: base } : { unknown: name };
}

/**
 * Where a name given out by `file` is really written: a part of a file, a
 * module's name, or nowhere known. "*" is all of them. The search ends early
 * at a file `stop` accepts.
 */
export function origin(library, file, name, { visited = new Set(), stop = () => false } = {}) {
  const key = `${file}\0${name}`;
  const facts = library.files.get(file);
  if (!facts || visited.has(key)) return null;
  visited.add(key);
  if (stop(file)) return { file, name };
  if (name === "*") return { all: file };
  const through = (from, wanted) => {
    const to = lead(library, file, from);
    if (to.module !== undefined) return { module: to.module, name: wanted };
    return to.file ? origin(library, to.file, wanted, { visited, stop }) : null;
  };
  const own = facts.exports.find((item) => item.name === name);
  if (own?.type) return { type: true };
  if (own) return own.from ? through(own.from, own.original) : { file, name: own.original };
  for (const link of facts.links) {
    const found = link.exportsAll ? through(link.from, name) : null;
    if (found) return found;
  }
  return null;
}

/**
 * What runs with an app: its entry, whatever that loads, at once or later, and
 * what no code is, such as a file of data. What is asked for its types alone is
 * not loaded.
 */
export function loadedBy(app, entry) {
  const found = new Set([entry]);
  const leaves = new Set();
  // Whoever is added on the way is gone through as well.
  for (const file of found) {
    const { links = [], loads = [] } = app.files.get(file) ?? {};
    for (const { from } of [...links.filter(({ typeOnly }) => !typeOnly), ...loads]) {
      const to = lead(app, file, from);
      if (to.file) found.add(to.file);
      if (to.leaf) leaves.add(to.leaf);
    }
  }
  return { files: [...found].filter((file) => app.files.has(file)), leaves: [...leaves] };
}

/** What a text gives out under a name of its own, types as well, where nobody has read it more closely. */
export function givenIn(text) {
  const declared = [...text.matchAll(/^export\s+(?:default\s+)?(?:async\s+)?(?:function|const|let|class|interface|type|enum)\s+(\w+)/gm)].map((match) => match[1]);
  const listed = [...text.matchAll(/^export\s+(?:type\s*)?\{([^}]*)\}/gm)].flatMap((match) => match[1].split(",")).map((item) => /(\w+)\s*$/.exec(item)?.[1]);
  return [...declared, ...listed.filter(Boolean)];
}

export function namesOf(library, file, visited = new Set()) {
  const facts = library.files.get(file);
  if (!facts || visited.has(file)) return [];
  visited.add(file);
  const passed = facts.links
    .filter((link) => link.exportsAll)
    .flatMap((link) => {
      const to = lead(library, file, link.from);
      return to.file ? namesOf(library, to.file, visited) : [];
    });
  return [...new Set([...facts.exports.filter((item) => !item.type).map((item) => item.name), ...passed])];
}

/** What `import * as` of a file gives: its own names, and whole modules it passes on. */
export function everything(library, file, visited = new Set()) {
  const facts = library.files.get(file);
  if (!facts || visited.has(file)) return [];
  visited.add(file);
  const passed = facts.links
    .filter((link) => link.exportsAll)
    .flatMap((link) => {
      const to = lead(library, file, link.from);
      if (to.file) return everything(library, to.file, visited);
      return to.module === undefined ? [null] : [{ module: to.module, name: "*" }];
    });
  return [...facts.exports.map((item) => origin(library, file, item.name)), ...passed];
}
