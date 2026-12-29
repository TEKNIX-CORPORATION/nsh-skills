import assert from "node:assert/strict";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";
import { gzipSync } from "node:zlib";
import { createHash } from "node:crypto";
import { createLocalApp } from "../../skills/nsh-app/scripts/adapters/local-app/index.mjs";
import { createLocalChecks, plainText } from "../../skills/nsh-app/scripts/adapters/local-checks/index.mjs";
import { hostName, pinnedProgram } from "../../skills/nsh-app/scripts/lib/pinned.mjs";
import { canConfine } from "../../skills/nsh-app/scripts/lib/confine.mjs";
import { outcomeOf } from "../../skills/nsh-app/scripts/lib/run.mjs";
import { createFakeChecks, createFakeClock } from "../fakes/world.mjs";

let box;
let count = 0;
const logged = [];
const log = { write: (topic, text) => logged.push([topic, text]) };
const checks = createLocalChecks({ log });

before(() => {
  box = realpathSync(mkdtempSync(path.join(tmpdir(), "nsh checks ")));
});
after(() => rmSync(box, { recursive: true, force: true }));

/** A toolchain that writes these words and ends like this. */
function tool(script) {
  const file = path.join(box, `tool-${(count += 1)}`);
  writeFileSync(file, `#!/usr/bin/env node\n${script}\n`);
  chmodSync(file, 0o755);
  return file;
}
const prints = (value, exit = 0, errors = "") => tool(`process.stderr.write(${JSON.stringify(errors)}); process.stdout.write(${JSON.stringify(typeof value === "string" ? value : JSON.stringify(value))}); process.exitCode = ${exit};`);
const run = (step, program) => checks.run(program, box, step);

test("check: what it says becomes findings, files as the app knows them", async () => {
  const diagnostics = [
    { code: "TS2322", severity: "error", source: "tsc", file: "App.tsx", line: 4, column: 1, message: "Type 'a'\n  is \u001b[31mnot\u001b[0m b" },
    { code: "nsh-unknown-class", severity: "warning", source: "nsh", file: path.join(box, "src", "a.tsx"), line: 2, message: "unknown class `x`" },
    { severity: "error", file: "/usr/lib/other.ts", message: null },
  ];
  assert.deepEqual(await run("check", prints({ version: 1, ok: false, diagnostics }, 1)), {
    ran: true,
    code: null,
    findings: [
      { rule: "TS2322", severity: "error", file: "App.tsx", line: 4, text: "Type 'a' is not b" },
      { rule: "nsh-unknown-class", severity: "warning", file: "src/a.tsx", line: 2, text: "unknown class `x`" },
      { rule: "error", severity: "error", file: null, line: null, text: "" },
    ],
  });
});

test("a no without a reason is not taken for nothing found", async () => {
  for (const [step, value] of [["check", { diagnostics: [] }], ["check", { diagnostics: [{ severity: "warning", code: "w", message: "w" }] }], ["test", { files: [] }]]) {
    const { ran, code } = await run(step, prints(value, 1));
    assert.deepEqual([ran, code], [false, "failed"], step);
  }
});

test("half a document, none, or words instead: the step did not run", async () => {
  for (const text of ['{"version":1,"diagnostics":[{"co', "", "Segmentation fault", "null", "[]"]) {
    assert.equal((await run("check", prints(text, 1))).ran, false, text);
    assert.equal((await run("test", prints(text, 1))).ran, false, text);
  }
  assert.ok(logged.length > 0);
});

test("why a step did not run is told apart", async () => {
  assert.equal((await run("check", tool('process.kill(process.pid, "SIGKILL"); setTimeout(() => {}, 5000);'))).code, "interrupted");
  assert.equal((await run("check", path.join(box, "nothing here"))).code, "unsupported");
  assert.equal((await run("test", prints("", 1, "error no test files in .: tests are `*.test.tsx`"))).code, "no_tests");
});

test("test: each failure by its name, and a file that could not be run", async () => {
  const files = [
    { file: "App.test.tsx", tests: [{ name: "adds", status: "passed" }, { name: "takes away", status: "failed", failure: { message: "expected 1 to be 2", location: { file: "App.test.tsx", line: 7 } } }, { name: "later", status: "skipped" }] },
    { file: "b.test.tsx", error: { message: "could not load" } },
  ];
  const { ran, findings } = await run("test", prints({ version: 1, ok: false, files }, 1, "warn something on the side"));
  assert.equal(ran, true);
  assert.deepEqual(findings.map(({ rule, file, line, text }) => [rule, file, line, text]), [
    ["test_failed", "App.test.tsx", 7, "takes away: expected 1 to be 2"],
    ["test_file_failed", "b.test.tsx", null, "could not load"],
  ]);
  assert.deepEqual(findings.map(({ test: name }) => name), ["takes away", undefined]);
});

test("the machine's trouble is told from the app's by whole phrases, not by a word that a file may be named after", () => {
  const said = {
    offline: [
      "error GET https://index.crates.io/ns/h-/nsh-ui: io: failed to lookup address information: nodename nor servname provided, or not known",
      "fatal: unable to access 'https://github.com/longbridge/nsh-extra/': Could not resolve host: github.com",
      "  [6] Couldn't resolve host name (Could not resolve host: index.crates.io)",
      "[7] Couldn't connect to server (Failed to connect to index.crates.io port 443 after 2 ms)",
      "io: Connection refused (os error 61)",
      "error: Network is unreachable (os error 51)",
      "warning: spurious network error (3 tries remaining): [28] Timeout was reached (Operation timed out after 30000 milliseconds)",
      "SSL certificate problem: unable to get local issuer certificate",
      "error sending request for url (https://nsh.dev/install.sh)",
    ],
    no_compiler: ["error running cargo build: No such file or directory (os error 2)", "error: linker `cc` not found", "xcrun: error: invalid active developer path (/Library/Developer/CommandLineTools)", "sh: rustc: command not found"],
    denied: ["error: Permission denied (os error 13)", "cannot write /x: Read-only file system (os error 30)"],
    failed: [
      "error bundle failed: Could not resolve './src/network' from App.tsx",
      "error src/connect.ts:3:1: \"certificate\" is not exported by \"src/tls.ts\"",
      "error[E0432]: unresolved import `crate::dns`",
      "error lag: nsh.json: \"nsh\" requires nsh >=0.10.1, <0.11; this is nsh 0.11.1",
      "error App.test.tsx: Error: offline is not defined",
      "error: could not compile `rustc-hash` (lib) due to 1 previous error",
      "",
    ],
  };
  for (const [code, texts] of Object.entries(said)) {
    for (const stderr of texts) assert.deepEqual(outcomeOf({ exit: 1, signal: null, timedOut: false, missing: false, stdout: "", stderr }), { ok: false, code }, stderr);
  }
});

// The words are those of nsh 0.10.1, run on an app with one test of every kind.
const JUNIT = `<?xml version="1.0" encoding="UTF-8"?>
<testsuites name="nsh test" tests="6" failures="2" errors="1" skipped="1" time="0.073">
  <testsuite name="App.test.tsx" tests="1" failures="0" errors="0" skipped="0" time="0.010">
    <testcase classname="App.test.tsx" name="counts taps" time="0.010"/>
  </testsuite>
  <testsuite name="four.test.tsx" tests="2" failures="1" errors="0" skipped="0" time="0.001">
    <testcase classname="four.test.tsx" name="a &lt;b/&gt; &amp;amp; &quot;q&quot; › x&#10;y" time="0.001">
      <failure message="expected &quot;&lt;skipped/&gt;&quot; to be &quot;]]&gt;&quot;">expected &quot;&lt;skipped/&gt;&quot;&#10;    at toBe (native)&#10;</failure>
    </testcase>
    <testcase classname="four.test.tsx" name="bé &apos;x&apos;" time="0.000"/>
  </testsuite>
  <testsuite name="three.test.tsx" tests="1" failures="0" errors="1" skipped="0" time="0.000">
    <testcase classname="three.test.tsx" name="three.test.tsx" time="0.000">
      <error message="Error: at load">Error: at load&#10;    at &lt;anonymous&gt; (three.test.tsx:1:11)&#10;</error>
    </testcase>
  </testsuite>
  <testsuite name="two.test.tsx" tests="2" failures="0" errors="0" skipped="1" time="0.001">
    <testcase classname="two.test.tsx" name="group › later" time="0.000">
      <skipped/>
    </testcase>
    <testcase classname="two.test.tsx" name="group › fine" time="0.000"/>
  </testsuite>
</testsuites>
`;
/** A toolchain from before the JSON report: it refuses the option, and writes a file when asked to. */
const older = (report, exit = 1, errors = "") => tool(`const at = process.argv.indexOf("--junit");
if (process.argv.includes("--reporter")) { process.stderr.write("error: unexpected argument '--reporter' found\\n\\n  tip: to pass '--reporter' as a value, use '-- --reporter'\\n"); process.exitCode = 2; }
else { const report = ${JSON.stringify(report)}; if (report !== null) require("node:fs").writeFileSync(process.argv[at + 1], report); process.stderr.write(${JSON.stringify(errors)}); process.exitCode = ${exit}; }`);
const reportsLeft = () => readdirSync(tmpdir()).filter((name) => name.startsWith("nsh-app-report-"));

test("a toolchain without a JSON report of its tests is understood all the same", async () => {
  const before = reportsLeft();
  const { ran, findings, passed } = await run("test", older(JUNIT));
  assert.equal(ran, true);
  assert.deepEqual(findings.map((item) => [item.rule, item.file, item.text]), [
    ["test_failed", "four.test.tsx", 'a <b/> &amp; "q" › x y: expected "<skipped/>" to be "]]>"'],
    ["test_file_failed", "three.test.tsx", "Error: at load"],
  ]);
  assert.deepEqual(passed, [
    { file: "App.test.tsx", name: "counts taps" },
    { file: "four.test.tsx", name: "bé 'x'" },
    { file: "two.test.tsx", name: "group › fine" },
  ]);
  assert.deepEqual(reportsLeft(), before);
});

test("the same failure reads the same whichever report it came in", async () => {
  const files = [{ file: "three.test.tsx", tests: [], error: { message: "Error: at load\n    at <anonymous> (three.test.tsx:1:11)" } }];
  const [now, then] = [await run("test", prints({ files }, 1)), await run("test", older(JUNIT))];
  assert.equal(now.findings[0].text, then.findings.find((item) => item.rule === "test_file_failed").text);
});

test("an older report that is cut short, empty, missing or something else says nothing", async () => {
  const before = reportsLeft();
  for (const report of [JUNIT.slice(0, 700), "", null, "<html></html>", "{}"]) {
    const { ran, code, passed } = await run("test", older(report));
    assert.deepEqual([ran, code, passed], [false, "failed", undefined], String(report).slice(0, 40));
  }
  // It failed, and its report names no failure.
  const clean = '<testsuites name="nsh test"><testsuite name="a"><testcase classname="a.test.ts" name="x" time="0"/></testsuite></testsuites>';
  assert.equal((await run("test", older(clean, 1))).ran, false);
  assert.deepEqual((await run("test", older(clean, 0))).passed, [{ file: "a.test.ts", name: "x" }]);
  assert.equal((await run("test", older(null, 1, "error no test files in .: tests are `*.test.tsx`"))).code, "no_tests");
  assert.deepEqual(reportsLeft(), before);
});

test("a report larger than a pipe's usual limit arrives whole", async () => {
  const program = tool('const diagnostics = Array.from({ length: 20000 }, (_, line) => ({ code: "TS1", severity: "error", file: "a.tsx", line, message: "x".repeat(100) })); process.stdout.write(JSON.stringify({ diagnostics })); process.exitCode = 1;');
  assert.equal((await run("check", program)).findings.length, 20000);
});

test("build: the words around an error are kept short and plain", async () => {
  const { findings } = await run("build", prints("", 1, `Building\n\u001b[31merror\u001b[0m Could not resolve './x' in App.tsx\n${"y".repeat(900)}`));
  assert.deepEqual(findings.map(({ rule, text }) => [rule, text]), [["build_failed", "error Could not resolve './x' in App.tsx"]]);
  assert.equal(plainText(`a\u2028b\u0000c${"z".repeat(900)}`).length, 300);
});

test("settings of the shell do not move where the toolchain works", async () => {
  process.env.CARGO_TARGET_DIR = "/elsewhere";
  try {
    const { findings } = await run("check", tool('process.stdout.write(JSON.stringify({ diagnostics: [{ severity: "error", message: String(process.env.CARGO_TARGET_DIR) + process.env.NSH_PREBUILD + process.cwd() }] }));'));
    assert.equal(findings[0].text, `undefined0${box}`);
  } finally {
    delete process.env.CARGO_TARGET_DIR;
  }
});

for (const [name, make] of [["the toolchain's own", () => ({ port: checks, path: prints({ diagnostics: [], files: [] }) })], ["the fake", () => ({ port: createFakeChecks(createFakeClock()).ports.checks, path: "/tool" })]]) {
  test(`contract of an app's checks: ${name}`, async () => {
    const { port, path: program } = make();
    assert.deepEqual([...port.steps()].sort(), ["build", "check", "test"]);
    const pids = [];
    for (const step of port.steps()) {
      const result = await port.run(program, box, step, { onChild: (pid) => pids.push(pid) });
      assert.deepEqual([result.ran, result.code, result.findings], [true, null, []]);
    }
    assert.equal(pids.length, 3);
  });
}

test("the app's own sources: no tests, no declarations, nothing built, nothing of a module inside it", async () => {
  const root = path.join(box, "app");
  const put = (file, text = "") => {
    mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
    writeFileSync(path.join(root, file), text);
  };
  put("nsh.json", JSON.stringify({ name: "a", dependencies: { one: "^1.0", two: { path: "../two" }, three: { github: "a/b", version: "2" } }, resolve: { alias: { "#ui": "./src/ui/index.ts", off: false, pkg: "other" } } }));
  put("nsh.lock", JSON.stringify({ version: 2, packages: [{ name: "one", version: "1.2.0" }, { version: "x" }, null] }));
  put("tsconfig.json", '{ // for "//" editors\n "compilerOptions": { "baseUrl": "src", "paths": { "@/*": ["./*"], "~out/*": ["../../*"], "exact": ["ui/index.ts"] } } }');
  for (const file of ["App.tsx", "App.test.tsx", "src/a.ts", "src/b.d.ts", "src/c.stories.tsx", "node_modules/x/i.ts", ".nsh/types/t.ts", "target/t.ts", "ext/own/src/m.tsx"]) put(file);
  put("ext/own/nsh.json", "{}");
  symlinkSync(box, path.join(root, "src/loop"));
  const { files, large, entry, aliases } = await createLocalApp().project(root);
  assert.deepEqual([files, large, entry], [["App.tsx", "src/a.ts"], [], "App.tsx"]);
  assert.deepEqual(aliases, [
    { short: "#ui", place: "src/ui/index.ts", open: false },
    { short: "@/", place: "src/", open: true },
    { short: "exact", place: "src/ui/index.ts", open: false },
  ]);

  put("nsh.json", '{ "entry": "app/Main.tsx" }');
  put("app/Main.tsx");
  for (const file of ["screens/Home.tsx", "screens/Home.test.tsx", "components/ui/Button.tsx", "web/ui/Site.tsx", "module/ui/Theirs.tsx", "ap/x.ts"]) put(file);
  put("web/package.json", "{}");
  put("module/nsh.json", "{}");
  symlinkSync(path.join(root, "src"), path.join(root, "views"));
  // A project of its own that holds the entry is the app's; one with a name that only begins the same is not.
  put("app/package.json", "{}");
  put("ap/package.json", "{}");
  assert.deepEqual((await createLocalApp().project(root)).files, ["App.tsx", "app/Main.tsx", "components/ui/Button.tsx", "screens/Home.tsx", "src/a.ts"]);
  put("nsh.json", "not json");
  put("src/huge.ts", "x".repeat(1024 * 1024 + 1));
  const { files: all, large: long } = await createLocalApp().project(root);
  assert.deepEqual([all.includes("src/huge.ts"), long], [true, ["src/huge.ts"]]);
});

test("a pinned program: checked against its checksum, fetched once, never half there", async () => {
  const header = Buffer.alloc(512);
  const body = Buffer.from("#!/bin/sh\necho ok\n");
  header.write("package/bin/tool", 0);
  header.write(body.length.toString(8).padStart(11, "0"), 124);
  header.write("0", 156);
  const bytes = gzipSync(Buffer.concat([header, body, Buffer.alloc(512 - body.length), Buffer.alloc(1024)]));
  const integrity = `sha512-${createHash("sha512").update(bytes).digest("base64")}`;
  const pin = { version: "1.0.0", builds: { [hostName()]: { package: "@acme/tool", file: "bin/tool", integrity } } };
  const asked = [];
  const answers = (response) => async (url) => {
    asked.push(url);
    if (response instanceof Error) throw response;
    return response;
  };
  const good = { ok: true, arrayBuffer: async () => bytes };
  const directory = path.join(box, "tools");
  const make = (response, given = pin) => pinnedProgram({ directory, name: "tool", pin: given, request: answers(response) });

  assert.deepEqual(await make(new Error("no network")).provide(), { ok: false, code: "offline" });
  assert.deepEqual(await make({ ok: false }).provide(), { ok: false, code: "failed" });
  assert.deepEqual(await make({ ok: true, arrayBuffer: async () => Buffer.concat([bytes, Buffer.from("x")]) }).provide(), { ok: false, code: "bad_checksum" });
  assert.deepEqual(readdirSync(directory), [], "nothing is kept of a bad download");
  assert.deepEqual(await make(good, { ...pin, builds: {} }).provide(), { ok: false, code: "unsupported" });
  const { program } = await make(good).provide();
  assert.equal(readFileSync(program, "utf8"), body.toString());
  assert.equal(asked.at(-1), "https://registry.npmjs.org/@acme/tool/-/tool-1.0.0.tgz");
  const before = asked.length;
  assert.equal((await make(new Error("no network")).provide()).ok, true);
  assert.equal(asked.length, before);

  if (process.platform === "win32" || process.getuid?.() === 0) return;
  const locked = path.join(box, "locked");
  mkdirSync(locked, { mode: 0o500 });
  const kept = pinnedProgram({ directory: path.join(locked, "tools"), name: "tool", pin, request: answers(new Error("no network")) });
  assert.deepEqual(await kept.provide(), { ok: false, code: "denied" }, "an agent's sandbox may keep a command from there, and from the network");
  assert.equal(asked.length, before);
});

test("libraries are locked anew in the app's directory, none of their code is run for it, and a refusal is told in the toolchain's words", async () => {
  const seen = path.join(box, "seen.json");
  const program = (exit, words = "") => tool(`require("node:fs").writeFileSync(${JSON.stringify(seen)}, JSON.stringify([process.argv.slice(2), process.cwd(), process.env.NSH_PREBUILD])); process.stderr.write(${JSON.stringify(words)}); process.exitCode = ${exit};`);
  assert.deepEqual(await checks.relock(program(0), box), { ok: true });
  assert.deepEqual(JSON.parse(readFileSync(seen, "utf8")), [["update"], box, "0"]);
  const said = '    Updating crates.io index\nerror lag: nsh.json: "nsh" requires nsh >=0.10.1, <0.11; this is nsh 0.11.1\n';
  assert.deepEqual(await checks.relock(program(1, said), box), { ok: false, code: "failed", said: 'error lag: nsh.json: "nsh" requires nsh >=0.10.1, <0.11; this is nsh 0.11.1' });
  assert.equal((await checks.relock(program(1, "io: failed to lookup address information"), box)).code, "offline");
  assert.equal((await checks.relock(path.join(box, "nothing here"), box)).code, "unsupported");
});

test("what is run on a copy cannot write into the original, whichever command it is and also when it needs a second try", { skip: !canConfine() }, async () => {
  const original = path.join(box, "original");
  const copy = path.join(box, "copy");
  for (const dir of [original, copy]) mkdirSync(dir, { recursive: true });
  const writes = tool(`const fs = require("node:fs"); const at = process.argv.indexOf("--junit");
for (const dir of ${JSON.stringify([copy, original])}) try { fs.writeFileSync(dir + "/" + process.argv[2] + (at > 0 ? "-again" : ""), "x"); } catch {}
if (process.argv.includes("--reporter")) { process.stderr.write("error: unexpected argument '--reporter' found"); process.exitCode = 2; }
else if (at > 0) fs.writeFileSync(process.argv[at + 1], ${JSON.stringify(JUNIT)}); else process.stdout.write('{"diagnostics":[]}');`);
  await checks.run(writes, copy, "check", { protect: original });
  assert.equal((await checks.run(writes, copy, "test", { protect: original })).findings.length, 2);
  await checks.run(writes, copy, "build", { protect: original });
  await checks.relock(writes, copy, { protect: original });
  assert.deepEqual([readdirSync(original), readdirSync(copy).sort()], [[], ["build", "check", "test", "test-again", "update"]]);
});

test("a step that refuses without a report leaves its words as the one finding", async () => {
  const { ran, code, findings } = await run("check", prints("", 1, "error nsh.json: unknown key `x`\n"));
  assert.deepEqual([ran, code, findings], [false, "failed", [{ rule: "check_refused", severity: "error", file: null, line: null, text: "error nsh.json: unknown key `x`" }]]);
  for (const words of ["Connection refused (os error 61)", "error running cargo build: No such file or directory"]) {
    assert.deepEqual((await run("check", prints("", 1, words))).findings, [], words);
  }
});
