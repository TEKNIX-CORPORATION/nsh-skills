import { randomUUID } from "node:crypto";
import { copyFileSync, existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, realpathSync, renameSync, rmSync, rmdirSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { canConfine, writing } from "../../lib/confine.mjs";
import { isWorkspace } from "../../lib/crates.mjs";
import { follow } from "../../lib/follow.mjs";
import { outcomeOf, run, toolEnvironment } from "../../lib/run.mjs";
import { believable, createReader, PROBE } from "./trace.mjs";

const LIMIT_MS = 15 * 60_000;
const MOST = 256 * 1024 * 1024;
/** So many files at once: they wait far more than they work. Every machine takes a command of this length. */
const AT_ONCE = 100;
/** Only younger versions of Node have the first of the two. */
const CORES = os.availableParallelism?.() ?? os.cpus().length;
const JOBS = Math.min(40, 4 * CORES);
const LONGEST_REASON = 160;
/** Looking at what moves is one more run of each file, so many of them at a time and none after so long. */
const MOTION_MS = 4 * 60_000;
const FOLLOWED_AT_ONCE = Math.min(8, CORES);
/** More than any test draws, unless it goes on without an end. */
const MOST_TRACED = 256 * 1024 * 1024;
/** So much of an output that could not be followed goes to the log. */
const MOST_LOGGED = 2_000;
/** The probe by the number it has among the test files. */
const PROBED = -1;
const NO_REPORTER = /unexpected argument '--reporter'/;
/** The toolchain's own folder in an app: no sources lie there, and it is kept out of repositories. */
const TOOLS = ".nsh";
const HARNESS = readFileSync(new URL("./harness.ts", import.meta.url), "utf8");
/** Lies in every folder that is made here, and only such a one is ever taken away. */
const MARKER = "made-by-nsh-app.json";
/** Lies beside it: what the toolchain remembered before. */
const KEPT = "last-failed.json";
/** What the folder of a run is called. */
const RUN = "run-";
const RUNS = /^run-[\da-f]{8}$/;
/**
 * Where the tests of a look put things aside. Neither in the app nor where
 * TMPDIR says: the name of a socket has room for a short path only.
 */
const SHORT = "/tmp";

const isLink = (file) => Boolean(lstatSync(file, { throwIfNoEntry: false })?.isSymbolicLink());
const isA = (kind, file) => Boolean(lstatSync(file, { throwIfNoEntry: false })?.[kind]());
/** What the toolchain remembers of the last run, for whoever wants to run again only what has failed. */
const lastIn = (root) => path.join(root, TOOLS, "test", KEPT);

/** The folder for the copies; null where a link leads out of the app, here or where the toolchain writes itself. */
function placeIn(root) {
  if (isLink(path.dirname(lastIn(root))) || isLink(lastIn(root))) return null;
  let at = root;
  for (const name of [TOOLS, "fit"]) {
    at = path.join(at, name);
    if (!lstatSync(at, { throwIfNoEntry: false })) mkdirSync(at);
    if (!isA("isDirectory", at)) return null;
  }
  return at;
}

const textOf = (file) => (isA("isFile", file) ? readFileSync(file, "utf8") : null);

/**
 * Puts back what the toolchain remembered before a run of ours, which leaves
 * its own there when a test ended early, and nothing when none did. What
 * somebody else's run has left there since stays.
 */
function giveBack(root, home) {
  const file = lastIn(root);
  const now = textOf(file);
  if (now === null ? lstatSync(file, { throwIfNoEntry: false }) : !now.includes(`fit/${path.basename(home)}`)) return;
  // Moved and not written, it is there as a whole or not at all, also on a full disk.
  if (isA("isFile", path.join(home, KEPT)) && isA("isDirectory", path.dirname(file))) renameSync(path.join(home, KEPT), file);
  else if (now !== null) rmSync(file, { force: true });
}

const isJson = (text) => {
  try {
    return Boolean(JSON.parse(text));
  } catch {
    return false;
  }
};

/** The folder a run has put things aside in, if it says that it is this very run's. */
function asideOf(home) {
  try {
    const { aside } = JSON.parse(textOf(path.join(home, MARKER)));
    if (path.dirname(aside) !== realpathSync(SHORT) || !/^nsh-fit-\w+$/.test(path.basename(aside)) || !isA("isDirectory", aside)) return null;
    // Cut short just after it was made, it is empty, or not all is written of what belongs there first.
    const inside = readdirSync(aside);
    if (inside.length === 0 || (inside.length === 1 && inside[0] === MARKER && !isJson(textOf(path.join(aside, MARKER))))) return aside;
    return JSON.parse(textOf(path.join(aside, MARKER))).home === home ? aside : null;
  } catch {
    return null;
  }
}

/** Where the toolchain writes when it runs an app's tests: its own folder, what Cargo builds, what either of them has fetched, and what it keeps in the home for every app, as it does with a component that is written in Rust. */
function workplaces(root) {
  const built = [path.join(root, "target")];
  for (let at = root; ; at = path.dirname(at)) {
    const manifest = path.join(at, "Cargo.toml");
    if (existsSync(manifest) && isWorkspace(readFileSync(manifest, "utf8"))) {
      built.push(path.join(at, "target"));
      break;
    }
    if (path.dirname(at) === at) break;
  }
  const home = os.homedir();
  const kept = ["nshms", "builds", "target"].map((name) => path.join(home, TOOLS, name));
  const cargo = process.env.CARGO_HOME || path.join(home, ".cargo");
  // Behind a link other projects may be built as well, and whoever only looks has no business there.
  return [path.join(root, TOOLS), ...[...built, ...kept].filter((folder) => !isLink(folder)), path.join(home, "Library", "Caches", TOOLS.slice(1)), path.join(cargo, "registry"), path.join(cargo, "git")];
}

const spelled = (from, to) => {
  const relative = path.posix.relative(path.posix.dirname(from), to);
  return relative.startsWith(".") ? relative : `./${relative}`;
};

/** One file of a test as it is in a copy: `home` is where the copies lie, below the app. */
function turned({ name, text, turns }, home, moves) {
  const own = `${home}/${name}`;
  const names = {
    harness: () => spelled(own, `${home}/harness`),
    copy: ({ file }) => spelled(own, `${home}/${file.replace(/\.tsx?$/, "")}`),
    original: ({ spelled: given }) => spelled(own, path.posix.join(path.posix.dirname(name), given)),
    // The harness has one that is declared so, and the toolchain has none.
    quiet: () => (moves ? ".quiet" : ""),
  };
  return [...turns].sort((a, b) => b.at - a.at).reduce((out, turn) => `${out.slice(0, turn.at)}${names[turn.to](turn)}${out.slice(turn.at + turn.length)}`, text);
}

const node = ([type, id, x, y, width, height, flags, children]) => ({ type, id: typeof id === "string" ? id : null, x, y, width, height, hidden: (flags & 1) !== 0, clipped: (flags & 2) !== 0, children: children.map(node) });

/** Why a test has ended, in one line: the toolchain says after it all that was on the screen. */
const reasonOf = ({ failure }) => String(failure?.message ?? "").split("; on screen: ")[0].trim().split("\n")[0].slice(0, LONGEST_REASON);

function linesOf(text, mark) {
  const found = [];
  for (let from = text.indexOf(mark); from >= 0; from = text.indexOf(mark, from + 1)) {
    const end = text.indexOf("\n", from);
    try {
      const line = JSON.parse(text.slice(from + mark.length, end < 0 ? undefined : end));
      found.push(line.tree ? { ...line, tree: line.tree.map(node) } : line);
    } catch {
      // The run was cut short in the middle of it.
    }
  }
  return found;
}

function filesIn(report) {
  try {
    const { files } = JSON.parse(report);
    return Array.isArray(files) ? files : null;
  } catch {
    return null;
  }
}

/** Runs copies of an app's own tests, headless, each at a size of its own. */
export function createLocalFit({ log, limitMs = LIMIT_MS, confines = canConfine }) {
  /** Takes away what a run has left behind, or one that was cut short: only one at a time measures an app. False where the list it has taken could not be put back. */
  function clean(root, place, name) {
    const home = path.join(place, name);
    if (!isA("isDirectory", home)) return true;
    // Cut short just after it was made. Anything else without the marker is somebody else's, and so is a folder of another kind of name.
    if (RUNS.test(name) && readdirSync(home).length === 0) return rmdirSync(home), true;
    if (!isA("isFile", path.join(home, MARKER))) return true;
    try {
      giveBack(root, home);
    } catch (error) {
      // What it was is still there, for the next run to try once more.
      log.write("fit", `last-failed.json: ${error.message}`);
      return false;
    }
    const aside = asideOf(home);
    if (aside) rmSync(aside, { recursive: true, force: true });
    rmSync(home, { recursive: true, force: true });
    return true;
  }

  /** The command as it may be run: whoever only looks has nothing written but in the toolchain's own places. */
  function held(toolchain, words, { root, untouched, aside }) {
    if (!confines()) return [toolchain, words];
    return writing(toolchain, words, { keep: [lastIn(root)], write: untouched ? [...workplaces(root), aside] : null });
  }

  return {
    id: "local-fit",
    capabilities: () => ({ measure: true, untouched: confines() }),

    async measure({ toolchain, root: given, job, tests, sizes, untouched = false, motion = false, onChild }) {
      const none = (code) => ({ ran: false, code, screens: [], files: [], other: 0, motion: null });
      if (!existsSync(toolchain) || (untouched && !confines())) return none("unsupported");
      const root = realpathSync(given);
      const place = placeIn(root);
      if (place === null) return none("unsupported");
      // Another run would leave its own list in the place of the one that still has to be put back.
      if (readdirSync(place).some((name) => !clean(root, place, name))) return none("failed");
      const short = job.replace(/[^a-z0-9]/gi, "").slice(0, 8);
      // In signs that everybody prints as they are: since 0.12 the toolchain leaves control characters out of what an app logs.
      const mark = `[[nsh-fit ${short}]] `;
      const folder = `${RUN}${short}`;
      const own = path.join(place, folder);
      let aside = null;
      try {
        mkdirSync(own);
        // On the disk, as this process may be gone before the run is over. A run that is held back cannot touch what is remembered.
        writeFileSync(path.join(own, MARKER), "{}");
        if (!confines() && existsSync(lastIn(root))) copyFileSync(lastIn(root), path.join(own, KEPT));
        if (untouched) {
          const planned = path.join(realpathSync(SHORT), `nsh-fit-${randomUUID().replaceAll("-", "").slice(0, 12)}`);
          // Said before it is there: whoever clears up after this run knows where to look, however early it was cut short.
          writeFileSync(path.join(own, MARKER), JSON.stringify({ aside: planned }));
          mkdirSync(planned, { mode: 0o700 });
          aside = planned;
          writeFileSync(path.join(aside, MARKER), JSON.stringify({ home: own }));
        }
        /** Puts a copy of a test in its place, for one size, and says how the toolchain is to call it. */
        const copied = ({ size, test, again, moves = false }) => {
          const { width, height, text, safe, regions = null, as, names: family } = sizes[size];
          const { name, files } = tests[test];
          const home = `${TOOLS}/fit/${folder}/${size}-${test}${again ? "-again" : moves ? "-moves" : ""}`;
          const beside = path.dirname(path.join(root, ...name.split("/")));
          const facts = { mark, size, test, width, height, text, safe, regions, as, again, motion: moves, names: family, beside };
          mkdirSync(path.join(root, home), { recursive: true });
          writeFileSync(path.join(root, home, "harness.ts"), HARNESS.replace("__RUN__", () => JSON.stringify(facts)));
          for (const file of files) {
            const at = path.join(root, home, ...file.name.split("/"));
            mkdirSync(path.dirname(at), { recursive: true });
            writeFileSync(at, turned(file, home, moves));
          }
          return `${home}/${name}`;
        };
        const until = performance.now() + limitMs;
        const env = toolEnvironment(untouched ? { TMPDIR: aside } : {});
        const lines = [];
        const files = [];
        const done = (ran, code) => ({
          ran,
          code,
          screens: lines.filter((line) => line.tree).map(({ size, test, step, at = null, tree, texts, controls = null }) => ({ size, test, step, at, tree, texts, controls })),
          files,
          other: lines.filter((line) => line.other).length,
          motion: null,
        });
        const called = (words, how, options) => {
          const [program, args] = held(toolchain, words, { root, untouched, aside });
          return how(program, args, { cwd: root, env, ...options });
        };
        /** Runs copies, some at a time, and says why it had to stop, or null. */
        const runAll = async (names) => {
          for (let from = 0; from < names.length; from += AT_ONCE) {
            const some = names.slice(from, from + AT_ONCE);
            const words = ["test", ...some, "--reporter", "json", "--jobs", String(Math.min(JOBS, some.length))];
            const result = await called(words, run, { onChild, timeoutMs: Math.max(1000, until - performance.now()), most: MOST });
            lines.push(...linesOf(result.stderr, mark));
            const report = result.timedOut || result.signal ? null : filesIn(result.stdout);
            if (report === null) {
              log.write("fit", `exit ${result.exit}\n${result.stdout.slice(0, 20_000)}\n${result.stderr.replaceAll(mark, "").slice(0, 20_000)}`);
              const outcome = outcomeOf(result);
              return NO_REPORTER.test(result.stderr) ? "unsupported" : outcome.ok ? "failed" : outcome.code;
            }
            for (const { file, tests: listed, error } of report) {
              const all = Array.isArray(listed) ? listed : [];
              const [, size, test, again] = /\/fit\/[\w-]+\/(\d+)-(\d+)(-again)?\//.exec(`/${String(file).split(path.sep).join("/")}`) ?? [];
              if (size === undefined) continue;
              if (error) log.write("fit", `${tests[test].name}: ${String(error.message ?? error).slice(0, 2000)}`);
              const ended = all.filter((item) => item.status === "failed");
              files.push({ size: Number(size), test: Number(test), again: again !== undefined, failed: Boolean(error), tests: all.length, stopped: ended.length, ends: ended.map(reasonOf).filter(Boolean) });
            }
            if (result.stderr.length >= MOST) return "too_large";
          }
          return null;
        };
        /**
         * What comes up in each test and how much of it moves, or null where
         * none of that can be told. Each file has a run and an output of its
         * own: with several in one nobody could say whose app it is that draws.
         * None of these runs outlives this process, so the lock says enough.
         */
        const moving = async () => {
          const ends = Math.min(until, performance.now() + MOTION_MS);
          const size = Math.max(0, sizes.findIndex(({ usual }) => usual));
          const probe = `${TOOLS}/fit/${folder}/probe`;
          const { as, names: family } = sizes[size];
          /** Null where there is no time for it any more. What it needs is written then and not before. */
          const followed = async (test, written) => {
            if (performance.now() >= ends) return null;
            const name = written();
            const left = ends - performance.now();
            if (left <= 0) return null;
            const reader = createReader(mark);
            let first = "";
            const read = (does) => (text) => {
              if (first.length < MOST_LOGGED) first += text.slice(0, MOST_LOGGED);
              does(text);
            };
            const result = await called(["test", name, "--trace", "--jobs", "1"], follow, {
              timeoutMs: left,
              most: MOST_TRACED,
              onOutput: read(reader.print),
              onErrors: read(reader.hear),
            });
            const seen = reader.end({ passed: result.exit === 0, cut: Boolean(result.timedOut || result.tooMuch || result.signal) });
            if (test === PROBED ? !believable(seen) : !seen.whole) log.write("fit", `motion, ${tests[test]?.name ?? "probe"}: exit ${result.exit}${result.timedOut ? ", too long" : result.tooMuch ? ", too much" : ""}\n${first.replaceAll(mark, "").slice(0, MOST_LOGGED)}`);
            return seen;
          };
          const probing = () => {
            mkdirSync(path.join(root, probe));
            const facts = { mark, size, test: PROBED, width: 400, height: 400, text: 1, safe: null, regions: null, as, again: false, motion: true, names: family, beside: path.join(root, probe) };
            for (const [name, text] of Object.entries({ ...PROBE, "harness.ts": HARNESS.replace("__RUN__", () => JSON.stringify(facts)) })) writeFileSync(path.join(root, probe, name), text);
            return `${probe}/probe.test.tsx`;
          };
          // Whoever cannot see it in the probe sees nothing in the others.
          const probed = await followed(PROBED, probing);
          if (probed === null || !believable(probed)) return null;
          const seen = tests.map((_, test) => ({ test, whole: false, cases: [] }));
          const waiting = tests.map((_, test) => test);
          const lane = async () => {
            while (waiting.length > 0) {
              const test = waiting.shift();
              const one = await followed(test, () => copied({ size, test, moves: true }));
              if (one === null) return;
              Object.assign(seen[test], one);
            }
          };
          // Nothing is cleared away before the last of them is over, whatever becomes of one.
          const lanes = await Promise.allSettled(Array.from({ length: FOLLOWED_AT_ONCE }, lane));
          for (const { reason } of lanes) if (reason) log.write("fit", `motion: ${reason.stack ?? reason}`);
          return seen;
        };
        /** What was measured before counts all the same, whatever becomes of this. Where the list of what has failed cannot be kept from so many runs, nobody looks. */
        const movingOrNull = async () => {
          if (!confines()) return null;
          try {
            return await moving();
          } catch (error) {
            log.write("fit", `motion: ${error.stack ?? error}`);
            return null;
          }
        };
        const every = sizes.flatMap((_, size) => tests.map((__, test) => ({ size, test, again: false })));
        // Which tests give the window a size of their own is known once they have run. On each system they do so once more, from the first size they did it at.
        const resizing = () => {
          const found = new Map();
          for (const { size, test } of lines.filter((line) => line.resized).sort((one, other) => one.size - other.size)) {
            const name = `${sizes[size].as} ${test}`;
            if (!found.has(name)) found.set(name, { size, test, again: true });
          }
          return [...found.values()];
        };
        const stopped = (await runAll(every.map(copied))) ?? (await runAll(resizing().map(copied)));
        if (stopped) return done(false, stopped);
        if (lines.some((line) => line.old)) return done(false, "unsupported");
        // Of what comes after so many screens nothing is known.
        if (lines.some((line) => line.cut)) return done(false, "too_large");
        return motion ? { ...done(true, null), motion: await movingOrNull() } : done(true, null);
      } finally {
        clean(root, place, folder);
        if (aside) rmSync(aside, { recursive: true, force: true });
        try {
          rmdirSync(place);
        } catch {
          // Somebody has put something there.
        }
      }
    },
  };
}
