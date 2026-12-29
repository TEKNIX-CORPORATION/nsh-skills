import { conversation, textIn, willWake } from "../../lib/agent-hooks.mjs";

/** Its hook comes with the skill, in the head of SKILL.md, so nothing is put into an app for it. */
export const createClaudeCode = () => ({
  id: "claude-code",
  sessionIn: (environment) => conversation(environment.CLAUDE_CODE_SESSION_ID, environment.CLAUDECODE),
  heard(input) {
    const { hook_event_name: event, permission_mode: mode, session_id: session, stop_hook_active: held, background_tasks: tasks } = Object(input);
    if (event !== "Stop" || mode === "plan" || willWake(tasks)) return null;
    return { session: textIn(session), held: held === true };
  },
  said: (text) => JSON.stringify({ decision: "block", reason: text }),
  wiring: null,
});
