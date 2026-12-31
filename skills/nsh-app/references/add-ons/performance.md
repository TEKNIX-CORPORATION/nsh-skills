# The performance panel

Read this as the last step of a new app, or when the person wants the panel in an app that is there.

It is an overlay in the app itself. It holds this one app back as a weak machine or a poor connection would, and shows what that does next to the figures without it. A row in Settings switches it on and off. It is for whoever makes the app: only a development build has it, and the people who get the app never see it.

## Whether to make it

| App | Do |
|---|---|
| New, with screens in TSX | Make it without asking, when all else is `clean`. Say in one sentence where it is switched on |
| One that is there | Only when the person asks for the panel. A question such as "is it slow on an old machine?" is answered by measuring and changes nothing; offer the panel in one sentence |
| For the terminal, or with its screens in Rust | Leave it out and say so |

When the person does not want it, it stays out. It is a piece of work of its own: the last `clean` ended the lease, so run `verify --target <app> --phase before` first and use the new one.

## Where it goes

Ask first with `catalog --target <app> --needs "PerformancePanel"`. Written once it is kept for the next app, and then only the last four rows are left to do.

| Place | What |
|---|---|
| `src/ui/performance/emulation.ts` | The connection, as below |
| `src/ui/performance/frames.ts` | What comes late on the screen, as below |
| `src/ui/performance/performance-panel.tsx` | `startPerformance()`, `PerformanceRow` and `PerformancePanel`. They know nothing of the app; what is the app's own comes in as a prop |
| `ext/<name>/src/lib.rs` | `Machine.slow`, only where the app has Rust of its own |
| A file that the entry imports before all others | `startPerformance()`: a library that takes hold of `fetch` while it loads is too early otherwise |
| Settings | `<PerformanceRow />` as the last row, with no heading of the app's above it: in what people get there is nothing below that |
| The root | `<PerformancePanel slow={Machine.slow} />`, always there, last inside `AppRoot`, in the main window only. Without Rust of the app's own `slow` is not handed over; the panel knows the prop all the same, for it is kept for the next app |

- `startPerformance()` calls `emulateNetwork()` and reads from `Storage` whether the panel was on.
- `PerformanceRow` is a row with a switch, which changes that and stores it.
- `PerformancePanel` sets everything back to normal when it is made, on or not, and draws the overlay while it is on.

All three ask `appInfo().development` themselves, first of all, and do nothing without it: no row, no panel, nothing read from `Storage`, `fetch` left alone. An app without Settings has a place for its version, as `references/ship.md` says: the row goes there, below it. One that has not even that gets a page with this one row, in development builds only, opened from where its other choices are, such as its menu.

## The connection

Everything that goes through `fetch` is held back, whatever sends it. This code is tried on real NSH; take it as it is.

```ts
import { appInfo } from "nsh";

/** Milliseconds before a request leaves, and bytes a second each way: the values of Chrome's own throttling. */
const LINKS = {
  "slow-4g": { latency: 562.5, down: 180_000, up: 84_375 },
  "slow-3g": { latency: 2000, down: 50_000, up: 50_000 },
};
export type Link = "normal" | keyof typeof LINKS | "offline";

const fresh = () => ({ sent: 0, waiting: 0, failed: 0, slowest: 0 });
// Plain variables and no signals: a resource that sends a request would load again whenever one changes.
let watched = false;
let link: Link = "normal";
let counts = fresh();
let free = { down: 0, up: 0 };
const asleep = new Set<() => void>();
const open = new Set<AbortController>();

export const requests = () => ({ ...counts });
export const countAgain = () => void (counts = fresh());
export const watchRequests = (on: boolean) => void (watched = on);
/** Takes hold at once, also for what is on its way. */
export function setLink(to: Link) {
  link = to;
  free = { down: 0, up: 0 };
  for (const wake of [...asleep]) wake();
  if (to === "offline") for (const request of [...open]) request.abort(lost());
}

const offline = () => link === "offline";
const slow = () => (LINKS as Record<string, (typeof LINKS)["slow-4g"] | undefined>)[link];
/** In NSH's own words, so that the app cannot tell the two apart. */
const lost = () => new TypeError("Network request failed: offline, by the performance panel");

const wait = (ms: number, stop: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    if (stop.aborted) return reject(stop.reason);
    const end = () => (clearTimeout(timer), asleep.delete(end), stop.removeEventListener("abort", end), stop.aborted ? reject(stop.reason) : resolve());
    const timer = setTimeout(end, ms);
    asleep.add(end);
    stop.addEventListener("abort", end);
  });

const PIECE = 5_000;
/**
 * All requests share one line: what comes at the same time waits its turn.
 * `since` is when the piece before was through. By that, what a timer comes late is caught up.
 */
async function carry(bytes: number, way: "down" | "up", stop: AbortSignal, since: number) {
  const speed = slow()?.[way];
  if (!speed) return since;
  const due = Math.max(free[way], since) + (bytes / speed) * 1000;
  free[way] = due;
  if (due > performance.now()) await wait(due - performance.now(), stop);
  return due;
}

/** Of a stream, and of what is inside a `Request`, nobody can tell before it is sent. */
const sizeOf = async (body: RequestInit["body"]) => (body == null || body instanceof ReadableStream ? 0 : (await new Response(body).arrayBuffer()).byteLength);

const KEY = Symbol.for("performance-panel.fetch");
const world = globalThis as unknown as { fetch: typeof fetch; [KEY]?: { real: typeof fetch; now: typeof fetch } };

/** Before anything else takes hold of `fetch`. Who has it keeps it: after a hot reload it leads to the new code. */
export function emulateNetwork() {
  if (!appInfo().development) return;
  if (!world[KEY]) {
    const all = (world[KEY] = { real: world.fetch, now: world.fetch });
    world.fetch = (input, init) => all.now(input, init);
  }
  const { real } = world[KEY];
  world[KEY].now = async (input, init) => {
    const request = input instanceof Request ? input : null;
    // What the app carries itself needs no connection.
    if (!watched || /^(asset|data|blob):/i.test(request?.url ?? String(input))) return real(input, init);
    const theirs = init?.signal === undefined ? request?.signal : init.signal;
    const cut = new AbortController();
    const stop = theirs ? AbortSignal.any([theirs, cut.signal]) : cut.signal;
    const mine = counts;
    const start = performance.now();
    let out: ReadableByteStreamController | undefined;
    let over = false;
    /** The one way out, however it ends. What the app has stopped itself is no failure. */
    const end = (how: "done" | "failed" | "left") => {
      if (over) return;
      over = true;
      stop.removeEventListener("abort", broken);
      open.delete(cut);
      mine.waiting -= 1;
      if (how === "done") mine.slowest = Math.max(mine.slowest, performance.now() - start);
      if (how === "failed" && !theirs?.aborted) mine.failed += 1;
    };
    /** At once, also while nobody reads: what was taken in ahead is not handed out any more. */
    const broken = () => (end("failed"), out?.error(stop.reason));
    stop.addEventListener("abort", broken);
    mine.sent += 1;
    mine.waiting += 1;
    try {
      if (slow()) {
        await wait(slow()!.latency, stop);
        const size = await sizeOf(init?.body);
        for (let at = 0, since = performance.now(); at < size; at += PIECE) since = await carry(Math.min(size - at, PIECE), "up", stop, since);
      }
      if (offline()) throw lost();
      // A write that has left is never cut off: the app would send it again, to a real server.
      if (/^(GET|HEAD)$/i.test(init?.method ?? request?.method ?? "GET")) open.add(cut);
      // By name as well, for `...` leaves out what an object of a class inherits.
      const answer = await real(input, { ...init, method: init?.method, headers: init?.headers, body: init?.body, redirect: init?.redirect, signal: stop });
      if (answer.headers.get("content-type")?.startsWith("text/event-stream")) {
        open.add(cut);
        if (offline()) cut.abort(lost());
      }
      stop.throwIfAborted();
      if (!answer.body) return end("done"), answer;
      const reader = answer.body.getReader();
      const body = new ReadableStream(
        {
          type: "bytes",
          start: (to) => void (out = to),
          async pull(to) {
            try {
              const { done, value } = await reader.read();
              if (done) return end("done"), to.close(), to.byobRequest?.respond(0);
              // The system hands over large pieces. Over a poor line they come bit by bit.
              for (let at = 0, since = performance.now(); at < value.length; at += PIECE) {
                const rest = value.subarray(at);
                if (!slow()) return to.enqueue(rest);
                since = await carry(Math.min(rest.length, PIECE), "down", stop, since);
                // A copy, for the stream takes the memory of what it gets.
                to.enqueue(rest.slice(0, PIECE));
              }
            } catch (error) {
              end("failed");
              throw error;
            }
          },
          cancel: (why) => (end("left"), reader.cancel(why)),
        },
        // As much as NSH itself takes in ahead of the app.
        { highWaterMark: 1 << 20 },
      );
      const { status, statusText, headers, url, redirected } = answer;
      return Object.defineProperties(new Response(body, { status, statusText, headers }), { url: { value: url }, redirected: { value: redirected } });
    } catch (error) {
      end("failed");
      throw error;
    }
  };
}
```

- Call `watchRequests(true)` when the panel comes on, and `false` when it goes. Without it requests go straight through, and so they do in the app's tests.
- It never sends anything twice, and a write goes out once or not at all.
- **Not held back:** pictures and video from the network, `WebSocket`, web views, and what the app's Rust sends. `network().online` goes on telling the truth. When most of the app's traffic is of that kind, say so. For Rust, let its one function that sends requests wait (`timer(delay).await`) by a level that the panel hands over as another prop.

## The machine

Only the system can hold an app back, and only Rust can ask it to. A loop or a `setTimeout` that wastes time is no weak machine: do not write one.

```rust
#[cfg(target_os = "macos")]
unsafe extern "C" {
    fn setpriority(which: i32, who: u32, priority: i32) -> i32;
}

/// Holds this app back as a weak machine would.
#[module]
pub struct Machine;

#[module]
impl Machine {
    /// Slows this app down (`true`) or sets it free (`false`). `false` comes back where that cannot be done.
    pub fn slow(on: bool) -> bool {
        #[cfg(target_os = "macos")]
        // PRIO_DARWIN_PROCESS, this process, and PRIO_DARWIN_BG or nothing.
        return unsafe { setpriority(4, 0, if on { 0x1000 } else { 0 }) } == 0;
        #[cfg(not(target_os = "macos"))]
        {
            let _ = on;
            false
        }
    }
}
```

| System | What there is |
|---|---|
| macOS | The above: the whole app moves to the slow cores, behind everything else, and its disk and new connections come last as well. On an M4 Pro its code then runs at about 35 % of its speed; while the machine is busy with something else, such as a build, the app nearly stands still. It is no number of cores: Apple silicon lets no app choose them |
| Windows | A job object with a hard limit (`SetInformationJobObject`, `JOB_OBJECT_CPU_RATE_CONTROL_HARD_CAP`), or `SetProcessAffinityMask` for 2 or 4 cores. Not tried here: `speed` has to show that it took hold |
| Linux | `sched_setaffinity` for every thread in `/proc/self/task`, for 2 or 4 cores. Not tried here either |
| iOS, Android, web | Nothing from inside. Leave `slow` out, and the panel has no such switch. Use an old phone, an emulator with few cores, or "CPU throttling" in the browser's developer tools |

**An app without Rust of its own does not get any for this:** from then on everybody would need Rust to build it. Do not hand `slow` over. On a Mac the running app is held back from a terminal instead, `taskpolicy -b -p <pid>`, and set free with `taskpolicy -B -p <pid>`. The process is the `nsh-macos-host` that the `nsh` of this very run has started, `pgrep -P <pid of that nsh> nsh-macos-host`; by its name alone it may be another app's. When the person wants the switch in the panel all the same, say what it costs and add it on a yes.

**The graphics chip cannot be made weaker**, neither here nor from outside. NSH's own monitor shows what share of it the app uses on a Mac: `nsh run --target macos --fps`.

## The frames

An app shows every frame in its time: 8.3 ms on a display with 120 Hz, 16.7 ms with 60. Nobody chooses that number; the display has it, and it may change while the app runs. So the panel measures how long a frame is here, and then how many came late. This code is tried on real NSH as well.

```ts
import { effect, lifecycle, perfStats } from "nsh";

/** So much of the display's own pace is looked at to know how long a frame is here. */
const LEARNS_MS = 500;
const LEARNS_FROM = 10;
/** What was seen may be so much longer than what the system says a frame takes here; beyond that it was the app that was slow, and not the display. */
const SPARE = 1.25;
/** After so long without a frame nothing is shown on a display. */
const AWAY_MS = 1_000;
/** A timer that goes on without a frame tells a display that stands still from an app that is held up: that would hold up the timer too. */
const BEAT_MS = 250;
const AWAY_BEATS = 3;

const none = () => ({ time: 0, late: 0, over: 0 });
let asked: number | undefined;
let beating: ReturnType<typeof setInterval> | undefined;
let beats = 0;
let last = 0;
let seenAt = 0;
/** What this display takes for one frame, in milliseconds; 0 until that is known. */
let frame = 0;
/** The first gaps, only until then. */
let gaps: number[] = [];
let counts = none();

function tick(now: number) {
  asked = requestAnimationFrame(tick);
  seenAt = performance.now();
  // The display stood still, and no frame was late.
  const gap = last > 0 && beats < AWAY_BEATS ? now - last : 0;
  beats = 0;
  last = now;
  if (gap <= 0) return;
  counts.time += gap;
  if (frame > 0) {
    if (gap > 1.5 * frame) (counts.late += 1), (counts.over += gap - frame);
  } else if (gaps.push(gap) >= LEARNS_FROM && counts.time >= LEARNS_MS) {
    const usual = gaps.sort((a, b) => a - b)[gaps.length >> 1]!;
    const rate = perfStats()?.refreshRate;
    // Held up all the while: looked at again, until the app keeps up once.
    if (rate && usual <= (SPARE * 1000) / rate) frame = usual;
    gaps = [];
    counts = none();
  }
}

/** What is counted begins anew. */
export const countFrames = () => ((counts = none()), (gaps = []), (last = 0));
// While the app was away no frame was late. Once for all of the app's life, whoever switches the panel on.
effect(() => (lifecycle(), void (last = 0)));

/** When the panel comes on, and again on another display: half a second in which nobody does anything says how long a frame is here. */
export function watchFrames() {
  leaveFrames();
  frame = 0;
  countFrames();
  beats = 0;
  beating = setInterval(() => (beats += 1), BEAT_MS);
  asked = requestAnimationFrame(tick);
}
export const leaveFrames = () => (clearInterval(beating), cancelAnimationFrame(asked), (asked = undefined));

/** Null while nothing is shown on a display, such as in a test without `--target` or with the panel off, and until it is known how long a frame is: as long as the app never keeps up with the display that is so, too. */
export function frames() {
  if (asked === undefined || frame === 0 || counts.time === 0 || perfStats()?.refreshRate == null || lifecycle() === "background" || performance.now() - seenAt > AWAY_MS) return null;
  return { rate: Math.round(1000 / frame), late: counts.late, hitch: Math.round((1000 * counts.over) / counts.time) };
}
```

- Call `watchFrames()` when the panel comes on, right after `setFpsEnabled(true)`, and `leaveFrames()` when it goes or in `cleanup`: a loop that runs on keeps the display awake.
- **Leave the app alone for that half second,** and begin no case before `frames()` gives a figure: what comes late until then is not counted. While the app is late with every frame there is none: the pace it has then is not taken for that of the display, which `perfStats()` knows. "–" that stays, with the monitor on and the window in view, says that the app never keeps up even at rest. That is worse than a late frame, so look for what runs all the time. Has the window moved to another display, or has `perfStats()?.refreshRate` changed: `watchFrames()` once more.
- `countFrames()` and `countAgain()` belong to every change of case. A second later `countFrames()` is called again, and it alone: the change itself is late, and that is not what is asked for. A request of the new case may have come and failed within that second, and has to stay counted.
- **A machine is late by itself now and then,** a frame or four in two and a half seconds on an M4 Pro at rest. So one run says nothing. Do the same thing three times and take the best run: what the app does wrong is there in each of them.

## The panel

- **It is in nobody's way.** An `Overlay` without `anchor`, at the bottom right, at most 320 wide. It has no `onPressOutside` and no `onCancel`: a press beside it and the Escape key belong to the app. It is no higher than the window and scrolls inside. It folds into a pill with the name of the case, and starts folded in a window below 1024 or with text above 130 %, where it would lie on the app's own buttons.
- **Two choices that go together:** the connection (Normal, Slow 4G, Slow 3G, Offline) and, where there is `slow`, a switch for the weak machine. Its state is what `slow` gave back, not what was pressed: on `false` it stays off and says that this system cannot do it. The connection is a `RadioGroup` like the one in the kit's `ThemePicker`: it wraps, and a screen reader hears which one is on. `Tabs` come apart on a second line.
- **Every case keeps its figures.** With each change they begin anew: `countAgain()`, `countFrames()`, and `setFpsEnabled(false)` and `true` right after each other. `late` leaves out the first second, which belongs to the change itself. A button does the same without a change. What a case ended with goes to the end of a list, by the order in which they were taken and not by name: Normal is taken four times, and all stay. One that was left within two seconds has no figures yet and is not kept. The list is kept outside the component, until the app is closed. That is what the panel is for: one app, one build, one machine, with and without.
- **Figures to compare, no sentence to read.** Each has a row of its own: its name, the value now, and beside it the one of the first Normal. In the list a case shows only what the table of cases tells to look at.
- **Nothing stays behind.** Only on or off is stored, never what is emulated. `slow?.(false)` and `setLink("normal")` are called at three moments: when `PerformancePanel` is made, also while it is off, for a hot reload keeps the app running and with it whatever held it back; each time the panel is switched off; and in `cleanup`.
- **It shows numbers alone,** no address, no header and no content of a request. They would end up in a screenshot.

| Figure | Where it comes from |
|---|---|
| `speed` | The best of five runs of one short loop, about a quarter of a millisecond, as a share of the best at Normal. It proves that the weak machine took hold |
| `late` | How much later than it should a timer of 100 ms came, at worst: so long may a press wait for the app's code |
| `late frames`, `hitch` | `frames()`, once a second. How many frames came late, and by how many milliseconds in each second altogether; beside them `rate`, the frames a second of this display. `null` is "–" and not 0. They see what the app's code holds up; what is drawn by the system alone is seen by `dropped` |
| `dropped`, `memory` | `perfStats()`, once `setFpsEnabled(true)` was called, with `setFpsMode("hidden")` so that NSH's own panel stays away. Leave the monitor on when it was on before. `null` is "–" and not 0. `perfStats()` gives the share among the last 120 frames that were drawn, however long ago: so without the monitor off and on again a case would show the frames of the one before, and what was dropped is forgotten once 120 newer ones are there. It has new figures once a second: read it each time it changes, in an `effect`, leave out the first second of a case, and let `dropped` be the highest since then. Up to 120 Hz that misses nothing. A faster display draws more than 120 frames in that second, and of those before the last 120 it says nothing, so 0 is no proof there: say so, go by `late frames`, which looks at the time between any two frames, and take `dropped` from a display at 120 Hz or less when there is one. Its `fps` counts only frames in which something changed: low at rest is no fault, so do not show it as one |
| `slowest`, `sent`, `waiting`, `failed` | `requests()`, once a second. `waiting` counts what has not come in to its end yet. A request the app stops itself is not a failed one |

## The cases, and what each has to show

Do the same in every case: open each screen, scroll the longest list from end to end, open and close a popup, save something. Take Normal first, three times in a row, and once more at the end. When the first and the last are far apart the machine was busy with something else, and none of the figures count: measure again later.

| Case | Look at | Good is | When not |
|---|---|---|---|
| Normal | `late frames`, `dropped`, `late`, `memory` | In the best of three runs **no frame is late** and `dropped` is 0 %; `late` under 50 ms | Mend this first, for this is the rule and no aim. What is late in all three is the app's: see "What makes a frame late" |
| Weak machine | `speed`, `late`, `dropped` | `speed` well below 100 %; `late` under 100 ms, so that a press still seems to be answered at once; `dropped` under 20 % while scrolling | Work in a handler or while a list scrolls goes into a `computed` or into Rust; a long list is a `List`; what moves is a native animation and no signal written for every frame |
| Slow 4G | `slowest`, `sent` | The frame of the screen and its skeleton are there at once; `sent` is no more than at Normal; a button shows that it runs and takes no second press | Ask for less at first, ask at the same time instead of one after the other, show what was loaded before |
| Slow 3G | `waiting` | Back to 0 when the screen is left; after ten seconds the app says that it goes on, and can be stopped | Hand the `signal` of the `resource` on to `fetch` |
| Offline | `failed` | What was there stays; a message says what did not work, with a retry; nothing typed is lost; back at Normal the retry works | `DataState` does this for what a `resource` loads. A form keeps its text until the answer is there |
| Weak machine and Slow 3G | `late`, `slowest` | Nothing breaks that held in the cases alone | What takes in the answer is too much at a time |
| Normal, while every screen is opened and closed sixty times | `memory`, after every tenth time | It levels off. At first it rises in a sound app, too, which fills its stores | It goes on rising by as much each time. Something is not let go: a timer, a listener, a request without `cleanup` |

The limits are a start. Those the person names come before them. A development build is slower than what people get, so the figures are for comparing with Normal; for how fast the app really is, `nsh run --release --fps`. When Normal is late in a development build and nothing below helps, look at the release build before you say that it holds. The panel is not there, nor are `late frames` and `hitch`: what counts then is what NSH's own monitor shows as dropped. It forgets, too, and nobody can look at it all the time: with `-v` it also logs a line a second (`nsh::fps`), where `over` is that share. Note the highest of each walk from there: in the best of three that is 0 %. Take a display at 120 Hz or less for it when there is one; on a faster one 0 is no proof, as it says at `dropped`, and you say so. Say which of the two builds a figure is from.

## What makes a frame late

| What | Instead |
|---|---|
| A signal written for every frame, to move something | `createMotion`, a transition, `Animated`: they run without the app's code. What follows a finger or the scrolling is bound to an animated value (`scrollValue`) |
| Work of more than 4 ms in a handler, an effect or a `computed` | Rust, or in pieces with `await` between them, and only what changed |
| A long list drawn as a whole | `List`, with rows that are cheap |
| Width, height or a shadow that is moved | Opacity and transform. Let a shadow fade in as a layer of its own |
| Large pictures in small places | A picture of about the size it is shown at; a clip stands still where nobody sees it, as the kit's `Media` does |
| A shader or a blur over the whole window | A smaller one, or one that stands still: `paused` while nothing changes |

## Its tests

- The panel is not there at first; the row in Settings brings it and takes it away again.
- Offline shows the message of a screen that loads, without a request going out; after the panel is switched off the same screen loads.
- With a `slow` that writes down its calls: on, then the panel off, and the last call was `false`. With one that gives back `false`: the switch stays off.

With them the step `fit` measures the panel, too. Look at it once in a screenshot, in light and in dark, open and folded, for `fit` does not see what it covers.

## At the end: go through the cases once

Every row of the table, the last one too, and Normal three times. Do it yourself, hidden, on a platform that the app is for and this machine can run. The walk is a test file beside the entry, `performance-walk.test.tsx`, which you delete before the last `verify`:

```tsx
import { open, test } from "nsh/test";

test("the cases", async () => {
  const app = await open("./App.tsx", { network: "live", width: 1280, height: 800 });
  // Settings, and the panel on. Wait until `late frames` is a number, for as long as it is "–" nothing is counted.
  // Then for each case: choose it, wait a second, do the same in it,
  // wait until `waiting` is 0, and console.log its figures: app.texts("id:…").
}, 600_000);
```

```sh
<toolchain.path> test performance-walk.test.tsx --target <platform> --headless
```

- `"live"` is the **real network**: use a test server or a test account, and leave out saving where there is none.
- Without `--target` nothing is shown on a display: `late frames` and `hitch` are "–" then, and nobody has measured them. Say that; it is not 0.
- Wait for `waiting` half a minute at most: a stream that stays open never gets to 0.
- Without the number at the end the test is stopped after thirty seconds. What is emulated ends with it.

On a Mac an app without `slow` goes through the weak machine as well, held back from outside in the same walk. After the other cases it logs `hold me back`, waits ten seconds, begins the figures anew, and does the same at Normal and at Slow 3G:

```sh
log=$(mktemp); <toolchain.path> test performance-walk.test.tsx --target macos --headless > $log 2>&1 &
while kill -0 $! 2>/dev/null && ! grep -q "hold me back" $log; do sleep 1; done
taskpolicy -b -p "$(pgrep -P $! nsh-macos-host)"; wait; cat $log
```

`speed` well below 100 % shows that it took hold.

Mend what does not hold, then run `verify --phase after --lease <lease>` until it is `clean`. Tell the person in their words how the app does in each case, the figures beside it, and what could not be tried. Do not say that a system holds that you have not measured on.
