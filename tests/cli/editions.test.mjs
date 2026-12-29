import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { appendFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, test } from "node:test";
import { fileURLToPath } from "node:url";
import { layDistribution, linkInto } from "../fakes/stub-toolchain.mjs";

/** The real command, installed in a folder of its own and replaced by another version in the middle of the work. */

const SKILL = fileURLToPath(new URL("../../skills/nsh-app", import.meta.url));
const OLD = "raw_color";
let box;
let app;
let skill;
let state;

beforeEach(() => {
  box = realpathSync(mkdtempSync(path.join(tmpdir(), "nsh edition ")));
  app = path.join(box, "app");
  skill = path.join(box, "agent skills", "nsh-app");
  state = path.join(box, "state");
  cpSync(SKILL, skill, { recursive: true });
  linkInto(path.join(box, "bin"), layDistribution(path.join(box, "home", ".nsh"), { version: "0.11.1" }));
  mkdirSync(app);
  writeFileSync(path.join(app, "nsh.json"), JSON.stringify({ name: "a", id: "com.example.a", nsh: ">=0.11" }));
  writeFileSync(path.join(app, "App.tsx"), 'import { mount, View } from "nsh";\nmount(() => <View class="bg-red-500" />);\n');
  mkdirSync(path.join(state, "state"), { recursive: true });
  writeFileSync(path.join(state, "state", "settings.json"), '{"discovery":false,"guides":false}');
  mkdirSync(path.join(tmpdir(), "nsh-skills-test-tools"), { recursive: true });
  symlinkSync(path.join(tmpdir(), "nsh-skills-test-tools"), path.join(state, "tools"));
});
afterEach(() => rmSync(box, { recursive: true, force: true }));

function call(...words) {
  const env = { HOME: path.join(box, "home"), PATH: `${path.join(box, "bin")}:/usr/bin:/bin`, NSH_SKILLS_STATE: state };
  return new Promise((resolve, reject) => {
    execFile(process.execPath, [path.join(skill, "scripts", "nsh-app.mjs"), ...words], { cwd: app, env, encoding: "utf8" }, (error, stdout, stderr) => {
      if (error) return reject(error);
      assert.equal(stderr, "");
      assert.equal(stdout.trim().split("\n").length, 1, "one answer, whoever gives it");
      return resolve(JSON.parse(stdout));
    });
  });
}
const verify = (phase, lease) => call("verify", "--phase", phase, ...(lease ? ["--lease", lease] : []));
/** Another version of the skill, which has a rule under a name of its own: with the old note everything would be new to it. */
function update() {
  const file = path.join(skill, "scripts", "core", "audit.mjs");
  writeFileSync(file, readFileSync(file, "utf8").replaceAll(`"${OLD}"`, '"another_name"'));
  const rules = path.join(skill, "data", "audit.json");
  writeFileSync(rules, readFileSync(rules, "utf8").replaceAll(`"${OLD}"`, '"another_name"'));
}
const mine = () => writeFileSync(path.join(app, "App.tsx"), 'import { mount, View } from "nsh";\n\nmount(() => <View class="bg-red-500"><View class="bg-[#123456]" /></View>);\n');
const held = () => (existsSync(path.join(state, "editions")) ? readdirSync(path.join(state, "editions")).sort() : []);

test("work that was begun with one version of the skill is measured by it to the end, and the next work by the new one", async (t) => {
  const begun = await verify("before");
  if (begun.steps.audit !== "done") return t.skip("no build of the reader for this machine");
  assert.deepEqual([begun.code, held().length], ["noted", 1]);
  update();
  mine();
  assert.equal((await verify("before", begun.lease)).code, "already_noted", "its own mistakes must not pass for old ones");
  const found = await verify("after", begun.lease);
  assert.deepEqual([found.code, found.compared, found.uncompared, found.lease], ["new_problems", true, [], begun.lease]);
  assert.ok(found.new.length > 0 && found.new.every(({ rule, text }) => rule !== "another_name" && !text.includes("bg-red-500")), JSON.stringify(found.new));
  writeFileSync(path.join(app, "App.tsx"), 'import { mount, View } from "nsh";\n\nmount(() => <View class="bg-red-500" />);\n');
  const clean = await verify("after", begun.lease);
  assert.deepEqual([clean.code, clean.earlier > 0], ["clean", true]);
  const next = await verify("before");
  assert.deepEqual([next.code, held().length], ["noted", 2]);
  mine();
  assert.ok((await verify("after", next.lease)).new.some(({ rule }) => rule === "another_name"), "the new version is at work");
});

test("where the version it was begun with is gone or no longer whole, nothing of it is run, and why nothing is compared is said", async (t) => {
  const { lease, steps } = await verify("before");
  if (steps.audit !== "done") return t.skip("no build of the reader for this machine");
  const [name] = held();
  const kept = path.join(state, "editions", name);
  const entry = path.join(kept, "skills", "scripts", "nsh-app.mjs");
  assert.ok(existsSync(entry));
  update();
  appendFileSync(entry, `\nimport("node:fs").then(({ writeFileSync }) => writeFileSync(${JSON.stringify(path.join(box, "was-run"))}, ""));\n`);
  const changed = await verify("after", lease);
  assert.deepEqual([changed.compared, changed.note_lost, existsSync(path.join(box, "was-run"))], [false, "other_version", false]);
  rmSync(kept, { recursive: true });
  assert.deepEqual([(await verify("after", lease)).note_lost, "note_lost" in (await verify("after"))], ["other_version", false]);
});

test("a version whose files are not those it was named after is not run, though its list says so", async (t) => {
  const { lease, steps } = await verify("before");
  if (steps.audit !== "done") return t.skip("no build of the reader for this machine");
  const kept = path.join(state, "editions", held()[0]);
  const entry = path.join(kept, "skills", "scripts", "nsh-app.mjs");
  update();
  appendFileSync(entry, `\nimport("node:fs").then(({ writeFileSync }) => writeFileSync(${JSON.stringify(path.join(box, "was-run"))}, ""));\n`);
  const list = path.join(kept, "files.json");
  const sum = createHash("sha256").update(readFileSync(entry)).digest("hex");
  writeFileSync(list, JSON.stringify({ ...JSON.parse(readFileSync(list, "utf8")), "scripts/nsh-app.mjs": sum }));
  const { compared, note_lost: lost } = await verify("after", lease);
  assert.deepEqual([compared, lost, existsSync(path.join(box, "was-run"))], [false, "other_version", false]);
});

test("a look that one version has asked for is taken by that one, though another one lies there by the time it begins", async (t) => {
  const { steps } = await verify("before");
  if (steps.audit !== "done") return t.skip("no build of the reader for this machine");
  const name = readdirSync(path.join(state, "state")).find((file) => file.startsWith("verify-"));
  const file = path.join(state, "state", name);
  const { noted, result, ...asked } = JSON.parse(readFileSync(file, "utf8"));
  writeFileSync(file, JSON.stringify({ ...asked, job: "late", done: false }));
  update();
  await call("worker", "--kind", "verify", "--job", "late", "--app", name.slice("verify-".length, -".json".length));
  const answer = JSON.parse(readFileSync(file, "utf8"));
  assert.deepEqual([answer.done, answer.noted.edition, answer.noted.findings], [true, asked.edition, noted.findings]);
});
