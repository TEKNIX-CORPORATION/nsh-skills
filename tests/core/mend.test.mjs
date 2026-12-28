import assert from "node:assert/strict";
import { test } from "node:test";
import { baselineFrom, blindTo, notesBetween, pickOld, problemsIn, refusedIn, reviewLock, strayDirectories, troubleIn, trustedBy } from "../../skills/nsh-app/scripts/core/mend.mjs";

const error = (rule, file, text = rule) => ({ rule, severity: "error", file, line: 1, text });
const done = (findings = [], more = {}) => ({ ran: true, code: null, findings, ...more });
const not = (code, findings = []) => ({ ran: false, code, findings });
const fine = () => ({ check: done(), test: done([], { passed: [{ file: "a.test.ts", name: "adds" }] }), build: done() });

test("which kept build an app is held against", () => {
  const kept = [["c", "0.11.1"], ["b", "0.10.2"], ["a", "0.10.1"], ["z", "0.9.0"]].map(([id, version]) => ({ id, version }));
  const pick = (range, clean, build = "new") => pickOld({ kept, build, range, clean: clean && { build: clean } })?.id ?? null;
  assert.equal(pick("^0.10", "a"), "a", "the one it last worked with");
  assert.equal(pick("^0.10", null), "b", "or the newest it is made for");
  assert.equal(pick("^0.10", "z"), "b", "but not one it no longer says it is made for");
  assert.equal(pick("^0.11", null, "c"), null, "never the one that is installed now");
  assert.equal(pick(null, null), null, "an app that says nothing has only its past to go by");
  assert.equal(pick(null, "z"), "z");
  assert.equal(pick("^0.8", "a"), null);
});

test("the machine's trouble is told apart from an app that fails", () => {
  assert.equal(troubleIn(fine()), null);
  assert.equal(troubleIn({ ...fine(), build: not("failed") }), null);
  assert.equal(troubleIn({ ...fine(), test: not("no_tests") }), null);
  assert.equal(troubleIn({ ...fine(), build: not("no_compiler") }), "no_compiler");
});

test("an old build serves only when it was seen to build the app", () => {
  assert.equal(baselineFrom(fine()).builds, true);
  assert.equal(baselineFrom({ ...fine(), build: not("timeout") }).builds, false);
  assert.equal(baselineFrom({ ...fine(), build: done([error("build_failed", null)]) }).builds, false);
  assert.equal(baselineFrom({ ...fine(), check: done([error("TS1", "a.ts")]) }).builds, true);
  assert.deepEqual(blindTo(baselineFrom({ ...fine(), check: not("timeout"), test: not("no_tests") }), ["check", "test", "build"]), ["check"]);
});

test("a test that used to pass is told of once: as failed, or as gone", () => {
  const baseline = baselineFrom(fine());
  const rules = (outcome) => problemsIn({ ...fine(), test: outcome }, baseline).problems.map((item) => item.rule);
  assert.deepEqual(rules(done([{ ...error("test_failed", "a.test.ts", "adds: no"), test: "adds" }], { passed: [] })), ["test_failed"]);
  assert.deepEqual(rules(done([error("test_file_failed", "a.test.ts", "no such module")], { passed: [] })), ["test_file_failed"]);
  assert.deepEqual(rules(done([{ ...error("test_failed", "b.test.ts", "adds: no"), test: "adds" }], { passed: [] })), ["test_failed", "test_lost"]);
  assert.deepEqual(rules(done([{ ...error("test_failed", "a.test.ts", "adds: up: no"), test: "adds: up" }], { passed: [] })), ["test_failed", "test_lost"], "one of a similar name");
  assert.deepEqual(rules(not("no_tests")), ["test_lost"]);
  assert.deepEqual(rules(not("offline")), []);
});

test("a silenced check counts only when it is new", () => {
  const entry = { hash: "a", mode: 0o644 };
  const refused = (old, now) => refusedIn([{ name: "a.ts", before: entry, after: { ...entry, hash: "b" } }], new Map([["a.ts", old]]), new Map([["a.ts", now]])).map((item) => item.rule);
  assert.deepEqual(refused("x as any", "y as any"), []);
  assert.deepEqual(refused("x as any", "y as any; z as any"), ["check_silenced"]);
  assert.deepEqual(refused(null, "z as any"), ["check_silenced"]);
  assert.deepEqual(refused("x as any", "y"), []);
});

const at = (name, origin, more = {}) => ({ name, version: "1.0.0", origin, commit: null, native: false, ...more });
const read = (...packages) => ({ state: "read", packages });
const origin = (name) => `https://example.com/${name}`;

test("a lock nobody can read is refused, and a library on the disk is the user's own", () => {
  const review = (after, asked = []) => reviewLock({ before: read(), after, asked, trusted: () => false });
  assert.deepEqual(review({ state: "unreadable", packages: [] }), [{ name: "nsh.lock", code: "unreadable" }]);
  assert.deepEqual(review(read(at("mine", "path:../mine", { native: true }))), []);
  assert.deepEqual(review(read(at("ui", "registry"))), [{ name: "ui", code: "unknown" }]);
  assert.deepEqual(review(read(at("ui", "registry")), ["ui"]), []);
});

test("a directory newly named as a library has to have a manifest among the repository's own files", () => {
  const file = { hash: "x", mode: 0o644 };
  const files = { "libs/mine/nsh.json": file, "crates/own/Cargo.toml": file, "crates/own/src/lib.rs": file, "notes/read.md": file, "libs/away": { hash: "../../x", mode: "link" }, "libs/dir/nsh.json": { hash: "x", mode: "link" }, "nsh.json": file };
  const strays = (place, name = "app/nsh.json", before = []) => strayDirectories({ before, after: [{ name, place }], files }).length === 1;
  for (const place of ["libs/mine", ""]) assert.equal(strays(place), false, place);
  for (const place of [null, "libs", "libs/min", "notes", "libs/away", "libs/dir", "node_modules/local", "crates/own"]) assert.equal(strays(place), true, String(place));
  assert.deepEqual([strays("crates/own", "ext/Cargo.toml"), strays("crates/own/src/lib.rs", "crates/own/Cargo.toml"), strays("libs/mine", "ext/Cargo.toml")], [false, false, true], "a crate is known by its own manifest, and may name a file");
  assert.equal(strays(null, "app/nsh.json", [{ name: "app/nsh.json", place: null }]), false, "what was there before is the user's own");
  assert.equal(strays(null, "app/nsh.json", [{ name: "other/nsh.json", place: null }]), true);
});

test("a library is trusted by name in the registry only when chosen, and elsewhere at the commit that was looked at", () => {
  const trusted = trustedBy({
    originOf: (name) => origin(name.toLowerCase()),
    published: ["tool-extra"],
    chosen: [{ name: "Acme/Fixed", commit: "c1" }, { name: "acme/any" }],
    records: [{ name: "Some/Checked", approved: { commit: "c5" } }, { name: "some/refused" }],
  });
  const says = (name, origin, commit = null) => trusted(at(name, origin, { commit }));
  assert.deepEqual([says("tool-extra", "registry"), says("tool-extras", "registry")], [true, false]);
  assert.deepEqual([says("fixed", origin("acme/fixed"), "c1"), says("fixed", origin("acme/fixed"), "c2")], [true, false]);
  assert.equal(says("any", origin("acme/any"), "c9"), true);
  assert.deepEqual([says("checked", origin("some/checked"), "c5"), says("checked", origin("some/checked"), "c6")], [true, false]);
  assert.deepEqual([says("refused", origin("some/refused")), says("tool-extra", origin("evil/tool-extra"), "c1")], [false, false]);
});

test("the notes for exactly the versions in between", () => {
  const releases = ["0.12.0", "0.11.1", "0.11.0", "0.10.1", "0.10.0", "0.9.0"].map((version) => ({ version, text: `t${version}` }));
  const between = (from, range, to = "0.11.1") => [...notesBetween(releases, { from, range, to }).matchAll(/# (\S+)/g)].map((match) => match[1]);
  assert.deepEqual(between("0.10.1", null), ["0.11.1", "0.11.0"]);
  assert.deepEqual(between(null, "^0.9"), ["0.11.1", "0.11.0", "0.10.1", "0.10.0"]);
  assert.deepEqual(between(null, null), ["0.11.1"], "from where is not known: the newest that applies");
  assert.deepEqual(between("0.11.1", null), []);
});
