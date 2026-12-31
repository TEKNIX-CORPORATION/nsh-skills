import { ensureDiscovery } from "./discovery.mjs";
import { CONTEXT_FILE, stageOf } from "./design.mjs";
import { decide, INTENTS, mayUpdate } from "./decide.mjs";
import { familiesOf } from "./fit.mjs";
import { buildAt, ensureGuides } from "./guides.mjs";
import { isRange, satisfies } from "./version.mjs";
import { readRecord, toolchainFor } from "./record.mjs";
import { watch } from "./reminders.mjs";
import { searchOf } from "./search.mjs";
import { appAt } from "./target.mjs";
import { ensureUpdated, locateToolchain } from "./update.mjs";
import { markOffered, mayOffer } from "./wiring.mjs";

/** An update that is done gives its lock back a moment after it has said so. */
const MOMENT_MS = 300;
/** What is left of the time for the official skills, however long an update takes. */
const FOR_GUIDES_MS = 20_000;
/** First steps after which no work on an app follows. */
const NO_WORK = ["read_only", "nothing_to_do", "which_app", "report_missing_toolchain"];

const NO_APP = { kind: "none", root: null, range: null, rangeInvalid: false, dependencies: [], native: false, id: null, name: null };
/** The app that is made in a folder. Others may lie beside it or around it, and none of them is meant. */
async function newAt(apps, target) {
  const app = await apps.inspect(target);
  return app.root === null || apps.around(target)[0] === app.root ? app : NO_APP;
}

/** Where an app says what it is for, when it does. */
const contextOf = async (apps, { root }) => {
  if (root === null) return [];
  const text = await apps.read(root, [CONTEXT_FILE]).then((read) => read.get(CONTEXT_FILE), () => null);
  return typeof text === "string" ? [`${root}/${CONTEXT_FILE}`] : [];
};

/** The first step of every piece of work. It reads the app and never writes to it or runs it. With `still`, NSH stays as it is as well. After `until` nothing more is asked of the network. */
export async function start(deps, { target, intent, force, still = false, job, until }) {
  if (!INTENTS.includes(intent)) return { status: "failed", code: "bad_intent" };
  const { apps, store, toolchains, clock, keyOf } = deps;
  /** The app as it is at this moment, and what is remembered about it. */
  const look = async () => {
    const { app, several } = intent === "create" ? { app: await newAt(apps, target), several: [] } : await appAt(apps, target);
    const appKey = app.root ? keyOf(app.root) : null;
    return { app: { ...app, rangeInvalid: app.rangeInvalid || (app.range !== null && !isRange(app.range)) }, several, appKey, record: readRecord(store, appKey) };
  };

  let update = { state: "skipped", code: null, from: null, to: null, hint: null };
  const first = await look();
  const daily = !still && mayUpdate({ intent, ...first });
  const asked = force || intent === "update";
  if (daily) update = await ensureUpdated(deps, { job, force: asked, until: until - FOR_GUIDES_MS, app: first.app.root });

  const changing = async () => {
    if (deps.updating() && update.state === "done") await clock.sleep(MOMENT_MS);
    return deps.updating();
  };
  /** What there is to do with the app and the toolchain that are there now, and which build that is about. Both may have changed while something was waited for. */
  const judge = async () => {
    const { app, several, appKey, record: remembered } = await look();
    const [located, search, stage] = await Promise.all([locateToolchain(toolchains), searchOf(deps, app), stageOf(deps, { app, intent })]);
    const toolchain = located?.info ?? null;
    const mended = remembered?.repair?.path;
    // Anybody may have written there: only a build that is where builds are is named to an agent.
    const record = (mended ?? null) !== null && mended !== toolchain?.path && !located?.adapter.keeps(mended) ? { ...remembered, repair: { ...remembered.repair, path: null } } : remembered;
    let pins = null;
    let usable = false;
    if ((record?.fallback || record?.unfit) && app.kind === "app") {
      pins = await apps.pins(app.root);
      usable = (await toolchainFor(deps, appKey, app.rangeInvalid ? null : app.range, record))?.fallback ?? false;
    }
    const offer = intent === "change" && app.kind === "app" ? await mayOffer(deps, app.root) : null;
    const { steps, path } = decide({ intent, app, several, record, toolchain, update, pins, usable, offer, day: clock.day() });
    return { app, several, toolchain, steps, path, search, stage, used: buildAt(deps, { path, toolchain, record }) };
  };
  const guidesFor = async ({ steps, used }, fetching) => {
    const may = fetching && !NO_WORK.includes(steps[0]) && !(await changing());
    return ensureGuides(deps, { used, reads: intent === "read", may, force: asked, until });
  };
  let judged = await judge();
  let given = await guidesFor(judged, true);
  if (given.asked) {
    // That took a while. Another session may have brought in another toolchain meanwhile, or changed this app or sent it back to an older one.
    const before = judged.used?.id;
    judged = await judge();
    if (judged.used?.id !== before) given = await guidesFor(judged, false);
  }
  const { app, several, toolchain, steps, path, search, stage, used } = judged;
  const guides = given.answer;
  const skipped = { state: "skipped", code: null, news: [] };
  const libraries = daily && toolchain ? ensureDiscovery({ ...deps, ...deps.discovery }, { job, force: asked }) : skipped;

  // Last of all: whatever is written into the app from here on is this session's to check.
  if (["change", "create"].includes(intent) && app.kind === "app" && !NO_WORK.includes(steps[0])) await watch(deps, app.root, { asked: true });

  if (["offer_reminders", "renew_reminders"].includes(steps.at(-1))) deps.whenTold(() => markOffered(deps, app.root));

  const platforms = app.design ? [...new Set(familiesOf(app.design, [], deps.sizing.families).map(({ family }) => family))] : [];
  const waiting = update.state === "postponed" && update.code === "in_use";
  const settled = ["done", "current", "held", "running", "skipped"].includes(update.state) || waiting;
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
      // What to read about its screens: the common page, the one about the words on them, for each kind of device the one on what is different there, and what the app itself says it is for.
      pages: app.root !== null || intent === "create" ? [...["design", "add-ons/words", ...platforms.map((family) => `platforms/${family}`)].map(deps.pageOf), ...(await contextOf(apps, app))] : [],
      // How far its design has come, where it goes step by step, and the page about the step that is due.
      ...(stage && { stage }),
      // Only of an app that is published on the web: whether it is to be found there, and what to read about it.
      ...(search && { search }),
    },
  };
}
