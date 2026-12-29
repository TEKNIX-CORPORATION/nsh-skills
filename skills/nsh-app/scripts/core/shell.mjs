/**
 * What stands between an agent and the version of this skill that is run. This
 * part comes with the installed copy and changes only with it, so it knows as
 * little as it can: it brings newer versions, chooses one, hands the words on
 * and says which one has answered. What the words mean is the version's.
 *
 * `run({ v, words, home, until, skill, open })` is what every version offers,
 * for good: a copy that is installed somewhere cannot be changed from here.
 * It gives `{ answer, told, keep }`: what to print, what to do once that is
 * out, and which versions somebody still needs.
 */
import { renew, switchedOff } from "./renew.mjs";
import { choices, compare, named, tidy } from "./releases.mjs";

const HEARD = "skill-heard";
/** Whoever runs this is told to give it two minutes. By then nothing more is asked of the network, so that there is time left to look once more and to answer. */
const NETWORK_MS = 90_000;
/** Requests that a newer version is fetched for. */
const RENEWING = ["change", "create", "update"];

export const FAILED = { v: 1, status: "failed", code: "internal_error" };

/** The words an agent has given, and the version it means by them. */
function split(given) {
  return given[0] === "--as" && given.length > 1 ? { as: given[1], words: given.slice(2) } : { as: null, words: given };
}

const after = (words, name) => (words.includes(name) ? words[words.indexOf(name) + 1] : undefined);

const isResult = (result) => typeof result?.answer === "object" && result.answer !== null && typeof result.answer.status === "string";
const listOf = (value, type) => (Array.isArray(value) ? value.filter((item) => typeof item === type) : []);

export async function serve(deps, given) {
  const { store, clock, home, editions, installed, commandFor, reinstall, log } = deps;
  const { as, words } = split(given);
  const starting = words[0] === "start";
  const until = starting ? clock.now() + NETWORK_MS : null;
  const renewing = starting && RENEWING.includes(after(words, "--intent")) && !words.includes("--no-update");
  const force = words.includes("--force") || after(words, "--intent") === "update";
  let renewed = { state: switchedOff(store) ? "off" : "current", code: null, from: null };
  if (renewing) renewed = await renew(deps, { force, job: deps.newJob() });

  const about = (entry) => ({ version: entry.name, guide: entry.guide, command: commandFor(entry.name) });
  /** Runs one version with these words; null when it does not even load. */
  const runner = async (entry, { open }) => {
    const run = await editions.load(entry.file);
    return run && ((its) => run({ v: 1, words: its, home, until, skill: about(entry), open }));
  };
  let handedTo = null;
  /** For work that another version has begun. That one hands nothing on. */
  const open = async (name) => {
    const entry = await named(deps, name);
    const run = entry && (await runner(entry, { open: async () => null }));
    return (
      run &&
      (async (its) => {
        const given = await run(its);
        handedTo = entry;
        return given;
      })
    );
  };

  async function* wanted() {
    const own = starting || as === null ? null : await named(deps, as);
    if (own) yield own;
    for await (const entry of choices(deps)) if (entry.name !== own?.name) yield entry;
  }
  let result = null;
  let used = null;
  let tried = false;
  for await (const entry of wanted()) {
    const run = await runner(entry, { open });
    if (!run) {
      tried = true;
      continue;
    }
    used = entry;
    try {
      const given = await run(words);
      if (!isResult(given)) throw new Error("no answer");
      result = given;
      break;
    } catch (error) {
      log.write("skill", `${entry.name}: ${String(error?.stack ?? error)}`);
      tried = true;
      // Any other command may have begun what it is for, and must not be begun once more by another version.
      if (!starting) break;
    }
  }
  if (!result) return { answer: { ...FAILED, log: log.path() }, told: [] };

  const told = listOf(result.told, "function");
  if (starting) told.push(() => tidy(deps, listOf(result.keep, "string")));
  // Which version that was is said here and by nobody else.
  const { v, status, code, skill: ignored, ...facts } = result.answer;
  const answer = { v: 1, status, code };
  // An older version answers in words that every guide after it still has. One that is newer than the guide may not.
  if (handedTo && compare(handedTo.version, used.version) > 0) used = handedTo;
  if (!starting && used.name === as) return { answer: { ...answer, ...facts }, told };

  // What was brought and then did not run is no update.
  const { state, code: why, from } = tried && renewed.state === "updated" ? { state: "unavailable", code: "does_not_run", from: null } : renewed;
  const skill = { state, code: why, from, ...about(used) };
  if (compare(installed.version, used.needs) < 0 && store.read(HEARD)?.installed !== used.needs) {
    skill.reinstall = reinstall;
    told.push(() => store.write(HEARD, { installed: used.needs }));
  }
  return { answer: { ...answer, skill, ...facts }, told };
}
