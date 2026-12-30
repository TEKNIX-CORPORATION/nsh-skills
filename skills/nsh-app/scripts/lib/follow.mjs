import { spawn } from "node:child_process";

/**
 * The command is the head of a group of its own. Beside it in that group a
 * shell waits at a pipe that nobody but this process holds open. When this
 * process ends, however that comes about, the pipe closes and the shell ends
 * the whole group.
 */
const TIED = '(read -r _ <&3; kill -KILL 0) >/dev/null 2>&1 & exec "$@" 3<&-';
/** Whoever has left the group may keep the output open for so long after the command has ended. */
const DRAIN_MS = 2_000;

/**
 * Runs a command that must not outlive this process, and hands over what it
 * writes to each of its two outputs as it comes, up to `most` signs together;
 * it is ended when there are more, or when it takes too long. For systems with
 * a shell at /bin/sh.
 */
export function follow(command, args, { cwd, env, timeoutMs, most, onOutput, onErrors = onOutput }) {
  return new Promise((resolve, reject) => {
    const out = { exit: null, signal: null, timedOut: false, tooMuch: false };
    const child = spawn("/bin/sh", ["-c", TIED, "sh", command, ...args], { cwd, env, detached: true, stdio: ["ignore", "pipe", "pipe", "pipe"] });
    const tie = child.stdio[3];
    let failed = null;
    let heard = 0;
    let draining;
    const letGo = () => tie.destroy();
    const timer = setTimeout(() => ((out.timedOut = true), letGo()), timeoutMs);
    // Closed from the other side: the group has ended.
    tie.on("error", () => {});
    const given = (does) => (text) => {
      if (out.tooMuch || failed) return;
      const taken = text.slice(0, most - heard);
      heard += taken.length;
      try {
        does(taken);
      } catch (error) {
        failed = error;
      }
      out.tooMuch = taken.length < text.length;
      if (out.tooMuch || failed) letGo();
    };
    child.stdout.setEncoding("utf8").on("data", given(onOutput));
    child.stderr.setEncoding("utf8").on("data", given(onErrors));
    child.on("error", (error) => {
      clearTimeout(timer);
      letGo();
      reject(error);
    });
    child.on("exit", () => {
      clearTimeout(timer);
      letGo();
      draining = setTimeout(() => {
        child.stdout.destroy();
        child.stderr.destroy();
      }, DRAIN_MS);
    });
    child.on("close", (exit, signal) => {
      clearTimeout(draining);
      if (failed) reject(failed);
      else resolve({ ...out, exit, signal });
    });
  });
}
