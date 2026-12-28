import { appendFileSync, mkdirSync, readdirSync, rmSync } from "node:fs";
import path from "node:path";

const KEPT_DAYS = 7;

/** Where the words of other programs go. They are never printed for the agent. */
export function createFileLog({ directory, clock }) {
  let written = null;
  return {
    write(topic, text) {
      try {
        mkdirSync(directory, { recursive: true, mode: 0o700 });
        const file = path.join(directory, `${clock.day()}.log`);
        appendFileSync(file, `## ${new Date(clock.now()).toISOString()} ${topic}\n${text}\n`, { mode: 0o600 });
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
