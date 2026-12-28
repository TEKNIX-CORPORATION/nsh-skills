import { ensureDiscovery } from "./discovery.mjs";
import { decide, INTENTS, mayUpdate } from "./decide.mjs";
import { isRange, satisfies } from "./version.mjs";
import { readRecord, toolchainFor } from "./record.mjs";
import { appAt } from "./target.mjs";
import { ensureUpdated, locateToolchain } from "./update.mjs";

/** The first step of every piece of work. It reads the app and never writes to it or runs it. With `still`, NSH stays as it is as well. */
export async function start(deps, { target, intent, force, still = false, job }) {
  if (!INTENTS.includes(intent)) return { status: "failed", code: "bad_intent" };
  const { apps, store, toolchains, clock, keyOf } = deps;
  // Where a new app is to be made, others may lie beside it.
  const { app: seen, several } = intent === "create" ? { app: await apps.inspect(target), several: [] } : await appAt(apps, target);
  const app = { ...seen, rangeInvalid: seen.rangeInvalid || (seen.range !== null && !isRange(seen.range)) };
  const appKey = app.root ? keyOf(app.root) : null;
  const record = readRecord(store, appKey);

  let update = { state: "skipped", code: null, from: null, to: null, hint: null };
  const daily = !still && mayUpdate({ intent, app, record });
  const asked = force || intent === "update";
  if (daily) update = await ensureUpdated(deps, { job, force: asked });

  const found = await locateToolchain(toolchains);
  const toolchain = found?.info ?? null;
  const skipped = { state: "skipped", code: null, news: [] };
  const libraries = daily && toolchain ? ensureDiscovery({ ...deps, ...deps.discovery }, { job, force: asked }) : skipped;
  let pins = null;
  let usable = false;
  if ((record?.fallback || record?.unfit) && app.kind === "app") {
    pins = await apps.pins(app.root);
    usable = (await toolchainFor(deps, appKey, app.rangeInvalid ? null : app.range))?.fallback ?? false;
  }
  const { steps, path } = decide({
    intent,
    app,
    several,
    record,
    toolchain,
    update,
    pins,
    usable,
    day: clock.day(),
  });

  const waiting = update.state === "postponed" && update.code === "in_use";
  const settled = ["done", "current", "running", "skipped"].includes(update.state) || waiting;
  const troubled = !settled || (!toolchain && !["read_only", "nothing_to_do", "which_app"].includes(steps[0]));
  return {
    status: troubled ? "degraded" : "ok",
    code: steps[0],
    steps,
    toolchain: toolchain && { path, version: path === record?.fallback?.path ? record.fallback.version : toolchain.version, channel: toolchain.channel },
    update,
    libraries,
    ...(several.length > 0 && { apps: several }),
    app: {
      kind: app.kind,
      root: app.root,
      range: app.rangeInvalid ? null : app.range,
      fits: toolchain && app.range !== null && !app.rangeInvalid ? satisfies(app.range, toolchain.version) : null,
    },
  };
}
