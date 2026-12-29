// Put here by the nsh-app skill.
// Version 2.
// When an agent is about to stop, this asks the skill whether the app was
// changed and not checked since. Where the skill is not installed, or was
// never used on this app, it does nothing. The skill's `reminders --remove`
// takes it out again.
import { createHash } from "node:crypto";
import { existsSync, readFileSync, realpathSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const { env } = process;

/** Where the skill keeps what it remembers, as the skill itself finds it. A place that is another one in every folder or on every drive is none. */
function stateDirectory() {
  const own = env.NSH_SKILLS_STATE;
  if (own && path.isAbsolute(own) && (process.platform !== "win32" || path.parse(own).root.length > 1)) return own;
  if (process.platform === "win32") return path.join(env.LOCALAPPDATA ?? path.join(homedir(), "AppData", "Local"), "nsh-skills");
  const base = env.XDG_STATE_HOME;
  return path.join(base && path.isAbsolute(base) ? base : path.join(homedir(), ".local", "state"), "nsh-skills");
}

/** Where agents keep the skills that a person has installed for all projects, below their own folder. */
const AGENTS = [".agents", ".claude", ".codex", ".cursor", ".gemini", ".gemini/antigravity", ".grok"];

/** Where `at` leads in the end, or null. */
function real(at) {
  try {
    return realpathSync(at);
  } catch {
    return null;
  }
}

/**
 * The file to run, if it is that of the skill as the person has it installed.
 * What is remembered only says which: anybody may have written there. A copy in
 * a project is none, for an agent that is shut up in there can write it, and
 * what a hook runs is not shut up.
 */
function installed(entry) {
  const at = real(entry);
  return at !== null && AGENTS.some((agent) => real(path.join(homedir(), agent, "skills", "nsh-app", "scripts", "hook.mjs")) === at) ? at : null;
}

try {
  let root = path.dirname(realpathSync(fileURLToPath(import.meta.url)));
  while (!existsSync(path.join(root, "nsh.json")) && path.dirname(root) !== root) root = path.dirname(root);
  const key = createHash("sha256").update(root).digest("hex").slice(0, 16);
  const place = JSON.parse(readFileSync(path.join(stateDirectory(), "state", `place-${key}.json`), "utf8"));
  const entry = place.root === root ? installed(place.entry) : null;
  if (entry !== null) {
    process.argv = [process.execPath, entry, process.argv.at(-1), root];
    await import(pathToFileURL(entry).href);
  }
} catch {
  // Without a reminder the agent stops as it always did.
}
