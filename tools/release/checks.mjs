/** What is looked at before a version goes out, and after. */
import { spawnSync } from "node:child_process";
import { generateKeyPairSync } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { pack } from "../../skills/nsh-app/scripts/lib/package.mjs";
import { digest, publicOf, signed } from "../../skills/nsh-app/scripts/lib/signed.mjs";
import { DATA, next, sign, Stop } from "./core.mjs";
import { writeWhole } from "./disk.mjs";
import { beginOn } from "./machines.mjs";
import { tryWithNsh } from "./trial.mjs";

export const freshKey = () => generateKeyPairSync("ed25519").privateKey.export({ format: "der", type: "pkcs8" }).subarray(-32).toString("base64");

export function grantBy(root, serial, keys) {
  const text = JSON.stringify({ serial, keys });
  return { text, signature: signed(root, text) };
}

/** The same files as those of another number, by keys that nobody believes outside of this. */
function under(files, version, { root, key }) {
  const says = { ...JSON.parse(files.get(DATA).toString("utf8")), version, root: publicOf(root), grant: grantBy(root, 1, [publicOf(key)]) };
  return new Map(files).set(DATA, Buffer.from(JSON.stringify(says)));
}

/** The names of the tests that failed, each with the beginning of what it says. */
export function failedIn(text) {
  const lines = text.split("\n");
  const found = lines.flatMap((line, at) => (/^\s*(not ok \d+ - |✖ )/.test(line) ? [lines.slice(at, at + 12).join("\n")] : []));
  return found.slice(0, 5).join("\n") || lines.slice(-20).join("\n");
}

/** `notes` is the file that remembers which package was looked at. */
export function createChecks({ folder, say, notes = null }) {
  const wanted = (seen, version) => {
    if (seen.version !== version || !["updated", "current"].includes(seen.state) || seen.status !== "ok" || seen.next === "failed") return JSON.stringify(seen);
    return null;
  };
  return {
    passed(what) {
      try {
        return readFileSync(notes, "utf8") === what;
      } catch {
        return false;
      }
    },
    pass: (what) => writeWhole(notes, what),
    async tests(directory) {
      const { error, status, stdout } = spawnSync("npm", ["test"], { cwd: directory, stdio: ["ignore", "pipe", "inherit"], encoding: "utf8", maxBuffer: 256 * 1024 * 1024 });
      if (error) throw new Stop(`the tests cannot be run: ${error.message}`);
      if (status !== 0) throw new Stop(`the tests do not pass:\n${failedIn(stdout)}`);
    },
    async trial(directory) {
      const result = await tryWithNsh({ skill: path.join(directory, folder), say });
      if (!result.ok) throw new Stop(`with a real NSH it does not work: ${result.why}\n${result.about}\nwhat there is to see: ${result.box}`);
      return result.version;
    },
    /** A copy that is out there gets this very version, by the real keys. */
    async renews({ from, to, version }) {
      const why = wanted(await beginOn(from, { site: { version, bytes: pack(to) } }), version);
      if (why) throw new Stop(`a copy of ${JSON.parse(from.get(DATA).toString("utf8")).version} does not come to ${version}: ${why}`);
    },
    /** The part in this version that brings newer ones does bring one: it cannot be put right from here any more. */
    async renewsAfter({ files, version }) {
      const [root, key] = [freshKey(), freshKey()];
      const later = sign(under(files, next(version), { root, key }), { digest, keys: { sign: (text) => signed(key, text) } });
      const why = wanted(await beginOn(under(files, version, { root, key }), { site: { version: next(version), bytes: pack(later) } }), next(version));
      if (why) throw new Stop(`a copy of ${version} would not come to the version after it: ${why}`);
    },
    /** The real server, as anybody finds it. */
    async stranger({ files, version }) {
      const why = wanted(await beginOn(files), version);
      return why ? { ok: false, why } : { ok: true };
    },
  };
}
