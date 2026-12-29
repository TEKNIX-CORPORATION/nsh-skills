#!/usr/bin/env node
/**
 * For whoever maintains the skill: the keys.
 *
 *   node tools/keys.mjs create <file for the key at the root>
 *   node tools/keys.mjs replace <file of the key at the root> --lost | --leaked
 *
 * The key at the root says which key may sign versions, and nothing else. Its
 * file belongs on a medium that lies in a drawer, not on this machine. The key
 * that signs is kept in the keychain. No key is ever printed.
 */
import { closeSync, existsSync, fsyncSync, openSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { publicOf, verifies } from "../skills/nsh-app/scripts/lib/signed.mjs";
import { freshKey, grantBy } from "./release/checks.mjs";
import { alone, writeWhole } from "./release/disk.mjs";
import { createKeychain, SERVICE } from "./release/keychain.mjs";

const DATA = new URL("../skills/nsh-app/data/release.json", import.meta.url);

/** What `data/release.json` says from now on, and the key that signs. `kept` are the public halves of keys that stay good. */
export function renewed(says, root, { kept = [], fresh = freshKey }) {
  const key = fresh();
  const serial = says.root === publicOf(root) ? JSON.parse(says.grant.text).serial + 1 : 1;
  const grant = grantBy(root, serial, [...kept, publicOf(key)]);
  if (!verifies(publicOf(root), grant.text, grant.signature)) throw new Error("the grant is not good");
  return { key, says: { ...says, root: publicOf(root), grant } };
}

/** Whether a file there would lie in somebody's repository, from where it goes out with the next push. */
export function inRepository(file) {
  let at = realpathSync(path.dirname(path.resolve(file)));
  while (!existsSync(path.join(at, ".git"))) {
    if (path.basename(at) === ".git") return true;
    if (path.dirname(at) === at) return false;
    at = path.dirname(at);
  }
  return true;
}

function main([command, file, how]) {
  const says = JSON.parse(readFileSync(DATA, "utf8"));
  const keychain = createKeychain();
  const write = ({ key, says: next }) => {
    // The key first: a grant for a key that is nowhere would be of no use.
    keychain.write(key);
    writeWhole(fileURLToPath(DATA), `${JSON.stringify(next, null, 2)}\n`);
  };
  if (command === "create" && file) {
    if (keychain.read() !== null) throw new Error(`there is a key in the keychain already, under ${SERVICE}. To replace it, say replace`);
    if (inRepository(file)) throw new Error("that lies in a repository. The key at the root belongs on a medium of its own");
    const root = freshKey();
    const handle = openSync(file, "wx", 0o600);
    writeFileSync(handle, `${root}\n`);
    fsyncSync(handle);
    closeSync(handle);
    write(renewed({ ...says, root: null }, root, {}));
    console.log(`The key at the root is in ${file}. Put it away: whoever has it can sign for everybody who has installed this skill, and nobody can take that back.`);
  } else if (command === "replace" && file && ["--lost", "--leaked"].includes(how)) {
    const root = readFileSync(file, "utf8").trim();
    if (publicOf(root) !== says.root) throw new Error("that is not the key at the root of this skill");
    write(renewed(says, root, { kept: how === "--lost" ? JSON.parse(says.grant.text).keys : [] }));
    console.log(how === "--lost" ? "There is a new key. What the lost one has signed stays good." : "There is a new key, and the old one counts no more. Bring out a version now: a machine believes the old key until it has seen this grant.");
  } else throw new Error("say create <file>, or replace <file> --lost, or replace <file> --leaked");
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  let done = null;
  try {
    done = await alone();
    main(process.argv.slice(2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  } finally {
    await done?.();
  }
}
