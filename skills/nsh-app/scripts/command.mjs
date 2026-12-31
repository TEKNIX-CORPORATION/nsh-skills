/**
 * What this version of the skill does with the words an agent has given.
 * core/shell.mjs says what `run` is asked and what it gives, for good. Nothing
 * here prints.
 */
import { readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { compose } from "./composition.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));

/** Where this has to be allowed to write, when it is not: the agent's sandbox may keep it from there. */
function place(result, folder) {
  const refused = [result.code, result.update?.code, result.guides?.code].includes("state_unwritable");
  return refused ? { ...result, state_folder: folder } : result;
}

export function options(words) {
  const named = {};
  for (let i = 0; i < words.length; i += 1) {
    if (!words[i].startsWith("--")) return null;
    const name = words[i].slice(2);
    if (["force", "no-update", "give-up", "undo", "settled", "remove"].includes(name)) named[name] = true;
    else if (["target", "intent", "needs", "take", "forget", "look", "prefer", "phase", "only", "turn", "lease", "rule", "folder", "to", "said", "theme", "without", "measured"].includes(name) && i + 1 < words.length) named[name] = words[(i += 1)];
    else return null;
  }
  return named;
}

const WRONG = { status: "failed", code: "bad_request" };
const isMark = (text) => text === undefined || /^[a-z0-9-]{1,64}$/.test(text);

/** Each gives an answer, or `{ handed }`: another version, by which this work was begun. */
const COMMANDS = {
  async start(deps, given, { until }) {
    if (given["no-update"] && (given.force || given.intent === "update")) return WRONG;
    const { start } = await import("./core/start.mjs");
    return start({ ...deps, discovery: deps.discovery() }, { target: given.target, intent: given.intent, force: given.force ?? false, still: given["no-update"] ?? false, job: deps.newJob(), until });
  },

  async catalog(deps, given) {
    const asked = ["needs", "take", "forget"].filter((name) => given[name] !== undefined);
    const names = (given[asked[0]] ?? "").split(",").map((name) => name.trim()).filter(Boolean);
    const wrong = asked.length > 1 || (names.length === 0 && asked[0] !== undefined && asked[0] !== "needs") || names.length > 60 || names.some((name) => !/^[A-Za-z][A-Za-z0-9 _-]{0,40}$/.test(name));
    const oddLook = given.look !== undefined && !/^[a-z0-9][a-z0-9-]{0,39}$/.test(given.look);
    const oddLibrary = given.prefer !== undefined && (!/^[A-Za-z0-9-]{1,39}\/[A-Za-z0-9._-]{1,100}$/.test(given.prefer) || ["take", "forget"].includes(asked[0]));
    if (wrong || oddLook || oddLibrary) return WRONG;
    const all = { ...deps, ...deps.discovery() };
    const request = { target: given.target, look: given.look ?? null, job: deps.newJob() };
    const ways = {
      needs: async () => (await import("./core/catalog.mjs")).catalog(all, { ...request, needs: names, prefer: given.prefer ?? null }),
      take: async () => (await import("./core/take.mjs")).takeOwn(all, { ...request, names }),
      forget: async () => (await import("./core/components.mjs")).forgetOwn(all, { ...request, names }),
    };
    return ways[asked[0] ?? "needs"]();
  },

  async kit(deps, given) {
    const { addKit } = await import("./core/kit.mjs");
    return addKit({ ...deps, ...deps.discovery() }, { target: given.target });
  },

  async audit(deps, given) {
    const { look } = await import("./core/look.mjs");
    return look({ ...deps, ...deps.checking() }, { target: given.target, rule: given.rule ?? null });
  },

  async fit(deps, given) {
    const { lookAtSizes } = await import("./core/verify.mjs");
    return lookAtSizes({ ...deps, ...deps.checking() }, { target: given.target, job: deps.newJob() });
  },

  async stage(deps, given) {
    const { stage } = await import("./core/stage.mjs");
    const without = given.without === undefined ? null : given.without.split(",").map((name) => name.trim());
    return stage({ ...deps, ...deps.checking() }, { target: given.target, to: given.to, said: given.said ?? null, theme: given.theme ?? null, without, measured: given.measured ?? null, job: deps.newJob() });
  },

  async search(deps, given) {
    const { search } = await import("./core/search.mjs");
    return search({ ...deps, ...deps.publishing() }, { target: given.target, folder: given.folder ? path.resolve(given.folder) : null, job: deps.newJob() });
  },

  async reminders(deps, given) {
    const { reminders } = await import("./core/wiring.mjs");
    return reminders(deps, { target: given.target, remove: given.remove ?? false, job: deps.newJob() });
  },

  async verify(deps, given) {
    if (!isMark(given.lease)) return WRONG;
    const { verify } = await import("./core/verify.mjs");
    const { begunWith } = await import("./core/editions.mjs");
    const request = { target: given.target, phase: given.phase, only: given.only ?? null, lease: given.lease ?? null, job: deps.newJob() };
    const handed = await begunWith(deps, request);
    return handed ? { handed } : verify({ ...deps, ...deps.checking() }, request);
  },

  async repair(deps, given) {
    const asked = ["give-up", "undo", "settled"].filter((name) => given[name]);
    if (asked.length > 1 || !isMark(given.turn)) return WRONG;
    const { repair } = await import("./core/ask.mjs");
    return repair(deps, { target: given.target, action: (asked[0] ?? "work").replace("-", "_"), turn: given.turn ?? null, force: given.force ?? false, job: deps.newJob() });
  },
};

/** Whether all of this version can be read by the Node that is here, before anybody relies on it. */
async function selftest() {
  const parts = readdirSync(HERE, { withFileTypes: true }).filter((entry) => entry.isDirectory()).map(({ name }) => name);
  for (const waiting = parts; waiting.length > 0; ) {
    const at = waiting.pop();
    for (const entry of readdirSync(path.join(HERE, at), { withFileTypes: true })) {
      if (entry.isDirectory()) waiting.push(`${at}/${entry.name}`);
      else if (entry.name.endsWith(".mjs")) await import(`./${at}/${entry.name}`);
    }
  }
  const deps = compose({ home: path.dirname(HERE) });
  for (const part of [deps.discovery, deps.checking, deps.repairing, deps.publishing]) part();
  return { status: "ok", code: "works" };
}

export async function run({ words: [command, ...words], home, until, skill, open }) {
  if (command === "selftest") return { answer: await selftest(), told: [], keep: [] };
  const given = options(words);
  if (!given || !Object.hasOwn(COMMANDS, command ?? "")) return { answer: WRONG, told: [], keep: [] };
  const all = [command, ...words];
  const told = [];
  const elsewhere = async (name) => {
    const other = await open(name);
    return other && (() => other(all));
  };
  const deps = compose({ home, edition: skill.version, open: elsewhere });
  const { needed } = await import("./core/editions.mjs");
  const whenTold = (work) =>
    told.push(async () => {
      try {
        await work();
      } catch (error) {
        deps.log.write("told", String(error?.stack ?? error));
      }
    });
  try {
    const result = await COMMANDS[command]({ ...deps, whenTold }, { target: process.cwd(), ...given }, { until });
    if (result.handed) return await result.handed();
    const keep = command === "start" ? needed(deps) : [];
    return { answer: result === WRONG ? WRONG : { ...place(result, deps.stateFolder), log: deps.log.path() }, told, keep };
  } catch (error) {
    deps.log.write(command, String(error?.stack ?? error));
    // This answer says nothing of what there was to tell.
    return { answer: { status: "failed", code: "internal_error", log: deps.log.path() }, told: [], keep: [] };
  }
}
