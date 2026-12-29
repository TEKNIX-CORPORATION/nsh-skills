import { conversation, hookSettings, SHIM, textIn, willWake } from "../../lib/agent-hooks.mjs";

const ID = "grok-build";

export const createGrokBuild = () => ({
  id: ID,
  sessionIn: (environment) => conversation(environment.GROK_SESSION_ID, environment.GROK_AGENT),
  heard(input) {
    const { hookEventName: event, reason, permissionMode: mode, sessionId: session, stopHookActive: held, backgroundTasks: tasks } = Object(input);
    // It tells of a conversation that is closed in the same way, with another reason.
    if (event !== "stop" || reason !== "end_turn" || mode === "plan" || willWake(tasks)) return null;
    return { session: textIn(session), held: held === true };
  },
  said: (text) => JSON.stringify({ decision: "block", reason: text }),
  wiring: hookSettings({
    id: ID,
    file: ".grok/hooks/nsh-app.json",
    keys: ["hooks", "Stop"],
    grouped: true,
    entry: { hooks: [{ type: "command", command: `node ${SHIM} ${ID}`, timeout: 20 }] },
    trust: "Grok runs it once the folder is trusted, with /hooks-trust.",
  }),
});
