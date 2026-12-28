import { releasesIn } from "./page.mjs";

const PAGE = "https://nsh.dev/releases/upgrade/";
const MOST = 4 * 1024 * 1024;

/** What each release changed that an app may have to follow, from the toolchain's own site. */
export function createNshSite({ request = fetch } = {}) {
  return {
    async releases() {
      let page;
      try {
        const response = await request(PAGE, { signal: AbortSignal.timeout(20_000), headers: { "user-agent": "nsh-skills" } });
        if (!response.ok) return { ok: false, code: "failed" };
        page = (await response.text()).slice(0, MOST);
      } catch {
        return { ok: false, code: "offline" };
      }
      const value = releasesIn(page);
      return value.length > 0 ? { ok: true, value } : { ok: false, code: "failed" };
    },
  };
}
