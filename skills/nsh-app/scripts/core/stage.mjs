/**
 * The three steps of an app's design: what it is for, its layout and the
 * person's yes to it, its theme. Each is said to be done here, and here it is
 * looked at whether that can be so. Only the one small file is written, and
 * only when it is still as it was read.
 */
import { layoutOf, readOwn } from "./audit.mjs";
import { DESIGN_FILE, designIn, designText, isThemeName, stageFor } from "./design.mjs";
import { marksOf, movedSince, outlines } from "./outline.mjs";
import { privateLines } from "./private.mjs";
import { passOver } from "./reminders.mjs";
import { painted } from "./theme.mjs";
import { beingRepaired } from "./verify.mjs";

export const STEPS = ["layout", "approved", "themed"];
const CONTEXT_FILE = "product.md";
/** What has to be known before the first screen, as the headings of that file. */
export const HEADINGS = ["Who uses it", "Where and on what", "What they come to do", "How much there is", "What must not go wrong", "Words of the trade", "What follows for the screens", "Guessed"];
const WAIT_MS = 10_000;
const POLL_MS = 200;
/** What somebody has said may be long; what it is kept for is not. */
const MOST_SAID = 500;
const MOST_NAMED = 20;

/** The headings that are not there, or have nothing below them. */
export function missingIn(text) {
  const below = new Map();
  let at = null;
  let fenced = false;
  for (const line of text.split(/\r?\n/)) {
    if (/^\s*(?:```|~~~)/.test(line)) fenced = !fenced;
    const [, heading] = (!fenced && /^#{1,6}\s+(.+?)\s*#*\s*$/.exec(line)) || [];
    if (heading) at = heading.toLowerCase();
    else if (line.trim() !== "") below.set(at, true);
  }
  return HEADINGS.filter((heading) => !below.has(heading.toLowerCase()));
}

const isBlank = (text) => text === null || text === undefined || text.trim() === "";
const later = (code, facts = {}) => ({ answer: { status: "degraded", code, ...facts } });

async function toLayout({ apps }, { root, design }) {
  const read = await apps.read(root, [CONTEXT_FILE]).catch(() => new Map());
  const text = read.get(CONTEXT_FILE) ?? "";
  const missing = missingIn(text);
  if (missing.length > 0) return later("no_context", { missing });
  const lines = privateLines(text);
  if (lines.length > 0) return later("private_in_context", { lines: lines.slice(0, MOST_NAMED) });
  // An app that had colours of its own before anybody began with this keeps them.
  const began = design.state === "none" ? painted((await apps.project(root)).design?.theme) !== null : design.began_with_theme;
  return { next: { layout: "draft", approved: design.approved, said: null, screens: null, theme: null, own_font: design.own_font, began_with_theme: began } };
}

/** What stands on the screens now, or what keeps anybody from saying so. */
async function screensNow({ apps, scanner, auditRules, keyOf, kit }, root) {
  if (!scanner.capabilities().look) return later("unsupported");
  const project = await apps.project(root);
  const read = await readOwn({ project, rules: auditRules, look: (names) => scanner.look(root, names) });
  if (!read.ok) return later(read.code);
  const unread = [...read.value].filter(([, facts]) => !facts.complete || facts.odd).map(([file]) => file).sort();
  if (unread.length > 0) return later("unread_file", { files: unread.slice(0, MOST_NAMED) });
  const { kindOf } = layoutOf(project.files, auditRules, project.entry);
  return { marks: marksOf(outlines({ manifest: { exports: {} }, aliases: project.aliases, files: read.value, kindOf }, auditRules.drawing, kit.mark), keyOf) };
}

async function toApproved(deps, { root, design, said }) {
  if (isBlank(said)) return later("no_answer");
  if (privateLines(said).length > 0) return later("private_in_answer");
  if (!["layout", "theme"].includes(design.state)) return later("not_yet", { stage: stageFor(deps, design) ?? { state: "none" } });
  const { answer, marks } = await screensNow(deps, root);
  if (answer) return { answer };
  if (Object.keys(marks).length === 0) return later("no_screens");
  if (design.state === "theme") {
    // It has been said already. Another layout needs another yes, and that begins with the layout.
    const moved = movedSince(design.screens, marks);
    return moved.length > 0 ? later("layout_moved", { screens: moved.slice(0, MOST_NAMED) }) : { next: design };
  }
  return { next: { ...design, layout: "approved", approved: deps.clock.day(), said: said.trim().slice(0, MOST_SAID), screens: marks, theme: null } };
}

async function toThemed(deps, { root, design, theme }) {
  if (!isThemeName(theme)) return later("bad_theme_name");
  // Whoever takes another theme later on keeps to a layout that has gone its own way since.
  if (design.state === "done") return { next: { ...design, theme } };
  if (design.state !== "theme") return later("not_yet", { stage: stageFor(deps, design) ?? { state: "none" } });
  const { answer, marks } = await screensNow(deps, root);
  if (answer) return { answer };
  const moved = movedSince(design.screens, marks);
  if (moved.length > 0) return later("layout_moved", { screens: moved.slice(0, MOST_NAMED) });
  return { next: { ...design, theme } };
}

const TO = { layout: toLayout, approved: toApproved, themed: toThemed };

export async function stage(deps, { target, to, said = null, theme = null, job }) {
  if (!STEPS.includes(to) || (said !== null && to !== "approved") || (theme !== null && to !== "themed")) return { status: "failed", code: "bad_request" };
  const { apps, store, clock, keyOf } = deps;
  const app = await apps.inspect(target);
  // Only the folder of the app itself will do. One in it may be where another app is to be, and one around it holds others.
  if (app.kind === "none" || apps.around(target)[0] !== app.root) return { status: "failed", code: "not_an_app" };
  if (app.kind !== "app") return { status: "failed", code: "fix_manifest" };
  if (!store.writable()) return { status: "failed", code: "state_unwritable" };
  const { root } = app;
  if (beingRepaired(deps, keyOf(root))) return { status: "degraded", code: "repair_open" };
  const lock = deps.lockFor(`stage-${keyOf(root)}`);
  for (const until = clock.now() + WAIT_MS; !lock.acquire(job); await clock.sleep(POLL_MS)) if (clock.now() >= until) return { status: "degraded", code: "busy" };
  try {
    const before = await apps.written(root);
    const design = await designIn(apps, root);
    if (design.state === "bad_design_file") return { status: "degraded", code: "bad_design_file", field: design.field };
    const { answer, next } = await TO[to](deps, { root, design, said, theme });
    if (answer) return { ...answer, app: root };
    const text = designText(next);
    // Whoever says it once more has said nothing new.
    if (text !== design.text) {
      const besides = async () => (await apps.source(root, [DESIGN_FILE])).says;
      const others = await besides();
      if ((await apps.written(root)) !== before) return { status: "degraded", code: "changed_meanwhile", app: root };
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
    lock.release(job);
  }
}
