import { spawn, spawnSync } from "node:child_process";
import { closeSync, mkdirSync, openSync, readFileSync, rmSync, statSync } from "node:fs";
import path from "node:path";

const LIMIT = 1024 * 1024;
/** So long a command that was told to end may take over it. */
const GRACE_MS = 5_000;
/** What a command started may keep its output open once it has ended itself. That is over after so long without a word, and after so long in any case. */
const QUIET_MS = 1_000;
const DRAIN_MS = 5_000;

/** Variables that move where the toolchain reads, writes or which tools it calls. */
const REDIRECTS = ["NSH_TSC", "NSH_CACHE", "NSH_HOME", "NSH_VERSION", "NSH_CHANNEL", "NSH_VERBOSE", "CARGO_TARGET_DIR"];

export function toolEnvironment(extra = {}) {
  const env = { ...process.env };
  for (const name of REDIRECTS) delete env[name];
  return { ...env, NO_COLOR: "1", NSH_PREBUILD: "0", ...extra };
}

function openSink(file) {
  if (!file) return null;
  mkdirSync(path.dirname(file), { recursive: true });
  // Never through a link that somebody has laid there.
  rmSync(file, { force: true });
  return openSync(file, "wx", 0o600);
}

/** What runs here: who started it, and when, as a number is given again once its process has ended. */
function running() {
  const { stdout } = spawnSync("ps", ["-A", "-o", "pid=,ppid=,lstart="], { encoding: "utf8", maxBuffer: 16 * LIMIT });
  const lines = (stdout ?? "").matchAll(/^\s*(\d+)\s+(\d+)\s+(.*?)\s*$/gm);
  return new Map([...lines].map(([, pid, above, since]) => [Number(pid), { above: Number(above), since }]));
}

/** Tells a command and all that it started to end, and gives back what ends those that have not. */
export function endTree(root) {
  if (process.platform === "win32") {
    spawnSync("taskkill", ["/pid", String(root), "/T", "/F"], { stdio: "ignore", windowsHide: true });
    return () => {};
  }
  const before = running();
  const all = [root];
  for (const one of all) for (const [pid, { above }] of before) if (above === one && !all.includes(pid)) all.push(pid);
  const send = (signal, to) => {
    for (const pid of to) {
      try {
        process.kill(pid, signal);
      } catch {
        // It has ended.
      }
    }
  };
  send("SIGTERM", all);
  return () => {
    const now = running();
    send("SIGKILL", all.filter((pid) => now.has(pid) && now.get(pid).since === before.get(pid)?.since));
  };
}

/**
 * Runs a command to its end and reports what happened. It throws only what
 * `onChild` has thrown, and then not before the command has ended.
 * With `sink`, output goes to that file instead of a pipe: a command that
 * replaces files must be able to finish when the process that started it dies.
 */
export function run(command, args, { cwd, env, timeoutMs = 10_000, onChild, sink, most = LIMIT, input } = {}) {
  return new Promise((resolve, reject) => {
    const out = { exit: null, signal: null, timedOut: false, missing: false, stdout: "", stderr: "" };
    let child;
    let file = null;
    try {
      file = openSink(sink);
      const output = file ?? "pipe";
      if (cwd) mkdirSync(cwd, { recursive: true });
      child = spawn(command, args, { cwd, env: env ?? toolEnvironment(), stdio: [input === undefined ? "ignore" : "pipe", output, output], windowsHide: true });
    } catch (error) {
      resolve({ ...out, missing: true, stderr: String(error) });
      return;
    } finally {
      if (file !== null) closeSync(file);
    }
    let heard = performance.now();
    const collect = (key) => (chunk) => {
      heard = performance.now();
      if (out[key].length < most) out[key] += chunk;
    };
    child.stdout?.setEncoding("utf8").on("data", collect("stdout"));
    child.stderr?.setEncoding("utf8").on("data", collect("stderr"));
    // A program that ends without reading its input is judged by how it ended.
    child.stdin?.on("error", () => {});
    child.stdin?.end(input);
    let waiting;
    let last;
    let finish = () => {};
    let refused = null;
    const end = () => {
      finish = endTree(child.pid);
      last = setTimeout(() => {
        finish();
        // Where nobody could say what runs here, the command itself is known all the same.
        if (child.exitCode === null && child.signalCode === null) child.kill("SIGKILL");
      }, GRACE_MS);
    };
    const timer = setTimeout(() => {
      out.timedOut = true;
      end();
    }, timeoutMs);
    child.on("exit", () => {
      // It has ended in time, or was told to. Its number may be another's from here on.
      clearTimeout(timer);
      const ended = performance.now();
      heard = ended;
      waiting = setInterval(() => {
        if (performance.now() - heard < QUIET_MS && performance.now() - ended < DRAIN_MS) return;
        child.stdout?.destroy();
        child.stderr?.destroy();
      }, QUIET_MS / 4);
    });
    child.on("error", (error) => {
      clearTimeout(timer);
      resolve({ ...out, missing: true, stderr: String(error) });
    });
    child.on("close", (exit, signal) => {
      clearTimeout(timer);
      clearTimeout(last);
      clearInterval(waiting);
      finish();
      if (refused) return reject(refused.error);
      if (sink) out.stdout = readSink(sink, most);
      resolve({ ...out, exit, signal });
    });
    try {
      if (child.pid) onChild?.(child.pid);
    } catch (error) {
      // Nobody can say any more that it runs: it must not go on unseen.
      refused = { error };
      clearTimeout(timer);
      end();
    }
  });
}

function readSink(file, most) {
  try {
    return statSync(file).size > most ? "" : readFileSync(file, "utf8");
  } catch {
    return "";
  }
}

// Whole phrases: an error about the app's own `src/network.ts` is not the network's.
const OFFLINE = new RegExp(
  [
    "could(?:n't| not) resolve (?:host|proxy)",
    "failed to look ?up address",
    "\\bdns error",
    "network (?:is )?(?:unreachable|down|failure|error)",
    "no route to host",
    "(?:could(?:n't| not)|failed to|unable to) connect",
    "connection (?:was )?(?:refused|reset|closed|aborted|timed out)",
    "timed out",
    "error sending request",
    "unable to access 'https?:",
    "\\b(?:tls|ssl)\\b.{0,40}\\b(?:handshake|error|failed)",
    "certificate (?:problem|verif|has expired|is not trusted)",
  ].join("|"),
  "i",
);
const DENIED = /permission denied|cannot write|read-only|operation not permitted|access is denied/i;

const NO_COMPILER = /running (cargo|rustc)\b.*(no such file|not found)|(cargo|rustc|cc|clang): (command )?not found|linker .+ not found|rustup\.rs|xcrun: error|xcode-select/i;

/** A command's result in the core's words. The text itself goes to the log only. */
export function outcomeOf(result) {
  if (result.timedOut) return { ok: false, code: "timeout" };
  if (result.exit === 0) return { ok: true };
  if (result.missing) return { ok: false, code: DENIED.test(result.stderr) ? "denied" : "unsupported" };
  if (result.signal) return { ok: false, code: "interrupted" };
  const text = `${result.stdout}\n${result.stderr}`;
  if (NO_COMPILER.test(text)) return { ok: false, code: "no_compiler" };
  if (DENIED.test(text)) return { ok: false, code: "denied" };
  if (OFFLINE.test(text)) return { ok: false, code: "offline" };
  return { ok: false, code: "failed" };
}
