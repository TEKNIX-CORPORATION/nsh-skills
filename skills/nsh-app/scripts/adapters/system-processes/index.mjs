import { execFileSync, spawn } from "node:child_process";
import { mkdirSync, readFileSync } from "node:fs";

/**
 * When the process began, so that a reused number is not mistaken for the old
 * process, and whether it is over already: it keeps its number until whoever
 * started it has asked how it ended. Every session has to be told the same of
 * the same process, wherever and however it was begun itself.
 */
function seenBySystem(pid, proc) {
  const unknown = { ended: false, started: null };
  if (process.platform === "win32") return unknown;
  try {
    // Linux counts from when it was switched on, and `ps` makes a time of day of it, which moves when the clock is set.
    const text = readFileSync(`${proc}/${pid}/stat`, "utf8");
    const facts = text.slice(text.lastIndexOf(")") + 2).split(" ");
    if (/^\d+$/.test(facts[19])) return { ended: facts[0] === "Z", started: facts[19] };
  } catch {
    // Another system, which has `ps`.
  }
  try {
    const env = { ...process.env, LC_ALL: "C", TZ: "UTC", PATH: ["/bin", "/usr/bin", process.env.PATH].filter(Boolean).join(":") };
    const text = execFileSync("ps", ["-o", "stat=", "-o", "lstart=", "-p", String(pid)], { encoding: "utf8", env, stdio: ["ignore", "pipe", "ignore"] });
    const [, state, started] = /^\s*(\S+)\s+(\S.*?)\s*$/.exec(text) ?? [];
    return started ? { ended: state.startsWith("Z"), started } : unknown;
  } catch {
    return unknown;
  }
}

/** `words` go to every job after its own. */
export function createSystemProcesses({ entry, words = [], workDir, proc = "/proc" }) {
  let self = null;
  return {
    self() {
      self ??= { pid: process.pid, started: seenBySystem(process.pid, proc).started };
      return self;
    },
    look(pid) {
      try {
        process.kill(pid, 0);
      } catch (error) {
        if (error.code !== "EPERM") return { running: false, started: null };
      }
      const { ended, started } = seenBySystem(pid, proc);
      return ended ? { running: false, started: null } : { running: true, started };
    },
    launch(kind, { job, force, app }) {
      mkdirSync(workDir, { recursive: true });
      const args = [entry, "--kind", kind, "--job", job, ...words];
      if (force) args.push("--force");
      if (app) args.push("--app", app);
      const child = spawn(process.execPath, args, { cwd: workDir, detached: true, stdio: "ignore", windowsHide: true });
      let failed = false;
      child.on("error", () => {
        failed = true;
      });
      child.unref();
      return { running: () => !failed && child.exitCode === null && child.signalCode === null };
    },
  };
}
