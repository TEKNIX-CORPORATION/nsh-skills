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

Ask first with `catalog --target <app> --needs "PerformancePanel"`. Written once it is kept for the next app, and then only the last three rows are left to do.

| Place | What |
|---|---|
| `src/ui/performance/emulation.ts` | The connection, as below |
| `src/ui/performance/performance-panel.tsx` | `startPerformance()`, `PerformanceRow` and `PerformancePanel`. They know nothing of the app; what is the app's own comes in as a prop |
| `ext/<name>/src/lib.rs` | `Machine.slow`, only where the app has Rust of its own |
| A file that the entry imports before all others | `startPerformance()`: a library that takes hold of `fetch` while it loads is too early otherwise |
| Settings, and the root | `<PerformanceRow />` as the last row; `<PerformancePanel slow={Machine.slow} />` last inside `AppRoot`, in the main window only |

All three ask `appInfo().development` themselves and do nothing without it: no row, no panel, nothing read from `Storage`, `fetch` left alone. An app without Settings gets a page with this one row, in development builds only, opened from where its other choices are, such as its menu.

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
type Stop = AbortSignal | null | undefined;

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

const slow = () => (LINKS as Record<string, (typeof LINKS)["slow-4g"] | undefined>)[link];
/** In NSH's own words, so that the app cannot tell the two apart. */
const lost = () => new TypeError("Network request failed: offline, by the performance panel");

const wait = (ms: number, stop: Stop) =>
  new Promise<void>((resolve, reject) => {
    if (stop?.aborted) return reject(stop.reason);
    const end = () => (clearTimeout(timer), asleep.delete(end), stop?.removeEventListener("abort", end), stop?.aborted ? reject(stop.reason) : resolve());
    const timer = setTimeout(end, ms);
    asleep.add(end);
    stop?.addEventListener("abort", end);
  });

const PIECE = 5_000;
/** All requests share one line: what comes at the same time waits its turn. */
async function carry(bytes: number, way: "down" | "up", stop: Stop) {
  for (let left = bytes; left > 0 && slow(); left -= PIECE) {
    free[way] = Math.max(free[way], performance.now()) + (Math.min(left, PIECE) / slow()![way]) * 1000;
    await wait(free[way] - performance.now(), stop);
  }
}

async function sizeOf(input: string | URL | Request, init?: RequestInit) {
  if (init?.body instanceof ReadableStream) return 0;
  const body = init?.body != null ? new Response(init.body) : input instanceof Request ? input.clone() : null;
  return body ? (await body.arrayBuffer()).byteLength : 0;
}

const KEY = Symbol.for("performance-panel.fetch");
const world = globalThis as unknown as { fetch: typeof fetch; [KEY]?: typeof fetch };

/** Before anything else takes hold of `fetch`. After a hot reload it starts again from the real one. */
export function emulateNetwork() {
  if (!appInfo().development) return;
  const real = (world[KEY] ??= world.fetch);
  world.fetch = async (input, init) => {
    const request = input instanceof Request ? input : null;
    if (!watched || !/^https?:/i.test(request?.url ?? String(input))) return real(input, init);
    const stop: Stop = init?.signal ?? request?.signal;
    const mine = counts;
    const start = performance.now();
    const cut = new AbortController();
    const done = () => (open.delete(cut), (mine.slowest = Math.max(mine.slowest, performance.now() - start)));
    const failed = (error: unknown) => (open.delete(cut), stop?.aborted || (mine.failed += 1), error);
    mine.sent += 1;
    mine.waiting += 1;
    try {
      if (slow()) {
        await wait(slow()!.latency, stop);
        await carry(await sizeOf(input, init), "up", stop);
      }
      if (link === "offline") throw lost();
      // A write that has left is never cut off: the app would send it again, to a real server.
      if (/^(GET|HEAD)$/i.test(init?.method ?? request?.method ?? "GET")) open.add(cut);
      const answer = await real(input, { ...init, signal: stop ? AbortSignal.any([stop, cut.signal]) : cut.signal });
      if (!answer.body) return done(), answer;
      if (answer.headers.get("content-type")?.startsWith("text/event-stream")) open.add(cut);
      const body = answer.body.pipeThrough(
        new TransformStream<Uint8Array, Uint8Array>({
          async transform(chunk, out) {
            // The system hands over large pieces. Over a poor line they come bit by bit.
            for (let at = 0; at < chunk.length; at += PIECE) {
              if (cut.signal.aborted) throw cut.signal.reason;
              if (!slow()) return out.enqueue(chunk.subarray(at));
              const piece = chunk.subarray(at, at + PIECE);
              await carry(piece.length, "down", stop);
              if (cut.signal.aborted) throw cut.signal.reason;
              out.enqueue(piece);
            }
          },
          flush: () => void done(),
          cancel: () => void open.delete(cut),
        }),
      );
      cut.signal.addEventListener("abort", () => failed(null), { once: true });
      const { status, statusText, headers, url, redirected } = answer;
      return Object.defineProperties(new Response(body, { status, statusText, headers }), { url: { value: url }, redirected: { value: redirected } });
    } catch (error) {
      throw failed(error);
    } finally {
      mine.waiting -= 1;
    }
  };
}
```

- It is watched only while the panel is on. Otherwise requests go straight through, and so they do in the app's tests.
- It never sends anything twice, and a write goes out once or not at all.
- **Not held back:** pictures and video from the network, `WebSocket`, web views, and what the app's Rust sends. `network().online` goes on telling the truth. When most of the app's traffic is of that kind, say so. For Rust, let its one function that sends requests wait with `timer(…)` by a level the panel hands over as another prop.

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

**An app without Rust of its own does not get any for this:** from then on everybody would need Rust to build it. Leave `slow` out. On a Mac hold the running app back from a terminal instead, `taskpolicy -b -p <pid>`, and set it free with `taskpolicy -B -p <pid>`. Its process is `nsh-macos-host`, and `pgrep -n nsh-macos-host` names the one that was started last. When the person wants the switch in the panel all the same, say what it costs and add it on a yes.

**The graphics chip cannot be made weaker**, neither here nor from outside. NSH's own monitor shows what share of it the app uses on a Mac: `nsh run --target macos --fps`.

## The panel

- **It is in nobody's way.** An `Overlay` without `anchor`, at the bottom right, at most 320 wide. It has no `onPressOutside` and no `onCancel`: a press beside it and the Escape key belong to the app. It folds into a pill with the name of the case, and starts folded in a window below 1024, where it would lie on the app's own buttons.
- **Two choices that go together:** the connection (Normal, Slow 4G, Slow 3G, Offline) and, where there is `slow`, a switch for the weak machine. Its state is what `slow` gave back, not what was pressed: on `false` it stays off and says that this system cannot do it.
- **Every case keeps its figures.** With each change they begin anew, a second later so that the change itself is not measured. The last ones of each case stay in a list, Normal first, until the app is closed. That is what the panel is for: one app, one build, one machine, with and without.
- **Nothing stays behind.** Only on or off is stored, never what is emulated. When the panel appears and when it goes, it calls `slow?.(false)`, `setLink("normal")` and `watchRequests` for on or off; a hot reload keeps the app running, and with it whatever held it back.
- **It shows numbers alone,** no address, no header and no content of a request. They would end up in a screenshot.

| Figure | Where it comes from |
|---|---|
| `speed` | The best of five runs of one short loop, about a quarter of a millisecond, as a share of the best at Normal. It proves that the weak machine took hold |
| `late` | How much later than it should a timer of 100 ms came, at worst: so long may a press wait for the app's code |
| `dropped`, `memory` | `perfStats()`, once `setFpsEnabled(true)` was called, with `setFpsMode("hidden")` so that NSH's own panel stays away. Leave the monitor on when it was on before. `null` is "–" and not 0. Its `fps` counts only frames in which something changed: low at rest is no fault, so do not show it as one |
| `slowest`, `sent`, `waiting`, `failed` | `requests()`, once a second. A request the app cancels itself is not a failed one |

## The cases, and what each has to show

Do the same in every case: open each screen, scroll the longest list from end to end, open and close a popup, save something. Take Normal first and once more at the end. When the two are far apart the machine was busy with something else, and none of the figures count: measure again later.

| Case | Look at | Good is | When not |
|---|---|---|---|
| Normal | `late`, `dropped`, `memory` | `late` under 50 ms, `dropped` under 5 % | Mend this first. What stutters here is not the machine's fault |
| Weak machine | `speed`, `late`, `dropped` | `speed` well below 100 %; `late` under 100 ms, so that a press still seems to be answered at once; `dropped` under 20 % while scrolling | Work in a handler or while a list scrolls goes into a `computed` or into Rust; a long list is a `List`; what moves is a native animation and no signal written for every frame |
| Slow 4G | `slowest`, `sent` | The frame of the screen and its skeleton are there at once; `sent` is no more than at Normal; a button shows that it runs and takes no second press | Ask for less at first, ask at the same time instead of one after the other, show what was loaded before |
| Slow 3G | `waiting` | Back to 0 when the screen is left; after ten seconds the app says that it goes on, and can be stopped | Hand the `signal` of the `resource` on to `fetch` |
| Offline | `failed` | What was there stays; a message says what did not work, with a retry; nothing typed is lost; back at Normal the retry works | `DataState` does this for what a `resource` loads. A form keeps its text until the answer is there |
| Weak machine and Slow 3G | `late`, `slowest` | Nothing breaks that held in the cases alone | What takes in the answer is too much at a time |
| Any, after opening and closing every screen ten times | `memory` | Near where it was after the first round | Something is not let go: a timer, a listener, a request without `cleanup` |

The limits are a start. Those the person names come before them. A development build is slower than what people get, so the figures are for comparing with Normal; for how fast the app really is, `nsh run --release --fps`.

## Its tests

- The panel is not there at first; the row in Settings brings it and takes it away again.
- Offline shows the message of a screen that loads, without a request going out; after the panel is switched off the same screen loads.
- With a `slow` that writes down its calls: on, then the panel off, and the last call was `false`. With one that gives back `false`: the switch stays off.

With them the step `fit` measures the panel, too. Look at it once in a screenshot, in light and in dark, open and folded, for `fit` does not see what it covers.

## At the end: go through the cases once

Do it yourself, hidden, with steps from standard input:

```sh
echo '<steps>' | <toolchain.path> test <entry> --target macos --headless
```

The steps are those of a test (`app.press`, `app.scroll`, `app.wait(ms)`, `app.texts("id:…")`): switch the panel on in Settings, take each case, do the same in it, wait two seconds and read the figures. Two things differ from a test: the app is on the **real network**, so use a test server or a test account, and leave out saving where there is none. And what is emulated ends with the run.

Mend what does not hold, then run `verify --phase after --lease <lease>` until it is `clean`. Tell the person in their words how the app does in each case, the figures beside it, and what could not be tried. Do not say that a system holds that you have not measured on.
