import { createHash, randomUUID } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createAntigravity } from "./adapters/antigravity/index.mjs";
import { createAstGrep } from "./adapters/ast-grep/index.mjs";
import { createClaudeCode } from "./adapters/claude-code/index.mjs";
import { createCodex } from "./adapters/codex/index.mjs";
import { createCursor } from "./adapters/cursor/index.mjs";
import { createFileLog } from "./adapters/file-log/index.mjs";
import { createGeminiCli } from "./adapters/gemini-cli/index.mjs";
import { createGithub } from "./adapters/github/index.mjs";
import { createGrokBuild } from "./adapters/grok-build/index.mjs";
import { createHomebrew } from "./adapters/homebrew/index.mjs";
import { createLocalApp } from "./adapters/local-app/index.mjs";
import { createJscpd } from "./adapters/jscpd/index.mjs";
import { createLocalChecks } from "./adapters/local-checks/index.mjs";
import { createLocalFit } from "./adapters/local-fit/index.mjs";
import { createLocalBox } from "./adapters/local-box/index.mjs";
import { createLocalWorkspace } from "./adapters/local-workspace/index.mjs";
import { createNshSite } from "./adapters/nsh-site/index.mjs";
import { createLocalShelf } from "./adapters/local-shelf/index.mjs";
import { createLocalProbe } from "./adapters/local-probe/index.mjs";
import { createOfficialInstall } from "./adapters/official-install/index.mjs";
import { createReportOnly } from "./adapters/report-only/index.mjs";
import { createStateFiles } from "./adapters/state-files/index.mjs";
import { createSystemClock } from "./adapters/system-clock/index.mjs";
import { createSystemProcesses } from "./adapters/system-processes/index.mjs";
import { createLeases } from "./core/leases.mjs";
import { createLock } from "./core/lock.mjs";
import { createArchive } from "./lib/distribution.mjs";

/** The place the person has set. One that is not the same from every folder and drive is none, as assets/hook/nsh-app.mjs and lib/agent-hooks.mjs have it, too. */
function ownPlace() {
  const at = process.env.NSH_SKILLS_STATE;
  return at && path.isAbsolute(at) && (process.platform !== "win32" || path.parse(at).root.length > 1) ? at : null;
}

function stateDirectory() {
  const own = ownPlace();
  if (own) return own;
  if (process.platform === "win32") {
    return path.join(process.env.LOCALAPPDATA ?? path.join(homedir(), "AppData", "Local"), "nsh-skills");
  }
  const base = process.env.XDG_STATE_HOME;
  return path.join(base && path.isAbsolute(base) ? base : path.join(homedir(), ".local", "state"), "nsh-skills");
}

/** What the person's apps have written themselves is no state that may be thrown away. */
function dataDirectory() {
  if (ownPlace()) return stateDirectory();
  if (process.platform === "win32") return path.join(process.env.APPDATA ?? path.join(homedir(), "AppData", "Roaming"), "nsh-skills");
  const base = process.env.XDG_DATA_HOME;
  return path.join(base && path.isAbsolute(base) ? base : path.join(homedir(), ".local", "share"), "nsh-skills");
}

const ASSETS = new URL("../assets/ui/", import.meta.url);
const data = (name) => JSON.parse(readFileSync(new URL(`../data/${name}.json`, import.meta.url), "utf8"));

/** Everything this skill runs and decides with, by name. What a system puts beside it, such as `.DS_Store`, is no part of it. */
function ownFiles() {
  const home = fileURLToPath(new URL("..", import.meta.url));
  const files = new Map();
  for (const waiting = ["assets", "data", "scripts"]; waiting.length > 0; ) {
    const at = waiting.pop();
    for (const entry of readdirSync(path.join(home, at), { withFileTypes: true })) {
      const name = `${at}/${entry.name}`;
      if (entry.name.startsWith(".")) continue;
      if (entry.isDirectory()) waiting.push(name);
      else files.set(name, readFileSync(path.join(home, name)));
    }
  }
  return new Map([...files].sort(([one], [other]) => (one < other ? -1 : 1)));
}

/** Which version of this skill that is. */
function editionOf(files) {
  const hash = createHash("sha256");
  for (const [name, bytes] of files) hash.update(`${name}\0${bytes.length}\0`).update(bytes);
  return hash.digest("hex").slice(0, 16);
}

const keyOf = (text) => createHash("sha256").update(text).digest("hex").slice(0, 16);

/** The programs that read this skill, and what is asked of them. */
const listening = () => ({
  agents: [createClaudeCode(), createCodex(), createAntigravity(), createGeminiCli(), createGrokBuild(), createCursor()],
  environment: process.env,
  entry: fileURLToPath(new URL("./hook.mjs", import.meta.url)),
});

/** The little that a hook needs, which runs whenever an agent stops. */
export function composeHook() {
  const root = stateDirectory();
  const clock = createSystemClock();
  return { clock, log: createFileLog({ directory: path.join(root, "log"), clock }), store: createStateFiles(path.join(root, "state")), apps: createLocalApp({ aside: root }), keyOf, ...listening() };
}

/** Adapters are named in this file and nowhere else. */
export function compose() {
  const root = stateDirectory();
  const workDir = path.join(root, "work");
  const clock = createSystemClock();
  const log = createFileLog({ directory: path.join(root, "log"), clock });
  const store = createStateFiles(path.join(root, "state"));
  const processes = createSystemProcesses({ entry: fileURLToPath(new URL("./nsh-app.mjs", import.meta.url)), workDir });
  const archive = createArchive(path.join(root, "toolchains"));
  const updates = createLock({ store, processes, clock }, "update");
  const trusted = data("trusted");
  const index = createGithub();
  const probe = createLocalProbe({ directory: path.join(root, "probe"), log });
  const own = path.join(dataDirectory(), "components");
  const records = createStateFiles(own);
  /** What the catalog is made of, besides what is found by the day. */
  const offered = () => {
    const { groups, kinds, foundations } = data("names");
    return { probe, shipped: data("catalog").libraries, groups, kinds, foundations };
  };
  return {
    clock,
    log,
    store,
    stateFolder: root,
    processes,
    apps: createLocalApp({ aside: root }),
    toolchains: [
      createOfficialInstall({ archive, log, workDir }),
      createHomebrew({ archive, log, workDir }),
      createReportOnly({ archive }),
    ],
    lock: updates,
    updating: () => updates.holder() !== null,
    leases: createLeases({ store, clock }),
    chosen: trusted.libraries,
    published: trusted.published,
    originOf: index.origin,
    components: { store: records, shelf: createLocalShelf({ directory: path.join(own, "sets") }), lock: createLock({ store: records, processes, clock }, "components", { expires: "never" }) },
    guides: { index, shelf: createLocalShelf({ directory: path.join(root, "guides") }), source: () => data("guides") },
    discovery: () => {
      const sources = data("sources");
      return {
        index,
        boxes: createLocalBox({ directory: workDir }),
        scanner: createAstGrep({ directory: path.join(root, "tools"), pin: data("tools").scanner, log }),
        lock: createLock({ store, processes, clock }, "discovery"),
        searches: sources.searches,
        surface: data("ui-surface"),
        ...offered(),
      };
    },
    lockFor: (name, options) => createLock({ store, processes, clock }, name, options),
    repairing: () => ({
      checks: createLocalChecks({ log }),
      space: createLocalWorkspace({ directory: path.join(root, "copies") }),
      notes: createNshSite(),
      host: probe.host,
    }),
    checking: () => {
      const tools = data("tools");
      const directory = path.join(root, "tools");
      const files = ownFiles();
      return {
        ...offered(),
        edition: editionOf(files),
        editions: { shelf: createLocalShelf({ directory: path.join(root, "editions") }), files: () => files, nameOf: editionOf },
        checks: createLocalChecks({ log }),
        scanner: createAstGrep({ directory, pin: tools.scanner, log }),
        repeats: createJscpd({ directory, pin: tools.repeats, log }),
        auditRules: data("audit"),
        fit: createLocalFit({ log }),
      };
    },
    kit: { ...data("kit"), text: (name) => readFileSync(new URL(name, ASSETS), "utf8") },
    places: data("audit"),
    sizing: data("platforms"),
    pageOf: (name) => fileURLToPath(new URL(`../references/${name}.md`, import.meta.url)),
    keyOf,
    ...listening(),
    reminding: { ...data("reminders"), shimText: readFileSync(new URL("../assets/hook/nsh-app.mjs", import.meta.url), "utf8") },
    newJob: () => randomUUID(),
  };
}
