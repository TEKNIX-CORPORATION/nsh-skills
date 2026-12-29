import { Failure, follow, limited } from "./download.mjs";

const HOST = "github.com";
const REPOSITORY = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})\/[A-Za-z0-9_][A-Za-z0-9._-]{0,99}$/;
const PAGE = /^\/[^/]+\/[^/]+\/releases\/tag\/([^/]+)$/;
const NUMBERED = /^v?(\d{1,6}\.\d{1,6}\.\d{1,6})$/;

/** Where a repository is, also after it was renamed or given to somebody else: then it sends on. */
export function pageOf(repository) {
  if (!REPOSITORY.test(repository)) throw new Error("no repository");
  return `https://${HOST}/${repository}`;
}

/** The number of the newest release of a repository. The address its page sends to says it, and costs nothing of what one machine may ask the API for in an hour. */
export const latestNumber = (repository, { within, request }) =>
  limited(within, async (signal) => {
    const { url, response } = await follow(`${pageOf(repository)}/releases/latest`, { hosts: [HOST], signal, request, arrived: ({ pathname }) => PAGE.test(pathname) });
    if (response) {
      response.body?.cancel().catch(() => {});
      // It sends to the list of all releases where there is none yet.
      throw new Failure(response.status === 200 ? "incomplete" : "failed");
    }
    const [, number] = NUMBERED.exec(PAGE.exec(url.pathname)[1]) ?? [];
    if (number === undefined) throw new Failure("unmatched");
    return number;
  });
