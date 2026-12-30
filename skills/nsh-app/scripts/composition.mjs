import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createAstGrep } from "./adapters/ast-grep/index.mjs";
import { createFileLog } from "./adapters/file-log/index.mjs";
import { createGithub } from "./adapters/github/index.mjs";
import { createHomebrew } from "./adapters/homebrew/index.mjs";
import { createLocalApp } from "./adapters/local-app/index.mjs";
import { createJscpd } from "./adapters/jscpd/index.mjs";
import { createLocalBrowser } from "./adapters/local-browser/index.mjs";
import { createLocalChecks } from "./adapters/local-checks/index.mjs";
import { createLocalFit } from "./adapters/local-fit/index.mjs";
import { createLocalBox } from "./adapters/local-box/index.mjs";
import { createLocalSite } from "./adapters/local-site/index.mjs";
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
import { keyOf, listening } from "./hook-composition.mjs";
import { isForAll } from "./lib/agent-hooks.mjs";
import { programDirectory, stateDirectory } from "./lib/places.mjs";

const ASSETS = new URL("../assets/ui/", import.meta.url);
const data = (name) => JSON.parse(readFileSync(new URL(`../data/${name}.json`, import.meta.url), "utf8"));

/**
 * Adapters are named in this file, and in the two for the parts that are
 * installed and stay. `edition` is the name this version goes by, `home`
 * where the installed copy lies, and `open` gives another version to run.
 */
export function compose({ home, edition = null, open = async () => null }) {
  const root = stateDirectory();
  const programs = programDirectory();
  const workDir = path.join(root, "work");
  const clock = createSystemClock();
  const log = createFileLog({ directory: path.join(root, "log"), clock });
  const store = createStateFiles(path.join(root, "state"));
  const processes = createSystemProcesses({ entry: fileURLToPath(new URL("./worker.mjs", import.meta.url)), words: ["--home", home, "--edition", String(edition)], workDir });
  const archive = createArchive(path.join(programs, "toolchains"));
  /** An upgrade reads the folder it is run in. */
  const from = path.join(programs, "work");
  const tools = path.join(programs, "tools");
  const updates = createLock({ store, processes, clock }, "update");
  const trusted = data("trusted");
  const index = createGithub();
  const probe = createLocalProbe({ directory: path.join(root, "probe"), log });
  const own = path.join(programs, "components");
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
      createOfficialInstall({ archive, log, workDir: from }),
      createHomebrew({ archive, log, workDir: from }),
      createReportOnly({ archive }),
    ],
    lock: updates,
    updating: () => updates.holder() !== null,
    tried: data("release").tried,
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
        scanner: createAstGrep({ directory: tools, workDir, pin: data("tools").scanner, log }),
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
      const pins = data("tools");
      return {
        ...offered(),
        checks: createLocalChecks({ log }),
        scanner: createAstGrep({ directory: tools, workDir, pin: pins.scanner, log }),
        repeats: createJscpd({ directory: tools, workDir, pin: pins.repeats, log }),
        auditRules: data("audit"),
        fit: createLocalFit({ log }),
      };
    },
    publishing: () => ({ visitor: createLocalBrowser({ workDir, log }), searching: data("search") }),
    site: createLocalSite(),
    kit: { ...data("kit"), text: (name) => readFileSync(new URL(name, ASSETS), "utf8") },
    places: data("audit"),
    sizing: data("platforms"),
    pageOf: (name) => fileURLToPath(new URL(`../references/${name}.md`, import.meta.url)),
    keyOf,
    edition,
    open,
    ...listening(home),
    reminding: { ...data("reminders"), shimText: readFileSync(new URL("../assets/hook/nsh-app.mjs", import.meta.url), "utf8"), runs: isForAll },
    newJob: () => randomUUID(),
  };
}
