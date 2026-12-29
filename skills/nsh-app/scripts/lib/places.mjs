/** Where this skill keeps things outside the apps. assets/hook/nsh-app.mjs and lib/agent-hooks.mjs find the first of the two in the same way. */
import { homedir } from "node:os";
import path from "node:path";

/** The place the person has set for what is remembered. One that is not the same from every folder and drive is none. */
function ownPlace() {
  const at = process.env.NSH_SKILLS_STATE;
  return at && path.isAbsolute(at) && (process.platform !== "win32" || path.parse(at).root.length > 1) ? at : null;
}

function under(base, ...usual) {
  return path.join(base && path.isAbsolute(base) ? base : path.join(homedir(), ...usual), "nsh-skills");
}

/** What is remembered between commands. An agent's sandbox may have been told to let it write here, so that nothing that lies here is ever run. */
export function stateDirectory() {
  if (process.platform === "win32") return ownPlace() ?? under(process.env.LOCALAPPDATA, "AppData", "Local");
  return ownPlace() ?? under(process.env.XDG_STATE_HOME, ".local", "state");
}

/** What is run, and what may not be thrown away: versions of this skill, builds of the toolchain, tools, and the components of the person's own apps. No agent is ever asked to open it to its sandbox, and it does not move with the other, which somebody may have put where one can write. */
export function programDirectory() {
  if (process.platform === "win32") return under(process.env.APPDATA, "AppData", "Roaming");
  return under(process.env.XDG_DATA_HOME, ".local", "share");
}
