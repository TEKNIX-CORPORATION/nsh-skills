/** What a program of the skill is made of, read from its text. */
import path from "node:path";

const IMPORTS = /^(?:import|export)\b[^;"']*?\bfrom\s*["']([^"'\n]+)["']|^import\s*["']([^"'\n]+)["']|\bimport\(\s*["']([^"'\n]+)["']\s*\)/gm;

/** What a file names that it needs, without what is only spoken of. */
export const importsOf = (text) => [...text.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(IMPORTS)].map((match) => match[1] ?? match[2] ?? match[3]);

/** Everything a program takes along, by name, itself first. `read` gives the text of a file. */
export function partsOf(entry, read) {
  const parts = [entry];
  for (const file of parts) {
    for (const name of importsOf(read(file)).filter((one) => one.startsWith("."))) {
      const part = path.posix.join(path.posix.dirname(file), name);
      if (!parts.includes(part)) parts.push(part);
    }
  }
  return parts;
}

/** What only an installation can change, each with what it is now: the part that chooses a version, the hook, the page an agent finds the skill by, and whom the skill believes. */
export function fixedParts(files, digest) {
  const read = (name) => files.get(name)?.toString("utf8") ?? "";
  const names = new Set(["SKILL.md", ...["scripts/nsh-app.mjs", "scripts/hook.mjs"].flatMap((entry) => partsOf(entry, read))]);
  const { root, source } = JSON.parse(read("data/release.json"));
  return new Map([...[...names].map((name) => [name, files.has(name) ? digest(files.get(name)) : null]), ["the key at the root", root], ["where versions are published", source]]);
}
