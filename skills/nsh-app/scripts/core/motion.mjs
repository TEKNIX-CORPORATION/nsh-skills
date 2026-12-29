/** What moves in an app's interface, how long it takes, and what is shown while data is on its way. */
import { lead } from "./modules.mjs";

/** Here an app says once how long things take. */
const MOTION_FILE = /(^|\/)motion[^/]*\.tsx?$/i;
const DURATION = /^duration-(?:\[(\d*\.?\d+)(ms|s)?\]|(\d+))$/;
const TURNS = /^-?(scale|translate|rotate|skew)-(?:([xyz])-)?/;
/** It goes with a state or an instant, and so it changes while somebody looks at it. */
const WITH_STATE = /(^|:)(?:group-|peer-)?(?:hover|active|pressed|focus|focus-visible|focus-within|checked|selected|open|disabled|starting|ending|data-|aria-)/;
const TRANSITION = /^transition(?:-all|-transform|-\[[^\]]*(?:all|transform|translate|scale|rotate)[^\]]*\])?$/;
/** Only there for whoever wants to see things move, and what puts a stop to it for everybody else. */
const WHEN_FINE = /(^|:)motion-safe:/;
const WHEN_NOT = /(^|:)motion-reduce:/;
/** What a class goes with, one by one: "md:hover:" is "md:" and "hover:". */
const VARIANTS = /[\w@/-]+(?:\[[^\]]*\])?:|\[[^\]]*\]:/g;
/** A window's width or a system stays as it is while something moves. A state comes and goes, and moves things on its way out too; so does this. */
const OF_THEME = /^(?:dark|light):$/;
const variants = (when) => new Set(when.match(VARIANTS) ?? []);
const within = (some, all) => [...some].every((one) => all.has(one));
const STANDS = /^(?:transition-(?:none|opacity|colors|shadow)|duration-0)$/;
/** A shorter time than this is some other number: how far something moves, or how large it is. */
const SHORTEST = 50;
/** Nothing changes its place by these. */
const FADES = /opacity|fade|alpha|colou?r|tint|glow|flash|shade/i;
const ASKS = "reduceMotion";

/** A class name and what stands before it: "group-hover:scale-105" is "scale-105", when "group-hover:". */
function wordsOf(text) {
  return text.split(/\s+/).filter(Boolean).map((word) => {
    const [when = ""] = /^(?:[\w@/-]+(?:\[[^\]]*\])?:|\[[^\]]*\]:)*/.exec(word) ?? [];
    return { word, when, name: word.slice(when.length).replace(/^!|!$/g, "") };
  });
}

/** The lengths of time that the app's motion file names. */
export function namedTimes(facts) {
  const texts = [...facts].filter(([file]) => MOTION_FILE.test(file)).map(([, { text }]) => text ?? "");
  return new Set(texts.flatMap((text) => (text.match(/\b\d[\d_]*\b/g) ?? []).map((number) => Number(number.replaceAll("_", ""))).filter((number) => number >= SHORTEST)));
}

/** Whether what a file calls `word` looks at how much the person wants to see moving. */
function asks(app, file, word, visited = new Set()) {
  const facts = app.files.get(file);
  if (!facts || visited.has(`${file}\n${word}`)) return false;
  visited.add(`${file}\n${word}`);
  const imported = Object.hasOwn(facts.imported, word) ? facts.imported[word] : null;
  if (imported) {
    if (imported.original === ASKS) return true;
    const to = lead(app, file, imported.from).file;
    return Boolean(to) && asks(app, to, imported.original, visited);
  }
  return facts.parts.some((part) => part.names.includes(word) && part.words.some((other) => other !== word && asks(app, file, other, visited)));
}

function movingFindings(app, file, facts) {
  const found = [];
  const lines = new Map();
  for (const { text, line } of facts.look.texts) lines.set(line, `${lines.get(line) ?? ""} ${text}`);
  for (const [line, text] of lines) {
    const words = wordsOf(text).filter(({ when }) => !WHEN_FINE.test(when));
    const always = words.filter(({ when }) => !WHEN_NOT.test(when));
    const instead = words.filter(({ when }) => WHEN_NOT.test(when)).map(({ name, when }) => ({ name, when: when.replace(WHEN_NOT, "$1") }));
    /**
     * Whether something else holds for these people wherever this word does, or
     * at least where it is wanted: `where` is what else has to be so.
     */
    const undone = (word, by, where = []) => instead.some(({ name, when }) => by(name) && within(variants(word.when), variants(when)) && within(variants(when), new Set([...variants(word.when), ...where])));
    const undoes = (word) => (name) => {
      const [[, kind, axis], [, other, only]] = [TURNS.exec(word.name), TURNS.exec(name) ?? []];
      return name === "transform-none" || (kind === other && (only === undefined || only === axis));
    };
    const lasting = (word) => [...variants(word.when)].filter((one) => !WITH_STATE.test(one) && !OF_THEME.test(one));
    const glides = (moved) => always.some((word) => TRANSITION.test(word.name) && !undone(word, (name) => STANDS.test(name), lasting(moved)));
    const travels = always.find((word) => TURNS.test(word.name) && WITH_STATE.test(word.when) && !undone(word, undoes(word)) && glides(word));
    const plays = always.find((word) => /^animate-/.test(word.name) && !/^animate-(?:spin|none)$/.test(word.name) && !undone(word, (name) => name === "animate-none"));
    const moving = travels || plays;
    if (moving) found.push({ rule: "still_moves", line, detail: moving.word });
  }
  for (const { call, first, line } of facts.look.moves ?? []) {
    const moved = /^(?:Animated|LayoutAnimation)\./.test(call) ? first : call.slice(0, call.lastIndexOf("."));
    if (FADES.test(moved)) continue;
    const part = facts.parts.find((item) => item.line <= line && item.lastLine >= line);
    if (!part?.words.some((word) => asks(app, file, word))) found.push({ rule: "still_moves", line, detail: call });
  }
  return found;
}

function timeFindings(file, facts, times) {
  if (MOTION_FILE.test(file)) return [];
  const found = [];
  const named = (value) => value === 0 || times.has(value);
  for (const { text, line } of facts.look.texts) {
    for (const { word, name } of wordsOf(text)) {
      const [, exact, unit, usual] = DURATION.exec(name) ?? [];
      const value = Math.round(Number(exact ?? usual) * (unit === "s" ? 1000 : 1));
      if ((exact ?? usual) !== undefined && !named(value)) found.push({ rule: "raw_duration", line, detail: word });
    }
  }
  for (const { text, line } of facts.look.timed ?? []) if (!/: ["'`]?0(?:ms|s)?["'`]?$/.test(text)) found.push({ rule: "raw_duration", line, detail: text });
  return found;
}

const escaped = (name) => name.replaceAll("$", "\\$");

/** A file's text with nothing where its comments and the words of its strings are. */
function codeOnly({ text, look: { notes = [], texts = [] } }) {
  let out = "";
  let from = 0;
  for (const { text: words, at } of [...notes, ...texts].sort((a, b) => a.at - b.at)) {
    if (at < from) continue;
    out += text.slice(from, at) + text.slice(at, at + words.length).replace(/[^\n]+/g, " ");
    from = at + words.length;
  }
  return out + text.slice(from);
}

const LOADS = "resource";

/** What a file loads: by the platform's function, whatever name the file has given that. */
function loadsIn(facts, text, platform) {
  const strange = facts.imported[LOADS] && facts.imported[LOADS].from !== platform;
  const own = (facts.look.loads ?? []).filter(({ call }) => call !== LOADS || !strange);
  const others = Object.keys(facts.imported).filter((name) => name !== LOADS && facts.imported[name].original === LOADS && facts.imported[name].from === platform);
  const renamed = others.flatMap((alias) => [...text.matchAll(new RegExp(`\\b(?:const|let|var)\\s+([\\w$]+)\\s*(?::[^=\\n]*)?=\\s*${escaped(alias)}\\s*[<(]`, "g"))]);
  return [...own, ...renamed.map((match) => ({ name: match[1], line: text.slice(0, match.index).split("\n").length }))];
}

/** Data that is shown and of which nothing on the screen says that it is still coming, or that it did not come. */
function loadFindings(facts, platform) {
  const mayLoad = (facts.look.loads ?? []).length > 0 || Object.values(facts.imported).some(({ original }) => original === LOADS);
  if (!mayLoad) return [];
  const text = codeOnly({ text: facts.text ?? "", look: facts.look });
  const waiting = facts.look.tags.filter(({ name }) => /(^|\.)Loading$/.test(name));
  return loadsIn(facts, text, platform).flatMap(({ name, line }) => {
    // Only what waits in the same component, or in one that shows it, waits for this.
    const waits = facts.parts.some((part) => (part.words.includes(name) || (part.line <= line && part.lastLine >= line)) && waiting.some((tag) => tag.line >= part.line && tag.line <= part.lastLine));
    const own = `(?<![\\w$.])${escaped(name)}`;
    const rest = text.replace(new RegExp(`\\b(?:const|let|var)\\s+${escaped(name)}(?![\\w$])`), "");
    // Given on as a whole, it is drawn somewhere else.
    if (new RegExp(`${own}(?!\\s*(?:\\(|\\??\\.|[\\w$:]))`).test(rest) || new RegExp(`\\bexport\\s+(?:const|let|var)\\s+${escaped(name)}(?![\\w$])`).test(text)) return [];
    if (!new RegExp(`${own}\\s*\\(`).test(rest)) return [];
    const asked = (member) => new RegExp(`${own}\\s*\\??\\.\\s*(?:state|${member})(?![\\w$])`).test(rest);
    const missing = [!waits && !asked("loading") && "is still loading", !asked("error") && "could not be loaded"].filter(Boolean);
    return missing.length > 0 ? [{ rule: "load_without_states", line, detail: `nothing says that ${name} ${missing.join(" or ")}` }] : [];
  });
}

const WIDTH = /^(min-)?w-(?:\[(\d+)(?:px)?\]|(\d+))$/;
const GIVES = /^(?:max-w-|shrink$|flex-1$|flex-auto$)/;
/** What a class counts by. */
const STEP = 4;

/** Widths that the narrowest window has no room for and that do not give way. */
function widthFindings(facts, room) {
  const found = [];
  const { texts } = facts.look;
  /** A width that stands alone is put together with other classes further on in the same component. */
  const limited = (line) => {
    const part = facts.parts.find((item) => item.line <= line && item.lastLine >= line);
    return texts.some((other) => other.line >= (part?.line ?? line) && other.line <= (part?.lastLine ?? line) && /(^|\s)max-w-/.test(other.text));
  };
  for (const { text, line } of texts) {
    const words = wordsOf(text);
    const gives = words.some(({ name }) => GIVES.test(name)) || (words.length === 1 && limited(line));
    for (const { word, when, name } of words) {
      const [, least, exact, steps] = WIDTH.exec(name) ?? [];
      const width = exact === undefined ? Number(steps) * STEP : Number(exact);
      // A least width is kept to, whatever else is said.
      if (when === "" && width > room && (least || !gives)) found.push({ rule: "too_wide", line, detail: word });
    }
  }
  for (const { text, width, line } of facts.look.wide ?? []) if (width > room) found.push({ rule: "too_wide", line, detail: text });
  return found;
}

/** All of it for one file. `room` is how wide the narrowest window is inside its margins. */
export function motionFindings(app, file, { times, room, platform }) {
  const facts = app.files.get(file);
  return [...timeFindings(file, facts, times), ...movingFindings(app, file, facts), ...(file.endsWith(".tsx") ? loadFindings(facts, platform) : []), ...widthFindings(facts, room)];
}
