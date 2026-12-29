#!/usr/bin/env node
/**
 * What an agent runs when it is about to stop: `hook.mjs <agent> [app]`, with
 * the agent's own account of it on the standard input. It prints what that
 * agent takes for "go on", or nothing, and exits 0 whatever happens: nobody is
 * held up because something here does not work.
 */
const TOGETHER_MS = 10_000;
const MOST_BYTES = 4 * 1024 * 1024;

const [, , id, root = null] = process.argv;
const leave = () => process.exit(0);
process.on("uncaughtException", leave);
process.on("unhandledRejection", leave);
setTimeout(leave, TOGETHER_MS);

async function given() {
  const chunks = [];
  let size = 0;
  for await (const chunk of process.stdin) {
    if ((size += chunk.length) > MOST_BYTES) return null;
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}

async function answer() {
  const input = await given();
  if (input === null) return null;
  const { composeHook } = await import("./hook-composition.mjs");
  const { remind } = await import("./core/reminders.mjs");
  const deps = composeHook();
  return remind(deps, { id, input, root }).catch((error) => {
    deps.log.write("hook", String(error?.stack ?? error));
    return null;
  });
}

process.stdout.write((await answer().catch(() => null)) ?? "", leave);
