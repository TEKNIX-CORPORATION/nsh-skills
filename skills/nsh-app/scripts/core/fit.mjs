/**
 * Whether the screens of an app hold together in windows of other sizes and
 * with larger text. The app's own tests are run again at each size; what they
 * bring to the screen comes in as frames, and what is wrong with those is
 * decided here.
 */
import { lead } from "./modules.mjs";

/** Of these the content moves or lies elsewhere, so it may be larger than they are. */
const MOVES = new Set(["scroll", "list"]);
/** These lie on top of everything and stand for themselves. */
const APART = new Set(["modal", "overlay", "popover", "portal"]);
const WORDS = new Set(["text", "input"]);
/** Pictures are cut to their frame on purpose. */
const PICTURES = new Set(["image", "canvas", "svg", "video"]);
/** Points that nobody sees: rounding, the space a font keeps above and below its letters, and a border. */
const SPARE = 2;
const SPARE_BELOW_TEXT = 4;
const LONGEST_EXCERPT = 40;
const MOST_NAMED = 3;
/** Of all the reasons for which tests end early, those that end most of them. */
const MOST_ENDS = 5;
/** So many runs of a test file take a few minutes; an app with more files is measured at fewer sizes. */
const MOST_RUNS = 240;
const FEWEST_SIZES = 3;
/** The usual size, the smallest and large text are enough to see what an app has for one more system only. The first is often a Mac, which has no setting for large text; the others do. */
const SIZES_BESIDE = 3;
const MOST_READ = 3_000;
/** A small phone, for an app that does not say what it is made for. */
const NARROWEST = 360;
const MARGINS = 32;
/** So much of what is pressed has to lie free on one side of a fold: less is no place for a finger. */
const FINGER = 44;
/** A line of small print, the least of a text that somebody can read. */
const LINE = 12;
/** What a device keeps each of its edges for. */
const EDGES = { top: "the clock and the camera", bottom: "its own bar", left: "the camera", right: "the camera" };
/** So many new texts are something new on the screen, where they are at least this share of all that is there. */
const FEWEST_NEW = 3;
const LEAST_SHARE = 1 / 3;
const STILL = "arrives_still";
/** In a comment above a test: it is as it should be there, for a reason that is said. */
const WANTED_STILL = /\bnsh-app:\s*allow\s+arrives_still\s+because\s+(?!\*\/)\S/;
/** What declares the test that a comment stands above, whatever its name is made of. */
const NEXT_TEST = /^\s*test(?:\.(?:only|fails))?(?=\s*\()/;
/**
 * What is noted of what moves, beside what was in view, for the next look to be
 * held against. It says what somebody has seen, so whoever finds nothing there
 * knows that nobody has looked: that there was somebody to look at all; each
 * step that was seen; files and tests that were not seen to their end, and the
 * tests in such files that were; what stood still, by the step it came with
 * and its words; and what was let pass, as nobody could tell since when it is
 * so.
 */
const LOOKED = "(motion looked at)";
const SEEN = "(motion seen) ";
const CUT = "(motion cut) ";
const WHOLE = "(motion whole) ";
const STOOD = "(motion stood still) ";
const PASSED = "(motion not compared) ";
/** So many of the words, and how many there are, tell one thing that has come up from another. */
const MOST_NOTED = 40;
/** What has come up with a step is what had come up with it before where so much of it says the same. */
const LEAST_ALIKE = 1 / 2;

/** Nothing is wrong with the app where one of these is why it was not measured. */
export const NOT_MEASURED = ["no_tests", "no_screens", "no_platform", "unsupported"];

const percent = (text) => `${Math.round(text * 100)} %`;
const nameOf = ({ width, height, text, beside, as }) => `${width}x${height}${text === 1 ? "" : `, text ${percent(text)}`}${beside ? ` on ${as}` : ""}`;
const points = (value) => (typeof value === "number" && Number.isFinite(value) && value >= 1 ? Math.round(value) : null);

/**
 * What an app is made for, by what its manifest says, or else its tests, or
 * else by its having a window. Of several systems with the same sizes the
 * first is measured at all of them, and those `beside` it at a few. An app for
 * a special kind of device is none for the usual ones of the same system.
 */
export function familiesOf({ platforms, kinds = [], window }, texts, families) {
  const known = Object.entries(families).filter(([, { kind }]) => kind === undefined || kinds.includes(kind));
  const special = new Set(known.filter(([, { kind }]) => kind !== undefined).flatMap(([, { names }]) => names));
  const said = (names) => known.flatMap(([family, { names: own, kind }]) => own.filter((name) => names.includes(name) && (kind !== undefined || !special.has(name))).map((as, at) => ({ family, as, beside: at > 0 })));
  const tested = texts.flatMap((text) => [...text.matchAll(/\bplatform\s*:\s*["'`](\w+)["'`]/g)].map((match) => match[1]));
  const found = [said(platforms), said(tested)].find((list) => list.length > 0);
  if (found) return found;
  return window ? Object.entries(families).filter(([, item]) => item.window).map(([family, { names }]) => ({ family, as: names[0], beside: false })) : [];
}

const leastOf = ({ window }) => ({ width: points(window?.minSize?.width), height: points(window?.minSize?.height) });

/** The sizes to measure at, each once, none smaller than the window can be made. */
export function sizesFor({ family, as, beside = false }, design, families) {
  const { sizes, window: windowed = false, kind } = families[family];
  const opens = windowed ? { width: points(design.window?.defaultSize?.width), height: points(design.window?.defaultSize?.height) } : {};
  const least = windowed ? leastOf(design) : {};
  const found = sizes.slice(0, beside ? SIZES_BESIDE : sizes.length).map((item) => {
    const given = { default: opens, smallest: least }[item.size] ?? {};
    // The more a system is zoomed, the fewer points the same window has.
    const atLeast = (side) => Math.max(Math.round((given[side] ?? item[side]) / (item.zoom ?? 1)), least[side] ?? 0);
    return { width: atLeast("width"), height: atLeast("height"), text: item.text, safe: item.safe ?? null, regions: item.regions ?? null, why: item.why };
  });
  const named = found.map((item) => ({ ...item, name: nameOf({ ...item, beside, as }), family, as, device: kind ?? as, beside }));
  return named.filter((item, at) => named.findIndex((other) => other.name === item.name) === at).map((item, at) => ({ ...item, usual: at === 0 }));
}

/** How wide the narrowest window is inside the margins a screen usually has. */
export function roomOf(design, families) {
  const widths = familiesOf(design, [], families).flatMap((family) => sizesFor(family, design, families)).map(({ width }) => width);
  return (widths.length > 0 ? Math.min(...widths) : NARROWEST) - MARGINS;
}

/** Two systems may have a size in common. Then its name says which of them it is. */
function apart(perFamily) {
  const all = perFamily.flat();
  return perFamily.map((sizes) => sizes.map((size) => (all.some((other) => other !== size && other.name === size.name) ? { ...size, name: `${size.name} on ${size.as}` } : size)));
}

/** As many of the sizes as there is time for, taken from every family in turn, and every system at its usual one. */
export function chosen(perFamily, files) {
  const fewest = perFamily.reduce((sum, [first]) => sum + (first.beside ? 1 : FEWEST_SIZES), 0);
  const most = Math.max(fewest, Math.floor(MOST_RUNS / Math.max(1, files)));
  const after = ({ beside }, at) => (beside ? FEWEST_SIZES - 0.5 + at : at);
  const inTurn = perFamily.flatMap((sizes) => sizes.map((item, at) => ({ item, at: after(item, at) }))).sort((a, b) => a.at - b.at).map(({ item }) => item);
  return { sizes: inTurn.slice(0, most), left: inTurn.slice(most) };
}

/**
 * The test files with everything in them that has to be told otherwise in a
 * copy: `turns` are the names of what they load. A helper through which a test
 * opens the app is copied with it; all else is loaded from where it is.
 */
export function copiesOf({ tests, facts, aliases, module }) {
  const names = { files: new Map([...facts.keys()].map((name) => [name, true])), manifest: { exports: {} }, aliases };
  const linked = new Map([...facts].map(([name, { links, loads }]) => [name, [...links, ...loads].map((link) => ({ link, file: lead(names, name, link.from).file }))]));
  const reaches = new Set([...linked].filter(([, links]) => links.some(({ link }) => link.from === module)).map(([name]) => name));
  for (let before = -1; before !== reaches.size; ) {
    before = reaches.size;
    for (const [name, links] of linked) if (links.some(({ file }) => reaches.has(file))) reaches.add(name);
  }
  const copy = (name) => ({
    name,
    text: facts.get(name).text,
    turns: linked.get(name).flatMap(({ link, file }) => {
      if (link.at === undefined) return [];
      const place = { at: link.at, length: link.from.length };
      if (link.from === module) return [{ ...place, to: "harness" }];
      if (reaches.has(file)) return [{ ...place, to: "copy", file }];
      return link.from.startsWith(".") ? [{ ...place, to: "original", spelled: link.from }] : [];
    }),
  });
  const withHelpers = (test) => {
    const found = [test];
    for (const name of found) for (const { file } of linked.get(name)) if (reaches.has(file) && !found.includes(file)) found.push(file);
    return found;
  };
  return tests.filter((name) => reaches.has(name)).map((name) => ({ name, files: withHelpers(name).map(copy) }));
}

const round = (value) => Math.round(value * 10) / 10;
/** Rows of a list have the same thing wrong with them; elsewhere a number tells one control from another, unless it is some record's. */
const nameIn = (id, listed) => (listed ? id.replace(/\d+/g, "#") : id.replace(/[\da-f]{8}-[\da-f-]{27}|[\da-f]{16,}|\d{4,}/gi, "#"));
/** What turns the direction of a line or does not show at all has no place in a sentence of ours. */
const UNSHOWN = /[\p{Cc}\u061c\u200b\u200e\u200f\u2028-\u202e\u2060-\u2069\ufeff]+/gu;
const shorter = (given) => {
  const text = given.replace(UNSHOWN, " ").trim();
  return text.length > LONGEST_EXCERPT ? `${text.slice(0, LONGEST_EXCERPT - 1)}…` : text;
};
const seen = ({ hidden, width, height }) => !hidden && width > 0 && height > 0;
/** What two frames have in common. */
const meet = (one, other) => {
  const [x, y] = [Math.max(one.x, other.x), Math.max(one.y, other.y)];
  return { x, y, width: Math.max(0, Math.min(one.x + one.width, other.x + other.width) - x), height: Math.max(0, Math.min(one.y + one.height, other.y + other.height) - y) };
};
/** What shows for certain of something that is cut off. Nobody says by what: at worst by all that is around it, the `room` it has. */
const showing = (node, room) => (node.clipped ? meet(node, room) : node);
const apartFrom = (one, other) => one.x >= other.x + other.width || one.y >= other.y + other.height || one.x + one.width <= other.x || one.y + one.height <= other.y;

/** How far one frame leaves another, by side; only what is more than nobody sees. */
function beyond(inner, outer, spareBelow = SPARE) {
  const sides = {
    right: [inner.x + inner.width - outer.x - outer.width, SPARE],
    left: [outer.x - inner.x, SPARE],
    bottom: [inner.y + inner.height - outer.y - outer.height, spareBelow],
    top: [outer.y - inner.y, spareBelow],
  };
  return Object.fromEntries(Object.entries(sides).filter(([, [by, least]]) => by > least).map(([side, [by]]) => [side, round(by)]));
}

/**
 * Everything on one screen, by its place, that leaves the box it lies in or
 * the window. What only lies in something that leaves the window, and does so
 * on the same side by no more, is not told of again.
 */
export function leaving({ tree, texts, window }) {
  const found = [];
  const inView = new Set();
  const words = [];
  /** Texts below something without a size of its own, cut off by what is around them. They may hang there for everybody to see, or lie there only to be measured. */
  const doubtful = new Set();
  /** The parts that hold such texts and no other ones: which ones, and whether anything in there has a name. */
  const hanging = [];
  let withId = 0;
  /** Whether there is anything to read or to use in it: nobody misses the rest. */
  const says = new Map();
  const collect = (node, hung) => {
    if (node.hidden) return false;
    const before = [words.length, doubtful.size, withId];
    if (node.id !== null) withId += 1;
    if (node.type === "text" && seen(node)) {
      words.push(node);
      if (hung && node.clipped) doubtful.add(node);
    }
    const inside = node.children.map((child) => collect(child, hung || !seen(node))).some(Boolean);
    if (hung && node.clipped && doubtful.size > before[1] && doubtful.size - before[1] === words.length - before[0]) hanging.push({ node, texts: words.slice(before[0]), named: withId > before[2] });
    says.set(node, !PICTURES.has(node.type) && (WORDS.has(node.type) || node.id !== null || inside));
    return says.get(node);
  };
  tree.forEach((node) => collect(node, false));
  // Which text is which is only known while there are as many as the screen says it has. One that is off the screen may not be among those.
  const showing = words.filter((node) => !doubtful.has(node));
  const named = [words, showing, words.filter((node) => !apartFrom(node, window))].find((list) => list.length === texts.length) ?? [];
  const sizeOf = ({ width, height }) => `${width} ${height}`;
  const sizes = new Set(showing.map(sizeOf));
  // Where the screen has just the others, these do not show. One that is there to be measured is a copy of something that does; a menu that lost its title to the edge of the window is none, and may hold a button.
  const copies = new Set(named === showing ? hanging.filter((part) => !part.named || part.texts.every((node) => sizes.has(sizeOf(node)))).map(({ node }) => node) : []);
  const saying = new Map(named.map((node, index) => [node, texts[index].replace(/\s+/g, " ").trim()]));
  /** What a person would know a part of the screen by. */
  const within = (node) => (saying.has(node) ? [saying.get(node)] : node.children.flatMap(within)).filter(Boolean).slice(0, MOST_NAMED);

  const walk = (node, { box, inWindow, told, ids, kinds, listed }) => {
    if (node.hidden || copies.has(node)) return;
    const apart = APART.has(node.type);
    const path = node.id === null ? ids : [...ids, nameIn(node.id, listed)];
    const below = node.id === null ? [...kinds, node.type] : [node.type];
    let known = apart ? {} : told;
    if (seen(node)) {
      const text = node.type === "text";
      const item = { place: [...path, ...(path.length > 0 ? below.slice(1) : below), `(${node.type})`].join("/"), path, text, words: within(node) };
      if (says.get(node) && !apartFrom(node, window)) inView.add(item.place);
      const add = (of, container, sides) => {
        const [side, by] = Object.entries(sides).sort((a, b) => b[1] - a[1])[0] ?? [];
        if (side && says.get(node)) found.push({ ...item, of, side, by, gone: apartFrom(node, container) });
      };
      if (inWindow || apart) {
        const past = Object.fromEntries(Object.entries(beyond(node, window)).filter(([side, by]) => by > (known[side] ?? 0) + SPARE));
        add("window", window, past);
        known = { ...known, ...past };
      }
      if (box && !apart) add("box", box, beyond(node, box, text ? SPARE_BELOW_TEXT : SPARE));
    }
    const moves = MOVES.has(node.type);
    // What hangs on a point without a size of its own is meant to stand out from it.
    const inside = { box: moves || !seen(node) ? null : node, inWindow: (inWindow || apart) && !moves, told: known, ids: path, kinds: node.id === null ? below : [], listed: listed || moves };
    for (const child of node.children) walk(child, inside);
  };
  for (const node of tree) walk(node, { box: null, inWindow: true, told: {}, ids: [], kinds: [], listed: false });
  return { found, inView };
}

/** What a person would know each part of a screen by: the first of its words, where it is known which text is which. */
function wordsIn(tree, texts, window) {
  const inside = (node, around) => {
    const room = APART.has(node.type) ? window : around;
    if (node.type !== "text" || node.hidden) return node.children.flatMap((child) => inside(child, meet(room, node)));
    const may = seen(node) && !apartFrom(node, window);
    return [{ node, may, does: may && seen(showing(node, room)) }];
  };
  const all = tree.flatMap((node) => inside(node, window));
  // The screen says the words of what shows: not of what has no size, lies outside the window, or is cut off as a whole. An older one says them all.
  // There are at least as many as show for certain and at most as many as may, so that either number leaves no doubt which they are.
  const said = [all.filter(({ does }) => does), all.filter(({ may }) => may), all].find((list) => list.length === texts.length)?.map(({ node }) => node) ?? [];
  const saying = new Map(said.map((node, index) => [node, texts[index].replace(/\s+/g, " ").trim()]));
  const within = (node) => (saying.has(node) ? [saying.get(node)] : node.children.flatMap(within)).filter(Boolean).slice(0, MOST_NAMED);
  return { within, isEmpty: (node) => saying.get(node) === "" };
}

const frameOf = (node) => [node.x, node.y, node.width, node.height].join(" ");
/** Around a control there may be something of just its size: of all these the innermost with a name is the one meant. */
const wraps = (node) => node.children.some((child) => !child.hidden && child.type !== "text" && frameOf(child) === frameOf(node) && (child.id !== null || wraps(child)));
/** Whether something in it goes further than it does itself. */
const past = (node, start, length) => node.children.some((child) => !child.hidden && (child[start] < node[start] - SPARE || child[start] + child[length] > node[start] + node[length] + SPARE));
/** Which way it moves nobody says. What is too long as well moves up and down, and something in it is just too wide. */
const movesSideways = (node) => MOVES.has(node.type) && past(node, "x", "width") && !past(node, "y", "height");
const windowOf = (size) => ({ x: 0, y: 0, width: size.width, height: size.height });

/** Goes through what shows on a screen, with the place of each part. `look` says what holds for all that is in it, or null where there is no need to go on. */
function through(tree, first, look) {
  const walk = (node, ids, kinds, listed, given) => {
    if (node.hidden) return;
    const path = node.id === null ? ids : [...ids, nameIn(node.id, listed)];
    const below = node.id === null ? [...kinds, node.type] : [node.type];
    const inside = look(node, { place: [...path, ...(path.length > 0 ? below.slice(1) : below), `(${node.type})`].join("/"), path }, given);
    if (inside === null) return;
    for (const child of node.children) walk(child, path, node.id === null ? below : [], listed || MOVES.has(node.type), inside);
  };
  for (const node of tree) walk(node, [], [], false, first);
}

/**
 * What is there to be pressed or typed into and lies on a fold, with too
 * little of it on either side. What is longer than that is pressed beside the
 * fold, and what moves sideways is moved away from it.
 */
function onFold({ tree, texts, controls, size }) {
  const folds = (size.regions ?? []).filter(({ kind }) => kind === "division").map(({ bounds: { origin, size: { width, height } } }) => ({ ...origin, width, height }));
  if (folds.length === 0 || !controls) return [];
  const pressed = new Set(controls.map((frame) => frame.join(" ")));
  const window = windowOf(size);
  const free = (node, fold) => (fold.height > fold.width ? Math.max(fold.x - node.x, node.x + node.width - fold.x - fold.width) : Math.max(fold.y - node.y, node.y + node.height - fold.y - fold.height));
  const covers = (node, fold) => Math.min(node.x + node.width, fold.x + fold.width) - Math.max(node.x, fold.x) > SPARE && Math.min(node.y + node.height, fold.y + fold.height) - Math.max(node.y, fold.y) > SPARE;
  const { within } = wordsIn(tree, texts, window);
  const found = [];
  through(tree, true, (node, where) => {
    const control = node.type === "input" || pressed.has(frameOf(node));
    if (control && !wraps(node) && !apartFrom(node, window) && folds.some((fold) => covers(node, fold) && free(node, fold) < FINGER)) {
      found.push({ ...where, words: within(node) });
      return null;
    }
    return movesSideways(node) ? null : true;
  });
  return found;
}

/** What a part has beneath one edge that the device keeps for itself, and what is left of it beside that. */
function partsAt(side, node, size, kept) {
  const [start, length] = side === "top" || side === "bottom" ? ["y", "height"] : ["x", "width"];
  const near = side === "top" || side === "left";
  // As if the edge were the one above: how far away from it the part begins and ends.
  const from = near ? node[start] : size[length] - node[start] - node[length];
  const to = from + node[length];
  return { from, under: Math.min(to, kept) - Math.max(from, 0), free: to - Math.max(from, kept) };
}

/**
 * Whether the words of a text lie there. Its frame says less than that: it is
 * as wide as the row and as high, has the room in it that the text keeps
 * around itself, and nobody says whether the words are in its middle. So only
 * what cannot be otherwise counts. `shown` is what shows of it for certain.
 */
function readThere(side, node, shown, size, kept) {
  const { from, free } = partsAt(side, node, size, kept);
  const { under } = partsAt(side, shown, size, kept);
  if (under <= (side === "top" || side === "bottom" ? SPARE_BELOW_TEXT : SPARE)) return false;
  if (free < LINE) return true;
  // Words begin above and to the left.
  if (side === "bottom") return false;
  if (side === "right") return free < under;
  const centred = side === "left" && Math.abs(node.x - (size.width - node.x - node.width)) <= SPARE;
  return from > SPARE && !centred;
}

/** Whether too little of a control is left to be pressed. One that goes up to the edge itself may keep that room on purpose. */
function pressedThere(side, node, shown, size, kept) {
  const { from, free } = partsAt(side, node, size, kept);
  const { under } = partsAt(side, shown, size, kept);
  return under > SPARE && free < (from > SPARE ? FINGER : FINGER / 2);
}

/** Where the content of what moves up and down begins and ends, and the part it begins with. What waits to be used again has no size. */
function contentOf(node) {
  if (!MOVES.has(node.type) || movesSideways(node)) return null;
  const inside = node.children.filter(seen);
  if (inside.length === 0) return null;
  const first = inside.reduce((one, other) => (other.y < one.y ? other : one));
  return { first, top: first.y, bottom: Math.max(...inside.map(({ y, height }) => y + height)) };
}
/** The same content at the same size, wherever it has been moved to. */
const contentName = (size, { place }, { first }, within) => JSON.stringify([size.name, place, Math.round(first.height), within(first)]);

/** How far down each content has been seen: where it lies when nobody has moved it. */
function restingAt(screens) {
  const lowest = new Map();
  for (const { size, tree, texts, controls } of screens) {
    if (!size.safe || !controls) continue;
    const { within } = wordsIn(tree, texts, windowOf(size));
    through(tree, true, (node, where) => {
      const content = contentOf(node);
      if (!content) return true;
      const name = contentName(size, where, content, within);
      lowest.set(name, Math.max(lowest.get(name) ?? -Infinity, content.top));
      return true;
    });
  }
  return lowest;
}

/**
 * What is there to be read or pressed and lies where the device has a camera,
 * a clock or a bar of its own. What moves away from there is as it should be:
 * content that has been moved up, or can still be, and what moves sideways.
 */
function underCutout({ tree, texts, controls, size }, lowest) {
  // At a size that a test has given the window itself nobody knows what is kept there.
  if (!size.safe || !controls) return [];
  const pressed = new Set(controls.map((frame) => frame.join(" ")));
  const window = windowOf(size);
  const kept = Object.keys(EDGES).filter((side) => size.safe[side] > 0);
  const { within, isEmpty } = wordsIn(tree, texts, window);
  const found = [];
  through(tree, { sides: kept, around: window }, (node, where, given) => {
    if (PICTURES.has(node.type)) return null;
    // What lies on top of everything does not move with what it is written in, nor is it cut off by that.
    const { sides, around } = APART.has(node.type) ? { sides: kept, around: window } : given;
    const shown = showing(node, around);
    const inside = (left) => ({ sides: left, around: meet(around, node) });
    const text = node.type === "text";
    const control = node.type === "input" || (pressed.has(frameOf(node)) && !wraps(node));
    if ((text ? !isEmpty(node) : control) && seen(shown) && !apartFrom(node, window)) {
      const side = sides.find((one) => (text ? readThere : pressedThere)(one, node, shown, size, size.safe[one]));
      if (side) {
        found.push({ ...where, text, words: within(node), side });
        return null;
      }
    }
    if (movesSideways(node)) return inside(sides.filter((side) => side === "top" || side === "bottom"));
    const content = contentOf(node);
    if (!content) return inside(sides);
    const rests = content.top >= node.y - SPARE && content.top >= lowest.get(contentName(size, where, content, within)) - SPARE;
    // It has come to its end, or there is no more of it than has room. What lies above the edge then is the room it keeps below itself.
    const ends = content.bottom <= node.y + node.height + SPARE;
    return inside(sides.filter((side) => (side === "top" ? rests : side === "bottom" ? ends : true)));
  });
  return found;
}

/** What a person would know a part by: its words, and the names around it. */
const partOf = ({ text = false, words, path }) => {
  const named = words.map((word) => `"${shorter(word)}"`).join(", ");
  const what = text ? `the text ${named}`.trim() : named ? `the part with ${named}` : "something";
  return `${what}${path.length > 0 ? ` in ${path.slice(-2).join(" > ")}` : ""}`;
};

function sentence({ item, sizes, screen, level }) {
  const { of, side, by, gone } = item;
  const how = gone && of === "window" ? "is outside the window" : of === "window" ? `leaves the window by ${Math.round(by)} pt (${side})` : `is ${Math.round(by)} pt too ${["left", "right"].includes(side) ? "wide" : "high"} for its box`;
  const [first, ...others] = sizes.map((size) => (size.usual ? `${size.name} (the usual size)` : size.name));
  const more = others.length === 0 ? "" : `, and at ${others.length === 1 ? others[0] : `${others.length} more sizes`}`;
  return `${partOf(item)} ${how} at ${first}${more}${level === "gone" ? ", and was in view there before" : ""}. Seen in ${screen.file} after ${screen.step}`;
}

/**
 * What is wrong with an app by its screens at each size, and what was in view
 * at the usual one. The others are held against that: what stands out of its
 * box there is meant to, so only what is worse than there is told. `before`
 * is what was in view when the work began.
 */
export function judged(screens, before = []) {
  const places = new Map();
  /** What lies where a device has something else, each place once however many sizes and steps show it. */
  const taken = new Map();
  const lowest = restingAt(screens);
  const view = new Set();
  for (const screen of screens) {
    const { size } = screen;
    const told = leaving({ ...screen, window: { x: 0, y: 0, width: size.width, height: size.height } });
    if (size.usual) for (const place of told.inView) view.add(`${size.device} ${place}`);
    for (const item of onFold(screen)) {
      const key = `${size.device} ${item.place} fold`;
      if (!taken.has(key)) taken.set(key, { rule: "on_fold", severity: "error", file: null, line: null, text: `${partOf(item)} lies on the fold at ${size.name}, with less than ${FINGER} pt of it beside the fold. Seen in ${screen.file} after ${screen.step}`, key });
    }
    for (const item of underCutout(screen, lowest)) {
      const key = `${size.device} ${item.place} ${item.side} edge`;
      if (!taken.has(key)) taken.set(key, { rule: "under_cutout", severity: "error", file: null, line: null, text: `${partOf(item)} lies in the ${size.safe[item.side]} pt at the ${item.side} that the device keeps for ${EDGES[item.side]}, at ${size.name}. Seen in ${screen.file} after ${screen.step}`, key });
    }
    for (const item of told.found) {
      const key = `${size.device} ${item.place}`;
      const kept = places.get(key) ?? places.set(key, { window: new Map(), box: new Map() }).get(key);
      if (!(kept[item.of].get(size.name)?.item.by >= item.by)) kept[item.of].set(size.name, { item, screen });
    }
  }
  const seenBefore = new Set(before);
  const wrong = (key, sizes) => {
    const all = [...sizes.values()];
    const usual = all.find(({ screen }) => screen.size.usual)?.item;
    // Nobody can tell a drawer kept outside from a button that has slipped there, but by where it was.
    const lost = usual?.gone && usual.of === "window" && seenBefore.has(key) && !view.has(key);
    // Text that needs more room than it has does so to the right or below; to the other sides it was put there.
    const own = lost || (usual && !usual.gone && (usual.of === "window" || (usual.text && ["right", "bottom"].includes(usual.side))));
    // What is kept outside until it is called for is no more wrong at another size.
    const worse = ({ item, screen }) => !screen.size.usual && item.by > (usual?.by ?? 0) + SPARE && !(item.gone && (usual?.gone || !view.has(key)));
    const counted = all.filter(own ? ({ item }) => item === usual : worse).sort((a, b) => b.item.by - a.item.by);
    return counted.length > 0 ? { ...counted[0], sizes: counted.map(({ screen }) => screen.size), level: lost ? "gone" : own ? "usual" : "other" } : null;
  };
  const findings = [...places].flatMap(([key, { window, box }]) => {
    // One thing that leaves both its box and the window is one thing.
    const found = wrong(key, window) ?? wrong(key, box);
    if (!found) return [];
    const rule = found.level !== "gone" && found.item.text ? "text_cut" : found.item.of === "window" ? "out_of_window" : "out_of_box";
    return [{ rule, severity: "error", file: null, line: null, text: sentence(found), key: `${key} ${found.level}`, size: found.screen.size, same: sameness(rule, found) }];
  });
  return { findings: [...together(findings), ...taken.values()], view: [...view] };
}

const placeOf = ({ width, height, text }) => nameOf({ width, height, text });
/** What makes a mistake on one system the same on another: the place, what it leaves and how far, and the size. */
const sameness = (rule, { item: { place, of, side, by }, screen: { size }, level }) => JSON.stringify([rule, place, level, of, side, Math.round(by), placeOf(size)]);

/** The same mistake on several systems is told in the same words, so that whoever reads it hears of it once. */
function together(findings) {
  const groups = new Map();
  for (const item of findings) groups.set(item.same, [...(groups.get(item.same) ?? []), item]);
  return findings.map(({ same, size, ...finding }) => {
    const [first, ...others] = groups.get(same);
    return others.length === 0 ? finding : { ...finding, text: `${first.text}. The same at ${placeOf(size)} on ${others.map((other) => other.size.as).join(" and ")}` };
  });
}

/** Where it says `test` of those that are meant to be still, right behind the word: by comments, each about the one test below it. */
export function quietIn(text, notes) {
  const places = notes.filter((note) => WANTED_STILL.test(note.text)).flatMap(({ at, text: note }) => {
    // More may be said above a test than this.
    const from = at + note.length + /^(?:\s*\/\/[^\n]*|\s*\/\*[\s\S]*?\*\/)*/.exec(text.slice(at + note.length))[0].length;
    const [declares] = NEXT_TEST.exec(text.slice(from)) ?? [];
    return declares === undefined ? [] : [from + declares.length];
  });
  return [...new Set(places)];
}

/** Whether so much of what is on the screen has come up that it is seen. */
const isMuch = ({ texts, shown }) => texts.length >= FEWEST_NEW && texts.length >= shown * LEAST_SHARE;
/** Whether it only stands there. A few things that move among many are something else that goes on. */
const stands = ({ texts, moving }) => moving < Math.min(FEWEST_NEW, texts.length * LEAST_SHARE);

/** One thing that stood still, as it is noted: the step it came with, how many texts it has, and the first of them. */
const stoodAs = (site, texts) => [site, texts.length, texts.slice(0, MOST_NOTED)];
const STILL_KEY = "still ";
const keyOf = (stood) => `${STILL_KEY}${JSON.stringify(stood)}`;

/**
 * What comes up and is simply there, with nothing that moves, by the test, the
 * step and its words: never by its place among the things that come up with
 * that step, as those may be others the next time. The same thing in several
 * tests is said in the same words, so whoever reads it hears of it once.
 */
export function still(motion, names) {
  const found = [];
  const view = [LOOKED];
  const alikeSo = new Map();
  for (const { test, whole, cases } of motion) {
    const file = names[test];
    if (!whole) view.push(`${CUT}${file}`);
    const times = new Map();
    for (const { name, whole: ended, quiet = false, steps } of cases) {
      times.set(name, (times.get(name) ?? 0) + 1);
      const own = `${file} › ${name}${times.get(name) > 1 ? ` (${times.get(name)})` : ""}`;
      if (!ended) view.push(`${CUT}${own}`);
      else if (!whole) view.push(`${WHOLE}${own}`);
      for (const { step, nth, arrivals } of steps) {
        const site = `${own} › ${step}${nth > 1 ? ` (${nth})` : ""}`;
        view.push(`${SEEN}${site}`);
        for (const arrival of arrivals.filter((one) => isMuch(one) && stands(one))) {
          const stood = stoodAs(site, arrival.texts);
          // Two that say the same are two, such as in two windows.
          const line = `${STOOD}${JSON.stringify(stood)}`;
          alikeSo.set(line, (alikeSo.get(line) ?? 0) + 1);
          view.push(alikeSo.get(line) > 1 ? `${line} (${alikeSo.get(line)})` : line);
          if (!quiet) found.push({ file, own, stood, step, texts: arrival.texts, key: keyOf(stood) });
        }
      }
    }
  }
  const said = ({ step, texts }) => {
    const words = [...new Set(texts.map(shorter).filter(Boolean))].slice(0, MOST_NAMED).map((text) => `"${text}"`).join(", ");
    return `What comes up after ${shorter(step)} is there at once and nothing moves: ${words || `${texts.length} texts`}`;
  };
  const places = new Map();
  for (const item of found) places.set(said(item), [...new Set([...(places.get(said(item)) ?? []), item.file])]);
  const findings = found.map(({ key, ...item }) => {
    const files = places.get(said(item));
    const others = files.length > 1 ? ` and ${files.length - 1} more` : "";
    return { rule: STILL, severity: "reminder", file: null, line: null, text: `${said(item)}. Seen in ${files[0]}${others}`, key, place: item };
  });
  return { findings, view: [...new Set(view)] };
}

/**
 * Whether somebody whose look came to this `view` could not have seen what is
 * known by this key, as nothing was told of its test: that it is not among
 * what they found says nothing then. What stays within its frame is measured
 * with every test, and is known wherever this step was.
 */
export function unseenBy(view, rule, key) {
  // The keys of the other rules are words of the app, whatever they begin with.
  if (rule !== STILL) return false;
  const [site] = JSON.parse(key.slice(STILL_KEY.length));
  if (!view.includes(LOOKED)) return true;
  if (view.includes(`${SEEN}${site}`)) return false;
  const of = (kind) => view.some((line) => line.startsWith(kind) && site.startsWith(`${line.slice(kind.length)} › `));
  return of(CUT) && !of(WHOLE);
}

/** How much two things that have come up say the same, as a share of the one that says more. */
function alike([, one, first], [, other, second], worded) {
  const left = second.map(worded);
  const same = first.map(worded).filter((text) => {
    const at = left.indexOf(text);
    if (at >= 0) left.splice(at, 1);
    return at >= 0;
  }).length;
  return same / Math.min(MOST_NOTED, Math.max(one, other));
}

/**
 * Which of the things that stood still before each finding is, if any: one
 * that came with the same step of the same test and says the same for the most
 * part, where a figure, such as a time, may be another one by now. Each is
 * only one of them, and the two that are most alike are taken first, in
 * whatever order they came up; of several that are so without their figures,
 * those that are so with them.
 */
function sameAsBefore(findings, stood) {
  const known = new Map();
  const free = new Set(stood);
  const pairs = findings.flatMap((finding) => {
    const { stood: now } = finding.place;
    return stood.filter(([site]) => site === now[0]).map((then) => ({ finding, then, share: alike(now, then, (text) => nameIn(text, true)), just: alike(now, then, (text) => text) }));
  });
  for (const { finding, then } of pairs.filter(({ share }) => share >= LEAST_ALIKE).sort((a, b) => b.share - a.share || b.just - a.just)) {
    if (known.has(finding) || !free.has(then)) continue;
    known.set(finding, then);
    free.delete(then);
  }
  return known;
}

/**
 * Of what stands still, what can be held against the work. Without a note
 * (`before` is null) that is all of it, as with every other rule. With one,
 * what stood still at the same step before keeps the name it had then, and
 * everything else at a step that was seen then is new. A step that nobody came
 * to although the test, or the file, was seen to its end is new as well, and
 * so is what stands still there, unless the very same stood still somewhere
 * else before. All else is let pass, and counted.
 */
export function comparable({ findings, view }, before) {
  if (before === null) return { findings: findings.map(({ place, ...finding }) => finding), passed: 0, view };
  const known = new Set(before);
  const stood = before.filter((line) => line.startsWith(STOOD)).map((line) => JSON.parse(line.slice(STOOD.length).replace(/ \(\d+\)$/, "")));
  const words = new Set(stood.map(([, ...said]) => JSON.stringify(said)));
  const same = sameAsBefore(findings, stood);
  const fresh = [];
  const passed = [];
  for (const item of findings) {
    const { place, ...finding } = item;
    const { file, own, stood: [site, ...said] } = place;
    const key = same.has(item) ? keyOf(same.get(item)) : finding.key;
    const seen = known.has(`${SEEN}${site}`);
    const cut = known.has(`${CUT}${own}`) || (known.has(`${CUT}${file}`) && !known.has(`${WHOLE}${own}`));
    if (!known.has(LOOKED) || known.has(`${PASSED}${key}`) || (!seen && (cut || words.has(JSON.stringify(said))))) passed.push(finding.key);
    else fresh.push({ ...finding, key, ...(!seen && { text: `${finding.text}. No test had shown it when the work began` }) });
  }
  return { findings: fresh, passed: passed.length, view: [...view, ...passed.map((key) => `${PASSED}${key}`)] };
}

/** What the tests load, so that those that open the app can be copied: all of the app is read only where they do it through a helper. */
async function readTests({ apps, scanner }, root, { files, tests, aliases }, module) {
  const texts = await apps.read(root, [...tests, ...files]);
  const opens = [...texts].filter(([, text]) => text?.includes(module)).map(([name]) => name);
  const wanted = opens.every((name) => tests.includes(name)) ? opens : [...new Set([...tests, ...files])];
  if (wanted.length > MOST_READ) return { ok: false, code: "too_large" };
  const read = await scanner.look(root, wanted);
  if (!read.ok) return read;
  const said = tests.map((name) => texts.get(name) ?? "");
  const copies = copiesOf({ tests: tests.filter((name) => read.value.has(name)), facts: read.value, aliases, module });
  // A `test` that the file has made itself has nothing of what the toolchain's has.
  const notesOn = ({ imported, look }) => (Object.hasOwn(imported, "test") ? (look?.notes ?? []) : []);
  const marked = ({ turns, ...file }) => ({ ...file, turns: [...turns, ...quietIn(file.text, notesOn(read.value.get(file.name))).map((at) => ({ at, length: 0, to: "quiet" }))] });
  return { ok: true, copies: copies.map(({ name, files }) => ({ name, files: files.map(marked) })), texts: said };
}

/** The size a screen was at: a test may have given the window one of its own. Null for one that the window cannot have. */
function sizeAt(size, at, { sizes, design, families }) {
  if (at === null) return size;
  const { window: windowed } = families[size.family];
  const [width, height] = at.map(points);
  const least = windowed ? leastOf(design) : {};
  if (!width || !height || width < (least.width ?? 0) || height < (least.height ?? 0)) return null;
  const own = { ...size, width, height, safe: null, regions: null, usual: false };
  // One with a fold is another screen: a test that only gives the size has none.
  return sizes.find((other) => other.as === size.as && !other.regions && other.width === width && other.height === height && other.text === size.text) ?? { ...own, name: nameOf(own) };
}

/** Which names a test may give for its system to be run at these sizes: one that is measured for itself is not run for another too. */
function namesFor({ family, as }, sizes, families) {
  const others = new Set(sizes.filter((size) => size.as !== as).map((size) => size.as));
  return families[family].names.filter((name) => !others.has(name));
}

/** Where tests end early, and at which sizes: what comes after that nobody has seen there. */
function endsOf(files, sizes) {
  const reasons = new Map();
  for (const { size, ends } of files) {
    for (const why of ends) {
      const reason = reasons.get(why) ?? reasons.set(why, { why, tests: 0, at: new Set() }).get(why);
      reason.tests += 1;
      reason.at.add(size);
    }
  }
  const most = [...reasons.values()].sort((a, b) => b.tests - a.tests || (a.why < b.why ? -1 : 1)).slice(0, MOST_ENDS);
  return most.map(({ why, tests, at }) => ({ why, tests, sizes: sizes.filter((_, index) => at.has(index)).map(({ name }) => name) }));
}

/** Runs the app's tests at each size and says what does not hold together there. `before` is what was in view when the work began, or null where nobody noted it. */
export async function fitStep(deps, { path, root, job, untouched = false, before = null, onChild }) {
  const { apps, fit, scanner, sizing, auditRules } = deps;
  const without = (code) => ({ ran: false, code, findings: [] });
  if (!fit.capabilities().measure || !scanner.capabilities().look) return without("unsupported");
  const project = await apps.project(root);
  const { tests, design, large } = project;
  const readable = (names) => names.filter((name) => !large.includes(name));
  if (tests.length === 0) return without("no_tests");
  const read = await readTests(deps, root, { files: readable(project.files), tests: readable(tests), aliases: project.aliases }, `${auditRules.platform}/test`);
  if (!read.ok) return without(read.code);
  if (read.copies.length === 0) return without("no_screens");
  const families = familiesOf(design, read.texts, sizing.families);
  if (families.length === 0) return without("no_platform");
  const { sizes, left } = chosen(apart(families.map((family) => sizesFor(family, design, sizing.families))), read.copies.length);
  const asked = sizes.map((size) => ({ ...size, names: namesFor(size, sizes, sizing.families) }));
  const seenAt = await fit.measure({ toolchain: path, root, job, tests: read.copies, sizes: asked, untouched, motion: true, onChild });
  // The runs of all sizes are told as they come. What is wrong at several is told of the most telling one.
  const inOrder = [...seenAt.screens].sort((one, other) => one.size - other.size);
  const screens = inOrder.flatMap(({ size: index, test, at = null, ...screen }) => {
    const size = sizeAt(sizes[index], at, { sizes, design, families: sizing.families });
    return size ? [{ ...screen, size, file: read.copies[test].name }] : [];
  });
  // A test written for one size may well end early at another. That it cannot be run at all, even at the usual size, is told.
  const closed = seenAt.files.filter(({ size, failed, again }) => failed && !again && sizes[size].usual).map(({ test }) => read.copies[test].name);
  const shown = new Set(screens.map((screen) => screen.size));
  const seen = {
    sizes: sizes.filter((size) => shown.has(size)).map(({ name }) => name),
    // Nothing could be opened at some of them, such as a fold with a toolchain that knows of none.
    left: [...left, ...sizes.filter((size) => !shown.has(size))].map(({ name }) => name),
    screens: screens.length,
    tests: seenAt.files.reduce((sum, { tests: count }) => sum + count, 0),
    stopped: seenAt.files.reduce((sum, { stopped }) => sum + stopped, 0),
    stopped_at: endsOf(seenAt.files, sizes),
    not_run: [...new Set(closed)],
    for_others: seenAt.other,
  };
  const code = !seenAt.ran ? seenAt.code : screens.length > 0 ? null : closed.length > 0 || seen.stopped > 0 ? "failed" : "no_screens";
  const { findings, view } = judged(screens, code === null ? (before ?? []) : []);
  if (!seenAt.motion) return { ran: code === null, code, findings, view, seen: { ...seen, motion: "not_seen" } };
  const names = read.copies.map(({ name }) => name);
  const moving = comparable(still(seenAt.motion, names), before);
  // What ended early was looked at up to there.
  const missed = seenAt.motion.filter(({ whole, cases }) => !whole || cases.some((one) => !one.whole)).map(({ test }) => names[test]);
  const none = missed.length > 0 && seenAt.motion.every(({ cases }) => cases.every(({ steps }) => steps.length === 0));
  const motion = none ? "not_seen" : missed.length > 0 ? "partly_seen" : before !== null && !before.includes(LOOKED) ? "not_compared" : "seen";
  return { ran: code === null, code, findings: [...findings, ...moving.findings], view: [...view, ...moving.view], seen: { ...seen, motion, ...(missed.length > 0 && { motion_missed: missed }), ...(moving.passed > 0 && { motion_not_compared: moving.passed }) } };
}
