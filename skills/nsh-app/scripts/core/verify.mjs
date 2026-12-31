/**
 * The one way an app is checked. Before the work it notes what is already
 * wrong; after it, only what is new counts.
 */
import { audit, readOwn, repeatable } from "./audit.mjs";
import { noted, sourceKeys, sourcesFor } from "./catalog.mjs";
import { designIn, stageLeft } from "./design.mjs";
import { keepAll, owe, owedBy, packed, switchedOffOwn } from "./components.mjs";
import { lostNote, noteName } from "./editions.mjs";
import { fitStep, NOT_MEASURED, roomOf, unseenBy } from "./fit.mjs";
import { counted, lostTests, MOST_SHOWN, newOnes, shown, shownTests } from "./findings.mjs";
import { FORGOTTEN_MS } from "./leases.mjs";
import { reviewLock, trustedBy } from "./mend.mjs";
import { readModules } from "./discovery.mjs";
import { changeRecord, readRecord, toolchainFor } from "./record.mjs";
import { settle, watch } from "./reminders.mjs";
import { searchLeft } from "./search.mjs";
import { appAt } from "./target.mjs";

const WAIT_MS = 100_000;
const POLL_MS = 300;
const UPDATE_WAIT_MS = 10 * 60 * 1000;
/** A job that was launched and has not taken its lock yet. */
const BOOT_MS = 10_000;
export const PHASES = ["before", "after"];
export const STEPS = ["check", "test", "build", "audit", "fit"];
/** Told of for themselves: a repair has nothing to do with either. */
const OURS = ["audit", "fit"];
/** An app that fails at one of these does not work, whoever has made it so and whenever. */
const WORKS = ["check", "test", "build"];
/** For whoever only wants to know how the screens stand. */
const LOOK = "look";
const MOST_LISTED = 100;
const MOST_REMINDED = 10;

/** What the catalog has for this app, or had when the work began, and whose app it is. */
async function knownFor(deps, app, note) {
  const { store, kit, groups, kinds, foundations, keyOf } = deps;
  const all = await sourcesFor(deps, { app });
  // What came in since is no reason to undo work that was right when it was begun.
  const sources = note?.sources ? noted(all, note.sources) : all;
  const owner = keyOf(app.id ?? app.root);
  return { sources, keys: sourceKeys(all), mine: all.own.filter((item) => item.owner === owner), packages: all.packages, owner, kit, groups, kinds, foundations, keeps: !switchedOffOwn(store) };
}

export async function auditStep(deps, root, { phase, note }) {
  const { apps, scanner, repeats, auditRules, sizing } = deps;
  if (!scanner.capabilities().look) return { ran: false, code: "unsupported", findings: [] };
  const app = await apps.inspect(root);
  const project = await apps.project(root);
  const read = await readOwn({ project, rules: auditRules, look: (names) => scanner.look(root, names) });
  if (!read.ok) return { ran: false, code: read.code, findings: [] };
  const found = repeats.capabilities().repeats ? await repeats.repeats(root, repeatable(read.value)) : { ok: false, code: "unsupported" };
  const known = { ...(await knownFor(deps, app, note)), outside: project.outside ?? [] };
  const since = note?.written ?? null;
  // Before the work it is only noted what there is: nothing of it has to be otherwise.
  const everything = phase === "before" ? { all: null, shared: {} } : since;
  const design = await designIn(apps, root);
  const { findings, written, items, instead } = audit({ project, facts: read.value, repeats: found.ok ? found.value : [], rules: auditRules, known, since: everything, room: roomOf(project.design, sizing.families), design, keyOf: deps.keyOf });
  const { tokens = [] } = project;
  // What is kept has to be what was looked at, so it is put together from that and not read once more.
  const portable = items.filter((item) => !item.trouble);
  const texts = new Map(portable.flatMap((item) => item.files.map(({ name }) => [name, read.value.get(name).text])));
  const bundles = new Map(portable.map((item) => [item.key, packed(deps, item, texts, tokens)]));
  const shared = Object.fromEntries(items.map(({ key }) => [key, bundles.get(key)?.content ?? null]));
  const reused = { app, items, texts, bundles, instead, sources: known.keys, keeps: known.keeps, owner: known.owner, written: { all: written, shared } };
  const all = findings.map(({ rule, file, line, detail, key }) => ({ rule, severity: "error", file, line, text: detail, key }));
  // Interface that nothing in the app leads to: nobody has looked at it.
  const apart = project.files.filter((file) => file.endsWith(".tsx") && !read.value.has(file));
  // Nobody knows what is wrong in a file that was not read, nor in those only it leads to.
  if (all.some(({ rule }) => rule === "unread_file")) return { ran: false, code: "unread_file", findings: all, apart };
  // What it did find is said, and that part of it could not be looked for.
  return { ran: found.ok, code: found.ok ? null : `repeats_${found.code}`, findings: all, reused, apart };
}

/** Runs the steps on the app as it lies there. The audit goes beside the toolchain's own steps, which take turns. */
async function runSteps(deps, { job, root, path, only, phase, note, onChild, beat }) {
  const wanted = (step) => only === null || only === step;
  const outcome = {};
  const guarded = async (step, work) => {
    beat();
    try {
      return await work();
    } catch (error) {
      deps.log.write(step, String(error?.stack ?? error));
      return { ran: false, code: "failed", findings: [] };
    }
  };
  const toolchain = async () => {
    for (const step of ["check", "test", "build"]) if (wanted(step)) outcome[step] = await guarded(step, () => deps.checks.run(path, root, step, { onChild }));
    if (wanted("fit")) outcome.fit = await guarded("fit", () => fitStep(deps, { job, path, root, untouched: phase === LOOK, before: note ? (note.view ?? []) : null, onChild }));
  };
  const reading = async () => {
    if (wanted("audit")) outcome.audit = await guarded("audit", () => auditStep(deps, root, { phase, note }));
  };
  await Promise.all([toolchain(), reading()]);
  return outcome;
}

const passed = ([step, { ran, code }]) => ran || (step === "fit" ? NOT_MEASURED : ["no_tests"]).includes(code);
/** Whether anything can be held against what this step found: of screens that nobody measured nothing is known. */
const counts = ([step, outcome]) => (step === "fit" ? outcome.ran : passed([step, outcome]));

/** What is wrong, and what is only worth a thought: that says nothing against the app, whatever comes of it. */
const weighed = (findings) => [findings.filter(({ severity }) => severity !== "reminder"), findings.filter(({ severity }) => severity === "reminder")];

function considered(reminders) {
  const groups = shown(reminders);
  return groups.length === 0 ? {} : { consider: { found: groups.slice(0, MOST_REMINDED), more: Math.max(0, groups.length - MOST_REMINDED) } };
}

function fixesFor({ auditRules, sizing }, findings) {
  const known = { ...auditRules.fixes, ...sizing.fixes };
  const rules = new Set(findings.filter(({ step }) => OURS.includes(step)).map(({ rule }) => rule));
  return Object.fromEntries([...rules].map((rule) => [rule, known[rule]]));
}

function summary(deps, { outcome, findings, fresh, compared }) {
  const steps = Object.fromEntries(Object.entries(outcome).map(([step, { ran, code }]) => [step, code ?? (ran ? "done" : "failed")]));
  const [[wrong], [news, reminders]] = [weighed(findings), weighed(fresh)];
  const groups = shown(news);
  return {
    steps,
    compared,
    new: groups.slice(0, MOST_SHOWN),
    more: Math.max(0, groups.length - MOST_SHOWN),
    earlier: wrong.length - news.length,
    ...considered(reminders),
    fixes: fixesFor(deps, fresh),
    ...(outcome.fit?.seen && { fit: outcome.fit.seen }),
  };
}

/** Whether a repair of this app is under way: what is found now would be found in the middle of it. */
export function beingRepaired(deps, appKey) {
  return Boolean(readRecord(deps.store, appKey)?.repair) || deps.lockFor(`repair-${appKey}`, { expires: false }).holder() !== null;
}

/** Libraries that came into the lock during the work and that nobody has looked at. */
function uncheckedIn(deps, lock, before) {
  const trusted = trustedBy({ ...deps, records: readModules(deps.store) });
  return reviewLock({ before, after: lock, asked: [], trusted }).map((item) => item.name);
}

/**
 * What was already wrong when a piece of work began. Each piece has a note of
 * its own: what one session has put right must not count as an old mistake when
 * another one makes it again.
 */
function notesOf({ store, leases, edition }, appKey, build) {
  const prefix = noteName(appKey, "");
  const all = store.list(prefix).map((name) => ({ work: name.slice(prefix.length), note: store.read(name) }));
  // Another toolchain, or another version of this skill, may look for other things.
  return all.filter(({ note }) => note?.build === build && note.edition === edition).map((item) => ({ ...item, open: leases.open(appKey, item.work) }));
}

/** A note without what another one, that looked at the same steps, did not find, and with all that either had in view. Where one of them could not see a thing it is as the other says. */
function knownToBoth(note, other) {
  const known = (key) => {
    const [step, rule, , what] = JSON.parse(key);
    const [own, theirs] = [note, other].map(({ findings }) => findings[key] ?? 0);
    const [blind, blindToo] = [note, other].map(({ steps, view }) => !steps.includes(step) || unseenBy(view ?? [], rule, what));
    return blindToo ? own : blind && note.steps.includes(step) ? theirs : Math.min(own, theirs);
  };
  const findings = [...new Set([note, other].flatMap((one) => Object.keys(one.findings)))].map((key) => [key, known(key)]);
  return { ...note, findings: Object.fromEntries(findings.filter(([, count]) => count > 0)), view: [...new Set([...(note.view ?? []), ...(other.view ?? [])])], written: writtenInBoth(note.written, other.written), sources: note.sources && other.sources ? note.sources.filter((key) => other.sources.includes(key)) : undefined };
}

/** The components both have seen; one that was another in each counts as changed, whichever it is held against. */
function writtenInBoth(one, other) {
  if (!one || !other) return undefined;
  const both = Object.entries(one.shared).filter(([key]) => key in other.shared);
  return { all: one.all.filter((key) => other.all.includes(key)), shared: Object.fromEntries(both.map(([key, content]) => [key, content === other.shared[key] ? content : null])) };
}

/**
 * What a piece of work is held against whose own note may be any of these.
 * Nothing is excused that one of them did not find, or could not look for, a
 * test that any of them saw pass and what any of them had in view have to be
 * there, and a library is an old one only if they all had it from where it is.
 */
function common(notes) {
  if (notes.length === 0) return null;
  const [oldest] = [...notes].sort((a, b) => a.at - b.at);
  const steps = oldest.steps.filter((step) => notes.every((note) => note.steps.includes(step)));
  const findings = Object.fromEntries(Object.entries(oldest.findings).filter(([key]) => steps.includes(JSON.parse(key)[0])));
  const tests = new Map(notes.flatMap((note) => note.tests ?? []).map((item) => [`${item.file}\n${item.name}`, item]));
  const packages = oldest.lock.packages.filter(({ name, origin }) => notes.every(({ lock }) => lock.packages.some((item) => item.name === name && item.origin === origin)));
  return { ...notes.reduce(knownToBoth, { ...oldest, steps, findings }), tests: [...tests.values()], lock: { ...oldest.lock, packages } };
}

/**
 * The note a piece of work is measured by: its own, or without one, as when its
 * lease was not passed on, what is certain whichever of those there are is it.
 */
function noteFor(deps, appKey, work, build) {
  const all = notesOf(deps, appKey, build);
  return all.find((item) => item.work === work)?.note ?? common(all.map(({ note }) => note));
}

function remember({ store, leases, clock }, appKey, work, note) {
  const prefix = noteName(appKey, "");
  for (const name of store.list(prefix)) {
    const old = clock.now() - (store.read(name)?.at ?? 0) > FORGOTTEN_MS;
    if (old && !leases.open(appKey, name.slice(prefix.length))) store.remove(name);
  }
  store.write(noteName(appKey, work), note);
}

/** Two pieces of work with the same note can be told the same. */
const measureOf = ({ keyOf }, note) => (note === null ? null : keyOf(JSON.stringify([note.findings, note.steps, note.tests, note.view, note.lock, note.written, note.sources])));

/** The shared components that a piece of work has brought or changed, and those that are still owed from an earlier one. */
function toKeep({ store }, appKey, { items, bundles, keeps }, note) {
  if (!keeps) return [];
  const owed = owedBy(store, appKey);
  return items.flatMap((item) => {
    const bundle = bundles.get(item.key);
    if (item.skip || !bundle) return [];
    const before = note?.written?.shared;
    const fresh = Object.hasOwn(owed, item.key) ? owed[item.key] : before && !Object.hasOwn(before, item.key);
    if (!fresh && !Object.hasOwn(owed, item.key) && (!before || before[item.key] === bundle.content)) return [];
    return [{ ...item, ...bundle, fresh }];
  });
}

/** Held for as long as an app is checked, and by whoever must have no check end meanwhile. */
export const checkingLock = (deps, appKey) => deps.lockFor(`verify-${appKey}`, { expires: false });
const askingGate = (deps, appKey) => deps.lockFor(`ask-verify-${appKey}`);

/** The background job: everything is run, compared and written down. */
export async function runVerify(deps, { job, app: appKey }) {
  const { store, clock, leases, log } = deps;
  const lock = checkingLock(deps, appKey);
  const gate = askingGate(deps, appKey);
  let asked = null;
  /** Takes the work on, or says what is against it. Whoever asks anew does so behind this gate as well: what was asked cannot change between reading it and beginning. */
  const claim = () => {
    if (!gate.acquire(job)) return "joined";
    try {
      asked = store.read(`verify-${appKey}`);
      // It may have slept for long, and somebody else have asked and been answered.
      if (!asked || asked.job !== job || asked.done) return "superseded";
      // What it would find is told as the finding of the one that asked.
      if (asked.edition !== deps.edition) return "other_version";
      return lock.acquire(job) ? null : "joined";
    } finally {
      gate.release(job);
    }
  };
  let refused = claim();
  // Nobody is sent to an app that is being checked: whoever is there now only writes something down.
  for (const until = clock.now() + BOOT_MS; refused === "joined" && clock.now() < until; refused = claim()) await clock.sleep(POLL_MS);
  if (refused) return { code: refused };
  let seen = null;
  let written = null;
  const finish = (result, noted = null) => {
    if (lock.owns(job)) store.write(`verify-${appKey}`, { ...asked, done: true, at: clock.now(), seen, written, noted, result });
    return { code: result.code };
  };
  // The checks count for themselves, whatever becomes of the work they were asked for.
  const checking = `check-${appKey}`;
  // One step takes less time than either of the two allows; all of them together may take more.
  const beat = () => {
    // After a long sleep somebody else may have taken over, where nobody can tell a process that slept from a dead one.
    if (!lock.owns(job)) throw new Error("the lock was lost");
    lock.renew(job);
    leases.hold(checking, job, asked.root);
  };
  try {
    const { root, phase, build, only, note } = asked;
    leases.hold(checking, job, root);
    const until = clock.now() + UPDATE_WAIT_MS;
    while (deps.updating()) {
      if (clock.now() >= until) return finish({ status: "degraded", code: "update_running" });
      await clock.sleep(POLL_MS);
    }
    // It was asked for before a repair began and must not judge an app that is half written.
    if (beingRepaired(deps, appKey)) return finish({ status: "degraded", code: "repair_open" });
    const toolchain = await toolchainFor(deps, appKey, (await deps.apps.inspect(root)).range);
    if (toolchain?.build !== build) return finish({ status: "degraded", code: "toolchain_changed" });
    // Not the path that was written down with the request: anybody may have written there.
    const { path } = toolchain;
    const before = await deps.apps.fingerprint(root);
    const read = await deps.apps.written(root);
    const lockBefore = await deps.apps.lock(root);
    const outcome = await runSteps(deps, { job, root, path, only, phase, note, onChild: (pid) => lock.attachChild(job, pid), beat });
    const reused = outcome.audit?.reused ?? null;
    written = await deps.apps.written(root);
    const now = await deps.apps.fingerprint(root);
    const texts = await deps.apps.read(root, [...(reused?.texts.keys() ?? [])]);
    // Size and time of a file may be what they were although it says something else.
    const moved = now.key !== before.key || written !== read || [...texts].some(([name, text]) => text !== reused.texts.get(name));
    // Also when it changed meanwhile: what came in then would be old news to the next check.
    if (now.whole) seen = now.key;
    const findings = Object.entries(outcome).flatMap(([step, { findings: list }]) => list.map((finding) => ({ ...finding, step })));
    const whole = Object.entries(outcome).every(passed);
    const lockNow = await deps.apps.lock(root);
    // From here on nothing is waited for: what is written down is written by whoever holds the lock.
    beat();

    if (phase === LOOK) {
      const [wrong, reminders] = weighed(findings);
      const groups = shown(wrong);
      const facts = { fit: outcome.fit.code ?? "done", ...(outcome.fit.seen && { seen: outcome.fit.seen }), found: groups.slice(0, MOST_LISTED), more: Math.max(0, groups.length - MOST_LISTED), ...considered(reminders), fixes: fixesFor(deps, findings) };
      const code = moved ? "changed_meanwhile" : !outcome.fit.ran ? "partly_looked" : wrong.length > 0 ? "found" : "nothing_found";
      return finish({ status: moved || !outcome.fit.ran ? "degraded" : "ok", code, ...facts });
    }

    const failing = WORKS.filter((step) => outcome[step]?.findings.some(({ severity }) => severity === "error"));
    /** Whoever hears of it, or nobody: from here on this is how the app stands. What was found while somebody wrote is true of no app there is. */
    const nowChecked = (clean) => {
      if (!moved) noteCheck(deps, appKey, { build, key: now.key, whole: now.whole, written, clean, failing });
    };
    const noted = { at: clock.now(), build, edition: deps.edition, findings: counted(findings), steps: Object.entries(outcome).filter(counts).map(([step]) => step), tests: outcome.test?.passed ?? [], view: outcome.fit?.view ?? [], lock: lockNow, ...(reused && { written: reused.written, sources: reused.sources }) };
    if (phase === "before") {
      if (weighed(findings)[0].length > 0) nowChecked(false);
      const facts = summary(deps, { outcome, findings, fresh: [], compared: false });
      // Half of an edit must not be taken for what was there before it.
      if (moved) return finish({ status: "degraded", code: "changed_meanwhile", ...facts, unchecked: uncheckedIn(deps, lockNow, lockBefore) });
      return finish({ status: whole ? "ok" : "degraded", code: whole ? "noted" : "partly_noted", ...facts }, noted);
    }

    const fresh = newOnes(findings, note?.findings ?? {});
    // Screens that nobody could measure have nothing that wants comparing.
    const blind = Object.entries(outcome).filter(([step, { ran }]) => (step !== "fit" || ran) && !note?.steps.includes(step)).map(([step]) => step);
    const unchecked = uncheckedIn(deps, lockNow, note?.lock ?? lockBefore);
    // Whether they were meant to go is for whoever took them out to say, and until then the app is not called clean.
    const gone = outcome.test && passed(["test", outcome.test]) ? lostTests(note?.tests ?? [], outcome.test) : [];
    const facts = { ...summary(deps, { outcome, findings, fresh, compared: note !== null }), uncompared: blind, unchecked, tests_gone: shownTests(gone), written_instead: reused?.instead ?? [] };
    const items = reused ? toKeep(deps, appKey, reused, note) : [];
    const fine = weighed(fresh)[0].length === 0;
    // One step says nothing of the others.
    const code = moved ? "changed_meanwhile" : !fine ? "new_problems" : !whole ? "partly_checked" : only !== null ? "step_clean" : gone.length > 0 ? "tests_gone" : "clean";
    // One step can only find that something is wrong, never that nothing is.
    if (only === null || !fine || failing.length > 0) nowChecked(code === "clean");
    if (code === "clean") {
      const errors = findings.filter((finding) => finding.severity === "error" && !OURS.includes(finding.step));
      changeRecord(store, appKey, { clean: { build, version: asked.version, known: counted(errors), tests: noted.tests } });
    }
    // Whoever goes on with this may begin with a note that has these in it already.
    if (code !== "clean") owe(deps, appKey, items);
    if (moved) return finish({ status: "degraded", code, ...facts });
    const kept = code === "clean" && reused ? await keepAll(deps, { appKey, job, items, owner: reused.owner, from: reused.app.name ?? reused.app.root, version: asked.version }) : {};
    return finish({ status: ["clean", "step_clean"].includes(code) ? "ok" : "degraded", code, ...facts, ...kept }, noted);
  } catch (error) {
    log.write("verify", String(error?.stack ?? error));
    return finish({ status: "failed", code: "internal_error" });
  } finally {
    leases.release(checking, job);
    lock.release(job);
  }
}

/** Answers after which the work on the app goes on. */
const GOES_ON = ["noted", "partly_noted", "already_noted", "clean", "step_clean", "tests_gone", "new_problems", "partly_checked", "changed_meanwhile", "running"];

/**
 * What a session does: say that the app is in use, run the checks in the
 * background, and wait a while. `lease` is what an earlier answer called this
 * piece of work. The work ends when the whole app was found clean after it,
 * and only for whoever hears that: others may still be at work on the same app.
 */
export async function verify(deps, { target, phase, only, lease = null, job }) {
  if (!PHASES.includes(phase) || (only !== null && (phase === "before" || !STEPS.includes(only)))) return { status: "failed", code: "bad_request" };
  const { apps, store, leases, keyOf } = deps;
  const { app } = await appAt(apps, target);
  if (app.kind === "none") return { status: "ok", code: "nothing_to_do" };
  if (app.kind !== "app") return { status: "degraded", code: "fix_manifest" };
  if (!store.writable()) return { status: "failed", code: "state_unwritable" };
  const appKey = keyOf(app.root);
  const work = lease ?? job;
  const begun = lease !== null && leases.known(appKey, lease);
  // Said first and looked at second: the update does the same the other way round, so one of the two always notices.
  leases.hold(appKey, work, app.root, deps.edition);
  let answer = { status: "failed", code: "internal_error" };
  try {
    answer = await answerFor(deps, { app, appKey, phase, only, work, begun, job });
  } finally {
    const done = answer.code === "clean";
    if (done || (lease === null && !GOES_ON.includes(answer.code))) leases.release(appKey, work);
    else {
      answer = { ...answer, lease: work };
      if (phase === "before") await watch(deps, app.root, { lease: work });
    }
  }
  if (answer.code !== "clean") return answer;
  const { status, code, ...facts } = answer;
  const { stage, search } = await left(deps, app);
  // Many read no more than the beginning of an answer, and "clean" alone sounds like the end.
  return { status, code, ...(stage && { stage }), ...facts, ...(search && { search }) };
}

/** What is left to do for an app that is as it should be: its next step where it is a new one, and what lets it be found on the web. It says nothing of the app itself. Pages are made of an app that is finished, and never of examples. */
async function left(deps, app) {
  const quietly = async (name, look) => {
    try {
      return await look(deps, app);
    } catch (error) {
      deps.log.write(name, String(error?.stack ?? error));
      return null;
    }
  };
  const stage = await quietly("stage", stageLeft);
  const search = await quietly("search", searchLeft);
  return { ...(stage?.due && { stage: stage.due }), ...(search && !(search === "due" && stage?.shows === false) && { search }) };
}

const checkedName = (appKey) => `checked-${appKey}`;
/** For how long a check counts where there is more than anybody can look at, so that nobody sees whether it has changed. */
const UNSEEN_MS = 10 * 60_000;

/**
 * Writes down what a check has found, and of what: the app with all that lies
 * in its folder and is installed for it (`key`), what its files say (`written`),
 * for not every change is to be seen from outside, and the `build` it was
 * checked with.
 */
export function noteCheck({ store, clock }, appKey, { build, key, whole, written, clean, failing }) {
  store.write(checkedName(appKey), { at: clock.now(), build, key, whole, written, clean, failing });
}

/**
 * What the last check has found, where nothing at all is otherwise `now`:
 * whether all of it was `clean`, and what of it is `failing`, also where that
 * was so before the work began. Null otherwise, and where nobody can read what
 * stands there: anybody may have written it, and it is told to an agent.
 */
export function lastCheck({ store, clock }, appKey, now) {
  const last = Object(store.read(checkedName(appKey)));
  const sound = Number.isFinite(last.at) && [last.whole, last.clean].every((value) => typeof value === "boolean") && Array.isArray(last.failing) && last.failing.every((step) => WORKS.includes(step));
  const same = ["build", "key", "written"].every((name) => typeof last[name] === "string" && last[name] === now[name]);
  if (!sound || !same || (!last.whole && Math.abs(clock.now() - last.at) > UNSEEN_MS)) return null;
  return { clean: last.clean, failing: last.failing };
}

/** How the screens of an app stand at other sizes. Nothing is noted or held, and nothing in the app can be written meanwhile. */
export async function lookAtSizes(deps, { target, job }) {
  const { apps, store, fit, keyOf } = deps;
  const { app } = await appAt(apps, target);
  if (app.kind === "none") return { status: "ok", code: "nothing_to_do" };
  if (app.kind !== "app") return { status: "degraded", code: "fix_manifest" };
  if (!store.writable()) return { status: "failed", code: "state_unwritable" };
  // Its tests are run where it lies, and here nobody could keep them from writing there.
  if (!fit.capabilities().untouched) return { status: "degraded", code: "partly_looked", fit: "unsupported" };
  const answer = await answerFor(deps, { app, appKey: keyOf(app.root), phase: LOOK, only: "fit", work: job, begun: false, job });
  return { app: app.root, ...answer };
}

async function answerFor(deps, { app, appKey, phase, only, work, begun, job }) {
  const { apps, store, clock, processes, updating, leases, edition, whenTold } = deps;
  if (beingRepaired(deps, appKey)) return { status: "degraded", code: "repair_open" };
  const until = clock.now() + WAIT_MS;
  while (updating()) {
    if (clock.now() >= until) return { status: "degraded", code: "update_running" };
    await clock.sleep(POLL_MS);
  }
  const toolchain = await toolchainFor(deps, appKey, app.range);
  if (!toolchain) return { status: "degraded", code: "no_toolchain" };
  const { path, build, version } = toolchain;

  const name = `verify-${appKey}`;
  const lock = checkingLock(deps, appKey);
  const others = () => notesOf(deps, appKey, build).filter((item) => item.work !== work);
  const lost = phase === LOOK ? null : lostNote(deps, appKey, work, build);
  // Noted again in the middle of the work, the work's own mistakes would pass for old ones.
  if (phase === "before" && begun && lost !== "other_toolchain" && store.read(noteName(appKey, work)) !== null) return { status: "ok", code: "already_noted", ...(lost && { note_lost: lost }), toolchain: { path } };
  const parted = phase === "after" ? lost : null;
  // What others have noted since may hold this work's own mistakes.
  const note = phase === "after" && parted === null ? noteFor(deps, appKey, work, build) : null;
  if (note) remember(deps, appKey, work, note);
  const measure = measureOf(deps, note);

  // One session after the other looks and begins: two that begin at once would each undo what the other has asked for.
  const gate = askingGate(deps, appKey);
  const same = (record) => record !== null && record.phase === phase && record.only === only && record.build === build && record.edition === edition && record.measure === measure;
  const answerOf = (record) => {
    // Somebody who forgot the lease begins like a newcomer: what the others did not find when they began is told to either.
    if (record.noted && phase === "before") remember(deps, appKey, work, others().filter((item) => item.open).map((item) => item.note).reduce(knownToBoth, record.noted));
    whenTold(() => {
      // Somebody may have asked for something else by now, and that must not be written over.
      if (gate.acquire(job)) {
        if (store.read(name)?.job === record.job) store.write(name, { ...record, taken: true });
        gate.release(job);
      }
      // From here on this is what was there before; of tests that are gone it has been said by now.
      if (record.noted && ["clean", "tests_gone"].includes(record.result.code)) remember(deps, appKey, work, record.noted);
      return record.result.code === "clean" ? settle(deps, app.root, record.written) : undefined;
    });
    return { ...record.result, ...(parted && { note_lost: parted }), toolchain: { path } };
  };
  // An answer that came after everyone stopped waiting still holds while the app is as it was.
  const last = store.read(name);
  if (last?.done && !last.taken && same(last) && last.seen && last.seen === (await apps.fingerprint(app.root)).key) return answerOf(last);

  let mine = null;
  let worker = null;
  let gone = 0;
  const underWay = (record) => {
    if (lock.holder() !== null) return true;
    if (!record || record.done) return false;
    if (record.job === job && worker) return worker.running();
    const age = clock.now() - record.at;
    return age >= 0 && age < BOOT_MS;
  };
  /** Begins unless somebody has in the meantime; an answer when it cannot be done. */
  const begin = () => {
    const record = store.read(name);
    if (underWay(record) || (record?.done && record.job === mine)) return null;
    if (record && !record.done) {
      if (record.job === job) gone += 1;
      if (gone === 2) return { status: "failed", code: "worker_lost" };
      // One that died has not said that it is over.
      leases.release(`check-${appKey}`, record.job);
    }
    mine = job;
    store.write(name, { job, root: app.root, phase, build, version, edition, only, note, measure, at: clock.now(), done: false });
    worker = processes.launch("verify", { job, force: false, app: appKey });
    return null;
  };
  while (clock.now() < until) {
    const record = store.read(name);
    if (mine !== null && record?.job === mine && record.done) return answerOf(record);
    // Another session asked the same of the same app: its answer serves both.
    if (underWay(record)) mine = same(record) && !record.done ? record.job : mine;
    else if (gate.acquire(job)) {
      try {
        const refused = begin();
        if (refused) return refused;
      } finally {
        gate.release(job);
      }
    }
    await clock.sleep(POLL_MS);
  }
  return { status: "degraded", code: "running" };
}
