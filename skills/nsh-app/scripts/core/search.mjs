/**
 * Being found: a page for every address of a published app that can be read
 * without running it. What is a page and what is amiss is in core/pages.mjs;
 * here is when it is done, and that a site is changed as a whole or not at all:
 * what was packaged is copied, read and written on where nobody sees it, and
 * then takes the place of the site before it.
 */
import { DESIGN_FILE } from "./design.mjs";
import { filesOf, headOf, htmlOf, isHidden, judge, lackedBy, leadsOf, listFor, NOWHERE, pathOf, placeOf, robotsFor, sitemapFor, STYLE, UNKNOWN, unnamedIn } from "./pages.mjs";
import { changeRecord, readRecord } from "./record.mjs";
import { appAt } from "./target.mjs";

const FILE = "search.json";
const MOST_PAGES = 300;
const MOST_SHOWN = 40;
const WAIT_MS = 100_000;
const POLL_MS = 300;
/** A job that was launched and has not taken its lock yet. */
const BOOT_MS = 10_000;
/** On so many of the new pages the app is started once more. They differ in their words only. */
const TRIED = 5;

/** Of so many runs in a row that were cut short it is known what they made. */
const MOST_KNOWN = 5;
/** So long whoever asks may hold the gate that a job goes through. */
const GATE_MS = 10_000;

const isObject = (value) => typeof value === "object" && value !== null && !Array.isArray(value);
/** The name of a machine that others can reach by it. */
const PUBLIC_NAME = /^(?!.*\.(?:local|localhost|internal|lan|home)$)(?:[a-z0-9-]+\.)+[a-z][a-z0-9-]+$/i;

function siteOf(value) {
  if (typeof value !== "string") return null;
  try {
    const url = new URL(value);
    const bare = url.pathname === "/" && !url.search && !url.hash && !url.username && !url.password;
    return url.protocol === "https:" && bare && PUBLIC_NAME.test(url.hostname) ? url.origin : null;
  } catch {
    return null;
  }
}

/** What the person has decided: `state` is "undecided", "private", "public", or "bad_search_file" with the `field` that cannot be used. */
export function readSearch(text) {
  if (text === null || text === undefined) return { state: "undecided" };
  const bad = (field) => ({ state: "bad_search_file", field });
  let said;
  try {
    said = JSON.parse(text);
  } catch {
    return bad(FILE);
  }
  if (!isObject(said)) return bad(FILE);
  const unknown = Object.keys(said).find((name) => !["public", "site", "pages", "training"].includes(name));
  if (unknown) return bad(unknown.slice(0, 60));
  if (typeof said.public !== "boolean") return bad("public");
  if (!said.public) return { state: "private" };
  const site = siteOf(said.site);
  if (!site) return bad("site");
  const { pages = [], training = true } = said;
  if (typeof training !== "boolean") return bad("training");
  // What stands behind a question mark chooses no file, so there is one page for all of it.
  const places = Array.isArray(pages) && pages.length <= MOST_PAGES ? pages.map((page) => (typeof page === "string" && /^\/(?!\/)[^?#]*$/.test(page) ? placeOf(page, { site, base: "/" }) : null)) : [null];
  if (places.some((place) => place?.kind !== "page")) return bad("pages");
  return { state: "public", site, training, pages: [...new Set(places.map(({ address }) => address))] };
}

async function decided({ apps }, root) {
  let text;
  try {
    text = (await apps.read(root, [FILE])).get(FILE) ?? null;
  } catch {
    // Something of that name is there, and cannot be read.
    text = "";
  }
  return { ...readSearch(text), text };
}

/** Whether an app is published on the web at all: it says so itself, somebody has already thought about its being found, or has packaged it for that. */
const isForWeb = async ({ site }, app, { text }) => Boolean(app.design?.platforms.includes("web")) || text !== null || (await site.find(app.root).catch(() => [])).length > 0;
/** What an app is packaged from. What the person has decided, and what lies beside the app for the site, is in no package. */
const sourceOf = ({ apps, site }, root) => apps.source(root, [FILE, DESIGN_FILE, site.beside]);

/**
 * When a file of an app was last found to be gone, or null. No date tells of
 * one that was taken away or has another name now, so every look remembers
 * which there were. Only a package made after that is surely without it.
 */
function goneAt({ store, keyOf, clock }, root, names) {
  const record = `files-${keyOf(root)}`;
  const last = { names: [], gone: null, ...store.read(record) };
  const now = new Set(names);
  const gone = last.names.some((name) => !now.has(name)) ? clock.now() : last.gone;
  if (gone !== last.gone || last.names.length !== names.length) store.write(record, { names, gone });
  return gone;
}

/** For whoever begins with an app: what has been decided, and where to read on. */
export async function searchOf(deps, app) {
  if (app.kind !== "app") return null;
  const said = await decided(deps, app.root);
  if (!(await isForWeb(deps, app, said))) return null;
  // Before anything is taken away, also from one that is not for everyone yet. Nobody has to stop because of it.
  await sourceOf(deps, app.root).then(({ names }) => goneAt(deps, app.root, names)).catch((error) => deps.log.write("search", String(error?.stack ?? error)));
  return { state: said.state, page: deps.pageOf("add-ons/search") };
}

/** What is still to be done about it once an app is as it should be, or null. */
export async function searchLeft(deps, app) {
  if (app.kind !== "app") return null;
  const said = await decided(deps, app.root);
  if (said.state === "private" || !(await isForWeb(deps, app, said))) return null;
  const { says, names } = await sourceOf(deps, app.root);
  goneAt(deps, app.root, names);
  if (said.state !== "public") return said.state;
  const last = readRecord(deps.store, deps.keyOf(app.root))?.search;
  if (!last || last.said !== said.text || last.source !== says) return "due";
  // The same app may be packaged in another way. Without the package there is still what lies beside the app.
  const now = await deps.site.look(app.root, last.place);
  if (now.ok ? now.value.stamp !== last.stamp : (await deps.site.own(app.root, last.place)) !== last.own) return "due";
  return (await isWhole(deps, last.folder)) ? null : "due";
}

/** What a site was made of, each file with what it said, the newest first. A run that was cut short leaves more than one: nobody knows how far it came. */
const madeAt = ({ store, keyOf }, home) => store.read(`site-${keyOf(home)}`)?.made ?? [];
/** Whether a site is as it was made. */
async function isWhole(deps, home) {
  const { missing, changed } = await deps.site.state(home, madeAt(deps, home));
  return missing.length + changed.length === 0;
}
/** What a request is about: another decision, another package or another app makes it another one. */
const askedOf = ({ keyOf }, root, said, { place, stamp, source }) => keyOf(JSON.stringify([root, said.text, place, stamp, source]));

const styleOf = ({ keyOf }) => `page-text.${keyOf(STYLE).slice(0, 10)}.css`;

/** The new files of a site, from what a visitor has told of its pages. */
function filesFor(deps, { said, site, told, verdict, at }) {
  const { written, listed, places } = verdict;
  const style = styleOf(deps);
  const files = new Map([[UNKNOWN, site.unknown], [style, STYLE]]);
  const pages = new Map();
  for (const address of written) {
    const page = told.get(address);
    // Only the first page is here although it is to be kept from others: the app begins with it. It says nothing then.
    const text = isHidden(page) ? site.unknown : site.fill({ lang: page.lang, title: String(page.title ?? ""), head: headOf(page, address, at), style: `${site.base ?? ""}${style}`, body: htmlOf(page.body, at) });
    for (const name of places.get(address)) files.set(name, text);
    pages.set(address, text);
  }
  const names = deps.searching.training;
  // Only the one at the root of a host is ever read.
  if (at.base === "/") files.set("robots.txt", robotsFor({ ...at, training: said.training, names }));
  files.set("sitemap.xml", sitemapFor(listed, at));
  files.set("llms.txt", listFor(listed, told, { ...at, name: site.title }));
  return { files, pages };
}

const BROKEN = ["failed", "not_started", "lost"];
const troubles = (told) => [...told].filter(([, page]) => BROKEN.includes(page.state) || !Array.isArray(page.body)).map(([address, page]) => ({ address, said: String(page.error ?? "").slice(0, 300) || page.state }));

/** Reads the whole site as a stranger would, or says why that cannot be done. */
async function readSite(deps, { said, site, at }) {
  const told = new Map();
  // With files that are found from the first page only, no other one starts.
  const wanted = new Set(site.base === null ? ["/"] : ["/", NOWHERE, ...said.pages]);
  let many = false;
  const seen = await deps.visitor.visit({
    site: at.site,
    first: [...wanted].map((address) => pathOf(address, at)),
    page: (path) => (placeOf(path, at).kind === "page" ? site.empty : null),
    asset: (path) => assetAt(site, path, at),
    found: (path, page) => {
      const { address } = placeOf(path, at);
      told.set(address, page);
      if (site.base === null || address === NOWHERE) return [];
      const more = leadsOf(page, at).filter((item) => !wanted.has(item));
      for (const item of more) wanted.add(item);
      many = wanted.size > MOST_PAGES + 1;
      return many ? null : more.map((item) => pathOf(item, at));
    },
  });
  if (many) return { ok: false, answer: { status: "degraded", code: "too_many", most: MOST_PAGES } };
  if (!seen.ok) return { ok: false, answer: { status: "degraded", code: seen.code } };
  const failed = troubles(told);
  if (failed.length > 0) return { ok: false, answer: { status: "degraded", code: "not_read", failed: failed.slice(0, 10) } };
  return { ok: true, told };
}

function assetAt(site, path, at) {
  const place = placeOf(path, at);
  return place.kind === "file" ? site.asset(place.name) : null;
}

/**
 * Where each page goes, without those in whose place somebody has a file of
 * their own. Hosts differ in which of the two places of an address they look
 * into first, so one that is taken takes both.
 */
function placed({ written, listed, found }, site) {
  const [places, taken] = [new Map(), []];
  for (const address of written) {
    const bare = address.slice(1);
    const names = [...new Set([...filesOf(address, written), ...(address !== "/" && site.hasFolder(bare) ? [`${bare}/index.html`] : [])])];
    // A file with the very name of the address comes before all of them.
    const theirs = [...(address !== "/" && site.has(bare) ? [bare] : []), ...names.filter((name) => site.theirs(name))];
    if (theirs.length > 0) taken.push({ rule: "own_file", address, detail: theirs.join(", ") });
    else places.set(address, names);
  }
  const free = (list) => list.filter((address) => places.has(address));
  return { places, written: free(written), listed: free(listed), found: [...found, ...taken] };
}

/** Starts the app on some of the new pages, before any of them is where people can see it. */
async function tryPages(deps, { site, at, pages }) {
  const all = [...pages.keys()];
  const longest = [...all].sort((a, b) => pages.get(b).length - pages.get(a).length)[0];
  const deepest = [...all].sort((a, b) => b.split("/").length - a.split("/").length)[0];
  const chosen = [...new Set(["/", longest, deepest, ...all])].slice(0, TRIED);
  const told = new Map();
  const seen = await deps.visitor.visit({
    site: at.site,
    first: chosen.map((address) => pathOf(address, at)),
    page: (path) => pages.get(placeOf(path, at).address) ?? null,
    asset: (path) => (placeOf(path, at).name === styleOf(deps) ? STYLE : assetAt(site, path, at)),
    found: (path, page) => {
      told.set(placeOf(path, at).address, page);
      return [];
    },
  });
  if (!seen.ok) return { ok: false, answer: { status: "degraded", code: seen.code } };
  const failed = troubles(told);
  return failed.length > 0 ? { ok: false, answer: { status: "degraded", code: "not_read", failed } } : { ok: true, tried: chosen.length };
}

async function make(deps, { app, asked, said, beat }) {
  const { folder, home } = asked;
  const opened = await deps.site.begin(app.root, folder, home, { made: madeAt(deps, home) });
  if (!opened.ok) return { status: "degraded", code: opened.code, folder, ...(opened.why && { why: opened.why }) };
  try {
    // What the app said was read together with that package, and with no other.
    if (opened.value.stamp !== asked.stamp) return { status: "degraded", code: "changed_meanwhile", folder };
    return await makeFrom(deps, { app, asked, said, beat, site: opened.value });
  } finally {
    opened.value.leave();
  }
}

async function makeFrom(deps, { app, asked, said, beat, site }) {
  const { folder, home } = asked;
  const at = { site: said.site, base: site.base ?? "/" };
  const read = await readSite(deps, { said, site, at });
  if (!read.ok) return { ...read.answer, folder };
  beat();
  const { told } = read;
  const verdict = placed(judge(told, { at, pages: site.base === null ? [] : said.pages, empty: site, exists: (name) => site.has(name) }), site);
  const { found } = verdict;
  if (site.base === null) {
    const others = [...new Set([...said.pages, ...leadsOf(told.get("/"), at)])].filter((address) => address !== "/");
    if (others.length > 0) found.push({ rule: "needs_base", address: "/", detail: others.slice(0, 5).join(", ") });
  }
  const { files, pages } = filesFor(deps, { said, site, told, verdict, at });
  const trial = await tryPages(deps, { site, at, pages });
  if (!trial.ok) return { ...trial.answer, folder };
  beat();

  const kept = [...files.keys()].filter((name) => site.theirs(name));
  for (const name of kept) files.delete(name);
  const wish = { ...at, training: said.training, names: deps.searching.training, readers: deps.searching.readers, listed: verdict.listed };
  const lacks = kept.includes("robots.txt") ? lackedBy(site.text("robots.txt") ?? "", wish) : [];
  if (at.base !== "/" && !said.training) lacks.push(`at ${said.site}/robots.txt, which is not in this folder: ${robotsFor(wish).split("\n").filter((line) => /^(?:User-agent: [^*]|Disallow)/.test(line)).join(" / ")}`);
  if (lacks.length > 0) found.push({ rule: "own_robots", address: "/robots.txt", detail: lacks.join("; ") });
  const unnamed = kept.includes("sitemap.xml") ? unnamedIn(site.text("sitemap.xml") ?? "", verdict.listed, at) : [];
  if (unnamed.length > 0) found.push({ rule: "own_sitemap", address: "/sitemap.xml", detail: `${unnamed.slice(0, 5).join(", ")}${unnamed.length > 5 ? ` and ${unnamed.length - 5} more` : ""}` });

  const laid = site.lay(files);
  if (!laid.ok) return { status: "degraded", code: "not_written", why: laid.code, folder };

  found.push(...[...site.unused].sort().map((name) => ({ rule: "own_unused", address: `/${name}` })));

  // The person may have thought better of it, or named another site, while the pages were read, or the app may be another one.
  const still = (await decided(deps, app.root)).text === said.text && (await sourceOf(deps, app.root)).says === asked.source;
  if (!still || !site.same()) return { status: "degraded", code: "changed_meanwhile", folder };
  const record = `site-${deps.keyOf(home)}`;
  deps.store.write(record, { made: [laid.value, ...madeAt(deps, home)].slice(0, MOST_KNOWN) });
  const done = site.finish();
  if (!done.ok) return { status: "degraded", code: "not_written", why: done.code, folder };
  deps.store.write(record, { made: [laid.value] });
  changeRecord(deps.store, deps.keyOf(app.root), { search: { said: said.text, source: asked.source, place: folder, packagedAt: asked.packagedAt, stamp: asked.stamp, own: site.own, folder: home, at: deps.clock.now() } });
  const { before, edited } = done.value;
  return {
    status: "ok",
    code: found.length > 0 ? "found" : "clean",
    folder: home,
    site: said.site,
    pages: pages.size,
    tried: trial.tried,
    listed: verdict.listed.length,
    found: found.slice(0, MOST_SHOWN),
    more: Math.max(0, found.length - MOST_SHOWN),
    fixes: Object.fromEntries([...new Set(found.map(({ rule }) => rule))].map((rule) => [rule, deps.searching.fixes[rule]])),
    ...(kept.length > 0 && { kept }),
    ...(before.length > 0 && { before, edited: edited.slice(0, 10) }),
  };
}

/** The background job. */
export async function runSearch(deps, { job, app: key }) {
  const { store, clock, log } = deps;
  const name = `search-${key}`;
  const lock = deps.lockFor(name, { expires: false });
  const gate = deps.lockFor(`ask-${name}`);
  // Whoever asks looks for this lock and leaves a request of their own behind the same gate: a job that comes late finds the newer one here.
  for (const until = clock.now() + GATE_MS; !gate.acquire(job); await clock.sleep(POLL_MS)) if (clock.now() > until) return { code: "superseded" };
  let asked;
  try {
    asked = store.read(name);
    if (asked?.job !== job || asked.done || !lock.acquire(job)) return { code: "superseded" };
  } finally {
    gate.release(job);
  }
  const finish = (result) => {
    if (lock.owns(job) && store.read(name)?.job === job) store.write(name, { ...asked, done: true, at: clock.now(), result });
    return { code: result.code };
  };
  try {
    const app = await deps.apps.inspect(asked.root);
    const said = await decided(deps, app.root);
    if (said.state !== "public" || askedOf(deps, app.root, said, { ...asked, place: asked.folder }) !== asked.asks) return finish({ status: "degraded", code: "changed_meanwhile" });
    const beat = () => {
      if (!lock.owns(job)) throw new Error("the lock was lost");
      lock.renew(job);
    };
    return finish(await make(deps, { app, asked, said, beat }));
  } catch (error) {
    log.write("search", String(error?.stack ?? error));
    return finish({ status: "failed", code: "internal_error" });
  } finally {
    lock.release(job);
  }
}

/** Which folder is meant: the one that was named, or the only one that was packaged for this app. */
async function folderFor({ site }, root, named) {
  if (named) return { folder: named };
  const all = await site.find(root);
  if (all.length === 0) return { answer: { status: "degraded", code: "not_packaged" } };
  return all.length === 1 ? { folder: all[0] } : { answer: { status: "degraded", code: "which_folder", folders: all } };
}

/**
 * What a session does: ask for it in the background and wait a while. Whoever
 * asks the same again while it is under way, or before anybody has heard how
 * it ended, is given that answer.
 */
export async function search(deps, { target, folder: named = null, job }) {
  const { apps, store, clock, processes, keyOf } = deps;
  const { app } = await appAt(apps, target);
  if (app.kind === "none") return { status: "ok", code: "nothing_to_do" };
  if (app.kind !== "app") return { status: "degraded", code: "fix_manifest" };
  const said = await decided(deps, app.root);
  if (said.state === "private") return { status: "ok", code: "not_public" };
  if (said.state !== "public") return { status: "degraded", code: said.state, ...(said.field && { field: said.field }) };
  if (!store.writable()) return { status: "failed", code: "state_unwritable" };
  // Before the package and its date, so that whatever is saved from here on shows in one of the two.
  const source = await sourceOf(deps, app.root);
  const gone = goneAt(deps, app.root, source.names);
  if (!(await deps.visitor.ready())) return { status: "degraded", code: "no_browser" };
  const { folder, answer } = await folderFor(deps, app.root, named);
  if (answer) return answer;
  const opened = await deps.site.look(app.root, folder);
  if (!opened.ok) return { status: "degraded", code: opened.code, folder };
  const { place, home, here, id, at: packagedAt, stamp } = opened.value;
  // Whether everyone may see it was said of this app, and of no other. What the toolchain has put into this one is of this one, whatever name it goes by.
  if (!here && id !== null && app.id !== null && id !== app.id) return { status: "degraded", code: "other_app", folder, id };
  // The words would be those of the app as it was before. A date still to come says nothing, and one can be older than it should: the last site was made from the same package, and from another app.
  const isNewer = source.at > packagedAt && source.at <= clock.now();
  const known = readRecord(store, keyOf(app.root))?.search;
  const isOther = known?.place === place && known.packagedAt === packagedAt && known.source !== source.says;
  if (here && (gone > packagedAt || isNewer || isOther)) return { status: "degraded", code: "package_again", folder };

  // Two names of one folder are one folder.
  const key = keyOf(home);
  const name = `search-${key}`;
  const lock = deps.lockFor(name, { expires: false });
  const gate = deps.lockFor(`ask-${name}`);
  const asks = askedOf(deps, app.root, said, { place, stamp, source: source.says });
  const until = clock.now() + WAIT_MS;
  const last = store.read(name);
  let mine = null;
  let worker = null;
  const underWay = (record) => {
    if (lock.holder() !== null) return true;
    if (!record || record.done) return false;
    if (record.job === job && worker) return worker.running();
    const age = clock.now() - record.at;
    return age >= 0 && age < BOOT_MS;
  };
  const answerOf = (record) => {
    deps.whenTold(() => {
      if (!gate.acquire(job)) return;
      if (store.read(name)?.job === record.job) store.write(name, { ...record, taken: true });
      gate.release(job);
    });
    return { app: app.root, ...record.result };
  };
  const same = (record) => record?.asks === asks;
  // Of a site that is not as it was made an answer from before says nothing.
  if (last?.done && !last.taken && same(last) && (!["clean", "found"].includes(last.result?.code) || (await isWhole(deps, home)))) return answerOf(last);

  while (clock.now() < until) {
    const record = store.read(name);
    if (mine !== null && record?.job === mine && record.done) return answerOf(record);
    if (underWay(record)) mine = same(record) && !record.done ? record.job : mine;
    else if (record?.job === job && !record.done) return { status: "failed", code: "worker_lost" };
    else if (gate.acquire(job)) {
      try {
        if (!underWay(store.read(name))) {
          mine = job;
          store.write(name, { job, root: app.root, folder: place, home, asks, stamp, packagedAt, source: source.says, at: clock.now(), done: false });
          worker = processes.launch("search", { job, force: false, app: key });
        }
      } finally {
        gate.release(job);
      }
    }
    await clock.sleep(POLL_MS);
  }
  return { status: "degraded", code: "running" };
}
