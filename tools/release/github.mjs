/** Releases on GitHub, with an account that may write there: an organization owns the repository, and nobody signs in as one. What installed copies see is asked for as they ask: without any account. */
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { createGithubReleases } from "../../skills/nsh-app/scripts/adapters/github-releases/index.mjs";
import { compare, isNumber, Stop } from "./core.mjs";

const TAG = /^v(\d+\.\d+\.\d+)$/;

export function createGithubHub({ repository, account, command = "gh", request = fetch }) {
  let token = process.env.GH_TOKEN ?? null;
  const call = (args, input) => {
    token ??= spawnSync(command, ["auth", "token", "-u", account], { encoding: "utf8" }).stdout?.trim() || null;
    if (!token) throw new Stop(`nobody is signed in as ${account}: gh auth login`);
    const { status, stdout, stderr } = spawnSync(command, ["api", ...args], { env: { ...process.env, GH_TOKEN: token }, input, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
    if (status !== 0) throw new Stop(`GitHub: ${stderr.trim().slice(0, 500)}`);
    return stdout.trim() === "" ? null : JSON.parse(stdout);
  };
  const json = (method, address, value) => call(["-X", method, address, "--input", "-"], JSON.stringify(value));
  const plain = ({ id, tag_name: tag, draft, prerelease, assets }) => ({ id, tag, draft, prerelease, files: assets.map(({ id: file, name, digest, state }) => ({ id: file, name, digest: state === "uploaded" ? (digest ?? "").replace(/^sha256:/, "") : null })) });
  const all = () => call([`repos/${repository}/releases?per_page=100`, "--paginate", "--slurp"]).flat().map(plain);
  const published = () => all().filter(({ draft, prerelease, tag }) => !draft && !prerelease && isNumber(TAG.exec(tag)?.[1])).map((one) => ({ ...one, version: TAG.exec(one.tag)[1] }));
  const outside = createGithubReleases({ repository, request });

  return {
    /** All versions that are out, the oldest first, each with its files. */
    out: async () => published().sort((one, other) => compare(one.version, other.version)),
    async fetch(version) {
      const got = await outside.fetch(version);
      if (!got.ok) throw new Stop(`${version} cannot be had from the server: ${got.code}`);
      return got.value;
    },
    /** The commit a tag is on, where the releases are. */
    async commitOf(tag) {
      let { object } = call([`repos/${repository}/git/ref/tags/${encodeURIComponent(tag)}`]);
      while (object.type === "tag") ({ object } = call([`repos/${repository}/git/tags/${object.sha}`]));
      return object.sha;
    },
    async draft(tag) {
      const found = all().filter((one) => one.draft && one.tag === tag);
      if (found.length > 1) throw new Stop(`there are ${found.length} drafts for ${tag}. Take away all but one`);
      return found[0] ?? null;
    },
    async begin(tag, version) {
      const body = "Copies that are installed bring this version by themselves, with the first piece of work of the day. New here? The README says how to install.";
      return plain(json("POST", `repos/${repository}/releases`, { tag_name: tag, name: version, body, draft: true }));
    },
    async put({ id }, name, bytes) {
      // The server wants to know how long it is, which `gh` tells only of a file.
      const box = mkdtempSync(path.join(tmpdir(), "nsh upload "));
      try {
        const file = path.join(box, "package");
        writeFileSync(file, bytes);
        call(["-X", "POST", `https://uploads.github.com/repos/${repository}/releases/${id}/assets?name=${encodeURIComponent(name)}`, "-H", "Content-Type: application/gzip", "--input", file]);
      } finally {
        rmSync(box, { recursive: true, force: true });
      }
    },
    drop: async (release, { id }) => void call(["-X", "DELETE", `repos/${repository}/releases/assets/${id}`]),
    publish: async ({ id }) => void json("PATCH", `repos/${repository}/releases/${id}`, { draft: false, make_latest: "true" }),
  };
}
