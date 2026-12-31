/**
 * What stands on the screens of an app, without how it looks: which components
 * there are, in what order, and what lies in what. Facts go in, and a line of
 * text comes out for each screen, the same as long as the layout is. The marks
 * of it lie in people's apps: whoever changes what is said here makes each
 * layout that waits for its theme look like another one.
 */
import { lead, origin } from "./modules.mjs";

const last = (name) => name.slice(name.lastIndexOf(".") + 1);
const listed = (names, name) => names.some((item) => item === name || item === last(name) || (item.endsWith(".*") && name.startsWith(item.slice(0, -1))));

/** The part of a file at the top of it that a line belongs to. */
export const partAt = (facts, line) => facts.parts.find((part) => part.line <= line && part.lastLine >= line) ?? null;

/** Who has made what a name in a file stands for: a module or a file, with the name it has there. Null for what is no import, and where nobody can say. */
export function makerOf(app, file, name) {
  const [local, ...members] = name.split(".");
  const imported = app.files.get(file).imported[local];
  if (!imported) return null;
  const to = lead(app, file, imported.from);
  const [wanted, more] = imported.original === "*" ? [members[0], members.slice(1)] : [imported.original, members];
  const from = to.file ? origin(app, to.file, wanted ?? "*") : to.module === undefined ? null : { module: to.module, name: wanted };
  return from && { ...from, name: [from.name, ...more].join(".") };
}

/** What a file gives as its default may have a name of its own there, right where it is given or further up. */
export function ownName(app, { file, name }) {
  if (name !== "default") return name;
  const given = app.files.get(file).parts.find(({ names }) => names.includes("default"));
  return given?.gives ?? given?.names.find((one) => one !== "default") ?? name;
}

/** What a file belongs to: a screen with all of its files, or itself where it lies in none. Shared blocks belong to nobody: a theme is made there. */
export function screenOf(app, file) {
  const { kind, name } = app.kindOf(file);
  if (kind === "ui" || !file.endsWith(".tsx")) return null;
  return kind === "screen" && name !== "" ? name : file;
}

function screensOf(app) {
  const screens = new Map();
  for (const [file, facts] of app.files) {
    const place = screenOf(app, file);
    if (place === null || facts.look.frames.length === 0) continue;
    screens.set(place, [...(screens.get(place) ?? []), file]);
  }
  return screens;
}

/** By which word boxes and pictures are known: the one they were made under. What the app has made itself is neither, whatever it is called; the kit's lies in the app and begins with its `mark`. */
function wordFor(app, file, name, mark) {
  const { imported, parts } = app.files.get(file);
  const [local] = name.split(".");
  const isOwn = imported[local] ? Boolean(lead(app, file, imported[local].from).file) : parts.some(({ names }) => names.includes(local));
  const maker = makerOf(app, file, name);
  if (!isOwn || maker?.module !== undefined) return maker?.name ?? name;
  const isOfKit = Boolean(mark) && Boolean(maker?.file) && (app.files.get(maker.file)?.text ?? "").startsWith(mark);
  return isOfKit ? maker.name : null;
}

function outlineOf(app, files, { through, decor }, mark) {
  const parts = files.flatMap((file) => {
    const facts = app.files.get(file);
    const drawn = facts.look.frames.map((frame, at) => ({ ...frame, at, part: partAt(facts, frame.line) }));
    return [...new Set(drawn.map(({ part }) => part))].map((part) => ({ file, names: part?.names ?? [], frames: drawn.filter((frame) => frame.part === part) }));
  });
  /** The part of this screen that a name stands for in a file, whichever of the screen's files that is in. */
  const written = (file, name) => {
    const imported = app.files.get(file).imported[name];
    if (!imported) return parts.find((part) => part.file === file && part.names.includes(name)) ?? null;
    const to = lead(app, file, imported.from).file;
    const found = to && files.includes(to) ? origin(app, to, imported.original) : null;
    if (!found?.file) return null;
    return parts.find((part) => part.file === found.file && part.names.includes(ownName(app, found))) ?? null;
  };
  const drawn = new Set();
  const read = (part, above) => {
    const say = (frame) => {
      const own = written(part.file, frame.name);
      const word = own ? null : wordFor(app, part.file, frame.name, mark);
      if (word !== null && listed(decor, word)) return [];
      const inside = part.frames.filter((other) => other.parent === frame.at).flatMap(say);
      if (frame.name === "" || (word !== null && listed(through, word))) return inside;
      if (own) {
        drawn.add(own);
        return above.includes(own) ? inside : [...read(own, [...above, own]), ...inside];
      }
      const name = app.files.get(part.file).imported[frame.name]?.original ?? last(frame.name);
      return [`${["*", "default"].includes(name) ? last(frame.name) : name}(${inside.join(" ")})`];
    };
    const tops = part.frames.filter((frame) => frame.parent === null || !part.frames.some((other) => other.at === frame.parent));
    return tops.flatMap(say);
  };
  const said = parts.map((part) => [part, read(part, [part]).join(" ")]);
  const tops = said.filter(([part]) => !drawn.has(part));
  // Which file comes first says nothing about the screen.
  return (tops.length > 0 ? tops : said).map(([, text]) => text).filter(Boolean).sort().join(" | ");
}

/** The outline of every screen, by its name. */
export const outlines = (app, drawing, mark) => new Map([...screensOf(app)].map(([name, files]) => [name, { file: files[0], text: outlineOf(app, files, drawing, mark) }]));

/** The same as marks to be kept. */
export const marksOf = (all, keyOf) => Object.fromEntries([...all].sort(([one], [other]) => (one < other ? -1 : 1)).map(([name, { text }]) => [name, keyOf(`outline\n${text}`).slice(0, 12)]));

/** The screens that are not as they were when these marks were made: changed, new, or gone. */
export function movedSince(marks, now) {
  const names = [...new Set([...Object.keys(marks), ...Object.keys(now)])].sort();
  return names.filter((name) => marks[name] !== now[name]);
}

/** Which conditions something is drawn under, as far as the file says so. */
function casesAt(look, place) {
  const { frames, cases } = look;
  const found = new Set(cases.filter(({ start, end }) => start <= frames[place].start && end > frames[place].start));
  const keys = new Set([...found].map(({ start }) => `case ${start}`));
  for (let at = place; frames[at].parent !== null; at = frames[at].parent) {
    const { name, start } = frames[frames[at].parent];
    if (["If", "Each"].includes(name)) keys.add(`${name} ${start} ${frames[at].beside}`);
  }
  return { keys, leaving: [...found].filter((item) => item.leaves) };
}

const covers = (one, other) => [...other].every((key) => one.has(key));
/** Whether two things may be seen at the same time. Behind the end of a case that leaves there is another one. */
function together(one, other) {
  const left = one.leaving.some(({ start, end }) => !other.keys.has(`case ${start}`) && other.start >= end);
  return !left && (covers(one.keys, other.keys) || covers(other.keys, one.keys));
}

/**
 * Leading buttons beside another one in the same area. `leads` says whether a
 * button that nothing is said of is a leading one: only where it is known who
 * has made it.
 */
export function leadingFindings(facts, { controls, variants, areas }, leads) {
  const { frames } = facts.look;
  const isArea = ({ name }) => areas.some((word) => last(name) === word || new RegExp(`[a-z0-9]${word}$`).test(last(name)));
  const seen = new Map();
  const found = [];
  for (const [place, frame] of frames.entries()) {
    if (!controls.includes(last(frame.name))) continue;
    if (frame.variant === undefined ? !leads(frame.name) : !variants.includes(frame.variant)) continue;
    let at = frame.parent;
    while (at !== null && !isArea(frames[at])) at = frames[at].parent;
    const part = partAt(facts, frame.line);
    const area = at === null ? `part ${part?.line}` : `frame ${at}`;
    const here = { ...casesAt(facts.look, place), start: frame.start };
    const others = seen.get(area) ?? [];
    if (others.some((other) => together(other, here))) found.push({ rule: "two_leading", line: frame.line, detail: `in ${at === null ? (part?.names[0] ?? "this file") : last(frames[at].name)}` });
    seen.set(area, [...others, here]);
  }
  return found;
}
