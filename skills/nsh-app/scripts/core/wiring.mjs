/**
 * Puts the reminder into an app: a file that asks this skill, an entry in the
 * settings of each agent that runs it, and a line for those that read
 * instructions. What somebody else wrote there stays as it is, and what cannot
 * be added to is left alone and named.
 */
import { readRecord } from "./record.mjs";
import { remember, switchedOffReminders } from "./reminders.mjs";
import { appAt } from "./target.mjs";

/** Null where there is no such file, undefined where there is one that nobody can read. */
const read = (apps, root, name) => apps.read(root, [name]).then((texts) => texts.get(name)).catch(() => undefined);

/** Not text, or not in an encoding that would come back as it was. */
const garbled = (text) => /[\uFFFD\u0000]/.test(text);

/** The line at the end of a text, set apart, and the same text without it again. */
function withNote(text, line) {
  if (text === "") return `${line}\n`;
  const end = text.includes("\r\n") ? "\r\n" : "\n";
  return text.endsWith("\n") ? `${text}${end}${line}${end}` : `${text}${end}${end}${line}`;
}

/** Our line begins at the margin, names the skill and ends with the mark. One that only shows the mark to a reader is not ours. */
const ourNote = ({ skill, noteMark }) => new RegExp(`^(?=\\S).*\`${skill}\`.*${noteMark}[ \\t]*$`, "m");

function withoutNote(text, ours) {
  const from = text.search(ours);
  if (from < 0) return text;
  const next = text.indexOf("\n", from);
  const before = text.slice(0, from);
  // At the very end of a text without a last line break, both that were added stand before it.
  if (next < 0) return before.replace(/(\r?\n){1,2}$/, "");
  return withoutNote(before.replace(/(^|\n)\r?\n$/, "$1") + text.slice(next + 1), ours);
}

const offered = ({ keyOf }, root) => `offered-${keyOf(root)}`;

/** The number in our file. The first one had none. */
const versionOf = (text) => Number(/^\/\/ Version (\d+)\.$/m.exec(text)?.[1] ?? 1);

/** What the person may be asked about this app's reminder, once each: whether it may be put in where it is "missing", and whether an "old" one may be replaced. Null where there is nothing to ask, or where it could not be remembered that they were. */
export async function mayOffer(deps, root) {
  const { apps, store, reminding } = deps;
  if (switchedOffReminders(store)) return null;
  const [asked, own] = [store.read(offered(deps, root)), versionOf(reminding.shimText)];
  if (asked && (asked.version ?? 1) >= own) return null;
  const there = await read(apps, root, reminding.shim);
  const question = there === null && !asked ? "missing" : there?.startsWith(reminding.shimMark) && versionOf(there) < own ? "old" : null;
  return question !== null && store.writable() ? question : null;
}

export const markOffered = (deps, root) => deps.store.write(offered(deps, root), { at: deps.clock.now(), version: versionOf(deps.reminding.shimText) });

/** What there is to write, each with how it is changed: the file first, for the entries run it, and the lines last. */
function parts({ agents, reminding }) {
  const { shim, shimText, shimMark, note, noteMark, skill, made, others } = reminding;
  const line = `${note} ${noteMark}`;
  /** Whether a text speaks of the skill already, or sends its reader to the one that does. */
  const says = (text) => new RegExp(`(?<![\\w-])${skill}(?![\\w-])|@(\\./)?${made.replace(".", "\\.")}\\b`).test(text);
  const file = {
    name: shim,
    // Somebody else in the team may have a newer copy of the skill.
    add: (text) => (text === null ? shimText : !text.startsWith(shimMark) ? false : versionOf(text) > versionOf(shimText) ? text : shimText),
    take: (text) => (text.startsWith(shimMark) ? "" : text),
  };
  const settings = agents.filter(({ wiring }) => wiring).map(({ wiring }) => ({ name: wiring.file, ...wiring }));
  const lines = [made, ...others].map((name) => ({
    name,
    add: (text) => (text === null ? (name === made ? withNote("", line) : undefined) : says(text) ? text : withNote(text, line)),
    take: (text) => withoutNote(text, ourNote(reminding)),
  }));
  return { file, settings, lines };
}

export async function reminders(deps, { target, remove, job }) {
  const { apps, store, keyOf, lockFor } = deps;
  const { app } = await appAt(apps, target);
  if (app.kind !== "app") return { status: "failed", code: app.kind === "none" ? "not_an_app" : "fix_manifest" };
  if (!remove && switchedOffReminders(store)) return { status: "failed", code: "switched_off" };
  if (!store.writable()) return { status: "failed", code: "state_unwritable" };
  const key = keyOf(app.root);
  // The files of an app that is being repaired belong to the repair.
  if (readRecord(store, key)?.repair) return { status: "failed", code: "repair_open" };
  const lock = lockFor(`reminders-${key}`);
  if (!lock.acquire(job)) return { status: "failed", code: "busy" };
  try {
    return await (remove ? takeAway : putIn)(deps, app.root);
  } finally {
    lock.release(job);
  }
}

/** One file changed by `how`: "same", "done", or why it was left. */
async function change({ apps }, root, name, how) {
  const from = await read(apps, root, name);
  if (from === undefined || (from !== null && garbled(from))) return "unreadable";
  const to = how(from);
  if (to === undefined || to === from) return "same";
  if (to === false) return "not_ours";
  if (to === null) return "unreadable";
  const revised = await apps.revise(root, name, { from, to: to === "" ? null : to });
  return revised.ok ? "done" : revised.code;
}

const fine = (result) => ["same", "done"].includes(result);

const answer = (code, results, more = {}) => {
  const left = results.filter(([, result]) => !fine(result)).map(([file, why]) => ({ file, code: why }));
  const files = results.filter(([, result]) => result === "done").map(([file]) => file);
  return { status: left.length > 0 ? "degraded" : "ok", code: left.length > 0 ? "partly" : files.length > 0 ? code : "nothing_to_do", files, left, ...more };
};

async function putIn(deps, root) {
  const { file, settings, lines } = parts(deps);
  remember(deps, root);
  const results = [[file.name, await change(deps, root, file.name, file.add)]];
  const trust = [];
  // Nothing is told to run a file that is not there, or that is somebody else's.
  for (const { name, add, trust: asks } of fine(results[0][1]) ? settings : []) {
    const result = await change(deps, root, name, add);
    results.push([name, result]);
    if (result === "done" && asks) trust.push(asks);
  }
  for (const { name, add } of lines) results.push([name, await change(deps, root, name, add)]);
  return answer("added", results, { trust, hooks_run: deps.reminding.runs(deps.entry) });
}

async function takeAway(deps, root) {
  const { file, settings, lines } = parts(deps);
  const results = [];
  /** Whether `sign` is still in there afterwards, or nobody can tell. */
  const drop = async ({ name, take }, sign) => {
    const result = await change(deps, root, name, (text) => (text === null ? undefined : take(text)));
    const now = await read(deps.apps, root, name);
    const left = now === undefined || (now !== null && now.includes(sign));
    const ours = typeof now === "string" && ![null, now].includes(take(now));
    // What cannot be changed and does not speak of it holds nothing of ours.
    if (left || ours || fine(result)) results.push([name, ours && fine(result) ? "changed_meanwhile" : result]);
    return left;
  };
  for (const line of [...lines].reverse()) await drop(line, deps.reminding.noteMark);
  let used = false;
  // Also a hook of the person's own may have come to run the file.
  for (const one of settings) used = (await drop(one, file.name.split("/").at(-1))) || used;
  if (used) results.push([file.name, "still_used"]);
  else await drop(file, deps.reminding.shimMark);
  return answer("removed", results);
}
