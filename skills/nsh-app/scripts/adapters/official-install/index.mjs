import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { findDistribution, isAbsent, newestRelease } from "../../lib/distribution.mjs";
import { outcomeOf, run, toolEnvironment } from "../../lib/run.mjs";

const INSTALLER = "https://nsh.dev/install.sh";
const LONG_MS = 30 * 60 * 1000;
const ASK_MS = 15_000;

/** An installation made by Native Shell's own installer: it upgrades itself. */
export function createOfficialInstall({ archive, log, workDir, find = findDistribution, absent = isAbsent, download = fetch, request = fetch }) {
  const locate = async () => {
    const found = await find();
    return found?.manager === "official" ? found : null;
  };
  const call = async (args, onChild) => {
    const found = await locate();
    if (!found) return { ok: false, code: "unsupported" };
    // Away from the user's app: an upgrade started inside one would build it.
    const sink = path.join(workDir, `${args[0]}-output.txt`);
    const result = await run(found.path, args, { cwd: workDir, timeoutMs: LONG_MS, onChild, sink });
    log.write(`nsh ${args.join(" ")}`, `exit ${result.exit}\n${result.stdout}\n${result.stderr}`);
    return outcomeOf(result);
  };

  return {
    id: "official-install",
    capabilities: () => ({ install: process.platform !== "win32", upgrade: true, components: true, keep: true }),
    locate,
    upgrade: ({ channel, onChild }) => call(["upgrade", channel === "nightly" ? "nightly" : "stable"], onChild),
    restoreComponents: (names, { onChild } = {}) => call(["component", "add", ...names], onChild),
    keep: archive.keep,
    discard: archive.discard,
    keeps: archive.keeps,
    runs: archive.runs,

    newest: ({ within = ASK_MS } = {}) => newestRelease({ within, request }),

    async install({ version, onChild } = {}) {
      // It was not found a moment ago, which a busy machine may be the reason for.
      if (!(await absent())) return { ok: false, code: "timeout" };
      const directory = await mkdtemp(path.join(tmpdir(), "nsh-install-"));
      try {
        const response = await download(INSTALLER, { signal: AbortSignal.timeout(30_000) });
        if (!response.ok || !response.url.startsWith("https://")) return { ok: false, code: "failed" };
        const script = path.join(directory, "install.sh");
        await writeFile(script, await response.text());
        // A version of the person's own choice, left over in some shell, is taken out everywhere; this one is meant.
        const env = toolEnvironment(version === undefined ? {} : { NSH_VERSION: `v${version}` });
        const result = await run("sh", [script], { cwd: directory, env, timeoutMs: LONG_MS, onChild });
        log.write("install", `exit ${result.exit}\n${result.stdout}\n${result.stderr}`);
        return outcomeOf(result);
      } catch (error) {
        log.write("install", String(error));
        return { ok: false, code: "offline" };
      } finally {
        await rm(directory, { recursive: true, force: true });
      }
    },
  };
}
