import { spawn } from "node:child_process";
import { closeSync, mkdirSync, openSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

const LIMIT = 1024 * 1024;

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
  return openSync(file, "w", 0o600);
}

/**
 * Runs a command to its end and reports what happened; it never throws.
 * With `sink`, output goes to that file instead of a pipe: a command that
 * replaces files must be able to finish when the process that started it dies.
 */
export function run(command, args, { cwd, env, timeoutMs = 10_000, onChild, sink, most = LIMIT, input } = {}) {
  return new Promise((resolve) => {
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
    const collect = (key) => (chunk) => {
      if (out[key].length < most) out[key] += chunk;
    };
    child.stdout?.setEncoding("utf8").on("data", collect("stdout"));
    child.stderr?.setEncoding("utf8").on("data", collect("stderr"));
    if (child.pid && onChild) onChild(child.pid);
    // A program that ends without reading its input is judged by how it ended.
    child.stdin?.on("error", () => {});
    child.stdin?.end(input);
    const timer = setTimeout(() => {
      out.timedOut = true;
      child.kill("SIGTERM");
      setTimeout(() => child.kill("SIGKILL"), 5_000).unref();
    }, timeoutMs);
    child.on("error", (error) => {
      clearTimeout(timer);
      resolve({ ...out, missing: true, stderr: String(error) });
    });
    child.on("close", (exit, signal) => {
      clearTimeout(timer);
      if (sink) out.stdout = readSink(sink, most);
      resolve({ ...out, exit, signal });
    });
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
  if (result.exit === 0) return { ok: true };
  if (result.timedOut) return { ok: false, code: "timeout" };
  if (result.missing) return { ok: false, code: "unsupported" };
  if (result.signal) return { ok: false, code: "interrupted" };
  const text = `${result.stdout}\n${result.stderr}`;
  if (NO_COMPILER.test(text)) return { ok: false, code: "no_compiler" };
  if (DENIED.test(text)) return { ok: false, code: "denied" };
  if (OFFLINE.test(text)) return { ok: false, code: "offline" };
  return { ok: false, code: "failed" };
}
