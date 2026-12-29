// Stands in for the toolchain's test module in a copy of a test: it opens the
// app at one size and says what is on the screen after each step.
import { open as openApp } from "nsh/test";
export * from "nsh/test";

const RUN: any = __RUN__;
/** No tests have so many steps, unless they go on without an end. */
const MOST_SCREENS = 2000;
const LONGEST_TEXT = 80;
/** What an open app has steps in, beside its own. */
const PARTS = ["clock", "keyboard", "host"];
const DURING: Record<string, unknown> = { width: RUN.width, height: RUN.height, fontScale: RUN.text, ...(RUN.safe ? { safeArea: RUN.safe } : {}) };

let count = 0;
const known = new Set<string>();
const say = (value: unknown) => console.log(RUN.mark + JSON.stringify({ size: RUN.size, test: RUN.test, ...(value as object) }));

const tenth = (value: number) => Math.round(value * 10) / 10;
/** Hidden is 1, cut off by something around it 2. */
const flags = (node: any) => (node.hidden ? 1 : 0) + (node.clipped ? 2 : 0);
const short = (node: any): unknown[] => [node.type, node.testID ?? 0, tenth(node.frame.x), tenth(node.frame.y), tenth(node.frame.width), tenth(node.frame.height), flags(node), (node.children ?? []).map(short)];

/** `at` is the size a test has given the window itself. */
function look(app: any, step: string, at: unknown[] | null) {
  // This one is only there for the sizes the test gives.
  if (RUN.again && !at) return;
  try {
    const tree = JSON.stringify(app.layoutTree().map(short));
    const key = `${at} ${tree}`;
    if (known.has(key)) return;
    known.add(key);
    if ((count += 1) > MOST_SCREENS) {
      if (count === MOST_SCREENS + 1) say({ cut: true });
      return;
    }
    say({ step, at, tree: JSON.parse(tree), texts: app.texts().map((text: unknown) => String(text).slice(0, LONGEST_TEXT)) });
  } catch {
    // Nothing is on the screen, or the app is closed.
  }
}

const named = (key: string, words: unknown[]) => (typeof words[0] === "string" ? `${key} ${words[0].slice(0, 60)}` : key);

export async function open(entry: string, asked: any = {}) {
  // Nobody asked for the real network to be used once more for every size.
  const { network, ...others } = asked;
  const options = network === "live" ? others : asked;
  const at = /^([\\/]|[a-z]:)/i.test(entry) ? entry : `${RUN.beside}/${entry}`;
  // A test of another kind of device is none of this size's.
  if (options.platform !== undefined && !RUN.names.includes(options.platform)) {
    if (!RUN.again) say({ other: true });
    return openApp(at, options);
  }
  const app: any = await openApp(at, { platform: RUN.as, ...options, ...DURING });
  if (typeof app.layoutTree !== "function") {
    say({ old: true });
    return app;
  }
  let step = "open";
  let size: unknown[] | null = null;
  look(app, step, size);
  const followed = (part: any, prefix: string): any =>
    new Proxy(part, {
      get(target, key) {
        const value = target[key];
        if (typeof key !== "string") return value;
        if (part === app && PARTS.includes(key) && value) return followed(value, `${key}.`);
        if (typeof value !== "function") return value;
        return (...words: unknown[]) => {
          const resizes = part === app && key === "setViewport";
          // It would be another size than this run is there for.
          if (resizes && !RUN.again) {
            say({ resized: true });
            return Promise.resolve();
          }
          // Time may have passed since the last step.
          look(app, step, size);
          const result = value.apply(target, words);
          if (typeof result?.then !== "function") return part === app && key === "window" && result ? followed(result, "window.") : result;
          return result.then((given: unknown) => {
            step = named(prefix + key, words);
            if (resizes) size = words.slice(0, 2);
            look(app, step, size);
            return given;
          });
        };
      },
    });
  return followed(app, "");
}
