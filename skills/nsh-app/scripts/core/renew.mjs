/** Brings the newest version of this skill to the shelf: once a day, one session at a time, and never at the price of the work that was asked for. */
import { choices, compare, examine, has, heed, isNumber, take } from "./releases.mjs";

const TOPIC = "skill";
/** For everything that is asked of the network together. */
const NETWORK_MS = 15_000;
const RETRY_MS = 10 * 60 * 1000;
/** Trouble that passes by itself. Everything else stays as it is until somebody releases something. */
const PASSES = ["offline", "timeout", "incomplete", "failed", "no_room"];

/** The person's own switch, in the state directory's settings.json: {"self_update": false}. */
export const switchedOff = (store) => store.read("settings")?.self_update === false;

const answer = (state, code = null, from = null) => ({ state, code, from });

/** The newest one, if it is not here yet: its number and its files, or why there is none. */
async function fetchNewest(deps) {
  const { releases, installed, clock } = deps;
  const until = clock.now() + NETWORK_MS;
  const left = () => ({ within: Math.max(1, until - clock.now()) });
  const newest = await releases.newest(left());
  if (!newest.ok) return newest;
  const number = newest.value;
  if (!isNumber(number)) return { ok: false, code: "unmatched" };
  // The number of the installed copy is fetched as well: that one may have been taken from where work goes on.
  if (compare(number, installed.version) < 0 || (await has(deps, number))) return { ok: true, value: null };
  const fetched = await releases.fetch(number, left());
  if (!fetched.ok) return fetched;
  heed(deps, fetched.value);
  const seen = examine(deps, fetched.value);
  if (!seen.ok) return seen;
  if (seen.value.version !== number) return { ok: false, code: "unmatched" };
  return { ok: true, value: { files: fetched.value, ...seen.value } };
}

async function bringNewest(deps) {
  const found = await fetchNewest(deps);
  if (!found.ok || found.value === null) return found.ok ? answer("current") : answer("unavailable", found.code);
  const { files, version } = found.value;
  const { value: before } = await choices(deps).next();
  const put = await take(deps, files, version);
  if (!put.ok) return answer("unavailable", put.code);
  return compare(version, before.version) > 0 ? answer("updated", null, before.version) : answer("current");
}

export async function renew(deps, { force, job }) {
  const { store, records, clock, lockFor, log } = deps;
  if (switchedOff(store)) return answer("off");
  const settled = () => {
    const { askedOn, code = null, trouble = null, retryAt } = records.read(TOPIC) ?? {};
    if (force) return null;
    if (askedOn === clock.day()) return code === null ? answer("current") : answer("unavailable", code);
    const wait = retryAt - clock.now();
    return wait > 0 && wait <= RETRY_MS ? answer("unavailable", trouble) : null;
  };
  const known = settled();
  if (known) return known;
  // That is about what this command may do, and not about the day.
  if (!records.writable()) return answer("unavailable", "denied");
  const lock = lockFor("skill");
  if (!lock.acquire(job)) return answer("current");
  try {
    // Another session may have done it just before.
    const meanwhile = settled();
    if (meanwhile) return meanwhile;
    let result;
    try {
      result = await bringNewest(deps);
    } catch (error) {
      log.write(TOPIC, String(error?.stack ?? error));
      result = answer("unavailable", "failed");
    }
    const before = records.read(TOPIC) ?? {};
    const { code } = result;
    const today = clock.day();
    // One that went wrong does not undo that somebody has asked today and been told.
    const heard = before.askedOn === today && (before.code ?? null) === null;
    const facts = code === null ? { askedOn: today, code: null, trouble: null, retryAt: 0 } : code === "denied" ? {} : PASSES.includes(code) || heard ? { trouble: code, retryAt: clock.now() + RETRY_MS } : { askedOn: today, code, trouble: null, retryAt: 0 };
    records.write(TOPIC, { ...before, ...facts });
    return result;
  } finally {
    lock.release(job);
  }
}
