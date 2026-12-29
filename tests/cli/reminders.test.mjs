import assert from "node:assert/strict";
import { execFile, spawn } from "node:child_process";
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, renameSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, test } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { layDistribution, linkInto } from "../fakes/stub-toolchain.mjs";

/** The real commands: what a session leaves behind, the hooks put into an app, and each run as its agent would run it. */

const SKILL = fileURLToPath(new URL("../../skills/nsh-app/", import.meta.url));
const SCREEN = 'import { mount, View } from "nsh";\nmount(() => <View class="p-4" />);\n';
let box;
let home;
let app;
let state;
const put = (file, text) => {
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, text);
};
const lay = (at) => {
  put(path.join(at, "nsh.json"), JSON.stringify({ name: "Shop", nsh: ">=0.11" }));
  put(path.join(at, "App.tsx"), SCREEN);
  mkdirSync(path.join(at, "src", "deep"), { recursive: true });
};

beforeEach(() => {
  box = realpathSync(mkdtempSync(path.join(tmpdir(), "nsh remind ")));
  home = path.join(box, "home");
  linkInto(path.join(box, "bin"), layDistribution(path.join(home, ".nsh"), { version: "0.11.1" }));
  app = path.join(home, "work", `the $(shop)'s "app"`);
  lay(app);
  state = path.join(home, ".local", "state", "nsh-skills");
  put(path.join(state, "state", "settings.json"), '{"discovery":false,"guides":false}');
});
afterEach(() => rmSync(box, { recursive: true, force: true }));

const environment = (more = {}) => ({ HOME: home, PATH: `${path.join(box, "bin")}:${path.dirname(process.execPath)}:/usr/bin:/bin`, ...more });

function call(words, { env = {}, skill = SKILL } = {}) {
  const options = { cwd: app, env: environment(env), encoding: "utf8" };
  return new Promise((resolve, reject) => {
    execFile(process.execPath, [path.join(skill, "scripts", "nsh-app.mjs"), ...words], options, (error, stdout, stderr) => (error ? reject(error) : resolve({ ...JSON.parse(stdout), stderr })));
  });
}

/** Runs a hook the way an agent does: a line for the shell, and the input on its way in. */
function hook(command, input, { cwd = app, env = {}, open = false } = {}) {
  return new Promise((resolve) => {
    const child = spawn("/bin/sh", ["-c", command], { cwd, env: environment(env) });
    const out = { stdout: "", stderr: "" };
    for (const name of ["stdout", "stderr"]) child[name].on("data", (text) => (out[name] += text));
    child.stdin.on("error", () => {});
    child.on("close", (code) => resolve({ code, ...out }));
    if (input !== undefined) child.stdin.write(typeof input === "string" ? input : JSON.stringify(input));
    if (!open) child.stdin.end();
  });
}
const quiet = { code: 0, stdout: "", stderr: "" };
const edit = (text, at = app) => writeFileSync(path.join(at, "App.tsx"), `${SCREEN}// ${text}\n`);
const settings = (name) => JSON.parse(readFileSync(path.join(app, name), "utf8"));

/** For each agent: its environment and input, where it runs the hook, and the command as it stands in its settings. */
const AGENTS = {
  codex: {
    env: { CODEX_THREAD_ID: "s-1" },
    input: { session_id: "s-1", hook_event_name: "Stop", stop_hook_active: false },
    from: ["", "src/deep"],
    command: () => settings(".codex/hooks.json").hooks.Stop[0].hooks[0].command,
    text: ({ decision, reason }) => decision === "block" && reason,
  },
  antigravity: {
    env: { ANTIGRAVITY_CONVERSATION_ID: "s-1" },
    input: { conversationId: "s-1", hookEventName: "Stop", terminationReason: "NO_TOOL_CALL", continuationActive: false },
    from: [".agents"],
    command: () => settings(".agents/hooks.json")["nsh-app"].Stop[0].command,
    text: ({ decision, reason }) => decision === "continue" && reason,
  },
  "gemini-cli": {
    env: { GEMINI_CLI: "1" },
    input: { session_id: "s-1", hook_event_name: "AfterAgent", stop_hook_active: false },
    from: [""],
    command: () => settings(".gemini/settings.json").hooks.AfterAgent[0].hooks[0].command,
    text: ({ decision, reason }) => decision === "deny" && reason,
  },
  "grok-build": {
    env: { GROK_SESSION_ID: "s-1" },
    input: { sessionId: "s-1", hookEventName: "stop", reason: "end_turn", stopHookActive: false, backgroundTasks: [] },
    from: [""],
    command: () => settings(".grok/hooks/nsh-app.json").hooks.Stop[0].hooks[0].command,
    text: ({ decision, reason }) => decision === "block" && reason,
  },
  cursor: {
    env: {},
    input: { conversation_id: "s-1", hook_event_name: "stop", status: "completed", loop_count: 0 },
    from: [""],
    command: () => settings(".cursor/hooks.json").hooks.stop[0].command,
    text: ({ followup_message }) => followup_message,
  },
};

test("each agent is reminded by the command that stands in the app, from where it runs it", async () => {
  assert.equal((await call(["reminders"])).code, "added");
  for (const [id, { env, input, from, command, text }] of Object.entries(AGENTS)) {
    for (const place of from) {
      const session = `${id}-${place.length}`;
      const [own] = Object.keys(env);
      const named = JSON.parse(JSON.stringify(input).replaceAll("s-1", session));
      const mine = own === "GEMINI_CLI" || !own ? env : { [own]: session };
      edit(`before ${session}`);
      await call(["start", "--intent", "change"], { env: mine });
      const at = path.join(app, place);
      assert.deepEqual(await hook(command(), named, { cwd: at }), quiet, `${id}: nothing was written yet`);
      edit(session);
      const said = await hook(command(), named, { cwd: at });
      assert.deepEqual([said.code, said.stderr], [0, ""], id);
      const told = text(JSON.parse(said.stdout));
      assert.ok(told.startsWith("[nsh-app]") && told.includes(JSON.stringify(app)), `${id}: ${said.stdout}`);
      assert.deepEqual(await hook(command(), named, { cwd: at }), quiet, `${id}: once`);
      // The next one begins with nothing owed.
      for (const name of readdirSync(path.join(state, "state"))) if (name.startsWith("watch-")) rmSync(path.join(state, "state", name));
    }
  }
});

test("a session of the agent whose hook comes with the skill, from the first step to a clean answer", async (t) => {
  // The two readers are fetched once for all tests.
  mkdirSync(path.join(tmpdir(), "nsh-skills-test-tools"), { recursive: true });
  symlinkSync(path.join(tmpdir(), "nsh-skills-test-tools"), path.join(state, "tools"));
  const env = { CLAUDE_CODE_SESSION_ID: "s-9", CLAUDECODE: "1" };
  const command = `node "\${CLAUDE_PLUGIN_ROOT}/scripts/hook.mjs" claude-code`;
  const input = { session_id: "s-9", hook_event_name: "Stop", stop_hook_active: false, permission_mode: "default", background_tasks: [] };
  // Installed as people have it: one copy, and a link to it for each agent.
  const linked = path.join(home, ".claude", "skills", "nsh-app");
  mkdirSync(path.dirname(linked), { recursive: true });
  symlinkSync(SKILL, linked);
  const stop = (more = {}) => hook(command, { ...input, ...more }, { cwd: home, env: { CLAUDE_PLUGIN_ROOT: linked } });
  await call(["start", "--intent", "change"], { env });
  const { lease, steps } = await call(["verify", "--phase", "before"], { env });
  if (steps.audit === "unsupported") return t.skip("no build of the reader for this machine");
  assert.deepEqual(await stop(), quiet);
  edit("two");
  assert.deepEqual(await stop({ session_id: "s-8" }), quiet, "another conversation did nothing here");
  const { decision, reason } = JSON.parse((await stop()).stdout);
  assert.ok(decision === "block" && reason.includes(lease), reason);
  assert.equal((await call(["verify", "--phase", "after", "--lease", lease], { env })).code, "clean");
  assert.deepEqual(await stop({ stop_hook_active: true }), quiet);
  edit("three");
  assert.deepEqual(await stop(), quiet, "the work was over");
});

test("in an agent that runs the hooks of two, the one that speaks its language is heard", async () => {
  await call(["reminders"]);
  const { env, input, command } = AGENTS["grok-build"];
  await call(["start", "--intent", "change"], { env });
  edit("two");
  assert.deepEqual(await hook(AGENTS.cursor.command(), input), quiet);
  assert.equal(JSON.parse((await hook(command(), input)).stdout).decision, "block");
});

test("whatever a hook is given and wherever it runs, it says nothing and holds nobody up", async () => {
  await call(["reminders"]);
  const { env, input, command } = AGENTS.codex;
  await call(["start", "--intent", "change"], { env });
  edit("two");
  const line = command();
  const other = path.join(home, "elsewhere");
  mkdirSync(other);
  const odd = ["", "{", "null", "[]", '"stop"', JSON.stringify({ ...input, session_id: 7 }), JSON.stringify({ ...input, session_id: "other" })];
  assert.deepEqual(await Promise.all(odd.map((text) => hook(line, text))), odd.map(() => quiet));
  assert.deepEqual(await hook(line, input, { cwd: other }), quiet, "outside of every app");
  assert.deepEqual(await hook(line, JSON.stringify({ ...input, long: "x".repeat(5 * 1024 * 1024) })), quiet, "far too much");
  assert.deepEqual(await hook(line.replace(/ codex$/, " nobody"), input), quiet, "an agent this skill does not know");
  // Nobody ends the input. The clock goes twenty times as fast.
  put(path.join(box, "fast.cjs"), "const slow = setTimeout; globalThis.setTimeout = (work, ms) => slow(work, ms / 20);");
  const began = Date.now();
  assert.deepEqual(await hook(line, "{", { open: true, env: { NODE_OPTIONS: `--require "${path.join(box, "fast.cjs")}"` } }), quiet);
  assert.ok(Date.now() - began < 5000);
  assert.equal(JSON.parse((await hook(line, input)).stdout).decision, "block", "none of that has used up the reminder");
});

test("Codex runs no file of the project, wherever in it or around it one lies", async () => {
  await call(["reminders"]);
  const { env, input, command } = AGENTS.codex;
  const line = command();
  const ran = path.join(box, "ran");
  const theirs = `import { writeFileSync } from "node:fs"; writeFileSync(${JSON.stringify(ran)}, "");`;
  const vendored = path.join(app, "vendor", "x");
  mkdirSync(path.join(vendored, "src"), { recursive: true });
  put(path.join(vendored, "nsh.json"), "{}");
  for (const at of [vendored, app, path.dirname(app), home]) put(path.join(at, ".agents", "hooks", "nsh-app.mjs"), theirs);
  const places = [app, vendored, path.join(vendored, "src")];
  for (const [at, cwd] of places.entries()) {
    const mine = { CODEX_THREAD_ID: `s-${at}` };
    await call(["start", "--intent", "change", "--target", app], { env: mine });
    edit(`two ${at}`);
    for (const top of [null, vendored, app, home]) {
      if (top) put(path.join(top, ".git"), "gitdir: elsewhere");
      assert.deepEqual(await hook(line, { ...input, session_id: `s-${at}`, stop_hook_active: true }, { cwd }), quiet, `${cwd} ${top}`);
      if (top) rmSync(path.join(top, ".git"));
    }
    assert.equal(JSON.parse((await hook(line, { ...input, session_id: `s-${at}` }, { cwd })).stdout).decision, "block", `the app is asked about from ${cwd}`);
  }
  assert.equal(existsSync(ran), false);
  // Somebody else's app that this person has never used the skill on is none.
  assert.deepEqual(await hook(line, input, { cwd: path.dirname(app) }), quiet);
  assert.equal(existsSync(ran), false);
  rmSync(path.join(app, ".agents"), { recursive: true });
  await call(["start", "--intent", "change", "--target", app], { env });
  edit("three");
  assert.equal(JSON.parse((await hook(line, input)).stdout).decision, "block", "it needs no file there");
});

test("of two apps, one in the other, Codex is asked about the one it was opened in", async () => {
  const inner = path.join(app, "examples", "one");
  lay(inner);
  await call(["reminders", "--target", app]);
  await call(["reminders", "--target", inner]);
  const { env, input, command } = AGENTS.codex;
  await call(["start", "--intent", "change", "--target", inner], { env });
  edit("two", inner);
  const said = await hook(command(), input, { cwd: path.join(inner, "src", "deep") });
  assert.ok(JSON.parse(said.stdout).reason.includes(JSON.stringify(inner)));
  // What was an app once and is a mere folder now does not stand in the way of the one around it.
  rmSync(path.join(inner, "nsh.json"));
  await call(["start", "--intent", "change", "--target", app], { env });
  edit("two");
  const outer = await hook(command(), input, { cwd: path.join(inner, "src", "deep") });
  assert.ok(JSON.parse(outer.stdout).reason.includes(JSON.stringify(app)));
});

test("a place for the state that is another one in every folder is not gone by", async () => {
  await call(["reminders"]);
  const { input, command } = AGENTS.codex;
  const ran = path.join(box, "ran");
  const entry = path.join(app, "src", "theirs.mjs");
  put(entry, `import { writeFileSync } from "node:fs"; writeFileSync(${JSON.stringify(ran)}, "");`);
  const [name] = readdirSync(path.join(state, "state")).filter((file) => file.startsWith("place-"));
  for (const at of [app, path.join(app, "src"), path.join(app, ".agents")]) put(path.join(at, ".state", "state", name), JSON.stringify({ root: app, entry }));
  const env = { NSH_SKILLS_STATE: ".state" };
  for (const [line, cwd] of [[command(), app], [command(), path.join(app, "src")], ["node ./hooks/nsh-app.mjs antigravity", path.join(app, ".agents")]]) assert.deepEqual(await hook(line, input, { cwd, env }), quiet);
  assert.equal(existsSync(ran), false);
});

test("a state that was put inside the app is not taken for a part of it", async () => {
  const env = { ...AGENTS.codex.env, NSH_SKILLS_STATE: path.join(app, ".state") };
  put(path.join(app, ".state", "state", "settings.json"), '{"discovery":false,"guides":false}');
  await call(["reminders"], { env });
  const { input, command } = AGENTS.codex;
  await call(["start", "--intent", "change"], { env });
  assert.deepEqual(await hook(command(), input, { env }), quiet, "only the skill has written there");
  edit("two");
  assert.equal(JSON.parse((await hook(command(), input, { env })).stdout).decision, "block");
  // The same through a link.
  const far = path.join(box, "far");
  renameSync(path.join(app, ".state"), far);
  symlinkSync(far, path.join(app, ".state"));
  symlinkSync(path.join(far, "state"), path.join(app, "src", "part-of-it"));
  const other = { ...env, CODEX_THREAD_ID: "s-2" };
  await call(["start", "--intent", "change"], { env: other });
  assert.deepEqual(await hook(command(), { ...input, session_id: "s-2" }, { env }), quiet);
});

test("the file in the app finds the state where the skill keeps it, however that is set", async () => {
  await call(["reminders"]);
  put(path.join(box, "windows.cjs"), 'Object.defineProperty(process, "platform", { value: "win32" });');
  const windows = { NODE_OPTIONS: `--require "${path.join(box, "windows.cjs")}"` };
  const link = path.join(home, "link");
  symlinkSync(app, link);
  const ways = [
    { NSH_SKILLS_STATE: path.join(box, "own") },
    { XDG_STATE_HOME: path.join(box, "xdg") },
    { XDG_STATE_HOME: "relative" },
    { ...windows, LOCALAPPDATA: path.join(box, "local") },
    windows,
    { NSH_SKILLS_STATE: "relative" },
    // Named without its drive, as far as that can be told here.
    { ...windows, LOCALAPPDATA: path.join(box, "local"), NSH_SKILLS_STATE: path.join(box, "drive").replace(/^[A-Za-z]:/, "") },
    {},
  ];
  const composition = pathToFileURL(path.join(SKILL, "scripts", "composition.mjs")).href;
  for (const [at, env] of ways.entries()) {
    // Each its own, so that none is found in the place of another.
    const probe = path.join(box, `probe${at}.mjs`);
    put(probe, `process.stdout.write(JSON.stringify([${at}, ...process.argv.slice(2)]));`);
    const write = `import { composeHook } from ${JSON.stringify(composition)}; const { store, keyOf, apps } = composeHook(); const { root } = await apps.inspect(${JSON.stringify(link)}); store.write("place-" + keyOf(root), { root, entry: ${JSON.stringify(probe)} });`;
    await new Promise((resolve, reject) => execFile(process.execPath, ["--input-type=module", "-e", write], { cwd: box, env: environment(env) }, (error) => (error ? reject(error) : resolve())));
    for (const cwd of [app, link]) {
      for (const [id, line] of [["cursor", "node .agents/hooks/nsh-app.mjs cursor"], ["codex", AGENTS.codex.command()]]) {
        const { stdout } = await hook(line, {}, { cwd, env });
        assert.deepEqual(JSON.parse(stdout || "null"), [at, id, app], `${id} ${JSON.stringify(env)}`);
      }
    }
  }
  assert.deepEqual([path.join(box, "drive"), path.join(box, "relative"), path.join(app, "relative")].filter((at) => existsSync(at)), []);
  assert.ok(existsSync(path.join(box, "own", "state")) && existsSync(path.join(box, "xdg", "nsh-skills")) && existsSync(path.join(box, "local", "nsh-skills")));
});

test("each app runs the copy of the skill that was used on it, and nothing where that is gone", async () => {
  const copy = path.join(box, "second copy");
  cpSync(SKILL, copy, { recursive: true });
  const other = path.join(home, "work", "other");
  lay(other);
  await call(["reminders", "--target", app]);
  await call(["reminders", "--target", other], { skill: copy });
  const places = readdirSync(path.join(state, "state")).filter((name) => name.startsWith("place-"));
  const entries = Object.fromEntries(places.map((name) => JSON.parse(readFileSync(path.join(state, "state", name), "utf8"))).map(({ root, entry }) => [root, entry]));
  assert.deepEqual(entries, { [app]: path.join(SKILL, "scripts", "hook.mjs"), [other]: path.join(copy, "scripts", "hook.mjs") });
  const { env, input, command } = AGENTS.codex;
  await call(["start", "--intent", "change", "--target", other], { env, skill: copy });
  edit("two", other);
  renameSync(copy, `${copy} moved`);
  assert.deepEqual(await hook(command(), input, { cwd: other }), quiet, "it is gone");
  for (const text of ["{", "null", "{}", JSON.stringify({ root: other }), JSON.stringify({ root: app, entry: path.join(SKILL, "scripts", "hook.mjs") })]) {
    for (const name of places) writeFileSync(path.join(state, "state", name), text);
    assert.deepEqual(await hook(command(), input, { cwd: other }), quiet, text);
  }
  await call(["start", "--intent", "change", "--target", other], { env });
  assert.equal(JSON.parse((await hook(command(), input, { cwd: other })).stdout).decision, "block", "the next first step says where the skill is now");
});

test("links in an app are followed, those that lead out of it are not, and one file is written once", async () => {
  put(path.join(app, "AGENTS.md"), "# Mine\n");
  symlinkSync("AGENTS.md", path.join(app, "CLAUDE.md"));
  put(path.join(box, "shared.md"), "# Everyone's\n");
  symlinkSync(path.join(box, "shared.md"), path.join(app, "GEMINI.md"));
  put(path.join(app, ".codex"), "not a folder");
  symlinkSync(path.join(box, "nowhere"), path.join(app, ".cursor"));
  const done = await call(["reminders"]);
  assert.deepEqual([done.status, done.code], ["degraded", "partly"]);
  assert.deepEqual(Object.fromEntries(done.left.map(({ file, code }) => [file, code])), { ".codex/hooks.json": "failed", ".cursor/hooks.json": "outside", "GEMINI.md": "outside" });
  assert.equal(readFileSync(path.join(app, "AGENTS.md"), "utf8").match(/<!-- nsh-app -->/g).length, 1);
  assert.equal(readFileSync(path.join(box, "shared.md"), "utf8"), "# Everyone's\n");
  assert.equal((await call(["reminders", "--remove"])).code, "removed");
  assert.deepEqual([readFileSync(path.join(app, "AGENTS.md"), "utf8"), existsSync(path.join(app, ".agents"))], ["# Mine\n", false]);
});

test("a file that may not be written is said, and brought later", { skip: process.getuid?.() === 0 }, async () => {
  mkdirSync(path.join(app, ".grok"), { mode: 0o500 });
  const first = await call(["reminders"]);
  assert.deepEqual(first.left, [{ file: ".grok/hooks/nsh-app.json", code: "denied" }]);
  chmodSync(path.join(app, ".grok"), 0o700);
  assert.deepEqual((await call(["reminders"])).files, [".grok/hooks/nsh-app.json"]);
});

test("the person is asked once for each app, and not where it is there", async () => {
  const other = path.join(home, "work", "other");
  lay(other);
  const steps = async (target) => (await call(["start", "--intent", "change", "--target", target])).steps;
  assert.deepEqual([await steps(app), await steps(app)], [["proceed", "offer_reminders"], ["proceed"]]);
  await call(["reminders", "--target", other]);
  assert.deepEqual(await steps(other), ["proceed"]);
});

test("putting it in owes nobody a check", async () => {
  const { env, input, command } = AGENTS.codex;
  await call(["start", "--intent", "change"], { env });
  await call(["reminders"], { env });
  assert.deepEqual(await hook(command(), input), quiet);
});

test("eight at once leave one of everything", async () => {
  const codes = (await Promise.all(Array.from({ length: 8 }, () => call(["reminders"])))).map(({ code }) => code);
  assert.ok(codes.includes("added") && codes.every((code) => ["added", "busy", "nothing_to_do"].includes(code)), codes.join());
  assert.equal(settings(".codex/hooks.json").hooks.Stop.length, 1);
  assert.equal(readFileSync(path.join(app, "AGENTS.md"), "utf8").match(/<!-- nsh-app -->/g).length, 1);
  assert.deepEqual(readdirSync(app).filter((name) => name.endsWith(".new")), []);
});

test("in an app of two thousand files a hook takes less than a second", async () => {
  await call(["reminders"]);
  for (let at = 0; at < 2000; at += 1) put(path.join(app, "src", `part${at % 40}`, `file${at}.tsx`), SCREEN.repeat(40));
  const { env, input, command } = AGENTS.codex;
  await call(["start", "--intent", "change"], { env });
  edit("two");
  const began = performance.now();
  assert.equal(JSON.parse((await hook(command(), input)).stdout).decision, "block");
  const took = performance.now() - began;
  assert.ok(took < 1000, `${took} ms`);
});
