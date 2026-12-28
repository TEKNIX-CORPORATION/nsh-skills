import { buildId } from "./version.mjs";

/** The daily toolchain update: at most one run a day, one at a time, and never counted before it is whole. */

const STATE = "update";
/** The last run somebody was told the end of. */
const HEARD = "update-heard";
/** Asked again later than this, it is a wish of its own. */
const UNHEARD_MS = 15 * 60 * 1000;
const RETRY_MS = 10 * 60 * 1000;
const WAIT_MS = 90 * 1000;
const POLL_MS = 150;
const KEPT_BUILDS = 2;

const EMPTY = { sequence: 0, forced: false, doneOn: null, doneAt: 0, retryAt: 0, code: null, expected: [], kept: [], from: null, to: null };

export function readUpdate(store) {
  const saved = store.read(STATE);
  const valid = saved && typeof saved === "object" && Number.isSafeInteger(saved.sequence);
  if (!valid) return { ...EMPTY };
  return {
    ...EMPTY,
    ...saved,
    expected: Array.isArray(saved.expected) ? saved.expected : [],
    kept: Array.isArray(saved.kept) ? saved.kept : [],
  };
}

export async function locateToolchain(toolchains) {
  for (const adapter of toolchains) {
    const info = await adapter.locate();
    if (info) return { adapter, info };
  }
  return null;
}

/** Copies of earlier builds: the newest few, and any an app has fallen back to or is being repaired against. */
async function keepBuild({ store }, adapter, info, kept, still) {
  if (!adapter.capabilities().keep) return { ok: true, kept };
  const id = buildId(info);
  if (kept.some((item) => item.id === id)) return { ok: true, kept };
  const copied = await adapter.keep(info, id);
  if (!copied.ok) return { ok: false, kept };
  still();
  const entry = { id, path: copied.path, version: info.version, build: info.build, channel: info.channel };
  const all = [entry, ...kept];
  const wanted = new Set(
    store
      .list("app-")
      .map((name) => store.read(name))
      .flatMap((record) => [record?.fallback?.id, record?.repair?.old?.id, record?.undo?.old?.id])
      .filter(Boolean),
  );
  const staying = all.filter((item, index) => index < KEPT_BUILDS || wanted.has(item.id));
  for (const item of all) {
    if (!staying.includes(item)) await adapter.discard(item.id);
  }
  return { ok: true, kept: staying };
}

function missingFrom(expected, info) {
  return expected.filter((name) => !info.components.includes(name));
}

async function bringUpToDate(deps, job, prior) {
  const { toolchains, lock } = deps;
  /** The machine may have slept, or copying may have taken so long that somebody else is at it by now: nothing is written then. */
  const still = () => {
    lock.renew(job);
    if (!lock.owns(job)) throw new Error("the lock was lost");
  };
  // Whatever writes into the installation holds the lock, also when this job dies before it does.
  const onChild = (pid) => {
    lock.renew(job);
    lock.attachChild(job, pid);
  };
  const found = await locateToolchain(toolchains);
  const result = { code: "failed", from: null, to: null, expected: prior.expected, kept: prior.kept };

  if (!found) {
    const installer = toolchains.find((adapter) => adapter.capabilities().install);
    if (!installer) return { ...result, code: "no_installer" };
    still();
    const installed = await installer.install({ onChild });
    const now = await locateToolchain(toolchains);
    if (!now) return { ...result, code: installed.ok ? "failed" : installed.code };
    return { ...result, code: "installed", to: now.info.version, done: true };
  }

  const { adapter, info } = found;
  result.from = info.version;
  result.to = info.version;
  if (!adapter.capabilities().upgrade) return { ...result, code: "report_only", hint: info.manager, done: true };

  result.expected = [...new Set([...prior.expected, ...info.components])].sort();
  const saved = await keepBuild(deps, adapter, info, prior.kept, still);
  still();
  result.kept = saved.kept;
  if (!saved.ok) return { ...result, code: "keep_failed" };
  // Written before the upgrade, so a crash in the middle still knows what was installed.
  deps.store.write(STATE, { ...prior, expected: result.expected, kept: result.kept });

  const upgraded = await adapter.upgrade({ channel: info.channel, onChild });
  let now = await locateToolchain([adapter]);
  if (!now) return { ...result, code: "lost" };
  result.to = now.info.version;

  const missing = missingFrom(result.expected, now.info);
  if (missing.length > 0) {
    still();
    await adapter.restoreComponents(missing, { onChild });
    now = (await locateToolchain([adapter])) ?? now;
    if (missingFrom(result.expected, now.info).length > 0) return { ...result, code: "components_missing" };
  }
  const same = buildId(now.info) === buildId(info);
  // An upgrade that arrived whole counts, whatever its exit code said.
  if (!upgraded.ok && same) return { ...result, code: upgraded.code };
  return { ...result, code: same ? "already_newest" : "upgraded", expected: [], done: true };
}

/** The background job. Returns without writing anything when another job holds the lock. */
export async function runUpdate(deps, { job, force }) {
  const { store, lock, clock, leases, log } = deps;
  if (!lock.acquire(job)) return { code: "joined" };
  try {
    const prior = readUpdate(store);
    const day = clock.day();
    // Read again under the lock: another session may have finished in between.
    if (!force && prior.doneOn === day) return { code: "already_done" };
    let result;
    // Also the app it was asked for from: another session may be in the middle of an edit there.
    if (leases.holders().length > 0) {
      result = { code: "in_use", from: null, to: null, expected: prior.expected, kept: prior.kept };
    } else {
      try {
        result = await bringUpToDate(deps, job, prior);
      } catch (error) {
        log.write("update", String(error?.stack ?? error));
        const now = readUpdate(store);
        result = { code: "failed", from: null, to: null, expected: now.expected, kept: now.kept };
      }
    }
    const { done = false, ...facts } = result;
    if (!lock.owns(job)) return { code: "superseded" };
    store.write(STATE, {
      ...facts,
      sequence: prior.sequence + 1,
      forced: force,
      doneOn: done ? day : prior.doneOn,
      doneAt: done ? clock.now() : prior.doneAt,
      retryAt: done ? 0 : clock.now() + RETRY_MS,
    });
    return { code: facts.code };
  } finally {
    lock.release(job);
  }
}

function report(state, value) {
  return { state, code: value.code, from: value.from, to: value.to, hint: value.hint ?? null };
}

/** What a session does: use today's result, join the running job, or start one and wait a while. */
export async function ensureUpdated(deps, { job, force }) {
  const { store, lock, clock, leases, processes, whenTold } = deps;
  const postponed = (value) => ({ ...report("postponed", value), ...(value.code === "in_use" && { used_by: leases.holders() }) });
  if (!store.writable()) return report("unavailable", { ...EMPTY, code: "state_unwritable" });
  const before = readUpdate(store);
  const heard = store.read(HEARD)?.sequence ?? 0;
  const tell = (state, value) => {
    // Somebody may have been told of a later one by then.
    if (value.sequence !== heard) whenTold(() => value.sequence > (store.read(HEARD)?.sequence ?? 0) && store.write(HEARD, { sequence: value.sequence }));
    return report(state, value);
  };
  // Whoever asked for it, was told that it takes longer and asks again wants to know how it went, and not another one.
  // The one of the day was nobody's wish, and does not stand for one that was asked for.
  const age = clock.now() - before.doneAt;
  if (force && before.forced && before.retryAt === 0 && before.sequence > heard && age >= 0 && age < UNHEARD_MS) return tell("done", before);
  if (!force && before.doneOn === clock.day()) return tell("current", before);

  let worker = null;
  let relaunched = false;
  if (!lock.holder()) {
    const wait = before.retryAt - clock.now();
    if (!force && wait > 0 && wait <= RETRY_MS) return postponed(before);
    worker = processes.launch("update", { job, force, app: null });
  }

  const deadline = clock.now() + WAIT_MS;
  while (clock.now() < deadline) {
    const now = readUpdate(store);
    if (now.sequence > before.sequence) {
      if (now.retryAt === 0) return tell("done", now);
      return now.code === "in_use" ? postponed(now) : report("failed", now);
    }
    const working = lock.holder() !== null || (worker?.running() ?? false);
    if (!working) {
      const last = readUpdate(store);
      if (last.sequence > before.sequence) continue;
      if (!force && last.doneOn === clock.day()) return tell("current", last);
      // Ours may have stepped aside for a job that then had nothing to do.
      if (relaunched) return report("failed", { ...last, code: "worker_lost" });
      relaunched = true;
      worker = processes.launch("update", { job, force, app: null });
    }
    await clock.sleep(POLL_MS);
  }
  return report("running", { ...before, code: "still_running" });
}
