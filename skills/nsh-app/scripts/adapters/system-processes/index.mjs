import { execFileSync, spawn } from "node:child_process";
import { mkdirSync } from "node:fs";

/** When the process began, so that a reused number is not mistaken for the old process. */
function startedAt(pid) {
  if (process.platform === "win32") return null;
  try {
    const env = { ...process.env, LC_ALL: "C" };
    const text = execFileSync("ps", ["-o", "lstart=", "-p", String(pid)], { encoding: "utf8", env, stdio: ["ignore", "pipe", "ignore"] });
    return text.trim() || null;
  } catch {
    return null;
  }
}

export function createSystemProcesses({ entry, workDir }) {
  let self = null;
  return {
    self() {
      self ??= { pid: process.pid, started: startedAt(process.pid) };
      return self;
    },
    look(pid) {
      try {
        process.kill(pid, 0);
      } catch (error) {
        if (error.code !== "EPERM") return { running: false, started: null };
      }
      return { running: true, started: startedAt(pid) };
    },
    launch(kind, { job, force, app }) {
      mkdirSync(workDir, { recursive: true });
      const args = [entry, "worker", "--kind", kind, "--job", job];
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
