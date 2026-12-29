import { closeSync, constants, lstatSync, mkdirSync, openSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";

const KEPT_DAYS = 7;
/** Never through a link that somebody has laid there, and never waiting for whoever reads a pipe; Windows has no word for either. */
const APPEND = constants.O_WRONLY | constants.O_APPEND | constants.O_CREAT | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0);

/** Where the words of other programs go. They are never printed for the agent. */
export function createFileLog({ directory, clock }) {
  let written = null;
  return {
    write(topic, text) {
      try {
        mkdirSync(directory, { recursive: true, mode: 0o700 });
        if (lstatSync(directory).isSymbolicLink()) return;
        const file = path.join(directory, `${clock.day()}.log`);
        const handle = openSync(file, APPEND, 0o600);
        try {
          writeFileSync(handle, `## ${new Date(clock.now()).toISOString()} ${topic}\n${text}\n`);
        } finally {
          closeSync(handle);
        }
        written = file;
        const old = readdirSync(directory).filter((name) => /^\d{4}-\d\d-\d\d\.log$/.test(name)).sort().slice(0, -KEPT_DAYS);
        for (const name of old) rmSync(path.join(directory, name), { force: true });
      } catch {
        // A log that cannot be written must not stop the work.
      }
    },
    path: () => written,
  };
}
