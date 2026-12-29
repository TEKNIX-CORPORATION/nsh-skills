#!/usr/bin/env node
/**
 * The skill's one entry point. It prints exactly one JSON object, whatever
 * happens, and exits 0: the answer is in "status" and "code".
 */
import { pathToFileURL } from "node:url";

const VERSION = 1;
const OLDEST_NODE = 18;

let answered = false;
/** What is ticked off once the answer is out, and not when this ends before that: then it is said again. */
const told = [];

function answer(result) {
  if (answered) return;
  answered = true;
  process.stdout.write(`${JSON.stringify({ v: VERSION, ...result })}\n`, (error) => {
    if (!error) for (const { work, log } of told) attempt(work, log);
  });
}

/** Where this has to be allowed to write, when it is not: the agent's sandbox may keep it from there. */
function place(result, folder) {
  const refused = [result.code, result.update?.code, result.guides?.code].includes("state_unwritable");
  return refused ? { ...result, state_folder: folder } : result;
}

function attempt(work, log) {
  try {
    work();
  } catch (error) {
    log.write("told", String(error?.stack ?? error));
  }
}

/** Leaves the answer to another version of this skill, which is run as if it had been called itself. False when that cannot be. */
async function handedTo(entry, log) {
  try {
    await import(pathToFileURL(entry).href);
    return true;
  } catch (error) {
    log.write("editions", String(error?.stack ?? error));
    return false;
  }
}

function options(words) {
  const named = {};
  for (let i = 0; i < words.length; i += 1) {
    if (!words[i].startsWith("--")) return null;
    const name = words[i].slice(2);
    if (["force", "no-update", "give-up", "undo", "settled", "remove"].includes(name)) named[name] = true;
    else if (["target", "intent", "kind", "job", "app", "needs", "take", "forget", "look", "prefer", "phase", "only", "turn", "lease", "rule"].includes(name) && i + 1 < words.length) named[name] = words[(i += 1)];
    else return null;
  }
  return named;
}

async function main() {
  if (Number(process.versions.node.split(".")[0]) < OLDEST_NODE) {
    answer({ status: "failed", code: "node_too_old" });
    return;
  }
  const [command, ...words] = process.argv.slice(2);
  const given = options(words);
  if (!given) {
    answer({ status: "failed", code: "bad_request" });
    return;
  }
  const { compose } = await import("./composition.mjs");
  const composed = compose();
  const deps = { ...composed, whenTold: (work) => told.push({ work, log: composed.log }) };
  const say = (result) => answer({ ...place(result, deps.stateFolder), log: deps.log.path() });
  try {
    if (command === "start") {
      if (given["no-update"] && (given.force || given.intent === "update")) {
        answer({ status: "failed", code: "bad_request" });
        return;
      }
      const { start } = await import("./core/start.mjs");
      const request = { target: given.target ?? process.cwd(), intent: given.intent, force: given.force ?? false, still: given["no-update"] ?? false, job: deps.newJob() };
      const result = await start({ ...deps, discovery: deps.discovery() }, request);
      say(result);
    } else if (command === "catalog") {
      const asked = ["needs", "take", "forget"].filter((name) => given[name] !== undefined);
      const names = (given[asked[0]] ?? "").split(",").map((name) => name.trim()).filter(Boolean);
      const wrong = asked.length > 1 || (names.length === 0 && asked[0] !== undefined && asked[0] !== "needs") || names.length > 60 || names.some((name) => !/^[A-Za-z][A-Za-z0-9 _-]{0,40}$/.test(name));
      const oddLook = given.look !== undefined && !/^[a-z0-9][a-z0-9-]{0,39}$/.test(given.look);
      const oddLibrary = given.prefer !== undefined && (!/^[A-Za-z0-9-]{1,39}\/[A-Za-z0-9._-]{1,100}$/.test(given.prefer) || ["take", "forget"].includes(asked[0]));
      if (wrong || oddLook || oddLibrary) {
        answer({ status: "failed", code: "bad_request" });
        return;
      }
      const all = { ...deps, ...deps.discovery() };
      const request = { target: given.target ?? process.cwd(), look: given.look ?? null, job: deps.newJob() };
      const result = {
        needs: async () => (await import("./core/catalog.mjs")).catalog(all, { ...request, needs: names, prefer: given.prefer ?? null }),
        take: async () => (await import("./core/take.mjs")).takeOwn(all, { ...request, names }),
        forget: async () => (await import("./core/components.mjs")).forgetOwn(all, { ...request, names }),
      }[asked[0] ?? "needs"];
      say(await result());
    } else if (command === "kit") {
      const { addKit } = await import("./core/kit.mjs");
      say(await addKit({ ...deps, ...deps.discovery() }, { target: given.target ?? process.cwd() }));
    } else if (command === "audit") {
      const { look } = await import("./core/look.mjs");
      say(await look({ ...deps, ...deps.checking() }, { target: given.target ?? process.cwd(), rule: given.rule ?? null }));
    } else if (command === "fit") {
      const { lookAtSizes } = await import("./core/verify.mjs");
      say(await lookAtSizes({ ...deps, ...deps.checking() }, { target: given.target ?? process.cwd(), job: deps.newJob() }));
    } else if (command === "reminders") {
      const { reminders } = await import("./core/wiring.mjs");
      say(await reminders(deps, { target: given.target ?? process.cwd(), remove: given.remove ?? false, job: deps.newJob() }));
    } else if (command === "verify") {
      const { verify } = await import("./core/verify.mjs");
      if (given.lease !== undefined && !/^[a-z0-9-]{1,64}$/.test(given.lease)) {
        answer({ status: "failed", code: "bad_request" });
        return;
      }
      const request = { target: given.target ?? process.cwd(), phase: given.phase, only: given.only ?? null, lease: given.lease ?? null, job: deps.newJob() };
      const { begunWith } = await import("./core/editions.mjs");
      const checking = { ...deps, ...deps.checking() };
      const other = await begunWith(checking, request);
      if (other !== null && (await handedTo(other, deps.log))) return;
      say(await verify(checking, request));
    } else if (command === "repair") {
      const asked = ["give-up", "undo", "settled"].filter((name) => given[name]);
      if (asked.length > 1 || (given.turn !== undefined && !/^[a-z0-9-]{1,64}$/.test(given.turn))) {
        answer({ status: "failed", code: "bad_request" });
        return;
      }
      const { repair } = await import("./core/ask.mjs");
      const request = { target: given.target ?? process.cwd(), action: (asked[0] ?? "work").replace("-", "_"), turn: given.turn ?? null, force: given.force ?? false, job: deps.newJob() };
      say(await repair(deps, request));
    } else if (command === "worker" && given.kind === "repair" && given.job && given.app) {
      const { runRepair } = await import("./core/repair.mjs");
      answer({ status: "ok", ...(await runRepair({ ...deps, ...deps.repairing() }, { job: given.job, app: given.app })) });
    } else if (command === "worker" && given.kind === "verify" && given.job && given.app) {
      const { askedBy } = await import("./core/editions.mjs");
      const { runVerify } = await import("./core/verify.mjs");
      const checking = { ...deps, ...deps.checking() };
      const other = await askedBy(checking, given);
      if (other !== null && (await handedTo(other, deps.log))) return;
      answer({ status: "ok", ...(await runVerify(checking, { job: given.job, app: given.app })) });
    } else if (command === "worker" && given.kind === "discovery" && given.job) {
      const { runDiscovery } = await import("./core/discovery.mjs");
      const result = await runDiscovery({ ...deps, ...deps.discovery() }, { job: given.job, force: given.force ?? false });
      answer({ status: "ok", ...result });
    } else if (command === "worker" && given.kind === "update" && given.job) {
      const { runUpdate } = await import("./core/update.mjs");
      const result = await runUpdate(deps, { job: given.job, force: given.force ?? false });
      answer({ status: "ok", ...result });
    } else {
      answer({ status: "failed", code: "bad_request" });
    }
  } catch (error) {
    deps.log.write(String(command), String(error?.stack ?? error));
    // This answer says nothing of it.
    told.length = 0;
    answer({ status: "failed", code: "internal_error", log: deps.log.path() });
  }
}

main().catch(() => answer({ status: "failed", code: "internal_error" }));
