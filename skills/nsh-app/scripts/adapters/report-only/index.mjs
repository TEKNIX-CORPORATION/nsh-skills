import { findDistribution } from "../../lib/distribution.mjs";

const HANDLED_ELSEWHERE = ["official", "homebrew"];
const unsupported = async () => ({ ok: false, code: "unsupported" });

/** Any other installation: used as it is, never changed. */
export function createReportOnly({ archive, find = findDistribution }) {
  return {
    id: "report-only",
    capabilities: () => ({ install: false, upgrade: false, components: false, keep: false }),
    async locate() {
      const found = await find();
      return found && !HANDLED_ELSEWHERE.includes(found.manager) ? found : null;
    },
    newest: unsupported,
    install: unsupported,
    upgrade: unsupported,
    restoreComponents: unsupported,
    keep: unsupported,
    discard: async () => {},
    keeps: archive.keeps,
    runs: archive.runs,
  };
}
