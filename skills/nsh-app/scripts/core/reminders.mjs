/**
 * What a session still owes an app: a check of what was written there since it
 * began. When its agent is about to stop, it is told so, once.
 *
 * One record is for one session and one app. A session pays its own debt only:
 * another one measures by what it found when it began itself, so that its
 * "clean" says nothing here.
 */
import { FORGOTTEN_MS } from "./leases.mjs";
import { readRecord } from "./record.mjs";

/**
 * The installed copy reads these when a hook runs, and it may be older than the
 * version that has written them. One that makes the mark of an app in another
 * way writes them under another name (`watch2-`), which an older copy leaves
 * alone, takes the app's old ones away with it, and says in data/release.json
 * that it needs a newer installed copy.
 */
const WATCH = "watch-";
const LEASE = /^[a-z0-9-]{1,64}$/;
const TOLD = "reminded-";

/** The user's own switch, in the state directory's settings.json: {"reminders": false}. */
export const switchedOffReminders = (store) => store.read("settings")?.reminders === false;

const hashOf = ({ keyOf }, agent, session) => keyOf(`${agent}\n${session}`);

/** The conversations this command is run in. There may be several: one agent starts another. */
function sessionsHere(deps) {
  const found = deps.agents.map((agent) => [agent.id, agent.sessionIn(deps.environment)]).filter(([, here]) => here);
  return Object.fromEntries(found.map(([id, { session }]) => [id, session === null ? null : hashOf(deps, id, session)]));
}

const nameFor = ({ keyOf }, root, sessions) => {
  const who = Object.entries(sessions).sort(([one], [other]) => (one < other ? -1 : 1));
  return `${WATCH}${keyOf(root)}-${who.length > 0 ? keyOf(JSON.stringify(who)) : "none"}`;
};

const young = ({ clock }, value) => typeof value?.at === "number" && Math.abs(clock.now() - value.at) <= FORGOTTEN_MS;

function recordAt(deps, name) {
  const saved = deps.store.read(name);
  const sound = young(deps, saved) && [saved.id, saved.root, saved.seen].every((value) => typeof value === "string") && typeof saved.sessions === "object" && saved.sessions !== null;
  // It is said to an agent, and anybody may have written there.
  return sound ? { ...saved, lease: typeof saved.lease === "string" && LEASE.test(saved.lease) ? saved.lease : null } : null;
}

const wasTold = ({ store }, { id }) => store.list(`${TOLD}${id}-`).length > 0;

/** Nothing here is worth stopping a command for that does something else. */
async function quietly(deps, work) {
  if (switchedOffReminders(deps.store)) return;
  try {
    await work();
  } catch (error) {
    deps.log.write("reminders", String(error?.stack ?? error));
  }
}

/** Whether it is known which conversation this record is about, and not only which agent. */
const isNamed = ({ sessions }) => Object.values(sessions).some((session) => session !== null);

function put({ store, clock, keyOf }, record) {
  // A lease that may be somebody else's is worse than none.
  store.write(nameFor({ keyOf }, record.root, record.sessions), { ...record, lease: isNamed(record) ? record.lease : null, at: clock.now() });
}

const lastOf = (deps, root, sessions) => recordAt(deps, nameFor(deps, root, sessions));

/** The app's own hook asks here which copy of this skill was used on it. */
export function remember({ store, keyOf, entry }, root) {
  const place = `place-${keyOf(root)}`;
  const known = store.read(place);
  if (known?.root !== root || known.entry !== entry) store.write(place, { root, entry });
}

/**
 * A piece of work on this app begins or goes on. What is owed stays owed: only
 * a check that found the app clean moves the point it is counted from. `asked`
 * says that this is a new request, which may be reminded of once more.
 */
export const watch = (deps, root, { asked = false, lease = null } = {}) =>
  quietly(deps, async () => {
    const { store, apps, newJob } = deps;
    for (const prefix of [WATCH, TOLD]) for (const name of store.list(prefix)) if (!young(deps, store.read(name))) store.remove(name);
    remember(deps, root);
    const sessions = sessionsHere(deps);
    const last = lastOf(deps, root, sessions);
    if (!last) return put(deps, { id: newJob(), root, sessions, seen: await apps.written(root), settled: false, lease });
    return put(deps, { ...last, ...(asked && { settled: false, ...(wasTold(deps, last) && { id: newJob() }) }), lease: lease ?? last.lease });
  });

const recordsOf = (deps, root) => deps.store.list(`${WATCH}${deps.keyOf(root)}-`).map((name) => recordAt(deps, name)).filter((record) => record?.root === root);

/** Whether `some` are all among these, each by its number. */
const among = (sessions, some) => Object.keys(some).length > 0 && Object.entries(some).every(([id, session]) => session !== null && sessions[id] === session);

/**
 * This session has heard that the app is clean, as it was when it was `seen`.
 * That is about the work of those it has started as well, and about that of the
 * one that started it where both count from the same point.
 */
export const settle = (deps, root, seen) =>
  quietly(deps, async () => {
    const sessions = sessionsHere(deps);
    const began = lastOf(deps, root, sessions)?.seen;
    const covered = recordsOf(deps, root).filter((record) => among(record.sessions, sessions) || (record.seen === began && among(sessions, record.sessions)));
    for (const record of covered) put(deps, { ...record, id: deps.newJob(), seen, settled: true });
    put(deps, { id: deps.newJob(), root, sessions, seen, settled: true, lease: null });
  });

/** The machine has changed the app from how it was `before`, and has seen to the result, `seen`. Who owed nothing then owes what came later, and no more. */
export const passOver = (deps, root, before, seen) =>
  quietly(deps, async () => {
    for (const record of recordsOf(deps, root)) if (record.seen === before) put(deps, { ...record, seen });
  });

/**
 * Whether a record is about whoever listens. Where nobody can tell, all that is
 * known is the app: that is enough when the app's own hook asks.
 */
function concerns({ sessions }, agent, listener, root) {
  const session = sessions[agent.id];
  if (session === listener) return true;
  if (root === null) return false;
  if (session === undefined) return agent.sessionIn({}) === undefined && Object.keys(sessions).length === 0;
  return session === null;
}

/** Whether something is owed; null where that cannot be said now. */
async function owes({ store, apps, keyOf }, { root, seen }) {
  // What lies there in the middle of a repair is neither the old app nor the new one.
  if (readRecord(store, keyOf(root))?.repair) return null;
  const app = await apps.inspect(root);
  if (app.kind !== "app" || app.root !== root) return null;
  return (await apps.written(root)) !== seen;
}

function wordsFor(records) {
  const places = new Map(records.map(({ root, lease }) => [root, lease]));
  const apps = [...places].map(([root, lease]) => `${JSON.stringify(root)}${lease ? ` (your lease: ${lease})` : ""}`).join(", ");
  return [
    `[nsh-app] A note of the nsh-app skill, before you stop. This app has changed, and no check has found it clean since: ${apps}.`,
    "Run `verify --phase after` for it as the skill says, until the code is `clean`; where `compared` is false, until none of your own errors is left.",
    "Stop without that only when the person has to decide something first, when they told you to leave it, or when it was not you who changed the app, and say in your answer that it was not checked.",
    "End with your whole answer to the person: they may see only the last one. This note comes once for a request.",
  ].join("\n");
}

/**
 * What a hook prints when an agent is about to stop; null is nothing. `root` is
 * the app whose own hook asks, null where the hook came with the skill. The
 * mark is made before a word is said, and without the mark none is; to one that
 * goes on for a hook already nothing is said at all, whatever it did meanwhile.
 */
export async function remind(deps, { id, input, root }) {
  const { agents, store, clock } = deps;
  const agent = agents.find((item) => item.id === id);
  if (!agent || switchedOffReminders(store)) return null;
  const heard = agent.heard(input);
  if (!heard) return null;
  const listener = heard.session === null ? "none" : hashOf(deps, id, heard.session);
  const owing = [];
  for (const name of store.list(WATCH)) {
    const record = recordAt(deps, name);
    if (!record || (root !== null && record.root !== root) || !concerns(record, agent, listener, root)) continue;
    const owed = await owes(deps, record);
    if (owed) owing.push(record);
    // The work is over. Whatever is written from here on is not this session's.
    else if (owed === false && record.settled) store.remove(name);
  }
  if (heard.held) return null;
  const mine = owing.filter((record) => store.create(`${TOLD}${record.id}-${listener}`, { at: clock.now() }));
  return mine.length > 0 ? agent.said(wordsFor(mine)) : null;
}
