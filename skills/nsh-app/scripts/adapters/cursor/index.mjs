import { hookSettings, SHIM, textIn } from "../../lib/agent-hooks.mjs";

const ID = "cursor";

export const createCursor = () => ({
  id: ID,
  // Nothing in its commands tells them from those of a terminal that merely stands in its window.
  sessionIn: () => undefined,
  heard(input) {
    const { status, conversation_id: session, loop_count: rounds } = Object(input);
    // Others read its settings, too, and speak another language: they have a hook of their own.
    return status === "completed" && textIn(session) ? { session, held: rounds > 0 } : null;
  },
  said: (text) => JSON.stringify({ followup_message: text }),
  wiring: hookSettings({
    id: ID,
    file: ".cursor/hooks.json",
    keys: ["hooks", "stop"],
    base: { version: 1 },
    entry: { command: `node ${SHIM} ${ID}`, timeout: 20 },
    trust: "Cursor runs it once the workspace is trusted.",
  }),
});
