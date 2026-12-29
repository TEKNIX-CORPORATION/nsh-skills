import { buildId, satisfies } from "./version.mjs";

export const INTENTS = ["read", "change", "create", "update"];

/** The question at the end of the work, by how the app's reminder is. */
const QUESTIONS = { missing: "offer_reminders", old: "renew_reminders" };

/** Whether the daily update may run before this piece of work. */
export function mayUpdate({ intent, app, record }) {
  if (intent === "read") return false;
  if (app.kind === "none" && intent === "change") return false;
  return !record?.repair;
}

/** Whether what came of the last repair still stands: the same day, toolchain and versions. */
function holds(verdict, { toolchain, pins, day }) {
  return Boolean(verdict) && verdict.day === day && verdict.pins === pins && verdict.failedOn === buildId(toolchain);
}

/**
 * What to do first, in order. The agent follows the list, then does what the
 * user asked. `path` is the executable every command for this app must use.
 */
export function decide(facts) {
  const { intent, app, record, toolchain, update } = facts;
  const path = toolchain?.path ?? null;
  // What is said about an app is said about the build that its checks run with, also when it is time to try the newer one again.
  if (intent === "read") return { steps: ["read_only"], path: facts.usable ? record.fallback.path : path };
  if (app.kind === "none" && intent === "change") return { steps: [facts.several?.length > 0 ? "which_app" : "nothing_to_do"], path };

  const repair = record?.repair ?? null;
  if (intent === "update") return { steps: [repair !== null ? "report_blocked_update" : "report_update"], path };

  const steps = [];
  // Its files are neither the old ones nor the new ones: nothing else can be done with it first.
  if (repair?.state === "conflict") return { steps: ["report_conflict"], path };
  if (repair !== null) return { steps: ["resume_repair", "proceed"], path: repair.path ?? path };
  if (!toolchain) return { steps: ["report_missing_toolchain"], path: null };
  if (update.state === "running") steps.push("update_continues");
  if (app.kind === "broken" || app.rangeInvalid) return { steps: [...steps, "fix_manifest", "proceed"], path };

  // A question for the end, and only where nothing else has to be settled first.
  const work = facts.offer ? ["proceed", QUESTIONS[facts.offer]] : ["proceed"];
  if (app.kind === "app") {
    if (facts.usable && holds(record?.fallback, facts)) return { steps: [...steps, "use_fallback", ...work], path: record.fallback.path };
    if (holds(record?.unfit, facts)) return { steps: [...steps, "report_unfit", ...work], path };
    const fits = app.range === null ? true : satisfies(app.range, toolchain.version);
    // Also where a repair has put its files into the app and nobody could look at the result.
    const unseen = record?.clean ? record.clean.unchecked === true || record.clean.build !== buildId(toolchain) : false;
    if (!fits || unseen || record?.fallback || record?.unfit) return { steps: [...steps, "repair", "proceed"], path };
  }
  return { steps: [...steps, ...work], path };
}
