/**
 * What was written in place of something ready-made, or because there was
 * nothing ready-made, and is kept for the next app. Each name has one record
 * at a time, for each look: which app it is from and which set of files holds
 * it. Whoever changes one holds the lock and reads it again first.
 */
import { CODE, givenIn, lead, normal } from "./modules.mjs";
import { plain } from "./names.mjs";
import { changeRecord, readRecord } from "./record.mjs";
import { compareVersions, parseVersion } from "./version.mjs";

/** It goes up whenever a version of this skill before this one would misread what is kept. */
const FORMAT = 1;
const PREFIX = "part-";
const WAIT_MS = 10_000;
const POLL_MS = 100;
const MOST_BYTES = 512 * 1024;
const LONGEST_REASON = 300;
const MOST_TOKENS = 60;
const LONGEST_VALUE = 1000;
/** Where a kept file reaches for a block of the kit, which lies somewhere else in every app. */
const KIT = "nsh-app-kit:";
const KIT_IMPORT = new RegExp(`(["'])${KIT}([\\w.-]+)\\1`, "g");

export const LOOK = /^[a-z0-9][a-z0-9-]{0,39}$/;
export const switchedOffOwn = (store) => store.read("settings")?.components === false;
const nameOf = (name, look) => `${PREFIX}${plain(name)}${look === null ? "" : `-${look}`}`;

const text = (value) => typeof value === "string";
const some = (value) => text(value) || value === null;
const listOf = (value, fine) => Array.isArray(value) && value.every(fine);
const isName = (value) => text(value) && /^\w+$/.test(value);
/** Whether every system takes it for a place below the folder it is put into. */
export const isPlace = (value) => text(value) && value !== "" && normal(value.split("/")) === value && !/[\\:*?"<>|\0]/.test(value);

function isRecord(value) {
  const { format, name, look, reason, owner, from, version, set, content, folder, files, kit, modules, tokens } = value ?? {};
  if (format !== FORMAT || !isName(name) || ![owner, from, set, content].every(text) || ![reason, version].every(some) || !(look === null || (text(look) && LOOK.test(look)))) return false;
  if (!isPlace(folder) || folder.includes("/") || !listOf(files, (item) => isPlace(item?.path) && CODE.test(item.path) && listOf(item.names, isName)) || files.length === 0) return false;
  if (kit !== null && !(typeof kit === "object" && Object.entries(kit).every(([file, names]) => isPlace(file) && listOf(names, isName)))) return false;
  return listOf(modules, (item) => text(item?.name) && text(item.origin) && some(item.version) && some(item.commit)) && listOf(tokens, (item) => text(item?.name) && text(item.place));
}

/** Every record there is; `odd` where one cannot be read, and then nobody can say which files are still needed. */
export function recordsIn({ store }) {
  const all = store.list(PREFIX).map((key) => ({ key, record: store.read(key) }));
  const list = all.filter(({ record }) => isRecord(record));
  return { list, odd: list.length < all.length };
}

/** Whether a set holds the very files a record tells of: they go by their numbers there. */
export const isWhole = ({ files }, names) => names?.length === files.length && files.every((_, at) => names.includes(String(at)));

const isNewer = (one, other) => {
  const [made, here] = [one, other].map((item) => parseVersion(item ?? ""));
  return made !== null && here !== null && compareVersions(made, here) > 0;
};

/**
 * What has to be added to an app before a kept component works there, or why it
 * cannot. `other` are the libraries it was written on in another release than
 * the app has or would get: that may do, and only trying it tells.
 */
export function standing({ record, packages, libraries, version, originOf }) {
  const never = (code) => ({ code, add: [], other: [] });
  if (isNewer(record.version, version)) return never("newer_toolchain");
  const add = [];
  const other = [];
  for (const { name, origin, ...made } of record.modules) {
    const held = packages.find((item) => item.name === name);
    if (held && held.origin !== origin) return never("other_library");
    const here = held ?? libraries.find((item) => item.module === name && (item.commit ? originOf(item.repository) : "registry") === origin);
    if (!here) return never("library_unknown");
    // Only of releases with numbers can anybody tell which is the older one.
    if (origin === "registry" && isNewer(made.version, here.version)) return never("older_library");
    if (origin === "registry" ? made.version !== here.version : made.commit !== here.commit) other.push({ module: name, version: made.version, commit: made.commit });
    if (!held) add.push(here);
  }
  return { code: null, add, other };
}

/** What the kit gives out in one of its files, whichever library it stands on. */
export function givenByKit(kit, file) {
  const [first, ...rest] = (file === kit.controls ? kit.bases.map((base) => base.file) : [file]).map((name) => givenIn(kit.text(name)));
  return first?.filter((name) => rest.every((names) => names.includes(name))) ?? [];
}

/** What was kept and can be used in an app, for any look. `looks` names all there is. */
export async function usableOwn({ components, store, originOf, kit, log }, { packages, libraries, version }) {
  const nothing = { own: [], looks: [] };
  if (switchedOffOwn(store)) return nothing;
  try {
    const own = [];
    const looks = [];
    for (const { key, record } of recordsIn(components).list) {
      if (record.gone || !isWhole(record, (await components.shelf.look(record.set))?.names)) continue;
      const { name, from, reason, owner } = record;
      looks.push({ name, look: record.look, from, reason });
      const { code, add } = standing({ record, packages, libraries, version, originOf });
      // The kit of today may lack what one of an earlier version of this skill had.
      const stands = Object.entries(record.kit ?? {}).every(([file, names]) => [...kit.files, kit.controls].includes(file) && names.every((one) => givenByKit(kit, file).includes(one)));
      if (code === null && stands) own.push({ key, name, look: record.look, from, owner, kit: record.kit !== null, add });
    }
    return { own, looks };
  } catch (error) {
    log.write("components", String(error?.stack ?? error));
    return nothing;
  }
}

/** The same text with what its imports load written for another place, and nothing else in it touched. */
function respelled(source, links, spell) {
  const last = [...links].sort((a, b) => b.at - a.at);
  return last.reduce((text, link) => `${text.slice(0, link.at)}${spell(link)}${text.slice(link.at + link.from.length)}`, source);
}

const bare = (name) => name.replace(CODE, "");

function relative(from, to) {
  const start = from.split("/").slice(0, -1);
  const end = to.split("/");
  while (start.length > 0 && end.length > 1 && start[0] === end[0]) {
    start.shift();
    end.shift();
  }
  return `${start.length === 0 ? "./" : "../".repeat(start.length)}${end.join("/")}`;
}

/** How many folders all of these files lie in. */
function commonFolders(names) {
  const [first, ...rest] = names.map((name) => name.split("/").slice(0, -1));
  let count = 0;
  while (count < first.length && rest.every((folders) => folders[count] === first[count])) count += 1;
  return count;
}

/** Which of the app's own names for colours, sizes and fonts these texts use. Another app does not know them. */
function tokensIn(tokens, texts) {
  const used = ({ name }) => {
    const it = name.replace(/[^\w-]/g, "\\$&");
    const pattern = new RegExp(`-${it}(?=[\\s"'\`/:)\\],]|-\\d|$)|["'\`\\s]${it}:(?=\\w)|\\(["']${it}["']\\)`);
    return texts.some((source) => pattern.test(source));
  };
  return tokens.filter((item) => JSON.stringify(item.value ?? null).length <= LONGEST_VALUE && used(item)).slice(0, MOST_TOKENS);
}

/** What is kept of a component: its files without the folders all of them share, its own file last. */
export function packed({ keyOf }, item, texts, given = []) {
  const shared = commonFolders(item.files.map((file) => file.name));
  const strip = (name) => name.split("/").slice(shared).join("/");
  const there = { files: new Set(item.files.map((file) => strip(file.name))), manifest: { exports: {} } };
  const files = item.files.map(({ name, names, links }) => {
    const spell = ({ from, kit, to }) => {
      if (kit) return `${KIT}${bare(kit)}`;
      return lead(there, strip(name), from).file === strip(to) ? from : relative(strip(name), bare(strip(to)));
    };
    return { path: strip(name), names, text: respelled(texts.get(name), links, spell) };
  });
  const [main] = item.files;
  const base = bare(main.name.split("/").at(-1));
  files.push(files.shift());
  const tokens = tokensIn(given, files.map((file) => file.text));
  return { tokens, folder: base === "index" ? (main.name.split("/").at(-2) ?? item.name) : base, files, content: keyOf(JSON.stringify([files, item.kit, item.modules.map(({ name, origin }) => [name, origin]), tokens])) };
}

/** What was kept of a file, as it has to read at another place in another app. */
export const unpacked = (source, to, kitPlace) => source.replace(KIT_IMPORT, (_all, quote, block) => `${quote}${relative(to, `${kitPlace}/${block}`)}${quote}`);

/** Says of a file in an app which of its components are from the catalog. */
export const markOf = (names) => `// nsh-app: taken ${names.join(", ")} from the catalog; this copy is yours to change.\n`;
const TAKEN = /\bnsh-app:\s*taken\s+([\w\s,]+?)\s+from the catalog\b/;
export const takenIn = (comment) => TAKEN.exec(comment)?.[1].split(/[\s,]+/).filter(Boolean) ?? [];

/** Nobody takes the lock from one that still runs, however long it has slept: `work` can go by what it has read. */
async function underLock({ components, clock }, job, work) {
  const { lock } = components;
  const until = clock.now() + WAIT_MS;
  while (!lock.acquire(job)) {
    if (clock.now() >= until) return null;
    await clock.sleep(POLL_MS);
  }
  try {
    return await work();
  } finally {
    lock.release(job);
  }
}

/** Files no record leads to: a session was cut short, or they have just been replaced. */
async function sweep({ store, shelf }) {
  const { list, odd } = recordsIn({ store });
  if (odd) return;
  const needed = new Set(list.map(({ record }) => record.set));
  for (const id of await shelf.list()) if (!needed.has(id)) await shelf.drop(id);
}

/** Keeps one component: "saved", null where there is nothing to do, or why it could not be. `fresh` is one that this piece of work has brought, `preferred` one the person wants instead of whatever there was. */
async function keepOne({ components, clock, keyOf }, item, { owner, from, version, job }) {
  const { store, shelf } = components;
  const key = nameOf(item.name, item.look);
  const known = store.list(key).includes(key);
  const record = known ? store.read(key) : null;
  if (known && !isRecord(record)) return "unreadable";
  if (record?.gone && !item.fresh) return null;
  const whole = record !== null && !record.gone && isWhole(record, (await shelf.look(record.set))?.names);
  if (whole && record.content === item.content) return null;
  if (whole && record.owner !== owner && !(item.fresh && item.preferred)) return "other_there";
  const bytes = item.files.map((file) => new TextEncoder().encode(file.text));
  if (bytes.reduce((sum, { length }) => sum + length, 0) > MOST_BYTES) return "too_large";
  // Never a name that was there before: what lies there may be damaged.
  const set = `${plain(item.name)}-${keyOf(JSON.stringify([item.content, job, clock.now()]))}`;
  const put = await shelf.put(set, new Map(bytes.map((file, at) => [String(at), file])));
  if (!put.ok) return put.code;
  const files = item.files.map(({ path, names }) => ({ path, names }));
  const reason = item.reason?.slice(0, LONGEST_REASON) ?? null;
  store.write(key, { format: FORMAT, name: item.name, look: item.look, reason, owner, from, version, at: clock.now(), set, content: item.content, folder: item.folder, files, kit: item.kit, modules: item.modules, tokens: item.tokens, gone: false });
  return "saved";
}

const codeOf = (error) => (["ENOSPC", "EDQUOT"].includes(error?.code) ? "no_room" : ["EACCES", "EPERM", "EROFS"].includes(error?.code) ? "denied" : "failed");
/** Trouble that another try may not have. */
const PASSES = ["busy", "no_room", "denied", "failed"];

/** What an app still owes the catalog: what its work has brought by now, whether or not that is ready to be kept, or what a clean run could not keep. */
export const owedBy = (store, appKey) => readRecord(store, appKey)?.owed ?? {};
const debtOf = (items) => Object.fromEntries(items.map((item) => [item.key, item.fresh]));

/** Written down before the work is done, for whoever goes on with it: to them it will look like something old. */
export function owe({ store }, appKey, items) {
  if (items.length > 0) changeRecord(store, appKey, { owed: { ...owedBy(store, appKey), ...debtOf(items) } });
}

/**
 * Keeps what a piece of work has brought. What is about to be kept is written
 * down first, so that the next clean run goes on where this one was cut short.
 * Whatever else was owed has left the app, or is to stay in it.
 */
export async function keepAll(deps, { appKey, job, items, ...app }) {
  const { store, log } = deps;
  const owed = (list) => changeRecord(store, appKey, { owed: debtOf(list) });
  const named = ({ name, look }) => ({ name, look });
  const outcome = new Map(items.map((item) => [item, "busy"]));
  try {
    if (items.length > 0 || Object.keys(owedBy(store, appKey)).length > 0) owed(items);
    if (items.length === 0) return { saved: [], not_saved: [] };
    await underLock(deps, job, async () => {
      for (const item of items) {
        const code = await keepOne(deps, item, { ...app, job }).catch((error) => {
          log.write("components", String(error?.stack ?? error));
          return codeOf(error);
        });
        outcome.set(item, code);
      }
      await sweep(deps.components);
    });
    owed(items.filter((item) => PASSES.includes(outcome.get(item))));
  } catch (error) {
    log.write("components", String(error?.stack ?? error));
    for (const [item, code] of outcome) if (code === "busy") outcome.set(item, codeOf(error));
  }
  const told = [...outcome];
  return { saved: told.filter(([, code]) => code === "saved").map(([item]) => named(item)), not_saved: told.filter(([, code]) => code !== null && code !== "saved").map(([item, code]) => ({ ...named(item), code })) };
}

/** The person does not want these any more. What the apps have stays theirs. */
export async function forgetOwn(deps, { names, look, job }) {
  const { components, clock, log } = deps;
  const { store } = components;
  try {
    const done = await underLock(deps, job, () =>
      names.map((name) => {
        const key = nameOf(name, look);
        const known = store.list(key).includes(key);
        const record = known ? store.read(key) : null;
        if (known && !isRecord(record)) return { component: name, code: "unreadable" };
        if (!record || record.gone) return { component: name, code: "not_in_catalog" };
        store.write(key, { ...record, gone: true, at: clock.now() });
        return { component: record.name, code: null };
      }),
    );
    if (!done) return { status: "degraded", code: "busy", forgotten: [], refused: [] };
    const refused = done.filter(({ code }) => code !== null);
    return { status: refused.length === 0 ? "ok" : "degraded", code: refused.length === 0 ? "forgotten" : "partly_forgotten", forgotten: done.filter(({ code }) => code === null).map(({ component }) => component), refused };
  } catch (error) {
    log.write("components", String(error?.stack ?? error));
    return { status: "failed", code: codeOf(error), forgotten: [], refused: [] };
  }
}
