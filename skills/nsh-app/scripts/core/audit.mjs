/**
 * Whether screens are put together from shared blocks. It only reads: facts
 * about the app's files go in, findings come out.
 */
import { DESIGN_FILE } from "./design.mjs";
import { familyGiven, familyIn, isOwnFont, loadedFonts, namedFonts } from "./fonts.mjs";
import { held, lead, origin } from "./modules.mjs";
import { motionFindings, namedTimes } from "./motion.mjs";
import { leadingFindings, makerOf, marksOf, movedSince, outlines, screenOf } from "./outline.mjs";
import { reuse } from "./reuse.mjs";
import { painted, themeFindings } from "./theme.mjs";

const THEME_FILE = /(^|\/)(theme|themes|tokens|palette|colou?rs)(\/|[^/]*$)/i;
const HEX = /^#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;
const HEX_IN_CLASS = /\[(?:[\w-]+:)?#[0-9a-f]{3,8}\]/i;
const COLOR_CALL = /\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch)\(\s*[\d.]/i;
const COLOR_NAME = /^["'`](?:white|black|red|green|blue|yellow|orange|purple|pink|gr[ae]y|brown|cyan|magenta|teal|navy|gold|silver)["'`]/i;
const COLOR_KEY = /^(?:color|[a-z]+Color)$/;
const TEXT_KEY = /^(?:fontSize|fontWeight|fontFamily|lineHeight|letterSpacing)$/;
const HUES = "slate|gray|zinc|neutral|stone|mauve|olive|mist|taupe|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose";
const PAINTS = "bg|text|border(?:-[xytrblse])?|ring|ring-offset|fill|stroke|from|via|to|shadow|inset-shadow|outline|divide|accent|caret|decoration|placeholder";
const PALETTE_CLASS = new RegExp(`^(?:${PAINTS})-(?:(?:${HUES})-\\d{2,3}|black|white)(?:/.+)?$`);
const TEXT_CLASS = /^(?:text-(?:xs|sm|base|lg|\d*xl|\[(?:length:)?[\d.].*\])(?:\/.+)?|font-(?:thin|extralight|light|normal|medium|semibold|bold|extrabold|black|sans|serif|mono|\[.+\]|\d{3})|leading-(?:none|tight|snug|normal|relaxed|loose|[\d.]+|[[(].+[\])])|tracking-(?:tighter|tight|normal|wide|wider|widest|[[(].+[\])]))$/;
const NOTE = /\bnsh-app:\s*allow\b([\s\S]*)/;
const REASON = /^\s*([\w\s,]+?)(?:\s+for\s+([a-z0-9][a-z0-9-]{0,39}))?\s+because\s+(.+?)\s*(?:\*\/\s*\}?)?\s*$/s;
/** The one rule that a look of its own is a reason to break. */
const MADE_ANEW = "catalog_has_it";
const SHORTEST_REASON = 8;

/** Fewer than this repeats in any two screens rightly put together from the same blocks. */
const SMALLEST_REPEAT = { lines: 6, tokens: 60 };

const within = (file, place) => file.startsWith(`${place}/`);
const SOURCES = ["src", "app"];
/** An app with more code of its own than this is not looked at rather than half looked at. */
const MOST_FILES = 3_000;
/** What is known of a file nobody can have written by hand. */
const UNREAD = { complete: false, odd: false, long: true, links: [], loads: [], exports: [], imported: {}, parts: [], look: { tags: [], frames: [], cases: [], pressed: [], texts: [], joined: [], pairs: [], notes: [], codeFrom: 1 } };

/**
 * Which of the usual places the app uses, and what a file is by where it lies.
 * An app may keep some of its code beside its entry and some at the top, so
 * each of these has a place for shared blocks of its own; screens may lie in
 * several at once. The places beside the entry come first.
 */
export function layoutOf(names, { ui, screens }, entry) {
  const top = entry.includes("/") ? entry.slice(0, entry.indexOf("/")) : "";
  const headOf = (place) => [top, ...SOURCES].find((head) => head !== "" && within(place, head)) ?? "";
  const used = (places, { several }) => {
    // An entry in a folder of another name has the same places beside it.
    const beside = top === "" || SOURCES.includes(top) ? [] : places.filter((place) => within(place, "app")).map((place) => `${top}${place.slice("app".length)}`);
    const found = [];
    for (const place of [...beside, ...places]) {
      if (!several && found.some((other) => headOf(other) === headOf(place))) continue;
      if (names.some((name) => within(name, place))) found.push(place);
    }
    return found.sort((a, b) => (headOf(b) === top) - (headOf(a) === top));
  };
  const shared = used(ui, { several: false });
  const tops = used(screens, { several: true });
  const kindOf = (file) => {
    const block = shared.find((place) => within(file, place));
    if (block) return { kind: "ui", name: block };
    const home = tops.find((place) => within(file, place));
    if (home) {
      const [first, ...rest] = file.slice(home.length + 1).split("/");
      // A file that only lists the screens belongs to none of them.
      if (rest.length === 0 && /^(index|routes?|router)\.tsx?$/.test(first)) return { kind: "other" };
      return { kind: "screen", name: `${home}/${rest.length === 0 ? first.replace(/\.tsx?$/, "") : first}` };
    }
    // Without a place for screens every file with an interface is held to a screen's rules.
    return tops.length === 0 && file.endsWith(".tsx") ? { kind: "screen", name: "" } : { kind: "other" };
  };
  return { ui: shared[0] ?? null, screens: tops[0] ?? null, places: [...shared, ...tops], kindOf };
}

/**
 * Reads the files that make up the app: those beside its entry or in one of its
 * places, and whatever these load, at once or later. Other code may lie in the
 * same project, and what is wrong with that is none of the app's business.
 */
export async function readOwn({ project, rules, look }) {
  const { files, entry, aliases } = project;
  const { places } = layoutOf(files, rules, entry);
  const beside = entry.slice(0, entry.lastIndexOf("/") + 1);
  const names = { files: new Set(files), manifest: { exports: {} }, aliases };
  const long = new Set(project.large);
  const facts = new Map();
  let next = files.filter((file) => file.startsWith(beside) || places.some((place) => within(file, place)));
  while (next.length > 0) {
    if (facts.size + next.length > MOST_FILES) return { ok: false, code: "too_large" };
    const readable = next.filter((file) => !long.has(file));
    const read = readable.length > 0 ? await look(readable) : { ok: true, value: new Map() };
    if (!read.ok) return read;
    for (const file of next) facts.set(file, read.value.get(file) ?? UNREAD);
    const imported = next.flatMap((file) => [...facts.get(file).links, ...(facts.get(file).loads ?? [])].map(({ from }) => lead(names, file, from).file));
    next = [...new Set(imported)].filter((file) => file && !facts.has(file));
  }
  return { ok: true, value: facts };
}

const classWords = (text) => text.split(/\s+/).map((word) => word.replace(/^(?:[\w@/-]+(?:\[[^\]]*\])?:|\[[^\]]*\]:)*/, "").replace(/^[!-]/, "").replace(/!$/, ""));

/** `system` is every typeface that is the system's own, null where the person wanted another one. */
function styleFindings(facts, { file, kind, system }) {
  const found = [];
  const add = (rule, line, detail) => found.push({ rule, line, detail });
  const themed = THEME_FILE.test(file);
  const paints = !themed && (kind !== "other" || file.endsWith(".tsx"));
  const { texts, pairs, joined, pressed } = facts.look;
  for (const { text, line } of texts) {
    if (paints && (HEX.test(text) || HEX_IN_CLASS.test(text) || COLOR_CALL.test(text))) add("raw_color", line, text.trim().slice(0, 60));
    const words = classWords(text);
    const isOwn = (word) => system !== null && familyIn(word) !== null && isOwnFont(familyIn(word), system);
    for (const word of words.filter(isOwn)) add("own_font", line, word);
    if (kind !== "screen" || themed) continue;
    for (const word of words.filter((item) => !isOwn(item))) {
      if (PALETTE_CLASS.test(word)) add("raw_color", line, word);
      if (TEXT_CLASS.test(word)) add("raw_text_style", line, word);
    }
  }
  for (const { key, value, line } of pairs) {
    if (paints && COLOR_KEY.test(key) && COLOR_NAME.test(value)) add("raw_color", line, `${key}: ${value}`);
    const family = system !== null && key === "fontFamily" ? familyGiven(value) : null;
    if (family !== null && isOwnFont(family, system)) add("own_font", line, `${key}: ${family}`);
    else if (kind === "screen" && !themed && TEXT_KEY.test(key) && /^["'`\d]/.test(value)) add("raw_text_style", line, `${key}: ${value}`);
  }
  for (const { line } of joined) add("unreadable_class", line, "");
  return { found, pressed };
}

/** What `local` in a file stands for, looked up through every file that passes it on, but not through shared blocks. */
function sourceOf(app, file, imported, member) {
  const to = lead(app, file, imported.from);
  if (to.module !== undefined) return { module: to.module, name: imported.original === "*" ? (member ?? "*") : imported.original };
  if (!to.file) return null;
  const isShared = (name) => app.kindOf(name).kind === "ui";
  const wanted = imported.original === "*" ? member : imported.original;
  if (wanted === undefined) return { file: to.file };
  return origin(app, to.file, wanted, { stop: isShared }) ?? { file: to.file };
}

const isPlatform = ({ platform }, module) => module === platform || (module ?? "").startsWith(`${platform}/`);

function isBasic({ basics }, { module, name }) {
  const rule = held(basics, module);
  if (!rule) return false;
  return rule.only ? rule.only.includes(name) : !rule.except.includes(name) && /^[A-Z]/.test(name);
}

/** Whether a button that says nothing of its rank is a leading one: so are those of the kit and of the libraries, and what the app has made itself may be anything. */
function leadsUnsaid(app, rules, file, name, mark) {
  const from = makerOf(app, file, name);
  if (from?.module !== undefined) return !isPlatform(rules, from.module);
  return Boolean(mark) && Boolean(from?.file) && (app.files.get(from.file)?.text ?? "").startsWith(mark);
}

/** What the steps of an app's design ask of it: no colours before its layout is approved, and no other layout while it gets them. */
function stageFindings(app, rules, { design, theme, keyOf, mark }) {
  if (design.state === "layout" && design.approved === null && !design.began_with_theme) {
    const line = painted(theme);
    return line === null ? [] : [{ rule: "theme_too_early", file: theme.file, line, detail: "", key: "" }];
  }
  if (design.state !== "theme") return [];
  const now = outlines(app, rules.drawing, mark);
  // What stands on a screen that could not be read nobody knows, and that is told by itself.
  const unread = new Set([...app.files].filter(([, facts]) => !facts.complete || facts.odd).map(([file]) => screenOf(app, file)));
  return movedSince(design.screens, marksOf(now, keyOf)).filter((name) => !unread.has(name)).map((name) => ({ rule: "layout_moved", file: now.get(name)?.file ?? DESIGN_FILE, line: 1, detail: name, key: name }));
}

/** Every import used in a file: what it is, where it comes from, and whether it is drawn as a component. */
function usesOf(app, file, facts) {
  const uses = [];
  for (const [local, imported] of Object.entries(facts.imported)) {
    const tags = facts.look.tags.filter(({ name }) => name === local || name.startsWith(`${local}.`));
    const members = imported.original === "*" ? [...new Set(tags.map(({ name }) => name.split(".")[1]))] : [undefined];
    for (const member of members.length > 0 ? members : [undefined]) {
      const drawn = tags.filter(({ name }) => member === undefined || name === `${local}.${member}`);
      const source = sourceOf(app, file, imported, member);
      if (source) uses.push({ local: member ? `${local}.${member}` : local, lines: drawn.map(({ line }) => line), drawn: drawn.length > 0, source });
    }
  }
  return uses;
}

function layerFindings(app, rules, file, uses, drawnModules) {
  const { kind, name } = app.kindOf(file);
  const found = [];
  const add = (rule, lines, detail) => found.push(...(lines.length > 0 ? lines : [1]).map((line) => ({ rule, line, detail })));
  if (kind === "ui") {
    const { links, loads = [] } = app.files.get(file);
    for (const { from } of [...links, ...loads]) {
      const to = lead(app, file, from);
      if (to.file && app.kindOf(to.file).kind !== "ui") add("ui_knows_app", [], to.file);
    }
  }
  if (kind !== "screen") return found;
  for (const { local, lines, drawn, source } of uses) {
    if (source.module !== undefined) {
      if (isPlatform(rules, source.module)) {
        if (drawn && isBasic(rules, source)) add("basic_in_screen", lines, source.name);
      } else if (drawn || drawnModules.has(source.module)) add("library_in_screen", lines, `${local} from ${source.module}`);
      continue;
    }
    const home = source.file ? app.kindOf(source.file) : null;
    if (home?.kind === "screen" && home.name !== name) add("other_screen", lines, `${local} from ${source.file}`);
    if (home?.kind === "other" && drawn) add("component_outside_ui", lines, `${local} from ${source.file}`);
  }
  return found;
}

/** What the person has to be asked about: a line in a file does not stand for their yes. */
const THEIRS = ["layout_moved", "theme_too_early"];

/** The exceptions written in a file, and those that are not valid. */
function exceptionsOf(facts, known) {
  const allowed = [];
  const invalid = [];
  for (const { text, line, lastLine } of facts.look.notes) {
    const note = NOTE.exec(text);
    if (!note) continue;
    const read = REASON.exec(note[1]);
    const rules = read?.[1].split(/[\s,]+/).filter(Boolean) ?? [];
    const look = read?.[2] ?? null;
    const reason = read?.[3].replace(/\*\/\s*\}?$/, "").trim() ?? "";
    const valid = rules.length > 0 && reason.length >= SHORTEST_REASON && rules.every((rule) => known.includes(rule) && rule !== "exception_without_reason" && !THEIRS.includes(rule)) && (look === null || (rules.length === 1 && rules[0] === MADE_ANEW));
    if (valid) allowed.push({ rules, look, reason, line, lastLine });
    else invalid.push({ rule: "exception_without_reason", line, detail: "" });
  }
  const below = (item, others) => {
    let until = item.lastLine + 1;
    for (let next; (next = others.find((other) => other !== item && other.line === until)); ) until = next.lastLine + 1;
    return until;
  };
  // Several notes may stand above one line.
  for (const item of allowed) item.until = below(item, allowed);
  const covers = (rule, from, to = from) => allowed.some((item) => item.rules.includes(rule) && item.line <= to && item.until >= from);
  /** Those above a component; what describes it may stand between. */
  const above = (rule, line) => allowed.filter((item) => item.rules.includes(rule) && below(item, facts.look.notes) === line);
  /** Why a component is written here although there may be another: the person turned that down, or this one belongs to a look of its own. */
  const madeAnew = (line) => {
    const found = above(MADE_ANEW, line);
    const styled = found.find((item) => item.look !== null);
    return { plainly: found.some((item) => item.look === null), look: styled?.look ?? null, reason: found.at(-1)?.reason ?? null };
  };
  return { covers, madeAnew, stays: (line) => above("not_reusable", line).length > 0, invalid };
}

function repeatFindings(app, repeats, exceptions) {
  const found = [];
  for (const { lines, tokens, places } of repeats) {
    if (lines < SMALLEST_REPEAT.lines || tokens < SMALLEST_REPEAT.tokens) continue;
    if (places.every(({ file }) => app.kindOf(file).kind === "ui")) continue;
    if (places.some(({ file, from, to }) => exceptions.get(file)?.covers("repeated_block", from, to))) continue;
    const [first, second] = [...places].sort((a, b) => (a.file < b.file ? -1 : a.file > b.file ? 1 : a.from - b.from));
    found.push({ rule: "repeated_block", file: first.file, line: first.from, detail: `lines ${first.from}-${first.to}, again in ${second.file} lines ${second.from}-${second.to}`, key: second.file });
  }
  return found;
}

/** Where to look for repeats: what draws, from below its imports, which look alike in every file. */
export function repeatable(facts) {
  return [...facts].filter(([file, read]) => file.endsWith(".tsx") && !read.long).map(([file, { look }]) => ({ name: file, from: look.codeFrom }));
}

/**
 * `project` is the app as listed, `facts` what was read in each file of its own, `repeats`
 * the stretches found twice. A finding's `key` stays the same when lines move. With `known`,
 * what the catalog has, it looks as well for what is written anew since `since`.
 * `room` is how wide the narrowest window of the app is inside its margins, and
 * `design` how far its design has come.
 */
export function audit({ project, facts, repeats, rules, known = null, since = null, room = 328, design = { state: "none", own_font: null }, keyOf = null }) {
  const layout = layoutOf(project.files, rules, project.entry);
  const app = { manifest: { exports: {} }, aliases: project.aliases, files: facts, kindOf: layout.kindOf };
  const uses = new Map([...facts].map(([file, read]) => [file, usesOf(app, file, read)]));
  const drawnModules = new Set([...uses.values()].flat().filter((use) => use.drawn && use.source.module !== undefined).map((use) => use.source.module));
  const ruleNames = Object.keys(rules.fixes);
  const mark = known?.kit?.mark;
  const exceptions = new Map();
  const system = design.own_font === null ? rules.fonts : null;
  const findings = [...themeFindings(project.design), ...(system ? namedFonts(project.design ?? {}, system) : []), ...stageFindings(app, rules, { design, theme: project.design?.theme, keyOf, mark })];
  const times = namedTimes(facts);
  for (const file of uses.keys()) {
    const read = facts.get(file);
    const { kind } = layout.kindOf(file);
    const allowed = exceptionsOf(read, ruleNames);
    exceptions.set(file, allowed);
    const { found, pressed } = styleFindings(read, { file, kind, system });
    if (kind === "screen") {
      const plain = ({ name }) => rules.surfaces.includes(name) && uses.get(file).some((use) => use.local === name.split(".")[0] && isPlatform(rules, use.source.module));
      for (const { name, line } of pressed.filter(plain)) found.push({ rule: "homemade_control", line, detail: name });
    }
    found.push(...layerFindings(app, rules, file, uses.get(file), drawnModules), ...motionFindings(app, file, { times, room, platform: rules.platform }));
    if (system) found.push(...loadedFonts(read, (module) => isPlatform(rules, module)));
    found.push(...leadingFindings(read, rules.leading, (name) => leadsUnsaid(app, rules, file, name, mark)));
    const kept = found.filter((item) => !allowed.covers(item.rule, item.line));
    // No exception covers this one: nobody can vouch for what was not read.
    if (!read.complete || read.odd) kept.push({ rule: "unread_file", line: 1, detail: "" });
    findings.push(...[...kept, ...allowed.invalid].map((item) => ({ ...item, file, key: item.detail })));
  }
  findings.push(...repeatFindings(app, repeats, exceptions));
  const { findings: anew, ...reused } = known ? reuse({ app, uses, exceptions, rules, known, since }) : { findings: [] };
  findings.push(...anew);
  findings.sort((a, b) => (a.file < b.file ? -1 : a.file > b.file ? 1 : a.line - b.line));
  return { layout: { ui: layout.ui, screens: layout.screens }, findings, ...reused };
}
