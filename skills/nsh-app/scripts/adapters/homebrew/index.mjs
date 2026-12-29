import path from "node:path";
import { findDistribution, newestRelease } from "../../lib/distribution.mjs";
import { outcomeOf, run } from "../../lib/run.mjs";

const LONG_MS = 30 * 60 * 1000;
const ASK_MS = 15_000;

/** An installation Homebrew owns: only Homebrew may replace it. */
export function createHomebrew({ archive, log, workDir, find = findDistribution, execute = run, request = fetch }) {
  const locate = async () => {
    const found = await find();
    return found?.manager === "homebrew" ? found : null;
  };
  const call = async (command, args, onChild) => {
    const sink = path.join(workDir, `${path.basename(command)}-output.txt`);
    const result = await execute(command, args, { cwd: workDir, timeoutMs: LONG_MS, onChild, sink });
    log.write(`${path.basename(command)} ${args.join(" ")}`, `exit ${result.exit}\n${result.stdout}\n${result.stderr}`);
    return outcomeOf(result);
  };

  return {
    id: "homebrew",
    capabilities: () => ({ install: false, upgrade: true, components: true, keep: true }),
    locate,
    /** What Homebrew itself has may be behind that for a while: then an upgrade changes nothing. To ask it would mean to update all it knows, every day. */
    newest: ({ within = ASK_MS } = {}) => newestRelease({ within, request }),
    install: async () => ({ ok: false, code: "unsupported" }),
    async upgrade({ onChild }) {
      const found = await locate();
      if (!found) return { ok: false, code: "unsupported" };
      const prefix = found.root.slice(0, found.root.indexOf("/Cellar/"));
      return call(path.join(prefix, "bin", "brew"), ["upgrade", "nsh"], onChild);
    },
    async restoreComponents(names, { onChild } = {}) {
      const found = await locate();
      return found ? call(found.path, ["component", "add", ...names], onChild) : { ok: false, code: "unsupported" };
    },
    keep: archive.keep,
    discard: archive.discard,
    keeps: archive.keeps,
    runs: archive.runs,
  };
}
