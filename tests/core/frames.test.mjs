import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import nodeModule from "node:module";
import { test } from "node:test";

// The code an agent copies out of the page is run here as it stands there.
const page = readFileSync(new URL("../../skills/nsh-app/references/add-ons/performance.md", import.meta.url), "utf8");
const typed = [...page.matchAll(/```ts\n([\s\S]*?)```/g)].map((match) => match[1]).find((text) => text.includes("watchFrames"));
const strip = nodeModule.stripTypeScriptTypes;
const skip = strip ? false : "this Node cannot run TypeScript";

/** A display that shows a frame every `every` milliseconds, and an app on it. */
function app({ every = 1000 / 120, refreshRate = 120 } = {}) {
  const asked = new Map();
  const effects = [];
  const timers = new Map();
  const display = { every, refreshRate, lifecycle: "active", now: 5_000 };
  let last = 0;
  const world = {
    effect: (run) => (effects.push(run), run()),
    lifecycle: () => display.lifecycle,
    perfStats: () => ({ refreshRate: display.refreshRate }),
    requestAnimationFrame: (run) => (asked.set((last += 1), run), last),
    cancelAnimationFrame: (id) => void asked.delete(id),
    performance: { now: () => display.now },
    setInterval: (run, ms) => (timers.set((last += 1), { run, ms, at: display.now + ms }), last),
    clearInterval: (id) => void timers.delete(id),
  };
  const source = strip(typed).replace(/^import .*$/m, "").replace(/^export (?=const|function)/gm, "");
  const names = ["countFrames", "watchFrames", "leaveFrames", "frames"];
  const part = new Function(...Object.keys(world), `${source}\nreturn { ${names.join(", ")}, held: () => gaps.length };`)(...Object.values(world));
  /** So long the display shows nothing, while the app goes on. */
  const pass = (ms) => {
    const until = display.now + ms;
    for (let next; (next = [...timers.values()].sort((a, b) => a.at - b.at)[0])?.at <= until; ) {
      display.now = next.at;
      next.at += next.ms;
      next.run();
    }
    display.now = until;
  };
  /** One frame, `held` milliseconds later than the one before: so long the app was held up, and each timer that was due has its turn once. */
  const show = (held = display.every) => {
    display.now += held;
    for (const timer of timers.values()) {
      if (timer.at > display.now) continue;
      timer.at = display.now + timer.ms;
      timer.run();
    }
    const runs = [...asked.values()];
    asked.clear();
    for (const run of runs) run(display.now);
    return runs.length;
  };
  const showFor = (ms) => {
    for (let at = 0; at < ms; at += display.every) show();
  };
  const go = (lifecycle) => {
    display.lifecycle = lifecycle;
    for (const run of effects) run();
  };
  return { ...part, display, effects, asked, timers, show, showFor, pass, go };
}

test("it says how long a frame is on this display, and then how many come late and by how much", { skip }, () => {
  for (const [every, rate] of [[1000 / 120, 120], [1000 / 60, 60], [1000 / 24, 24]]) {
    const { frames, watchFrames, countFrames, show, showFor } = app({ every, refreshRate: rate });
    assert.equal(frames(), null, "nobody watches");
    watchFrames();
    showFor(400);
    assert.equal(frames(), null, "not known yet");
    showFor(200);
    assert.deepEqual(frames(), { rate, late: 0, hitch: 0 });
    countFrames();
    show();
    // One frame takes the time of three, in a second altogether.
    show(3 * every);
    showFor(1000 - 4 * every);
    assert.deepEqual([frames().late, Math.abs(frames().hitch - 2 * every) < 1.5], [1, true], JSON.stringify([rate, frames()]));
    show(1.4 * every);
    assert.equal(frames().late, 1, "a little is none");
    countFrames();
    showFor(100);
    assert.deepEqual(frames(), { rate, late: 0, hitch: 0 });
  }
});

test("left and watched again at once, there is one loop, and it learns the other display", { skip }, () => {
  const { frames, watchFrames, leaveFrames, display, effects, asked, timers, show, showFor } = app();
  watchFrames();
  showFor(300);
  // It has moved to another display while the first one is not known yet.
  leaveFrames();
  watchFrames();
  watchFrames();
  Object.assign(display, { every: 1000 / 60, refreshRate: 60 });
  assert.deepEqual([asked.size, show(), show()], [1, 1, 1]);
  showFor(700);
  assert.deepEqual(frames(), { rate: 60, late: 0, hitch: 0 });
  assert.equal(effects.length, 1);
  assert.equal(timers.size, 1);
  leaveFrames();
  assert.deepEqual([asked.size, timers.size, frames()], [0, 0, null], "nothing keeps the display or the app awake");
});

test("an app that is late with every frame is not taken for a slower display", { skip }, () => {
  const { frames, watchFrames, countFrames, display, held, show, showFor } = app({ every: 1000 / 30, refreshRate: 60 });
  watchFrames();
  showFor(30_000);
  assert.deepEqual([frames(), held() < 20], [null, true], "nobody knows yet how long a frame is, and nothing piles up");
  display.every = 1000 / 60;
  showFor(1_200);
  assert.deepEqual(frames(), { rate: 60, late: 0, hitch: 0 }, "from the first time that it keeps up");
  display.every = 1000 / 30;
  countFrames();
  showFor(1_000);
  assert.deepEqual([frames().rate, frames().late > 25], [60, true]);
  // The system has not said yet what the display does.
  const early = app({ every: 1000 / 60, refreshRate: null });
  early.watchFrames();
  early.showFor(2_000);
  assert.equal(early.frames(), null);
  early.display.refreshRate = 60;
  early.showFor(1_200);
  assert.deepEqual(early.frames(), { rate: 60, late: 0, hitch: 0 });
  for (const refreshRate of [59.94, 60, 61]) {
    const near = app({ every: 1000 / 60, refreshRate });
    near.watchFrames();
    near.showFor(700);
    assert.deepEqual([near.frames()?.rate, near.show(3 * near.display.every), near.frames()?.late], [60, 1, 1], `${refreshRate}`);
  }
});

test("hours of one case keep nothing but the figures", { skip }, () => {
  const { frames, watchFrames, held, show, showFor } = app();
  watchFrames();
  showFor(600);
  assert.equal(held(), 0);
  showFor(60_000);
  show(100);
  assert.deepEqual([held(), frames().late], [0, 1]);
});

test("while the app is away there are no figures, and coming back is no late frame", { skip }, () => {
  const { frames, watchFrames, countFrames, display, go, show, showFor } = app();
  watchFrames();
  showFor(600);
  countFrames();
  showFor(200);
  go("background");
  assert.equal(frames(), null);
  display.now += 60_000;
  go("active");
  assert.equal(frames(), null, "nothing has been shown yet");
  show(0);
  showFor(100);
  assert.deepEqual(frames(), { rate: 120, late: 0, hitch: 0 });
  display.now += 5_000;
  assert.equal(frames(), null, "a hidden window gets no frames, whatever the system calls it");
  display.refreshRate = null;
  show();
  assert.equal(frames(), null, "no display");
});

test("a display that stands still while the app goes on makes no frame late, and an app that is held up for just as long does", { skip }, () => {
  const { frames, watchFrames, countFrames, pass, show, showFor } = app();
  watchFrames();
  showFor(600);
  countFrames();
  showFor(200);
  pass(5_000);
  assert.equal(frames(), null, "not while it stands still");
  show();
  showFor(200);
  assert.deepEqual(frames(), { rate: 120, late: 0, hitch: 0 });
  show(5_000);
  assert.equal(frames().late, 1);
  assert.ok(frames().hitch > 900, JSON.stringify(frames()));
});

test("the page has the requests of a case counted from its beginning", () => {
  const { length } = page.match(/`countFrames\(\)` is called again, and it alone/g) ?? [];
  assert.equal(length, 1);
  assert.doesNotMatch(page, /leaveFrames\(\)`, then `watchFrames/);
});
