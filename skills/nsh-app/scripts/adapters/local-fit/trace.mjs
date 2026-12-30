/**
 * What the toolchain prints with `--trace`: all that the apps of a test told the
 * platform to draw, picture by picture. This is a text for people, and may be
 * another one with the next version. So the run comes with a small app of our
 * own of which it is known what moves: whoever cannot see it there sees
 * nothing.
 *
 * The trace does not say which test, which app and which of several like steps
 * a picture is about. The harness tells on the other output what begins and
 * ends. There the toolchain says of each time that an app draws how many items
 * that were: so before a mark there are as many pictures as were told of. With
 * each mark the harness tells how often each app has drawn by then.
 *
 * Nothing is guessed. A test counts when all of it could be followed: one step
 * at a time, and between two marks one app alone that can have drawn anything,
 * which is how nearly all tests are. Where one thing is in doubt nothing of
 * that test is told, and where the two outputs do not fit together nothing of
 * the whole file.
 */
import { createHash } from "node:crypto";

/** What goes on for as long as somebody does something, or changes the room and not what is in it: there things belong in their place at once. */
const STEADY = new Set(["type", "compose", "clear", "paste", "hover", "scroll", "wheel", "drag", "dragAndHold", "down", "setViewport", "setReservedRegions", "setColorScheme", "setKeyboardHeight", "setLocaleSettings"]);
/** These come back when what they wait for is there, and leave alone what still moves. Every other step waits until nothing does, but no longer than `PATIENCE`. */
const HASTY = new Set(["wait", "waitFor", "waitUntil", "runFor", "fastForward"]);
const PATIENCE = 2000;
const HEAD = /^── .*: (\d+) items?$/;
/** Told each time an app draws, also when that changes nothing and there is no picture of it. */
const COMMIT = /^perf commit: .*, (\d+) mount items?, \d+ nodes$/;
/** Each line of a picture. */
const ITEM = /^ {3}[A-Z]\w*(?: \{.*\}|\(.*\))$/;
/** A line that is one of a picture, wherever it stands. */
const DRAWN = /^ {3}(?:[A-Z]\w* \{ \w+: |(?:Layout)?Animation\()/;
/** What the toolchain says of a test, or of what makes one ready, whose time was over. It goes on all the same, into the ones after it. */
const LATE = /^ {4}(?:\w+: )?[\w ]+ did not end in \d+ ms$/;
/** So many signs of a text are told, and of what a step is about. A figure is one of them, however long: two texts that differ in their figures only end at the same place. */
const FIRST = /^(?:\d+|\D){0,80}/u;
const FIRST_OF_STEP = /^(?:\d+|\D){0,60}/u;
/** So much of a figure is told. */
const LONG_FIGURE = /(\d{20})\d+/g;
const QUOTED = /"(?:[^"\\]|\\.)*"/g;

const SIGNS = { n: " ", r: " ", t: " ", 0: "" };
/** A text as it is on the screen: each sign that was written with a backslash is read once. */
const plain = (text) => text.replace(/\\(?:u\{([\da-f]{1,6})\}|(.))/gi, (_, code, sign) => (code ? String.fromCodePoint(Math.min(parseInt(code, 16), 0x10ffff)) : (SIGNS[sign] ?? sign)));
/** Whether there is anything to read in it: not where it is only space, or signs that nobody sees. */
const says = (text) => /[^\s\p{Cc}\p{Cf}]/u.test(text);
const hashed = (text) => createHash("sha256").update(text).digest("hex");
/** Letters that are the same for the same text, whatever the figures in it are, and figures that are only for this one: whoever holds two against each other without their figures can do so here, too. */
const marked = (text) => hashed(text.replace(/\d+/g, "#")).slice(0, 8).replace(/\d/g, (digit) => "ghijklmnop"[digit]) + String(parseInt(hashed(text).slice(0, 12), 16));
/** Not all of a long text, but another one for each: two that begin alike are not the same. */
const short = (text, first = FIRST) => {
  const [begins] = first.exec(text);
  const told = begins.replace(LONG_FIGURE, "$1");
  return begins.length < text.length ? `${told} ${marked(text)}` : told;
};
/** `runFor` for "clock.runFor". */
const methodOf = (begins) => /^[\w.]*/.exec(begins)[0].split(".").at(-1);
/** A step by what is done, with what, and in which window where it was one that the test has named. */
const shown = ({ begins, window }) => {
  const [, called, word = ""] = /^(\S*)(?: (.*))?$/s.exec(begins);
  return [called, ...(word === "" ? [] : [short(word, FIRST_OF_STEP)]), ...(window === undefined ? [] : ["in", short(window, FIRST_OF_STEP)])].join(" ");
};
/** An animation as it is written, without the parts of it that turn or pulse on without an end: those only say that the app is waiting. Those that are done several times are called otherwise after this. */
function endingIn(line) {
  let text = line;
  for (let at = text.lastIndexOf(LOOP); at >= 0; at = text.lastIndexOf(LOOP)) {
    let [depth, end] = [0, at + LOOP.length - 1];
    do depth += { "{": 1, "}": -1 }[text[end++]] ?? 0;
    while (depth > 0 && end < text.length);
    const own = text.slice(at, end);
    text = text.slice(0, at) + (/, iterations: None, reset: \w+ \}$/.test(own) ? "" : own.replace(LOOP, AGAIN)) + text.slice(end);
  }
  return text;
}
const LOOP = "Loop {";
const AGAIN = "Again {";
/** The values that begin to change here and take time to do so. */
const begun = (text) => [...text.matchAll(/\b(?:Run|Start) \{ node: (\d+), (?:animation: \d+, )?driver: (?:Timing \{ [^}]*?\bduration_ms: ([\d.]+)|(Spring|Decay))/g)].filter(([, , ms, free]) => free || Number(ms) > 0).map(([, value]) => value);
/** So many steps that wait until nothing moves are over before something is that takes this long. */
const stepsIn = (ms) => Math.max(1, Math.ceil(ms / PATIENCE));
/** The same of an animation, as if all of it came one after the other. What is done several times may take any time. */
const lastsFor = (text) => (text.includes(AGAIN) ? ALWAYS : stepsIn([...text.matchAll(/\b(?:(?:duration|delay)_ms: |Delay\()([\d.]+)/g)].reduce((sum, [, ms]) => sum + Number(ms), 0)));
/** Whether the layout takes time to change so: by how long, or by a spring, which takes as long as it does. */
const takesTime = (line, how) => {
  const [, curve, ms] = new RegExp(`\\b${how}: Some\\(LayoutTransition \\{ curve: (\\w+).*?\\bduration_ms: ([\\d.]+)`).exec(line) ?? [];
  return Number(ms) > 0 || /Spring/.test(curve);
};
/** What a style says of how something is shown, and of how that changes. */
const SHOWN = /\bopacity: ([\d.]+), .*?\btransform: \[(.*?)\], tint_color: /;
const CHANGES = /, transition: Some\(Transition \{ properties: TransitionProps\((\d+)\), duration: ([\d.]+), .*?, spring: (\w+)/;
const PLAYS = /, animation: Some\((KeyframeAnimation \{ .*?\bduration: ([\d.]+), .*?\biterations: Some\((\d+)\))/;
/** Of what a style can change over time, by its bits. */
const [OPACITY, TRANSFORM] = [2, 4];

/*
 * Pictures of an app are counted, and what goes on is noted by the last one in
 * which it did. That it is over is only known where the trace says so.
 */
const ALWAYS = Infinity;
/** What goes on ends with this picture: the one before was the last in which it did. */
const ends = (all, one, app) => {
  if (all.get(one) === ALWAYS) all.set(one, app.at - 1);
};
/** Whether a value has changed over time in this picture or after it, by itself or by what it is worked out from. */
const runs = ({ app, running }, value, from, seen = new Set()) => running.get(value) >= from || (!seen.has(value) && seen.add(value) && (app.from.get(value) ?? []).some((other) => runs({ app, running }, other, from, seen)));
/** Whether something has moved this part, by itself or by what it is bound to now, in this picture or after it. */
const isMoved = (action, part, from) => action.running.get(part) >= from || part.bindings.some((value) => runs(action, value, Math.max(from, part.bound)));
/** Something begins to change this value, or to move this part. */
const begin = ({ app, action }, one, lasts = 1) => {
  action.running.set(one, ALWAYS);
  app.lasts.set(one, lasts);
};

/** Each line of the trace that says something here: what it begins with, and what it does to the app. */
const LINES = [
  [/^Create \{ id: (\d+), kind: (\w+)/, ({ app, action, batch }, [, id, kind]) => {
    const part = { kind, parent: null, text: "", bindings: [], bound: 0, place: null, style: null, plays: null, window: false, slides: false, shaded: false, over: false, out: false, deleted: false };
    app.parts.set(id, part);
    action.made.add(part);
    batch.made.add(part);
    if (batch.eased) begin({ app, action }, part);
  }],
  // Put somewhere else over time, or put twice at once: first to where the thing was that it takes the place of, and from there to its own.
  [/^Frame \{ id: (\d+), (x: [^,]*, y: [^,]*)/, ({ app, action, batch }, [, id, place]) => {
    const part = app.parts.get(id);
    if (!part) return;
    if (batch.glides && (batch.put.has(part) || (part.place !== null && part.place !== place))) begin({ app, action }, part);
    part.place = place;
    batch.put.add(part);
  }],
  [/^ViewStyle \{ id: (\d+)/, ({ app, action, batch, line }, [, id]) => {
    const part = app.parts.get(id);
    const [, opacity, transform] = SHOWN.exec(line) ?? [];
    if (!part || opacity === undefined) return;
    // The first look of something new is there at once. One that has not said how it looks is shown as it is.
    const before = part.style ?? (batch.made.has(part) ? null : { opacity: "1.0", transform: "" });
    const [, bits = 0, ms = 0, spring] = CHANGES.exec(line) ?? [];
    const changes = (bit, one, other) => (Number(bits) & bit) !== 0 && one !== other;
    if (before && (Number(ms) > 0 || spring === "Some") && (changes(OPACITY, before.opacity, opacity) || changes(TRANSFORM, before.transform, transform))) begin({ app, action }, part);
    const [, plays = null, each, times] = PLAYS.exec(line) ?? [];
    if (plays !== part.plays && Number(each) > 0) begin({ app, action }, part, stepsIn(each * times));
    Object.assign(part, { style: { opacity, transform }, plays });
  }],
  // What is in it, or the page or dialog that it is, comes and goes through a shader.
  [/^ShaderTransition \{ id: (\d+), duration: (?!0ns)/, ({ app, action }, [, id]) => {
    if (app.parts.has(id)) begin({ app, action }, app.parts.get(id));
  }],
  [/^NavShader \{ id: (\d+), shader: (\w+)/, ({ app }, [, id, shader]) => {
    if (app.parts.has(id)) app.parts.get(id).shaded = shader === "Some";
  }],
  [/^Insert \{ parent: (\d+), child: (\d+)/, ({ app }, [, above, id]) => {
    const part = app.parts.get(id);
    if (!part) return;
    part.parent = app.parts.get(above) ?? null;
    part.out = false;
    // A second screen comes in from the side, over the first.
    if (part.kind === "Screen") part.over = [...app.parts.values()].some((other) => other !== part && other.kind === "Screen" && other.parent === part.parent && !other.out);
  }],
  [/^Remove \{ id: (\d+)/, ({ app }, [, id]) => {
    if (app.parts.has(id)) app.parts.get(id).out = true;
  }],
  [/^Delete \{ id: (\d+)/, ({ app, action }, [, id]) => {
    const part = app.parts.get(id);
    if (!part) return;
    // What goes when the test is over goes or not, as it happens: it has been there.
    if (says(part.text) && !action.of?.over) action.gone.push(part);
    ends(action.played, part, app);
    part.deleted = true;
    app.parts.delete(id);
  }],
  [/^Text \{ id: (\d+), text: "((?:[^"\\]|\\.)*)"/, ({ app, batch }, [, id, written]) => {
    const part = app.parts.get(id);
    if (!part) return;
    const text = plain(written);
    // Something to read where there was nothing: whether the part itself is new makes no difference to whoever looks.
    if (!says(part.text) && says(text)) batch.fresh.add(part);
    part.text = text;
  }],
  [/^AnimationBindings \{ id: (\d+), bindings: \[(.*)\]/, ({ app, action }, [, id, bound]) => {
    const part = app.parts.get(id);
    if (!part) return;
    // What it was bound to until now may have moved it: when a movement is over it is taken off.
    if (isMoved(action, part, 0)) action.moved.set(part, app.at - 1);
    part.bindings = [...bound.matchAll(/, (\d+)\)/g)].map(([, value]) => value);
    part.bound = app.at;
  }],
  [/^Animation\(Create\w+ \{ node: (\d+)(.*)/, ({ app }, [, value, rest]) => app.from.set(value, [...rest.matchAll(/\bNode\((\d+)\)|\b(?:input|parent|source|value_node): (\d+)\b/g)].map(([, one, other]) => one ?? other))],
  [/^Animation\(Start(?:Composite \{ animation: (\d+), key: (\d+))?/, ({ app, action, line }, [, id, key]) => {
    const text = endingIn(line);
    const values = begun(text);
    for (const value of values) begin({ app, action }, value, lastsFor(text));
    if (id === undefined) return;
    app.started.set(id, values);
    app.keyed.set(key, id);
  }],
  // Stopped before its time, or put back to where it was. One that has come to its end by itself is not told of.
  [/^Animation\((?:StopAnimation \{ animation|ResetComposite \{ (key)): (\d+)/, ({ app, action }, [, key, said]) => {
    const id = key ? app.keyed.get(said) : said;
    for (const value of app.started.get(id) ?? []) ends(action.running, value, app);
    app.started.delete(id);
  }],
  // Stopped where it is, or set to a value of its own, it moves no more.
  [/^Animation\((?:Set|Stop) \{ node: (\d+)/, ({ app, action }, [, value]) => ends(action.running, value, app)],
  [/^LayoutAnimation\(/, ({ batch, line }) => {
    batch.eased = takesTime(line, "create");
    batch.glides = takesTime(line, "update");
  }],
  [/^ModalConfig \{ id: (\d+)/, ({ app, action, line }, [, id]) => {
    const part = app.parts.get(id);
    if (!part) return;
    part.slides = !/\banimation: None\b/.test(line);
    // What was under a dialog comes back as that goes, in the same window.
    if (part.slides && !part.window && line.includes("closing: true")) action.closing.add(part);
  }],
  // A window is written like a dialog, and nothing in it slides.
  [/^Command \{ id: (\d+), command: Desktop\(OpenWindow\(/, ({ app }, [, id]) => {
    if (app.parts.has(id)) app.parts.get(id).window = true;
  }],
  [/^NativeProps \{ id: (\d+), props: Video\(/, ({ app, action, line }, [, id]) => {
    const part = app.parts.get(id);
    if (!part) return;
    const bare = line.replace(QUOTED, '""');
    if (bare.includes("source: Some(") && bare.includes("paused: false")) action.played.set(part, ALWAYS);
    else ends(action.played, part, app);
  }],
];

const pathOf = (part) => {
  const path = [];
  for (let at = part; at && !path.includes(at); at = at.parent) path.push(at);
  return path;
};
const windowOf = (path) => path.find(({ window }) => window) ?? null;
/** What a text is held against: all there is to read in the same window, or on the same screen of a stack. */
const roomOf = (path) => path.find(({ kind, window }) => window || kind === "Screen") ?? null;
/** Where it was put, or taken from: the nearest thing around it that was there before and still is. */
const placeOf = (path, made) => path.find((part) => !part.deleted && !made.has(part)) ?? null;

function drawn(state, lines) {
  const { app, action } = state;
  const batch = { fresh: new Set(), made: new Set(), put: new Set(), eased: false, glides: false };
  app.at += 1;
  for (const line of lines) {
    for (const [begins, does] of LINES) {
      const found = begins.exec(line);
      if (!found) continue;
      does({ app, action, batch, line }, found);
      break;
    }
  }
  // What comes up when the test is over is there or not, as it happens. What it brought before may still begin to move.
  if (batch.fresh.size === 0 || action.of?.over) return;
  const rooms = new Map();
  for (const part of batch.fresh) {
    const path = pathOf(part);
    // It has gone again, or says nothing any more, before anybody saw it.
    if (!says(part.text) || part.deleted || path.some(({ out }) => out)) continue;
    const room = roomOf(path);
    if (!rooms.has(room)) rooms.set(room, []);
    rooms.get(room).push({ part, path, text: part.text });
  }
  if (rooms.size === 0) return;
  const all = [...app.parts.values()].filter(({ text }) => says(text)).map(pathOf).filter((path) => !path.some(({ out }) => out)).map(roomOf);
  // Once a dialog has gone, nothing comes back with it any more.
  const closing = new Set([...action.closing].filter(({ out, deleted }) => !out && !deleted).map((part) => windowOf(pathOf(part))));
  for (const [room, texts] of rooms) action.batches.push({ at: app.at, texts, closing, shown: all.filter((other) => other === room).length });
}

/** What came up with one step, and how much of it moved: known once the app does something else, as what is made in one go may start to move in the next. */
function arrivalsOf(action) {
  const { steady, made, moved, played, gone, batches } = action;
  if (steady) return [];
  const isDialog = (part) => made.has(part) && part.kind === "Modal" && !part.window;
  // A clip that plays moves what has come up around it, and not what came up elsewhere at the same time, or when it stood already.
  const around = (at) => new Set([...played].filter(([, last]) => last >= at).flatMap(([clip]) => pathOf(clip).filter((above) => above !== clip && made.has(above))));
  const moves = ({ at, closing }) => {
    const clips = around(at);
    return ({ path }) => (closing.has(windowOf(path)) && !path.some(isDialog)) || path.some((part) => clips.has(part) || moved.get(part) >= at || isMoved(action, part, at) || (isDialog(part) && (part.slides || part.shaded)) || (made.has(part) && part.over));
  };
  // A list that is made anew for one more row has brought that row: what was there and is there again, in the same place, has not come up.
  const left = new Map();
  for (const part of gone) left.set(part.text, [...(left.get(part.text) ?? []), pathOf(part)]);
  const isNew = ({ text, path }) => {
    const same = left.get(text) ?? [];
    const at = same.findIndex((before) => roomOf(before) === roomOf(path) && placeOf(before, made) === placeOf(path, made));
    if (at >= 0) same.splice(at, 1);
    return at < 0;
  };
  return batches.flatMap((batch) => {
    const texts = batch.texts.filter(isNew);
    return texts.length > 0 ? [{ texts: texts.map(({ text }) => short(text)), shown: batch.shown, moving: texts.filter(moves(batch)).length }] : [];
  });
}

/** An app from when it begins to be opened. It is `open` from the first count it is in, and `torn` from where it has drawn something that nobody has seen. */
const newApp = (id) => ({ id, parts: new Map(), from: new Map(), started: new Map(), keyed: new Map(), lasts: new Map(), at: 0, commits: 0, open: false, torn: false, now: null });
/** One test as it goes on. Of one that is `lost` nothing is told. */
const newCase = () => ({ name: null, quiet: false, lost: false, over: false, actions: [] });
/** What may still move when the next step begins, as the one before has not waited for its end, or not for so long. Whatever comes up in it moves with it. */
function goingOn({ now, lasts }) {
  const waited = now && !now.held && !HASTY.has(methodOf(now.begins));
  const left = [...(now?.running ?? [])];
  if (waited) for (const [value] of left) lasts.set(value, lasts.get(value) - 1);
  return new Map(left.filter(([value]) => lasts.get(value) > 0));
}
const newAction = ({ begins, window, held = false, off = false }, app, of) => ({ app, of, begins, window, held, off, steady: STEADY.has(methodOf(begins)), arrivals: null, made: new Set(), moved: new Map(), running: goingOn(app), played: new Map(), closing: new Set(), gone: [], batches: [] });

/** Nothing more comes under this step: what it has brought can be told, and what that was found by is let go. */
function settle(action) {
  if (!action || action.arrivals) return;
  action.arrivals = action.off ? [] : arrivalsOf(action);
  for (const kept of ["made", "moved", "running", "played", "closing", "gone", "batches"]) action[kept] = null;
}

/** Not all of this step could be followed, and so not all of its test. */
function miss(action) {
  if (action?.of) action.of.lost = true;
}

/** A test as it is told, with what each of its steps has brought. */
function told({ name, quiet, lost, actions }) {
  const times = new Map();
  const steps = [];
  for (const action of lost ? [] : actions.filter(({ off }) => !off)) {
    const step = shown(action);
    const nth = (times.get(step) ?? 0) + 1;
    times.set(step, nth);
    steps.push({ step, nth, arrivals: action.arrivals });
  }
  return { name, whole: !lost, ...(quiet && { quiet }), steps };
}

/**
 * Reads both outputs of a run as they come in, and says at its `end` what came
 * up in each test of its file. A test is `whole` when it got to its own end and
 * all of it could be followed; of any other only its name is told. The file is
 * `whole` when these are all the tests it has: it was run to its end and could
 * be read, or has nothing to run and ended well (`passed`). Of any other file
 * nothing is told, nor of a run that did not end by itself (`cut`). What comes
 * out is the same whichever of the outputs is ahead.
 */
export function createReader(mark) {
  const file = { ended: false, skips: false, declared: [], cases: [], current: null };
  /** The outputs do not fit together, or something goes on whose time was over: nobody can say from where, so nothing of this file is believed. */
  let broken = false;
  const apps = new Map();
  /** The steps that go on, by their app and their number in it. */
  const steps = new Map();
  /** What the harness has told and is not dealt with yet, in its order, with the number of items for each time that something was drawn. */
  const marks = [];
  /** How many items were drawn each time since pictures were last taken up. */
  const drawings = [];
  /** The lines of each picture that nobody has taken up yet, in their order. */
  const pictures = [];
  let block = null;

  /** These apps have drawn something, and nobody can say which of them, and so what it is about. */
  const lose = (some) => {
    if (file.current) file.current.lost = true;
    for (const app of some) {
      app.torn = true;
      miss(app.now);
    }
  };
  const close = (ended) => {
    const { current } = file;
    file.current = null;
    if (!current) return;
    current.over = true;
    current.lost ||= !ended;
    if (current.name !== null) file.cases.push(current);
  };

  /**
   * Takes up what was drawn before a mark, which tells how often each app had
   * drawn just before it was made (`drew`) and just after that (`since`).
   * While a step goes on the toolchain may keep pictures to itself: where there
   * are several at once all is left for the mark at which the last of them is
   * over. False where some of it is still to be printed.
   */
  const counted = ({ app: id, number, drew, since = drew }) => {
    const [least, most] = [drew, since].map((all) => new Map(all));
    for (const app of apps.values()) {
      if (!app.open || least.has(app.id)) continue;
      // The toolchain has closed it. While a test goes on that is only as the time of it was over, whatever it says of its end.
      if (file.current) file.current.lost = true;
      for (const [step, action] of steps) if (action.app === app) steps.delete(step);
    }
    if ([...steps.keys()].some((step) => step !== `${id} ${number}`)) return true;
    if (pictures.length < drawings.length) return false;
    const sizes = drawings.splice(0);
    const theirs = pictures.splice(0, sizes.length);
    const more = (app) => (most.get(app.id) ?? Infinity) - app.commits;
    const those = sizes.length > 0 ? [...apps.values()].filter((app) => more(app) > 0) : [];
    // Those of one app are printed as they were drawn, those of several in any order.
    const plain = those.length === 1;
    const listed = (all) => String(plain ? all : all.sort((one, other) => one - other));
    // Not each time that is counted is told of as well.
    if (listed(theirs.map(({ length }) => length)) !== listed(sizes) || those.reduce((sum, app) => sum + more(app), 0) < sizes.length) broken = true;
    else if (plain) for (const lines of theirs) drawn({ app: those[0], action: those[0].now }, lines);
    else if (those.length > 0) lose(those);
    for (const app of apps.values()) {
      if (least.has(app.id)) Object.assign(app, { commits: least.get(app.id), open: true });
      else {
        settle(app.now);
        apps.delete(app.id);
      }
    }
    return true;
  };

  const begins = (said) => {
    // What is done before and after all the tests, or to clear up after one, belongs to none of them.
    const of = said.idle ? null : (file.current ??= newCase());
    if (said.begins === "open") apps.set(said.app, newApp(said.app));
    const app = apps.get(said.app) ?? { ...newApp(said.app), torn: true };
    const action = newAction(said, app, of);
    of?.actions.push(action);
    // Of several that go on at once nobody can say which has brought what. Nor is it known what the app has drawn since the first of them began, and that may be about the step before.
    if (steps.size > 0) [action, app.now].forEach(miss);
    settle(app.now);
    app.now = action;
    if (app.torn) lose([app]);
    steps.set(`${said.app} ${said.number}`, action);
  };
  const ended = ({ app: id, number, failed }) => {
    const step = `${id} ${number}`;
    const action = steps.get(step);
    if (!action) return;
    steps.delete(step);
    if (action.begins !== "open") return;
    // It was never open for anybody, whatever it has drawn before that.
    if (failed) action.arrivals = [];
    // A toolchain that does not count has nothing that could be held against the pictures.
    else if (!apps.has(id)) broken = true;
  };
  const tell = (said) => {
    if (said.declares !== undefined) file.declared.push(said.declares);
    if (said.skips) file.skips = true;
    // Something whose time was over still goes on: what it does may come at any time after this.
    if (said.stray) broken = true;
    // Another test begins, with what makes it ready. What was made ready before and never led to one belongs to none.
    if (said.fresh) {
      close(false);
      file.current = newCase();
    }
    if (said.case !== undefined) Object.assign((file.current ??= newCase()), { name: said.case, quiet: Boolean(said.quiet) });
    if (said.over !== undefined) {
      // It has not waited for these.
      for (const action of steps.values()) miss(action);
      close(said.over);
    }
    if (said.ended) file.ended = true;
    if (said.begins !== undefined) begins(said);
    else if (said.number !== undefined) ended(said);
  };
  /** Deals with all that was told, up to a mark before which something was drawn that is still to come. */
  const goOn = (last = false) => {
    while (marks.length > 0) {
      const [said] = marks;
      if (said.items !== undefined) {
        drawings.push(said.items);
        marks.shift();
        continue;
      }
      // Its next words may be about this one: that an app has drawn once more by now, or that it was only a question and no step. How often each app had drawn is told with a question as well.
      const next = marks.findIndex((one, at) => at > 0 && one.items === undefined);
      if (next < 0 && !last) return;
      const { since, asked } = marks[next] ?? {};
      if (since || asked) {
        marks.splice(next, 1);
        if (since) said.since = since;
        else marks[0] = { drew: said.drew, since: said.since };
        continue;
      }
      if (said.drew && !counted(said)) return;
      marks.shift();
      tell(said);
    }
  };

  /** A picture is there with the last of its lines. Nothing else is printed within one, and one more line of its kind after it says that not all of them were its own. */
  const printed = (text) => {
    if (block) {
      if (!ITEM.test(text)) return void (broken = true);
      block.lines.push(text.slice(3));
      if (block.lines.length < block.items) return;
      pictures.push(block.lines);
      block = null;
      return;
    }
    const [, items] = HEAD.exec(text) ?? [];
    if (Number(items) > 0) block = { items: Number(items), lines: [] };
    else if (DRAWN.test(text)) broken = true;
  };
  const heard = (text) => {
    const [, items] = COMMIT.exec(text) ?? [];
    if (Number(items) > 0) marks.push({ items: Number(items) });
    if (LATE.test(text)) broken = true;
    const at = text.indexOf(mark);
    if (at < 0) return;
    try {
      marks.push(JSON.parse(text.slice(at + mark.length)));
    } catch {
      // It may have been anything, such as the beginning of another test.
      broken = true;
    }
  };
  /** Only lines that have come to their end are read. What is left of each output is a line of which a part may be missing. */
  const rest = new Map();
  const linewise = (does) => (text) => {
    const lines = ((rest.get(does) ?? "") + text).split("\n");
    rest.set(does, lines.pop());
    lines.forEach(does);
    goOn();
  };
  return {
    /** What the run prints as its result, with the pictures. */
    print: linewise(printed),
    /** What it says beside that. */
    hear: linewise(heard),
    end({ passed = false, cut = false } = {}) {
      goOn(true);
      // They are closed with the run.
      counted({ drew: [] });
      // One that was cut short may have had more to say of any of them, and a picture that nobody was told of, or that is not there, may be any of those before it.
      const fits = !broken && !cut && !block && ![...rest.values()].some(Boolean) && pictures.length + drawings.length === 0;
      // Where all of them are left out nothing is run, and so nothing is told of an end.
      if (!fits || !file.ended) return { whole: fits && passed && file.skips && file.declared.length === 0, cases: [] };
      for (const app of apps.values()) settle(app.now);
      const cases = file.cases.map(told);
      // Those that never began, as what comes before each of them went wrong.
      const names = cases.map(({ name }) => name);
      for (const name of file.declared) {
        if (names.includes(name)) names.splice(names.indexOf(name), 1);
        else cases.push({ name, whole: false, steps: [] });
      }
      return { whole: true, cases };
    },
  };
}

/** An app of which it is known what moves, in each of the ways in which that is written, and a test that opens it. */
export const PROBE = {
  "probe.tsx": `import { createAnimatedValue, createMotion, mount, signal, Text, View } from "nsh";
const at = signal(0);
const x = createAnimatedValue(0);
const three = (all: string) => ["one", "two", "three"].map((name) => <Text>{all + name}</Text>);
function Moved() {
  const motion = createMotion({ enter: "fadeInUp" });
  return <View style={motion.style}>{three("moved ")}</View>;
}
function next() {
  at.set(at() + 1);
  if (at() === 3) x.timing(9, { duration: 40 });
}
function App() {
  return (
    <View>
      <View testID="on" onPress={next}><Text>on</Text></View>
      {() => (at() === 1 ? <Moved /> : null)}
      {() => (at() === 2 ? <View>{three("still ")}</View> : null)}
      <View style={{ translate: [x, 0] }}>{() => (at() === 3 ? three("slid ") : null)}</View>
      <View class={at() === 4 ? "opacity-100 transition duration-40" : "opacity-0 transition duration-40"}>{() => (at() === 4 ? three("faded ") : null)}</View>
      {() => (at() === 5 ? <View sharedElement="card" style={{ height: 90 }}>{three("grown ")}</View> : <View sharedElement="card" style={{ height: 9 }} />)}
      {() => (at() === 6 ? <View style={{ animationName: "bounce", animationDuration: 40, animationIterationCount: 1 }}>{three("bounced ")}</View> : null)}
    </View>
  );
}
mount(() => <App />);
`,
  "probe.test.tsx": `import { open, test } from "./harness";
test("probe", async () => {
  const app = await open("./probe.tsx", { width: 400, height: 400 });
  for (let at = 0; at < 6; at += 1) await app.press("id:on");
});
`,
};

const KNOWN = {
  whole: true,
  cases: [{ name: "probe", whole: true, steps: [
    { step: "open", nth: 1, arrivals: [{ texts: ["on"], shown: 1, moving: 0 }] },
    ...["moved", "still", "slid", "faded", "grown", "bounced"].map((all, index) => ({ step: "press id:on", nth: index + 1, arrivals: [{ texts: ["one", "two", "three"].map((name) => `${all} ${name}`), shown: 4, moving: all === "still" ? 0 : 3 }] })),
  ] }],
};

/** Whether what was seen of the probe is what is known of it, and so whether the others can be believed. */
export const believable = (seen) => JSON.stringify(seen) === JSON.stringify(KNOWN);
