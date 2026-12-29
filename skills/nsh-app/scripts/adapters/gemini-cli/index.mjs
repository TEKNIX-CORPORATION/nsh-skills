import { conversation, hookSettings, SHIM, textIn } from "../../lib/agent-hooks.mjs";
import { withMember, without } from "../../lib/json-edit.mjs";

const ID = "gemini-cli";
const FILE = ".gemini/settings.json";
/** By itself it reads only its own file of instructions, and not the one that all the others read. */
const READS = { keys: ["context", "fileName"], names: ["AGENTS.md", "GEMINI.md"] };
const SAYS = "Asks for a check of the app before the agent stops.";
/** Says of the setting above that it came with the hook, and leaves with it. */
const SAYS_BOTH = `${SAYS} It came with context.fileName.`;

const settingsWith = (description) =>
  hookSettings({
    id: ID,
    file: FILE,
    keys: ["hooks", "AfterAgent"],
    grouped: true,
    // Here the time is in milliseconds.
    entry: { hooks: [{ name: "nsh-app", type: "command", command: `node ${SHIM} ${ID}`, timeout: 20_000, description }] },
    trust: "Gemini CLI runs it once the folder is trusted.",
  });

const [alone, both] = [SAYS, SAYS_BOTH].map(settingsWith);
const reads = (text) => READS.keys.reduce((value, key) => Object(value)[key], JSON.parse(text));

const wiring = {
  file: FILE,
  trust: alone.trust,
  add(text) {
    const bare = text === null ? "" : wiring.take(text);
    if (bare === null) return null;
    if (text !== null && reads(text) !== undefined && [alone, both].some((one) => one.add(text) === text)) return text;
    if (bare !== "" && reads(bare) !== undefined) return alone.add(bare);
    const added = both.add(bare || null);
    return added && withMember(added, READS.keys, READS.names);
  },
  take(text) {
    const came = alone.ours(text).some((hook) => hook.description === SAYS_BOTH);
    return alone.take(came && JSON.stringify(reads(text)) === JSON.stringify(READS.names) ? without(text, READS.keys) : text);
  },
};

export const createGeminiCli = () => ({
  id: ID,
  // Its commands do not say which conversation they belong to.
  sessionIn: (environment) => conversation(null, environment.GEMINI_CLI),
  heard(input) {
    const { hook_event_name: event, session_id: session, stop_hook_active: held } = Object(input);
    return event === "AfterAgent" ? { session: textIn(session), held: held === true } : null;
  },
  said: (text) => JSON.stringify({ decision: "deny", reason: text }),
  wiring,
});
