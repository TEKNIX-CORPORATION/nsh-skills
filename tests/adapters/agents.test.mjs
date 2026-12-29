import assert from "node:assert/strict";
import { test } from "node:test";
import { createAntigravity } from "../../skills/nsh-app/scripts/adapters/antigravity/index.mjs";
import { createClaudeCode } from "../../skills/nsh-app/scripts/adapters/claude-code/index.mjs";
import { createCodex } from "../../skills/nsh-app/scripts/adapters/codex/index.mjs";
import { createCursor } from "../../skills/nsh-app/scripts/adapters/cursor/index.mjs";
import { createGeminiCli } from "../../skills/nsh-app/scripts/adapters/gemini-cli/index.mjs";
import { createGrokBuild } from "../../skills/nsh-app/scripts/adapters/grok-build/index.mjs";
import { createFakeAgent } from "../fakes/world.mjs";

/**
 * The same questions put to every agent and to the fake that stands in for
 * them. `stop` is what a hook is given at the ordinary end of a turn: seen in
 * a real run on 2026-12-29 where `seen`, and otherwise as its maker documents it.
 */
const claudeLike = { session_id: "s-1", cwd: "/work/app", hook_event_name: "Stop", stop_hook_active: false, last_assistant_message: "Done." };
const AGENTS = [
  {
    agent: createClaudeCode(), seen: true,
    stop: { ...claudeLike, transcript_path: "/t.jsonl", permission_mode: "default", background_tasks: [], session_crons: [] },
    held: { stop_hook_active: true },
    quiet: [{ hook_event_name: "SubagentStop" }, { permission_mode: "plan" }, { background_tasks: [{ id: "1", type: "subagent", status: "running" }] }, { background_tasks: [{ type: "shell", command: "node '/s k/scripts/nsh-app.mjs' verify --phase after" }] }],
    aloud: [{ background_tasks: [{ type: "shell", command: "nsh run dev" }, { type: "monitor", command: "tail -f log" }, null, "x"] }, { background_tasks: "none" }],
    said: { decision: "block", reason: "go on" },
    traces: [[{ CLAUDE_CODE_SESSION_ID: "s-1", CLAUDECODE: "1" }, "s-1"], [{ CLAUDECODE: "1" }, null]],
  },
  {
    agent: createCodex(), seen: true,
    stop: { ...claudeLike, turn_id: "t-1", transcript_path: null, model: "m", permission_mode: "default" },
    held: { stop_hook_active: true },
    quiet: [{ hook_event_name: "PreToolUse" }, { hook_event_name: undefined }],
    aloud: [],
    said: { decision: "block", reason: "go on" },
    traces: [[{ CODEX_THREAD_ID: "s-1" }, "s-1"], [{ CODEX_SESSION_ID: "s-1" }, "s-1"], [{ CODEX_THREAD_ID: "", CODEX_SESSION_ID: "s-1" }, "s-1"]],
  },
  {
    agent: createAntigravity(), seen: true,
    stop: { conversationId: "s-1", rootConversationId: "s-1", hookEventName: "Stop", terminationReason: "NO_TOOL_CALL", continuationActive: false, fullyIdle: true, error: "", executionNum: 0, workspacePaths: ["/work/app"], cwd: "/work/app" },
    held: { continuationActive: true },
    quiet: [{ terminationReason: "ERROR" }, { terminationReason: undefined }, { hookEventName: "PreToolUse" }],
    // It does not say what is still running: that may be the app somebody tries out.
    aloud: [{ fullyIdle: false }],
    said: { decision: "continue", reason: "go on" },
    traces: [[{ ANTIGRAVITY_CONVERSATION_ID: "s-1" }, "s-1"]],
  },
  {
    agent: createGeminiCli(), seen: false,
    stop: { session_id: "s-1", transcript_path: "/t.json", cwd: "/work/app", hook_event_name: "AfterAgent", timestamp: "2026-12-29T00:00:00Z", prompt: "p", prompt_response: "r", stop_hook_active: false },
    held: { stop_hook_active: true },
    quiet: [{ hook_event_name: "BeforeAgent" }],
    aloud: [],
    said: { decision: "deny", reason: "go on" },
    traces: [[{ GEMINI_CLI: "1" }, null]],
  },
  {
    agent: createGrokBuild(), seen: false,
    stop: { hookEventName: "stop", sessionId: "s-1", cwd: "/work/app", workspaceRoot: "/work/app", permissionMode: "default", promptId: "p", reason: "end_turn", stopHookActive: false, backgroundTasks: [], sessionCrons: [] },
    held: { stopHookActive: true },
    quiet: [{ reason: "shutdown" }, { reason: undefined }, { permissionMode: "plan" }, { hookEventName: "subagent_stop" }, { backgroundTasks: [{ type: "subagent" }] }, { backgroundTasks: [{ type: "shell", command: "node nsh-app.mjs verify" }] }],
    aloud: [{ backgroundTasks: [{ type: "shell", command: "nsh run dev" }] }],
    said: { decision: "block", reason: "go on" },
    traces: [[{ GROK_SESSION_ID: "s-1", GROK_AGENT: "1" }, "s-1"], [{ GROK_AGENT: "1" }, null]],
  },
  {
    agent: createCursor(), seen: false,
    stop: { conversation_id: "s-1", generation_id: "g", hook_event_name: "stop", workspace_roots: ["/work/app"], status: "completed", loop_count: 0 },
    held: { loop_count: 1 },
    quiet: [{ status: "aborted" }, { status: "error" }, { status: undefined }, { conversation_id: undefined }, { conversation_id: 7 }],
    aloud: [],
    said: { followup_message: "go on" },
    traces: null,
  },
  {
    agent: createFakeAgent("one"), seen: false,
    stop: { event: "stop", session: "s-1" },
    held: { held: true },
    quiet: [{ event: "start" }, { busy: true }],
    aloud: [],
    said: { goOn: "go on" },
    traces: [[{ ONE_SESSION: "s-1" }, "s-1"]],
  },
];
/** What a hook of one agent is given in the place of another's. */
const FOREIGN = [null, undefined, "", "stop", 7, true, [], {}, { hook_event_name: null }, { session_id: "s-1" }];

for (const { agent, stop, held, quiet, aloud, said, traces } of AGENTS) {
  test(`${agent.id} keeps the contract of an agent`, () => {
    assert.match(agent.id, /^[a-z-]+$/);
    assert.deepEqual(agent.heard(stop), { session: "s-1", held: false });
    assert.deepEqual(agent.heard({ ...stop, ...held }), { session: "s-1", held: true });
    for (const change of quiet) assert.equal(agent.heard({ ...stop, ...change }), null, JSON.stringify(change));
    for (const change of aloud) assert.deepEqual(agent.heard({ ...stop, ...change }), { session: "s-1", held: false }, JSON.stringify(change));
    for (const input of FOREIGN) assert.equal(agent.heard(input), null, JSON.stringify(input));
    assert.deepEqual(JSON.parse(agent.said("go on")), said);
    const odd = 'a "b"\n`c` $(d) \\ é';
    assert.ok(Object.values(JSON.parse(agent.said(odd))).includes(odd));
    assert.equal(agent.said("go\non").includes("\n"), false, "one line");
    if (traces === null) assert.equal(agent.sessionIn({ CLAUDECODE: "1", TERM_PROGRAM: "vscode" }), undefined);
    else {
      assert.equal(agent.sessionIn({}), null);
      for (const [environment, session] of traces) assert.deepEqual(agent.sessionIn(environment), { session }, JSON.stringify(environment));
      const [[first]] = traces;
      assert.equal(agent.sessionIn(Object.fromEntries(Object.keys(first).map((name) => [name, ""]))), null, "set to nothing is not set");
      for (const other of AGENTS.filter((item) => item.agent !== agent && item.traces)) assert.equal(agent.sessionIn(other.traces[0][0]), null, `${other.agent.id} is another one`);
    }
  });
}

test("no agent takes the account of another for its own, but for the two that speak alike", () => {
  const alike = [["claude-code", "codex"], ["codex", "claude-code"]];
  for (const { agent } of AGENTS) {
    for (const { agent: other, stop } of AGENTS.filter((item) => item.agent !== agent)) {
      if (alike.some(([one, two]) => one === agent.id && two === other.id)) continue;
      assert.equal(agent.heard(stop), null, `${agent.id} hears ${other.id}`);
    }
  }
});

const wired = AGENTS.map(({ agent }) => agent).filter(({ wiring }) => wiring);
const real = wired.filter(({ id }) => id !== "one");
const wiringOf = (id) => real.find((agent) => agent.id === id).wiring;
const commandsIn = (value) => (typeof value !== "object" || value === null ? [] : [...(typeof value.command === "string" ? [value.command] : []), ...Object.values(value).flatMap(commandsIn)]);

for (const { id, wiring } of wired) {
  test(`${id} keeps the contract of a wiring`, () => {
    const fresh = wiring.add(null);
    assert.ok(typeof fresh === "string" && fresh.endsWith("\n"));
    assert.equal(wiring.add(fresh), fresh, "once is enough");
    assert.equal(wiring.take(fresh), "", "nothing else was in it");
    assert.ok(!wiring.file.startsWith("/") && !wiring.file.includes(".."));
    for (const broken of ["broken"]) assert.deepEqual([wiring.add(broken), wiring.take(broken)], [null, null]);
  });
}

test("only the one whose hook comes with the skill has nothing to put into an app", () => {
  assert.deepEqual(AGENTS.filter(({ agent }) => agent.wiring === null).map(({ agent }) => agent.id), ["claude-code"]);
  assert.equal(new Set(real.map(({ wiring }) => wiring.file)).size, 5);
});

/** The list each agent's hooks are in, and whether each stands in a group. */
const PLACES = { codex: ["hooks", "Stop", true], antigravity: ["nsh-app", "Stop", false], "gemini-cli": ["hooks", "AfterAgent", true], "grok-build": ["hooks", "Stop", true], cursor: ["hooks", "stop", false] };
const theirs = (id, command = "./mine.sh") => (PLACES[id][2] ? { hooks: [{ type: "command", command }] } : { command });
const laid = (id, value, indent = 2) => JSON.stringify(value, null, indent);

test("what is there stays as it is to the letter, and comes back to it", () => {
  for (const { id, wiring } of real) {
    const [outer, event] = PLACES[id];
    const full = { note: 'a "b" \\ {[', number: 1.50, [outer]: { Other: [theirs(id, "a")], [event]: [theirs(id)] }, last: [[], {}, null] };
    const texts = {
      "their hook for the same moment": `${laid(id, full)}\n`,
      "four spaces and no last line break": laid(id, full, 4),
      tabs: laid(id, full, "\t"),
      "lines that end as on Windows": `${laid(id, full).replaceAll("\n", "\r\n")}\r\n`,
      "one line": laid(id, full, 0),
      "one line, spaced": '{ "a" : 1 , "b" : [ 1 , 2 ] }',
      "no hooks yet": '{\n  "a": 1\n}\n',
      "other hooks only": `${laid(id, { [outer]: { Other: [] }, z: 1 })}\n`,
      "a number as somebody wrote it": '{"n": 1.0e5, "u": "\\u00e9"}\n',
    };
    for (const [what, text] of Object.entries(texts)) {
      const added = wiring.add(text);
      assert.ok(added !== null && added !== text, `${id}: ${what}`);
      const before = JSON.parse(text);
      const after = JSON.parse(added);
      for (const key of Object.keys(before)) if (key !== outer && key !== "context") assert.deepEqual(after[key], before[key]);
      assert.deepEqual(after[outer][event].slice(0, -1), before[outer]?.[event] ?? [], `${id}: ${what}: theirs come first`);
      assert.equal(wiring.add(added), added, `${id}: ${what}: twice`);
      assert.equal(wiring.take(added), text, `${id}: ${what}: back`);
      assert.equal(wiring.take(text), text, `${id}: ${what}: nothing of ours in it`);
    }
  }
});

test("laid out as the rest of the file", () => {
  assert.equal(wiringOf("cursor").add('{\n\t"version": 1,\n\t"hooks": {\n\t\t"stop": [\n\t\t\t{ "command": "a" }\n\t\t]\n\t}\n}\n'), '{\n\t"version": 1,\n\t"hooks": {\n\t\t"stop": [\n\t\t\t{ "command": "a" },\n\t\t\t{\n\t\t\t\t"command": "node .agents/hooks/nsh-app.mjs cursor",\n\t\t\t\t"timeout": 20\n\t\t\t}\n\t\t]\n\t}\n}\n');
  const windows = wiringOf("codex").add('{\r\n  "a": 1\r\n}\r\n');
  assert.equal(/[^\r]\n/.test(windows), false, "no line ends in another way");
});

test("a file that nobody can add to is left alone", () => {
  for (const { id, wiring } of real) {
    const [outer, event] = PLACES[id];
    const texts = ["", " \n", '\uFEFF{"a":1}', '{\n  // mine\n  "a": 1\n}', '{"a":1,}', "[]", "null", "7", '"text"', "{", laid(id, { [outer]: [] }), laid(id, { [outer]: "x" }), laid(id, { [outer]: { [event]: {} } }), laid(id, { [outer]: { [event]: null } }), `{"${outer}":{"${event}":[]},"${outer}":{}}`];
    for (const text of texts) {
      assert.equal(wiring.add(text), null, `${id}: ${text}`);
      assert.ok([null, text].includes(wiring.take(text)), `${id}: ${text}`);
    }
  }
});

test("ours is what runs our file for this agent, and not what speaks of it", () => {
  for (const { id, wiring } of real) {
    const [outer, event] = PLACES[id];
    const [command] = commandsIn(JSON.parse(wiring.add(null)));
    const others = ["node lint.mjs --skip .agents/hooks/nsh-app.mjs", `echo .agents/hooks/nsh-app.mjs ${id}`, `node ./check.mjs hooks/nsh-app.mjs ${id}`, `node -e "console.log('hooks/nsh-app.mjs')" ${id}`, `node "$SOMEWHERE/.agents/hooks/nsh-app.mjs" ${id}`, `node tools/hooks/nsh-app.mjs ${id}`, "node .agents/hooks/nsh-app.mjs another", `${command} --more`, `${command} && true`, `cd app && ${command}`];
    const text = laid(id, { [outer]: { [event]: others.map((other) => theirs(id, other)) } });
    assert.equal(wiring.take(text), text, id);
    const added = JSON.parse(wiring.add(text));
    assert.deepEqual(commandsIn(added), [...others, command]);
  }
});

test("ours is replaced where it was written by another version, also twice there and in a group with one of theirs", () => {
  for (const { id, wiring } of real) {
    const [outer, event, grouped] = PLACES[id];
    const [command] = commandsIn(JSON.parse(wiring.add(null)));
    // The short ones have only ever been written in one way; what is beside the command may change.
    const old = id === "codex" ? `node -e "/* put here by nsh-app */import('./elsewhere.mjs')" ${id}` : command;
    const list = [theirs(id, old), theirs(id), theirs(id, old)];
    if (grouped) list.push({ matcher: "x", hooks: [{ command: "a" }, { command: old }, { command: "b" }] });
    const text = laid(id, { [outer]: { [event]: list } });
    const kept = ["./mine.sh", ...(grouped ? ["a", "b"] : [])];
    assert.deepEqual(commandsIn(JSON.parse(wiring.add(text))), [...kept, command], id);
    assert.deepEqual(commandsIn(JSON.parse(wiring.take(text))), kept, id);
    const alone = laid(id, { [outer]: { [event]: [theirs(id, old)] } });
    assert.equal(wiring.take(alone), "", id);
    assert.deepEqual(commandsIn(JSON.parse(wiring.add(alone))), [command], id);
  }
});

test("what the person has added to a file that was made for the hook stays when that goes", () => {
  for (const { id, wiring } of real) {
    const [outer, event] = PLACES[id];
    const made = JSON.parse(wiring.add(null));
    made[outer][event].push(theirs(id));
    made.mine = true;
    const text = laid(id, made);
    assert.equal(wiring.add(text), text, `${id}: ours is there, though not the last`);
    const left = JSON.parse(wiring.take(text));
    assert.deepEqual([left[outer][event], left.mine], [[theirs(id)], true], id);
    assert.equal(commandsIn(left).some((command) => command.includes("nsh-app.mjs")), false);
  }
});

test("the one that reads its own file of instructions only is shown the common one, unless the person has said what it reads", () => {
  const wiring = wiringOf("gemini-cli");
  const namesIn = (text) => JSON.parse(text).context?.fileName;
  assert.deepEqual(namesIn(wiring.add(null)), ["AGENTS.md", "GEMINI.md"]);
  const with_ = '{\n  "context": {\n    "discoveryMaxDirs": 20\n  }\n}\n';
  assert.deepEqual(JSON.parse(wiring.add(with_)).context, { discoveryMaxDirs: 20, fileName: ["AGENTS.md", "GEMINI.md"] });
  assert.equal(wiring.take(wiring.add(with_)), with_);
  for (const own of ['"NOTES.md"', '["AGENTS.md", "GEMINI.md"]', "[]", "null"]) {
    const text = `{\n  "context": {"fileName": ${own}}\n}\n`;
    const added = wiring.add(text);
    assert.deepEqual(namesIn(added), JSON.parse(own));
    assert.equal(wiring.add(added), added);
    assert.equal(wiring.take(added), text, "the setting was the person's, and stays");
  }
  // They have changed since what came with the hook.
  const changed = wiring.add(null).replace('"GEMINI.md"', '"NOTES.md"');
  assert.equal(wiring.add(changed), changed);
  assert.deepEqual(JSON.parse(wiring.take(changed)), { context: { fileName: ["AGENTS.md", "NOTES.md"] } });
  for (const text of ['{"context":"x"}', '{"context":[]}']) assert.equal(wiring.add(text), null);
});
