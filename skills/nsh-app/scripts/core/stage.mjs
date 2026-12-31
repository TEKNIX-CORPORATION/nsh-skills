/**
 * The steps of a new app: what it is for, its layout and the person's yes to
 * it, its theme, and its end. Each is said to be done here, and here it is
 * looked at whether that can be so. Only the one small file is written, and
 * only when it is still as it was read.
 */
import { layoutOf, readOwn } from "./audit.mjs";
import { CONTEXT_FILE, DESIGN_FILE, designIn, designText, isThemeName, LEFT_OUT, stageFor } from "./design.mjs";
import { loadedBy, origin } from "./modules.mjs";
import { makerOf, marksOf, movedSince, outlines, ownName } from "./outline.mjs";
import { privateLines } from "./private.mjs";
import { toolchainFor } from "./record.mjs";
import { passOver } from "./reminders.mjs";
import { painted } from "./theme.mjs";
import { beingRepaired, checkingLock, lastCheck } from "./verify.mjs";

export const STEPS = ["layout", "approved", "themed", "finished"];
/** What has to be known before the first screen, as the headings of that file. */
export const HEADINGS = ["Who uses it", "Where and on what", "How people get it", "What they come to do", "How much there is", "Where the data lives", "What must not go wrong", "Words of the trade", "What follows for the screens", "Guessed"];
/** Asked for only since there were apps that had been finished without it. */
const ASKED_LATER = ["How people get it"];
const WAIT_MS = 10_000;
const POLL_MS = 200;
/** What somebody has said may be long; what it is kept for is not. */
const MOST_SAID = 500;
/** The figures of all cases are more than an answer. */
const MOST_MEASURED = 4000;
const MOST_NAMED = 20;
/** Where examples lie, for the screens to be built with and for the tests. */
const EXAMPLES = /(?:^|\/)examples?(?:\/|\.(?:tsx?|json)$)/;
/** What measures an app while it runs, as whoever draws it calls it. */
const PANEL = "PerformancePanel";

/** The headings that are not there, or have nothing below them that somebody can read. */
export function missingIn(text) {
  const below = new Map();
  let at = null;
  let fenced = false;
  for (const line of text.replace(/<!--[\s\S]*?-->/g, "").split(/\r?\n/)) {
    if (/^\s*(?:```|~~~)/.test(line)) {
      fenced = !fenced;
      continue;
    }
    const [, heading] = (!fenced && /^#{1,6}\s+(.+?)\s*#*\s*$/.exec(line)) || [];
    if (heading) at = heading.toLowerCase();
    else if (line.trim() !== "") below.set(at, true);
  }
  return HEADINGS.filter((heading) => !below.has(heading.toLowerCase()));
}

const isBlank = (text) => text === null || text === undefined || text.trim() === "";
const quoted = (said, most = MOST_SAID) => said.trim().slice(0, most);
const later = (code, facts = {}) => ({ answer: { status: "degraded", code, ...facts } });

const contextIn = async (apps, root) => (await apps.read(root, [CONTEXT_FILE]).catch(() => new Map())).get(CONTEXT_FILE) ?? "";

/** What keeps an app from being built by what it says it is for, or null. */
function amissIn(context, spared = []) {
  const missing = missingIn(context).filter((heading) => !spared.includes(heading));
  if (missing.length > 0) return later("no_context", { missing });
  const lines = privateLines(context);
  return lines.length > 0 ? later("private_in_context", { lines: lines.slice(0, MOST_NAMED) }) : null;
}

async function toLayout({ apps }, { root, design, context }) {
  const amiss = amissIn(context);
  if (amiss) return amiss;
  // An app that had colours of its own before anybody began with this keeps them.
  const began = design.state === "none" ? painted((await apps.project(root)).design?.theme) !== null : design.began_with_theme;
  return { next: { layout: "draft", approved: design.approved, said: null, screens: null, theme: null, finished: null, without: null, measured: null, own_font: design.own_font, began_with_theme: began } };
}

/** The app with what its files say, or what keeps anybody from reading it. */
async function readApp({ apps, scanner, auditRules }, root) {
  if (!scanner.capabilities().look) return later("unsupported");
  const project = await apps.project(root);
  const read = await readOwn({ project, rules: auditRules, look: (names) => scanner.look(root, names) });
  if (!read.ok) return later(read.code);
  const { kindOf } = layoutOf(project.files, auditRules, project.entry);
  return { project, app: { manifest: { exports: {} }, aliases: project.aliases, files: read.value, kindOf } };
}

/** Said when what is in one of these files is not known, or null. */
function unreadIn({ files }, names) {
  const unread = names.filter((name) => !files.get(name).complete || files.get(name).odd).sort();
  return unread.length > 0 ? later("unread_file", { files: unread.slice(0, MOST_NAMED) }) : null;
}

/** What stands on the screens now, or what keeps anybody from saying so. */
async function screensNow(deps, root) {
  const { answer, app, project } = await readApp(deps, root);
  if (answer) return { answer };
  const unread = unreadIn(app, [...app.files.keys()]);
  if (unread) return unread;
  return { marks: marksOf(outlines(app, deps.auditRules.drawing, deps.kit.mark), deps.keyOf), tests: project.tests };
}

async function toApproved(deps, { root, design, said }) {
  if (isBlank(said)) return later("no_answer");
  if (privateLines(said).length > 0) return later("private_in_answer");
  if (!["layout", "theme"].includes(design.state)) return later("not_yet", { stage: stageFor(deps, design) ?? { state: "none" } });
  const { answer, marks, tests } = await screensNow(deps, root);
  if (answer) return { answer };
  if (Object.keys(marks).length === 0) return later("no_screens");
  // Nobody has measured a screen that no test opens.
  if (tests.length === 0) return later("no_tests");
  if (design.state === "theme") {
    // It has been said already. Another layout needs another yes, and that begins with the layout.
    const moved = movedSince(design.screens, marks);
    return moved.length > 0 ? later("layout_moved", { screens: moved.slice(0, MOST_NAMED) }) : { next: design };
  }
  return { next: { ...design, layout: "approved", approved: deps.clock.day(), said: quoted(said), screens: marks, theme: null } };
}

async function toThemed(deps, { root, design, theme }) {
  if (!isThemeName(theme)) return later("bad_theme_name");
  // Whoever takes another theme later on keeps to a layout that has gone its own way since.
  if (["finish", "done"].includes(design.state)) return { next: { ...design, theme } };
  if (design.state !== "theme") return later("not_yet", { stage: stageFor(deps, design) ?? { state: "none" } });
  const { answer, marks } = await screensNow(deps, root);
  if (answer) return { answer };
  const moved = movedSince(design.screens, marks);
  if (moved.length > 0) return later("layout_moved", { screens: moved.slice(0, MOST_NAMED) });
  return { next: { ...design, theme } };
}

/** Who has made what a tag stands for, also where one whole module hands on another, or a file gives as its own what it was given. */
function madeBy(app, file, tag) {
  let maker = makerOf(app, file, tag);
  // Two files may hand the same to each other for ever.
  for (let steps = 0; maker && steps < MOST_NAMED; steps += 1) {
    if (maker.all) {
      // All that is left of the name is what is wanted of that module.
      const [, wanted, ...more] = maker.name.split(".");
      const from = wanted === undefined ? null : origin(app, maker.all, wanted);
      maker = from && { ...from, name: [from.name, ...more].join(".") };
    } else {
      const further = maker.file ? makerOf(app, maker.file, ownName(app, maker)) : null;
      if (!further) break;
      maker = further;
    }
  }
  return maker;
}

/** Whether a file draws the panel, whatever it is called there and on the way there. */
function drawsPanel(app, file) {
  const { look, imported } = app.files.get(file);
  const isPanel = ({ name }) => {
    const [local, member] = name.split(".");
    const { original = local } = Object.hasOwn(imported, local) ? imported[local] : {};
    const maker = madeBy(app, file, name);
    const made = maker?.file ? ownName(app, maker) : maker?.name;
    // One that is given as a default, and nowhere has a name, is what those who take it call it.
    const called = made && made !== "default" ? made : (member ?? (original === "default" ? local : original));
    return called.slice(called.lastIndexOf(".") + 1) === PANEL;
  };
  return look.tags.some(isPanel);
}

/** What still stands where data of the app's own belongs. A screen may have the name of examples, and what lies in its folder may be some. */
function examplesIn({ kindOf }, { files, leaves }) {
  const within = (file) => file.slice((kindOf(file).name ?? "").length);
  return [...files, ...leaves].filter((file) => EXAMPLES.test(within(file))).sort();
}

async function toFinished(deps, { root, design, context, said, without, measured }) {
  if (without !== null && isBlank(said)) return later("no_answer");
  if ([without !== null && said, measured].some((words) => words && privateLines(words).length > 0)) return later("private_in_answer");
  if (!["finish", "done"].includes(design.state)) return later("not_yet", { stage: stageFor(deps, design) ?? { state: "none" } });
  const amiss = amissIn(context, design.state === "done" ? ASKED_LATER : []);
  if (amiss) return amiss;
  const { answer, app, project } = await readApp(deps, root);
  if (answer) return { answer };
  const running = loadedBy(app, project.entry);
  const unread = unreadIn(app, running.files);
  if (unread) return unread;
  if (project.tests.length === 0) return later("no_tests");
  const examples = examplesIn(app, running);
  const missing = { data: examples.length > 0, panel: !running.files.some((file) => drawsPanel(app, file)) };
  // Only what is not there is left out, by the words that were said of it last.
  const words = LEFT_OUT.filter((name) => missing[name]).map((name) => [name, without?.includes(name) ? quoted(said) : design.without?.[name]]);
  const unsaid = words.find(([, text]) => text === undefined)?.[0];
  if (unsaid === "data") return later("example_data", { files: examples.slice(0, MOST_NAMED) });
  if (unsaid === "panel") return later("no_panel");
  // That it is there says nothing of what it shows, and only whoever has looked can tell.
  const figures = missing.panel ? null : isBlank(measured) ? design.measured : quoted(measured, MOST_MEASURED);
  if (!missing.panel && figures === null) return later("not_measured");
  return { next: { ...design, finished: design.finished ?? deps.clock.day(), without: words.length > 0 ? Object.fromEntries(words) : null, measured: figures } };
}

/** What keeps an app from being finished as it is now, or null: a check is clean where nothing new is wrong, and one that has failed all along does not work all the same. */
async function uncheckedIn(deps, { root, range }) {
  const appKey = deps.keyOf(root);
  const { key } = await deps.apps.fingerprint(root);
  // What takes long comes first: somebody may save, or update, while all of the folder is looked at.
  const { build } = (await toolchainFor(deps, appKey, range)) ?? {};
  const written = await deps.apps.written(root);
  const { clean = false, failing = [] } = lastCheck(deps, appKey, { build, key, written }) ?? {};
  return clean && failing.length === 0 ? null : later("not_checked", failing.length > 0 ? { failing } : {});
}

const TO = { layout: toLayout, approved: toApproved, themed: toThemed, finished: toFinished };

/** Whether each word that was given belongs to the step it was given for. */
function isRequest({ to, said, theme, without, measured }) {
  if (!STEPS.includes(to) || (theme !== null && to !== "themed") || (measured !== null && to !== "finished")) return false;
  if (without !== null) return to === "finished" && without.length > 0 && without.every((name) => LEFT_OUT.includes(name));
  return said === null || to === "approved";
}

export async function stage(deps, { target, to, said = null, theme = null, without = null, measured = null, job }) {
  if (!isRequest({ to, said, theme, without, measured })) return { status: "failed", code: "bad_request" };
  const { apps, store, clock, keyOf } = deps;
  const app = await apps.inspect(target);
  // Only the folder of the app itself will do. One in it may be where another app is to be, and one around it holds others.
  if (app.kind === "none" || apps.around(target)[0] !== app.root) return { status: "failed", code: "not_an_app" };
  if (app.kind !== "app") return { status: "failed", code: "fix_manifest" };
  if (!store.writable()) return { status: "failed", code: "state_unwritable" };
  const { root } = app;
  if (beingRepaired(deps, keyOf(root))) return { status: "degraded", code: "repair_open" };
  /** Whether it could be taken within a while. */
  const taken = async (lock) => {
    for (const until = clock.now() + WAIT_MS; !lock.acquire(job); await clock.sleep(POLL_MS)) if (clock.now() >= until) return false;
    return true;
  };
  const lock = deps.lockFor(`stage-${keyOf(root)}`);
  if (!(await taken(lock))) return { status: "degraded", code: "busy" };
  const checks = checkingLock(deps, keyOf(root));
  try {
    const before = await apps.written(root);
    const context = await contextIn(apps, root);
    const design = await designIn(apps, root);
    if (design.state === "bad_design_file") return { status: "degraded", code: "bad_design_file", field: design.field };
    const { answer, next } = await TO[to](deps, { root, design, context, said, theme, without, measured });
    if (answer) return { ...answer, app: root };
    const text = designText(next);
    // Whoever says it once more has said nothing new.
    if (text !== design.text) {
      const besides = async () => (await apps.source(root, [DESIGN_FILE])).says;
      const others = await besides();
      // From the last look at what was found until it is written down no check may begin, and none be at it.
      if (to === "finished" && !(await taken(checks))) return { status: "degraded", code: "busy", app: root };
      if ((await apps.written(root)) !== before || (await contextIn(apps, root)) !== context) return { status: "degraded", code: "changed_meanwhile", app: root };
      const unchecked = to === "finished" ? await uncheckedIn(deps, app) : null;
      if (unchecked) return { ...unchecked.answer, app: root };
      const written = await apps.revise(root, DESIGN_FILE, { from: design.text, to: text });
      if (!written.ok) return { status: "degraded", code: written.code, app: root };
      const seen = await apps.written(root);
      // What somebody else has saved since then is for them to check, in this file as well.
      if ((await besides()) === others && (await designIn(apps, root)).text === text) await passOver(deps, root, before, seen);
    }
    const now = await designIn(apps, root);
    if (now.text !== text) return { status: "degraded", code: "changed_meanwhile", app: root };
    return { status: "ok", code: to, app: root, ...(next.screens && { screens: Object.keys(next.screens).slice(0, MOST_NAMED) }), stage: stageFor(deps, now) };
  } finally {
    checks.release(job);
    lock.release(job);
  }
}
