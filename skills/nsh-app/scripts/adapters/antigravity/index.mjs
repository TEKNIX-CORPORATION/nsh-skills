import { conversation, hookSettings, textIn } from "../../lib/agent-hooks.mjs";

const ID = "antigravity";

export const createAntigravity = () => ({
  id: ID,
  sessionIn: (environment) => conversation(environment.ANTIGRAVITY_CONVERSATION_ID),
  heard(input) {
    const { hookEventName: event, terminationReason: reason, conversationId: session, continuationActive: held } = Object(input);
    // Any other reason is an error, a limit or somebody who stopped it.
    return event === "Stop" && reason === "NO_TOOL_CALL" ? { session: textIn(session), held: held === true } : null;
  },
  said: (text) => JSON.stringify({ decision: "continue", reason: text }),
  // It runs a hook in the folder these settings are in.
  wiring: hookSettings({
    id: ID,
    file: ".agents/hooks.json",
    keys: ["nsh-app", "Stop"],
    entry: { type: "command", command: `node ./hooks/nsh-app.mjs ${ID}`, timeout: 20 },
    trust: "Antigravity runs it once the folder is trusted.",
  }),
});
