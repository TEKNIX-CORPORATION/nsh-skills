import { createHash, randomUUID } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createAstGrep } from "./adapters/ast-grep/index.mjs";
import { createFileLog } from "./adapters/file-log/index.mjs";
import { createGithub } from "./adapters/github/index.mjs";
import { createHomebrew } from "./adapters/homebrew/index.mjs";
import { createLocalApp } from "./adapters/local-app/index.mjs";
import { createJscpd } from "./adapters/jscpd/index.mjs";
import { createLocalChecks } from "./adapters/local-checks/index.mjs";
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

function stateDirectory() {
  // Seen from here once and for all: whatever this process starts stands somewhere else.
  if (process.env.NSH_SKILLS_STATE) return (process.env.NSH_SKILLS_STATE = path.resolve(process.env.NSH_SKILLS_STATE));
  if (process.platform === "win32") {
    return path.join(process.env.LOCALAPPDATA ?? path.join(homedir(), "AppData", "Local"), "nsh-skills");
  }
  const base = process.env.XDG_STATE_HOME;
  return path.join(base && path.isAbsolute(base) ? base : path.join(homedir(), ".local", "state"), "nsh-skills");
}

/** What the person's apps have written themselves is no state that may be thrown away. */
function dataDirectory() {
  if (process.env.NSH_SKILLS_STATE) return stateDirectory();
  if (process.platform === "win32") return path.join(process.env.APPDATA ?? path.join(homedir(), "AppData", "Roaming"), "nsh-skills");
  const base = process.env.XDG_DATA_HOME;
  return path.join(base && path.isAbsolute(base) ? base : path.join(homedir(), ".local", "share"), "nsh-skills");
}

const ASSETS = new URL("../assets/ui/", import.meta.url);
const data = (name) => JSON.parse(readFileSync(new URL(`../data/${name}.json`, import.meta.url), "utf8"));

/** Which version of this skill this is, by everything it decides with. */
function editionOf() {
  const hash = createHash("sha256");
  for (const waiting = [fileURLToPath(new URL("../data", import.meta.url)), fileURLToPath(new URL(".", import.meta.url))]; waiting.length > 0; ) {
    const at = waiting.pop();
    for (const entry of readdirSync(at, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
      const file = path.join(at, entry.name);
      if (entry.isDirectory()) waiting.push(file);
      else hash.update(`${entry.name}\0`).update(readFileSync(file));
    }
  }
  return hash.digest("hex").slice(0, 16);
}

/** The only place that names adapters. */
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
    processes,
    apps: createLocalApp(),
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
      return {
        ...offered(),
        edition: editionOf(),
        checks: createLocalChecks({ log }),
        scanner: createAstGrep({ directory, pin: tools.scanner, log }),
        repeats: createJscpd({ directory, pin: tools.repeats, log }),
        auditRules: data("audit"),
      };
    },
    kit: { ...data("kit"), text: (name) => readFileSync(new URL(name, ASSETS), "utf8") },
    places: data("audit"),
    keyOf: (text) => createHash("sha256").update(text).digest("hex").slice(0, 16),
    newJob: () => randomUUID(),
  };
}
