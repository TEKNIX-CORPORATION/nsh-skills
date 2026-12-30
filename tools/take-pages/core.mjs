/** Pages of another project: read at one commit, cut to what is needed here, and put in place all at once or not at all. */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";

const ABOUT = "Pages of another project, taken by tools/take-pages.mjs. What it leaves out or words differently is in tools/take-pages/sets.mjs. Change nothing here: take them anew.";

/** Why nothing was taken. */
export class Stop extends Error {}

/** Which lines of a page stand in a block of code, its fences among them. */
function codeIn(lines) {
  let fence = null;
  return lines.map((line) => {
    const [, mark, after] = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line) ?? [];
    if (!fence) return Boolean((fence = mark ?? null));
    if (mark && mark[0] === fence[0] && mark.length >= fence.length && !after.trim()) fence = null;
    return true;
  });
}

/** The headings of a page with the line each begins on, also one that is underlined. One in a block of code or in a quote is part of the text. An anchor above a heading belongs to it. */
function headingsOf(lines) {
  const code = codeIn(lines);
  const isText = (at) => at >= 0 && !code[at] && /^ {0,3}(?![>#|<]|[*+-] |\[[^\]]+\]:)\S/.test(lines[at]);
  const found = [];
  lines.forEach((line, at) => {
    if (code[at]) return;
    const [, signs, words] = /^ {0,3}(#{1,6})(?:\s+(.*))?$/.exec(line) ?? [];
    const [, under] = (!signs && isText(at - 1) && /^ {0,3}(=+|-+)\s*$/.exec(line)) || [];
    if (!signs && !under) return;
    let from = signs ? at : at - 1;
    while (under && isText(from - 1)) from--;
    const text = signs ? (words ?? "").trim() : lines.slice(from, at).map((part) => part.trim()).join(" ");
    const level = signs ? signs.length : under[0] === "=" ? 1 : 2;
    for (let above = from - 1; above >= 0 && /^(?:<a id="[^"]*"><\/a>)?\s*$/.test(lines[above]); above--) if (lines[above].trim()) from = above;
    found.push({ line: `${"#".repeat(level)} ${text}`, level, from });
  });
  return found;
}

/** Where a part of the page begins and ends: from its heading to the next one that is not below it. */
function partOf(lines, heading, name) {
  const all = headingsOf(lines);
  const own = all.filter(({ line }) => line === heading);
  if (own.length !== 1) throw new Stop(`${name} has the heading "${heading}" ${own.length} times`);
  const next = all.slice(all.indexOf(own[0]) + 1).find(({ level }) => level <= own[0].level);
  return [own[0].from, next?.from ?? lines.length];
}

/** One page as it is to be here. `take` and `without` name parts by their heading, `change` words that stand there exactly once. */
export function pageOf(text, { from, take, without = [], change = [] }) {
  let page = text.replace(/^---\n[\s\S]*?\n---\n+/, "").trim();
  if (take) {
    const lines = page.split("\n");
    page = take.map((heading) => lines.slice(...partOf(lines, heading, from)).join("\n").trim()).join("\n\n");
  }
  for (const heading of without) {
    const lines = page.split("\n");
    const [first, end] = partOf(lines, heading, from);
    page = [lines.slice(0, first).join("\n").trim(), lines.slice(end).join("\n").trim()].filter(Boolean).join("\n\n");
  }
  for (const [old, now] of change) {
    const times = page.split(old).length - 1;
    if (times !== 1) throw new Stop(`${from} has these words ${times} times: ${old}`);
    page = page.replace(old, () => now);
  }
  // A page called SKILL.md inside of a skill is taken for another skill by what installs them.
  return `${page.trim().replace(/(\]\((?:\.\.\/)?)SKILL\.md/g, "$1guide.md").replace(/(?<![\w./`-])SKILL\.md/g, "guide.md")}\n`;
}

const slugOf = (heading) => heading.replace(/^#+ /, "").replace(/[`*]/g, "").trim().toLowerCase().replace(/[^\p{L}\p{M}\p{N}_\- ]/gu, "").replaceAll(" ", "-");

/** A page without what it only shows: blocks of code, and code in a sentence. */
function spoken(text) {
  const lines = text.split("\n");
  const code = codeIn(lines);
  return lines.filter((_, at) => !code[at]).join("\n").replace(/`[^`\n]*`/g, "");
}

/** Where the links of a page lead: those in a sentence, with or without a title, and those listed at its end. */
const linksOf = (text) => [...spoken(text).matchAll(/\]\(\s*<?([^)\s>]+)>?(?:\s+(?:"[^"]*"|'[^']*'|\([^)]*\)))?\s*\)|^ {0,3}\[[^\]\n]+\]:\s*<?([^\s>]+)/gm)].map(([, inline, listed]) => inline ?? listed);

/** The parts of a page that a link can lead to. */
const partsOf = (text) => new Set([...headingsOf(text.split("\n")).map(({ line }) => slugOf(line)), ...[...spoken(text).matchAll(/<a id="([^"]*)"><\/a>/g)].map(([, id]) => id)]);

/** The links in the pages that lead to a page or a part that is not among them. */
export function brokenLinks(files) {
  const broken = [];
  for (const [name, text] of files) {
    if (!name.endsWith(".md")) continue;
    for (const link of linksOf(text)) {
      if (/^(?:https?:|mailto:)/.test(link)) continue;
      const [file, part] = link.split("#");
      const other = files.get(file ? path.posix.join(path.posix.dirname(name), file) : name);
      if (other === undefined || (part && !partsOf(other).has(part))) broken.push(`${name}: ${link}`);
    }
  }
  return broken;
}

/** What the clone has at that commit, whatever it is at now. */
function filesIn(clone, commit) {
  // Neither what surrounds this command (GIT_DIR and its kind) nor a replacement noted in the clone may put something else in the place of that commit.
  const env = { ...Object.fromEntries(Object.entries(process.env).filter(([name]) => !/^GIT_/i.test(name))), GIT_NO_LAZY_FETCH: "1" };
  const git = (...args) => execFileSync("git", ["--no-replace-objects", "-C", clone, ...args], { encoding: "utf8", env, maxBuffer: 64 * 1024 * 1024, stdio: ["ignore", "pipe", "ignore"] });
  let listed;
  try {
    listed = git("ls-tree", "-r", "-z", "--full-tree", `${commit}^{commit}`);
  } catch {
    throw new Stop(`the clone ${clone} has no commit ${commit}: is it one of this project, and are its newest commits there?`);
  }
  const files = new Map(listed.split("\0").filter(Boolean).map((entry) => {
    const [, mode, , id, name] = /^(\d+) (\w+) ([0-9a-f]+)\t([\s\S]*)$/.exec(entry);
    return [name, { mode, id }];
  }));
  return {
    names: [...files.keys()],
    read(name) {
      const file = files.get(name);
      if (!file) throw new Stop(`${name} is not there`);
      if (!/^100/.test(file.mode)) throw new Stop(`${name} is no file of its own but a link`);
      try {
        return git("cat-file", "blob", file.id);
      } catch {
        throw new Stop(`${name} cannot be read: is the clone a whole one?`);
      }
    },
  };
}

/** Every file of the set by the name it has here. */
export function filesOf(set, clone) {
  const source = filesIn(clone, set.commit);
  const files = new Map();
  const add = (name, text) => {
    // The skill is installed on disks that take "Guide.md" and "guide.md" for one, whatever this one does.
    if ([...files.keys()].some((other) => other.toLowerCase() === name.toLowerCase())) throw new Stop(`two files would be called ${name}`);
    files.set(name, text);
  };
  for (const entry of set.pages) {
    if (!entry.from.endsWith("/")) {
      const text = source.read(entry.from);
      add(entry.to, entry.to.endsWith(".md") ? pageOf(text, entry) : `${text.trim()}\n`);
      continue;
    }
    const inside = source.names.filter((name) => name.startsWith(entry.from) && !(entry.leave ?? []).some((folder) => name.startsWith(entry.from + folder)));
    if (inside.length === 0) throw new Stop(`${entry.from} is not there`);
    for (const from of inside) {
      if (!/\.(md|mjs)$/.test(from)) throw new Stop(`${from}: what kind of file is this?`);
      const to = entry.to + from.slice(entry.from.length).replace(/(^|\/)SKILL\.md$/, "$1guide.md");
      add(to, from.endsWith(".md") ? pageOf(source.read(from), { from }) : `${source.read(from).trim()}\n`);
    }
  }
  const broken = brokenLinks(files);
  if (broken.length > 0) throw new Stop(`links that lead nowhere here: ${broken.join(", ")}`);
  return files;
}

/** Takes a set in place of the one that is there. `rename` is there for the tests. */
export function takePages({ set, clone, target, rename = renameSync }) {
  const beside = (end) => path.join(path.dirname(target), `.${path.basename(target)}.${end}`);
  const [fresh, old] = [beside("new"), beside("old")];
  // A run that was cut off between the two moves has left the pages of before under the other name.
  if (existsSync(old) && !existsSync(target)) rename(old, target);
  for (const left of [old, fresh]) rmSync(left, { recursive: true, force: true });

  const files = filesOf(set, clone);
  const sums = Object.fromEntries([...files].sort(([a], [b]) => (a < b ? -1 : 1)).map(([name, text]) => [name, createHash("sha256").update(text).digest("hex")]));
  try {
    for (const [name, text] of [...files, ["taken.json", `${JSON.stringify({ about: ABOUT, repository: set.repository, commit: set.commit, files: sums }, null, 2)}\n`]]) {
      mkdirSync(path.dirname(path.join(fresh, name)), { recursive: true });
      writeFileSync(path.join(fresh, name), text);
    }
    const before = existsSync(target);
    if (before) rename(target, old);
    try {
      rename(fresh, target);
    } catch (error) {
      if (before) rename(old, target);
      throw error;
    }
  } finally {
    rmSync(fresh, { recursive: true, force: true });
  }
  rmSync(old, { recursive: true, force: true });
  return files;
}
