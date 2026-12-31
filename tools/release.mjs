#!/usr/bin/env node
/**
 * For whoever maintains the skill: brings out a version.
 *
 *   node tools/release.mjs 1.0.1 [--same-installation | --new-installation] [--forget code,code]
 *
 * It can be run again at any time: what is done already is not done twice.
 * docs in plans/self-update/README.md, step 4.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { fileOf, tagOf } from "../skills/nsh-app/scripts/adapters/github-releases/index.mjs";
import { examine } from "../skills/nsh-app/scripts/core/releases.mjs";
import { pack } from "../skills/nsh-app/scripts/lib/package.mjs";
import { digest, signed, verifies } from "../skills/nsh-app/scripts/lib/signed.mjs";
import { createChecks } from "./release/checks.mjs";
import { DATA, release, Stop } from "./release/core.mjs";
import { alone, writeWhole } from "./release/disk.mjs";
import { createGithubHub } from "./release/github.mjs";
import { createKeychain, SERVICE } from "./release/keychain.mjs";
import { fixedParts } from "./release/parts.mjs";
import { byFolderOnly, createRepository } from "./release/repository.mjs";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const FOLDER = "skills/nsh-app";
/** Who brings versions out, as `gh` knows them. */
const ACCOUNT = "teknixglobal";
const SKILL = path.join(ROOT, FOLDER);

function wish(words) {
  const asked = { version: null, installation: null, forgotten: [] };
  for (let at = 0; at < words.length; at += 1) {
    if (words[at] === "--same-installation" || words[at] === "--new-installation") asked.installation = words[at].slice(2).split("-")[0];
    else if (words[at] === "--forget" && at + 1 < words.length) asked.forgotten = words[(at += 1)].split(",");
    else if (asked.version === null && !words[at].startsWith("-")) asked.version = words[at].replace(/^v/, "");
    else throw new Stop(`what is ${words[at]}?`);
  }
  return asked;
}

async function main() {
  const asked = wish(process.argv.slice(2));
  byFolderOnly();
  const done = await alone();
  try {
    const say = (line) => console.log(line);
    const keychain = createKeychain();
    const data = () => JSON.parse(readFileSync(path.join(SKILL, DATA), "utf8"));
    const { source, root, grant } = data();
    const trust = { verifies, digest, trust: { root, grant }, records: { read: () => null, list: () => [] } };
    const repo = createRepository({ directory: ROOT });
    const result = await release(asked, {
      say,
      repo,
      hub: createGithubHub({ repository: source, account: ACCOUNT }),
      skill: { files: (commit) => repo.filesAt(commit, FOLDER), write: (values) => writeWhole(path.join(SKILL, DATA), `${JSON.stringify({ ...data(), ...values }, null, 2)}\n`) },
      checks: createChecks({ folder: FOLDER, say, notes: repo.aside("nsh-skills-checked") }),
      packages: {
        fileOf,
        tagOf,
        pack,
        digest,
        fixed: (files) => fixedParts(files, digest),
        trusted: (files) => examine(trust, files),
        keys: {
          sign(text) {
            const secret = keychain.read();
            if (!secret) throw new Stop(`the key that signs is not in the keychain, under ${SERVICE}: see tools/keys.mjs`);
            return signed(secret, text);
          },
        },
      },
    });
    say(`${result.version} is out and is found: ${result.digest}`);
  } finally {
    await done();
  }
}

main().catch((error) => {
  console.error(error instanceof Stop ? error.message : error);
  process.exitCode = 1;
});
