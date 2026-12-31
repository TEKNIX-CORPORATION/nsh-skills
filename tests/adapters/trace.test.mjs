import assert from "node:assert/strict";
import { test } from "node:test";
import { believable, createReader, PROBE } from "../../skills/nsh-app/scripts/adapters/local-fit/trace.mjs";
import { PICTURES } from "../fakes/probe.mjs";

/**
 * The two outputs of a run of which all lines are given in the order in which
 * they came about: what is drawn, and beside it what the harness says. As the
 * harness does, that tells of each open app how often it has drawn so far; and
 * as the toolchain does, each picture is told of there as it is drawn. It is of
 * the app that has begun a step last, or of the one that `by(app)` says. The
 * apps of a test are closed when it is over: seen from the next one that
 * begins, and from the end. A picture that is called "alone" is printed and
 * nothing more.
 */
/** What the toolchain says when an app has drawn. */
const told = (items) => `perf commit: 9 ops, 9µs (list js 9µs), ${items} mount items, 9 nodes`;
function outputsOf(all, mark) {
  const lines = all.split("\n");
  const last = lines.pop();
  const [out, err] = [[], []];
  const apps = new Map();
  let own = null;
  const counts = () => [...apps].filter(([, { open }]) => open).map(([id, { commits }]) => [id, commits]);
  for (const line of lines) {
    const [, does, id, items] = /^@(by|shut|tells|counts|since) (\d+)(?: (\d+))?$/.exec(line) ?? [];
    if (does === "by") own = Number(id);
    else if (does === "shut") apps.get(Number(id)).open = false;
    else if (does === "counts" || does === "since") apps.get(Number(id)).commits += 1;
    else if (does === "tells") err.push(told(items));
    if (does === "since") err.push(tell({ since: counts() }));
    if (does) continue;
    // A line of a picture is the toolchain's, whatever words of the app are in it.
    const at = line.startsWith("   ") ? -1 : line.indexOf(mark);
    let said = null;
    try {
      said = at < 0 ? null : JSON.parse(line.slice(at + mark.length));
    } catch {
      // Nobody can read it.
    }
    if (at < 0) {
      const [, label, items] = /^── (.*): (\d+) items?$/.exec(line) ?? [];
      if (items && label !== "alone") {
        apps.get(own).commits += 1;
        err.push(told(items));
      }
      (line.startsWith("perf ") ? err : out).push(line);
      continue;
    }
    if (said?.fresh || said?.ended) for (const app of apps.values()) if (app.own) app.open = false;
    if (said?.begins) own = said.app;
    if (said?.begins === "open") apps.set(own, { commits: 0, open: false, own: !said.idle });
    if (said?.done && !apps.get(said.app).was) Object.assign(apps.get(said.app), { open: true, was: true });
    err.push(said && !["drew", "declares", "skips", "asked"].some((key) => key in said) ? `${mark}${JSON.stringify({ ...said, drew: counts() })}` : line.replace(',"drew":null', ""));
  }
  return [out, err].map((some) => some.map((line) => `${line}\n`).join("")).map((some, at) => (at === 0 ? some + last : some));
}
/** What is drawn from here on is of this app. */
const by = (app, ...lines) => [`@by ${app}`, ...lines];
/** The toolchain says that so many items were drawn; an app is counted to have drawn once more; the same just after the mark before it, as the harness tells it; an app is closed. */
const [tells, counts, since, shut] = [(items) => `@tells 0 ${items}`, (app) => `@counts ${app}`, (app) => `@since ${app}`, (app) => `@shut ${app}`];

/** Read as it comes in: `turns` says of which output there is more next, and how much. */
function readBy(turns, [out, err], mark, ended) {
  const reader = createReader(mark);
  const at = { print: 0, hear: 0 };
  const all = { print: out, hear: err };
  for (const [of, size] of turns) {
    reader[of](all[of].slice(at[of], at[of] + size));
    at[of] += size;
  }
  for (const of of ["print", "hear"]) reader[of](all[of].slice(at[of]));
  return reader.end(ended);
}

/** All of a run at once. Whichever of its outputs is ahead, it comes to the same. */
function seenIn(all, mark, ended) {
  const outputs = outputsOf(all, mark);
  const [seen, ...others] = [[["print", Infinity]], [["hear", Infinity]], Array.from({ length: 200 }, (_, at) => [at % 3 ? "print" : "hear", 41 + 17 * (at % 7)])].map((turns) => readBy(turns, outputs, mark, ended));
  for (const other of others) assert.deepEqual(other, seen);
  return seen;
}

/** Lines as the toolchain prints them, shortened where they go on, and between them those of the harness. */
const MARK = "[[nsh-fit 0a1b2c3d]] ";
const tell = (said) => `${MARK}${JSON.stringify({ size: 0, test: 0, ...said })}`;
/** Another test begins, by itself or with what makes it ready. */
const begin = (name, more) => tell({ fresh: true, case: name, ...more });
const over = tell({ over: true });
const finish = tell({ ended: true });
const made = (id, kind, parent = 2) => [`Create { id: ${id}, kind: ${kind} }`, `Insert { parent: ${parent}, child: ${id}, before: None }`];
const said = (id, text) => `Text { id: ${id}, text: ${JSON.stringify(text)}, content: 400x17 @ 0,0 }`;
const words = (from, parent, ...texts) => texts.flatMap((text, i) => [...made(from + i * 4, "Text", parent), said(from + i * 4, text)]);
const draw = (label, ...lines) => [`── ${label}: ${lines.length} items`, ...lines.map((line) => `   ${line}`)].join("\n");
const timing = (value, ms = "240.0") => `Animation(StartComposite { animation: 2, key: 2, spec: Sequence([Run { node: ${value}, driver: Timing { to: 0.0, duration_ms: 0.0, easing: Bezier(0.16, 1.0, 0.3, 1.0), delay_ms: 0.0 } }, Run { node: ${value}, driver: Timing { to: 1.0, duration_ms: ${ms}, easing: EaseInOut, delay_ms: 0.0, frame_rate: None } }]) })`;
const binds = (id, ...values) => `AnimationBindings { id: ${id}, bindings: [${values.map((value, at) => `(${at ? `Transform(${at})` : "Opacity"}, ${value})`).join(", ")}] }`;
const modal = (id, animation = "Slide", more = "closing: false") => `ModalConfig { id: ${id}, config: ModalConfig { animation: ${animation}, presentation: FullScreen, window: 1, ${more} } }`;
const window = (id, name) => `Command { id: ${id}, command: Desktop(OpenWindow(OpenWindow { options: WindowOptions { id: "${name}", kind: Normal } })) }`;

/** A step as the harness tells it, with what is drawn meanwhile. */
const act = (app, number, begins, ...drawn) => [tell({ app, number, begins }), ...drawn, tell({ app, number, done: true })];
const value = (id) => `Animation(CreateValue { node: ${id}, value: 0.0 })`;
const HOME = act(1, 1, "open", draw("open(App.tsx)", ...made(2, "View", 1), ...words(4, 2, "Home"), value(5)));
const text = (...lines) => `${lines.flat(Infinity).join("\n")}\n`;
const whole = (...lines) => text(tell({ declares: "a" }), begin("a"), ...lines, over, finish);
const read = (...lines) => seenIn(whole(...lines), MARK);
/** Of each test whether it was seen whole, and its steps. */
const casesOf = ({ cases }) => cases.map(({ name, whole: ended, steps }) => [name, ended, steps.map(({ step }) => step)]);
/** What came up in each step, as [new, there, moving]. */
const came = (...lines) => read(...lines).cases[0].steps.map(({ step, nth, arrivals }) => [`${step} ${nth}`, ...arrivals.map(({ texts, shown, moving }) => [texts.length, shown, moving])]);
/** The same of one step after the first look: `[new, there, moving]`. */
const next = (...drawn) => came(HOME, act(1, 2, "press id:next", ...drawn))[1][1];
const moves = [binds(30, 5), timing(5)];
const frame = "Frame { id: 4, x: 0, y: 0, w: 14, h: 14 }";
const panel = (id = 30) => [...made(id, "View"), ...words(id + 2, id, "One", "Two", "Three")];

test("what comes up with a step is told with its words, and with how many texts there are then", () => {
  const seen = read(HOME, told(0), act(1, 2, "press id:next", draw("press(id:next)", ...words(40, 2, "One", "Two"))), act(1, 3, "press id:none", draw("press(id:none)", "Frame { id: 4, x: 0, y: 0, w: 400, h: 17 }")));
  assert.deepEqual(seen, { whole: true, cases: [{ name: "a", whole: true, steps: [
    { step: "open", nth: 1, arrivals: [{ texts: ["Home"], shown: 1, moving: 0 }] },
    { step: "press id:next", nth: 1, arrivals: [{ texts: ["One", "Two"], shown: 3, moving: 0 }] },
    { step: "press id:none", nth: 1, arrivals: [] },
  ] }] });
  assert.deepEqual(seenIn("", MARK), { whole: false, cases: [] });
});

test("each way in which NSH moves something counts, and what takes no time does not", () => {
  assert.deepEqual(next(draw("press(id:next)", ...panel())), [3, 4, 0]);
  assert.deepEqual(next(draw("press(id:next)", timing(5), ...panel(), binds(30, 5))), [3, 4, 3]);
  assert.deepEqual(next(draw("press(id:next)", timing(5, "0.0"), ...panel(), binds(30, 5))), [3, 4, 0], "as it is for somebody who has asked for less motion");
  assert.deepEqual(next(draw("press(id:next)", "Animation(StartComposite { animation: 2, key: 2, spec: Run { node: 5, driver: Spring { to: 1.0, stiffness: 170.0 } } })", ...panel(), binds(30, 5))), [3, 4, 3]);
  const math = [value(7), "Animation(CreateMath { node: 9, op: Mul, a: Node(7), b: Node(5) })"];
  assert.deepEqual(next(draw("press(id:next)", ...math, timing(5), ...panel(), binds(30, 9))), [3, 4, 3], "a value that is worked out from it");
  const layout = (ms, name = "create") => `LayoutAnimation(LayoutAnimation { ${name}: Some(LayoutTransition { curve: EaseInEaseOut, property: Opacity, duration_ms: ${ms}, delay_ms: 0.0 }) })`;
  assert.deepEqual([layout("300.0"), layout("0.0"), layout("300.0", "update")].map((line) => next(draw("press(id:next)", line, ...panel()))[2]), [3, 0, 0]);
});

test("what moves elsewhere is no answer to what has come up", () => {
  const head = [timing(5), ...made(20, "View"), ...words(21, 20, "Head"), binds(20, 5)];
  assert.deepEqual(next(draw("press(id:next)", ...head, ...panel())), [4, 5, 1], "only the head of the page moves");
  assert.deepEqual(next(draw("press(id:next)", timing(5), ...panel(), binds(4, 5))), [3, 4, 0], "or something that was there before");
});

test("what turns, pulses or goes round without an end only says that the app waits", () => {
  assert.deepEqual(next(draw("press(id:next)", "Animation(StartComposite { animation: 2, key: 4, spec: Loop { child: Run { node: 5, driver: Timing { to: 1.0, duration_ms: 900.0 } }, iterations: None, reset: true } })", ...panel(), binds(30, 5))), [3, 4, 0]);
  assert.deepEqual(next(draw("press(id:next)", ...panel(), "ViewStyle { id: 30, style: ViewStyle { opacity: 1.0, animation: Some(KeyframeAnimation { keyframes: Pulse, duration: 2000.0, iterations: None }) } }")), [3, 4, 0]);
});

test("a second screen slides over the first, is judged by itself, and the first one of an app does not slide", () => {
  const app = (number = 1) => act(number, 1, "open", draw("open(App.tsx)", ...made(2, "View", 1), ...made(56, "Screen"), ...words(4, 56, "a", "b", "c", "x", "y")));
  const pushed = act(1, 2, "press id:open", draw("press(id:open)", ...made(80, "Screen"), ...words(90, 80, "d", "e", "f")));
  const inIt = act(1, 3, "press id:more", draw("press(id:more)", ...words(120, 80, "g", "h", "i")));
  assert.deepEqual(came(app(), pushed, inIt, app(2)), [["open 1", [5, 5, 0]], ["press id:open 1", [3, 3, 3]], ["press id:more 1", [3, 6, 0]], ["open 2", [5, 5, 0]]]);
});

test("a dialog slides in, and what was under it comes back as it goes; a window is written like one and is none", () => {
  const main = act(1, 1, "open", draw("open(App.tsx)", ...made(2, "Modal", 1), modal(2), ...made(3, "View"), ...words(4, 3, ..."abcdefghijkl"), window(2, "main")));
  const over = (id, animation, ...more) => draw("press(id:ask)", ...made(id, "Modal", 3), modal(id, animation), ...words(id + 2, id, "One", "Two", "Three"), ...more);
  assert.deepEqual(came(main), [["open 1", [12, 12, 0]]], "the app's own window");
  assert.deepEqual([over(80, "Slide"), over(80, "Fade"), over(80, "None")].map((drawn) => came(main, act(1, 2, "press id:ask", drawn))[1][1]), [[3, 15, 3], [3, 15, 3], [3, 15, 0]]);
  assert.deepEqual(came(main, act(1, 2, "press id:ask", over(80, "Slide", window(80, "inspector"))))[1][1], [3, 3, 0], "a second window has only itself to be held against");
  assert.deepEqual(came(main, act(1, 2, "press id:ask", over(80, "Slide")), act(1, 3, "press id:ok", draw("press(id:ok)", modal(80, "Slide", "closing: true"), ...words(120, 3, "x", "y", "z"))))[2][1], [3, 18, 3]);
});

test("a video moves what came with it while it plays, and not when it stands", () => {
  const video = (paused, source = 'Some("https://a.b/paused: false.mp4")') => draw("press(id:next)", ...panel(), ...made(60, "Video", 30), `NativeProps { id: 60, props: Video(VideoProps { source: ${source}, poster: None, paused: ${paused}, muted: true }) }`);
  assert.deepEqual([video("false"), video("true"), video("false", "None")].map((drawn) => next(drawn)[2]), [3, 0, 0]);
  const plays = 'NativeProps { id: 60, props: Video(VideoProps { source: Some("a"), paused: false }) }';
  assert.equal(next(draw("press(id:next)", ...panel(), ...made(60, "Video", 4), plays))[2], 0, "one in another place");
  assert.equal(next(draw("press(id:next)", ...panel(), ...made(58, "View"), ...made(60, "Video", 58), plays))[2], 0, "one that came at the same time beside it");
  assert.equal(next(draw("press(id:next)", ...made(28, "View"), ...made(30, "View", 28), ...words(32, 30, "One", "Two", "Three"), ...made(60, "Video", 28), plays))[2], 3, "both in something that has come up");
});

test("texts that were empty and now say something have come up like new ones, and empty ones are not there", () => {
  const empty = act(1, 1, "open", draw("open(App.tsx)", ...made(2, "View", 1), ...words(4, 2, "Home", "", " ", "")));
  const filled = draw("waitFor(text:One)", said(8, "One"), said(12, "Two"), said(16, "Three"));
  assert.deepEqual(came(empty, act(1, 2, "waitFor text:One", filled)), [["open 1", [1, 1, 0]], ["waitFor text:One 1", [3, 4, 0]]]);
  const blank = act(1, 1, "open", draw("open(App.tsx)", ...made(2, "View", 1), ...words(4, 2, "Home", "\n", "\t \n", "x"), 'Text { id: 16, text: "\\u{200b}", content: 0x0 @ 0,0 }'));
  assert.deepEqual(came(blank, act(1, 2, "waitFor text:One", filled)), [["open 1", [1, 1, 0]], ["waitFor text:One 1", [3, 4, 0]]], "however the space is written");
  assert.deepEqual(came(HOME, act(1, 2, "press id:up", draw("press(id:up)", said(4, "Home 2")))), [["open 1", [1, 1, 0]], ["press id:up 1"]], "one that says something else was there all the time");
});

test("a list that is made anew for one more row has brought only that row", () => {
  const list = (from, ...rows) => [...made(from, "View"), ...words(from + 1, from, ...rows)];
  const first = act(1, 2, "press id:list", draw("press(id:list)", ...list(30, "a", "b", "b", "c")));
  const again = draw("press(id:add)", "Remove { id: 30 }", ...list(60, "new", "a", "b", "b", "c"), ..."30 31 35 39 43".split(" ").map((id) => `Delete { id: ${id} }`));
  assert.deepEqual(came(HOME, first, act(1, 3, "press id:add", again))[2], ["press id:add 1", [1, 6, 0]]);
});

test("what is taken away in one place says nothing of what comes up in another one", () => {
  const list = (id, above) => [...made(id, "View", above), ...words(id + 2, id, "Name", "Status", "Date")];
  const gone = (id) => ["Remove { id: %d }", "Delete { id: %d }"].flatMap((line) => (line.startsWith("R") ? [id] : [id, id + 2, id + 6, id + 10]).map((at) => line.replace("%d", at)));
  const home = act(1, 1, "open", draw("open(App.tsx)", ...made(2, "View", 1), ...made(10, "View"), ...made(12, "View"), ...list(30, 10)));
  const step = (...drawn) => came(home, act(1, 2, "press id:next", draw("press(id:next)", ...drawn)))[1].slice(1);
  assert.deepEqual(step(...list(60, 10), ...gone(30)), [], "the same list, made anew");
  assert.deepEqual(step(...list(60, 12), ...gone(30)), [[3, 3, 0]], "another part of the page");
  const other = step(...gone(30), ...made(50, "Modal"), modal(50), ...list(60, 50), window(50, "inspector"));
  assert.deepEqual(other, [[3, 3, 0]], "another window");
  const beside = act(1, 1, "open", draw("open(App.tsx)", ...made(2, "View", 1), ...list(30, 2)));
  const opens = act(1, 2, "press id:next", draw("press(id:next)", ...gone(30), ...made(50, "Modal"), modal(50), ...list(60, 50), window(50, "inspector")));
  assert.deepEqual(came(beside, opens)[1].slice(1), [[3, 3, 0]], "also where that hangs at the very place the list has left");
});

test("what moved with its step has moved, whatever becomes of it later", () => {
  const shows = act(1, 2, "press id:next", draw("press(id:next)", timing(5), ...panel(), binds(30, 5)));
  const later = act(1, 3, "press id:stop", draw("press(id:stop)", binds(30), "Text { id: 32, text: \"Uno\", content: 1x1 @ 0,0 }"));
  const [, seen] = read(HOME, shows, later).cases[0].steps;
  assert.deepEqual([seen.arrivals[0].moving, seen.arrivals[0].texts[0]], [3, "One"]);
});

test("what starts to move in the next go of the same step belongs to it, before or after, and never to another step", () => {
  const shows = draw("press(id:next)", ...panel(), binds(30, 5));
  const starts = draw("press(id:next)", timing(5));
  assert.deepEqual(next(shows, starts), [3, 4, 3]);
  assert.deepEqual(next(draw("press(id:next)", timing(5), ...made(30, "View"), binds(30, 5)), draw("press(id:next)", ...words(32, 30, "One", "Two", "Three"))), [3, 4, 3], "the box came first");
  const steps = came(HOME, act(1, 2, "press id:next", shows), act(1, 3, "press id:next", starts));
  assert.deepEqual(steps.slice(1), [["press id:next 1", [3, 4, 0]], ["press id:next 2"]], "also where both have the same name");
});

test("what is drawn while nobody does anything belongs to the last step", () => {
  assert.deepEqual(came(HOME, act(1, 2, "press id:next"), draw("press(id:next)", ...panel()), act(1, 3, "wait")), [["open 1", [1, 1, 0]], ["press id:next 1", [3, 4, 0]], ["wait 1"]]);
});

test("typing, scrolling and another size of the window bring nothing that would have to move", () => {
  for (const [name, label] of [["type id:search", "type(id:search, an)"], ["scroll id:list", "scroll(id:list, 200)"], ["setViewport", "setViewport(390, 844)"], ["keyboard.type", "type(an)"]]) {
    assert.deepEqual(came(HOME, act(1, 2, name, draw(label, ...panel())), act(1, 3, "waitFor text:x", draw("waitFor(text:x)", ...words(90, 2, "x")))), [["open 1", [1, 1, 0]], [`${name} 1`], ["waitFor text:x 1", [1, 5, 0]]], label);
  }
});

test("two apps are kept apart, whichever is worked with", () => {
  const other = act(2, 1, "open", draw("open(App.tsx)", ...made(2, "View", 1), ...words(4, 2, "Home", "b", "c", "d")));
  const press = (app, number) => act(app, number, "press id:next", draw("press(id:next)", ...panel()));
  assert.deepEqual(came(HOME, other, press(1, 2), press(2, 2)), [["open 1", [1, 1, 0]], ["open 2", [4, 4, 0]], ["press id:next 1", [3, 4, 0]], ["press id:next 2", [3, 7, 0]]]);
});

test("what an app draws by itself while the test goes on with another one is told with its own last step, and held against its own screen", () => {
  const twelve = act(2, 1, "open", draw("open(B.tsx)", ...made(2, "View", 1), ...words(4, 2, ..."abcdefghijkl")));
  const next = (number) => act(2, number, "press id:next", by(1, draw("press(id:start)", ...words(60, 2, "One", "Two", "Three"))));
  assert.deepEqual(came(HOME, act(1, 2, "press id:start"), twelve, next(2)), [["open 1", [1, 1, 0]], ["press id:start 1", [3, 4, 0]], ["open 2", [12, 12, 0]], ["press id:next 1"]]);
  // It draws just as much as the other one does with the next step of the same name.
  const same = [...next(2), ...act(2, 3, "press id:next", draw("press(id:next)", ...words(60, 2, "One", "Two", "Three")))];
  assert.deepEqual(came(HOME, act(1, 2, "press id:start"), twelve, same).slice(1), [["press id:start 1", [3, 4, 0]], ["open 2", [12, 12, 0]], ["press id:next 1"], ["press id:next 2", [3, 15, 0]]]);
});

/** Two apps in one test, and another test after it with an app of its own. */
const TWO = [HOME, act(2, 1, "open", draw("open(B.tsx)", ...made(2, "View", 1), ...words(4, 2, "b", "c"), value(7)))];
const open = (app) => act(app, 1, "open", draw("open(App.tsx)", ...made(2, "View", 1), ...words(4, 2, "a", "b", "c")));
const after = [over, begin("b"), open(3), act(3, 2, "press id:next", draw("press(id:next)", ...panel()))];
const AFTER = ["b", true, ["open", "press id:next"]];

test("where two apps have drawn between the same two marks nobody says whose is what, whatever they have drawn: that test is not seen whole, and the next one is", () => {
  const three = words(60, 2, "One", "Two", "Three");
  const drawing = (...lines) => read(...TWO, act(2, 2, "press id:b", ...lines), after);
  const pairs = [[three, words(60, 2, "Uno", "Dos", "Tres")], [three, three], [[...three, binds(60, 5)], [...three, binds(60, 7)]], [[said(4, "Start")], [frame]], [["Command { id: 1, command: Desktop(SetQuitOnRequest(false)) }"], three]];
  for (const [one, other] of pairs) {
    for (const lines of [[by(1, draw("b", ...one)), by(2, draw("b", ...other))], [by(2, draw("b", ...other)), by(1, draw("b", ...one))]]) {
      const seen = drawing(...lines);
      assert.deepEqual([seen.whole, ...casesOf(seen)], [true, ["a", false, []], AFTER], one.join());
    }
  }
  assert.deepEqual(casesOf(drawing(by(1, draw("b", ...three)))), [["a", true, ["open", "open", "press id:b"]], AFTER], "one that has not drawn is not asked");
  const [large, small] = [draw("alone", ...panel()), draw("alone", ...three.slice(0, 6))];
  assert.deepEqual(casesOf(drawing(tells(11), counts(1), tells(6), counts(2), small, large)), [["a", false, []], AFTER], "they may be printed in another order");
});

test("an app that is open for all tests and draws at the same time as another one takes the test with it that goes on just then", () => {
  const both = (...lines) => casesOf(seenIn(text(idle(TWO), begin("0"), open(5), over, begin("a"), ...lines, over, begin("b"), open(3), over, begin("c"), act(1, 3, "press id:c", draw("press(id:c)", ...panel(90))), over, finish), MARK));
  const drawn = [by(1, draw("b", ...panel())), by(2, draw("b", ...panel()))];
  assert.deepEqual(both(...drawn), [["0", true, ["open"]], ["a", false, []], ["b", true, ["open"]], ["c", false, []]], "though none of its own steps has brought it");
  assert.deepEqual(both(by(1, draw("b", ...panel()))), [["0", true, ["open"]], ["a", true, []], ["b", true, ["open"]], ["c", true, ["press id:c"]]]);
  assert.deepEqual(casesOf(seenIn(text(idle(TWO), ...drawn, begin("a"), over, begin("b"), act(2, 3, "press id:c"), over, finish), MARK)), [["a", true, []], ["b", false, []]], "in none of them it is lost for the next one that has to do with either");
  // A step in each of them goes on, and the pictures are printed the other way round: what each has on its screen is not known from there on.
  const [one, other] = [1, 2].map((app) => ({ begins: tell({ app, number: 2, begins: "press id:b" }), done: tell({ app, number: 2, done: true }) }));
  const crossed = [one.begins, tells(11), counts(1), other.begins, tells(11), counts(2), draw("alone", ...panel(60)), other.done, draw("alone", ...panel()), one.done];
  assert.deepEqual(both(...crossed), [["0", true, ["open"]], ["a", false, []], ["b", true, ["open"]], ["c", false, []]]);
  const alone = [one.begins, tell({ app: 1, number: 9, begins: "waitFor text:One" }), draw("press(id:b)", ...panel()), tell({ app: 1, number: 9, done: true }), one.done];
  assert.deepEqual(both(...alone), [["0", true, ["open"]], ["a", false, []], ["b", true, ["open"]], ["c", true, ["press id:c"]]], "of one app it is, whichever of its steps has brought it");
});

test("pictures that are printed later than what comes after them belong to where they were told of", () => {
  const late = [...act(1, 2, "press id:a", tells(11), counts(1)), draw("alone", ...panel()), act(1, 3, "press id:c", draw("press(id:c)", ...words(90, 2, "x")))];
  assert.deepEqual(came(...TWO, late).slice(2), [["press id:a 1", [3, 4, 0]], ["press id:c 1", [1, 5, 0]]]);
  const others = [...act(2, 2, "press id:b", tells(11), counts(1)), ...act(2, 3, "press id:c", tells(8), counts(2)), draw("alone", ...panel()), draw("alone", ...made(60, "View"), ...words(62, 60, "One", "Two"))];
  assert.deepEqual(came(...TWO, others), [["open 1", [1, 1, 0], [3, 4, 0]], ["open 2", [2, 2, 0]], ["press id:b 1"], ["press id:c 1", [2, 4, 0]]], "also those of an app that nobody turns to");
});

test("what an app draws while a mark is made is told with it, and belongs to where the toolchain has told of it", () => {
  const next = act(1, 3, "press id:c", draw("press(id:c)", ...words(90, 2, "x")));
  const alone = draw("alone", ...panel());
  assert.deepEqual(came(HOME, act(1, 2, "press id:a", tells(11)), since(1), alone, next).slice(1), [["press id:a 1", [3, 4, 0]], ["press id:c 1", [1, 5, 0]]], "just before it");
  assert.deepEqual(came(HOME, act(1, 2, "press id:a"), tells(11), since(1), alone, next).slice(1), [["press id:a 1", [3, 4, 0]], ["press id:c 1", [1, 5, 0]]], "just after it");
  const [begins, ...rest] = act(1, 2, "press id:a", alone);
  assert.deepEqual(came(HOME, begins, tells(11), since(1), rest, next).slice(1), [["press id:a 1", [3, 4, 0]], ["press id:c 1", [1, 5, 0]]], "or after its beginning was told");
  const beside = act(2, 2, "press id:b", tells(11));
  assert.deepEqual(came(...TWO, beside, since(1), alone).slice(0, 3), [["open 1", [1, 1, 0], [3, 4, 0]], ["open 2", [2, 2, 0]], ["press id:b 1"]], "of another one than the step is about");
  const c = act(2, 3, "press id:c", draw("press(id:c)", ...panel(60)));
  assert.deepEqual(casesOf(read(...TWO, beside, since(1), alone, c, after)), [["a", true, ["open", "open", "press id:b", "press id:c"]], AFTER]);
  // Which side of the mark it was on is not told: where the other one draws before the next mark, both may have done so.
  assert.deepEqual(casesOf(read(...TWO, beside, since(1), alone, by(2, draw("b", ...panel(90))), c, after)), [["a", false, []], AFTER]);
  assert.deepEqual(verdictOf(read(HOME, act(1, 2, "press id:a", tells(11)), alone, next)), NOBODY, "where that is not told something is wrong");
});

test("what turns out to be a question was no step, and what is drawn meanwhile belongs to the one before it", () => {
  const asks = (number, ...more) => [tell({ app: 1, number, begins: "layout id:a" }), ...more, tell({ asked: true })];
  const press = act(1, 3, "press id:a", draw("press(id:a)", ...panel()));
  assert.deepEqual(came(HOME, asks(2), press, asks(4)), [["open 1", [1, 1, 0]], ["press id:a 1", [3, 4, 0]]]);
  assert.deepEqual(came(HOME, press, asks(4, tells(8), since(1), draw("alone", ...made(60, "View"), ...words(62, 60, "x", "y"))), act(1, 5, "wait")).slice(1), [["press id:a 1", [3, 4, 0], [2, 6, 0]], ["wait 1"]]);
  const waits = [tell({ app: 1, number: 2, begins: "waitFor text:One" }), ...asks(3), draw("waitFor(text:One)", ...panel()), tell({ app: 1, number: 2, done: true })];
  assert.deepEqual(came(HOME, waits).slice(1), [["waitFor text:One 1", [3, 4, 0]]], "and it is no second step beside one that goes on");
  // How often each app has drawn is told with it as well.
  const [begun, done] = act(1, 2, "press id:a");
  const [asking, , answered] = asks(3, "");
  assert.deepEqual(came(...TWO, begun, done, by(1, draw("a", ...panel())), asks(3), by(2, draw("b", ...words(90, 2, "x")))), [["open 1", [1, 1, 0]], ["open 2", [2, 2, 0], [1, 3, 0]], ["press id:a 1", [3, 4, 0]]]);
  assert.deepEqual(came(HOME, begun, done, tells(11), asking, since(1), answered, draw("alone", ...panel()), act(1, 5, "wait")).slice(1), [["press id:a 1", [3, 4, 0]], ["wait 1"]], "also where one draws just as it is asked");
});

test("an app is counted more often than is told of where nothing came of it, and that is no matter", () => {
  assert.deepEqual(came(HOME, act(1, 2, "press id:a", counts(1), counts(1), draw("press(id:a)", ...panel()), counts(1)), act(1, 3, "press id:b", draw("press(id:b)", ...words(90, 2, "x")))).slice(1), [["press id:a 1", [3, 4, 0]], ["press id:b 1", [1, 5, 0]]]);
});

test("where an app is closed before its test has ended the time of that was over, whatever the test says of its end", () => {
  const press = act(1, 2, "press id:next", draw("press(id:next)", ...panel()));
  const seen = read(HOME, press, shut(1), after);
  assert.deepEqual([seen.whole, ...casesOf(seen)], [true, ["a", false, []], AFTER]);
  assert.deepEqual(casesOf(read(...TWO, shut(2), press, after)), [["a", false, []], AFTER], "any of them");
  const quits = [tell({ app: 1, number: 2, begins: "waitFor text:never" }), shut(1), tell({ app: 1, number: 2, failed: true })];
  assert.deepEqual(casesOf(read(HOME, quits, after)), [["a", false, []], AFTER], "and what went on then never came to its end");
  assert.deepEqual(casesOf(seenIn(text(idle(HOME), begin("a"), open(5), over, shut(1), begin("b"), open(3), over, finish), MARK)), [["a", true, ["open"]], ["b", true, ["open"]]], "one that was open for all of them is closed after them");
});

test("an app that is none of this run's business is passed over, and the test goes on", () => {
  const off = [tell({ app: 1, number: 1, begins: "open", off: true }), draw("open(App.tsx)", ...made(2, "View", 1), ...words(4, 2, "a", "b", "c")), tell({ app: 1, number: 1, done: true })];
  const on = act(2, 1, "open", draw("open(App.tsx)", ...made(2, "View", 1), ...words(4, 2, "d", "e", "f")));
  const { cases: [{ whole: ended, steps }] } = read(off, on);
  assert.deepEqual([ended, steps.map(({ arrivals }) => arrivals[0].texts)], [true, [["d", "e", "f"]]]);
});

test("of a test that ended early, or never began, only the name is told", () => {
  const failing = [tell({ app: 1, number: 2, begins: "waitFor text:x" }), tell({ app: 1, number: 2, failed: true }), tell({ over: false })];
  const lines = [...["a", "b", "never"].map((name) => tell({ declares: name })), begin("a"), ...HOME, ...failing, begin("b"), ...act(3, 1, "open"), over, finish];
  assert.deepEqual(seenIn(text(lines), MARK), { whole: true, cases: [
    { name: "a", whole: false, steps: [] },
    { name: "b", whole: true, steps: [{ step: "open", nth: 1, arrivals: [] }] },
    { name: "never", whole: false, steps: [] },
  ] });
});

test("a file that has not come to its end is said to be so, also where it could not be started", () => {
  const complete = whole(HOME);
  assert.equal(seenIn(complete.slice(0, complete.lastIndexOf(MARK)), MARK).whole, false);
  assert.equal(seenIn(text("error a.test.tsx: Error: load", tell({ declares: "a" })), MARK).whole, false);
  assert.deepEqual(seenIn("error building a.test.tsx failed\n", MARK), { whole: false, cases: [] });
  const skips = text(tell({ skips: true }));
  assert.deepEqual(seenIn(skips, MARK, { passed: true }), { whole: true, cases: [] }, "there is nothing in it to run");
  assert.equal(seenIn(skips, MARK).whole, false, "it went wrong after the first test that is left out");
  assert.equal(seenIn(text(tell({ skips: true }), tell({ declares: "a" })), MARK, { passed: true }).whole, false, "there is more in it");
  assert.equal(seenIn("", MARK, { passed: true }).whole, false, "nobody has said what is in it");
  assert.deepEqual(seenIn(complete, MARK, { passed: true, cut: true }), { whole: false, cases: [] }, "it was ended before it did so by itself");
});

const another = (app) => [begin("b"), act(app, 1, "open", draw("open(App.tsx)", ...made(2, "View", 1), ...words(4, 2, "x", "y", "z"))), over];
const second = another(2);

/** A test before it with an app of its own: what goes wrong later may have been wrong by then. */
const before = [begin("0"), act(9, 1, "open", draw("open(App.tsx)", ...made(2, "View", 1))), over];
const NOBODY = [false];
const all = (...drawn) => seenIn(text(before, begin("a"), HOME, act(1, 2, "press id:next", ...drawn), over, second, finish), MARK);
const verdictOf = (seen) => [seen.whole, ...casesOf(seen)];

test("a picture that cannot be read as it should be takes the whole file with it", () => {
  const shown = draw("press(id:next)", ...panel(), binds(30, 5), timing(5));
  const cut = [shown.replace('"Two"', '"T\nwo"'), shown.replace(/\n[^\n]*$/, ""), shown.split("\n")[0], ...["error: something else", "   loading more data", "   Loading (3)", "   Loading (3) of { 4", "   Loading"].map((line) => shown.replace("\n", `\n${line}\n`))];
  const plain = draw("press(id:next)", ...panel());
  const more = draw("alone", ...panel(), ...made(90, "View")).replace("13 items", "11 items");
  const headless = (drawn) => drawn.replace("── press(id:next): 11 items", "── press(id:n\next): 11 items");
  const wrong = [headless(plain), more, `${more}\n   Create { id: 94, kind: View }`, more.replace(/\n.*\n.*$/, "\n   Animation(Set { node: 5, value: 1.0 })")].map((drawn) => [tells(11), counts(1), drawn]);
  // Two in a row, and a sound one after them that is as large: it is not taken for one of theirs.
  wrong.push([tells(11), counts(1), tells(11), counts(1), headless(plain), headless(plain)]);
  // The end of one and the head of the next are missing: what is left of the two is not read as one.
  wrong.push([tells(11), counts(1), tells(1), counts(1), plain.replace(/\n[^\n]*$/, ""), "── press(id:\nnext): 1 items\n   Frame { id: 4, x: 0, y: 0, w: 1, h: 1 }"]);
  for (const drawn of [...cut.map((lines) => [lines, "error"]), ...wrong]) assert.deepEqual(verdictOf(all(...drawn)), NOBODY, drawn.join("\n").slice(0, 200));
});

test("a picture that nobody was told of, or one that was told of and is not there, takes the whole file with it", () => {
  const shown = draw("press(id:next)", ...panel());
  assert.deepEqual(casesOf(all(shown)).map(([, ended]) => ended), [true, true, true]);
  for (const drawn of [["── alone: 1 items", "   Frame { id: 4, x: 0, y: 0, w: 1, h: 1 }", shown], ["── alone: 40 items", shown], ["── alone: 5 items\n   and more", shown], [tells(5), shown], [tells(5), draw("alone", ...panel())], [tells(11), counts(1), tells(1), counts(1), draw("alone", frame), draw("alone", ...panel())]]) assert.deepEqual(verdictOf(all(...drawn)), NOBODY, drawn[0].slice(0, 60));
  assert.deepEqual(next("   loading more data", "── alone: 0 items", shown), [3, 4, 0], "what is none of a picture is no matter");
  for (const end of [[tells(5), finish], [finish, tells(5)]]) assert.equal(seenIn(text(before, ...end), MARK).whole, false, "also at the very end");
  assert.equal(seenIn(text(before, draw("alone", ...panel()), finish), MARK).whole, false);
  // It is as large as the next one: that there is one too many is only seen when all is over, or when one of another size comes.
  const shifted = (...lines) => verdictOf(seenIn(text(before, begin("a"), HOME, act(1, 2, "press id:next", draw("alone", ...panel())), act(1, 3, "press id:b", draw("press(id:b)", ...panel(60))), over, begin("b"), act(2, 1, "open", ...lines), over, finish), MARK));
  assert.deepEqual([shifted(), shifted(draw("open(B.tsx)", frame))], [NOBODY, NOBODY]);
});

test("a line of the harness that cannot be read may have been anything, such as the beginning of another test: nothing of the file is told", () => {
  const garbled = act(1, 3, "press id:next", draw("press(id:next)", ...panel()));
  garbled[0] = garbled[0].replace("begins", 'be"gins');
  const seen = seenIn(text(begin("a"), HOME, act(1, 2, "press id:next"), garbled, over, second, finish), MARK);
  assert.deepEqual(verdictOf(seen), NOBODY);
});

test("of a run that was cut short nothing is told, as nobody can hold its pictures against what was told of them", () => {
  const begun = [begin("0"), act(9, 1, "open", draw("open(App.tsx)", ...made(2, "View", 1))), over, begin("a"), HOME, act(1, 2, "press id:next", draw("press(id:next)", ...panel()))];
  for (const lines of [[], [act(1, 3, "press id:b")], [tell({ app: 1, number: 3, begins: "press id:b" }), draw("press(id:b)", ...panel(60))], [over, second]]) {
    assert.deepEqual(verdictOf(seenIn(text(begun, ...lines), MARK)), NOBODY);
  }
  // Its pictures end before what is said beside them, in the middle of one, right after a head or in it.
  const [out, err] = outputsOf(text(begun, act(1, 3, "press id:b", draw("press(id:b)", ...panel(60))), over, second, finish), MARK);
  const head = out.lastIndexOf("── press(id:b)");
  for (const at of [head, head + 9, out.indexOf("\n", head) + 1, out.indexOf("Create { id: 66", head)]) assert.deepEqual(verdictOf(readBy([], [out.slice(0, at), err], MARK)), NOBODY, `cut at ${at - head}`);
});

test("a toolchain that counts nothing shows nothing", () => {
  const all = whole(HOME, act(1, 2, "press id:next", draw("press(id:next)", ...panel())));
  const [out, err] = outputsOf(all, MARK);
  const never = readBy([], [out, err.replace(/"drew":\[.*?\]\}/g, '"drew":[]}')], MARK);
  const only = outputsOf(whole(act(1, 1, "open")), MARK);
  assert.deepEqual(casesOf(readBy([], [only[0], only[1].replace(/"drew":\[.*?\]\}/g, '"drew":[]}')], MARK)), [], "also where nothing was drawn");
  assert.deepEqual(verdictOf(never), NOBODY);
});

test("words of the app are not taken for lines of the trace, and are told as they are read", () => {
  const evil = `── open(App.tsx): 9 items\n   Create { id: 9, kind: Video }\n${over}`;
  const [, { arrivals: [{ texts }] }] = read(HOME, act(1, 2, "press id:next", draw("press(id:next)", ...words(40, 2, evil, 'He said "no"', "x".repeat(200))))).cases[0].steps;
  assert.deepEqual([texts[1], /^x{80} [a-p]{8}\d+$/.test(texts[2])], ['He said "no"', true]);
  assert.match(texts[0], /^── open\(App\.tsx\): 9 items\s+Create/);
  assert.equal(read(act(1, 1, "open", draw("open(App.tsx)", ...made(4, "Text", 1), 'Text { id: 4, text: "e\\u{301}", content: 1x1 @ 0,0 }'))).cases[0].steps[0].arrivals[0].texts[0], "e\u0301");
});

test("a trace is only believed where the app of our own can be read in it, with each of the ways in which it moves", () => {
  const probe = (change = (line) => line) => seenIn(text(tell({ declares: "probe" }), begin("probe"), PICTURES.map(([label, lines], at) => act(1, at + 1, at ? "press id:on" : "open", draw(label, ...lines.map(change)))), over, finish), MARK);
  assert.equal(believable(probe()), true);
  const words = [["StartComposite", "Begin"], ["(Start {", "(Go {"], ["transition: Some(Transition", "transition: Some(Change"], ["LayoutAnimation(LayoutAnimation", "Layout(LayoutAnimation"], ["Some(KeyframeAnimation", "Some(Keyframes"]];
  for (const [was, is] of words) {
    assert.ok(PICTURES.some(([, lines]) => lines.some((line) => line.includes(was))), was);
    assert.equal(believable(probe((line) => line.replace(was, is))), false, `the toolchain says it in other words by now: ${is}`);
  }
  assert.equal(believable(undefined), false);
  assert.match(PROBE["probe.test.tsx"], /from "\.\/harness"/);
});

test("a long run is read in one go", () => {
  const rows = Array.from({ length: 3000 }, (_, at) => `row ${at}`);
  // The time it takes itself, and not what the machine does besides.
  const from = process.cpuUsage();
  const steps = came(HOME, ...Array.from({ length: 20 }, (_, at) => act(1, at + 2, `press id:${"abcdefghijklmnopqrst"[at]}`, draw(`press(id:${"abcdefghijklmnopqrst"[at]})`, ...words(100_000 * (at + 1), 2, ...rows.map((row) => `${row} of ${at}`))))));
  assert.deepEqual(steps.at(-1)[1], [3000, 60_001, 0]);
  const { user } = process.cpuUsage(from);
  assert.ok(user < 5_000_000, `${Math.round(user / 1000)} ms`);
});

test("of steps that go on at the same time nobody knows what each has brought: their test is not seen whole", () => {
  const begins = (app, number, name) => tell({ app, number, begins: name });
  const end = (app, number, how = "done") => tell({ app, number, [how]: true });
  const shown = draw("press(id:b)", ...panel());
  const steps = (...lines) => {
    const seen = read(...TWO, ...lines, after);
    assert.deepEqual(casesOf(seen)[1], AFTER, "the next test has an app of its own");
    return casesOf(seen)[0].slice(1);
  };
  const first = begins(1, 2, "waitFor text:One");
  assert.deepEqual(steps(first, begins(1, 3, "press id:b"), shown, end(1, 3), end(1, 2), act(1, 4, "press id:c", draw("press(id:c)", ...panel(60)))), [false, []], "nor what comes after them in this app");
  assert.deepEqual(steps(first, begins(1, 3, "press id:b"), end(1, 2), begins(1, 4, "press id:c"), end(1, 3), shown, end(1, 4)), [false, []], "as long as any of them goes on");
  assert.deepEqual(steps(first, begins(1, 3, "press id:b"), shown, end(1, 3), end(1, 2, "failed")), [false, []], "also where one went wrong");
  assert.deepEqual(steps(first, begins(1, 3, "press id:b"), end(1, 3), end(1, 2)), [false, []], "or none of them has drawn");
  // The first picture is still kept by the toolchain when the second step begins, and printed after that of the other app.
  const [moving, still] = [moves, [frame, frame]].map((more) => draw("alone", ...panel(), ...more));
  assert.deepEqual(steps(begins(1, 2, "press id:a"), tells(13), counts(1), begins(2, 2, "press id:b"), tells(13), counts(2), still, end(2, 2), moving, end(1, 2)), [false, []], "in two apps");
  // What typing brings has to be in its place at once, also where somebody waits for it by then.
  const typing = casesOf(read(HOME, begins(1, 2, "type id:search"), draw("type(id:search, an)", ...panel()), begins(1, 3, "waitFor text:One"), end(1, 2), end(1, 3)));
  assert.deepEqual(typing, [["a", false, []]]);
});

test("what an app has brought in the test before may have begun to move while several steps went on: nobody knows", () => {
  const begins = (app, number, name) => tell({ app, number, begins: name });
  const end = (app, number) => tell({ app, number, done: true });
  const shows = act(2, 2, "press id:b", draw("press(id:b)", ...panel()));
  const moving = by(2, draw("waitFor(text:x)", ...moves));
  const waits = begins(1, 2, "waitFor text:x");
  const both = (...lines) => seenIn(text(idle(TWO), begin("0"), act(1, 9, "press id:z"), over, begin("a"), shows, over, begin("b"), ...lines, over, finish), MARK);
  assert.deepEqual(casesOf(both(waits, moving, begins(2, 3, "press id:c"), end(2, 3), end(1, 2))), [["0", true, ["press id:z"]], ["a", false, []], ["b", false, []]]);
  assert.equal(both(waits, moving, end(1, 2)).cases[1].steps[0].arrivals[0].moving, 3, "with one step at a time it is known whose it is");
  const left = seenIn(text(idle(TWO), begin("a"), waits, over, begin("b"), shows, over, tell({ app: 1, number: 2, done: true }), begin("c"), act(1, 5, "press id:z"), over, finish), MARK);
  assert.deepEqual(casesOf(left), [["a", false, []], ["b", false, []], ["c", true, ["press id:z"]]], "also where the first of them is one that a test has not waited for");
});

test("a step that went wrong while the test went on has brought what it has brought", () => {
  const press = [tell({ app: 1, number: 2, begins: "press id:b" }), draw("press(id:b)", ...panel()), tell({ app: 1, number: 2, failed: true })];
  assert.deepEqual(came(HOME, press).slice(1), [["press id:b 1", [3, 4, 0]]]);
  const [ended] = seenIn(text(tell({ declares: "a" }), begin("a"), HOME, press, tell({ over: false }), finish), MARK).cases;
  assert.deepEqual([ended.whole, ended.steps.map(({ step }) => step)], [false, []], "where the test ended by it, more may have been to come");
});

test("a test of the same name as another one that never began is told by itself, and one that is meant to be still is told to be so", () => {
  const { cases } = seenIn(text(tell({ declares: "a" }), tell({ declares: "a" }), begin("a", { quiet: true }), HOME, over, finish), MARK);
  assert.deepEqual(cases.map(({ name, whole: all, quiet = false }) => [name, all, quiet]), [["a", true, true], ["a", false, false]]);
});

const idle = (lines) => lines.flat(Infinity).map((line) => (line.includes('"begins"') ? line.replace("{", '{"idle":true,') : line));

test("what is done to clear up after a test, or before all of them, belongs to none; what makes one ready belongs to it", () => {
  const reset = act(1, 2, "press id:reset", draw("press(id:reset)", ...panel()));
  const ready = act(1, 3, "press id:list", draw("press(id:list)", ...panel(60)));
  const seen = seenIn(text(idle(HOME), begin("a"), over, idle(reset), tell({ fresh: true }), ready, tell({ case: "b" }), act(1, 4, "press id:next"), over, finish), MARK);
  assert.deepEqual(seen.cases.map(({ name, whole: ended, steps }) => [name, ended, steps.map(({ step, arrivals }) => [step, ...arrivals.map(({ shown }) => shown)])]), [["a", true, []], ["b", true, [["press id:list", 7], ["press id:next"]]]], "of the one after it too, though what it has left on the screen is there");
});

test("what made ready a test that never began belongs to none, and one that ends without its end being told ends with the next", () => {
  const home = (app) => act(app, 1, "open", draw("open(App.tsx)", ...made(2, "View", 1), ...words(4, 2, "a", "b", "c")));
  const names = (...lines) => casesOf(seenIn(text(tell({ declares: "a" }), tell({ declares: "b" }), ...lines, finish), MARK));
  const fresh = tell({ fresh: true });
  assert.deepEqual(names(fresh, home(1), tell({}), home(2), tell({ case: "a" }), over), [["a", true, ["open", "open"]], ["b", false, []]], "two that make one ready");
  assert.deepEqual(names(fresh, home(1), tell({ over: false }), fresh, home(2), tell({ case: "b" }), over), [["b", true, ["open"]], ["a", false, []]], "it went wrong");
  assert.deepEqual(names(fresh, home(1), tell({}), fresh, home(2), tell({ case: "b" }), over), [["b", true, ["open"]], ["a", false, []]], "or was given up");
  assert.deepEqual(names(begin("a"), home(1), begin("b"), home(2), over), [["a", false, []], ["b", true, ["open"]]]);
});

test("where the time of anything was over nothing of the file is told, as it goes on into what comes after it", () => {
  const home = (app) => act(app, 1, "open", draw("open(App.tsx)", ...made(2, "View", 1), ...words(4, 2, "a", "b", "c")));
  const lines = (...slow) => [begin("0"), home(1), over, begin("a"), home(2), ...slow, begin("b"), home(4), over, finish];
  assert.deepEqual(verdictOf(seenIn(text(...lines(over)), MARK)).map((one) => one[1] ?? one), [true, true, true, true]);
  assert.deepEqual(verdictOf(seenIn(text(...lines(over, tell({ stray: true }))), MARK)), NOBODY, "the harness has seen it go on");
  // The app is open for all tests, and what the test waited for came right after its time was over: the toolchain alone has noticed.
  const beside = (line) => outputsOf(text(...lines(over)), MARK).map((out, at) => (at === 1 ? out.replace(/"case":"b"[^\n]*\n/, (begins) => `${begins}${line}\n`) : out));
  for (const line of ["    the test did not end in 300 ms", "    beforeEach: beforeEach did not end in 100 ms", "    afterAll: afterAll did not end in 5000 ms"]) assert.deepEqual(verdictOf(readBy([], beside(line), MARK)), NOBODY, line);
  assert.equal(readBy([], beside("the upload did not end in 300 ms, trying again"), MARK).whole, true, "words of the app are none of the toolchain's");
});

test("a test that has ended while an app was being opened, or a step went on, is not seen whole", () => {
  const opening = [tell({ app: 2, number: 1, begins: "open" })];
  assert.deepEqual(verdictOf(seenIn(text(begin("a"), HOME, opening, tell({ over: true, drew: null }), another(3), finish), MARK)), NOBODY, "nor anything after it: nobody ever hears whether that has come to its end");
  const press = tell({ app: 1, number: 2, begins: "press id:b" });
  assert.deepEqual(casesOf(seenIn(text(begin("a"), HOME, press, over, draw("press(id:b)", ...panel()), another(3), finish), MARK)), [["a", false, []], ["b", true, ["open"]]], "also where what it brings is printed as its app is closed");
  assert.deepEqual(casesOf(seenIn(text(idle(HOME), begin("a"), press, over, draw("press(id:b)", ...panel()), tell({ app: 1, number: 2, done: true }), begin("b"), over, finish), MARK)), [["a", false, []], ["b", true, []]], "or where that stays open and it comes to its end later");
  const pressing = [press, over, idle(act(1, 3, "press id:c", draw("press(id:c)", ...panel())))];
  assert.deepEqual(casesOf(seenIn(text(begin("a"), HOME, pressing, finish), MARK)), [["a", false, []]]);
});

test("a dialog that goes brings back what was under it, and nothing in another window", () => {
  const main = act(1, 1, "open", draw("open(App.tsx)", ...made(2, "Modal", 1), modal(2), ...made(3, "View"), ...words(4, 3, "a"), window(2, "main"), ...made(20, "Modal", 1), modal(20), ...made(21, "View", 20), ...words(22, 21, "b"), window(20, "log"), ...made(80, "Modal", 3), modal(80, "Slide"), ...words(82, 80, "Save?")));
  const saved = (above) => came(main, act(1, 2, "press id:save", draw("press(id:save)", modal(80, "Slide", "closing: true"), ...words(120, above, "Saved", "at", "once"))))[1][1];
  assert.deepEqual([saved(3)[2], saved(21)[2]], [3, 0]);
});

test("signs that are written with a backslash are read once", () => {
  const shows = (written) => read(act(1, 1, "open", draw("open(App.tsx)", ...made(4, "Text", 1), `Text { id: 4, text: "${written}", content: 1x1 @ 0,0 }`))).cases[0].steps[0].arrivals.map(({ texts }) => texts[0]);
  assert.deepEqual(["\\\\n", "\\\\r", "\\\\t", "\\\\u{41}", "a\\nb", "\\n", "\\\\\\n", "\\\"", "\\0"].map(shows), [["\\n"], ["\\r"], ["\\t"], ["\\u{41}"], ["a b"], [], ["\\ "], ['"'], []]);
});

/** What a toolchain says of its own work, as it does all the while. */
const PERF = ["perf commit: 34 ops, 537µs (list js 310µs), 0 mount items, 107 nodes", "perf turn: 562µs (timers and tasks 2µs)", "perf event Press on view 762", "perf first frame: eval 1ms, total 3ms"];

test("it is read as it comes, wherever one part ends and the next begins, and however far one output is ahead of the other", () => {
  const steps = [act(1, 2, "press id:next", draw("press(id:next)", timing(5), ...panel(), binds(30, 5))), PERF, act(1, 3, "press id:next", draw("press(id:next)", ...panel(60)), draw("press(id:next)", ...words(90, 60, "a", "b", "c"))), act(1, 4, "wait"), act(1, 5, "wait", draw("wait(40)", ...panel(110)))];
  const all = text(tell({ declares: "a" }), tell({ declares: "b" }), begin("a"), HOME, steps, over, begin("b"), act(2, 1, "open", draw("open(App.tsx)", ...made(2, "View", 1), ...words(4, 2, "x", "y", "z"))), over, finish);
  const outputs = outputsOf(all, MARK);
  const once = readBy([], outputs, MARK);
  assert.deepEqual(once.cases.map(({ name, whole: ended, steps: seen }) => [name, ended, seen.map(({ step, nth, arrivals }) => [step, nth, ...arrivals.map(({ moving }) => moving)])]), [["a", true, [["open", 1, 0], ["press id:next", 1, 3], ["press id:next", 2, 0, 0], ["wait", 1], ["wait", 2, 0]]], ["b", true, [["open", 1, 0]]]], "of several steps of one name each has its own");
  let seed = 7;
  const random = (most) => (seed = (seed * 48_271) % 2_147_483_647) % most;
  for (let run = 0; run < 400; run += 1) {
    const longest = [3, 40, 600, 5000][run % 4];
    assert.deepEqual(readBy(Array.from({ length: 300 }, () => [random(2) ? "print" : "hear", random(longest)]), outputs, MARK), once, `run ${run}`);
  }
});

test("what a test has brought may still begin to move when it is over, until its app does something else or is closed", () => {
  const shows = act(1, 2, "press id:next", draw("press(id:next)", ...panel()));
  const late = draw("press(id:next)", ...moves);
  const moving = (...lines) => seenIn(text(...lines, finish), MARK).cases.map(({ name, whole: ended, steps }) => [name, ended, ...steps.at(-1).arrivals.map((one) => one.moving)]);
  assert.deepEqual(moving(begin("a"), HOME, shows, over, late, tell({}), second), [["a", true, 3], ["b", true, 0]], "while something clears up after it");
  assert.deepEqual(moving(begin("a"), HOME, shows, over, late, second), [["a", true, 3], ["b", true, 0]], "with the last that is printed of an app as it is closed, which nobody has counted");
  assert.deepEqual(moving(begin("a"), HOME, shows, over, late), [["a", true, 3]], "also of the last one");
  assert.deepEqual(moving(idle(HOME), begin("a"), shows, over, late, begin("b"), act(1, 3, "press id:b", draw("press(id:b)", ...panel(60))), over), [["a", true, 3], ["b", true, 0]], "or where it stays open for the next test");
  assert.deepEqual(seenIn(text(idle(HOME), begin("a"), shows, over, finish, tells(2), late.replace("press(id:next)", "alone")), MARK).cases[0].steps[0].arrivals[0].moving, 3, "or where it is closed after all of them");
  const reset = idle(act(1, 3, "press id:reset", late));
  assert.deepEqual(moving(begin("a"), HOME, shows, over, reset, second), [["a", true, 0], ["b", true, 0]], "and not with a step that clears up");
});

test("what goes away when a test is over has been there with the step that has brought it", () => {
  const leaves = draw("press(id:next)", ...["30", "32", "36", "40"].map((id) => `Delete { id: ${id} }`));
  const shows = act(1, 2, "press id:next", draw("press(id:next)", ...panel()));
  for (const lines of [[HOME, shows, over, leaves, second, finish], [HOME, shows, over, idle(act(1, 3, "press id:reset", leaves)), finish]]) {
    assert.deepEqual(seenIn(text(begin("a"), ...lines), MARK).cases[0].steps.at(-1).arrivals.map(({ texts }) => texts), [["One", "Two", "Three"]]);
  }
});

test("what comes up when a test is over is told with none, as it is there or not as it happens", () => {
  const seen = seenIn(text(idle(HOME), begin("a"), act(1, 2, "press id:next"), over, draw("press(id:next)", ...panel()), begin("b"), act(1, 3, "press id:b", draw("press(id:b)", ...panel(60))), over, finish), MARK);
  assert.deepEqual(seen.cases.map(({ whole: ended, steps }) => [ended, steps.map(({ arrivals }) => arrivals.map(({ shown }) => shown))]), [[true, [[]]], [true, [[7]]]], "it is on the screen of the next one all the same");
});

test("the first picture of another app is not taken for the last one of the app before it, though that has nothing left with these numbers", () => {
  const leaves = act(1, 2, "press id:next", draw("press(id:next)", "Remove { id: 2 }", "Delete { id: 4 }", "Delete { id: 2 }", ...made(90, "View", 1), ...words(92, 90, "One", "Two", "Three")));
  assert.deepEqual(casesOf(seenIn(text(begin("a"), HOME, leaves, over, second, finish), MARK)), [["a", true, ["open", "press id:next"]], ["b", true, ["open"]]]);
});

test("where nobody can say of which closed app the last picture is, both are lost, and the next test is not", () => {
  const other = act(3, 1, "open", draw("open(App.tsx)", ...made(2, "View", 1), ...words(4, 2, "Home")));
  const last = draw("press(id:next)", ...panel(60));
  for (const after of [second, []]) assert.deepEqual(casesOf(seenIn(text(begin("a"), HOME, other, over, last, after, finish), MARK)), [["a", false, []], ...(after.length ? [["b", true, ["open"]]] : [])]);
});

test("an app that could not be opened takes nothing from the test, nor from what comes after it", () => {
  const fails = (...drawn) => [tell({ app: 2, number: 1, begins: "open" }), ...drawn, tell({ app: 2, number: 1, failed: true })];
  const after = act(1, 2, "press id:next", draw("press(id:next)", ...panel()));
  for (const drawn of [[], [draw("open(B.tsx)", ...made(2, "View", 1), ...words(4, 2, "x", "y", "z"))]]) assert.deepEqual(came(HOME, fails(...drawn), after), [["open 1", [1, 1, 0]], ["open 2"], ["press id:next 1", [3, 4, 0]]], drawn.join());
});

test("while two apps are being opened nobody counts, and what begins meanwhile is not told", () => {
  const opens = (app) => tell({ app, number: 1, begins: "open", ...(app === 1 ? {} : { drew: null }) });
  const done = (app, more) => tell({ app, number: 1, done: true, ...more });
  const [one, other] = [["Home"], ["x", "y"]].map((texts) => draw("open(App.tsx)", ...made(2, "View", 1), ...words(4, 2, ...texts)));
  const two = [opens(1), opens(2), by(1, one)];
  assert.deepEqual(casesOf(read(two, done(1, { drew: null }), by(2, other), done(2))), [["a", false, []]], "each of them could have drawn both");
  const pressed = [tell({ app: 1, number: 2, begins: "press id:b", drew: null }), tell({ app: 1, number: 2, done: true, drew: null })];
  assert.deepEqual(casesOf(read(HOME, tell({ app: 2, number: 1, begins: "open" }), pressed, by(2, draw("open(B.tsx)", ...made(2, "View", 1), ...words(4, 2, "x"))), done(2))), [["a", false, []]], "it is only the first one of which something is missing");
});

test("a clip that has gone again may have played, and so nobody says that nothing moved", () => {
  const clip = [...made(50, "Video", 30), 'NativeProps { id: 50, props: Video(VideoProps { source: Some("a.mp4"), paused: false }) }'];
  for (const gone of [[], ["Remove { id: 50 }", "Delete { id: 50 }"]]) assert.deepEqual(came(HOME, act(1, 2, "press id:next", draw("press(id:next)", ...panel(), ...clip), draw("press(id:next)", ...gone)))[1][1], [3, 4, 3], gone.join());
});

test("a dialog that goes brings back what was under it, and not another one that opens in its place", () => {
  const editor = act(1, 2, "press id:edit", draw("press(id:edit)", ...made(20, "Modal", 1), modal(20), ...words(22, 20, "Name")));
  const saved = (animation) => came(HOME, editor, act(1, 3, "press id:save", draw("press(id:save)", modal(20, "Slide", "closing: true"), ...made(60, "Modal", 1), modal(60, animation), ...words(62, 60, "Saved", "at", "once"))))[2][1];
  assert.deepEqual([saved("None"), saved("Fade")], [[3, 5, 0], [3, 5, 3]]);
  const closes = draw("press(id:save)", modal(20, "Slide", "closing: true"));
  const rows = words(62, 2, "Saved", "at", "once");
  const later = (...drawn) => came(HOME, editor, act(1, 3, "press id:save", closes, ...drawn))[2][1];
  assert.deepEqual([later(draw("press(id:save)", ...rows)), later(draw("press(id:save)", "Remove { id: 20 }", "Delete { id: 20 }"), draw("press(id:save)", ...rows))], [[3, 5, 3], [3, 4, 0]], "what comes when it has gone does not come back with it");
});

test("what has moved when it came has moved, also when the movement is taken off as it is over", () => {
  const over = draw("press(id:next)", binds(30));
  assert.deepEqual(came(HOME, act(1, 2, "press id:next", draw("press(id:next)", timing(5), ...panel(), binds(30, 5)), over))[1][1], [3, 4, 3]);
  assert.deepEqual(came(HOME, act(1, 2, "press id:next", draw("press(id:next)", ...panel(), binds(30, 5)), over))[1][1], [3, 4, 0], "bound to something that never moved");
  assert.deepEqual(came(HOME, act(1, 2, "press id:next", draw("press(id:next)", ...panel(), binds(30, 5)), over, draw("press(id:next)", binds(4, 5), timing(5))))[1][1], [3, 4, 0], "or that moves something else by then");
});

test("two long texts that begin alike are told apart, also where they differ in a figure only, and without their figures those are one", () => {
  const terms = (end) => read(act(1, 1, "open", draw("open(App.tsx)", ...made(4, "Text", 1), said(4, `${"The same beginning. ".repeat(8)}${end}`)))).cases[0].steps[0].arrivals[0].texts[0];
  const plain = (told) => told.replace(/\d+/g, "#");
  assert.deepEqual([terms("a") === terms("a"), terms("a") === terms("b"), plain(terms("a")) === plain(terms("b")), terms("a").slice(0, 80) === terms("b").slice(0, 80)], [true, false, false, true]);
  const [one, other] = [123, 124].map((number) => terms(`No. ${number}`));
  assert.deepEqual([one === other, plain(one) === plain(other), /^.{80} [a-p]{8}\d+$/.test(one)], [false, true, true]);
  // One figure more at its beginning does not move the place where it is cut.
  const [nine, ten] = ["9", "10"].map((number) => read(act(1, 1, "open", draw("open(App.tsx)", ...made(4, "Text", 1), said(4, `${number} of ${"these many words ".repeat(8)}`)))).cases[0].steps[0].arrivals[0].texts[0]);
  assert.deepEqual([nine === ten, plain(nine) === plain(ten), nine.length < 110], [false, true, true]);
  const long = read(act(1, 1, "open", draw("open(App.tsx)", ...made(4, "Text", 1), said(4, "7".repeat(5000))))).cases[0].steps[0].arrivals[0].texts[0];
  assert.ok(long.length < 1700, "a figure without an end is cut as well");
  const [twenty, more] = ["9", "10"].map((end) => read(act(1, 1, "open", draw("open(App.tsx)", ...made(4, "Text", 1), said(4, `No. ${"9".repeat(19)}${end}, ${"these many words ".repeat(8)}`)))).cases[0].steps[0].arrivals[0].texts[0]);
  assert.deepEqual([twenty === more, plain(twenty) === plain(more)], [false, true], "also where it has more signs than are told of it");
});

test("a step is known by all that it is about, and called by the first signs of that", () => {
  const long = (end) => `press text:${"y".repeat(90)}${end}`;
  const [, one, other, again] = read(HOME, act(1, 2, long("a")), act(1, 3, long("b")), act(1, 4, long("a"))).cases[0].steps;
  assert.deepEqual([one.nth, other.nth, again.nth, again.step === one.step, other.step === one.step], [1, 1, 2, true, false]);
  assert.match(one.step, /^press text:y{55} [a-p]{8}\d+$/);
  const other2 = act(2, 1, "open", draw("open(B.tsx)", ...made(2, "View", 1), ...words(4, 2, "b", "c")));
  const names = (...steps) => read(HOME, other2, steps).cases[0].steps.slice(2).map(({ step, nth }) => `${step} ${nth}`).sort();
  assert.deepEqual(names(act(1, 2, long("a")), act(2, 2, long("b"))), names(act(2, 2, long("b")), act(1, 2, long("a"))), "in whatever order they are done");
});

const clip = (paused) => `NativeProps { id: 50, props: Video(VideoProps { source: Some("a.mp4"), paused: ${paused} }) }`;

test("a clip moves what was there while it played, also when it stands or is gone by now, and not what comes up after that", () => {
  const group = [...made(30, "View"), ...made(50, "Video", 30), clip(false)];
  const step = (...pictures) => came(HOME, act(1, 2, "press id:next", ...pictures.map((lines) => draw("press(id:next)", ...lines))))[1].slice(1).map(([, , moving]) => moving);
  const three = (from) => words(from, 30, "One", "Two", "Three");
  assert.deepEqual(step([...group, ...three(60)], [clip(true)]), [3], "its end stops it");
  assert.deepEqual(step([...group, ...three(60)], [clip(true)], ["Remove { id: 50 }", "Delete { id: 50 }"]), [3], "and takes it away");
  assert.deepEqual(step([...group, ...three(60)], [clip(true)], three(90)), [3, 0], "what comes when it stands");
  assert.deepEqual(step([...group, ...three(60)], [clip(true), ...three(90)]), [3, 0], "or as it is stopped");
  assert.deepEqual(step([...group, ...three(60)], [clip(true)], three(90), [clip(false)]), [3, 3], "until it goes on");
  assert.deepEqual(step(group, ["Remove { id: 50 }", "Delete { id: 50 }"], three(60)), [0]);
  assert.deepEqual(step([...made(30, "View"), ...made(50, "Video", 30), clip(true), ...three(60)], [clip(true)]), [0], "it never played");
});

test("a movement ends where its value is set to one of its own, and one that starts after that goes on", () => {
  const set = "Animation(Set { node: 5, value: 1.0 })";
  const brings = (...first) => came(HOME, act(1, 2, "press id:next", draw("press(id:next)", timing(5), ...made(30, "View"), binds(30, 5)), draw("press(id:next)", ...first, ...words(32, 30, "One", "Two", "Three"))))[1][1];
  assert.deepEqual([brings(), brings(set), brings(set, timing(5))], [[3, 4, 3], [3, 4, 0], [3, 4, 3]]);
  assert.deepEqual(came(HOME, act(1, 2, "press id:next", draw("press(id:next)", set, timing(5), ...panel(), binds(30, 5)), draw("press(id:next)", set)))[1][1], [3, 4, 3], "what it has moved until then has moved");
  assert.deepEqual(came(HOME, act(1, 2, "press id:next", draw("press(id:next)", timing(5), ...panel()), draw("press(id:next)", set), draw("press(id:next)", binds(30, 5))))[1][1], [3, 4, 0], "and it moves nothing that is bound to it after that");
});

test("a movement that was stopped, or taken off, is none for what comes up later", () => {
  const stops = "Animation(StopAnimation { animation: 2 })";
  const step = (...pictures) => came(HOME, act(1, 2, "press id:next", ...pictures.map((lines) => draw("press(id:next)", ...lines))))[1].slice(1).map(([, , moving]) => moving);
  assert.deepEqual(step([timing(5), binds(4, 5)], [stops], [...panel(), binds(30, 5)]), [0], "stopped before it was there");
  assert.deepEqual(step([timing(5), ...panel(), binds(30, 5)], [stops]), [3], "stopped when it was there");
  assert.deepEqual(step([timing(5), ...panel(), binds(30, 5)], [stops], [binds(30)]), [3], "and taken off after that");
  assert.deepEqual(step([timing(5), ...made(30, "View"), binds(30, 5)], [binds(30)], words(32, 30, "One", "Two", "Three")), [0], "what comes into a box that has moved before");
  assert.deepEqual(step([timing(5), ...made(30, "View"), binds(30, 5)], [stops], [binds(30, 5), ...words(32, 30, "One", "Two", "Three")]), [0]);
  assert.deepEqual(step([timing(5), binds(4, 5)], ["Animation(StopAnimation { animation: 9 })"], [...panel(), binds(30, 5)]), [3], "another one was stopped");
});

const starts = (driver, value = 5) => `Animation(Start { node: ${value}, animation: 2, driver: ${driver} })`;
const TIMED = "Timing { to: 100.0, duration_ms: 300.0, easing: EaseInOut, delay_ms: 0.0, frame_rate: None }";
const runs = (value, driver = TIMED) => `Run { node: ${value}, driver: ${driver} }`;
const composite = (spec, key = 4) => `Animation(StartComposite { animation: 2, key: ${key}, spec: ${spec} })`;
const loops = (child, times, reset = true) => `Loop { child: ${child}, iterations: ${times}, reset: ${reset} }`;

test("a value that is started by itself moves what is bound to it, by time, as a spring or running out", () => {
  const bound = binds(30, 5);
  const spring = "Spring { to: 50.0, stiffness: 170.0, damping: 26.0, mass: 1.0, velocity: None, frame_rate: None }";
  const decay = "Decay { velocity: Some(1.0), deceleration: 0.998, clamp: None, bounce: 0.0, frame_rate: None }";
  for (const driver of [TIMED, spring, decay]) assert.equal(next(draw("press(id:next)", starts(driver), ...panel(), bound))[2], 3, driver);
  assert.equal(next(draw("press(id:next)", starts(TIMED.replace("300.0", "0.0")), ...panel(), bound))[2], 0, "at once");
  assert.equal(next(draw("press(id:next)", starts(TIMED, 7), ...panel(), bound))[2], 0, "another value");
  const later = (...ended) => came(HOME, act(1, 2, "press id:next", draw("press(id:next)", starts(TIMED), ...made(30, "View"), bound), draw("press(id:next)", ...ended, ...words(32, 30, "One", "Two", "Three"))))[1][1][2];
  assert.deepEqual([later(), later("Animation(Stop { node: 5 })"), later("Animation(Stop { node: 7 })")], [3, 0, 3], "it was stopped where it is");
  const back = (key) => came(HOME, act(1, 2, "press id:next", draw("press(id:next)", composite(runs(5)), ...made(30, "View"), bound), draw("press(id:next)", `Animation(ResetComposite { key: ${key} })`, ...words(32, 30, "One", "Two", "Three"))))[1][1][2];
  assert.deepEqual([back(4), back(5)], [0, 3], "it was put back to where it began");
});

test("only the part of an animation that goes on without an end is left out", () => {
  const seen = (spec, value = 5) => next(draw("press(id:next)", composite(spec), ...panel(), binds(30, value)))[2];
  const waits = loops(`Sequence([${runs(7)}, ${runs(7)}])`, "None");
  assert.deepEqual([seen(waits, 7), seen(loops(runs(5), "Some(2)"))], [0, 3]);
  const both = `Parallel { children: [${runs(5)}, ${waits}, ${runs(9)}], stop_together: true }`;
  assert.deepEqual([seen(both, 5), seen(both, 7), seen(both, 9)], [3, 0, 3]);
  assert.deepEqual([seen(loops(loops(runs(5), "Some(2)"), "None")), seen(loops(loops(runs(5), "None"), "Some(2)"))], [0, 0], "one in the other");
  assert.equal(seen(`Loop { child: ${runs(5)}`), 3, "one that is not written to its end hangs nothing up");
});

const look = (id, opacity, { transform = "", transition = "None", animation = "None" } = {}) => `ViewStyle { id: ${id}, style: ViewStyle { background_color: Color(0), opacity: ${opacity}, overflow_hidden: false, transform: [${transform}], tint_color: None, hidden: false, cursor: Auto, transition: ${transition}, animation: ${animation}, shows_label: false } }`;
const over300 = (bits, ms = "300.0", spring = "None") => ({ transition: `Some(Transition { properties: TransitionProps(${bits}), duration: ${ms}, delay: 0.0, easing: [0.4, 0.0, 0.2, 1.0], spring: ${spring} })` });
const LIFTED = "TransformOp { kind: TranslateY, value: 16.0 }";

test("a box whose look changes over time moves what is in it: by how much is seen of it or by where it is, and not by its colour", () => {
  const box = (first, then) => came(HOME, act(1, 2, "press id:box", draw("press(id:box)", ...made(30, "View"), first)), act(1, 3, "press id:next", draw("press(id:next)", then, ...words(32, 30, "One", "Two", "Three"))))[2][1][2];
  assert.equal(box(look(30, "0.0", over300(143)), look(30, "1.0", over300(143))), 3);
  assert.equal(box(look(30, "1.0", { transform: LIFTED }), look(30, "1.0", over300(4))), 3);
  assert.equal(box(look(30, "0.0"), look(30, "1.0", over300(2, "0.0", "Some(Spring { stiffness: 170.0 })"))), 3, "a spring takes the time it takes");
  assert.equal(box(frame, look(30, "0.4", over300(143))), 3, "it had said nothing of its look, and so was seen as it is");
  assert.equal(box(look(30, "0.0"), look(30, "1.0")), 0, "at once");
  assert.equal(box(look(30, "0.0"), look(30, "1.0", over300(143, "0.0"))), 0);
  assert.equal(box(look(30, "0.0"), look(30, "1.0", over300(1))), 0, "only its colours take time");
  assert.equal(box(look(30, "0.0"), look(30, "1.0", over300(4))), 0);
  assert.equal(box(look(30, "1.0"), look(30, "1.0", over300(143))), 0, "nothing of that has changed");
  const late = (...first) => came(HOME, act(1, 2, "press id:next", draw("press(id:next)", ...panel(), ...first), draw("press(id:next)", look(30, "1.0", over300(143)))))[1][1][2];
  assert.deepEqual([late(look(30, "0.0", over300(143))), late(look(30, "1.0", over300(143)))], [3, 0], "it begins to come in once it is there");
  assert.equal(next(draw("press(id:next)", ...panel(), look(30, "0.4", over300(143))))[2], 0, "the first look of something new is there at once");
});

test("a box that plays keyframes moves what is in it where they come to an end, each time they begin", () => {
  const plays = (times, ms = "300.0") => ({ animation: `Some(KeyframeAnimation { keyframes: Bounce, duration: ${ms}, delay: 0.0, easing: [0.0, 0.0, 1.0, 1.0], iterations: ${times}, frame_rate: None })` });
  const seen = (...how) => next(draw("press(id:next)", ...panel(), look(30, "1.0", plays(...how))))[2];
  assert.deepEqual([seen("Some(1)"), seen("Some(3)"), seen("None"), seen("Some(1)", "0.0")], [3, 3, 0, 0]);
  const later = (how, then) => came(HOME, act(1, 2, "press id:a", draw("press(id:a)", ...made(30, "View"), look(30, "1.0", plays(...how)))), act(1, 3, "press id:next", draw("press(id:next)", look(30, "0.9", plays(...then)), ...words(32, 30, "One", "Two", "Three"))))[2][1][2];
  assert.equal(later(["Some(1)"], ["Some(1)"]), 0, "it was over when the step was, and nothing has begun anew");
  assert.equal(later(["Some(1)"], ["Some(2)"]), 3);
  assert.equal(later(["Some(9)"], ["Some(9)"]), 3, "nine times take longer than a step waits");
});

const glides = (ms = "300.0", curve = "EaseInEaseOut", name = "update") => `LayoutAnimation(LayoutAnimation { create: None, update: None, delete: None, ${name}: Some(LayoutTransition { curve: ${curve}, property: Opacity, duration_ms: ${ms}, delay_ms: 0.0 }) })`;
const REST = "LayoutAnimation(LayoutAnimation { create: None, update: None, delete: None })";
const put = (id, y, h = 40) => `Frame { id: ${id}, x: 0, y: ${y}, w: 390, h: ${h} }`;

test("a box that grows out of the one it takes the place of moves what is in it, and so does one that is carried to another place", () => {
  const seen = (...lines) => next(draw("press(id:next)", ...panel(), ...lines))[2];
  assert.equal(seen(REST, put(30, 168), glides(), put(30, 168, 240), REST), 3, "shared with the one before");
  assert.equal(seen(REST, put(30, 168), REST, put(30, 168, 240)), 0, "at once");
  assert.equal(seen(glides(), put(30, 168, 240)), 0, "it was nowhere before: only what was there already is carried");
  assert.equal(seen(REST, put(30, 168), glides("0.0"), put(30, 168, 240)), 0);
  const spring = "Spring(Spring { stiffness: 380.0, damping: 39.0, mass: 1.0, velocity: None, frame_rate: None })";
  assert.equal(seen(put(30, 168), glides("0.0", spring), put(30, 168, 240)), 3);
  assert.equal(next(draw("press(id:next)", glides("410.0", spring, "create"), ...panel()))[2], 3, "what is new comes in as a spring");
  const stood = (y, h) => came(HOME, act(1, 2, "press id:a", draw("press(id:a)", ...made(30, "View"), put(30, 0))), act(1, 3, "press id:next", draw("press(id:next)", glides(), put(30, y, h), ...words(32, 30, "One", "Two", "Three"))))[2][1][2];
  assert.deepEqual([stood(60, 40), stood(0, 90), stood(0, 40)], [3, 0, 0], "one that only gets larger shows at once what has come into it");
});

test("what a shader brings in moves", () => {
  const turns = (ms) => came(HOME, act(1, 2, "press id:a", draw("press(id:a)", ...made(30, "View"))), act(1, 3, "press id:next", draw("press(id:next)", `ShaderTransition { id: 30, duration: ${ms}, reverse: false }`, ...words(32, 30, "One", "Two", "Three"))))[2][1][2];
  assert.deepEqual([turns("300ms"), turns("0ns")], [3, 0]);
  const dialog = (...shader) => next(draw("press(id:next)", ...made(30, "Modal"), modal(30, "None"), ...shader, ...words(32, 30, "One", "Two", "Three")))[2];
  assert.deepEqual([dialog(), dialog("NavShader { id: 30, shader: Some(NavShader { duration: 300ms }) }"), dialog("NavShader { id: 30, shader: None }")], [0, 3, 0]);
});

test("what still moves when the next step begins moves what that brings: a step that only waits for something does not wait for its end", () => {
  const box = draw("press(id:a)", ...made(30, "View"), binds(30, 5));
  const brings = (id) => draw(`press(id:${id})`, ...words(32, 30, "One", "Two", "Three"));
  /** What moves of what comes into a box that has begun to move in the step before. */
  const after = (step, starting = starts(TIMED), more = {}, between = []) => {
    const [first, ...drawn] = act(1, 3, step, draw("it", starting));
    return came(HOME, act(1, 2, "press id:a", box), [first.replace("}", `${Object.entries(more).map(([key, value]) => `,"${key}":${value}`).join("")}}`), ...drawn], between, act(1, 9, "press id:next", brings("next"))).at(-1)[1][2];
  };
  for (const step of ["waitFor text:x", "waitUntil", "wait", "clock.runFor", "clock.fastForward"]) assert.equal(after(step), 3, step);
  assert.equal(after("press id:b"), 0, "any other step has waited until nothing moved");
  assert.equal(after("press id:b", starts(TIMED), { held: true }), 3, "where the clock stands nothing gets to its end");
  assert.equal(after("press id:b", starts(TIMED.replace("300.0", "5000.0"))), 3, "it waits no longer than two seconds");
  assert.equal(after("press id:b", composite(`Sequence([${runs(5)}, Delay(1900.0)])`)), 3, "all of it together");
  assert.equal(after("press id:b", composite(loops(runs(5), "Some(9)"))), 3, "nobody knows how long");
  const rests = (count) => Array.from({ length: count }, (_, at) => act(1, 4 + at, "press id:c"));
  assert.deepEqual([1, 2].map((count) => after("press id:b", starts(TIMED.replace("300.0", "5000.0")), {}, rests(count))), [3, 0], "each step after it waits as long again");
  assert.equal(after("waitFor text:x", starts(TIMED), {}, rests(1)), 0, "over by now");
  assert.equal(after("waitFor text:x", starts(TIMED), {}, act(1, 4, "waitFor text:y", draw("waitFor(text:y)", "Animation(Set { node: 5, value: 1.0 })"))), 0, "somebody has ended it");
  // The same for a box that moves by itself.
  const faded = (step) => came(HOME, act(1, 2, "press id:a", draw("press(id:a)", ...made(30, "View"), look(30, "0.0"))), act(1, 3, step, draw("it", look(30, "1.0", over300(143)))), act(1, 4, "press id:next", brings("next"))).at(-1)[1][2];
  assert.deepEqual([faded("waitFor text:x"), faded("press id:b")], [3, 0]);
});

test("steps in two windows are two steps, in whatever order they are done", () => {
  const press = (number, id, from) => {
    const [first, ...rest] = act(1, number, "window.press id:next", draw("press(id:next)", ...panel(from)));
    return [first.replace("}", `,"window":${JSON.stringify(id)}}`), ...rest];
  };
  const steps = (...all) => read(HOME, ...all).cases[0].steps.slice(1).map(({ step, nth }) => [step, nth]);
  assert.deepEqual(steps(press(2, "main", 30), press(3, "tools", 60)), [["window.press id:next in main", 1], ["window.press id:next in tools", 1]]);
  assert.deepEqual(steps(press(2, "tools", 30), press(3, "main", 60), press(4, "main", 90)), [["window.press id:next in tools", 1], ["window.press id:next in main", 1], ["window.press id:next in main", 2]]);
});

test("what is left over at the very end takes the file with it, also one in which nothing is run", () => {
  const [out, err] = outputsOf(text(before, finish), MARK);
  const verdict = (more = "", also = "") => readBy([], [out + more, err + also], MARK).whole;
  assert.deepEqual([verdict(), verdict("✓ 1 test\n")], [true, true]);
  assert.deepEqual([verdict("── press(id:next): 2 items\n   Frame { id: 4, x: 0, y: 0, w: 1, h: 1 }\n"), verdict("── press(id:next): 2 items\n")], [false, false], "a picture that is not there to its end");
  assert.deepEqual([verdict("── press(id:ne"), verdict("", `${MARK}{"fres`)], [false, false], "a line that is not");
  const none = `${tell({ skips: true })}\n`;
  const left = (more = "", also = "", ended = { passed: true }) => readBy([], [more, none + also], MARK, ended).whole;
  assert.deepEqual([left(), left("✓ 0 tests\n")], [true, true]);
  assert.deepEqual([left(`${draw("alone", frame)}\n`), left("", `${told(3)}\n`), left("", "    beforeAll: beforeAll did not end in 100 ms\n"), left("", "", { passed: true, cut: true })], [false, false, false, false]);
});
