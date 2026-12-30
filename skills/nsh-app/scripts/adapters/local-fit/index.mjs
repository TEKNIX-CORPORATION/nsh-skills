import { copyFileSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, renameSync, rmdirSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { canConfine, writing } from "../../lib/confine.mjs";
import { isWorkspace } from "../../lib/crates.mjs";
import { outcomeOf, run, toolEnvironment } from "../../lib/run.mjs";

const LIMIT_MS = 15 * 60_000;
const MOST = 256 * 1024 * 1024;
/** So many files at once: they wait far more than they work. Every machine takes a command of this length. */
const AT_ONCE = 100;
/** Only younger versions of Node have the first of the two. */
const JOBS = Math.min(40, 4 * (os.availableParallelism?.() ?? os.cpus().length));
const LONGEST_REASON = 160;
const NO_REPORTER = /unexpected argument '--reporter'/;
/** The toolchain's own folder in an app: no sources lie there, and it is kept out of repositories. */
const TOOLS = ".nsh";
const HARNESS = readFileSync(new URL("./harness.ts", import.meta.url), "utf8");
/** Lies in every folder that is made here, and only such a one is ever taken away. */
const MARKER = "made-by-nsh-app.json";
/** Lies beside it: what the toolchain remembered before. */
const KEPT = "last-failed.json";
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

/** The folder a run has put things aside in, if it says that it is this very run's. */
function asideOf(home) {
  try {
    const { aside } = JSON.parse(textOf(path.join(home, MARKER)));
    if (path.dirname(aside) !== realpathSync(SHORT) || !/^nsh-fit-\w+$/.test(path.basename(aside)) || !isA("isDirectory", aside)) return null;
    return JSON.parse(textOf(path.join(aside, MARKER))).home === home ? aside : null;
  } catch {
    return null;
  }
}

/** Where the toolchain writes when it runs an app's tests: its own folder, what Cargo builds, and what either of them has fetched. */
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
  const cargo = process.env.CARGO_HOME || path.join(home, ".cargo");
  // Behind a link other projects may be built as well, and whoever only looks has no business there.
  return [path.join(root, TOOLS), ...built.filter((folder) => !isLink(folder)), path.join(home, "Library", "Caches", TOOLS.slice(1)), path.join(home, TOOLS, "nshms"), path.join(cargo, "registry"), path.join(cargo, "git")];
}

const spelled = (from, to) => {
  const relative = path.posix.relative(path.posix.dirname(from), to);
  return relative.startsWith(".") ? relative : `./${relative}`;
};

/** One file of a test as it is in a copy: `home` is where the copies lie, below the app. */
function turned({ name, text, turns }, home) {
  const own = `${home}/${name}`;
  const names = {
    harness: () => spelled(own, `${home}/harness`),
    copy: ({ file }) => spelled(own, `${home}/${file.replace(/\.tsx?$/, "")}`),
    original: ({ spelled: given }) => spelled(own, path.posix.join(path.posix.dirname(name), given)),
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
    if (!isA("isDirectory", home) || !isA("isFile", path.join(home, MARKER))) return true;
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

    async measure({ toolchain, root: given, job, tests, sizes, untouched = false, onChild }) {
      const none = (code) => ({ ran: false, code, screens: [], files: [], other: 0 });
      if (!existsSync(toolchain) || (untouched && !confines())) return none("unsupported");
      const root = realpathSync(given);
      const place = placeIn(root);
      if (place === null) return none("unsupported");
      // Another run would leave its own list in the place of the one that still has to be put back.
      if (readdirSync(place).some((name) => !clean(root, place, name))) return none("failed");
      const short = job.replace(/[^a-z0-9]/gi, "").slice(0, 8);
      const mark = `\u0002fit-${short} `;
      const own = path.join(place, short);
      let aside = null;
      try {
        mkdirSync(own);
        // On the disk, as this process may be gone before the run is over. A run that is held back cannot touch what is remembered.
        writeFileSync(path.join(own, MARKER), "{}");
        if (!confines() && existsSync(lastIn(root))) copyFileSync(lastIn(root), path.join(own, KEPT));
        if (untouched) {
          aside = mkdtempSync(path.join(realpathSync(SHORT), "nsh-fit-"));
          writeFileSync(path.join(own, MARKER), JSON.stringify({ aside }));
          writeFileSync(path.join(aside, MARKER), JSON.stringify({ home: own }));
        }
        /** Puts a copy of a test in its place, for one size, and says how the toolchain is to call it. */
        const copied = ({ size, test, again }) => {
          const { width, height, text, safe, regions = null, as, names: family } = sizes[size];
          const { name, files } = tests[test];
          const home = `${TOOLS}/fit/${short}/${size}-${test}${again ? "-again" : ""}`;
          const beside = path.dirname(path.join(root, ...name.split("/")));
          const facts = { mark, size, test, width, height, text, safe, regions, as, again, names: family, beside };
          mkdirSync(path.join(root, home), { recursive: true });
          writeFileSync(path.join(root, home, "harness.ts"), HARNESS.replace("__RUN__", () => JSON.stringify(facts)));
          for (const file of files) {
            const at = path.join(root, home, ...file.name.split("/"));
            mkdirSync(path.dirname(at), { recursive: true });
            writeFileSync(at, turned(file, home));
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
        });
        /** Runs copies, some at a time, and says why it had to stop, or null. */
        const runAll = async (names) => {
          for (let from = 0; from < names.length; from += AT_ONCE) {
            const some = names.slice(from, from + AT_ONCE);
            const words = ["test", ...some, "--reporter", "json", "--jobs", String(Math.min(JOBS, some.length))];
            const [program, args] = held(toolchain, words, { root, untouched, aside });
            const result = await run(program, args, { cwd: root, env, timeoutMs: Math.max(1000, until - performance.now()), onChild, most: MOST });
            lines.push(...linesOf(result.stderr, mark));
            const report = result.timedOut || result.signal ? null : filesIn(result.stdout);
            if (report === null) {
              log.write("fit", `exit ${result.exit}\n${result.stdout.slice(0, 20_000)}\n${result.stderr.replaceAll(mark, "").slice(0, 20_000)}`);
              const outcome = outcomeOf(result);
              return NO_REPORTER.test(result.stderr) ? "unsupported" : outcome.ok ? "failed" : outcome.code;
            }
            for (const { file, tests: listed, error } of report) {
              const all = Array.isArray(listed) ? listed : [];
              const [, size, test, again] = /\/fit\/\w+\/(\d+)-(\d+)(-again)?\//.exec(`/${String(file).split(path.sep).join("/")}`) ?? [];
              if (size === undefined) continue;
              if (error) log.write("fit", `${tests[test].name}: ${String(error.message ?? error).slice(0, 2000)}`);
              const ended = all.filter((item) => item.status === "failed");
              files.push({ size: Number(size), test: Number(test), again: again !== undefined, failed: Boolean(error), tests: all.length, stopped: ended.length, ends: ended.map(reasonOf).filter(Boolean) });
            }
            if (result.stderr.length >= MOST) return "too_large";
          }
          return null;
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
        return lines.some((line) => line.cut) ? done(false, "too_large") : done(true, null);
      } finally {
        clean(root, place, short);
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
