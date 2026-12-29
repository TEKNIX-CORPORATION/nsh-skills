import { mkdirSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

/** The two programs that read an app's code are fetched once for all tests, and lie where the skill looks for them on the machine of the person whose folder is `home`, or whose data goes to `data`. */
export function shareReaders(home, data = path.join(home, ".local", "share")) {
  const shared = path.join(tmpdir(), "nsh-skills-test-tools");
  const programs = path.join(data, "nsh-skills");
  for (const place of [shared, programs]) mkdirSync(place, { recursive: true });
  symlinkSync(shared, path.join(programs, "tools"));
}
