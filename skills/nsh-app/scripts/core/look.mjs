/**
 * How far an app is from shared blocks, as it lies there. For whoever wants to
 * know and not to change anything: nothing is noted or held, and nothing in the
 * app is written. The reader itself may have to be fetched first.
 */
import { shown } from "./findings.mjs";
import { appAt } from "./target.mjs";
import { auditStep, beingRepaired } from "./verify.mjs";

/** All of an ordinary app at once: the reader has asked for it and does not come back after each edit. */
const MOST_LISTED = 100;
const MOST_FILES = 12;

/** One line of code may break a rule several times over; for a person that is one place. */
const placesOf = (findings) => new Set(findings.map(({ file, line }) => `${file}\n${line}`)).size;

function byFile(findings) {
  const names = [...new Set(findings.map(({ file }) => file))];
  const counted = names.map((file) => [file, placesOf(findings.filter((item) => item.file === file))]).sort(([one, a], [other, b]) => b - a || (one < other ? -1 : 1));
  return { files: Object.fromEntries(counted.slice(0, MOST_FILES)), more_files: Math.max(0, counted.length - MOST_FILES) };
}

export async function look(deps, { target, rule }) {
  const { apps, auditRules, keyOf, store } = deps;
  if (rule !== null && !Object.hasOwn(auditRules.fixes, rule)) return { status: "failed", code: "bad_request" };
  const { app } = await appAt(apps, target);
  if (app.kind === "none") return { status: "ok", code: "nothing_to_do" };
  if (app.kind !== "app") return { status: "degraded", code: "fix_manifest" };
  // What reads the app is kept beside the state, and works there.
  if (!store.writable()) return { status: "failed", code: "state_unwritable" };
  if (beingRepaired(deps, keyOf(app.root))) return { status: "degraded", code: "repair_open" };
  const { ran, code: trouble, findings: all, apart = [] } = await auditStep(deps, app.root, { phase: "after", note: null });
  const findings = all.filter((item) => rule === null || item.rule === rule);
  const names = [...new Set(findings.map((item) => item.rule))];
  const rules = names.map((name) => [name, findings.filter((item) => item.rule === name)]).map(([name, own]) => [name, { places: placesOf(own), ...byFile(own), fix: auditRules.fixes[name] }]);
  const groups = shown(findings.map((item) => ({ ...item, step: "audit" }))).map(({ rule: name, file, lines, count, text }) => ({ rule: name, file, lines, count, text }));
  const found = !ran ? "partly_looked" : findings.length > 0 ? "found" : "nothing_found";
  return {
    status: ran ? "ok" : "degraded",
    code: found,
    audit: trouble ?? "done",
    app: app.root,
    places: placesOf(findings),
    apart: apart.slice(0, MOST_FILES),
    more_apart: Math.max(0, apart.length - MOST_FILES),
    rules: Object.fromEntries(rules.sort(([, a], [, b]) => b.places - a.places)),
    found: groups.slice(0, MOST_LISTED),
    more: Math.max(0, groups.length - MOST_LISTED),
  };
}
