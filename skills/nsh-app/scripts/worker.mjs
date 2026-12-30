/**
 * A job in the background: what outlives the command that has asked for it. It
 * is begun by the version of the skill it belongs to, and is of that version
 * whatever the installed copy is by then. Nobody reads what it prints.
 */
import { compose } from "./composition.mjs";
import { isStill } from "./lib/identity.mjs";

const NAMES = ["kind", "job", "app", "home", "edition"];

function given(words) {
  const named = { force: false };
  for (let i = 0; i < words.length; i += 1) {
    const name = words[i].slice(2);
    if (name === "force") named.force = true;
    else if (NAMES.includes(name)) named[name] = words[(i += 1)];
  }
  return named;
}

const KINDS = {
  repair: async (deps, { job, app }) => (await import("./core/repair.mjs")).runRepair({ ...deps, ...deps.repairing() }, { job, app }),
  search: async (deps, { job, app }) => (await import("./core/search.mjs")).runSearch({ ...deps, ...deps.publishing() }, { job, app }),
  verify: async (deps, { job, app }) => (await import("./core/verify.mjs")).runVerify({ ...deps, ...deps.checking() }, { job, app }),
  discovery: async (deps, { job, force }) => (await import("./core/discovery.mjs")).runDiscovery({ ...deps, ...deps.discovery() }, { job, force }),
  update: async (deps, { job, force, app }) => (await import("./core/update.mjs")).runUpdate(deps, { job, force, app }),
};

const request = given(process.argv.slice(2));
const deps = compose({ home: request.home, edition: request.edition });
/** The installed copy may be replaced by another at any moment, also in the one between the command and this. What another finds is not the finding of the one that asked. */
try {
  if (request.edition?.includes("+") && !isStill(request.home, request.edition)) throw new Error(`${request.edition} is not what is installed any more`);
  await KINDS[request.kind](deps, request);
} catch (error) {
  deps.log.write(String(request.kind), String(error?.stack ?? error));
}
