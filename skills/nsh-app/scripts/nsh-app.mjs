#!/usr/bin/env node
/**
 * The skill's one entry point. It prints exactly one JSON object, whatever
 * happens, and exits 0: the answer is in "status" and "code". What is done
 * for it is done by the version of the skill that is chosen here.
 */
const OLDEST_NODE = 18;
/** Whoever runs this may end it after two minutes. */
const LATEST_MS = 115_000;

const failed = (code) => ({ answer: { v: 1, status: "failed", code }, told: [] });
let answered = false;

function print({ answer, told }, { log = null, over = false } = {}) {
  if (answered) return;
  answered = true;
  process.stdout.write(`${JSON.stringify(answer)}\n`, async (error) => {
    // What is ticked off once the answer is out, and not when this ends before that: then it is said again.
    for (const work of error || over ? [] : told) {
      try {
        await work();
      } catch (trouble) {
        log?.write("told", String(trouble?.stack ?? trouble));
      }
    }
    if (over) process.exit(0);
  });
}

async function main() {
  if (Number(process.versions.node.split(".")[0]) < OLDEST_NODE) return print(failed("node_too_old"));
  const { composeShell } = await import("./shell-composition.mjs");
  const { serve } = await import("./core/shell.mjs");
  const deps = composeShell();
  return print(await serve(deps, process.argv.slice(2)), { log: deps.log });
}

// A version that never comes back, with something still under way or with nothing.
setTimeout(() => print(failed("internal_error"), { over: true }), LATEST_MS).unref();
process.on("beforeExit", () => print(failed("internal_error")));
main().catch(() => print(failed("internal_error")));
