import { ensureDiscovery } from "./discovery.mjs";
import { decide, INTENTS, mayUpdate } from "./decide.mjs";
import { familiesOf } from "./fit.mjs";
import { buildAt, ensureGuides } from "./guides.mjs";
import { isRange, satisfies } from "./version.mjs";
import { readRecord, toolchainFor } from "./record.mjs";
import { watch } from "./reminders.mjs";
import { appAt } from "./target.mjs";
import { ensureUpdated, locateToolchain } from "./update.mjs";
import { markOffered, mayOffer } from "./wiring.mjs";

/** Whoever runs this is told to give it two minutes. By then nothing more is asked of the network, so that there is time left to look once more and to answer. */
const NETWORK_MS = 90_000;
/** An update that is done gives its lock back a moment after it has said so. */
const MOMENT_MS = 300;
/** First steps after which no work on an app follows. */
const NO_WORK = ["read_only", "nothing_to_do", "which_app", "report_missing_toolchain"];

/** The first step of every piece of work. It reads the app and never writes to it or runs it. With `still`, NSH stays as it is as well. */
export async function start(deps, { target, intent, force, still = false, job }) {
  if (!INTENTS.includes(intent)) return { status: "failed", code: "bad_intent" };
  const { apps, store, toolchains, clock, keyOf } = deps;
  const began = clock.now();
  /** The app as it is at this moment, and what is remembered about it. */
  const look = async () => {
    // Where a new app is to be made, others may lie beside it.
    const { app, several } = intent === "create" ? { app: await apps.inspect(target), several: [] } : await appAt(apps, target);
    const appKey = app.root ? keyOf(app.root) : null;
    return { app: { ...app, rangeInvalid: app.rangeInvalid || (app.range !== null && !isRange(app.range)) }, several, appKey, record: readRecord(store, appKey) };
  };

  let update = { state: "skipped", code: null, from: null, to: null, hint: null };
  const daily = !still && mayUpdate({ intent, ...(await look()) });
  const asked = force || intent === "update";
  if (daily) update = await ensureUpdated(deps, { job, force: asked });

  const changing = async () => {
    if (deps.updating() && update.state === "done") await clock.sleep(MOMENT_MS);
    return deps.updating();
  };
  /** What there is to do with the app and the toolchain that are there now, and which build that is about. Both may have changed while something was waited for. */
  const judge = async () => {
    const { app, several, appKey, record } = await look();
    const toolchain = (await locateToolchain(toolchains))?.info ?? null;
    let pins = null;
    let usable = false;
    if ((record?.fallback || record?.unfit) && app.kind === "app") {
      pins = await apps.pins(app.root);
      usable = (await toolchainFor(deps, appKey, app.rangeInvalid ? null : app.range, record))?.fallback ?? false;
    }
    const offer = intent === "change" && app.kind === "app" && (await mayOffer(deps, app.root));
    const { steps, path } = decide({ intent, app, several, record, toolchain, update, pins, usable, offer, day: clock.day() });
    return { app, several, toolchain, steps, path, used: buildAt(deps, { path, toolchain, record }) };
  };
  const guidesFor = async ({ steps, used }, fetching) => {
    const may = fetching && !NO_WORK.includes(steps[0]) && !(await changing());
    return ensureGuides(deps, { used, reads: intent === "read", may, force: asked, until: began + NETWORK_MS });
  };
  let judged = await judge();
  let given = await guidesFor(judged, true);
  if (given.asked) {
    // That took a while. Another session may have brought in another toolchain meanwhile, or changed this app or sent it back to an older one.
    const before = judged.used?.id;
    judged = await judge();
    if (judged.used?.id !== before) given = await guidesFor(judged, false);
  }
  const { app, several, toolchain, steps, path, used } = judged;
  const guides = given.answer;
  const skipped = { state: "skipped", code: null, news: [] };
  const libraries = daily && toolchain ? ensureDiscovery({ ...deps, ...deps.discovery }, { job, force: asked }) : skipped;

  // Last of all: whatever is written into the app from here on is this session's to check.
  if (["change", "create"].includes(intent) && app.kind === "app" && !NO_WORK.includes(steps[0])) await watch(deps, app.root, { asked: true });

  if (steps.includes("offer_reminders")) deps.whenTold(() => markOffered(deps, app.root));

  const platforms = app.design ? [...new Set(familiesOf(app.design, [], deps.sizing.families).map(({ family }) => family))] : [];
  const waiting = update.state === "postponed" && update.code === "in_use";
  const settled = ["done", "current", "running", "skipped"].includes(update.state) || waiting;
  const troubled = !settled || (!toolchain && !["read_only", "nothing_to_do", "which_app"].includes(steps[0]));
  return {
    status: troubled ? "degraded" : "ok",
    code: steps[0],
    steps,
    toolchain: toolchain && { path, version: used?.version ?? toolchain.version, channel: used?.channel ?? toolchain.channel },
    guides,
    update,
    libraries,
    ...(several.length > 0 && { apps: several }),
    app: {
      kind: app.kind,
      root: app.root,
      range: app.rangeInvalid ? null : app.range,
      fits: toolchain && app.range !== null && !app.rangeInvalid ? satisfies(app.range, toolchain.version) : null,
      platforms,
      // What to read about its screens: the common page, and for each kind of device the one on what is different there.
      pages: app.root !== null || intent === "create" ? ["design", ...platforms.map((family) => `platforms/${family}`)].map(deps.pageOf) : [],
    },
  };
}
