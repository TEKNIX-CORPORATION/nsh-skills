/**
 * How a session asks for a repair and gets its answer, possibly several
 * commands later. An answer belongs to the session that asked: two of them
 * must never work under the same turn.
 */
import { insteadOf, mending } from "./editions.mjs";
import { readRecord } from "./record.mjs";
import { passOver } from "./reminders.mjs";
import { heardLate, TURN_MS } from "./repair.mjs";
import { appAt } from "./target.mjs";

const WAIT_MS = 100_000;
const POLL_MS = 300;
/** A job that was launched and has not said anything yet. */
const BOOT_MS = 10_000;
export const ACTIONS = ["work", "give_up", "undo", "settled"];
/** After these the app is as the machine has made it: checked, or put back. Where nothing was to be done it has written nothing. */
const SEEN_TO = ["repaired", "undone"];

export async function repair(deps, { target, action, turn, force, job }) {
  if (!ACTIONS.includes(action)) return { status: "failed", code: "bad_request" };
  const { apps, store, clock, processes, keyOf, lockFor, whenTold } = deps;
  const { app: seen } = await appAt(apps, target);
  const isOpen = (root) => Boolean(readRecord(store, keyOf(root))?.repair);
  // With its manifest moved aside, as when somebody settles a conflict, an app is still found by the repair that is open there.
  const places = apps.around(target);
  const open = places.findIndex(isOpen);
  const here = places.indexOf(seen.root);
  const near = store.list("repair-").map((name) => store.read(name)).filter((request) => request?.root && (places.includes(request.root) || apps.around(request.root).includes(places[0])));
  // A turn says which one is meant, wherever another app lies, and also when it is over and its answer waits.
  const meant = turn === null ? undefined : near.find(({ root, job: known, asked }) => [known, asked?.turn, readRecord(store, keyOf(root))?.repair?.turn].includes(turn));
  // The same for whoever asks from the top of the repository.
  const within = !meant && open < 0 && here < 0 && (action !== "work" || seen.kind !== "app") ? near.filter(({ root }) => isOpen(root)) : [];
  if (within.length > 1) return { status: "degraded", code: "which_app", apps: within.map(({ root }) => root).sort() };
  const root = meant?.root ?? (open >= 0 && (here < 0 || here > open) ? places[open] : (within[0]?.root ?? null));
  const app = root === null ? seen : { kind: "app", root };
  if (app.kind === "none") return { status: "ok", code: "nothing_to_do" };
  if (app.kind !== "app" && action === "work") return { status: "degraded", code: "fix_manifest" };
  if (!store.writable()) return { status: "failed", code: "state_unwritable" };

  const appKey = keyOf(app.root);
  // It ends with the version of this skill that is at it.
  const began = mending(deps, appKey);
  const handed = await insteadOf(deps, began);
  if (handed) return { handed };
  // That one is gone. Where this version takes over from it, whoever asks hears of it.
  let lost = {};
  // Told to whoever hears the answer, which may be a later command than this one.
  const written = await apps.written(app.root).catch(() => null);
  const name = `repair-${appKey}`;
  const lock = lockFor(name, { expires: false });
  const gate = lockFor(`ask-${appKey}`);
  const until = clock.now() + WAIT_MS;
  const self = processes.self();
  const alive = (other) => {
    const seen = processes.look(other.pid);
    return seen.running && (seen.started === null || other.started === null || seen.started === other.started);
  };
  const answered = (request) => {
    const answer = store.read(`answer-${appKey}`);
    return request && answer?.job === request.job ? answer : null;
  };
  const answerTo = (request) => answered(request)?.result ?? null;
  let mine = null;
  let child = null;
  let launches = 0;
  const working = (request) => {
    if (lock.holder() === request.job) return true;
    return child && request.job === mine ? child.running() : clock.now() - request.at < BOOT_MS;
  };
  const launch = (request) => {
    launches += 1;
    if (began !== null && began !== deps.edition) lost = { note_lost: "other_version" };
    store.write(name, { ...request, at: clock.now() });
    child = processes.launch("repair", { job: request.job, force: false, app: appKey });
  };

  /** What to do about the request that is there: null to go on, or an answer for this session. */
  const decide = () => {
    const request = store.read(name);
    const open = request !== null && !request.taken;
    if (open) {
      const known = turn !== null && (request.job === turn || request.asked.turn === turn);
      const asking = alive(request.asker) && request.asker.pid !== self.pid;
      const orphaned = turn === null && !asking && !request.told;
      const finished = answerTo(request) !== null;
      if ((known || orphaned) && request.asked.action === action) {
        mine = request.job;
        store.write(name, { ...request, asker: self });
        return null;
      }
      if (!finished && working(request)) return { status: "degraded", code: "busy_elsewhere" };
      if (!known && !force && (asking || request.told) && clock.now() - request.at < TURN_MS) return { status: "degraded", code: "busy_elsewhere" };
    }
    // Given up on only once nobody can be at it any more.
    mine = job;
    launch({ job, root: app.root, edition: deps.edition, written, asked: { action, turn, force }, asker: self, told: false, taken: false });
    return null;
  };

  while (clock.now() < until) {
    if (mine === null) {
      if (gate.acquire(job)) {
        try {
          const refused = decide();
          if (refused) return refused;
        } finally {
          gate.release(job);
        }
      }
    } else {
      const request = store.read(name);
      if (request?.job !== mine) return { status: "degraded", code: "busy_elsewhere" };
      const { result = null, written: became = null } = answered(request) ?? {};
      if (result) {
        whenTold(() => {
          // Somebody may have asked for something else by now, and that must not be written over.
          if (store.read(name)?.job === request.job) store.write(name, { ...request, taken: true });
          heardLate(store, appKey, result.saved_later ?? []);
        });
        if (request.written && became && SEEN_TO.includes(result.code)) await passOver(deps, app.root, request.written, became);
        return { ...result, ...lost };
      }
      // It may have ended between the two looks, with its answer written.
      if (!working(request) && !answerTo(request)) {
        if (launches === 2) return { status: "failed", code: "worker_lost" };
        launch(request);
      }
    }
    await clock.sleep(POLL_MS);
  }
  if (mine === null) return { status: "degraded", code: "busy_elsewhere" };
  whenTold(() => {
    const request = store.read(name);
    if (request?.job === mine) store.write(name, { ...request, told: true });
  });
  return { status: "degraded", code: "running", turn: mine, ...lost };
}
