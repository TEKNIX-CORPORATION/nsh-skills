/** The adapters that a hook needs, which runs whenever an agent stops, and the programs that read this skill. What a hook takes along is installed and stays, so it is as little as it can be. */
import { createHash } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createAntigravity } from "./adapters/antigravity/index.mjs";
import { createClaudeCode } from "./adapters/claude-code/index.mjs";
import { createCodex } from "./adapters/codex/index.mjs";
import { createCursor } from "./adapters/cursor/index.mjs";
import { createFileLog } from "./adapters/file-log/index.mjs";
import { createGeminiCli } from "./adapters/gemini-cli/index.mjs";
import { createGrokBuild } from "./adapters/grok-build/index.mjs";
import { createLocalApp } from "./adapters/local-app/index.mjs";
import { createStateFiles } from "./adapters/state-files/index.mjs";
import { createSystemClock } from "./adapters/system-clock/index.mjs";
import { stateDirectory } from "./lib/places.mjs";

/** Where this copy lies itself. */
export const OWN = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
export const keyOf = (text) => createHash("sha256").update(text).digest("hex").slice(0, 16);

/** The programs that read this skill, and what is asked of them. Their hooks run what the person has installed, at `home`, and never a version that came later by itself. */
export const listening = (home) => ({
  agents: [createClaudeCode(), createCodex(), createAntigravity(), createGeminiCli(), createGrokBuild(), createCursor()],
  environment: process.env,
  entry: path.join(home, "scripts", "hook.mjs"),
});

export function composeHook() {
  const root = stateDirectory();
  const clock = createSystemClock();
  return { clock, log: createFileLog({ directory: path.join(root, "log"), clock }), store: createStateFiles(path.join(root, "state")), apps: createLocalApp({ aside: root }), keyOf, ...listening(OWN) };
}
