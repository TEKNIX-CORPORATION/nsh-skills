/** The rules of an automatic repair: what counts as broken by an upgrade, what may be written back, what must stop it. */
import { counted, lostTests, newOnes } from "./findings.mjs";
import { parseVersion, satisfies } from "./version.mjs";

const TEST_FILE = /\.(test|spec)\.tsx?$/;
const SETTINGS = /(^|\/)tsconfig[^/]*\.json$/;
const TESTS = /\b(?:test|it)\s*\(|#\[(?:\w+::)?test\]/g;
const EXPECTATIONS = /\bexpect\s*\(|\bassert(?:_eq|_ne)?!\s*\(/g;
const ESCAPES = /\bas\s+any\b|@ts-(?:ignore|expect-error|nocheck)\b|\bnsh-app:\s*allow\b|#\[ignore\b/g;

export const sameEntry = (a, b) => (a === null || b === null ? a === b : a.hash === b.hash && a.mode === b.mode);

/** What two lists of files disagree on, as `{ name, before, after }`. */
export function differing(before, after) {
  const names = new Set([...Object.keys(before), ...Object.keys(after)]);
  return [...names]
    .sort()
    .map((name) => ({ name, before: before[name] ?? null, after: after[name] ?? null }))
    .filter((item) => !sameEntry(item.before, item.after));
}

/** Accepts this minor version and nothing beyond it, as the toolchain writes it itself. */
export function rangeFor(version) {
  const [major, minor] = parseVersion(version);
  return `^${major}.${minor}`;
}

/** The kept build the app last worked with, or the newest one it says it is made for. */
export function pickOld({ kept, build, range, clean }) {
  const usable = kept.filter((item) => item.id !== build && (range === null ? item.id === clean?.build : satisfies(range, item.version)));
  return usable.find((item) => item.id === clean?.build) ?? usable[0] ?? null;
}

/** Why a run says nothing about the app: the machine, the network or the clock stopped it. */
export function troubleIn(outcome) {
  const stopped = Object.values(outcome).find(({ ran, code }) => !ran && code !== "no_tests" && code !== "failed");
  return stopped?.code ?? null;
}

const errorsIn = (outcome) => Object.entries(outcome).flatMap(([step, { findings }]) => findings.filter((item) => item.severity === "error").map((item) => ({ ...item, step })));

/** A run on the old build, to hold a later one against. */
export function baselineFrom(outcome) {
  const errors = errorsIn(outcome);
  return {
    findings: counted(errors),
    reached: Object.keys(outcome).filter((step) => outcome[step].ran || outcome[step].code === "no_tests"),
    passed: outcome.test?.passed ?? [],
    builds: outcome.build?.ran === true && !errors.some((item) => item.step === "build"),
  };
}

/** A file of the repository as seen from the app inside it, which is how the checks name theirs. */
export function seenFrom(inTop, name) {
  const [from, to] = [inTop === "" ? [] : inTop.split("/"), name.split("/")];
  let shared = 0;
  while (shared < from.length && shared < to.length - 1 && from[shared] === to[shared]) shared += 1;
  return [...from.slice(shared).map(() => ".."), ...to.slice(shared)].join("/");
}

/** The steps an old build has said nothing about: whatever is found there may have been there before. */
export const blindTo = (baseline, steps) => steps.filter((step) => !baseline?.reached.includes(step));

/**
 * What still has to be put right. An error that was there on the old build is
 * not the upgrade's; a step the old build never finished has nothing to be
 * compared with, so all of its errors count.
 */
export function problemsIn(outcome, baseline) {
  const errors = errorsIn(outcome);
  const compared = (item) => baseline?.reached.includes(item.step) ?? false;
  const problems = [...errors.filter((item) => !compared(item)), ...newOnes(errors.filter(compared), baseline?.findings ?? {})];
  // Cut short, it says nothing about the tests it did not get to.
  if ((outcome.test?.ran || outcome.test?.code === "no_tests") && baseline?.reached.includes("test")) {
    for (const { file, name } of lostTests(baseline.passed, outcome.test)) problems.push({ step: "test", rule: "test_lost", severity: "error", file, line: null, text: name });
  }
  return { problems, earlier: errors.length - problems.filter((item) => errors.includes(item)).length, known: counted(errors), tests: outcome.test?.passed ?? [] };
}

const count = (text, pattern) => (text?.match(pattern) ?? []).length;
export const against = (rule, file, text) => ({ step: "rules", rule, severity: "error", file, line: null, text });

/** Changes that make an app look repaired rather than be it. */
export function refusedIn(changes, before, after) {
  const refused = [];
  for (const { name, after: now, before: then } of changes) {
    if (now === null) refused.push(against("file_removed", name, "removed"));
    else if (typeof now.mode !== "number" || (then !== null && typeof then.mode !== "number")) refused.push(against("link_changed", name, "a link was made or changed"));
    else if (SETTINGS.test(name)) refused.push(against("settings_changed", name, "the type checker's settings were changed"));
    const [old, text] = [before.get(name), after.get(name)];
    for (const [rule, pattern, what] of [["tests_removed", TESTS, "tests"], ["tests_weakened", EXPECTATIONS, "expectations"]]) {
      if (now !== null && count(text, pattern) < count(old, pattern)) refused.push(against(rule, name, `${what}: ${count(old, pattern)} before, ${count(text, pattern)} now`));
    }
    if (count(text, ESCAPES) > count(old, ESCAPES)) refused.push(against("check_silenced", name, "a check was silenced"));
  }
  return refused;
}

export const hasTests = (names) => names.some((name) => TEST_FILE.test(name));

/**
 * Directories a manifest names as libraries, and did not name before, without
 * a manifest among the files of the repository: they lie outside it, behind a
 * link, or in a place it ignores. The app would build here and nowhere else.
 */
export function strayDirectories({ before, after, files }) {
  const known = new Set(before.map(({ name, place }) => `${name}\n${place}`));
  const held = (file) => typeof files[file]?.mode === "number";
  const there = ({ name, place }) => place !== null && (held(place) || held(`${place === "" ? "" : `${place}/`}${name.slice(name.lastIndexOf("/") + 1)}`));
  return after.filter((item) => !known.has(`${item.name}\n${item.place}`) && !there(item));
}

/** Packages a manifest asks for by itself, beside the lock, and did not before, or not from there. What is fetched is compiled with the user's rights. */
export function strangePackages({ before, after, published }) {
  const known = new Set(before.map((item) => JSON.stringify(item)));
  return after.filter((item) => !known.has(JSON.stringify(item)) && !(item.from === "" && published.includes(item.package)));
}

/** Packages in the new lock that nobody has agreed to. */
export function reviewLock({ before, after, asked, trusted }) {
  if (after.state === "unreadable") return [{ name: "nsh.lock", code: "unreadable" }];
  return after.packages.flatMap((item) => {
    const old = before.packages.find((other) => other.name === item.name);
    if (old && old.origin !== item.origin) return [{ name: item.name, code: "origin_changed" }];
    // What it compiles runs with the user's rights during the build.
    if (old) return item.native && !old.native ? [{ name: item.name, code: "compiles_now" }] : [];
    return asked.includes(item.name) || item.origin.startsWith("path:") || trusted(item) ? [] : [{ name: item.name, code: "unknown" }];
  });
}

/** Whether a locked library is one of those chosen by hand, or passed the gate at this very commit. */
export function trustedBy({ published, chosen, records, originOf }) {
  return ({ name, origin, commit }) => {
    if (origin === "registry") return published.includes(name);
    if (chosen.some((item) => originOf(item.name) === origin && (!item.commit || item.commit === commit))) return true;
    // What the gate looks for in the code does not depend on the build it was tried on; that it builds is seen here.
    return records.some((item) => originOf(item.name) === origin && [item.approved, ...(item.earlier ?? [])].some((approved) => approved?.commit === commit));
  };
}

/** The part of the release notes that lies between two versions, newest first. */
export function notesBetween(releases, { from, range, to }) {
  const order = (version) => parseVersion(version).reduce((sum, part) => sum * 1e4 + part, 0);
  const start = from ?? releases.map((item) => item.version).find((version) => range !== null && satisfies(range, version)) ?? null;
  const upTo = releases.filter((item) => order(item.version) <= order(to));
  const wanted = start === null ? upTo.slice(0, 1) : upTo.filter((item) => order(item.version) > order(start));
  return wanted.map(({ version, text }) => `# ${version}\n\n${text}`).join("\n\n");
}
