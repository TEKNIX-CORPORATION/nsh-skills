/** The adapters of the part that is installed and stays: see core/shell.mjs. It is a program of its own, and takes along nothing that it does not need. */
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createFileLog } from "./adapters/file-log/index.mjs";
import { createGithubReleases } from "./adapters/github-releases/index.mjs";
import { createLocalShelf } from "./adapters/local-shelf/index.mjs";
import { createNodeEditions } from "./adapters/node-editions/index.mjs";
import { createStateFiles } from "./adapters/state-files/index.mjs";
import { createSystemClock } from "./adapters/system-clock/index.mjs";
import { createSystemProcesses } from "./adapters/system-processes/index.mjs";
import { createLock } from "./core/lock.mjs";
import { nameOf } from "./lib/identity.mjs";
import { programDirectory, stateDirectory } from "./lib/places.mjs";
import { digest, verifies } from "./lib/signed.mjs";

const HOME = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

/** One word for the shell that the agent's command goes through. */
export function quoted(word, platform = process.platform) {
  if (/^[A-Za-z0-9_@%+=:,./-]+$/.test(word) || (platform === "win32" && /^[A-Za-z0-9_@%+=:,./\\-]+$/.test(word))) return word;
  return platform === "win32" ? `"${word}"` : `'${word.replaceAll("'", `'\\''`)}'`;
}

export function composeShell() {
  const root = stateDirectory();
  const clock = createSystemClock();
  const log = createFileLog({ directory: path.join(root, "log"), clock });
  const releases = path.join(programDirectory(), "releases");
  const records = createStateFiles(path.join(releases, "state"));
  const processes = createSystemProcesses({ entry: null, workDir: releases });
  const own = JSON.parse(readFileSync(path.join(HOME, "data", "release.json"), "utf8"));
  const editions = createNodeEditions({ log });
  let name = null;
  return {
    clock,
    log,
    home: HOME,
    store: createStateFiles(path.join(root, "state")),
    records,
    lockFor: (lock) => createLock({ store: records, processes, clock }, lock),
    shelf: createLocalShelf({ directory: path.join(releases, "sets") }),
    releases: createGithubReleases({ repository: own.source }),
    editions,
    works: editions.works,
    trust: { root: own.root, grant: own.grant },
    verifies,
    digest,
    installed: {
      version: own.version,
      /** The number alone would not tell it from a version of the same number that was signed. */
      name: () => (name ??= nameOf(HOME, own.version)),
      place: (file) => path.join(HOME, ...file.split("/")),
    },
    commandFor: (edition) => `node ${quoted(path.join(HOME, "scripts", "nsh-app.mjs"))} --as ${edition}`,
    reinstall: own.reinstall,
    newJob: () => randomUUID(),
  };
}
