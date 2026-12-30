import { FEWEST_COMPONENTS, judgeManifest, judgeSource } from "./gate.mjs";
import { locateToolchain } from "./update.mjs";
import { buildId, satisfies } from "./version.mjs";

/**
 * The daily look for UI libraries. It never decides by a repository's own
 * words, and trouble with one repository, or with the network, never takes
 * away what an earlier day approved.
 */

const STATE = "discovery";
const MINUTE = 60 * 1000;
const FRESH_MS = 30 * 24 * 60 * MINUTE;
const RUN_MS = 15 * MINUTE;
const RETRY_MS = { rate_limited: 60 * MINUTE };
const RETRY_DEFAULT_MS = 10 * MINUTE;
const MOST_READ = 200;
const READ_AT_ONCE = 8;
const MOST_PROBED = 12;

/** Trouble that says nothing about the repository, and that the next one would meet too. */
const STOPS = new Set(["offline", "rate_limited", "budget"]);
/** Trouble that says nothing about the repository. */
const PASSES = new Set(["failed", "no_room", "no_type_checker", "toolchain_closed", "bad_checksum"]);

const EMPTY = { sequence: 0, doneOn: null, retryAt: 0, code: null, news: [] };

export function readDiscovery(store) {
  const saved = store.read(STATE);
  return saved && typeof saved === "object" && Number.isSafeInteger(saved.sequence) ? { ...EMPTY, ...saved } : { ...EMPTY };
}

/** The user's own switch, in the state directory's settings.json: {"discovery": false}. */
export function switchedOff(store) {
  return store.read("settings")?.discovery === false;
}

export function readModules(store) {
  return store
    .list("module-")
    .map((name) => store.read(name))
    .filter((item) => item && typeof item === "object" && Number.isSafeInteger(item.id) && typeof item.name === "string");
}

/** A verdict holds for exactly this build of the toolchain on this kind of machine. */
export function keyFor(info, host) {
  return `${buildId(info)}-${info.channel}-${host}`;
}

const rejected = (code) => ({ status: "rejected", code });

async function tryOut(deps, { root, manifest, verdict, components }, info) {
  let trying = components;
  for (let round = 0; round < 2; round += 1) {
    const tried = await deps.probe.probe({ root, name: manifest.name, components: trying, toolchain: info });
    if (!tried.ok) return { status: null, code: tried.code };
    const { checks, builds, failing, tokenFailing, unstyled } = tried.value;
    if (checks && builds) {
      const styled = trying.filter((item) => !unstyled.includes(item.home));
      return styled.length < FEWEST_COMPONENTS ? { status: "needs_setup", code: "own_styles", components: trying } : { status: "usable", code: null, components: styled };
    }
    if (failing.length > 0 && failing.every((file) => tokenFailing.includes(file))) return { status: "needs_setup", code: "own_tokens", components: trying };
    const left = trying.filter((item) => !verdict.loads[item.specifier].some((file) => failing.includes(file)));
    if (left.length === trying.length || left.length < FEWEST_COMPONENTS) return rejected(checks ? "does_not_build" : "does_not_check");
    trying = left;
  }
  return rejected("does_not_check");
}

/** The verdict on one commit. `status` is null when the trouble is ours or the network's. */
export async function examine(deps, { name, commit }, info, mayProbe = () => true) {
  const { index, boxes, scanner, surface } = deps;
  const trouble = (code) => (STOPS.has(code) || PASSES.has(code) ? { status: null, code } : rejected(code));

  const read = await index.manifest(name, commit);
  if (!read.ok) return trouble(read.code === "gone" ? "no_manifest" : read.code);
  const { ok, code, manifest } = judgeManifest(read.value);
  if (!ok) return rejected(code);
  if (manifest.range !== null && satisfies(manifest.range, info.version) !== true) return rejected("other_version");

  if (!mayProbe()) return trouble("budget");
  const packed = await index.snapshot(name, commit);
  if (!packed.ok) return trouble(packed.code);
  const opened = await boxes.open(packed.value);
  if (!opened.ok) return trouble(opened.code);
  const box = opened.value;
  try {
    const scanned = await scanner.scan(box.root, box.names.filter((file) => /\.tsx?$/.test(file)));
    if (!scanned.ok) return { status: null, code: scanned.code };
    const verdict = judgeSource({ manifest, files: scanned.value }, surface);
    const total = verdict.components.length + Object.keys(verdict.refused).length;
    if (verdict.components.length < FEWEST_COMPONENTS) return rejected(total < FEWEST_COMPONENTS ? "too_few" : "not_plain_ui");

    const plain = verdict.components.filter((item) => !item.setsTheme);
    const wholeLook = plain.length < FEWEST_COMPONENTS;
    const components = wholeLook ? verdict.components : plain;
    const tried = await tryOut(deps, { root: box.root, manifest, verdict, components }, info);
    if (!tried.components) return tried;
    const files = Object.fromEntries(["nsh.json", ...verdict.files].map((file) => [file, box.digest(file)]));
    return {
      status: wholeLook ? "needs_setup" : tried.status,
      code: wholeLook ? "whole_look" : tried.code,
      module: manifest.name,
      components: tried.components.map((item) => ({ name: item.name, specifier: item.specifier })),
      files,
    };
  } finally {
    box.close();
  }
}

/** As many as builds are kept: an app that stays on an older one goes on finding what was approved there. */
const MOST_EARLIER = 3;

/** What was approved of a library on the build this key stands for, or null. */
export const approvedOn = (record, key) => (key === null ? null : ([record?.approved, ...(record?.earlier ?? [])].find((item) => item?.key === key) ?? null));

/** What a verdict makes of the record. An approval ends only by another approval on the same build. */
export function recorded(record, row, { commit, key, day, verdict }) {
  const { status, code, module, components, files } = verdict;
  const latest = { commit, key, day, status, code };
  const facts = { id: row.id, name: row.name, stars: row.stars ?? 0, createdAt: row.createdAt ?? null, pushedAt: row.pushedAt ?? null };
  const kept = record?.approved ?? null;
  const earlier = [kept, ...(record?.earlier ?? [])].filter((item) => item && item.key !== key).slice(0, MOST_EARLIER);
  if (components) return { ...facts, latest, approved: { commit, key, setup: status === "usable" ? null : code, module, components, files }, earlier };
  return { ...facts, latest, approved: kept && kept.commit === commit && status === "rejected" ? { ...kept, failedKey: key } : kept, earlier: record?.earlier ?? [] };
}

const byStars = (a, b) => b.stars - a.stars || a.id - b.id;

/** What this day's look has to settle: commits known by name, and repositories to be read first. */
function agenda(deps, { rows, records, key, now }) {
  const { chosen } = deps;
  const known = new Map(records.map((record) => [record.id, record]));
  const pinned = new Set(chosen.map((item) => item.id));
  const settled = (id, commit) => {
    const { approved, latest } = known.get(id) ?? {};
    if (latest?.commit === commit && latest.key === key) return true;
    return approved?.commit === commit && (approved.key === key || approved.failedKey === key);
  };
  const alive = [...rows.values()].filter((row) => !row.fork && !row.archived && now - row.pushedAt < FRESH_MS && !pinned.has(row.id));
  const open = (row) => {
    const record = known.get(row.id);
    return !record || record.pushedAt !== row.pushedAt || record.latest.key !== key;
  };
  const ours = chosen.filter((item) => item.commit && !settled(item.id, item.commit));
  const again = records.filter((record) => !pinned.has(record.id) && record.approved && !settled(record.id, record.approved.commit));
  return {
    named: [
      // A chosen library is only ever read at its chosen commit.
      ...ours.map((item) => ({ row: rows.get(item.id) ?? item, commit: item.commit, chosen: true })),
      ...again.map((record) => ({ row: { ...record, name: rows.get(record.id)?.name ?? record.name }, commit: record.approved.commit })),
    ],
    unread: alive.filter(open).sort((a, b) => Boolean(known.get(b.id)?.approved) - Boolean(known.get(a.id)?.approved) || byStars(a, b)),
  };
}

/** Runs `work` over the items, a few at a time, until it returns false. */
async function eachOf(items, width, work) {
  let next = 0;
  let going = true;
  const lane = async () => {
    while (going && next < items.length) {
      const item = items[(next += 1) - 1];
      if ((await work(item)) === false) going = false;
    }
  };
  await Promise.all(Array.from({ length: width }, lane));
}

export function canDiscover({ scanner, probe }) {
  return scanner.capabilities().scan && probe.capabilities().probe;
}

async function lookAround(deps, job) {
  const { index, store, clock, lock, searches, probe, toolchains, updating } = deps;
  if (!canDiscover(deps)) return { code: "unsupported", done: true, news: [] };
  const found = await locateToolchain(toolchains);
  if (!found) return { code: "no_toolchain", news: [] };
  const { info } = found;
  const key = keyFor(info, probe.host());
  /** The verdicts still belong to this run and to the toolchain it began with. */
  const steady = async () => {
    if (!lock.owns(job)) return "superseded";
    const now = await locateToolchain(toolchains);
    return now && !updating() && keyFor(now.info, probe.host()) === key ? null : "toolchain_changed";
  };

  const rows = new Map();
  let trouble = null;
  let answered = 0;
  for (const words of searches) {
    const result = await index.search(words);
    if (!result.ok) {
      trouble = result.code;
      continue;
    }
    answered += 1;
    for (const row of result.value) rows.set(row.id, row);
  }
  if (answered === 0) return { code: trouble ?? "failed", news: [] };

  const news = [];
  const until = clock.now() + RUN_MS;
  const save = async (row, { commit, verdict, chosen = false }) => {
    const shaken = await steady();
    if (shaken) return shaken;
    const name = `module-${row.id}`;
    const record = store.read(name);
    store.write(name, recorded(record, row, { commit, key, day: clock.day(), verdict }));
    if (verdict.status === "usable" && !record?.approved && !chosen) news.push({ name: row.name, components: verdict.components.length });
    return null;
  };

  const { named, unread } = agenda(deps, { rows, records: readModules(store), key, now: clock.now() });
  // Most repositories are apps; their own manifest says so without spending the index's few calls.
  const libraries = [];
  let stopped = null;
  await eachOf(unread.slice(0, MOST_READ), READ_AT_ONCE, async (row) => {
    const read = await index.manifest(row.name, null);
    if (!read.ok && STOPS.has(read.code)) {
      stopped = read.code;
      return false;
    }
    if (!read.ok && PASSES.has(read.code)) return true;
    const judged = read.ok ? judgeManifest(read.value) : { ok: false, code: read.code === "gone" ? "no_manifest" : read.code };
    if (judged.ok) libraries.push(row);
    else stopped = await save(row, { commit: null, verdict: rejected(judged.code) });
    return stopped === null;
  });
  if (stopped) return { code: stopped, news };
  libraries.sort((a, b) => unread.indexOf(a) - unread.indexOf(b));

  let probed = 0;
  const mayProbe = () => (probed += 1) <= MOST_PROBED;
  for (const { row, commit: wanted, chosen } of [...named, ...libraries.map((row) => ({ row, commit: null }))]) {
    if (clock.now() > until) break;
    let commit = wanted;
    let verdict;
    if (!commit) {
      const head = await index.head(row.name);
      if (head.ok) commit = head.value;
      else if (STOPS.has(head.code)) return { code: head.code, news };
      else if (head.code !== "gone") continue;
      else verdict = rejected("gone");
    }
    const record = store.read(`module-${row.id}`);
    if (!verdict && record?.latest?.commit === commit && record.latest.key === key) {
      // Something was pushed, but not to the branch that counts.
      store.write(`module-${row.id}`, { ...record, name: row.name, pushedAt: row.pushedAt });
      continue;
    }
    verdict ??= await examine(deps, { name: row.name, commit }, info, mayProbe);
    if (verdict.status === null) {
      if (verdict.code === "budget") break;
      if (STOPS.has(verdict.code)) return { code: verdict.code, news };
      continue;
    }
    const shaken = await save(row, { commit, verdict, chosen });
    if (shaken) return { code: shaken, news };
  }
  return { code: "searched", done: true, news };
}

/** The background job. */
export async function runDiscovery(deps, { job, force }) {
  const { store, lock, clock, updating, log } = deps;
  if (switchedOff(store)) return { code: "off" };
  if (updating()) return { code: "update_running" };
  if (!lock.acquire(job)) return { code: "joined" };
  try {
    const prior = readDiscovery(store);
    const day = clock.day();
    if (!force && prior.doneOn === day) return { code: "already_done" };
    let result;
    try {
      result = await lookAround(deps, job);
    } catch (error) {
      log.write("discovery", String(error?.stack ?? error));
      result = { code: "failed", news: [] };
    }
    const { code, news, done = false } = result;
    if (!lock.owns(job)) return { code: "superseded" };
    const earlier = prior.newsOn === day ? prior.news : [];
    store.write(STATE, {
      sequence: prior.sequence + 1,
      code,
      news: [...earlier, ...news],
      newsOn: day,
      doneOn: done ? day : prior.doneOn,
      retryAt: done ? 0 : clock.now() + (RETRY_MS[code] ?? RETRY_DEFAULT_MS),
    });
    return { code };
  } finally {
    lock.release(job);
  }
}

/** Starts today's look in the background. Nobody waits for it. */
export function ensureDiscovery(deps, { job, force }) {
  const { store, lock, clock, processes, updating } = deps;
  const last = readDiscovery(store);
  const day = clock.day();
  const answer = (state) => ({ state, code: last.code, news: last.newsOn === day ? last.news : [] });
  if (switchedOff(store)) return { state: "off", code: null, news: [] };
  if (!store.writable()) return answer("unavailable");
  if (lock.holder()) return answer("running");
  if (!force && last.doneOn === day) return answer("current");
  if (updating()) return answer("postponed");
  const wait = last.retryAt - clock.now();
  if (!force && wait > 0 && wait <= RETRY_MS.rate_limited) return answer("postponed");
  processes.launch("discovery", { job, force, app: null });
  return answer("started");
}
