/**
 * Puts a look into an app the way `references/looks.md` tells an agent to: the
 * command is the one that stands there, and what is connected comes from the
 * page of the look. By hand, for the sample app of a look:
 *
 *   node tests/looks/assemble.mjs harbor <folder that is not there yet>
 */
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

export const SKILL = fileURLToPath(new URL("../../skills/nsh-app/", import.meta.url));
const SAMPLES = fileURLToPath(new URL("./", import.meta.url));
const read = (...parts) => readFileSync(path.join(...parts), "utf8");
const ARRIVE = /^export const ARRIVE = \{\n[\s\S]*?^\};$/m;

/** What the page has for the system that this runs on. */
export function copying({ skill = SKILL, look, place, system = process.platform }) {
  const kind = system === "win32" ? "powershell" : "sh";
  const line = new RegExp(`^ *\`\`\`${kind}\\n *([^\\n]*look\\.new[^\\n]*)\\n *\`\`\`$`, "m").exec(read(skill, "references", "looks.md"))[1];
  const folder = path.join(skill, "assets", "looks", look);
  return { program: kind === "sh" ? "sh" : "powershell", words: [kind === "sh" ? "-c" : "-Command", line.replaceAll("<look>", folder).replaceAll("<place>", place)] };
}

export function copyLook({ root, ...given }) {
  const { program, words } = copying(given);
  const { status, stderr } = spawnSync(program, words, { cwd: root, encoding: "utf8" });
  if (status !== 0) throw new Error(stderr);
}

/** Which look an app has, by the only line that says so. */
export const lookIn = (root, place) => /^\/\/ From the look "([a-z][a-z0-9-]*)" of nsh-app;/.exec(existsSync(path.join(root, place, "look", "shell.tsx")) ? read(root, place, "look", "shell.tsx") : "")?.[1] ?? null;

/** The three places, each only where it is still missing. */
export function connect({ root, place, skill = SKILL, entry = "App.tsx" }) {
  const change = (name, turn) => writeFileSync(path.join(root, name), turn(read(root, name)));
  const page = read(skill, "assets", "looks", lookIn(root, place), "LOOK.md");
  change("nsh.json", (text) => `${JSON.stringify({ theme: `${place}/look/theme.json`, ...JSON.parse(text) }, null, 2)}\n`);
  change(entry, (text) => (/^import "[^"]*\/look\/fonts";$/m.test(text) ? text : `import "./${place}/look/fonts";\n${text}`));
  const [stock] = ARRIVE.exec(read(skill, "assets", "ui", "motion.ts"));
  change(`${place}/motion.ts`, (text) => text.replace(stock, () => ARRIVE.exec(page)[0]));
}

/** The kit as `kit` lays it down, but for what is there. `base` is the name of a file of controls. */
export function layKit({ root, place, base = "nsh-ui", skill = SKILL }) {
  const { files, controls } = JSON.parse(read(skill, "data", "kit.json"));
  mkdirSync(path.join(root, place), { recursive: true });
  for (const [from, to] of [...files.map((name) => [name, name]), [`primitives.${base}.tsx`, controls]]) cpSync(path.join(skill, "assets", "ui", from), path.join(root, place, to), { force: false });
}

/** The libraries by the name of their file of controls. The second is not published, so it has to be on this machine. */
export const LIBRARIES = { "nsh-ui": { "nsh-ui": "^0.2.0" }, ...(process.env.TSX_BASE_DIR ? { "tsx-base": { "tyray-nsh-ui": { path: path.resolve(process.env.TSX_BASE_DIR) } } } : {}) };

const depend = (root, base) => {
  const file = path.join(root, "nsh.json");
  writeFileSync(file, `${JSON.stringify({ ...JSON.parse(readFileSync(file, "utf8")), dependencies: LIBRARIES[base] }, null, 2)}\n`);
};

/** The whole screen of the page of a look, as an app of its own that is there with nothing but its manifest. */
export function example({ root, look, place = "src/ui", base = "nsh-ui", skill = SKILL }) {
  const page = read(skill, "assets", "looks", look, "LOOK.md");
  const [, code] = /^```tsx\n(import "[\s\S]*?)^```$/m.exec(page);
  writeFileSync(path.join(root, "App.tsx"), code.replaceAll('"./src/ui', `"./${place}`));
  depend(root, base);
  layKit({ root, place, base, skill });
  copyLook({ root, place, look, skill });
  connect({ root, place, skill });
}

/** The sample app of a look, with every screen it has. */
export function sample({ root, look, base = "nsh-ui", skill = SKILL }) {
  const place = "src/ui";
  cpSync(path.join(SAMPLES, look), root, { recursive: true });
  depend(root, base);
  layKit({ root, place, base, skill });
  copyLook({ root, place, look, skill });
  connect({ root, place, skill });
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const [look, root] = process.argv.slice(2);
  if (!look || !root || existsSync(root)) throw new Error("assemble.mjs <look> <folder that is not there yet>");
  sample({ root: path.resolve(root), look });
}
