// Stands in for the toolchain's test module in a copy of a test: it opens the
// app at one size and says what is on the screen after each step. Where the run
// is there to see what moves, it says instead which step of which test it is at.
import { afterAll as afterEvery, afterEach as afterOne, beforeAll as beforeEvery, beforeEach as beforeOne, describe as group, open as openApp, test as run } from "nsh/test";
export * from "nsh/test";

const RUN: any = __RUN__;
/** No tests have so many steps, unless they go on without an end. */
const MOST_SCREENS = 2000;
const LONGEST_TEXT = 80;
/** What an open app has steps in, beside its own. */
const PARTS = ["clock", "keyboard", "host"];
/** What this size keeps of the screen. A run for the sizes that the tests give has only what they say themselves. */
const FOLD = RUN.again ? null : RUN.regions;
/** Where something of the screen is the device's own, it is asked what can be pressed there. */
const TAKEN = Boolean(FOLD) || (!RUN.again && Boolean(RUN.safe));
const DURING: Record<string, unknown> = { width: RUN.width, height: RUN.height, fontScale: RUN.text, ...(RUN.safe ? { safeArea: RUN.safe } : {}), ...(FOLD ? { reservedRegions: FOLD } : {}) };
/** What a finger or a pointer is meant for, by the names screen readers have for it. Fields are known by their type. */
const PRESSED = ["button", "imagebutton", "link", "checkbox", "radio", "switch", "tab", "menuitem", "menuitemcheckbox", "menuitemradio", "option", "combobox", "spinbutton", "adjustable", "splitter"];
const MOST_PRESSED = 300;

let count = 0;
const known = new Set<string>();
const say = (value: unknown) => console.log(RUN.mark + JSON.stringify({ size: RUN.size, test: RUN.test, ...(value as object) }));

const tenth = (value: number) => Math.round(value * 10) / 10;
/** Hidden is 1, cut off by something around it 2. */
const flags = (node: any) => (node.hidden ? 1 : 0) + (node.clipped ? 2 : 0);
const short = (node: any): unknown[] => [node.type, node.testID ?? 0, tenth(node.frame.x), tenth(node.frame.y), tenth(node.frame.width), tenth(node.frame.height), flags(node), (node.children ?? []).map(short)];

/** Where everything lies that can be pressed. */
function pressed(app: any): unknown[] {
  return PRESSED.flatMap((role) =>
    Array.from({ length: Math.min(app.count(`role:${role}`), MOST_PRESSED) }, (_, index) => app.layout(`role:${role} >> nth=${index}`))
      .filter((frame: any) => frame && !frame.hidden)
      .map((frame: any) => [tenth(frame.x), tenth(frame.y), tenth(frame.width), tenth(frame.height)]),
  );
}

/** `at` is the size a test has given the window itself. */
function look(app: any, step: string, at: unknown[] | null) {
  // This one is only there for the sizes the test gives.
  if (RUN.again && !at) return;
  try {
    const tree = JSON.stringify(app.layoutTree().map(short));
    // The same picture may have something to press in it that was not there before.
    const controls = TAKEN ? { controls: pressed(app) } : {};
    const key = `${at} ${tree} ${JSON.stringify(controls)}`;
    if (known.has(key)) return;
    known.add(key);
    if ((count += 1) > MOST_SCREENS) {
      if (count === MOST_SCREENS + 1) say({ cut: true });
      return;
    }
    say({ step, at, tree: JSON.parse(tree), texts: app.texts().map((text: unknown) => String(text).slice(0, LONGEST_TEXT)), ...controls });
  } catch {
    // Nothing is on the screen, or the app is closed.
  }
}

const named = (key: string, [word]: unknown[], longest = 60) => (typeof word === "string" ? `${key} ${word.slice(0, longest)}` : key);

/** What is told before each step gives back what is told once it is over; `lets` says whether one that changes the room may be done at all. What answers at once was only a question (`asked`), and so was one that would not begin. */
type How = "asked" | "done" | "failed";
type Told = { before: (step: string, words: unknown[], window?: string) => (how: How) => void; lets?: (step: string) => boolean };

/** The app with each of its steps told, also those of its clock, its keyboard and its windows, of these with the window that they are done in. */
function followed(app: any, { before, lets = () => true }: Told): any {
  const inside = (part: any, prefix: string, window?: string): any =>
    new Proxy(part, {
      get(target, key) {
        const value = target[key];
        if (typeof key !== "string") return value;
        if (part === app && PARTS.includes(key) && value) return inside(value, `${key}.`);
        if (typeof value !== "function") return value;
        return (...words: unknown[]) => {
          if (part === app && !lets(key)) return Promise.resolve();
          const now = before(prefix + key, words, window);
          let result: any;
          try {
            result = value.apply(target, words);
          } catch (error) {
            now("asked");
            throw error;
          }
          if (typeof result?.then !== "function") {
            now("asked");
            return part === app && key === "window" && result ? inside(result, "window.", String(words[0])) : result;
          }
          return result.then(
            (given: unknown) => {
              now("done");
              return given;
            },
            (error: unknown) => {
              now("failed");
              throw error;
            },
          );
        };
      },
    });
  return inside(app, "");
}

/** The apps that are open, by their numbers. */
const live = new Map<number, any>();
/** How often each open app has drawn since it was opened. To be asked makes the toolchain print what it still has of its pictures. */
const drew = () =>
  [...live].flatMap(([id, app]) => {
    try {
      return [[id, app.workCounts().commits]];
    } catch {
      // It was closed with its test.
      live.delete(id);
      return [];
    }
  });
/** Says something of the run, with how often each app has drawn. An app goes on by itself: where one has drawn while this was said, that is told as well. */
const tell = (value: object) => {
  const before = drew();
  say({ ...value, drew: before });
  const since = drew();
  if (JSON.stringify(since) !== JSON.stringify(before)) say({ since });
};

/** What the toolchain runs just now: a test or what makes it ready, or something that is done before or after the tests and is none of theirs. */
let running: { own: boolean } | null = null;
const piece = (body: () => unknown, own: boolean, before: () => object, after: (ended: boolean) => object) => async () => {
  // The one before has not come to its end: its time was over, and it goes on all the same.
  const stray = running ? { stray: true } : {};
  const mine = (running = { own });
  tell({ ...stray, ...before() });
  let ended = false;
  try {
    await body();
    ended = true;
  } finally {
    // Of one whose time was over nobody asks any more.
    if (running === mine) {
      tell(after(ended));
      running = null;
    }
  }
};

type Block = { above: Block | null };
/** The block of tests that is being declared. */
let block: Block | null = null;
const lies = (inner: Block | null, outer: Block | null): boolean => inner === outer || (inner !== null && lies(inner.above, outer));
type Hook = { block: Block | null };
/** What has made the test ready that comes next. */
let ready: Hook[] = [];
/** The toolchain does not say when it gives up a test that could not be made ready in time. But what makes one ready runs from the outside in, each once: whatever does not go on from there is for another test. */
const goesOn = (from: Block | null) => ready.length > 0 && lies(from, ready[ready.length - 1].block);
const readying = (body: () => unknown) => {
  const hook: Hook = { block };
  return piece(
    body,
    true,
    () => {
      const same = goesOn(hook.block) && !ready.includes(hook);
      ready = same ? [...ready, hook] : [hook];
      return same ? {} : { fresh: true };
    },
    (ended) => {
      if (ended) return {};
      ready = [];
      return { over: false };
    },
  );
};
/** What is done before or after tests. When it begins, whatever was made ready is for none any more. */
const beside = (body: () => unknown) =>
  piece(
    body,
    false,
    () => {
      const none = ready.length > 0 ? { over: false } : {};
      ready = [];
      return none;
    },
    () => ({}),
  );

let apps = 0;
/** For the run that looks at what moves: everything is left as it is, also a size that the test gives, and each step is told before and after it. */
async function watched(entry: string, options: any) {
  const app = (apps += 1);
  let number = 0;
  // On another device, or for somebody who has asked for less motion, it is none of this run's business. The test goes on all the same.
  const off = Boolean(options.reducedMotion) || (options.platform !== undefined && !RUN.names.includes(options.platform));
  /** Its clock stands until the test moves it, and with it all that moves. */
  let held = false;
  /** Told before anybody begins with it: what it draws may be there before one gets to say another word. */
  const before = (step: string, words: unknown[], window?: string) => {
    const own = (number += 1);
    if (step === "clock.pause" || step === "clock.resume") held = step === "clock.pause";
    tell({ app, number: own, begins: named(step, words, Infinity), ...(window === undefined ? {} : { window }), ...(held ? { held } : {}), ...(off ? { off } : {}), ...(running?.own ? {} : { idle: true }) });
    return (how: How) => (how === "asked" ? say({ asked: true }) : tell({ app, number: own, [how]: true }));
  };
  const now = before("open", []);
  try {
    const opened = await openApp(entry, off ? options : { platform: RUN.as, ...DURING, ...options, reducedMotion: false });
    live.set(app, opened);
    now("done");
    return followed(opened, { before });
  } catch (error) {
    now("failed");
    throw error;
  }
}

const groups: string[] = [];
let left = 0;
/** A test by the name it has with those of its groups, told when it is declared, when it begins and when it has come to its end; one that is there to fail does so by failing. */
const declaring = (declare: any, fails: boolean, quiet: boolean) => (name: string, body: () => unknown, ...rest: unknown[]) => {
  const whole = [...groups, name].join(" › ");
  say(left ? { skips: true } : { declares: whole });
  const own = block;
  const begins = () => {
    const same = goesOn(own);
    ready = [];
    return { ...(same ? {} : { fresh: true }), case: whole, ...(quiet ? { quiet } : {}) };
  };
  return declare(name, piece(body, true, begins, (ended) => ({ over: ended || fails })), ...rest);
};
/** One that is meant to be still is declared with `quiet`: the copy has put that there, whatever its name is made of. */
const telling = (declare: any, fails = false) => Object.assign(declaring(declare, fails, false), { quiet: declaring(declare, fails, true) });
/** One that is left out is said too: a file with no others in it has been run to its end all the same. */
const leaving = (declare: any) => (...words: unknown[]) => {
  say({ skips: true });
  return declare(...words);
};
const grouping = (declare: any, out = 0) => (name: string, body: () => void) =>
  declare(name, () => {
    groups.push(name);
    left += out;
    block = { above: block };
    try {
      body();
    } finally {
      groups.pop();
      left -= out;
      block = block.above;
    }
  });
export const test: any = RUN.motion ? Object.assign(telling(run), { skip: leaving(run.skip), todo: leaving(run.todo), only: telling(run.only), fails: telling(run.fails, true) }) : run;
export const describe: any = RUN.motion ? Object.assign(grouping(group), { skip: grouping(group.skip, 1), only: grouping(group.only) }) : group;
/** The same as the toolchain's, with what it runs told when it begins and ends. */
const hooked = (declare: any, does: (body: () => unknown) => unknown) => (RUN.motion ? (body: () => unknown, ...rest: any[]) => declare(does(body), ...rest) : declare);
export const beforeAll: any = hooked(beforeEvery, beside);
export const beforeEach: any = hooked(beforeOne, readying);
export const afterEach: any = hooked(afterOne, beside);
export const afterAll: any = hooked(afterEvery, beside);
if (RUN.motion) afterEvery(() => tell({ ended: true }));

export async function open(entry: string, asked: any = {}) {
  // Nobody asked for the real network to be used once more for every size.
  const { network, ...others } = asked ?? {};
  const options = network === "live" ? others : (asked ?? {});
  const at = /^([\\/]|[a-z]:)/i.test(entry) ? entry : `${RUN.beside}/${entry}`;
  if (RUN.motion) return watched(at, options);
  // A test of another kind of device is none of this size's.
  if (options.platform !== undefined && !RUN.names.includes(options.platform)) {
    if (!RUN.again) say({ other: true });
    return openApp(at, options);
  }
  // A fold that the test has set belongs to the size it has in mind.
  const without = !RUN.again && options.reservedRegions !== undefined ? { reservedRegions: [] } : {};
  const app: any = await openApp(at, { platform: RUN.as, ...options, ...without, ...DURING });
  if (typeof app.layoutTree !== "function") {
    say({ old: true });
    return app;
  }
  // Without its fold this would be another device.
  if (FOLD && typeof app.setReservedRegions !== "function") return app;
  let step = "open";
  let size: unknown[] | null = null;
  look(app, step, size);
  return followed(app, {
    // It would be another size than this run is there for.
    lets: (key) => {
      if (RUN.again || !["setViewport", "setReservedRegions"].includes(key)) return true;
      if (key === "setViewport") say({ resized: true });
      return false;
    },
    before: (key, words) => {
      // Time may have passed since the last step.
      look(app, step, size);
      return (ended) => {
        if (ended !== "done") return;
        step = named(key, words);
        if (key === "setViewport") size = words.slice(0, 2);
        look(app, step, size);
      };
    },
  });
}
