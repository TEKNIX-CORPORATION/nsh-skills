import { conversation, fromAnywhere, hookSettings, textIn } from "../../lib/agent-hooks.mjs";

const ID = "codex";

export const createCodex = () => ({
  id: ID,
  sessionIn: (environment) => conversation(textIn(environment.CODEX_THREAD_ID) ?? environment.CODEX_SESSION_ID),
  heard(input) {
    const { hook_event_name: event, session_id: session, stop_hook_active: held } = Object(input);
    return event === "Stop" ? { session: textIn(session), held: held === true } : null;
  },
  said: (text) => JSON.stringify({ decision: "block", reason: text }),
  // It runs a hook in the folder it was opened in, which may be one inside the app.
  wiring: hookSettings({
    id: ID,
    file: ".codex/hooks.json",
    keys: ["hooks", "Stop"],
    grouped: true,
    entry: { hooks: [{ type: "command", command: fromAnywhere(ID), timeout: 20 }] },
    trust: "Codex runs it once the project is trusted and the hook itself is, in /hooks.",
  }),
});
