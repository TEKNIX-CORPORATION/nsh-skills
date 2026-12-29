// Put here by the nsh-app skill. When an agent is about to stop, this asks the
// skill whether the app was changed and not checked since. Where the skill is
// not installed, or was never used on this app, it does nothing. The skill's
// `reminders --remove` takes it out again.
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

try {
  let root = path.dirname(realpathSync(fileURLToPath(import.meta.url)));
  while (!existsSync(path.join(root, "nsh.json")) && path.dirname(root) !== root) root = path.dirname(root);
  const key = createHash("sha256").update(root).digest("hex").slice(0, 16);
  // Only the copy of the skill that this person has used on this app is run, never one that the repository names.
  const place = JSON.parse(readFileSync(path.join(stateDirectory(), "state", `place-${key}.json`), "utf8"));
  if (place.root === root) {
    process.argv = [process.execPath, place.entry, process.argv.at(-1), root];
    await import(pathToFileURL(place.entry).href);
  }
} catch {
  // Without a reminder the agent stops as it always did.
}
