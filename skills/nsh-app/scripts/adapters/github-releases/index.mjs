import { bytesOf, Failure, follow, limited } from "../../lib/download.mjs";
import { latestNumber, pageOf } from "../../lib/latest-tag.mjs";
import { MOST_BYTES, unpack } from "../../lib/package.mjs";

/** Where the files of a release are, and where that sends to. */
const HOSTS = ["github.com", "release-assets.githubusercontent.com", "objects.githubusercontent.com"];
const LONG_MS = 60_000;
const NUMBER = /^\d{1,6}\.\d{1,6}\.\d{1,6}$/;

/** What the file of a version is called, and the tag it hangs on. tools/release.mjs puts them there. */
export const fileOf = (version) => `nsh-app-${version}.json.gz`;
export const tagOf = (version) => `v${version}`;

/** Versions of this skill as the releases of a public repository, asked for without an account and without saying who asks. */
export function createGithubReleases({ repository, request = fetch }) {
  const page = pageOf(repository);
  return {
    id: "github-releases",
    newest: ({ within = LONG_MS } = {}) => latestNumber(repository, { within, request }),
    async fetch(version, { within = LONG_MS } = {}) {
      if (!NUMBER.test(version)) return { ok: false, code: "unmatched" };
      const got = await limited(within, async (signal) => {
        const { response } = await follow(`${page}/releases/download/${tagOf(version)}/${fileOf(version)}`, { hosts: HOSTS, signal, request });
        if (response.status !== 200) {
          response.body?.cancel().catch(() => {});
          // The tag comes before its file.
          throw new Failure(response.status === 404 ? "incomplete" : "failed");
        }
        return bytesOf(response, MOST_BYTES);
      });
      return got.ok ? unpack(got.value) : got;
    },
  };
}
