import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { chosen, copiesOf, familiesOf, fitStep, judged, leaving, roomOf, sizesFor } from "../../skills/nsh-app/scripts/core/fit.mjs";
import { createWorld } from "../fakes/world.mjs";

const { families } = JSON.parse(readFileSync(new URL("../../skills/nsh-app/data/platforms.json", import.meta.url), "utf8"));
const node = (type, [x, y, width, height], { id = null, hidden = false, clipped = false } = {}, ...children) => ({ type, id, x, y, width, height, hidden, clipped, children });
const view = (...rest) => node("view", ...rest);
const text = (...rest) => node("text", ...rest);
const USUAL = { name: "1000x800", width: 1000, height: 800, text: 1, family: "desktop", as: "macos", device: "macos", usual: true };
const SMALL = { name: "400x300", width: 400, height: 300, text: 1, family: "desktop", as: "macos", device: "macos", usual: false };
const LARGE_TEXT = { name: "1000x800, text 150 %", width: 1000, height: 800, text: 1.5, family: "desktop", as: "macos", device: "macos", usual: false };
const screen = (size, tree, texts = []) => ({ size, tree: [node("modal", [0, 0, size.width, size.height], {}, ...tree)], texts, step: "press id:next", file: "a.test.tsx" });
const misfits = (screens, before) => judged(screens, before).findings;
const told = (...screens) => misfits(screens).map(({ rule, text: said }) => `${rule}: ${said}`);
const ruled = (...screens) => misfits(screens).map(({ rule }) => rule);

test("text that no longer fits its box is told with what it says, where, how much and at which sizes", () => {
  const title = (width) => [view([0, 0, 200, 40], { id: "side" }, text([10, 10, width, 20]))];
  const found = told(screen(USUAL, title(150), ["Social Automation"]), screen(LARGE_TEXT, title(251.24), ["Social Automation"]), screen({ ...SMALL, name: "a" }, title(210), ["Social Automation"]), screen({ ...SMALL, name: "b" }, title(212), ["Social Automation"]));
  assert.deepEqual(found, ['text_cut: the text "Social Automation" in side is 61 pt too wide for its box at 1000x800, text 150 %, and at 2 more sizes. Seen in a.test.tsx after press id:next']);
});

test("what nobody sees is not told: two points beside a text, four below it", () => {
  const box = (width, height) => [view([0, 0, 100, 20], { id: "pill" }, text([0, 0, width, height]))];
  assert.deepEqual(ruled(screen(USUAL, box(90, 16)), screen(LARGE_TEXT, box(102, 24))), []);
  assert.deepEqual(ruled(screen(USUAL, box(90, 16)), screen(LARGE_TEXT, box(102.1, 24))), ["text_cut"]);
  assert.deepEqual(ruled(screen(USUAL, box(90, 16)), screen(LARGE_TEXT, box(100, 24.1))), ["text_cut"]);
});

test("what stands out at the usual size is meant to, and only what gets worse is told", () => {
  const badge = (x) => [view([100, 100, 40, 40], { id: "bell" }, view([x, 92, 20, 20], {}, text([x, 94, 10, 14])))];
  assert.deepEqual(ruled(screen(USUAL, badge(128)), screen(SMALL, badge(128)), screen(LARGE_TEXT, badge(129))), []);
  assert.deepEqual(ruled(screen(USUAL, badge(128)), screen(LARGE_TEXT, badge(140))), ["out_of_box"]);
  const label = [view([100, 100, 200, 40], { id: "field" }, text([110, 90, 40, 14]))];
  assert.deepEqual(ruled(screen(USUAL, label), screen(SMALL, label)), [], "a label put on the edge of its field");
});

test("text and controls cut at the usual size are wrong there, whatever the other sizes do", () => {
  const row = (width) => [view([900, 10, width, 40], { id: "actions" }, text([905, 12, 40, 14]))];
  const found = misfits([screen(USUAL, row(171)), screen(LARGE_TEXT, row(300))]);
  assert.deepEqual([found.length, found[0].rule, /leaves the window by 71 pt \(right\) at 1000x800 \(the usual size\)\./.test(found[0].text)], [1, "out_of_window", true]);
  assert.deepEqual(ruled(screen(USUAL, [view([0, 0, 50, 20], { id: "chip" }, text([0, 0, 80, 14]))])), ["text_cut"]);
});

test("shapes and pictures without a word may be anywhere", () => {
  const shapes = [view([300, -80, 300, 300]), node("image", [0, 0, 900, 900], { id: "cover" }), view([0, 0, 100, 40], { id: "card" }, node("image", [-20, -20, 200, 200]), view([80, 30, 60, 60]))];
  assert.deepEqual(ruled(screen(USUAL, []), screen(SMALL, shapes)), []);
});

test("something is told of where it begins, and once", () => {
  const wide = (last) => [view([0, 0, 480, 100], { id: "page" }, view([0, 0, 480, 50], { id: "head" }, text([400, 10, 80, 14])), view([0, 50, 480, 50], { id: "foot" }, text([400, 60, last, 14])))];
  assert.equal(told(screen(USUAL, []), screen(SMALL, wide(80))).length, 1);
  const further = misfits([screen(USUAL, []), screen(SMALL, wide(160))]);
  assert.deepEqual(further.map(({ rule, key }) => [rule, key]), [["out_of_window", "macos page/(view) other"], ["text_cut", "macos page/foot/(text) other"]], "but what goes further than that is another thing");
});

test("what can be scrolled to may lie outside the window, and still has to fit its own box", () => {
  const list = (width) => [node("scroll", [0, 0, 400, 300], { id: "log" }, view([0, 0, 400, 2000], {}, view([0, 1500, 400, 40], { id: "row-17" }, text([10, 1510, width, 14]))))];
  assert.deepEqual(ruled(screen(USUAL, []), screen(SMALL, list(300))), []);
  const found = misfits([screen(USUAL, []), screen(SMALL, list(430))]);
  assert.deepEqual(found.map(({ rule, key }) => [rule, key]), [["text_cut", "macos log/row-#/(text) other"]]);
});

test("a drawer kept outside is no mistake; a button that only a small window pushes out is one", () => {
  const drawer = (x) => view([x, 0, 280, 300], { id: "drawer" }, text([x + 10, 10, 100, 14]));
  assert.deepEqual(ruled(screen(USUAL, [drawer(-280)]), screen(SMALL, [drawer(-280)])), []);
  assert.deepEqual(ruled(screen(USUAL, []), screen(SMALL, [drawer(400)])), [], "nor is one that only a narrow window has");
  const button = (x) => view([x, 0, 80, 30], { id: "save" }, text([x + 10, 8, 40, 14]));
  assert.match(told(screen(USUAL, [button(500)], ["Save"]), screen(SMALL, [button(500)], ["Save"]))[0], /^out_of_window: the part with "Save" in save is outside the window at 400x300\./);
});

test("a dialog stands for itself, and so does what hangs on a point without a size", () => {
  const dialog = view([0, 0, 100, 40], { id: "row" }, node("modal", [0, 0, 400, 300], {}, view([50, 50, 300, 200], { id: "ask" }, text([60, 60, 100, 14]))));
  assert.deepEqual(ruled(screen(USUAL, []), screen(SMALL, [dialog])), []);
  const tall = view([0, 0, 100, 40], { id: "row" }, node("modal", [0, 0, 400, 300], {}, view([50, -100, 300, 500], { id: "ask" }, text([60, 60, 100, 14]))));
  assert.deepEqual(ruled(screen(USUAL, []), screen(SMALL, [tall])), ["out_of_window"]);
  const menu = view([100, 40, 0, 0], {}, view([100, 40, 200, 100], { id: "menu" }, text([110, 50, 100, 14])));
  assert.deepEqual(ruled(screen(USUAL, []), screen(SMALL, [menu])), []);
  const around = (half) => [view([200, 150, 0, 0], {}, view([200 - half, 100, half * 2, 100], { id: "tip" }, text([210 - half, 110, 60, 14])))];
  assert.deepEqual(ruled(screen(USUAL, around(50)), screen(SMALL, around(90))), [], "it grows to both sides of its point");
});

test("hidden parts count for nothing, and words are only given to a text that is surely theirs", () => {
  const hidden = view([0, 0, 900, 40], { id: "gone", hidden: true }, text([0, 0, 900, 14]));
  assert.deepEqual(ruled(screen(USUAL, []), screen(SMALL, [hidden])), []);
  const cut = view([0, 0, 50, 20], { id: "chip" }, text([0, 0, 80, 14]));
  assert.match(told(screen(SMALL, [hidden, cut], ["Mine"]))[0], /the text "Mine" in chip/);
  const { found } = leaving({ tree: [cut], texts: ["one", "two"], window: { x: 0, y: 0, width: 400, height: 300 } });
  assert.deepEqual(found.map(({ words }) => words), [[]]);
  const off = view([450, 0, 50, 20], { id: "off" }, text([450, 0, 40, 14]));
  assert.match(told(screen(SMALL, [cut, off], ["Mine"]))[0], /the text "Mine" in chip/, "one that is off the screen is not among what it shows");
  assert.match(told(screen(SMALL, [cut], [`${"long ".repeat(20)}\n end`]))[0], /the text "long long long long long long long long…" in chip/);
});

/** The open list of a field as the toolchain lays it out, 360 wide: the list itself, and a copy of its longest row in a box without a height, which only gives it its width. */
const LONGEST = "Customer care of the whole middle region, branch eighty";
const choices = (width, wanted) => {
  const row = (y, wide) => view([13, y, width - 26, 36], {}, text([23, y + 8, wide, 20], { clipped: wide > width - 36 }));
  return view([8, 113, width - 16, 82], {}, node("scroll", [13, 118, width - 26, 72], {}, row(118, 82), row(154, wanted)), view([13, 190, width - 26, 0], {}, view([13, 190, 0, 0]), view([13, 190, width - 26, 36], { clipped: true }, text([23, 198, wanted, 20], { clipped: true }))));
};

test("a name cut in an open list is told once and by itself, not by the copy that gives the list its width", () => {
  const found = misfits([screen(USUAL, [choices(1000, 587)], ["All", LONGEST]), screen(SMALL, [choices(400, 587)], ["All", LONGEST])]);
  assert.deepEqual(found.map(({ rule }) => rule), ["text_cut"]);
  assert.match(found[0].text, /^the text "Customer care of the whole middle regio…" is \d+ pt too wide for its box at 400x300\./);
});

test("a button without a word is told although the list beside it is laid out with a copy of its longest row", () => {
  const icon = (x) => view([x, 40, 0, 0], {}, view([x, 40, 60, 30], { id: "close", clipped: true }));
  const shows = (x, width) => [choices(width, 82), view([0, 0, width, 300], { id: "page" }, icon(x))];
  const found = misfits([screen(USUAL, shows(100, 1000), ["All", LONGEST]), screen(SMALL, shows(390, 400), ["All", LONGEST])]);
  assert.deepEqual(found.map(({ rule, text }) => [rule, text.includes("close")]), [["out_of_window", true]]);
});

test("a button without a word is told although the title of its own popup is out of sight", () => {
  const popup = (x) => view([x, 40, 0, 0], {}, view([x, 40, 200, 100], { clipped: true }, view([x, 40, 60, 30], { id: "close", clipped: true }), text([x + 80, 50, 100, 14], { clipped: true })));
  const page = (x) => [view([0, 0, 400, 300], { id: "page" }, text([10, 10, 60, 14]), popup(x))];
  const found = misfits([screen(USUAL, page(100), ["Page", "Title"]), screen(SMALL, page(370), ["Page"])]);
  assert.deepEqual(found.map(({ rule }) => rule), ["out_of_window"]);
});

test("the copy that gives a list its width is not told where it hangs out of the window, whatever its rows are called", () => {
  const row = (y, extra) => view([10, y, 300, 36], { id: "row", ...extra }, text([20, y + 8, 200, 20], extra));
  const list = (bottom) => [view([5, bottom - 80, 310, 80], {}, row(bottom - 40), view([10, bottom, 300, 0], {}, row(bottom, { clipped: true })))];
  assert.deepEqual(ruled(screen(USUAL, list(400), ["Longest"]), screen(SMALL, list(300), ["Longest"])), []);
});

test("what hangs on a point and is cut off is only left out where the toolchain says that it does not show", () => {
  const menu = (x) => view([x, 40, 0, 0], {}, view([x, 40, 200, 100], { clipped: true }, text([x + 10, 50, 100, 14], { clipped: true })));
  const page = (x) => [view([0, 0, 400, 300], { id: "page" }, text([10, 10, 60, 14]), menu(x))];
  assert.deepEqual(ruled(screen(USUAL, page(100), ["Title", "Copy"]), screen(SMALL, page(350), ["Title", "Copy"])), ["out_of_window"], "it shows, and the window cuts it");
  assert.deepEqual(ruled(screen(USUAL, page(100), ["Title"]), screen(SMALL, page(350), ["Title"])), [], "it does not");
  assert.deepEqual(ruled(screen(USUAL, page(100)), screen(SMALL, page(350), ["a", "b", "c", "d"])), ["out_of_window"], "nobody can tell");
});

test("the same mistake has the same name whatever the sizes, the points and the row, and another one where it reaches the usual size", () => {
  const row = (id, width) => [view([0, 0, 50, 20], { id }, text([0, 0, width, 14]))];
  const key = (...screens) => misfits(screens).map((item) => item.key);
  const first = key(screen(USUAL, row("row-1", 40)), screen(SMALL, row("row-1", 80)));
  assert.notDeepEqual(key(screen(USUAL, row("row-1", 80)), screen(SMALL, row("row-1", 80))), first);
  const listed = (id, width) => [node("list", [0, 0, 400, 300], { id: "log" }, ...row(id, width))];
  assert.deepEqual(key(screen(USUAL, listed("row-22", 40)), screen(LARGE_TEXT, listed("row-22", 95))), key(screen(USUAL, listed("row-1", 40)), screen(SMALL, listed("row-1", 80))));
});

test("the second step of a form is not the first one, and what only differs by the record it shows is the same", () => {
  const key = (id) => misfits([screen(USUAL, []), screen(SMALL, [view([0, 0, 50, 20], { id }, text([0, 0, 80, 14]))])])[0].key;
  assert.notEqual(key("step-1"), key("step-2"));
  assert.notEqual(key("col-999"), key("col-998"));
  assert.equal(key("order-10482"), key("order-10499"));
  assert.equal(key("job-0a1b2c3d-4e5f-4a7b-8c9d-0123456789ab"), key("job-ffffffff-4e5f-4a7b-8c9d-0123456789ab"));
  assert.equal(key("card-64b7f3a2c9e177d2f0a1b2c3"), key("card-74b7f3a2c9e177d2f0a1b2c4"));
});

test("what was in view when the work began and now lies wholly outside at every size is told", () => {
  const save = (x) => [view([x, 0, 80, 30], { id: "save" }, text([x + 10, 8, 40, 14]))];
  const { view: before } = judged([screen(USUAL, save(500), ["Save"]), screen(SMALL, save(300), ["Save"])]);
  const moved = [screen(USUAL, save(1050), ["Save"]), screen(SMALL, save(1050), ["Save"])];
  assert.deepEqual(misfits(moved), [], "without a word on how it was, it may be a drawer");
  const found = misfits(moved, before);
  assert.deepEqual(found.map(({ rule, key, text: said }) => [rule, key, said]), [["out_of_window", "macos save/(view) gone", 'the part with "Save" in save is outside the window at 1000x800 (the usual size), and was in view there before. Seen in a.test.tsx after press id:next']]);
  assert.deepEqual(misfits([...moved, screen(USUAL, save(500), ["Save"])], before), [], "a drawer that a test still opens");
  assert.deepEqual(misfits([screen(USUAL, []), screen(SMALL, [])], before), [], "what is no longer there at all is for the tests to miss");
  assert.deepEqual(misfits(moved, ["macos other/(view)"]), []);
});

test("each system is held against itself, and a mistake that several have is told in the same words", () => {
  const on = (size, name) => ({ ...size, as: name, device: name, name: name === "macos" ? size.name : `${size.name} on ${name}`, beside: name !== "macos" });
  const bar = (width) => [view([0, 0, width, 40], { id: "bar" }, text([0, 0, 40, 14]))];
  const both = (size, tree, other) => [screen(size, tree), screen(on(size, "windows"), other)];
  const mine = misfits([...both(USUAL, bar(500), bar(500)), ...both(SMALL, bar(300), bar(560))]);
  assert.deepEqual(mine.map(({ key, text: said }) => [key, said]), [["windows bar/(view) other", 'something in bar leaves the window by 160 pt (right) at 400x300 on windows. Seen in a.test.tsx after press id:next']]);
  const apart = misfits([...both(USUAL, bar(1100), bar(500)), ...both(SMALL, bar(560), bar(480))]);
  assert.deepEqual(apart.map(({ text: said }) => /at (.*?)\. Seen/.exec(said)[1]), ["1000x800 (the usual size)", "400x300 on windows"], "each by what is wrong there");
  const further = misfits([...both(USUAL, bar(500), bar(500)), ...both(SMALL, bar(560), bar(600))]);
  assert.deepEqual(further.map(({ text: said }) => /by \d+ pt/.exec(said)[0]), ["by 160 pt", "by 200 pt"]);
  const shared = misfits([...both(USUAL, bar(500), bar(500)), ...both(SMALL, bar(560), bar(560))]);
  assert.deepEqual(shared.map(({ key }) => key), ["macos bar/(view) other", "windows bar/(view) other"], "so that one that is left is not new once the other is mended");
  assert.equal(new Set(shared.map(({ text: said }) => said)).size, 1);
  assert.match(shared[0].text, /by 160 pt \(right\) at 400x300\. Seen in .* The same at 400x300 on windows$/);
  const cut = (size, width, inner) => screen(size, [view([0, 0, width, 40], { id: "bar" }, text([0, 0, inner, 14]))]);
  const unlike = misfits([cut(USUAL, 50, 40), cut(on(USUAL, "windows"), 50, 40), cut(SMALL, 390, 400), cut(on(SMALL, "windows"), 400, 410)]);
  assert.deepEqual(unlike.map(({ rule, text: said }) => [rule, / is | leaves the window /.exec(said)[0].trim()]), [["text_cut", "is"], ["text_cut", "leaves the window"]], "one leaves its box and the other the window, by the same");
  const elsewhere = misfits([cut(USUAL, 50, 40), cut(on(USUAL, "windows"), 50, 40), cut(SMALL, 50, 60), cut(on(LARGE_TEXT, "windows"), 50, 60)]);
  assert.deepEqual(elsewhere.map(({ text: said }) => /at (.*?)\. Seen/.exec(said)[1]), ["400x300", "1000x800, text 150 % on windows"], "the same at another size is told with its own size");
  assert.ok(elsewhere.every(({ text: said }) => !said.includes("The same")));
});

test("what an app is made for: its manifest says, or its tests, or its having a window", () => {
  const of = (platforms, texts = [], window = null) => familiesOf({ platforms, window }, texts, families).map(({ family, as }) => `${family} as ${as}`);
  assert.deepEqual(of(["ios", "windows"], ['platform: "web"'], {}), ["desktop as windows", "ios as ios"]);
  assert.deepEqual(of([], ["open(x, { platform: 'android' })", 'platform:"linux"'], {}), ["desktop as linux", "android as android"]);
  assert.deepEqual([of([], ["platform: chosen"], {}), of([])], [["desktop as macos"], []]);
  assert.deepEqual(of(["windows", "macos"]), ["desktop as macos", "desktop as windows"], "each system, as each may have parts of its own");
});

test("an app for a watch is measured at the sizes of one instead of a phone's, and at those of the other systems it is made for", () => {
  const of = (platforms, kinds, texts = []) => familiesOf({ platforms, kinds, window: null }, texts, families).map(({ family, as }) => `${family} as ${as}`);
  assert.deepEqual(of(["android"], ["watch"]), ["watch as android"]);
  assert.deepEqual(of(["ios", "android", "web"], ["watch"]), ["ios as ios", "web as web", "watch as android"]);
  assert.deepEqual(of([], [], ['platform: "android"']), ["android as android"], "a test alone tells no watch from a phone");
  assert.deepEqual(of(["android"], ["fridge"]), ["android as android"], "a kind that nobody knows");
  const sizes = sizesFor({ family: "watch", as: "android" }, { window: null }, families);
  assert.deepEqual(sizes.map(({ name }) => name), ["227x227", "192x192", "192x192, text 124 %"]);
  assert.equal(roomOf({ platforms: ["android"], kinds: ["watch"], window: null }, families), 192 - 32);
});

test("every kind of screen is among the sizes: folded, flipped, upright on a wall", () => {
  const names = (family) => sizesFor({ family, as: family }, { window: null }, families).map(({ name }) => name);
  for (const [family, wanted] of Object.entries({ ios: ["951x669", "466x678"], android: ["360x374", "673x841", "1080x1920"], web: ["1080x1920"], desktop: ["1080x1920"] })) {
    for (const name of wanted) assert.ok(names(family).includes(name), `${name} on ${family}`);
  }
  const withFold = Object.values(families).flatMap(({ sizes }) => sizes).filter(({ regions }) => regions);
  assert.deepEqual(withFold.map(({ width, height }) => `${width}x${height}`), ["951x669"], "Android does not say where its fold is");
  for (const { width, height, regions } of withFold) {
    for (const { bounds: { origin, size } } of regions) assert.ok(origin.x >= 0 && origin.y >= 0 && origin.x + size.width <= width && origin.y + size.height <= height);
  }
});

/** A phone that folds, with its fold from 460 to 491. */
const HALF_OPEN = { ...USUAL, name: "951x669", width: 951, height: 669, as: "ios", device: "ios", usual: false, regions: [{ kind: "division", bounds: { origin: { x: 460, y: 0 }, size: { width: 31, height: 669 } } }] };
const pressedAt = (frame, { id = "save", more = {}, around = (part) => part, controls = [frame], size = HALF_OPEN } = {}) =>
  misfits([{ ...screen(size, [around(view(frame, { id, ...more }, text([frame[0] + 2, frame[1] + 2, 8, 14])))], ["Save"]), controls }]);

test("what is pressed and lies on a fold is told, with where", () => {
  const [found, ...others] = pressedAt([456, 10, 48, 44]);
  assert.deepEqual([others.length, found.rule, found.severity, found.key], [0, "on_fold", "error", "ios save/(view) fold"]);
  assert.equal(found.text, 'the part with "Save" in save lies on the fold at 951x669, with less than 44 pt of it beside the fold. Seen in a.test.tsx after press id:next');
  assert.equal(pressedAt([417, 10, 60, 44]).length, 1, "43 points are too few");
  assert.equal(pressedAt([416, 10, 60, 44]).length, 0, "44 are enough");
  assert.equal(pressedAt([0, 10, 951, 44]).length, 0, "a row across both halves is pressed on either");
  assert.equal(pressedAt([412, 10, 50, 44]).length, 0, "two points nobody misses");
  assert.equal(pressedAt([491, 10, 44, 44]).length, 0, "beside it");
});

test("what is on a fold and not to be pressed there, or can be moved away from it, is not told", () => {
  const at = [456, 10, 48, 44];
  assert.equal(pressedAt(at, { controls: [] }).length, 0, "a picture or a word");
  assert.equal(pressedAt(at, { controls: null }).length, 0, "at a size that a test has given the window itself");
  assert.equal(pressedAt(at, { more: { hidden: true } }).length, 0);
  assert.equal(pressedAt([456, 700, 48, 44], { around: (part) => node("scroll", [0, 0, 951, 669], {}, part) }).length, 0, "further down a list");
  assert.equal(pressedAt(at, { around: (part) => node("scroll", [0, 0, 951, 60], { id: "chips" }, view([0, 0, 1800, 60], {}, part)) }).length, 0, "in what moves sideways");
  assert.equal(pressedAt(at, { around: (part) => node("scroll", [0, 0, 951, 669], { id: "list" }, view([0, 0, 951, 2000], {}, part)) }).length, 1, "a list moves up and down, and stays on the fold");
  assert.equal(pressedAt(at, { around: (part) => node("scroll", [0, 0, 951, 669], { id: "list" }, view([0, 0, 1100, 2000], {}, part)) }).length, 1, "also one in which something is too wide");
  assert.equal(pressedAt(at, { size: { ...HALF_OPEN, regions: [{ ...HALF_OPEN.regions[0], kind: "occlusion" }] } }).length, 0, "a camera is no fold");
  assert.equal(pressedAt(at, { size: { ...HALF_OPEN, regions: null } }).length, 0);
});

test("a field on a fold is told without being named as a control, a fold across the middle is one too, and rows of a list are told once", () => {
  const field = { ...screen(HALF_OPEN, [node("input", [440, 10, 60, 40], { id: "code" })]), controls: [] };
  assert.deepEqual(misfits([field]).map(({ key }) => key), ["ios code/(input) fold"]);
  const flat = { ...HALF_OPEN, name: "669x951", width: 669, height: 951, regions: [{ kind: "division", bounds: { origin: { x: 0, y: 460 }, size: { width: 669, height: 31 } } }] };
  assert.deepEqual([pressedAt([10, 456, 48, 44], { size: flat }).length, pressedAt([10, 300, 48, 300], { size: flat }).length], [1, 0]);
  const frames = [[456, 10, 44, 44], [456, 60, 44, 44]];
  const rows = node("list", [0, 0, 951, 669], { id: "log" }, ...frames.map((frame, at) => view(frame, { id: `delete-${at}` })));
  assert.deepEqual(misfits([{ ...screen(HALF_OPEN, [rows]), controls: frames }]).map(({ key }) => key), ["ios log/delete-#/(view) fold"]);
});

test("of a control and what is around it at just its size, the control is named", () => {
  const frame = [456, 10, 48, 44];
  const keys = (tree) => misfits([{ ...screen(HALF_OPEN, [tree]), controls: [frame] }]).map(({ key }) => key);
  const button = (id, ...inside) => view(frame, { id }, ...inside);
  assert.deepEqual(keys(view(frame, { id: "slot" }, button("save"))), ["ios slot/save/(view) fold"]);
  assert.notDeepEqual(keys(view(frame, { id: "slot" }, button("save"))), keys(view(frame, { id: "slot" }, button("send"))));
  assert.deepEqual(keys(view(frame, { id: "slot" }, view(frame, {}, button("save")))), ["ios slot/view/save/(view) fold"].map((key) => key.replace("slot/view/save", "slot/save")));
  assert.deepEqual(keys(button("save", view(frame), text(frame, { id: "label" }))), ["ios save/(view) fold"], "what is in it is not the control");
  assert.deepEqual(keys(button("save", view(frame, { id: "old", hidden: true }))), ["ios save/(view) fold"]);
});

test("a mistake at the size of a watch is another one than the same at a phone's", () => {
  const save = (width) => [view([0, 0, 50, 20], { id: "save" }, text([0, 0, width, 14]))];
  const at = (device) => misfits([screen({ ...USUAL, as: "android", device }, save(40)), screen({ ...SMALL, as: "android", device }, save(80))])[0].key;
  assert.deepEqual([at("android"), at("watch")], ["android save/(text) other", "watch save/(text) other"]);
  const [size] = sizesFor({ family: "watch", as: "android" }, { window: null }, families);
  assert.deepEqual([size.device, size.as], ["watch", "android"]);
});

test("sizes follow the app's own window, are never smaller than it can be, and are each measured once", () => {
  const desktop = (window) => sizesFor({ family: "desktop", as: "macos" }, { window }, families);
  assert.deepEqual(desktop({ defaultSize: { width: 1180, height: 780 }, minSize: { width: 360, height: 560 } }).map(({ name }) => name), ["1180x780", "360x560", "1180x780, text 150 %", "787x560", "360x560, text 150 %", "1180x780, text 125 %", "1092x566", "640x672", "1080x1920"]);
  const fixed = desktop({ defaultSize: { width: 900, height: 700 }, minSize: { width: 900, height: 700 } });
  assert.deepEqual([fixed.map(({ name }) => name), fixed.filter(({ usual }) => usual).length], [["900x700", "900x700, text 150 %", "900x700, text 125 %", "1092x700", "1080x1920"], 1]);
  for (const odd of [null, {}, { defaultSize: "large", minSize: { width: -5, height: Number.NaN } }]) assert.equal(desktop(odd)[0].name, "1280x800");
  for (const family of ["ios", "android", "web"]) {
    const sizes = sizesFor({ family, as: family }, { window: { minSize: { width: 900, height: 900 } } }, families);
    assert.deepEqual([sizes.length, sizes.every(({ width }) => width >= 320), sizes[0].name], [families[family].sizes.length, true, `${families[family].sizes[0].width}x${families[family].sizes[0].height}`], "a phone has no window to be made smaller");
  }
});

test("a page zoomed to 120, 125 and 150 % is measured, and a phone as narrow as its system can make it", () => {
  const widths = (family) => sizesFor({ family, as: family }, { window: null }, families).map(({ width }) => width);
  const [page, ...others] = widths("web");
  for (const zoom of [1.2, 1.25, 1.5, 2, 4]) assert.ok(others.includes(Math.round(page / zoom)), `${zoom}`);
  // From 1024 on `lg:` holds, so this is where the widest layout has the least room.
  assert.ok(others.includes(1024));
  for (const family of ["ios", "android"]) assert.equal(Math.min(...widths(family)), 320, family);
  assert.equal(roomOf({ platforms: ["ios"], window: null }, families), 320 - 32, "a fixed width that only the narrowest phone has no room for is told");
});

test("an app with many tests is measured at the most telling sizes, of every kind of device", () => {
  const all = [["d1", "d2", "d3", "d4"], ["i1", "i2", "i3", "i4"]];
  assert.deepEqual(chosen(all, 5).left, []);
  assert.deepEqual(chosen(all, 40), { sizes: ["d1", "i1", "d2", "i2", "d3", "i3"], left: ["d4", "i4"] });
  assert.equal(chosen(all, 4000).sizes.length, 6);
});

test("a second system with the same sizes is measured at the usual one, the smallest one and with large text, however many tests there are", () => {
  const perSystem = familiesOf({ platforms: ["macos", "windows"], window: null }, [], families).map((family) => sizesFor(family, { window: null }, families));
  assert.deepEqual(perSystem[1].map(({ name, as, usual }) => [name, as, usual]), [["1280x800 on windows", "windows", true], ["480x360 on windows", "windows", false], ["1280x800, text 150 % on windows", "windows", false]]);
  assert.deepEqual([perSystem[0].length, chosen(perSystem, 1).left], [families.desktop.sizes.length, []]);
  // Large text is a setting there and not on a Mac: it comes before what is measured on the first one only for being a little narrower.
  assert.ok(chosen(perSystem, 30).sizes.some(({ name }) => name === "1280x800, text 150 % on windows"));
  assert.deepEqual(chosen(perSystem, 4000).sizes.map(({ name }) => name), ["1280x800", "480x360", "1280x800, text 150 %", "1280x800 on windows"]);
});

test("a helper that opens the app is copied with the test, all else is loaded from where it is", () => {
  const link = (from, at = 1) => ({ from, at });
  const facts = new Map([
    ["tests/a.test.tsx", { text: "a", links: [link("nsh/test"), link("./help/open"), link("../src/state"), link("nsh"), { from: "./types" }], loads: [] }],
    ["tests/b.test.tsx", { text: "b", links: [link("@/tests/help/round")], loads: [] }],
    ["tests/plain.test.ts", { text: "p", links: [link("../src/state")], loads: [] }],
    ["tests/help/open.ts", { text: "o", links: [link("./round"), link("nsh/test")], loads: [] }],
    ["tests/help/round.ts", { text: "r", links: [link("./open"), link("../../src/state")], loads: [] }],
    ["src/state.ts", { text: "s", links: [], loads: [] }],
  ]);
  const copies = copiesOf({ tests: ["tests/a.test.tsx", "tests/b.test.tsx", "tests/plain.test.ts"], facts, aliases: [{ short: "@/", place: "", open: true }], module: "nsh/test" });
  assert.deepEqual(copies.map(({ name, files }) => [name, files.map((file) => file.name)]), [["tests/a.test.tsx", ["tests/a.test.tsx", "tests/help/open.ts", "tests/help/round.ts"]], ["tests/b.test.tsx", ["tests/b.test.tsx", "tests/help/round.ts", "tests/help/open.ts"]]]);
  assert.deepEqual(copies[0].files[0].turns.map(({ to, file, spelled }) => [to, file ?? spelled]), [["harness", undefined], ["copy", "tests/help/open.ts"], ["original", "../src/state"]]);
  assert.deepEqual(copies[1].files[0].turns, [{ at: 1, length: 18, to: "copy", file: "tests/help/round.ts" }]);
});

test("what a test loads later is loaded from where it is, too, and a helper that opens the app is a helper however it is loaded", () => {
  const facts = new Map([
    ["tests/a.test.tsx", { text: "a", links: [{ from: "tool/test", at: 1 }], loads: [{ from: "../src/state", at: 30 }, { from: "./help/open", at: 60 }, { from: "tool/test", at: 90 }] }],
    ["tests/later.test.tsx", { text: "l", links: [], loads: [{ from: "./help/open", at: 5 }] }],
    ["tests/plain.test.tsx", { text: "p", links: [], loads: [{ from: "../src/state", at: 5 }] }],
    ["tests/help/open.ts", { text: "o", links: [{ from: "tool/test", at: 1 }], loads: [{ from: "../../src/state", at: 9 }] }],
    ["src/state.ts", { text: "s", links: [], loads: [] }],
  ]);
  const copies = copiesOf({ tests: ["tests/a.test.tsx", "tests/later.test.tsx", "tests/plain.test.tsx"], facts, aliases: [], module: "tool/test" });
  assert.deepEqual(copies.map(({ name, files }) => [name, files.map((file) => file.name)]), [["tests/a.test.tsx", ["tests/a.test.tsx", "tests/help/open.ts"]], ["tests/later.test.tsx", ["tests/later.test.tsx", "tests/help/open.ts"]]]);
  assert.deepEqual(copies[0].files[0].turns, [{ at: 1, length: 9, to: "harness" }, { at: 30, length: 12, to: "original", spelled: "../src/state" }, { at: 60, length: 11, to: "copy", file: "tests/help/open.ts" }, { at: 90, length: 9, to: "harness" }]);
  assert.deepEqual(copies[0].files[1].turns.at(-1), { at: 9, length: 15, to: "original", spelled: "../../src/state" });
});

/** A world whose app has one test that opens it. */
function app(change = {}) {
  const world = createWorld();
  world.project = { ...world.project, tests: ["App.test.tsx"], design: { ...world.project.design, window: {} }, ...change };
  world.files.set("App.test.tsx", 'import { open } from "tool/test";');
  world.checks.facts.set("App.test.tsx", { ...world.checks.plain, links: [{ from: "tool/test", at: 22 }] });
  world.checks.screens = (size) => [{ tree: [view([0, 0, size.width, size.height], { id: "page" }, text([10, 10, 100, 14]))] }];
  return world;
}
const step = async (world) => fitStep(world.as(100), { path: "/tool", root: "/work/app-a", job: "j" });

test("why nothing was measured is said, each reason by its name", async () => {
  const code = async (change, adjust = () => {}) => {
    const world = app(change);
    adjust(world);
    const { ran, code: said } = await step(world);
    return [ran, said, world.checks.fits.length];
  };
  assert.deepEqual(await code({ tests: [] }), [false, "no_tests", 0]);
  assert.deepEqual(await code({ design: { platforms: [], window: null } }), [false, "no_platform", 0]);
  assert.deepEqual(await code({}, ({ checks }) => checks.facts.clear()), [false, "no_screens", 0], "tests of plain code");
  assert.deepEqual(await code({}, ({ checks }) => (checks.screens = () => [])), [false, "no_screens", 1]);
  assert.deepEqual(await code({}, ({ checks }) => (checks.ports.fit.capabilities = () => ({ measure: false }))), [false, "unsupported", 0]);
  assert.deepEqual(await code({}, ({ checks }) => (checks.ports.scanner.look = async () => ({ ok: false, code: "offline" }))), [false, "offline", 0]);
  assert.deepEqual(await code({ large: ["App.test.tsx"] }), [false, "no_screens", 0], "a test too long to be read");
  const broken = ({ checks }) => Object.assign(checks, { screens: () => [], fit: { ran: true, code: null, files: [{ size: 0, test: 0, failed: true, tests: 0, stopped: 0, ends: [] }] } });
  assert.deepEqual(await code({}, broken), [false, "failed", 1], "an app that cannot be opened at all has no clean bill");
});

test("what was seen before a run was cut short counts, and the run does not", async () => {
  const world = app();
  world.checks.fit = { ran: false, code: "timeout" };
  world.checks.screens = (size) => [{ tree: [view([0, 0, 500, 40], { id: "bar" }, text([0, 0, 40, 14]))], texts: ["Go"] }].filter(() => size.width < 1000 || size.text === 1);
  const { ran, code, findings, seen } = await step(world);
  assert.deepEqual([ran, code, findings.map(({ rule }) => rule), seen.sizes], [false, "timeout", ["out_of_window"], ["1000x800", "400x300"]]);
  const away = app();
  away.checks.screens = () => [{ tree: [view([1050, 0, 100, 40], { id: "bar" }, text([1050, 0, 40, 14]))] }];
  const again = () => fitStep(away.as(100), { path: "/tool", root: "/work/app-a", job: "j", before: ["desk bar/(view)"] });
  assert.equal((await again()).findings.length, 1);
  away.checks.fit = { ran: false, code: "timeout" };
  assert.deepEqual((await again()).findings, [], "a test that was not reached may still have it in view");
});

test("a size that a test has chosen is its own system's, also where another one opens at just that", async () => {
  const world = app({ design: { platforms: ["phone", "desk"], window: {} } });
  const wide = [view([0, 0, 1100, 40], { id: "bar" }, text([0, 0, 40, 14]))];
  world.checks.screens = (size) => (size.as === "phone" && size.usual ? [{ at: [1000, 800], tree: wide }] : []);
  const { findings } = await step(world);
  assert.deepEqual(findings.map(({ key }) => key), ["phone bar/(view) other"], "an old mistake on the desk is no excuse for it");
});

test("a test that ends when its window really changes has been run all the same", async () => {
  const world = app();
  const file = { size: 0, test: 0, tests: 1, stopped: 0, ends: [] };
  world.checks.fit = { ran: true, code: null, files: [{ ...file, again: false, failed: false }, { ...file, again: true, failed: true }] };
  assert.deepEqual((await step(world)).seen.not_run, []);
});

test("the request names each size once, the devices its tests may be written for, and what could not be run", async () => {
  const world = app({ design: { platforms: ["phone", "desk"], window: { minSize: { width: 500 } } } });
  world.checks.fit = { ran: true, code: null, files: [{ size: 0, test: 0, failed: false, tests: 4, stopped: 0, ends: [] }, { size: 1, test: 0, failed: true, tests: 0, stopped: 0, ends: [] }, { size: 2, test: 0, failed: false, tests: 4, stopped: 3, ends: [] }], other: 2 };
  const { ran, seen } = await step(world);
  const [{ sizes, tests, toolchain, untouched }] = world.checks.fits;
  assert.deepEqual([toolchain, untouched, tests[0].files[0].turns[0].to], ["/tool", false, "harness"]);
  assert.deepEqual(sizes.map(({ name, names, as }) => [name, names, as]), [["1000x800", ["desk"], "desk"], ["390x800", ["phone"], "phone"], ["500x300", ["desk"], "desk"], ["320x600, text 200 %", ["phone"], "phone"], ["1000x800, text 150 %", ["desk"], "desk"]]);
  assert.equal(sizes.filter(({ usual }) => usual).length, 2);
  assert.deepEqual([ran, seen.tests, seen.stopped, seen.not_run, seen.for_others, seen.left], [true, 8, 3, ["App.test.tsx"], 2, []]);
});

test("a size at which nothing could be opened is said to be left out, and what goes along with a size reaches whoever measures", async () => {
  const world = app();
  const regions = HALF_OPEN.regions;
  world.checks.ports.sizing.families.desk.sizes[1].regions = regions;
  const drawn = world.checks.screens;
  world.checks.screens = (size) => (size.width === 400 ? [] : drawn(size));
  const { ran, code, seen } = await step(world);
  assert.deepEqual([ran, code, seen.sizes, seen.left], [true, null, ["1000x800", "1000x800, text 150 %"], ["400x300"]]);
  assert.deepEqual(world.checks.fits[0].sizes.map((size) => size.regions), [null, regions, null]);
});

test("a size without its fold is not taken for the one that has it", async () => {
  const world = app();
  world.checks.ports.sizing.families.desk.sizes[1].regions = HALF_OPEN.regions;
  const drawn = world.checks.screens;
  world.checks.screens = (size) => (size.width === 400 ? [] : drawn(size).flatMap((one) => [one, ...(size.usual ? [{ ...one, at: [400, 300] }] : [])]));
  const { seen } = await step(world);
  assert.deepEqual([seen.sizes, seen.left], [["1000x800", "1000x800, text 150 %"], ["400x300"]], "a test has given the window its size and no fold");
});

test("where two systems have a size in common, its name says which it is", async () => {
  const world = app({ design: { platforms: ["phone", "desk"], window: null } });
  world.checks.ports.sizing.families.phone.sizes[0] = { ...world.checks.ports.sizing.families.phone.sizes[0], width: 400, height: 300, text: 1 };
  const drawn = world.checks.screens;
  world.checks.screens = (size) => (size.as === "phone" && size.width === 400 ? [] : drawn(size));
  const { seen } = await step(world);
  assert.ok(seen.left.includes("400x300 on phone") && seen.sizes.includes("400x300 on desk") && seen.sizes.includes("1000x800"), JSON.stringify(seen));
  const { android, web } = families;
  assert.ok(android.sizes.some(({ width }) => width === 1080) && web.sizes.some(({ width }) => width === 1080), "an app for both has that size twice");
});

test("where tests end early is told, what ends most of them first, with the sizes it does so at", async () => {
  const world = app();
  const ended = (size, ...ends) => ({ size, test: 0, again: false, failed: false, tests: 9, stopped: ends.length, ends });
  world.checks.fit = { ran: true, code: null, files: [ended(0, "own words"), ended(1, "no `id:nav`", "no `id:nav`", "own words"), ended(2, "no `id:nav`"), { ...ended(1, "no `id:nav`"), again: true }] };
  assert.deepEqual((await step(world)).seen.stopped_at, [{ why: "no `id:nav`", tests: 4, sizes: ["400x300", "1000x800, text 150 %"] }, { why: "own words", tests: 2, sizes: ["1000x800", "400x300"] }]);
  world.checks.fit.files = [ended(1, ...Array.from({ length: 12 }, (_, at) => `reason ${at}`), "reason 11")];
  const { seen } = await step(world);
  assert.deepEqual([seen.stopped, seen.stopped_at.length, seen.stopped_at[0]], [13, 5, { why: "reason 11", tests: 2, sizes: ["400x300"] }]);
  world.checks.fit.files = [{ size: 1, test: 0, failed: false, tests: 2, stopped: 1, ends: [] }];
  assert.deepEqual((await step(world)).seen.stopped_at, [], "a reason that nobody gave is none");
  world.checks.fit.files = [ended(1, "b", "a")];
  assert.deepEqual((await step(world)).seen.stopped_at.map(({ why }) => why), ["a", "b"], "the same answer each time, whichever test was faster");
});

test("a window that a test has made smaller is judged by the size it had, unless it cannot be made so small", async () => {
  const wide = [view([0, 0, 700, 40], { id: "bar" }, text([0, 0, 40, 14]))];
  const at = async (sizes, minSize) => {
    const world = app({ design: { platforms: ["desk"], window: { minSize } } });
    world.checks.screens = (size) => (size.usual ? [{ tree: wide }, ...sizes.map((own) => ({ at: own, tree: wide }))] : []);
    const { findings, seen } = await step(world);
    return [findings.map(({ text: said }) => / at (.+?)\. Seen/.exec(said)[1]), seen.sizes];
  };
  assert.deepEqual(await at([[600, 500]]), [["600x500"], ["1000x800"]]);
  assert.deepEqual(await at([[600, 500], [500, 300]], { width: 550 }), [["600x500"], ["1000x800"]]);
  assert.deepEqual((await at([[1000, 800], ["wide", 3], [0, 0]]))[0], [], "back at the usual size, or at none");
  const back = app({ design: { platforms: ["desk"], window: null } });
  back.checks.screens = (size) => (size.width === 400 ? [{ at: [1000, 800], tree: [view([0, 0, 1100, 40], { id: "bar" }, text([0, 0, 40, 14]))] }] : []);
  assert.match((await step(back)).findings[0].text, /at 1000x800 \(the usual size\)/, "what is only seen after a window was small for a while");
});

test("a test that is written for one system is only run for that one", async () => {
  const world = app({ design: { platforms: ["desk", "bench"], window: null } });
  world.checks.ports.sizing.families.desk.names = ["desk", "bench", "stool"];
  await step(world);
  assert.deepEqual(world.checks.fits[0].sizes.map(({ name, as, names }) => [name, as, names]), [["1000x800", "desk", ["desk", "stool"]], ["400x300", "desk", ["desk", "stool"]], ["1000x800, text 150 %", "desk", ["desk", "stool"]], ["1000x800 on bench", "bench", ["bench", "stool"]], ["400x300 on bench", "bench", ["bench", "stool"]], ["1000x800, text 150 % on bench", "bench", ["bench", "stool"]]]);
});
