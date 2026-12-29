/** Every file of a copy of this skill, by name. What a system puts beside them, such as `.DS_Store`, is no part of it. */
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

export function filesOf(home) {
  const files = new Map();
  for (const waiting = [""]; waiting.length > 0; ) {
    const at = waiting.pop();
    for (const entry of readdirSync(path.join(home, at), { withFileTypes: true })) {
      const name = at ? `${at}/${entry.name}` : entry.name;
      if (entry.name.startsWith(".")) continue;
      if (entry.isDirectory()) waiting.push(name);
      else files.set(name, readFileSync(path.join(home, name)));
    }
  }
  return new Map([...files].sort(([one], [other]) => (one < other ? -1 : 1)));
}
