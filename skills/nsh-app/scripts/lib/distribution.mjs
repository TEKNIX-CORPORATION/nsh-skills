import { constants, existsSync, readdirSync, realpathSync, statSync } from "node:fs";
import { cp, mkdir, rename, rm } from "node:fs/promises";
import { homedir } from "node:os";
import path from "node:path";
import { latestNumber } from "./latest-tag.mjs";
import { run } from "./run.mjs";

const EXECUTABLE = process.platform === "win32" ? "nsh.exe" : "nsh";
/** What the toolchain keeps in its own directory and no release ships. */
const NOT_SHIPPED = new Set(["nshms", "builds", "source"]);
/** A system may look a program over before it lets it run for the first time, one after the other: on a busy machine that takes long, and right after an upgrade it is always the first time. */
const ANSWER_MS = 30_000;
const MANAGERS = [
  ["/Cellar/", "homebrew"],
  ["/scoop/apps/", "scoop"],
  ["/mise/installs/", "mise"],
];

function candidates() {
  const home = homedir();
  const searched = (process.env.PATH ?? "").split(path.delimiter).filter(path.isAbsolute);
  const usual = [process.env.NSH_INSTALL_DIR && path.join(process.env.NSH_INSTALL_DIR, "bin"), path.join(home, ".nsh", "bin"), path.join(home, ".local", "bin")];
  return [...searched, ...usual.filter(Boolean)].map((dir) => path.join(dir, EXECUTABLE));
}

function managerOf(real, root) {
  const text = real.replaceAll("\\", "/");
  const managed = MANAGERS.find(([part]) => text.includes(part));
  if (managed) return managed[1];
  const whole = path.basename(path.dirname(real)) === "bin" && existsSync(path.join(root, "runtime"));
  return whole ? "official" : "source";
}

function componentsIn(root) {
  try {
    const names = readdirSync(path.join(root, "components"));
    return names.filter((name) => /^[a-z0-9-]+\.json$/.test(name)).map((name) => name.slice(0, -5)).sort();
  } catch {
    return [];
  }
}

/** `nsh 0.11.1 (9b9260c)` or `nsh 0.11.1 (9b9260c nightly 2026-01-31)`. */
export function readVersion(text) {
  const match = /^nsh (\d+\.\d+\.\d+)(?:[-+][^\s]*)? \(([0-9a-z]+)(?: (nightly) ([0-9-]+))?\)\s*$/.exec(text);
  if (!match) return null;
  const build = match[4] ? `${match[2]}-${match[4]}` : match[2];
  return { version: match[1], build, channel: match[3] ?? "stable" };
}

const ask = (executable, timeoutMs = ANSWER_MS) => run(executable, ["--version"], { timeoutMs });

/** Every program of that name that is there, in the order a shell looks for them, with what it says of itself. */
async function* programs(timeoutMs) {
  for (const candidate of candidates()) {
    let real;
    try {
      if (!statSync(candidate).isFile()) continue;
      real = realpathSync(candidate);
    } catch {
      continue;
    }
    const answer = await ask(real, timeoutMs);
    yield { candidate, real, version: answer.exit === 0 ? readVersion(answer.stdout) : null, silent: answer.timedOut || answer.missing };
  }
}

/** Whether there is none on this machine. One that did not come to answer may be one, and nothing is put in its place. */
export async function isAbsent({ timeoutMs } = {}) {
  for await (const { version, silent } of programs(timeoutMs)) if (version || silent) return false;
  return true;
}

/** The installation a shell would use, or null. Every toolchain adapter takes the kinds it knows. */
export async function findDistribution({ timeoutMs } = {}) {
  for await (const { candidate, real, version } of programs(timeoutMs)) {
    if (!version) continue;
    const root = path.dirname(path.dirname(real));
    return { path: candidate, root, ...version, manager: managerOf(real, root), components: componentsIn(root) };
  }
  return null;
}

/** The number of the newest release of the toolchain, as its makers tell it. The builds of the night are none. */
export const newestRelease = ({ within, request }) => latestNumber("longbridge/nsh", { within, request });

/** Copies of earlier builds, kept so that an app can go back to one without a download. */
export function createArchive(directory) {
  const nameOf = (name) => {
    if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(name)) throw new Error("bad archive name");
    return path.join(directory, name);
  };
  return {
    async keep(info, name) {
      const target = nameOf(name);
      const executable = path.join(target, "bin", EXECUTABLE);
      const draft = path.join(directory, `.${name}.${process.pid}`);
      try {
        await mkdir(directory, { recursive: true });
        await rm(draft, { recursive: true, force: true });
        await cp(info.root, draft, {
          recursive: true,
          verbatimSymlinks: true,
          mode: constants.COPYFILE_FICLONE,
          filter: (source) => path.dirname(source) !== info.root || !NOT_SHIPPED.has(path.basename(source)),
        });
        const answer = await ask(path.join(draft, "bin", EXECUTABLE));
        if (readVersion(answer.stdout)?.build !== info.build) throw new Error("the copy does not run");
        await rm(target, { recursive: true, force: true });
        await rename(draft, target);
        return { ok: true, path: executable };
      } catch {
        await rm(draft, { recursive: true, force: true }).catch(() => {});
        return { ok: false, code: "failed" };
      }
    },
    async discard(name) {
      await rm(nameOf(name), { recursive: true, force: true });
    },
    /** Whether it is the executable of one of these copies itself: no other file, and none that a link leads to. */
    keeps(executable) {
      try {
        const [bin, name] = [path.dirname(executable), path.basename(path.dirname(path.dirname(executable)))];
        return path.basename(bin) === "bin" && executable === path.join(nameOf(name), "bin", EXECUTABLE) && realpathSync(executable) === path.join(realpathSync(directory), name, "bin", EXECUTABLE);
      } catch {
        return false;
      }
    },
    async runs(executable) {
      return readVersion((await ask(executable)).stdout) !== null;
    },
  };
}
