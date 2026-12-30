import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { chosen, comparable, copiesOf, familiesOf, fitStep, judged, leaving, quietIn, roomOf, sizesFor, still, unseenBy } from "../../skills/nsh-app/scripts/core/fit.mjs";
import { lookAtSizes, verify } from "../../skills/nsh-app/scripts/core/verify.mjs";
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

/** A phone with a camera above and a bar of its own below, and the same on its side. */
const PHONE = { ...USUAL, name: "393x852", width: 393, height: 852, as: "ios", device: "ios", safe: { top: 59, bottom: 34, left: 0, right: 0 } };
const ON_SIDE = { ...PHONE, name: "852x393", width: 852, height: 393, usual: false, safe: { top: 0, bottom: 21, left: 59, right: 59 } };
/** What is wrong at the edges of the device, as `place side`; `texts` are the words of each text in turn. */
const edges = (...screens) => misfits(screens).filter(({ rule }) => rule === "under_cutout").map(({ key }) => key.replace(/^ios | edge$/g, ""));
const phone = (tree, { size = PHONE, texts = [], controls = [] } = {}) => ({ ...screen(size, tree, texts), controls });
const scrolled = (type, frame, by, high, { id = "log", first = 0 } = {}) => node(type, frame, { id }, view([frame[0], frame[1] + first - by, frame[2], high], {}, ...Array.from({ length: Math.floor(high / 56) }, (_, at) => view([0, frame[1] + first - by + at * 56, frame[2], 56], { id: `row-${at}` }, text([16, frame[1] + first - by + at * 56 + 19, frame[2] - 32, 17])))));

test("what is read or pressed beneath a camera or the device's own bar is told, with where and how much is kept there", () => {
  const [found, ...others] = misfits([phone([view([0, 20, 393, 60], { id: "head" }, text([16, 30, 361, 17]))], { texts: ["Orders"] })]);
  assert.deepEqual([others.length, found.rule, found.severity, found.key], [0, "under_cutout", "error", "ios head/(text) top edge"]);
  assert.equal(found.text, 'the text "Orders" in head lies in the 59 pt at the top that the device keeps for the clock and the camera, at 393x852. Seen in a.test.tsx after press id:next');
  const button = (frame, more) => edges(phone([view(frame, { id: "save", ...more })], { controls: [frame] }));
  assert.deepEqual(button([16, 786, 361, 50]), ["save/(view) bottom"], "sixteen points from the edge are not enough");
  assert.deepEqual(button([16, 768, 361, 50]), [], "right above the bar");
  assert.deepEqual(button([16, 10, 44, 44]), ["save/(view) top"]);
  assert.deepEqual(edges(phone([node("input", [16, 800, 361, 44], { id: "note" })])), ["note/(input) bottom"], "a field without being named as a control");
});

test("grounds, pictures, and what is hidden or outside the window may lie beneath the edges of a device", () => {
  const at = [16, 10, 100, 17];
  assert.deepEqual(edges(phone([view([0, 0, 393, 300], { id: "ground" }), node("image", [0, 0, 393, 852], { id: "cover" }), node("canvas", [0, 0, 393, 200], {}, text(at))])), []);
  assert.deepEqual(edges(phone([text(at, { hidden: true })])), []);
  assert.deepEqual(edges(phone([text([16, -40, 100, 17]), text([16, 900, 100, 17])])), []);
  assert.deepEqual(edges(phone([text(at)], { texts: [" "] })), [], "a text without a word");
  assert.deepEqual(edges(phone([text(at)], { texts: ["Total"] })), ["modal/text/(text) top"]);
  assert.deepEqual(edges(phone([text(at)], { size: { ...PHONE, safe: null } })), [], "a device that keeps nothing");
  assert.deepEqual(edges({ ...screen(PHONE, [text(at)]), controls: null }), [], "a size that a test has given the window itself");
});

test("which text is which is known as well where the screen leaves out those without a size or outside the window", () => {
  const head = (...more) => [text([16, 10, 100, 17], { id: "note" }), text([16, 30, 100, 17], { id: "title" }), ...more];
  const said = (tree, texts) => misfits([phone(tree, { texts })]).filter(({ rule }) => rule === "under_cutout").map(({ text: told }) => told.slice(0, 32));
  const some = ['the text "Orders" in title lies i'.slice(0, 32)];
  assert.deepEqual(said(head(), ["", "Orders"]), some);
  assert.deepEqual(said(head(text([0, 0, 0, 0])), ["", "Orders"]), some, "one is only there to be measured");
  assert.deepEqual(said(head(text([0, 0, 0, 0]), text([16, 2000, 100, 17])), ["", "Orders"]), some, "and one is far below");
  const folded = view([16, 50, 361, 0], { id: "more" }, text([16, 50, 361, 17], { clipped: true }));
  // Whether this one shows depends on which of the two around it cuts it off.
  const doubtful = view([0, 60, 393, 40], {}, view([0, 130, 393, 0], {}, text([16, 90, 100, 20], { clipped: true })));
  assert.deepEqual(said([folded, doubtful, ...head()], ["", "Orders"]), some, "as few as show for certain");
  assert.deepEqual(said([doubtful, ...head(text([0, 0, 0, 0]))], ["Pay", "", "Orders"]), some, "as many as may");
  assert.deepEqual(said([folded, doubtful, text([16, 30, 100, 17], { id: "title" })], ["", "Pay"]).some((one) => one.includes("Pay")), false, "and in between nobody knows");
  assert.deepEqual(said([folded, ...head()], ["", "Orders"]), some, "and one is folded away");
  assert.deepEqual(said([folded, ...head()], ["Folded", "", "Orders"]), some, "an older screen says them all");
  assert.deepEqual(said(head(text([0, 0, 0, 0]), text([16, 2000, 100, 17])), ["", "Orders", "Far"]).some((one) => one.includes("Orders")), false, "nobody knows whose they are");
});

test("a text that something around it cuts off is not looked for beneath an edge", () => {
  const card = (more) => phone([view([16, 760, 361, 50], { id: "card" }, text([32, 770, 200, 75], more))]);
  const inCard = (high, more) => edges(phone([view([16, 700, 361, high], { id: "card" }, text([32, 812, 200, 17], more))]));
  assert.deepEqual([edges(card({ clipped: true })), inCard(120, { clipped: true }), inCard(135, {})], [[], [], ["card/(text) bottom"]]);
  const field = (frame, more, type = "input") => edges(phone([view(frame, { id: "sheet" }, node(type, [16, 45, 100, 48], { id: "note", ...more }))]));
  assert.deepEqual([field([0, 59, 393, 700], { clipped: true }), field([0, 59, 393, 700], {})], [[], ["sheet/note/(input) top"]], "nor is a field");
  assert.deepEqual(field([0, 0, 100, 200], { clipped: true }), ["sheet/note/(input) top"], "cut off at its side it lies there all the same");
  assert.deepEqual(field([0, 0, 100, 200], { clipped: true }, "text"), ["sheet/note/(text) top"]);
  assert.deepEqual(field([200, 0, 100, 200], { clipped: true }), [], "nothing of it shows");
  const lying = view([0, 0, 10, 10], { id: "row" }, node("modal", [0, 0, 393, 852], {}, view([0, 0, 393, 300], {}, node("input", [16, 45, 400, 48], { id: "note", clipped: true }))));
  assert.deepEqual(edges(phone([lying])), ["row/note/(input) top"], "a dialog is not cut off by what it is written in");
});

test("what is only near the edge, or keeps the room for it itself, is as it should be", () => {
  const said = (frame, size) => edges(phone([text(frame, { id: "t" })], { size }));
  assert.deepEqual([said([16, 55, 361, 17]), said([16, 54, 361, 17])], [[], ["t/(text) top"]], "four points above its letters nobody sees");
  assert.deepEqual(said([0, 0, 393, 76]), [], "a title with the room above it in itself");
  assert.deepEqual(said([0, 0, 393, 17]), ["t/(text) top"]);
  assert.deepEqual(said([0, 801, 393, 51]), [], "a line at the foot with the room below it in itself");
  assert.deepEqual(said([16, 796, 100, 56]), [], "as high as its row: the words are above");
  assert.deepEqual(said([16, 815, 100, 17]), ["t/(text) bottom"]);
  const bar = (frame) => edges(phone([view(frame, { id: "tab" })], { controls: [frame] }));
  assert.deepEqual([bar([0, 784, 98, 68]), bar([0, 802, 98, 50])], [[], ["tab/(view) bottom"]], "one part of a bar that goes up to the edge");
});

test("on its side a phone has its camera on the left or right, where a text as wide as the row does not say where its words are", () => {
  const said = (frame) => edges(phone([text(frame, { id: "t" })], { size: ON_SIDE }));
  assert.deepEqual(said([16, 100, 820, 17]), [], "its words may be in the middle");
  assert.deepEqual(said([16, 100, 600, 17]), ["t/(text) left"]);
  assert.deepEqual(said([0, 100, 600, 17]), [], "the room may be in itself");
  assert.deepEqual(said([68, 100, 768, 17]), [], "its words begin at the left");
  assert.deepEqual(said([790, 100, 46, 17]), ["t/(text) right"]);
  assert.deepEqual(said([59, 100, 734, 17]), []);
  const back = [12, 10, 44, 44];
  assert.deepEqual(edges(phone([view(back, { id: "back" })], { size: ON_SIDE, controls: [back] })), ["back/(view) left"]);
  const row = [0, 100, 852, 56];
  assert.deepEqual(edges(phone([view(row, { id: "row" }, text([68, 119, 700, 17]))], { size: ON_SIDE, controls: [row] })), [], "a row from edge to edge is pressed in its middle");
  const inList = node("scroll", [0, 0, 852, 393], { id: "log" }, view([0, -200, 852, 2000], {}, view(back, { id: "pick" })));
  assert.deepEqual(edges(phone([inList], { size: ON_SIDE, controls: [back] })), ["log/pick/(view) left"], "a list moves up and down, and never away from there");
});

test("content that has been moved beneath an edge, or can still be moved away, is not told; where it comes to rest there it is", () => {
  const whole = [0, 0, 393, 852];
  const list = (by, given = {}) => phone([scrolled(given.type ?? "scroll", given.frame ?? whole, by, given.high ?? 2240, given)]);
  assert.deepEqual(edges(list(0)), ["log/row-#/(text) top"], "nobody has moved it yet; its end can still be moved up");
  assert.deepEqual(edges(list(100)), []);
  assert.deepEqual(edges(list(2240 - 852)), ["log/row-#/(text) bottom"], "it has come to its end");
  assert.deepEqual(edges(list(0, { first: 59 })), []);
  assert.deepEqual(edges(list(0, { first: 59, type: "list" }), list(30, { first: 59, type: "list" })), [], "the room above it is not among its parts, and it has been seen further down");
  assert.deepEqual(edges(list(0, { frame: [0, 59, 393, 759] })), [], "it lies between the edges itself");
  assert.deepEqual(edges(list(0, { high: 56 })), ["log/row-#/(text) top"], "there is no more of it");
  assert.deepEqual(edges(list(2240 - 846, { type: "list" })), ["log/row-#/(text) bottom"], "at its end with six points of room below it, where 34 are kept");
  assert.deepEqual(edges(list(2240 - 818, { type: "list" })), [], "at its end with all the room it needs");
  assert.deepEqual(edges(phone([node("scroll", whole, { id: "log" }, view([0, 700, 393, 140], {}, text([16, 815, 100, 17])))])), ["log/text/(text) bottom"], "nothing of it can be moved up");
});

test("of a list, what waits to be used again without a size does not say how far it has been moved", () => {
  const rows = (by) => node("scroll", [0, 103, 393, 749], { id: "log" }, view([0, 103 - by, 393, 56], {}, text([16, 122 - by, 361, 17])), view([0, 0, 0, 0]), view([0, 159 - by, 393, 2000]));
  const naked = (by) => node("scroll", [0, 0, 393, 852], { id: "log" }, view([0, -by, 393, 56], {}, text([16, 19 - by, 361, 17])), view([0, -10, 0, 0]), view([0, 56 - by, 393, 2000]));
  assert.deepEqual([edges(phone([rows(0)])), edges(phone([rows(60)])), edges(phone([naked(0)]))], [[], [], ["log/text/(text) top"]]);
});

test("what moves sideways is moved away from the sides, and still lies beneath the edge above", () => {
  const strip = (y) => node("scroll", [0, y, 852, 40], { id: "chips" }, view([0, y, 3000, 40], {}, text([16, y + 10, 40, 17])));
  assert.deepEqual(edges(phone([strip(100)], { size: ON_SIDE })), []);
  const upright = node("scroll", [0, 0, 393, 40], { id: "chips" }, view([0, 0, 3000, 40], {}, text([16, 10, 40, 17])));
  assert.deepEqual(edges(phone([upright])), ["chips/text/(text) top"]);
});

test("a dialog that is written in a list that has been moved is measured for itself", () => {
  const dialog = node("modal", [0, 0, 393, 852], { id: "ask" }, text([16, 10, 100, 17]));
  const list = node("scroll", [0, 0, 393, 852], { id: "log" }, view([0, -300, 393, 3000], {}, dialog, text([16, 10, 100, 17])));
  assert.deepEqual(edges(phone([list])), ["log/ask/(text) top"]);
});

test("one place beneath an edge is told once, at the most telling size, and another edge is another mistake", () => {
  const tall = { ...PHONE, name: "430x932", width: 430, height: 932, usual: false };
  const head = [text([16, 10, 40, 17], { id: "title" })];
  const all = misfits([phone(head), phone(head, { size: tall }), phone(head)]);
  assert.deepEqual([all.length, /at 393x852\./.test(all[0].text)], [1, true]);
  assert.deepEqual(edges(phone(head), phone(head, { size: ON_SIDE })), ["title/(text) top", "title/(text) left"]);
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

test("what lies beneath an edge at several sizes is told of the most telling one, whichever run was over first, and with how to help it", async () => {
  const world = app({ design: { platforms: ["phone"], window: null } });
  world.checks.ports.sizing.families.phone.sizes.forEach((size) => (size.safe = { top: 40 }));
  world.checks.ports.sizing.fixes.under_cutout = "Keep it out of there.";
  const tree = [view([0, 0, 320, 40], { id: "head" }, text([16, 10, 100, 17]))];
  const screens = [1, 0].map((size) => ({ size, test: 0, step: "open", texts: ["Orders"], controls: [], tree }));
  world.checks.fit = { screens };
  const { findings } = await step(world);
  assert.deepEqual(findings.map(({ key }) => key), ["phone head/(text) top edge"]);
  assert.match(findings[0].text, /the 40 pt at the top .* at 390x800\. Seen in App\.test\.tsx after open$/);
  assert.equal((await lookAtSizes(world.as(100), { target: "/work/app-a", job: "k" })).fixes?.under_cutout, "Keep it out of there.");
  world.checks.fit = { screens: screens.map((one) => ({ ...one, size: 0, at: [500, 700] })) };
  assert.deepEqual((await step(world)).findings, [], "at a size that a test has given the window itself nobody knows what is kept");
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

const came = (texts, change = {}) => ({ texts, shown: texts.length, moving: 0, ...change });
const at = (step, ...arrivals) => ({ step, nth: 1, arrivals });
const ran = (name, ...steps) => ({ name, whole: true, steps });
/** What was seen of test files, in their order: each a list of tests, or null where it could not be run to its end. */
const motionOf = (...files) => files.map((cases, index) => ({ test: index, whole: cases !== null, cases: cases ?? [] }));
const THREE = ["One", "Two", "Three"];
/** The name of a finding: where it was, and what it said. */
const stood = (site, texts = THREE) => `still ${JSON.stringify([site, texts.length, texts])}`;

test("something new that is simply there is told, and not a few words beside many or what moves", () => {
  const rules = (...arrivals) => still(motionOf([ran("a", at("open", ...arrivals))]), ["a.test.tsx"]).findings.map(({ rule }) => rule);
  assert.deepEqual(rules(came(THREE)), ["arrives_still"]);
  assert.deepEqual(rules(came(THREE, { moving: 1 })), []);
  assert.deepEqual(rules(came(["Saved", "Undo"])), [], "a line that says how it went");
  assert.deepEqual([rules(came(THREE, { shown: 9 })).length, rules(came(THREE, { shown: 10 })).length], [1, 0], "a third of all there is, and less than that");
  const rows = Array.from({ length: 40 }, (_, row) => `Row ${row}`);
  assert.deepEqual([rules(came(rows, { moving: 2 })).length, rules(came(rows, { moving: 3 })).length], [1, 0], "a small thing that moves among many that do not, and the first rows of a list");
  assert.deepEqual(rules(came(THREE), came(["Saved"]), came(["Four", "Five", "Six"]), came(THREE, { moving: 3 })), ["arrives_still", "arrives_still"], "each thing that comes up counts for itself");
  assert.deepEqual(rules(), []);
});

test("what stands still is told for each step of each test, in the same words where it is the same", () => {
  const long = "x".repeat(300);
  const files = motionOf([ran("a", at("open", came(["", "", ""])), at("press id:row-7", came(["", "One", "One", "Two", long])))], [ran("b", at("press id:row-7", came(["One", "Two", long])), { ...at("press id:row-7", came(THREE)), nth: 2 }), ran("b", at("open", came(THREE)))]);
  const { findings, view: inView } = still(files, ["a.test.tsx", "b.test.tsx"]);
  assert.deepEqual(findings.map(({ key }) => JSON.parse(key.slice("still ".length))[0]), ["a.test.tsx › a › open", "a.test.tsx › a › press id:row-7", "b.test.tsx › b › press id:row-7", "b.test.tsx › b › press id:row-7 (2)", "b.test.tsx › b (2) › open"]);
  assert.deepEqual([new Set(findings.map(({ key }) => key)).size, findings.every(({ severity, file }) => severity === "reminder" && file === null), inView.some((line) => line.includes("cut"))], [5, true, false]);
  assert.match(findings[1].text, /^What comes up after press id:row-7 is there at once and nothing moves: "One", "Two", "x+…"\. Seen in a\.test\.tsx and 1 more$/);
  assert.equal(findings[1].text, findings[2].text, "whoever reads it hears of it once");
  assert.match(findings[0].text, /nothing moves: 3 texts\. Seen in a\.test\.tsx$/);
});

test("signs that turn a line round or do not show, and words without an end, do not get into what is said", () => {
  const { findings: [{ text }] } = still(motionOf([ran("a", at(`waitFor text:${"y".repeat(500)}`, came(["pay\u202Etxt", "a\u0007\nb", "\u200b"])))]), ["a.test.tsx"]);
  assert.match(text, /nothing moves: "pay txt", "a b"\. Seen/);
  assert.ok(text.length < 200, text);
});

/** What the work is told of: a look before it, and one after it that is held against the note of the first. */
const compared = (before, after, names = ["a.test.tsx", "b.test.tsx"]) => {
  const noted = comparable(still(before, names), null);
  const { findings, passed, view: inView } = comparable(still(after, names), noted.view);
  const known = new Set(noted.findings.map(({ key }) => key));
  return { fresh: findings.filter(({ key }) => !known.has(key)).map(({ key }) => key), passed, view: inView, findings };
};
const STANDS = at("open", came(THREE));
const MOVES = at("open", came(THREE, { moving: 3 }));
const NEWS = ["Four", "Five", "Six"];
const cut = (name, ...steps) => ({ ...ran(name, ...steps), whole: false });
/** A file that did not come to its end, with what was seen in it. */
const broken = (...cases) => [{ test: 0, whole: false, cases }];

test("what one test shows still says nothing of the same step in another file or another test", () => {
  assert.deepEqual(compared(motionOf([ran("a", STANDS)], [ran("b", MOVES)]), motionOf([ran("a", STANDS)], [ran("b", STANDS)])).fresh, [stood("b.test.tsx › b › open")]);
  assert.deepEqual(compared(motionOf([ran("a", STANDS), ran("b", MOVES)]), motionOf([ran("a", STANDS), ran("b", STANDS)])).fresh, [stood("a.test.tsx › b › open")]);
});

test("one thing that moves now does not make up for another that does no more", () => {
  const press = (one, two) => ran("a", at("press id:panel1", came(THREE, { moving: one })), at("press id:panel2", came(NEWS, { moving: two })));
  assert.deepEqual(compared(motionOf([press(0, 3)]), motionOf([press(3, 0)])).fresh, [stood("a.test.tsx › a › press id:panel2", NEWS)], "two steps");
  const both = (one, two) => ran("a", at("press id:both", came(THREE, { moving: one }), came(["Saved"]), came(NEWS, { moving: two })));
  assert.deepEqual(compared(motionOf([both(0, 3)]), motionOf([both(3, 0)])).fresh, [stood("a.test.tsx › a › press id:both", NEWS)], "two things with one step, such as two windows");
  assert.deepEqual(compared(motionOf([both(0, 3)]), motionOf([both(0, 0)])).fresh, [stood("a.test.tsx › a › press id:both", NEWS)]);
});

test("what comes up with a step is known again by what it says, whatever else comes up with it", () => {
  const both = (first, second, moving) => ran("a", at("press id:both", came(first), came(second, { moving })));
  const one = compared(motionOf([both(THREE, NEWS, 3)]), motionOf([both(THREE.slice(1), NEWS, 0)]));
  assert.deepEqual(one.fresh, [stood("a.test.tsx › a › press id:both", NEWS)], "the first of the two is no more a thing of its own, and the second does not take its place");
  const more = compared(motionOf([ran("a", STANDS)]), motionOf([ran("a", at("open", came([...THREE, "Four"])))]));
  assert.deepEqual([more.fresh, more.findings.map(({ key }) => key)], [[], [stood("a.test.tsx › a › open")]], "a line more, and it is still the same");
  assert.deepEqual(compared(motionOf([ran("a", STANDS)]), motionOf([ran("a", at("open", came(["One", ...NEWS])))])).fresh.length, 1, "most of it says something else");
  const twice = compared(motionOf([ran("a", STANDS)]), motionOf([ran("a", at("open", came(THREE), came(THREE)))]));
  assert.equal(twice.findings.length, 2);
  assert.deepEqual(twice.findings.map(({ key }) => key), [stood("a.test.tsx › a › open"), stood("a.test.tsx › a › open")], "of two that say the same both have one name, and they are counted");
  const windows = (count, texts) => motionOf([ran("a", at("open", ...Array(count).fill(came(texts))))]);
  const [monday, tuesday] = [["Orders", "Monday 1", "Nothing yet"], ["Orders", "Monday 2", "Nothing yet"]];
  assert.deepEqual([compared(windows(2, monday), windows(2, tuesday)).fresh, compared(windows(12, monday), windows(12, tuesday)).fresh, compared(windows(1, monday), windows(2, tuesday)).fresh], [[], [], [stood("a.test.tsx › a › open", tuesday)]], "each of them is known again, and no more than there were");
  const figures = (from) => came([from, from + 1, from + 2].map((nth) => `Lesson ${nth}`));
  assert.deepEqual(compared(motionOf([ran("a", at("open", figures(1)))]), motionOf([ran("a", at("open", figures(4)))])).fresh, [], "at the same step a figure may be another one");
  const elsewhere = compared(motionOf([ran("a", at("open", figures(1)))]), motionOf([ran("a", at("open", figures(1))), ran("new", at("press id:next", figures(4)))]));
  assert.deepEqual([elsewhere.fresh, elsewhere.passed], [[stood("a.test.tsx › new › press id:next", ["Lesson 4", "Lesson 5", "Lesson 6"])], 0], "in another test it is another screen");
  // Of two that differ by a figure only, the one that says just the same is the old one, whichever comes first.
  const lessons = (...from) => motionOf([ran("a", at("open", ...from.map(figures)))]);
  const named = (from) => stood("a.test.tsx › a › open", figures(from).texts);
  assert.deepEqual([compared(lessons(4), lessons(7, 4)).fresh, compared(lessons(4), lessons(4, 7)).fresh, compared(lessons(4), lessons(7, 8)).fresh], [[named(7)], [named(7)], [named(8)]], "each old one is only one of the new ones");
  // The nearest two belong together, whichever of them came first: one that is like an old thing in part does not take the place of the one that says just the same.
  const [old, half] = [["a", "b", "c", "d"], ["a", "b", "x", "y"]];
  const opened = (...all) => motionOf([ran("a", at("open", ...all.map((texts) => came(texts))))]);
  for (const after of [[half, old, old], [old, half, old], [old, old, half]]) assert.deepEqual(compared(opened(old, old), opened(...after)).fresh, [stood("a.test.tsx › a › open", half)]);
  assert.deepEqual(compared(opened(old), opened(half)).fresh, [], "on its own it is what the old one has become");
  // Where the figures have gone on, one that shares half of the exact words is not nearer than the one that is all the same without them.
  const bill = (day, total, due) => ["Title", `Date Jan ${day}`, `Total ${total}`, `Due ${due}`];
  const beside = ["Title", "Total 123", "Notes", "Files"];
  for (const after of [[bill(2, 124, 13), beside], [beside, bill(2, 124, 13)]]) assert.deepEqual(compared(opened(bill(1, 123, 12)), opened(...after)).fresh, [stood("a.test.tsx › a › open", beside)]);
  // A long text is told by its beginning, by letters that are the same whatever its figures are, and by figures for all of it: at the same step another figure at its end is only another figure.
  const story = (nth) => [1, 2, 3].map((row) => `${"y".repeat(80)} abcdefgh${row}${nth}`);
  assert.deepEqual(compared(opened(story(123)), opened(story(124))).fresh, []);
  const counted = (nth) => [1, 2, 3].map((row) => `${nth} of ${"y".repeat(76)} abcdefgh${row}${nth}`);
  assert.deepEqual(compared(opened(counted(9)), opened(counted(10))).fresh, [], "nor does it matter how many figures there are");
  const later = (nth) => compared(motionOf([ran("a", at("open", came(story(123))))]), motionOf([ran("a", at("open", came(story(123)))), ran("new", at("press id:next", came(story(nth))))])).fresh;
  assert.deepEqual([later(123), later(124)], [[], [stood("a.test.tsx › new › press id:next", story(124))]], "in another test it is another text");
  const swapped = compared(motionOf([ran("a", at("open", came(NEWS)), at("press id:next", came(THREE)))]), motionOf([ran("a", at("open", came(NEWS, { moving: 3 })), at("press id:next", came(NEWS)))]));
  assert.deepEqual(swapped.fresh, [stood("a.test.tsx › a › press id:next", NEWS)], "what stood still at another step is no answer for this one, which was seen");
  const long = Array.from({ length: 60 }, (_, nth) => `Row ${nth}`);
  const other = [...long.slice(0, 59), "Another"];
  assert.deepEqual(compared(motionOf([ran("a", at("open", came(long)))]), motionOf([ran("a", at("open", came(other)))])).fresh, []);
});

test("a step nobody got to before is not held against the work, and one that was seen is", () => {
  const panel = at("press id:more", came(NEWS));
  const { fresh, passed, view: inView } = compared(motionOf([cut("a", MOVES)]), motionOf([ran("a", MOVES, panel)]));
  assert.deepEqual([fresh, passed], [[], 1]);
  assert.deepEqual(comparable(still(motionOf([ran("a", MOVES, panel)]), ["a.test.tsx"]), inView).findings, [], "nor by a later look that is held against this one");
  assert.deepEqual(compared(motionOf([cut("a", MOVES)]), motionOf([ran("a", STANDS, panel)])).fresh, [stood("a.test.tsx › a › open")], "it had moved then");
  assert.deepEqual(compared(motionOf([ran("a", MOVES)]), motionOf([ran("a", MOVES, panel)])).fresh, [stood("a.test.tsx › a › press id:more", NEWS)], "a step that came with the work");
  assert.deepEqual(compared(motionOf(null, [ran("b", MOVES)]), motionOf([ran("a", MOVES, panel)], [ran("b", MOVES, panel)])).fresh, [stood("b.test.tsx › b › press id:more", NEWS)], "a file that could not be run says nothing of the others");
});

test("what was seen in a file before it went wrong counts, and what comes after it in the same file does not", () => {
  const before = broken(ran("a", MOVES), cut("slow"));
  assert.deepEqual(compared(before, broken(ran("a", STANDS), cut("slow"))).fresh, [stood("a.test.tsx › a › open")]);
  assert.deepEqual(compared(before, motionOf([ran("a", MOVES, at("press id:more", came(NEWS)))])).fresh, [stood("a.test.tsx › a › press id:more", NEWS)], "that test was seen to its end");
  const late = compared(before, motionOf([ran("a", MOVES), ran("slow", STANDS), ran("later", at("open", came(NEWS)))]));
  assert.deepEqual([late.fresh, late.passed], [[], 2], "neither the slow one nor one that nobody has heard of: it may have been there");
});

test("a test that has another name, or is run again, does not make an old thing a new one; what nobody has seen anywhere is told with just that", () => {
  const renamed = compared(motionOf([ran("old name", STANDS)]), motionOf([ran("new name", STANDS)]));
  assert.deepEqual([renamed.fresh, renamed.passed], [[], 1]);
  const dated = (day) => at("open", came(["Orders", `${day} May`, "Nothing yet"]));
  assert.deepEqual(compared(motionOf([ran("a", dated(1))]), motionOf([ran("a", dated(23))])).fresh, [], "the date is another one by now");
  const added = compared(motionOf([ran("a", STANDS)]), motionOf([ran("a", STANDS), ran("new", at("open", came(NEWS)))]));
  assert.deepEqual(added.fresh, [stood("a.test.tsx › new › open", NEWS)]);
  assert.match(added.findings.at(-1).text, /"Four", "Five", "Six"\. Seen in a\.test\.tsx\. No test had shown it when the work began$/);
  assert.doesNotMatch(added.findings[0].text, /No test/);
  assert.deepEqual(compared(motionOf([ran("a", STANDS)]), motionOf([ran("a", STANDS)], [ran("b", at("open", came(NEWS)))])).fresh, [stood("b.test.tsx › b › open", NEWS)], "a file that came with the work");
});

test("a note in which nobody has looked at what moves is no note of it, and without any note all is told", () => {
  const found = still(motionOf([ran("a", STANDS)]), ["a.test.tsx"]);
  for (const note of [[], ["desk page"], ["(motion seen) a.test.tsx › a › open"]]) assert.deepEqual([comparable(found, note).findings, comparable(found, note).passed], [[], 1]);
  assert.deepEqual(comparable(found, null).findings.map(({ key, place }) => [key, place]), [[stood("a.test.tsx › a › open"), undefined]]);
});

test("what comes up is looked at with the sizes, and what stands still is a reminder and no mistake", async () => {
  const world = app();
  world.checks.fit = { ran: true, code: null, motion: motionOf([ran("a", at("open", came(THREE)))]) };
  const { ran: done, findings, seen, view: inView } = await step(world);
  assert.deepEqual([world.checks.fits[0].motion, done, findings.map(({ rule, severity, place }) => [rule, severity, place]), seen.motion, "motion_missed" in seen], [true, true, [["arrives_still", "reminder", undefined]], "seen", false]);
  world.checks.fit.motion = motionOf([ran("a")]);
  assert.deepEqual((await step(world)).view.filter((place) => !place.startsWith("(motion")), inView.filter((place) => !place.startsWith("(motion")), "what was in view is told as ever");
  world.project.tests = ["App.test.tsx", "b.test.tsx"];
  world.files.set("b.test.tsx", world.files.get("App.test.tsx"));
  world.checks.facts.set("b.test.tsx", world.checks.facts.get("App.test.tsx"));
  world.checks.fit.motion = motionOf([ran("a", at("open", came(THREE)))], null);
  const part = await step(world);
  assert.deepEqual([part.seen.motion, part.seen.motion_missed, part.findings.length], ["partly_seen", ["b.test.tsx"], 1]);
  world.checks.fit.motion = motionOf([ran("a", at("open", came(THREE))), { ...ran("b"), whole: false }], [ran("c", MOVES)]);
  const torn = await step(world);
  assert.deepEqual([torn.seen.motion, torn.seen.motion_missed, torn.findings.length], ["partly_seen", ["App.test.tsx"], 1], "a test that could not be read to its end is not passed over");
});

test("where nobody could see what moves that is said, the sizes count all the same, and nothing old is taken for new later", async () => {
  const world = app();
  world.checks.screens = () => [{ tree: [view([0, 0, 1100, 40], { id: "bar" }, text([0, 0, 40, 14]))] }];
  const look = (before) => fitStep(world.as(100), { path: "/tool", root: "/work/app-a", job: "j", before });
  for (const lost of [null, undefined, motionOf(null)]) {
    world.checks.fit = { ran: true, code: null, motion: lost };
    const blind = await step(world);
    assert.deepEqual([blind.ran, blind.seen.motion, blind.findings.map(({ rule }) => rule)], [true, "not_seen", ["out_of_window"]]);
    world.checks.fit = { ran: true, code: null, motion: motionOf([ran("a", at("open", came(THREE)))]) };
    const after = await look(blind.view);
    assert.deepEqual([after.seen.motion_not_compared, after.findings.map(({ rule }) => rule)], [1, ["out_of_window"]], "it may have stood still before the work");
    assert.equal(after.seen.motion, lost?.length ? "seen" : "not_compared");
    world.checks.fit.motion = motionOf([ran("a", at("open", came(THREE)), at("press id:b", came(NEWS)))]);
    const next = await look(after.view);
    assert.deepEqual([next.seen.motion, next.findings.map(({ key }) => key).filter((key) => key.startsWith("still"))], ["seen", [stood("App.test.tsx › a › press id:b", NEWS)]], "what has come since is new");
  }
});

test("a comment above a test marks that one, with a reason, whatever its name is made of, and none beside it", () => {
  const comment = "// nsh-app: allow arrives_still because the person wants a still board";
  /** What follows each mark, up to the end of its line. */
  const quiet = (text) => quietIn(text, [...text.matchAll(/\/\/[^\n]*|\/\*[^]*?\*\//g)].map((match) => ({ text: match[0], at: match.index }))).map((place) => text.slice(place).split("\n")[0]);
  assert.deepEqual(quiet(`${comment}\ntest("board", async () => {});\ntest("panel", async () => {});`), ['("board", async () => {});']);
  const twice = `describe("wall", () => {\n  ${comment}\n  test("opens", () => {}); // here\n});\ndescribe("desk", () => {\n  test("opens", () => {}); // there\n});`;
  assert.deepEqual(quiet(twice), ['("opens", () => {}); // here'], "another one of the same name is another one");
  assert.deepEqual(quiet(`const said = "nsh-app: allow arrives_still because the person wants it";\ntest("board", () => {});`), [], "words of the app are no comment");
  assert.deepEqual(quiet(`${comment}\n// It hangs in the hall.\n/* since May */\n\ntest.only('it\\'s "still"', () => {});`), [`('it\\'s "still"', () => {});`]);
  assert.deepEqual(quiet(`${comment}\n${comment}\ntest("board");`), ['("board");'], "once, however often it is said");
  assert.deepEqual(quiet(`for (const id of all)\n  ${comment}\n  test(\`the \${id} (board)\`, () => {});`), ["(`the ${id} (board)`, () => {});"]);
  for (const declares of ["test(title, () => {});", "test(names[0] ?? `one`, () => {});", "test.fails (title, () => {});", "test.only(", "test(/* a word */ 'board', () => {});"]) assert.deepEqual(quiet(`${comment}\n${declares}`), [declares.slice(declares.search(/ ?\(/))], declares);
  for (const declares of ["test.skip(title, () => {});", "tests(title);", "test;", "test.each([1])(title, () => {});"]) assert.deepEqual(quiet(`${comment}\n${declares}`), [], declares);
  assert.deepEqual(quiet(`${comment}\nconst x = 1;\ntest("board", () => {});`), [], "it stands above something else");
  for (const line of ["// nsh-app: allow arrives_still", "// nsh-app: allow arrives_still because ", "/* nsh-app: allow arrives_still because */", "// nsh-app: allow text_cut because the person wants a still board"]) assert.deepEqual(quiet(`${line}\ntest("board", () => {});`), [], line);
});

test("a step takes such comments from the test files it copies, also those of a helper, and what is still there is noted all the same", async () => {
  const world = app();
  const line = "// nsh-app: allow arrives_still because the person wants a still board";
  const helper = `${line}\ntest("shared", () => {});\nexport * from "tool/test";`;
  world.files.set("App.test.tsx", `${line}\ntest("board", () => {});\n${world.files.get("App.test.tsx")}`);
  const facts = (text, links, imported = { test: { from: "tool/test", original: "test" } }) => ({ ...world.checks.plain, text, links, imported, look: { ...world.checks.plain.look, notes: [{ text: line, at: 0, line: 1, lastLine: 1 }] } });
  world.checks.facts.set("App.test.tsx", facts(world.files.get("App.test.tsx"), [{ from: "tool/test", at: 23 + line.length + 26 }, { from: "./shared", at: 3 }]));
  world.files.set("shared.ts", helper);
  world.checks.facts.set("shared.ts", facts(helper, [{ from: "tool/test", at: 1 }]));
  world.project.files = [...world.project.files, "shared.ts"];
  world.checks.fit = { ran: true, code: null, motion: motionOf([{ ...ran("board", at("open", came(THREE))), quiet: true }, ran("other", at("open", came(NEWS)))]) };
  const { findings, view: inView } = await step(world);
  assert.deepEqual(findings.map(({ key }) => key), [stood("App.test.tsx › other › open", NEWS)]);
  assert.ok(inView.includes(`(motion stood still) ${JSON.stringify(["App.test.tsx › board › open", 3, THREE])}`));
  const quiet = world.checks.fits[0].tests[0].files.map(({ name, turns }) => [name, turns.filter(({ to }) => to === "quiet")]);
  const place = [{ at: line.length + 1 + "test".length, length: 0, to: "quiet" }];
  assert.deepEqual(quiet, [["App.test.tsx", place], ["shared.ts", place]]);
  // One that the file has made itself, around the toolchain's, knows nothing of being quiet.
  world.checks.facts.set("shared.ts", facts(helper, [{ from: "tool/test", at: 1 }], { check: { from: "tool/test", original: "test" } }));
  await step(world);
  assert.deepEqual(world.checks.fits.at(-1).tests[0].files.map(({ turns }) => turns.filter(({ to }) => to === "quiet").length), [1, 0]);
});

test("whether somebody could have seen a thing stand still is known by what was told of its test", () => {
  const STILL = "arrives_still";
  const key = stood("a.test.tsx › b › press id:c");
  const viewOf = (...files) => still(motionOf(...files), ["a.test.tsx"]).view;
  assert.equal(unseenBy(viewOf([ran("b", at("press id:c", came(NEWS)))]), STILL, key), false, "the step was seen, and it was not there");
  assert.equal(unseenBy(viewOf([ran("b", at("open"))]), STILL, key), false, "nor did the test get there, and that was seen to its end");
  assert.equal(unseenBy(viewOf([{ ...ran("b"), whole: false }]), STILL, key), true);
  assert.equal(unseenBy(viewOf([{ ...ran("b"), whole: false }, ran("c", at("open"))]), STILL, key), true);
  assert.equal(unseenBy(viewOf([ran("b"), { ...ran("c"), whole: false }]), STILL, key), false, "it was another test");
  assert.equal(unseenBy(viewOf(null), STILL, key), true, "the whole file");
  const { view: torn } = still([{ test: 0, whole: false, cases: [ran("b", at("open"))] }], ["a.test.tsx"]);
  assert.equal(unseenBy(torn, STILL, key), false, "all but this test");
  assert.equal(unseenBy([], STILL, key), true, "nobody could see what moves");
  for (const [rule, what] of [["text_cut", "id:save usual"], ["test_failed", "still shows the saved item"], ["out_of_window", "still "]]) assert.equal(unseenBy([], rule, what), false, "the other rules are the same with every test, whatever their words are");
});

test("two notes of which one could not see a test say of it what the other one says, whichever is the older", async () => {
  const saw = motionOf([ran("b", at("press id:c", came(THREE)))]);
  const blind = [motionOf(null), motionOf([{ ...ran("b"), whole: false }]), null];
  const clean = motionOf([ran("b", at("press id:c", came(THREE, { moving: 3 })))]);
  let jobs = 0;
  /** What is told as new to somebody who does not say which note is their own, when these have been taken. */
  const told = async (...notes) => {
    const world = app();
    const ask = async (phase, motion, at) => {
      world.checks.fit = { ran: true, code: null, motion };
      world.fingerprint = `f${(jobs += 1)}`;
      return verify(world.as(at), { target: "/work/app-a", phase, only: null, lease: null, job: `ask-${jobs}` });
    };
    for (const [index, motion] of notes.entries()) assert.equal((await ask("before", motion, 100 + index)).code, "noted");
    const { code, new: list, consider, compared } = await ask("after", saw, 300);
    assert.deepEqual([code, list, compared], ["clean", [], true]);
    return (consider?.found ?? []).map(({ rule }) => rule);
  };
  for (const none of blind) for (const notes of [[saw, none], [none, saw], [none, saw, none]]) assert.deepEqual(await told(...notes), [], JSON.stringify(notes));
  for (const notes of [[saw, clean], [clean, saw], [clean, blind[0]], [blind[0], clean], [saw, blind[0], clean]]) assert.deepEqual(await told(...notes), ["arrives_still"], JSON.stringify(notes));
});

/** An app that is asked for one thing after the other, each time with something else to see in it. */
function asking() {
  const world = app();
  let jobs = 0;
  const fine = world.checks.screens;
  const show = (motion, screens = fine) => {
    world.checks.fit = { ran: true, code: null, motion };
    world.checks.screens = screens;
    world.fingerprint = `f${(jobs += 1)}`;
    return { job: `ask-${jobs}`, as: world.as(100 + jobs) };
  };
  const ask = (phase, lease, ...shown) => {
    const { job, as } = show(...shown);
    return verify(as, { target: "/work/app-a", phase, only: null, lease, job });
  };
  const step = (lease, ...shown) => {
    const { job, as } = show(...shown);
    return verify(as, { target: "/work/app-a", phase: "after", only: "fit", lease, job });
  };
  const look = (...shown) => {
    const { job, as } = show(...shown);
    return lookAtSizes(as, { target: "/work/app-a", job });
  };
  return { world, ask, step, look };
}
const STILL_ONE = motionOf([ran("a", at("open", came(THREE)))]);
const MOVED = motionOf([ran("a", at("open", came(THREE, { moving: 3 })))]);
/** A bar that is wider than the window at every size. */
const WIDE = () => [{ tree: [view([0, 0, 3000, 40], { id: "bar" }, text([0, 0, 40, 14]))] }];
const rulesOf = (list = []) => list.map(({ rule }) => rule);

test("what stands still since the work keeps no app from being clean: it is told beside, with what can be done", async () => {
  const { ask, step } = asking();
  const { code, lease } = await ask("before", null, MOVED);
  assert.equal(code, "noted");
  const one = await step(lease, STILL_ONE);
  assert.deepEqual([one.status, one.code, one.new, one.more, one.earlier, rulesOf(one.consider.found), one.consider.more], ["ok", "step_clean", [], 0, 0, ["arrives_still"], 0]);
  const all = await ask("after", lease, STILL_ONE);
  assert.deepEqual([all.status, all.code, all.new, all.more, all.earlier, rulesOf(all.consider.found), Object.keys(all.fixes)], ["ok", "clean", [], 0, 0, ["arrives_still"], ["arrives_still"]]);
  assert.equal("lease" in all, false, "the work is over");
});

test("what stood still before the work is neither told again nor counted among the errors that were there", async () => {
  const { ask } = asking();
  const { lease, earlier, consider } = await ask("before", null, STILL_ONE, WIDE);
  assert.deepEqual([earlier, consider], [1, undefined], "the bar alone is an error");
  const after = await ask("after", lease, STILL_ONE, WIDE);
  assert.deepEqual([after.code, after.new, after.earlier, "consider" in after, after.fixes], ["clean", [], 1, false, {}]);
});

test("a size that does not hold is as strict as ever beside a reminder", async () => {
  const { ask, look } = asking();
  const { lease } = await ask("before", null, MOVED);
  const after = await ask("after", lease, STILL_ONE, WIDE);
  assert.deepEqual([after.status, after.code, rulesOf(after.new), rulesOf(after.consider.found), Object.keys(after.fixes).sort()], ["degraded", "new_problems", ["out_of_window"], ["arrives_still"], ["arrives_still", "out_of_window"]]);
  const found = await look(STILL_ONE, WIDE);
  assert.deepEqual([found.code, rulesOf(found.found), rulesOf(found.consider.found)], ["found", ["out_of_window"], ["arrives_still"]]);
});

test("a look at an app finds nothing wrong where something only stands still", async () => {
  const { look } = asking();
  const { status, code, found, more, consider, fixes } = await look(STILL_ONE);
  assert.deepEqual([status, code, found, more, rulesOf(consider.found), Object.keys(fixes)], ["ok", "nothing_found", [], 0, ["arrives_still"], ["arrives_still"]]);
  assert.equal("consider" in (await look(MOVED)), false);
});

test("many reminders are counted and not all listed", async () => {
  const { look } = asking();
  const steps = Array.from({ length: 14 }, (_, index) => at(`press id:n${index}`, came([`One ${index}`, "Two", "Three"])));
  const { consider } = await look(motionOf([ran("a", ...steps)]));
  assert.deepEqual([consider.found.length, consider.more], [10, 4]);
});

test("that nobody, or not everybody, could see what moves keeps no app from being clean", async () => {
  for (const motion of [null, motionOf(null), motionOf([ran("a", MOVES), { ...ran("b"), whole: false }])]) {
    const { ask } = asking();
    const { lease } = await ask("before", null, MOVED);
    const after = await ask("after", lease, motion);
    assert.deepEqual([after.code, after.steps.fit, after.fit.motion, after.new], ["clean", "done", motion && motion[0].whole ? "partly_seen" : "not_seen", []]);
  }
  const { ask } = asking();
  const { lease } = await ask("before", null, null);
  const after = await ask("after", lease, STILL_ONE);
  assert.deepEqual([after.code, after.fit.motion, after.fit.motion_not_compared, "consider" in after], ["clean", "not_compared", 1, false]);
});

test("a failing test whose words begin like the key of a reminder is held against two notes like any other", async () => {
  const { world, ask } = asking();
  for (const lease of [null, null]) assert.equal((await ask("before", lease, MOVED)).code, "noted");
  world.checks.results.test = { ran: true, code: null, passed: [], findings: [{ rule: "test_failed", severity: "error", file: "App.test.tsx", line: 3, text: "still shows the saved item", test: "still shows the saved item" }] };
  const news = await ask("after", null, MOVED);
  assert.deepEqual([news.code, rulesOf(news.new)], ["new_problems", ["test_failed"]]);
  assert.equal((await ask("before", null, MOVED)).code, "noted");
  assert.equal((await ask("after", null, MOVED)).code, "new_problems", "only one of three had it");
});
