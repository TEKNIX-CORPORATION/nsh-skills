import { mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { shielded } from "../../lib/confine.mjs";
import { outcomeOf, run, toolEnvironment } from "../../lib/run.mjs";
import { readJunit } from "./junit.mjs";

const MOST = 32 * 1024 * 1024;
const LIMITS = { check: 15 * 60_000, test: 30 * 60_000, build: 30 * 60_000 };
const COMMANDS = {
  check: ["check", "--format", "json"],
  test: ["test", "--reporter", "json"],
  build: ["build"],
};
const NO_TESTS = /no test files in/;
// Toolchains before 0.11 have no JSON report of a test run, only this one, in a file.
const NO_REPORTER = /unexpected argument '--reporter'/;

/** One line a person can read: no colours, no control characters. */
export const plainText = (text) =>
  String(text ?? "")
    .replace(/\u001b\[[0-9;?]*[ -/]*[@-~]/g, "")
    .replace(/[\u0000-\u001f\u007f\u2028\u2029]+/g, " ")
    .replace(/ {2,}/g, " ")
    .trim()
    .slice(0, 300);

/** The lines that say what went wrong, or else the last ones. */
function saidOf(result) {
  const lines = `${result.stderr}\n${result.stdout}`.split("\n").map(plainText).filter(Boolean);
  const telling = lines.filter((line) => /error|could not|cannot|not found|requires|unknown/i.test(line));
  return plainText((telling.length > 0 ? telling.slice(0, 3) : lines.slice(-2)).join(" · "));
}

function document(result) {
  try {
    const read = JSON.parse(result.stdout);
    return typeof read === "object" && read !== null ? read : null;
  } catch {
    return null;
  }
}

/** Paths as the app's own, whichever way a tool wrote them. */
function placeIn(root, file) {
  if (typeof file !== "string" || file === "") return null;
  const relative = path.relative(root, path.resolve(root, file)).split(path.sep).join("/");
  return relative.startsWith("..") ? null : relative;
}

/** What was said without the calls that led there, which differ from one toolchain to the next. */
const reasonOf = (failure) => String(failure?.message ?? failure ?? "").split(/\n\s*at /)[0];

/** The tests that did pass, by file and name. */
const passedIn = (root, result) =>
  document(result).files.flatMap(({ file, tests = [] }) => tests.filter((item) => item.status === "passed").map((item) => ({ file: placeIn(root, file), name: plainText(item.name) })));

const readers = {
  check(root, result) {
    const read = document(result);
    if (!Array.isArray(read?.diagnostics)) return null;
    return read.diagnostics.map((item) => ({
      rule: String(item.code ?? "error"),
      severity: item.severity === "warning" ? "warning" : "error",
      file: placeIn(root, item.file),
      line: Number.isInteger(item.line) ? item.line : null,
      text: plainText(item.message),
    }));
  },
  test(root, result) {
    const read = document(result);
    if (!Array.isArray(read?.files)) return null;
    const found = [];
    for (const { file, tests = [], error } of read.files) {
      if (error) found.push({ rule: "test_file_failed", severity: "error", file: placeIn(root, file), line: null, text: plainText(reasonOf(error)) });
      for (const item of tests.filter((entry) => entry.status === "failed")) {
        const line = item.failure?.location?.line;
        found.push({ rule: "test_failed", severity: "error", file: placeIn(root, file), line: Number.isInteger(line) ? line : null, text: plainText(`${item.name}: ${reasonOf(item.failure)}`), test: plainText(item.name) });
      }
    }
    return found;
  },
  build(root, result) {
    if (result.exit === 0) return [];
    if (!outcomeOf(result).ok && outcomeOf(result).code !== "failed") return null;
    const text = saidOf({ stdout: result.stderr, stderr: result.stdout });
    return text ? [{ rule: "build_failed", severity: "error", file: null, line: null, text }] : null;
  },
};

/** The tests of a toolchain without a JSON report, with their report put in the words of a newer one. */
async function olderTests(command) {
  const box = mkdtempSync(path.join(tmpdir(), "nsh-app-report-"));
  try {
    const file = path.join(box, "report.xml");
    const result = await command(["test", "--junit", file]);
    let files = null;
    try {
      if (statSync(file).size <= MOST) files = readJunit(readFileSync(file, "utf8"));
    } catch {
      // It wrote none: what it said instead tells why.
    }
    return { ...result, stdout: files === null ? result.stdout : JSON.stringify({ files }) };
  } finally {
    rmSync(box, { recursive: true, force: true });
  }
}

/** Runs the toolchain's own commands on an app, in place, as its developer does. */
export function createLocalChecks({ log }) {
  return {
    id: "local-checks",
    steps: () => Object.keys(COMMANDS),

    /**
     * Resolves the app's libraries anew and locks them. It runs none of their
     * code: what `NSH_PREBUILD` would build in the background is switched off.
     */
    async relock(toolchain, root, { protect } = {}) {
      const [program, args] = protect ? shielded(toolchain, ["update"], protect) : [toolchain, ["update"]];
      const result = await run(program, args, { cwd: root, env: toolEnvironment(), timeoutMs: LIMITS.check, most: MOST });
      if (result.exit === 0) return { ok: true };
      log.write("update", `exit ${result.exit}\n${result.stdout}\n${result.stderr}`);
      return { ...outcomeOf(result), said: saidOf(result) };
    },

    /**
     * `ran: false` when the step did not get as far as judging the app; `code` says why.
     * With `protect`, nothing it starts can write below that directory where the machine can see to it.
     */
    async run(toolchain, root, step, { onChild, protect } = {}) {
      const command = (words) => {
        const [program, args] = protect ? shielded(toolchain, words, protect) : [toolchain, words];
        return run(program, args, { cwd: root, env: toolEnvironment(), timeoutMs: LIMITS[step], onChild, most: MOST });
      };
      let result = await command(COMMANDS[step]);
      if (step === "test" && result.exit !== 0 && NO_REPORTER.test(result.stderr)) result = await olderTests(command);
      const ended = !result.timedOut && !result.missing && result.signal === null;
      if (ended && step === "test" && NO_TESTS.test(result.stderr)) return { ran: false, code: "no_tests", findings: [] };
      const findings = ended ? readers[step](root, result) : null;
      // It said no without naming a reason, so its word is not taken for "nothing found".
      const silent = findings !== null && result.exit !== 0 && !findings.some((item) => item.severity === "error");
      if (findings === null || silent) {
        log.write(step, `exit ${result.exit}\n${result.stdout.slice(0, 20_000)}\n${result.stderr.slice(0, 20_000)}`);
        const outcome = outcomeOf(result);
        const code = outcome.ok ? "failed" : outcome.code;
        const told = code === "failed" ? [{ rule: `${step}_refused`, severity: "error", file: null, line: null, text: saidOf(result) }] : [];
        return { ran: false, code, findings: [...(findings ?? []), ...told] };
      }
      return step === "test" ? { ran: true, code: null, findings, passed: passedIn(root, result) } : { ran: true, code: null, findings };
    },
  };
}
