import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, test } from "node:test";
import { follow } from "../../skills/nsh-app/scripts/lib/follow.mjs";

const box = realpathSync(mkdtempSync(path.join(tmpdir(), "nsh follow ")));
after(() => rmSync(box, { recursive: true, force: true }));

const wait = (ms) => new Promise((done) => setTimeout(done, ms));
const gone = (pid) => {
  try {
    process.kill(pid, 0);
    return false;
  } catch {
    return true;
  }
};
const node = (script, how = {}) => follow(process.execPath, ["-e", script], { cwd: box, env: process.env, timeoutMs: 20_000, most: 1024 * 1024, onOutput: () => {}, ...how });

test("what a command says on each of its outputs comes whole and in its order, with how it ended", async () => {
  const said = { out: "", errors: "" };
  const script = 'const fs = require("fs"); for (let at = 0; at < 50; at += 1) fs.writeSync(1 + (at % 2), at + "é\\n"); process.exit(3);';
  const result = await node(script, { onOutput: (text) => (said.out += text), onErrors: (text) => (said.errors += text) });
  const every = (from) => Array.from({ length: 25 }, (_, at) => `${from + 2 * at}é\n`).join("");
  assert.deepEqual([result, said], [{ exit: 3, signal: null, timedOut: false, tooMuch: false }, { out: every(0), errors: every(1) }]);
  let both = "";
  await node(script, { onOutput: (text) => (both += text) });
  assert.deepEqual(both.split("\n").sort(), `${every(0)}${every(1)}`.split("\n").sort(), "whoever listens to one only is given both");
});

test("what a command says on both of its outputs is counted together, and it is ended when that is too much", async () => {
  let heard = 0;
  // Neither of the two is too much by itself.
  const result = await node('const fs = require("fs"); for (const to of [1, 2]) fs.writeSync(to, "x".repeat(6000)); setInterval(() => {}, 1000);', { timeoutMs: 10_000, most: 10_000, onOutput: (text) => (heard += text.length), onErrors: (text) => (heard += text.length) });
  assert.deepEqual([result.tooMuch, result.timedOut, heard], [true, false, 10_000]);
});

test("where whoever listens goes wrong, the command is ended, and only then is that told", async () => {
  const file = path.join(box, "pid");
  let heard = 0;
  const failed = node(`require("fs").writeFileSync(${JSON.stringify(file)}, String(process.pid)); setInterval(() => console.log("on and on"), 5);`, { onOutput: () => {
    heard += 1;
    throw new Error("cannot read it");
  } });
  await assert.rejects(failed, /cannot read it/);
  assert.deepEqual([heard, gone(Number(readFileSync(file, "utf8")))], [1, true]);
});

test("a command that is not there is told as one that did not run, and a folder that is not there as an error", async () => {
  // Some shells say 126 and some 127.
  assert.ok([126, 127].includes((await follow(path.join(box, "none"), [], { cwd: box, env: process.env, timeoutMs: 5_000, most: 1000, onOutput: () => {} })).exit));
  await assert.rejects(node("", { cwd: path.join(box, "none") }), { code: "ENOENT" });
});

test("whoever has left the group and keeps the output open holds nobody up for long", async () => {
  const file = path.join(box, "left");
  const from = Date.now();
  const result = await node(`const child = require("child_process").spawn(process.execPath, ["-e", "setTimeout(() => {}, 30000)"], { detached: true, stdio: "inherit" }); require("fs").writeFileSync(${JSON.stringify(file)}, String(child.pid)); child.unref();`);
  const left = Number(readFileSync(file, "utf8"));
  try {
    assert.deepEqual([result.exit, gone(left)], [0, false]);
    assert.ok(Date.now() - from < 10_000, `${Date.now() - from} ms`);
  } finally {
    process.kill(left, "SIGKILL");
  }
  await wait(50);
});
