import { constants, existsSync, readdirSync, realpathSync, statSync } from "node:fs";
import { cp, mkdir, rename, rm } from "node:fs/promises";
import { homedir } from "node:os";
import path from "node:path";
import { run } from "./run.mjs";

const EXECUTABLE = process.platform === "win32" ? "nsh.exe" : "nsh";
/** What the toolchain keeps in its own directory and no release ships. */
const NOT_SHIPPED = new Set(["nshms", "builds", "source"]);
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

/** The installation a shell would use, or null. Every toolchain adapter takes the kinds it knows. */
export async function findDistribution() {
  for (const candidate of candidates()) {
    let real;
    try {
      if (!statSync(candidate).isFile()) continue;
      real = realpathSync(candidate);
    } catch {
      continue;
    }
    const answer = await run(real, ["--version"]);
    const version = answer.exit === 0 ? readVersion(answer.stdout) : null;
    if (!version) continue;
    const root = path.dirname(path.dirname(real));
    return { path: candidate, root, ...version, manager: managerOf(real, root), components: componentsIn(root) };
  }
  return null;
}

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
        const answer = await run(path.join(draft, "bin", EXECUTABLE), ["--version"]);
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
    async runs(executable) {
      return readVersion((await run(executable, ["--version"])).stdout) !== null;
    },
  };
}
