import { CODE, everything, held, lead, namesOf, normal, origin } from "./modules.mjs";

/**
 * Whether a component from an unknown repository may be used without a person
 * looking at it. The unit is one component: what it pulls in must be plain UI,
 * and what gets loaded beside it must do nothing at load time.
 */

const NOT_COMPONENTS = /(^|\/)[^/]*(icon|theme|token|locale)[^/]*(\/|$)/i;
const NOT_A_COMPONENT_NAME = /(Icon|Context|Provider|Theme|Tokens)$/;
const ADDRESS = /(^|[^a-z])(https?|wss?|ftp|file):|:\/\/|^[`"']?\/\//i;
/** The one thing beyond plain UI that is let through, marked: such a library brings the look of a whole app. */
const SETS_THEME = "sets_theme";
export const FEWEST_COMPONENTS = 10;

/** Every file loaded with this one, itself included. */
function loadedWith(library, start) {
  const seen = new Set();
  const waiting = [start];
  while (waiting.length > 0) {
    const file = waiting.pop();
    if (seen.has(file)) continue;
    seen.add(file);
    for (const link of library.files.get(file)?.links ?? []) {
      const to = link.typeOnly ? {} : lead(library, file, link.from);
      if (to.file) waiting.push(to.file);
    }
  }
  return seen;
}

/** What a word in `file` stands for: parts to look at, and what is wrong with the word itself. */
function meaning(library, surface, file, word) {
  const facts = library.files.get(file);
  const imported = held(facts.imported, word);
  if (!imported) return { parts: facts.parts.filter((part) => part.names.includes(word)).map((part) => ({ file, part })) };
  const to = lead(library, file, imported.from);
  if (to.leaf !== undefined) return { parts: [] };
  if (to.unknown !== undefined) return { parts: [], trouble: "lost_import" };
  const waiting = [to.file ? origin(library, to.file, imported.original) : { module: to.module, name: imported.original }];
  const parts = [];
  const opened = new Set();
  while (waiting.length > 0) {
    const item = waiting.pop();
    if (item?.all) {
      if (!opened.has(item.all)) waiting.push(...everything(library, item.all));
      opened.add(item.all);
      continue;
    }
    if (!item) return { parts, trouble: "lost_import" };
    if (item.type) continue;
    if (item.module !== undefined) {
      const allowed = held(surface.modules, item.module);
      if (!allowed) return { parts, trouble: item.module === surface.platform || item.module.startsWith(`${surface.platform}/`) ? "powerful_api" : "foreign_module" };
      if (!allowed.includes(item.name)) return { parts, trouble: surface.themeCalls.includes(item.name) ? SETS_THEME : "powerful_api" };
      parts.push({ module: item.module });
      continue;
    }
    const written = library.files.get(item.file).parts.filter((part) => part.names.includes(item.name));
    if (written.length === 0) return { parts, trouble: "lost_import" };
    parts.push(...written.map((part) => ({ file: item.file, part })));
  }
  return { parts };
}

/** What a library loads only while it runs is seen by nobody who looks at it before. */
const isStrange = ({ odd, loads = [] }) => odd || loads.length > 0;

/** Everything wrong with these parts and with all they lead to. */
function troubles(library, surface, starts) {
  const found = new Set();
  const seen = new Set();
  const waiting = [...starts];
  while (waiting.length > 0) {
    const { file, part } = waiting.pop();
    if (part === undefined || seen.has(part)) continue;
    seen.add(part);
    const facts = library.files.get(file);
    if (!facts.complete) found.add("unread");
    if (isStrange(facts)) found.add("odd_syntax");
    if (part.globals.length > 0) found.add("reaches_outside");
    if (part.urls.some((url) => !surface.harmlessUrls.some((known) => url.replaceAll(known, "").search(ADDRESS) < 0))) found.add("remote_address");
    for (const word of part.words) {
      const { parts, trouble } = library.meaning(file, word);
      if (trouble) found.add(trouble);
      waiting.push(...parts);
    }
  }
  return found;
}

/** What goes wrong by only loading these files; plain UI sets itself up without any of it. */
function loadTroubles(library, surface, loaded) {
  const found = new Set();
  const quiet = (file, call) => {
    if (!surface.quietCalls.includes(call)) return false;
    const { parts, trouble } = library.meaning(file, call.split(".")[0]);
    return !trouble && parts.every((item) => item.module === surface.platform);
  };
  const ours = (module) => module === surface.platform || module.startsWith(`${surface.platform}/`);
  for (const file of loaded) {
    const facts = library.files.get(file);
    if (!facts?.complete || isStrange(facts)) found.add("unread");
    for (const link of facts?.links ?? []) {
      const to = link.typeOnly ? {} : lead(library, file, link.from);
      if (to.unknown !== undefined) found.add("lost_import");
      if (to.module !== undefined && !ours(to.module)) found.add("foreign_module");
    }
    for (const part of facts?.parts ?? []) {
      if (!part.acts && part.calls.every((call) => quiet(file, call))) continue;
      for (const trouble of library.troublesOf(file, part)) found.add(trouble);
    }
  }
  return found;
}

const remember = (work) => {
  const known = new Map();
  return (first, second) => {
    const inner = known.get(first) ?? known.set(first, new Map()).get(first);
    if (!inner.has(second)) inner.set(second, work(first, second));
    return inner.get(second);
  };
};

export function judgeSource({ manifest, files }, surface) {
  const library = { manifest, files };
  library.meaning = remember((file, word) => meaning(library, surface, file, word));
  library.troublesOf = remember((file, part) => troubles(library, surface, [{ file, part }]));
  const refused = new Map();
  const approved = new Map();
  const entries = Object.entries(manifest.exports)
    .map(([specifier, target]) => ({ specifier, file: normal(target.split("/")) }))
    .filter(({ file }) => file && CODE.test(file) && files.has(file))
    .map((entry) => ({ ...entry, loaded: loadedWith(library, entry.file) }))
    .sort((a, b) => a.loaded.size - b.loaded.size || (a.specifier < b.specifier ? -1 : 1));

  for (const { specifier, file, loaded } of entries) {
    const load = loadTroubles(library, surface, loaded);
    const noisy = [...load].some((trouble) => trouble !== SETS_THEME);
    for (const name of namesOf(library, file)) {
      const home = origin(library, file, name);
      const component = /^[A-Z][A-Za-z0-9]{1,39}$/.test(name) && /[a-z]/.test(name) && !NOT_A_COMPONENT_NAME.test(name);
      if (!home?.file || !component || NOT_COMPONENTS.test(home.file) || approved.has(name)) continue;
      const written = library.files.get(home.file).parts.filter((part) => part.names.includes(home.name));
      if (written.length === 0) continue;
      const reasons = new Set(written.flatMap((part) => [...library.troublesOf(home.file, part)]));
      const setsTheme = reasons.delete(SETS_THEME) || load.has(SETS_THEME);
      if (noisy) reasons.add("noisy_load");
      if (reasons.size === 0) {
        approved.set(name, { name, specifier, home: home.file, setsTheme });
        refused.delete(name);
      } else if (!refused.has(name)) refused.set(name, [...reasons].sort());
    }
  }

  const components = [...approved.values()].sort((a, b) => (a.name < b.name ? -1 : 1));
  const loads = {};
  for (const { specifier } of components) loads[specifier] ??= [...entries.find((entry) => entry.specifier === specifier).loaded];
  return { components, refused: Object.fromEntries(refused), loads, files: [...new Set(Object.values(loads).flat())].sort() };
}

/** The manifest's own claims, read before anything is downloaded. */
export function judgeManifest(manifest) {
  if (typeof manifest !== "object" || manifest === null || Array.isArray(manifest)) return { ok: false, code: "no_manifest" };
  const { name, exports: exported, dependencies } = manifest;
  if (typeof exported !== "object" || exported === null || Array.isArray(exported)) return { ok: false, code: "not_a_library" };
  if (typeof name !== "string" || !/^[a-z0-9][a-z0-9._-]{0,60}$/.test(name)) return { ok: false, code: "bad_name" };
  if (manifest.rust !== undefined || manifest.root !== undefined || manifest.crate !== undefined) return { ok: false, code: "native_code" };
  if (dependencies !== undefined && Object.keys(dependencies ?? {}).length > 0) return { ok: false, code: "has_dependencies" };
  const kept = Object.entries(exported).filter(([specifier, target]) => {
    const own = specifier === name || specifier.startsWith(`${name}/`);
    return own && /^[A-Za-z0-9@._/-]{1,120}$/.test(specifier) && typeof target === "string" && !specifier.includes("..");
  });
  if (kept.length === 0) return { ok: false, code: "not_a_library" };
  const range = manifest.nsh ?? null;
  return { ok: true, manifest: { name, range: typeof range === "string" ? range : null, exports: Object.fromEntries(kept) } };
}
