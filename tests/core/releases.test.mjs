import assert from "node:assert/strict";
import { test } from "node:test";
import { choices, compare, examine, has, heed, isNumber, named, soundNames, take, tidy } from "../../skills/nsh-app/scripts/core/releases.mjs";
import { digest, signed } from "../../skills/nsh-app/scripts/lib/signed.mjs";
import { createShellWorld, freshKey, grantBy, versionOf } from "../fakes/versions.mjs";

const DAY = 24 * 60 * 60 * 1000;
const INSTALLED = "1.0.0+0123456789abcdef";
const offered = async (deps) => {
  const names = [];
  for await (const { name } of choices(deps)) names.push(name);
  return names;
};
const changed = (files, name, text) => new Map(files).set(name, Buffer.from(text));
const signedOf = (files) => JSON.parse(files.get("signed.json"));

test("the highest version on the shelf that is whole and signed comes first, and the installed copy last", async () => {
  const world = createShellWorld();
  assert.deepEqual(await offered(world.deps), [INSTALLED]);
  for (const version of ["1.2.0", "1.10.0", "1.9.0", "1.0.0"]) await world.lay(version);
  assert.deepEqual(await offered(world.deps), ["1.10.0", "1.9.0", "1.2.0", "1.0.0", INSTALLED]);
  assert.deepEqual([compare("1.10.0", "1.9.0") > 0, compare("1.0.0", "1.0.0"), compare("0.9.9", "1.0.0") < 0], [true, 0, true]);
  for (const no of ["1.0", "01.0.0", "1.0.0-beta", "1.0.0+a", "v1.0.0", " 1.0.0", "1.0.0\n", "1234567.0.0", null, 1]) assert.equal(isNumber(no), false, String(no));
  // Another copy that is installed on the same machine, for another agent, runs the same one.
  const other = createShellWorld({ installed: "1.3.0" });
  assert.equal((await choices({ ...world.deps, installed: other.deps.installed }).next()).value.name, "1.10.0");
});

test("a version on the shelf of which one file is missing, more or changed is passed over for the next one", async () => {
  const spoiled = {
    "one byte in a page nobody runs": (files) => changed(files, "references/a.md", "b\n"),
    "the program": (files) => changed(files, "scripts/command.mjs", "// mine\n"),
    "one more file": (files) => changed(files, "scripts/more.mjs", ""),
    "one less": (files) => {
      const left = new Map(files);
      left.delete("references/a.md");
      return left;
    },
    "one in place of another": (files) => {
      const left = changed(files, "references/b.md", "a\n");
      left.delete("references/a.md");
      return left;
    },
    "a list that was made to fit": (files) => {
      const { manifest, ...rest } = signedOf(files);
      const { files: listed, ...facts } = JSON.parse(manifest);
      const text = JSON.stringify({ ...facts, files: { ...listed, "references/a.md": digest(Buffer.from("b\n")) } });
      return changed(changed(files, "references/a.md", "b\n"), "signed.json", JSON.stringify({ ...rest, manifest: text }));
    },
    "no word of who has signed it": (files) => {
      const left = new Map(files);
      left.delete("signed.json");
      return left;
    },
    "a word that is none": (files) => changed(files, "signed.json", "null"),
  };
  for (const [what, spoil] of Object.entries(spoiled)) {
    const world = createShellWorld();
    await world.lay("1.1.0");
    await world.shelf.put("1.2.0", spoil(world.make("1.2.0")));
    assert.deepEqual(await offered(world.deps), ["1.1.0", INSTALLED], what);
    assert.equal(await named(world.deps, "1.2.0"), null, what);
  }
});

test("nothing is run that the right key has not signed for exactly these files and this number", async () => {
  const world = createShellWorld();
  const [foreign, stranger] = [freshKey(), freshKey()];
  const mine = world.make("1.2.0");
  const one = world.make("1.1.0");
  const cases = {
    "signed by a key nobody has named": world.make("1.2.0", { key: foreign }),
    "a grant by somebody else's root": versionOf("1.2.0", { key: foreign, grant: grantBy(stranger, 9, [foreign]) }),
    "a grant that the key for versions has signed for itself": versionOf("1.2.0", { key: foreign, grant: grantBy(world.key, 9, [foreign]) }),
    "the word of one version with the files of another": new Map(mine).set("signed.json", one.get("signed.json")),
    "another number than it lies under": one,
    "a signature that is none": changed(mine, "signed.json", JSON.stringify({ ...signedOf(mine), signature: "" })),
    "a signature of something else": changed(mine, "signed.json", JSON.stringify({ ...signedOf(mine), signature: signed(world.key, "") })),
    "a kind this copy cannot run": world.make("1.2.0", { says: { shell: 2 } }),
    "no kind at all": world.make("1.2.0", { says: { shell: undefined } }),
  };
  for (const [what, files] of Object.entries(cases)) {
    await world.shelf.drop("1.2.0");
    await world.shelf.put("1.2.0", files);
    assert.deepEqual([what, await offered(world.deps)], [what, [INSTALLED]]);
  }
  assert.equal(examine(world.deps, cases["a kind this copy cannot run"]).code, "other_shell");
  assert.equal(examine(world.deps, cases["signed by a key nobody has named"]).code, "bad_signature");
  assert.equal(examine(world.deps, cases["the word of one version with the files of another"]).code, "bad_archive");
  assert.deepEqual(examine(world.deps, mine), { ok: true, value: { version: "1.2.0", installed: "1.0.0" } });
});

test("an old version that somebody has put back is not chosen, and still ends the work that it began", async () => {
  const world = createShellWorld({ installed: "1.1.0" });
  await world.lay("1.0.5");
  assert.deepEqual(await offered(world.deps), ["1.1.0+0123456789abcdef"], "lower than the installed copy");
  await world.lay("1.3.0");
  await world.lay("1.2.0");
  assert.equal((await offered(world.deps))[0], "1.3.0");
  assert.deepEqual([(await named(world.deps, "1.0.5")).name, (await named(world.deps, "1.2.0")).file], ["1.0.5", "/state/guides/1.2.0/scripts/command.mjs"]);
});

test("the installed copy goes by its number and what is in it, so that no published one of the same number passes for it", async () => {
  const world = createShellWorld();
  assert.equal((await named(world.deps, INSTALLED)).file, "/skill/scripts/command.mjs");
  for (const no of ["1.0.0", "1.0.0+", "1.0.0+ffffffffffffffff", "1.1.0+0123456789abcdef", "../1.0.0", "", null, 7]) assert.equal(await named(world.deps, no), null, String(no));
  await world.lay("1.0.0");
  assert.deepEqual([(await named(world.deps, "1.0.0")).file, (await named(world.deps, INSTALLED)).file], ["/state/guides/1.0.0/scripts/command.mjs", "/skill/scripts/command.mjs"]);
});

test("names that would not make the same files on every disk are refused, before anything is written", () => {
  for (const good of [["a.mjs", "b/a.mjs", "b/c.mjs"], ["scripts/core/x.test.ts", "GUIDE.md"]]) assert.equal(soundNames(good), true);
  for (const bad of [["../a"], ["a/../b"], ["/a"], ["a//b"], ["a/"], [""], ["."], ["a/.b"], [".hidden"], ["A.md", "a.md"], ["Dir/a", "dir/b"], ["a", "a/b"], ["a/b", "a"], ["x", "x"], ["aux.mjs"], ["CON"], ["lib/nul.txt"], ["com1.mjs"], ["a:b"], ["a\\b"], ["a."], ["a b"], ["a\n"], ["é.md"], ["x".repeat(101)]]) {
    assert.equal(soundNames(bad), false, JSON.stringify(bad));
  }
  const world = createShellWorld();
  assert.equal(examine(world.deps, world.make("1.2.0", { files: { "aux.mjs": "" } })).code, "bad_archive");
  assert.equal(examine(world.deps, world.make("1.2.0", { files: { "scripts/a.mjs": "", "Scripts/b.mjs": "" } })).code, "bad_archive");
  assert.equal(examine(world.deps, world.make("1.2.0", { files: { "big.bin": "x".repeat(8 * 1024 * 1024) } })).code, "too_large");
});

test("a key that was lost: versions of the old one and of the new one are both run", async () => {
  const world = createShellWorld();
  await world.lay("1.1.0");
  const next = freshKey();
  const files = world.make("1.2.0", { key: next, grant: grantBy(world.root, 2, [world.key, next]) });
  heed(world.deps, files);
  await world.shelf.put("1.2.0", files);
  assert.deepEqual(await offered(world.deps), ["1.2.0", "1.1.0", INSTALLED]);
});

test("a key that got out: what it has signed is not run any more, whatever its number and wherever it lies", async () => {
  const world = createShellWorld();
  const next = freshKey();
  await world.lay("1.1.0");
  await world.lay("7.0.0");
  const files = world.make("1.2.0", { key: next, grant: grantBy(world.root, 2, [next]) });
  assert.deepEqual(await offered(world.deps), ["7.0.0", "1.1.0", INSTALLED], "nobody here has heard of it yet");
  // It holds from the moment it is seen, also when the version that brought it is of no use.
  heed(world.deps, changed(files, "scripts/command.mjs", "broken"));
  assert.deepEqual(await offered(world.deps), [INSTALLED]);
  await world.shelf.put("1.2.0", files);
  assert.deepEqual(await offered(world.deps), ["1.2.0", INSTALLED]);
  // Who has the old key still has the old grant.
  heed(world.deps, world.make("8.0.0"));
  assert.deepEqual(world.records.list("grant-"), ["grant-2"]);
  assert.equal(examine(world.deps, world.make("8.0.0")).code, "bad_signature");
});

test("a grant counts only when the one key at the root has signed it and it says something, and what is remembered of one is looked at like any other", async () => {
  const world = createShellWorld();
  const next = freshKey();
  const forged = [grantBy(freshKey(), 5, [next]), grantBy(world.key, 5, [next]), { text: grantBy(world.root, 5, [next]).text, signature: world.grant.signature }];
  const empty = ['{"serial":5,"keys":[]}', '{"serial":0,"keys":["a"]}', '{"serial":5.5,"keys":["a"]}', '{"serial":5,"keys":[7]}', "null", "no"].map((text) => ({ text, signature: signed(world.root, text) }));
  for (const grant of [...forged, ...empty, null, "x", { text: 7 }]) {
    heed(world.deps, world.make("1.2.0", { key: next, grant }));
    assert.deepEqual(world.records.list(""), [], JSON.stringify(grant));
    world.records.write("grant-5", grant);
    assert.equal(examine(world.deps, world.make("1.2.0", { key: next, grant })).code, "bad_signature");
    assert.equal(examine(world.deps, world.make("1.2.0")).ok, true);
    world.records.remove("grant-5");
  }
  // An installed copy with another root believes nothing of all this.
  const other = createShellWorld();
  heed(other.deps, world.make("1.2.0", { grant: grantBy(world.root, 5, [world.key]) }));
  assert.deepEqual([other.records.list("").length, examine(other.deps, world.make("1.2.0")).code], [0, "bad_signature"]);
});

test("a set of the right number that may not be run is taken away, so that the right one can come", async () => {
  const world = createShellWorld();
  await world.shelf.put("1.2.0", world.make("1.2.0", { key: freshKey() }));
  assert.deepEqual([await has(world.deps, "1.2.0"), world.shelf.sets.size], [false, 0]);
  assert.deepEqual(await take(world.deps, world.make("1.2.0"), "1.2.0"), { ok: true });
  assert.deepEqual([await has(world.deps, "1.2.0"), world.tried], [true, ["/state/guides/.new-1.2.0/scripts/command.mjs"]]);
  world.works = false;
  assert.deepEqual([await take(world.deps, world.make("1.3.0"), "1.3.0"), world.shelf.sets.has("1.3.0")], [{ ok: false, code: "does_not_run" }, false]);
});

test("what nobody has used for a week goes; the two newest that are signed stay, and what somebody still needs", async () => {
  const world = createShellWorld();
  await world.lay("1.1.0");
  await world.clock.sleep(30 * DAY);
  await tidy(world.deps, []);
  assert.deepEqual(await offered(world.deps), ["1.1.0", INSTALLED], "the only one stays, however long nobody came");
  for (const version of ["1.2.0", "1.3.0", "1.4.0"]) await world.lay(version);
  await world.shelf.put("9.9.8", world.make("9.9.8", { key: freshKey() }));
  await world.shelf.put("9.9.9", world.make("9.9.9", { key: freshKey() }));
  await world.clock.sleep(8 * DAY);
  await tidy(world.deps, ["1.1.0", "1.0.0+0123456789abcdef", "5.5.5"]);
  assert.deepEqual([...world.shelf.sets.keys()].sort(), ["1.1.0", "1.3.0", "1.4.0"], "two that nobody has signed push no real one out");
});

test("trouble with the shelf leaves the installed copy, and is written down", async () => {
  const world = createShellWorld();
  await world.lay("1.1.0");
  world.shelf.used = async () => { throw new Error("read only"); };
  assert.equal((await offered(world.deps))[0], "1.1.0", "that it is used could not be noted");
  world.shelf.read = async () => { throw new Error("cut off"); };
  assert.deepEqual(await offered(world.deps), [INSTALLED]);
  world.shelf.list = async () => { throw new Error("no such place"); };
  assert.deepEqual(await offered(world.deps), [INSTALLED]);
  await tidy(world.deps, []);
  assert.ok(["cut off", "no such place"].every((words) => world.logged.some(([topic, text]) => topic === "skill" && text.includes(words))));
});
