/**
 * Brings an app to a newer toolchain. Everything happens in copies; the app
 * itself is written to once, at the end, in one transaction that either
 * finishes, is taken back, or stops and says so.
 *
 * There are three copies: the `original`, which nothing is done to; the
 * `bench`, where everything is run and looked at and which nobody else is told
 * of; and the `work`, which an agent edits. What the agent has done is brought
 * to the bench each time, so nothing can change between being looked at, being
 * run and being written back. An agent may go on saving in its copy for as long
 * as it likes, so such a copy is never deleted when its time is over: it stays
 * for a week, and what was saved there too late is told.
 */
import { approvedOn, keyFor, readModules } from "./discovery.mjs";
import { keyOf as findingKey, lostTests, MOST_SHOWN, shown } from "./findings.mjs";
import { against, baselineFrom, blindTo, differing, hasTests, notesBetween, pickOld, problemsIn, rangeFor, refusedIn, reviewLock, sameEntry, seenFrom, strangePackages, strayDirectories, troubleIn, trustedBy } from "./mend.mjs";
import { accepts, changeRecord, FORMAT, readRecord } from "./record.mjs";
import { keptHere, locateToolchain } from "./update.mjs";
import { buildId, isRange, satisfies } from "./version.mjs";

const POLL_MS = 300;
const READY_MS = 10 * 60 * 1000;
export const TURN_MS = 30 * 60 * 1000;
const MOST_ROUNDS = 5;
const MOST_RESTARTS = 3;
/** How often the checks are run again because they changed files themselves. */
const MOST_SETTLING = 3;
const DAY = 24 * 60 * 60 * 1000;
const UNDO_MS = 7 * DAY;
const SWEEP_MS = 6 * 60 * 60 * 1000;
const STEPS = ["check", "test", "build"];

const turned = ({ name, before, after }) => ({ name, before: after, after: before });
const namesOf = (changes) => changes.map((change) => change.name);
/** Names for whoever asked, who thinks in terms of the app and not of the repository around it. */
const told = (ctx, names) => names.map((name) => seenFrom(ctx.inTop, name));
const degraded = (code, facts = {}) => ({ status: "degraded", code, ...facts });

function save(ctx, change) {
  ctx.still();
  changeRecord(ctx.deps.store, ctx.appKey, change.repair ? { ...change, repair: { ...change.repair, format: FORMAT, edition: ctx.deps.edition } } : change);
}
const facts = (ctx) => `mending-${ctx.appKey}`;
/** What a repair is measured by, kept beside it: written before the repair that needs it. */
function keep(ctx, known) {
  ctx.still();
  ctx.deps.store.write(facts(ctx), known);
}

async function drop(ctx, ...copies) {
  for (const copy of copies) if (copy) await ctx.deps.space.remove(typeof copy === "string" ? copy : copy.id);
}

/** The copies agents worked in and no longer do, with these: each one stays for a week, as somebody may still be saving there. */
function retired(ctx, ...copies) {
  const { clock, store } = ctx.deps;
  const now = clock.now();
  const kept = (readRecord(store, ctx.appKey)?.copies ?? []).filter((item) => item.until > now);
  const added = copies.filter((copy) => copy && !kept.some((item) => item.id === copy.id));
  return { copies: [...kept, ...added.map((copy) => ({ id: copy.id, until: now + UNDO_MS }))] };
}

/** The copies agents had before, with what was taken over from each, wherever the repair has that written down. */
function readBefore(ctx) {
  const { store } = ctx.deps;
  const { repair } = readRecord(store, ctx.appKey) ?? {};
  const kept = store.read(facts(ctx))?.read ?? [];
  const carried = repair?.carry?.read ?? [];
  // The newer one first: a start over writes down only what it takes along.
  const all = repair?.state === "restarting" ? [...carried, ...kept] : [...kept, ...carried];
  return all.filter((item, at) => all.findIndex((other) => other.copy.id === item.copy.id) === at);
}

/**
 * Ends a repair, whichever way it went: written down first, cleared away second.
 * `agents` are the copies agents worked in. Nobody reads them any more after
 * this, so they are looked at once more. What `change` says is asked for last:
 * nothing that takes long may come between seeing that the app is fine and
 * writing it down.
 */
async function close(ctx, change, { agents = [], own = [] } = {}) {
  await lookForLate(ctx, readBefore(ctx));
  // Before the app is looked at for the last time: whatever is saved after that is not the machine's.
  ctx.left = await ctx.deps.apps.written(ctx.root).catch(() => null);
  const last = await change();
  save(ctx, { repair: null, ...retired(ctx, ...agents), ...last });
  ctx.deps.store.remove(facts(ctx));
  await drop(ctx, ...own);
  return last;
}

/**
 * Copies that nothing refers to any more: left by a job that died, or past the
 * time to undo. A copy counts as wanted wherever a record names it, so that what
 * another version of this skill has written down is honoured without knowing how.
 */
async function sweep(ctx) {
  const { store, space, clock } = ctx.deps;
  const lapsed = (value) => typeof value?.until === "number" && value.until <= clock.now();
  const records = store.list("app-").map((name) => JSON.stringify(store.read(name), (_key, value) => (lapsed(value) ? null : value)) ?? "");
  for (const { id, at } of space.list()) if (clock.now() - at > SWEEP_MS && !records.some((text) => text.includes(`"${id}"`))) await space.remove(id);
}

/** Where what an agent did can be read, for whoever is told that the repair ended without it. */
const earlierOf = (copy) => (copy ? { earlier_copy: copy.app } : {});

const lateName = (appKey) => `late-${appKey}`;
/** What was saved in agents' copies after they were read, and nobody was told yet. */
export const lateIn = (store, appKey) => store.read(lateName(appKey)) ?? [];
/** Forgets what somebody has been told, and nothing that was added since. */
export function heardLate(store, appKey, heard) {
  const known = new Set(heard.map((item) => JSON.stringify(item)));
  const rest = lateIn(store, appKey).filter((item) => !known.has(JSON.stringify(item)));
  if (rest.length > 0) store.write(lateName(appKey), rest);
  else store.remove(lateName(appKey));
}

/**
 * Looks at the copies agents had before. `read` is what each of them held when
 * it was taken over, and is brought up to now: nothing is told twice. What was
 * saved since is on the disk before that is, so it is told even when this job
 * dies: it stays there until somebody has heard it.
 */
async function lookForLate(ctx, read) {
  const { space, store } = ctx.deps;
  const there = new Set(space.list().map(({ id }) => id));
  const all = new Map(lateIn(store, ctx.appKey).map((item) => [item.copy, item.files]));
  let found = false;
  for (const item of read.filter(({ copy }) => there.has(copy.id))) {
    const { copy, taken } = item;
    const now = await space.entries(copy.id);
    item.taken = now ?? taken;
    const names = now === null ? [] : told(ctx, namesOf(differing(taken, now)));
    if (now !== null && names.length === 0) continue;
    found = true;
    all.set(copy.app, [...new Set([...(all.get(copy.app) ?? []), ...names])].sort());
  }
  if (!found) return;
  ctx.still();
  store.write(lateName(ctx.appKey), [...all].map(([copy, files]) => ({ copy, files })));
}

/** Runs every step, or up to the one after which there is no going on. */
async function runAll(ctx, path, { app, tree = app }, { protect, still = async () => true } = {}) {
  const outcome = {};
  for (const step of STEPS) {
    let result;
    ctx.still();
    try {
      result = await ctx.deps.checks.run(path, app, step, { protect });
    } catch (error) {
      ctx.deps.log.write(`repair ${step}`, String(error?.stack ?? error));
      result = { ran: false, code: "broken", findings: [] };
    }
    // The same error must read the same in every copy.
    const plain = (item) => ({ ...item, text: item.text.replaceAll(`${tree}/`, "") });
    outcome[step] = { ...result, findings: result.findings.map(plain) };
    ctx.beat();
    if (!(await still())) break;
  }
  return outcome;
}

/**
 * Runs the app as it is, in a copy. Where the toolchain writes its lock anew on
 * the way, what is run after that is no longer the app: it stops there, and
 * there is no outcome.
 */
async function runAsIs(ctx, path, original) {
  const { apps, space } = ctx.deps;
  const copy = await space.clone(original.id);
  if (!copy.ok) return { outcome: null, code: copy.code, anew: false };
  try {
    const pins = await apps.pins(copy.value.app);
    let same = true;
    const still = async () => (same = (await apps.pins(copy.value.app)) === pins);
    const outcome = await runAll(ctx, path, copy.value, { protect: original.top, still });
    return { outcome: same ? outcome : null, code: null, anew: !same };
  } finally {
    await drop(ctx, copy.value);
  }
}

async function relock(ctx, at, { original, bench }) {
  ctx.still();
  const done = await ctx.deps.checks.relock(at.path, bench.app, { protect: original.top });
  ctx.beat();
  return done;
}

/** The files that say what an app is built from, as they lie there. */
const askingIn = (ctx, entries) => JSON.stringify(Object.entries(entries).filter(([name]) => ctx.deps.apps.asks(name)).sort(([a], [b]) => (a < b ? -1 : 1)));

/** Whoever worked on it may have changed which libraries it is built from: then they are locked anew, and otherwise never. */
async function relocked(ctx, { at, original, bench, asked }) {
  const seen = await ctx.deps.space.entries(bench.id);
  if (seen === null) return { trouble: "unreadable", problems: [] };
  if (askingIn(ctx, seen) === asked) return null;
  const done = await relock(ctx, at, { original, bench });
  if (done.ok) return null;
  return done.code === "failed" ? { trouble: null, problems: [against("libraries_unresolved", "nsh.lock", done.said ?? "the libraries could not be resolved")] } : { trouble: done.code, problems: [] };
}

/** The libraries the app itself names. What a library brings along was nobody's choice yet. */
const askedIn = async (ctx, original) => (await ctx.deps.apps.inspect(original.app)).dependencies;

/** Libraries nobody has agreed to: held against the lock the machine itself had made, and against the directories named before. */
async function strangeLibraries(ctx, { original, bench, lock, files, names }) {
  const { apps, space, store } = ctx.deps;
  const asked = await askedIn(ctx, original);
  const trusted = trustedBy({ ...ctx.deps, records: readModules(store) });
  const refused = reviewLock({ before: lock, after: await apps.lock(bench.app), asked, trusted });
  const stray = strayDirectories({ before: await space.references(original.id, names), after: await space.references(bench.id, names), files });
  const compiled = strangePackages({ before: await space.fetched(original.id, names), after: await space.fetched(bench.id, names), published: ctx.deps.published });
  return [
    ...compiled.map((item) => against("library_refused", seenFrom(original.inTop, item.name), `${item.package}: unknown`)),
    ...refused.map(({ name, code }) => against("library_refused", "nsh.lock", `${name}: ${code}`)),
    ...stray.map(({ name, place }) => against("library_refused", seenFrom(original.inTop, name), `${place ?? "a directory outside the repository"}: not_in_repository`)),
  ];
}

const movedFile = (file) => ({ step: "rules", rule: "changed_meanwhile", severity: "error", file, line: null, text: "changed while it was being checked" });

const isLink = (entry) => entry !== null && typeof entry.mode !== "number";
/** Whether a link was made, changed or taken away. What it leads to is not on the bench, so there is nothing to learn from running it. */
const linksChanged = (changes) => changes.some(({ before, after }) => isLink(before) || isLink(after));

/** Locks the libraries of what an agent has done, but nothing is launched where a link has changed. `there` is what it did, links included. */
const resolvedAnew = async (ctx, { there, ...given }) => (linksChanged(differing(ctx.deps.space.original(given.original.id), there)) ? null : relocked(ctx, given));

const TESTS_UNSEEN = { step: "test", rule: "tests_not_found", severity: "error", file: null, line: null, text: "the app has tests and none were found" };
/** Whether the app has files with tests, and a run has found none in them. Those of other apps in the repository are not meant. */
function testsUnseen(ctx, original, { test }) {
  const own = Object.keys(ctx.deps.space.original(original.id)).filter((name) => original.inTop === "" || name.startsWith(`${original.inTop}/`));
  return test?.code === "no_tests" && hasTests(own);
}

/** One look at what lies on the bench; `again` when the checks changed files there themselves. */
async function lookOnce(ctx, { at, original, bench, baseline, lock, links, last }) {
  const { space, apps } = ctx.deps;
  const first = space.original(original.id);
  const seen = await space.entries(bench.id);
  if (seen === null) return { trouble: "unreadable", problems: [] };
  const changes = differing(first, { ...seen, ...links });
  const names = namesOf(changes);
  // Nothing is run that is built from a library nobody has looked at.
  const strange = await strangeLibraries(ctx, { original, bench, lock, files: seen, names });
  if (strange.length > 0) return { trouble: null, problems: strange };
  const refused = refusedIn(changes, await space.texts(original.id, names), await space.texts(bench.id, names));
  const problems = refused.map((item) => ({ ...item, file: seenFrom(original.inTop, item.file) }));
  if (linksChanged(changes)) return { trouble: null, problems };
  let bundle = null;
  if (changes.length > 0 && problems.length === 0) {
    const set = await space.bundle({ original: original.id, work: bench.id, changes });
    if (!set.ok) return { trouble: set.code, problems: [] };
    bundle = set.value;
  }
  // A lock the toolchain wrote itself in the meantime has to be looked at before anything else is run.
  const pins = await apps.pins(bench.app);
  let locked = true;
  const still = async () => (locked = (await apps.pins(bench.app)) === pins);
  const outcome = await runAll(ctx, at.path, bench, { protect: original.top, still });
  const later = await space.entries(bench.id);
  if (later === null) {
    await drop(ctx, bundle);
    return { trouble: "unreadable", problems: [] };
  }
  const made = namesOf(differing(seen, later));
  if (!last && (made.length > 0 || !locked)) {
    await drop(ctx, bundle);
    return { again: true };
  }
  problems.push(...told(ctx, made).map(movedFile));
  if (!locked) {
    await drop(ctx, bundle);
    return { trouble: null, problems: problems.length > 0 ? problems : [movedFile("nsh.lock")] };
  }
  const judged = problemsIn(outcome, baseline);
  problems.push(...judged.problems);
  if (testsUnseen(ctx, original, outcome) && blindTo(baseline, ["test"]).length > 0) problems.push(TESTS_UNSEEN);
  const trouble = problems.length === 0 ? troubleIn(outcome) : null;
  if (trouble || problems.length > 0) {
    await drop(ctx, bundle);
    bundle = null;
  }
  return { trouble, problems, changes, bundle, earlier: judged.earlier, known: judged.known, tests: judged.tests };
}

/**
 * Runs the checks on what lies on the bench, and sets that very state aside to
 * be written back. Files the toolchain makes on its way, a lock for instance,
 * belong to it: they are looked at like all others, and everything is run again.
 */
async function evaluate(ctx, { links = {}, ...given }) {
  for (let turn = 1; ; turn += 1) {
    const looked = await lookOnce(ctx, { ...given, links, last: turn === MOST_SETTLING });
    if (!looked.again) return { bundle: null, ...looked };
  }
}

/**
 * The same for what an agent has done in its copy, as that is right now. What
 * it changes after that counts as a problem. `asked` is what the libraries were
 * last locked for.
 */
async function evaluateWork(ctx, { work, bench, original, asked, ...given }) {
  const { space } = ctx.deps;
  const taken = await space.mirror(work.id, bench.id);
  if (!taken.ok) return { trouble: taken.code, problems: [], bundle: null, asked };
  const first = space.original(original.id);
  // A link is not made on the bench, and that there was one is said all the same.
  const links = Object.fromEntries(Object.entries(taken.value).filter(([name, entry]) => isLink(entry) && !sameEntry(first[name] ?? null, entry)));
  const unresolved = await resolvedAnew(ctx, { ...given, original, bench, asked, there: taken.value });
  const looked = unresolved ? { bundle: null, ...unresolved } : await evaluate(ctx, { ...given, original, bench, links });
  const [later, here] = [await space.entries(work.id), await space.entries(bench.id)];
  if (later === null || here === null) {
    await drop(ctx, looked.bundle);
    return { trouble: "unreadable", problems: [], bundle: null, asked };
  }
  const since = namesOf(differing(taken.value, later));
  if (since.length > 0) {
    await drop(ctx, looked.bundle);
    return { ...looked, problems: [...told(ctx, since).map(movedFile), ...looked.problems], bundle: null, asked };
  }
  if (!looked.changes) return { ...looked, asked };
  // What the toolchain made there belongs into the agent's copy too, unless it was refused.
  const made = differing(taken.value, here).filter(({ after }) => after !== null && !isLink(after));
  const left = await space.carry(bench.id, work.id, namesOf(made), taken.value);
  const known = { asked: askingIn(ctx, here), read: [{ copy: work, taken: here }] };
  if (left.length === 0) return { ...looked, ...known };
  await drop(ctx, looked.bundle);
  return { ...looked, ...known, problems: [...told(ctx, left).map(movedFile), ...looked.problems], bundle: null };
}

/** The app stays as it is, on the build it does work with; without one that is said instead. */
async function giveUp(ctx, at, { code, original = null, own = [], agents = [], baseline = null, detail = {} }) {
  const { apps, clock } = ctx.deps;
  let works = baseline?.builds ?? false;
  let tried = true;
  if (at.old && !baseline) {
    const ran = original && (await runAsIs(ctx, at.old.path, original));
    // Without a copy to try it in, the app's own word is taken for it: it was clean there, or says that it is made for it.
    tried = Boolean(ran?.outcome || ran?.anew);
    works = ran?.outcome ? baselineFrom(ran.outcome).builds : !tried;
  }
  // It speaks of the app as it was copied, and not of what somebody has made of it since.
  const verdict = { failedOn: at.build, pins: at.pins ?? (await apps.pins(ctx.root)), day: clock.day(), code };
  await close(
    ctx,
    async () => {
      // Whoever has raised the version in the meantime does not want the old one any more.
      works = works && accepts((await apps.inspect(ctx.root)).range, at.old.version);
      return { fallback: works ? { ...verdict, id: at.old.id, path: at.old.path, version: at.old.version } : null, unfit: works ? null : verdict };
    },
    { agents, own: [original, ...own] },
  );
  return degraded(works ? "fallback" : "unfit", { reason: code, toolchain: { path: works ? at.old.path : at.path }, ...(!tried && { tried }), ...earlierOf(agents.find(Boolean)), ...detail });
}

/** The app works on this toolchain: that is remembered, and nothing of it was touched. */
async function unneeded(ctx, at, original, judged, carry) {
  await close(ctx, () => ({ fallback: null, unfit: null, clean: { build: at.build, version: at.version, known: judged.known, tests: judged.tests } }), { agents: [carry?.work], own: [original] });
  return { status: "ok", code: "unneeded", earlier: judged.earlier, toolchain: { path: at.path }, ...earlierOf(carry?.work) };
}

async function notesFor(ctx, at, work) {
  const releases = await ctx.deps.notes.releases();
  if (!releases.ok) return null;
  const clean = readRecord(ctx.deps.store, ctx.appKey)?.clean;
  const text = notesBetween(releases.value, { from: at.old?.version ?? clean?.version ?? null, range: at.range, to: at.version });
  return text === "" ? null : ctx.deps.space.note(work.id, "upgrade-notes.md", text);
}

/** Leaves a copy to an agent, under a turn of its own. The bench stays with the machine, and its place is not told. */
async function handOver(ctx, at, { original, bench, base, lock, asked, read = [], baseline, problems, rounds, stale, restarts, notes, carry = null, code = "edit", detail = {}, ...progress }) {
  const { clock, keyOf, space } = ctx.deps;
  let { work } = progress;
  if (!work) {
    const cloned = await space.clone(bench.id);
    if (!cloned.ok) return giveUp(ctx, at, { code: cloned.code, original, own: [bench], agents: [carry?.work], baseline });
    work = cloned.value;
  }
  const seen = keyOf(JSON.stringify(problems.map(findingKey).sort()));
  const written = notes === undefined ? await notesFor(ctx, at, work) : notes;
  const others = read.filter(({ copy }) => copy.id !== work.id);
  await lookForLate(ctx, others);
  keep(ctx, { base, lock, asked, baseline, read: others });
  const { path, build, version, range, old, pins } = at;
  save(ctx, { ...retired(ctx, carry?.work), repair: { state: "editing", turn: ctx.job, at: clock.now(), path, build, version, range, old, pins, original, bench, work, rounds, stale, restarts, seen, notes: written } });
  const groups = shown(problems);
  return degraded(code, {
    turn: ctx.job,
    work: work.app,
    problems: groups.slice(0, MOST_SHOWN),
    more: Math.max(0, groups.length - MOST_SHOWN),
    notes: written,
    compared: baseline !== null,
    uncompared: blindTo(baseline, STEPS),
    rounds_left: MOST_ROUNDS - rounds,
    toolchain: { path },
    ...detail,
  });
}

/** Libraries of the app that passed the gate at another commit on this very toolchain. */
async function passedLibraries(ctx, app) {
  const { apps, store, chosen, host } = ctx.deps;
  const { packages } = await apps.lock(app);
  const key = keyFor(ctx.info, host());
  const checked = readModules(store).filter((record) => approvedOn(record, key)).map((record) => [record.name.toLowerCase(), approvedOn(record, key).commit]);
  const known = new Map([...chosen.filter((item) => item.commit).map((item) => [item.name.toLowerCase(), item.commit]), ...checked]);
  return (await apps.sourced(app)).flatMap(({ name, repository }) => {
    const commit = known.get(repository.toLowerCase());
    return commit && packages.find((item) => item.name === name)?.commit !== commit ? [{ name, commit }] : [];
  });
}

/** One way to do the machine's part, on a bench of its own: the version, the libraries, then what an agent had already done. */
async function attempt(ctx, at, { original, dependencies, baseline, carry, pins }) {
  const { space, apps, store } = ctx.deps;
  const cloned = await space.clone(original.id);
  if (!cloned.ok) return { bench: null, wrong: { code: cloned.code } };
  const bench = cloned.value;
  if (at.range !== null && !satisfies(at.range, at.version)) await apps.raise(bench.app, rangeFor(at.version));
  for (const { name, commit } of pins) await apps.pin(bench.app, name, commit);
  if (dependencies.length > 0 || at.native) {
    const before = await apps.lock(bench.app);
    const done = await relock(ctx, at, { original, bench });
    if (!done.ok) return { bench, wrong: { code: done.code === "failed" ? "update_failed" : done.code, detail: { said: done.said } } };
    const trusted = trustedBy({ ...ctx.deps, records: readModules(store) });
    const refused = reviewLock({ before, after: await apps.lock(bench.app), asked: dependencies, trusted });
    if (refused.length > 0) return { bench, wrong: { code: "lock_refused", detail: { packages: refused } } };
  }
  const base = await space.entries(bench.id);
  const lock = await apps.lock(bench.app);
  const done = carry && (await space.entries(carry.work.id));
  if (base === null || (carry && done === null)) return { bench, wrong: { code: "unreadable" } };
  const known = { bench, base, lock, asked: askingIn(ctx, base), overlapping: [], read: [] };
  let links = {};
  if (carry) {
    const changed = differing(carry.base, done);
    const edited = changed.filter((item) => item.after !== null && !isLink(item.after));
    const free = (item) => sameEntry(base[item.name] ?? null, item.before);
    const left = await space.carry(carry.work.id, bench.id, namesOf(edited.filter(free)));
    known.overlapping = [...namesOf(edited.filter((item) => !free(item))), ...left];
    known.read = [...(carry.read ?? []), { copy: carry.work, taken: done }];
    // A link is not brought along, nor is it when something was taken away, and that there was such a thing is said.
    const first = space.original(original.id);
    links = Object.fromEntries(changed.filter(({ name, after }) => (after === null ? Object.hasOwn(first, name) : isLink(after))).map(({ name, after }) => [name, after]));
    const brought = await space.entries(bench.id);
    if (brought === null) return { bench, wrong: { code: "unreadable" } };
    const unresolved = await resolvedAnew(ctx, { at, original, bench, asked: known.asked, there: { ...brought, ...links } });
    if (unresolved) return { ...known, bundle: null, ...unresolved };
    const here = await space.entries(bench.id);
    if (here === null) return { bench, wrong: { code: "unreadable" } };
    known.asked = askingIn(ctx, here);
  }
  const looked = await evaluate(ctx, { at, original, bench, baseline, lock, links });
  // With what the toolchain wrote there itself.
  const here = looked.changes ? await space.entries(bench.id) : null;
  return { ...known, ...(here && { asked: askingIn(ctx, here) }), ...looked };
}

const better = (a, b) => !a.wrong && !a.trouble && (b.wrong || b.trouble || a.problems.length < b.problems.length);

/** Whether the app, what is installed for it and the toolchain are still those the copy was made of and judged with. */
async function unchanged(ctx, at, original) {
  const { space, toolchains } = ctx.deps;
  const now = await locateToolchain(toolchains);
  if (!now || buildId(now.info) !== at.build) return false;
  if (!(await space.installed(original.id))) return false;
  // Last of all, as this is what people save into.
  const live = await space.live(original.id);
  return live !== null && differing(space.original(original.id), live).length === 0;
}

/**
 * The whole of the machine's part, from the app as it is now. `carry` is the
 * copy an agent worked in before a start over, and what that began as. It is
 * kept until all of it is in another copy or in the app.
 */
async function begin(ctx, { carry = null, rounds = 0, restarts = 0 } = {}, { stop = false } = {}) {
  const { deps, root } = ctx;
  const { space, apps, store, toolchains } = deps;
  const agents = [carry?.work];
  if (carry) ctx.inTop = carry.work.inTop;
  const cannot = async (code) => {
    if (stop) await close(ctx, () => ({}), { agents });
    return degraded(code, earlierOf(carry?.work));
  };
  const found = await locateToolchain(toolchains);
  if (!found) return cannot("no_toolchain");
  const app = await apps.inspect(root);
  if (app.kind !== "app" || app.rangeInvalid || (app.range !== null && !isRange(app.range))) return cannot("fix_manifest");
  ctx.info = found.info;
  const build = buildId(found.info);
  const { clean } = readRecord(store, ctx.appKey) ?? {};
  const old = pickOld({ kept: keptHere(store, found.adapter), build, range: app.range, clean });
  const at = { path: found.info.path, version: found.info.version, build, range: app.range, native: app.native, old: old && { id: old.id, path: old.path, version: old.version }, pins: await apps.pins(root) };
  await sweep(ctx);
  if (stop) return giveUp(ctx, at, { code: "given_up", agents });
  const staged = await space.stage(root);
  if (!staged.ok) return giveUp(ctx, at, { code: staged.code, agents });
  const original = staged.value;
  ctx.inTop = original.inTop;
  const dependencies = await askedIn(ctx, original);
  let baseline = null;
  const oldRun = async () => {
    const outcome = at.old && (await runAsIs(ctx, at.old.path, original)).outcome;
    return outcome ? baselineFrom(outcome) : null;
  };

  // Also after a start over: the person may have put it right, or a newer toolchain may have.
  const asIs = app.range === null || satisfies(app.range, at.version) ? await runAsIs(ctx, at.path, original) : null;
  if (asIs?.code) return giveUp(ctx, at, { code: asIs.code, original, agents });
  if (asIs?.outcome) {
    const { outcome } = asIs;
    const trouble = troubleIn(outcome);
    let judged = trouble ? null : problemsIn(outcome, null);
    // Without an error, but also without a test that was there: only the old build can say who lost it.
    const unseen = testsUnseen(ctx, original, outcome);
    const quiet = judged !== null && (unseen || lostTests(clean?.tests ?? [], outcome.test).length > 0);
    if (judged?.problems.length !== 0 || quiet) {
      baseline = await oldRun();
      if (trouble) return giveUp(ctx, at, { code: trouble, original, agents, baseline });
      // Without the old build, what was wrong with the app when it was last fine is the next best thing.
      // A single test that is gone may have been taken out by the person since; all of them at once were not.
      judged = problemsIn(outcome, baseline ?? { findings: clean?.known ?? {}, reached: STEPS, passed: unseen ? (clean?.tests ?? []) : [] });
      // It was never fine here, and no older build can say that there was nothing to run.
      if (unseen && !clean && blindTo(baseline, ["test"]).length > 0) judged.problems.push(TESTS_UNSEEN);
    }
    if (judged.problems.length === 0) {
      if (await unchanged(ctx, at, original)) return unneeded(ctx, at, original, judged, carry);
      if (restarts < MOST_RESTARTS) return again(ctx, { original, carry, rounds, restarts });
    }
  } else baseline = await oldRun();

  let best = await attempt(ctx, at, { original, dependencies, baseline, carry, pins: [] });
  if (best.wrong || best.trouble || best.problems.length > 0) {
    const pins = await passedLibraries(ctx, original.app);
    if (pins.length > 0) {
      const other = await attempt(ctx, at, { original, dependencies, baseline, carry, pins });
      const winner = better(other, best) ? other : best;
      const loser = winner === other ? best : other;
      await drop(ctx, loser.bench, loser.bundle);
      best = winner;
    }
  }
  const trouble = best.wrong ?? (best.trouble ? { code: best.trouble } : null);
  if (trouble) return giveUp(ctx, at, { ...trouble, original, own: [best.bench, best.bundle], agents, baseline });
  const { bench, base, lock, asked, read } = best;
  const progress = { original, bench, work: null, base, lock, asked, read, baseline, rounds, stale: 0, restarts, carry };
  if (best.overlapping.length > 0) {
    await drop(ctx, best.bundle);
    const both = told(ctx, best.overlapping).map((file) => ({ step: "rules", rule: "edited_by_both", severity: "error", file, line: null, text: "changed in the app while it was being changed here; the earlier copy has the version made here" }));
    // The agent takes its own work from there.
    return handOver(ctx, at, { ...progress, problems: [...both, ...best.problems], detail: earlierOf(carry.work) });
  }
  if (best.problems.length > 0) return handOver(ctx, at, { ...progress, problems: best.problems, detail: earlierOf(carry?.work) });
  return bringBack(ctx, at, { ...progress, ...best });
}

/** Files that other apps of the repository build from as well. */
async function sharedAmong(ctx, original, changes) {
  const outside = namesOf(changes).filter((name) => original.inTop !== "" && !name.startsWith(`${original.inTop}/`));
  if (outside.length === 0) return [];
  const { apps, space } = ctx.deps;
  const manifests = Object.keys(space.original(original.id)).filter(apps.isManifest);
  const texts = await space.texts(original.id, manifests);
  return manifests.filter((name) => !apps.isLibrary(texts.get(name))).length > 1 ? outside : [];
}

async function whileApplying(ctx, work) {
  const { clock, lockFor } = ctx.deps;
  const lock = lockFor("apply", { expires: false });
  const until = clock.now() + READY_MS;
  while (!lock.acquire(ctx.job)) {
    if (clock.now() >= until) return { busy: true };
    await clock.sleep(POLL_MS);
  }
  try {
    return await work(lock);
  } finally {
    lock.release(ctx.job);
  }
}

/** Writes the checked files into the app, if the app and the toolchain are still what they were. */
async function bringBack(ctx, at, progress) {
  const { original, bench, work, base, lock: agreed, asked, read, baseline, bundle, changes, rounds, restarts, known, tests, earlier, carry = null } = progress;
  const shared = await sharedAmong(ctx, original, changes);
  if (shared.length > 0) return giveUp(ctx, at, { code: "shared_files", original, own: [bench, bundle], agents: [work, carry?.work], baseline, detail: { files: told(ctx, shared) } });
  const result = await whileApplying(ctx, async (lock) => {
    if (!(await unchanged(ctx, at, original))) return { again: true };
    keep(ctx, { base, lock: agreed, asked, read, baseline });
    const { path, build, version, range, old } = at;
    const repair = { state: "applying", direction: "apply", bundle, changes, path, build, version, range, old: baseline?.builds ? old : null, original, bench, work, carry, rounds, restarts, known, tests, earlier, compared: baseline !== null, uncompared: blindTo(baseline, STEPS), inTop: ctx.inTop };
    save(ctx, { repair });
    return carryOut(ctx, repair, { lock, resumed: false });
  });
  if (!result.busy && !result.again) return result;
  if (result.again && restarts < MOST_RESTARTS) return again(ctx, progress);
  await drop(ctx, bundle);
  // Counted anew, so that the next call starts from the app as it is by then.
  return handOver(ctx, at, { ...progress, problems: [], stale: 0, restarts: 0, code: result.busy ? "busy" : "keeps_changing" });
}

/** From the start, with the app as it is now and what an agent has done so far, wherever that is. */
async function again(ctx, { original, bench = null, work = null, base, read = [], bundle = null, carry = null, rounds, restarts }) {
  const next = { carry: work ? { work, base, read: read.filter(({ copy }) => copy.id !== work.id) } : carry, rounds, restarts: restarts + 1 };
  // Written down, so that what the agent has done is gone on with even when this job ends here.
  save(ctx, { repair: next.carry && { state: "restarting", turn: ctx.turn, ...next } });
  await drop(ctx, original, bench, bundle);
  return begin(ctx, next);
}

const agentsOf = (repair) => [repair.work, repair.carry?.work];

async function conflict(ctx, repair) {
  const { space } = ctx.deps;
  const files = [];
  for (const change of repair.changes) files.push({ file: seenFrom(ctx.inTop, change.name), state: await space.stateOf(repair.bundle, change), ...space.kept(repair.bundle, change) });
  save(ctx, { repair: { ...repair, state: "conflict", files } });
  return degraded("conflict", { files });
}

/** Goes over the files one by one. Said again after an interruption, it does only what is left. */
async function carryOut(ctx, repair, { lock, resumed }) {
  const { space } = ctx.deps;
  const list = repair.direction === "apply" ? repair.changes : repair.changes.map(turned).reverse();
  if (resumed) {
    for (const change of list) if ((await space.stateOf(repair.bundle, change)) === "other") return conflict(ctx, repair);
  }
  const written = [];
  for (const change of list) {
    if (!lock.owns(ctx.job)) throw new Error("the lock was lost");
    const done = await space.put(repair.bundle, change);
    if (done.ok) {
      written.push(change.name);
      continue;
    }
    if (done.code !== "moved") return degraded("apply_stopped", { reason: done.code, files: told(ctx, [change.name]), written: told(ctx, written) });
    if (repair.direction !== "apply" || resumed || done.aside) return conflict(ctx, repair);
    // The user saved this one just now. What was written goes back, and the repair starts from what they have.
    const back = { ...repair, direction: "back", changes: repair.changes.filter((item) => written.includes(item.name)) };
    save(ctx, { repair: back });
    return carryOut(ctx, back, { lock, resumed: false });
  }
  if (repair.direction === "back") return { again: true };
  return repair.direction === "undo" ? undone(ctx, repair) : repaired(ctx, repair);
}

/** Whether the app is what was checked, with the checked files in it, and is still built with the same things. */
async function asChecked(ctx, { original, changes, build }) {
  const { space, toolchains } = ctx.deps;
  const now = await locateToolchain(toolchains);
  if (!now || buildId(now.info) !== build || !space.list().some(({ id }) => id === original?.id)) return false;
  if (!(await space.installed(original.id))) return false;
  // Last of all, as this is what people save into.
  const live = await space.live(original.id);
  const wanted = { ...space.original(original.id), ...Object.fromEntries(changes.map(({ name, after }) => [name, after])) };
  return live !== null && differing(wanted, live).length === 0;
}

async function repaired(ctx, repair) {
  const { bundle, changes, old, build, version, known, tests, earlier, path } = repair;
  const { store, clock } = ctx.deps;
  const undo = changes.length > 0 ? { format: FORMAT, bundle, changes, old, path, build, inTop: ctx.inTop, until: clock.now() + UNDO_MS } : null;
  const { undo: before, clean: last } = readRecord(store, ctx.appKey) ?? {};
  // Fine on this build only once it was looked at as it is now: until then, a later session is told to repair it, on whichever build.
  const unsure = { build: null, version: null, known: {}, tests: [], ...last, unchecked: true };
  const { clean } = await close(
    ctx,
    // Days may lie between the checks and the last file, and somebody may have saved one that was written already.
    async () => ({ fallback: null, unfit: null, clean: (await asChecked(ctx, repair)) ? { build, version, known, tests } : unsure, undo }),
    { agents: agentsOf(repair), own: [repair.original, repair.bench, before?.bundle] },
  );
  if (clean.unchecked) return degraded("repaired_unchecked", { files: told(ctx, namesOf(changes)), toolchain: { path } });
  if (changes.length === 0) return { status: "ok", code: "unneeded", earlier, toolchain: { path } };
  return { status: "ok", code: "repaired", files: told(ctx, namesOf(changes)), compared: repair.compared, uncompared: repair.uncompared, earlier, toolchain: { path } };
}

/** The app is as it was before the repair, so it needs the build it was on before. */
async function undone(ctx, repair) {
  const { apps, clock, toolchains } = ctx.deps;
  // Another one may have come since the repair, and it is that one the app is kept from.
  const now = await locateToolchain(toolchains);
  const verdict = { failedOn: now ? buildId(now.info) : repair.build, pins: await apps.pins(ctx.root), day: clock.day(), code: "undone" };
  const agents = agentsOf(repair);
  const { fallback } = await close(
    ctx,
    async () => {
      const old = repair.old && now?.adapter.keeps(repair.old.path) && accepts((await apps.inspect(ctx.root)).range, repair.old.version) ? repair.old : null;
      return { fallback: old && { ...verdict, id: old.id, path: old.path, version: old.version }, unfit: old ? null : verdict, clean: null, undo: null };
    },
    { agents, own: [repair.original, repair.bench, repair.bundle] },
  );
  return { status: "ok", code: "undone", files: told(ctx, namesOf(repair.changes)), toolchain: { path: fallback?.path ?? now?.info.path ?? null }, ...earlierOf(agents.find(Boolean)) };
}

/** Goes on with a transaction that was interrupted, or turns it round. */
async function settleOpen(ctx, repair, action) {
  const { space, clock } = ctx.deps;
  ctx.inTop = repair.inTop;
  if (action === "settled") {
    const left = { bundle: repair.bundle, until: clock.now() + UNDO_MS };
    const agents = agentsOf(repair);
    await close(ctx, () => ({ clean: null, undo: null, left }), { agents, own: [repair.original, repair.bench] });
    return { status: "ok", code: "settled", ...earlierOf(agents.find(Boolean)) };
  }
  if (repair.state === "conflict") return degraded("conflict", { files: repair.files });
  if (action === "give_up") return degraded("apply_open");
  const result = await whileApplying(ctx, async (lock) => {
    let open = repair;
    if (action === "undo" && repair.direction === "apply") {
      // Turned round, one that was cut short would look like somebody else's.
      for (const change of repair.changes) {
        const done = await space.settle(repair.bundle, change);
        if (!done.ok) return degraded("apply_stopped", { reason: done.code, files: told(ctx, [change.name]), written: [] });
      }
      open = { ...repair, direction: "undo" };
      save(ctx, { repair: open });
    }
    return carryOut(ctx, open, { lock, resumed: true });
  });
  if (result.busy) return degraded("busy");
  if (!result.again) return result;
  // The files are back as they were, which is all an undo asks for.
  if (action === "undo") return undone(ctx, repair);
  const known = ctx.deps.store.read(facts(ctx));
  return again(ctx, { ...repair, base: known?.base ?? {}, read: known?.read });
}

async function undo(ctx) {
  const { space, store, clock } = ctx.deps;
  const last = readRecord(store, ctx.appKey)?.undo;
  if (!last || last.until <= clock.now()) return { status: "ok", code: "nothing_to_undo" };
  if (last.format !== FORMAT) return degraded("other_version");
  ctx.inTop = last.inTop;
  const result = await whileApplying(ctx, async (lock) => {
    const changed = [];
    for (const change of last.changes) if ((await space.stateOf(last.bundle, change)) !== "after") changed.push(change.name);
    if (changed.length > 0) return degraded("changed_since", { files: told(ctx, changed) });
    const repair = { state: "applying", direction: "undo", bundle: last.bundle, changes: last.changes, old: last.old, path: last.path, build: last.build, inTop: last.inTop, original: null, bench: null, work: null };
    save(ctx, { repair });
    return carryOut(ctx, repair, { lock, resumed: false });
  });
  return result.busy ? degraded("busy") : result;
}

/** The agent says it is done with its turn, or another one takes over. */
async function nextRound(ctx, repair, { action, over }) {
  const { deps } = ctx;
  const { space, store, toolchains, clock } = deps;
  const known = store.read(facts(ctx));
  const there = new Set(space.list().map((item) => item.id));
  if (!known || !there.has(repair.work?.id)) {
    save(ctx, { repair: null });
    return begin(ctx);
  }
  if (![repair.original, repair.bench].every((copy) => there.has(copy?.id))) return again(ctx, { ...repair, base: known.base, read: known.read });
  const { build, version, range, pins, original, restarts, notes } = repair;
  ctx.inTop = original.inTop;
  const { base, lock, asked, baseline } = known;
  let { work, bench } = repair;
  /** Copies that agents had before this one, with what was taken over from each. */
  const others = (known.read ?? []).filter(({ copy }) => copy.id !== work.id);
  const found = await locateToolchain(toolchains);
  // Where the programs lie is looked up anew: anybody may have written into what is remembered.
  const old = repair.old && found?.adapter.keeps(repair.old.path) ? repair.old : null;
  const at = { path: found?.info.path ?? null, build, version, range, old, pins, native: false };
  if (action === "give_up") return giveUp(ctx, at, { code: "given_up", original, own: [bench], agents: [work], baseline });
  if (!found) return degraded("no_toolchain");
  if (over) {
    // Whoever had it may still be typing: they keep their copy, and what they do there no longer counts.
    const mine = await space.clone(work.id);
    if (!mine.ok) return degraded(mine.code);
    const taken = await space.entries(mine.value.id);
    if (taken === null) {
      await drop(ctx, mine.value);
      return degraded("unreadable");
    }
    others.push({ copy: work, taken });
    work = mine.value;
  }
  if (over || repair.running) {
    // What the job before this one had started may still be running on its bench, where it cannot be told from a dead one.
    const fresh = await space.clone(original.id);
    if (!fresh.ok) {
      if (over) await drop(ctx, work);
      return degraded(fresh.code);
    }
    bench = fresh.value;
  }
  // Written down before the copy changes hands: whoever goes on after this job has to know of the old one.
  if (over) keep(ctx, { ...known, read: others });
  // From here on the turn before is over, also when this job ends here.
  save(ctx, { ...retired(ctx, over && repair.work), repair: { ...repair, ...(over && { turn: null }), work, bench, running: true } });
  const rounds = repair.rounds + (over ? 0 : 1);
  if (buildId(found.info) !== build) return again(ctx, { original, bench, work, base, read: others, rounds, restarts: restarts - 1 });
  const looked = await evaluateWork(ctx, { at, original, bench, work, baseline, lock, asked });
  const progress = { original, bench, work, base, lock, baseline, rounds, restarts, notes: over ? undefined : notes, ...looked, read: [...others, ...(looked.read ?? [])] };
  if (looked.trouble) {
    if (rounds >= MOST_ROUNDS) return giveUp(ctx, at, { code: looked.trouble, original, own: [bench, looked.bundle], agents: [work], baseline });
    // The machine stopped the checks, which is no reason to throw away what the agent has done.
    return handOver(ctx, at, { ...progress, stale: 0, code: "not_checked", detail: { reason: looked.trouble } });
  }
  if (looked.problems.length === 0) return bringBack(ctx, at, progress);
  const seen = deps.keyOf(JSON.stringify(looked.problems.map(findingKey).sort()));
  const stale = !over && seen === repair.seen ? repair.stale + 1 : 0;
  if (rounds >= MOST_ROUNDS || stale >= 2) {
    const problems = shown(looked.problems).slice(0, MOST_SHOWN);
    return giveUp(ctx, at, { code: "not_fixed", original, own: [bench], agents: [work], baseline, detail: { problems } });
  }
  return handOver(ctx, at, { ...progress, stale });
}

async function act(ctx, { action, turn, force }) {
  const { store, clock } = ctx.deps;
  const { repair } = readRecord(store, ctx.appKey) ?? {};
  if (!repair) {
    if (action === "undo") return undo(ctx);
    if (action !== "work") return { status: "ok", code: "nothing_open" };
    return turn === null ? begin(ctx) : degraded("turn_over");
  }
  // Its writer may have meant something else by the same words.
  if (repair.format !== FORMAT) return degraded("other_version");
  if (!["editing", "restarting"].includes(repair.state)) return settleOpen(ctx, repair, action);
  if (action === "undo" || action === "settled") return degraded("repair_open");
  // The turn was handed in and the job that had it is gone, so nobody is in the way of whoever asks.
  if (repair.state === "restarting") return turn !== null && turn !== repair.turn ? degraded("turn_over") : begin(ctx, repair, { stop: action === "give_up" });
  // This very job had come this far when it died, and nobody was told the turn.
  if (repair.turn === ctx.job) return nextRound(ctx, repair, { action, over: true });
  if (turn !== null && turn !== repair.turn) return degraded("turn_over");
  const over = turn === null;
  // Taken over by a job that then died: nobody was told a turn, so nobody has it.
  const free = force || repair.turn === null || clock.now() - repair.at >= TURN_MS;
  if (over && !free) return degraded("busy_elsewhere", { free_in_s: Math.ceil((repair.at + TURN_MS - clock.now()) / 1000) });
  return nextRound(ctx, repair, { action, over });
}

/** The background job. One at a time for each app, and never beside its checks. */
export async function runRepair(deps, { job, app: appKey }) {
  const { store, clock, leases, log, lockFor } = deps;
  const lock = lockFor(`repair-${appKey}`, { expires: false });
  const until = clock.now() + READY_MS;
  while (!lock.acquire(job)) {
    // The job before this one may only just have answered. This very job, started twice, is another matter.
    if (lock.holder() === job || clock.now() >= until) return { code: "joined" };
    await clock.sleep(POLL_MS);
  }
  const request = store.read(`repair-${appKey}`);
  if (request?.job !== job) {
    lock.release(job);
    return { code: "superseded" };
  }
  const checks = lockFor(`verify-${appKey}`, { expires: false });
  const lease = `repair-${appKey}`;
  /** After a long sleep somebody else may have taken over, where nobody can tell a process that slept from a dead one. */
  const still = () => {
    if (!lock.owns(job)) throw new Error("the lock was lost");
  };
  const beat = () => {
    still();
    lock.renew(job);
    checks.renew(job);
    leases.hold(lease, "turn", request.root);
  };
  const ctx = { deps, job, appKey, root: request.root, turn: request.asked.turn, inTop: "", still, beat, info: null, left: null };
  const finish = (result) => {
    const late = lateIn(store, appKey);
    if (lock.owns(job)) store.write(`answer-${appKey}`, { job, written: ctx.left, result: { ...result, ...(late.length > 0 && { saved_later: late }) } });
    return { code: result.code };
  };
  try {
    leases.hold(lease, "turn", request.root);
    while (deps.updating() || !checks.acquire(job)) {
      if (clock.now() >= until) return finish(degraded("busy"));
      await clock.sleep(POLL_MS);
    }
    return finish(await act(ctx, request.asked));
  } catch (error) {
    log.write("repair", String(error?.stack ?? error));
    return finish({ status: "failed", code: "internal_error" });
  } finally {
    // Between two turns the toolchain must stay what the copy was checked with.
    if (lock.owns(job) && !readRecord(store, appKey)?.repair) leases.release(lease, "turn");
    checks.release(job);
    lock.release(job);
  }
}
