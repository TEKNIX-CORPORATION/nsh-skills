#!/usr/bin/env node
/**
 * For whoever maintains the skill: takes the pages about AI answers and
 * structured data from another project, as they are at one commit.
 *
 *   git clone https://github.com/coreyhaines31/marketingskills <folder>
 *   node tools/take-search-pages.mjs <folder>
 *
 * Read what has changed there before you ship it: these pages go to agents,
 * and somebody else has written them.
 */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const FROM = "coreyhaines31/marketingskills";
const PARTS = ["ai-seo", "schema"];
const TARGET = fileURLToPath(new URL("../skills/nsh-app/references/search/", import.meta.url));
const [clone] = process.argv.slice(2);
if (!clone) {
  console.error("usage: take-search-pages.mjs <clone of the other project>");
  process.exit(1);
}

const git = (...args) => execFileSync("git", ["-C", clone, ...args], { encoding: "utf8", maxBuffer: 16 * 1024 * 1024 }).trim();
const commit = git("rev-parse", "HEAD");
/** A page called SKILL.md inside of a skill is taken for another skill by what installs them. */
const placed = (name) => name.replace(/(^|\/)SKILL\.md$/, "$1guide.md");
/** The page itself: its head was for whoever chooses between skills. Where one sends to another it says the new name; what it tells of files elsewhere stays. */
const page = (text) => text.replace(/^---\n[\s\S]*?\n---\n+/, "").replace(/(\]\((?:\.\.\/)?)SKILL\.md/g, "$1guide.md").replace(/(?<![\w./`-])SKILL\.md/g, "guide.md");

const files = new Map([["LICENSE", git("show", `${commit}:LICENSE`) + "\n"]]);
for (const part of PARTS) {
  for (const name of git("ls-tree", "-r", "--name-only", commit, `skills/${part}/`).split("\n")) {
    if (name.startsWith(`skills/${part}/evals/`)) continue;
    if (!/\.(md|mjs)$/.test(name)) throw new Error(`${name}: what kind of file is this?`);
    const text = git("show", `${commit}:${name}`) + "\n";
    files.set(placed(name.slice("skills/".length)), name.endsWith(".md") ? page(text) : text);
  }
}

for (const name of readdirSync(TARGET)) rmSync(path.join(TARGET, name), { recursive: true });
for (const [name, text] of files) {
  mkdirSync(path.dirname(path.join(TARGET, name)), { recursive: true });
  writeFileSync(path.join(TARGET, name), text);
}
const sums = Object.fromEntries([...files].sort(([a], [b]) => (a < b ? -1 : 1)).map(([name, text]) => [name, createHash("sha256").update(text).digest("hex")]));
const about = "Pages of another project, taken as they are by tools/take-search-pages.mjs. Nothing in them is changed here.";
writeFileSync(path.join(TARGET, "taken.json"), `${JSON.stringify({ about, repository: FROM, commit, files: sums }, null, 2)}\n`);
console.log(FROM, commit.slice(0, 7), files.size, "files");
