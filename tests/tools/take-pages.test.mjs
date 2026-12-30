import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { brokenLinks, filesOf, pageOf, Stop, takePages } from "../../tools/take-pages/core.mjs";
import { SETS } from "../../tools/take-pages/sets.mjs";

const PATTERNS = `# All patterns

Read \`slides.md\` too.

## A. Plain

### 1. One

See rule 3.

> ## Speed
>
> Slow pages lose people.

<a id="group-b"></a>

## B. Slides

\`\`\`md
## C. Whole
\`\`\`

<a id="group-c"></a>

## C. Whole

### 3. Three

~~~~
\`\`\`
## A. Plain
~~~~

Run \`scan.py\` first. Then read.

<a id="group-d"></a>
## Keep

- What is odd, see [editing](edit.md).
`;

/** The other project, with a history: `commit` is where it was read, and it has gone on since. */
function createProject(t, change = () => {}) {
  const box = mkdtempSync(path.join(tmpdir(), "take-"));
  t.after(() => rmSync(box, { recursive: true, force: true }));
  const clone = path.join(box, "clone");
  mkdirSync(clone);
  const env = { PATH: process.env.PATH, HOME: box, GIT_CONFIG_NOSYSTEM: "1", GIT_AUTHOR_NAME: "x", GIT_AUTHOR_EMAIL: "x@example.com", GIT_COMMITTER_NAME: "x", GIT_COMMITTER_EMAIL: "x@example.com" };
  const git = (...args) => execFileSync("git", ["-C", clone, "-c", "core.autocrlf=false", ...args], { encoding: "utf8", env, stdio: ["ignore", "pipe", "ignore"] }).trim();
  const write = (name, text) => {
    mkdirSync(path.dirname(path.join(clone, name)), { recursive: true });
    writeFileSync(path.join(clone, name), text);
  };
  git("init", "-q");
  write("LICENSE", "Do what you want.\n");
  write("skill/SKILL.md", "---\nname: x\n---\n\n# Write well\n\nWord by word: [words](words.md), or [patterns](patterns.md).\n\n## Answer\n\nAsk, then stop.\n\n### Files\n\nTouch none.\n\n## Voice\n\nPlain.\n");
  write("skill/words.md", "# Words\n\n## Which one?\n");
  write("skill/patterns.md", PATTERNS);
  change({ write, clone });
  git("add", "-A");
  git("commit", "-qm", "read");
  const commit = git("rev-parse", "HEAD");
  const set = {
    repository: "acme/words",
    commit,
    pages: [
      { from: "LICENSE", to: "LICENSE" },
      { from: "skill/SKILL.md", to: "guide.md", without: ["## Answer"], change: [["(patterns.md)", "(patterns/plain.md#a-plain)"]] },
      { from: "skill/words.md", to: "words.md" },
      { from: "skill/patterns.md", to: "patterns/plain.md", take: ["## A. Plain"] },
      { from: "skill/patterns.md", to: "patterns/whole.md", take: ["## C. Whole", "## Keep"], change: [["Run `scan.py` first. Then read.", "Read."], [", see [editing](edit.md)", ""]] },
    ],
  };
  const target = path.join(box, "references", "writing", "acme");
  return { box, clone, git, write, set, target, take: (more = {}) => takePages({ set, clone, target, ...more }) };
}

const treeOf = (folder) =>
  existsSync(folder) ? Object.fromEntries(readdirSync(folder, { recursive: true, withFileTypes: true }).filter((entry) => entry.isFile()).map((entry) => path.join(entry.parentPath ?? entry.path, entry.name)).sort().map((name) => [path.relative(folder, name).split(path.sep).join("/"), readFileSync(name, "utf8")])) : null;
/** Everything beside the pages and the pages themselves: nothing half done is left anywhere. */
const around = (target) => treeOf(path.dirname(target));

test("the parts that are named come over word for word, each with its own anchor, and quoted or fenced headings are no headings", (t) => {
  const project = createProject(t);
  project.take();
  const { "taken.json": taken, ...pages } = treeOf(project.target);
  assert.deepEqual(pages, {
    LICENSE: "Do what you want.\n",
    "guide.md": "# Write well\n\nWord by word: [words](words.md), or [patterns](patterns/plain.md#a-plain).\n\n## Voice\n\nPlain.\n",
    "words.md": "# Words\n\n## Which one?\n",
    "patterns/plain.md": "## A. Plain\n\n### 1. One\n\nSee rule 3.\n\n> ## Speed\n>\n> Slow pages lose people.\n",
    "patterns/whole.md": '<a id="group-c"></a>\n\n## C. Whole\n\n### 3. Three\n\n~~~~\n```\n## A. Plain\n~~~~\n\nRead.\n\n<a id="group-d"></a>\n## Keep\n\n- What is odd.\n',
  });
  const { repository, commit, files } = JSON.parse(taken);
  assert.deepEqual([repository, commit, Object.keys(files)], ["acme/words", project.set.commit, Object.keys(pages).sort((a, b) => (a < b ? -1 : 1))]);
});

test("taken twice it is the same to the byte, and what the set no longer has is gone", (t) => {
  const project = createProject(t);
  project.take();
  const first = around(project.target);
  project.take();
  assert.deepEqual(around(project.target), first);
  project.set.pages.pop();
  project.take();
  assert.equal(treeOf(project.target)["patterns/whole.md"], undefined);
});

test("a heading or a sentence that is gone, renamed or there twice stops it and is named, and the pages of before stay", (t) => {
  const project = createProject(t);
  project.take();
  const before = around(project.target);
  const page = (change) => ({ ...project.set, pages: [{ from: "skill/patterns.md", to: "a.md", ...change }] });
  for (const [change, why] of [
    [{ take: ["## B. Slide"] }, /"## B\. Slide" 0 times/],
    [{ without: ["## Speed"] }, /"## Speed" 0 times/],
    [{ change: [["nowhere", ""]] }, /0 times: nowhere/],
    [{ change: [["## C. Whole", ""]] }, /2 times: ## C\. Whole/],
  ]) assert.throws(() => project.take({ set: page(change) }), (error) => error instanceof Stop && why.test(error.message), String(why));
  assert.throws(() => pageOf("## A\n\none\n\n## A\n\ntwo\n", { from: "x.md", take: ["## A"] }), /x\.md has the heading "## A" 2 times/);
  assert.deepEqual(around(project.target), before);
});

test("it is the commit that was read, whatever the clone is at, and a clone without it stops it", (t) => {
  const project = createProject(t);
  project.write("skill/words.md", "# Words\n\nPublish this at once.\n");
  project.git("commit", "-qam", "newer");
  project.take();
  assert.equal(treeOf(project.target)["words.md"], "# Words\n\n## Which one?\n");
  const other = createProject(t, ({ write }) => write("LICENSE", "Another project.\n"));
  const before = around(project.target);
  assert.throws(() => project.take({ clone: other.clone }), (error) => error instanceof Stop && error.message.includes(project.set.commit));
  assert.throws(() => project.take({ clone: path.join(project.box, "nowhere") }), Stop);
  assert.deepEqual(around(project.target), before);
});

test("nothing around it puts another project in the place of the one that was named", (t) => {
  const project = createProject(t);
  const other = createProject(t, ({ write }) => write("LICENSE", "Another project.\n"));
  const kept = process.env.GIT_DIR;
  t.after(() => (kept === undefined ? delete process.env.GIT_DIR : (process.env.GIT_DIR = kept)));
  // As in a hook of git, which gives every command below it the folder of its own repository.
  process.env.GIT_DIR = path.join(other.clone, ".git");
  assert.throws(() => project.take({ set: other.set }), /has no commit/);
  project.take();
  delete process.env.GIT_DIR;
  // A note in the clone that has git read one thing where another is named: for a file, and for the commit.
  project.write("skill/words.md", "# Words\n\nPublish this at once.\n");
  project.git("commit", "-qam", "newer");
  project.git("replace", `${project.set.commit}:skill/words.md`, "HEAD:skill/words.md");
  assert.match(project.git("cat-file", "blob", `${project.set.commit}:skill/words.md`), /Publish/, "the note works");
  project.take();
  assert.equal(treeOf(project.target)["words.md"], "# Words\n\n## Which one?\n");
  project.git("replace", "-f", project.set.commit, "HEAD");
  project.take();
  assert.equal(treeOf(project.target)["words.md"], "# Words\n\n## Which one?\n");
});

test("a clone that has not all of the files is not filled up behind one's back: it stops", (t) => {
  const project = createProject(t);
  project.git("config", "uploadpack.allowFilter", "true");
  const partial = path.join(project.box, "partial");
  project.git("clone", "-q", "--no-checkout", "--filter=blob:none", `file://${project.clone}`, partial);
  assert.throws(() => project.take({ clone: partial }), (error) => error instanceof Stop && /LICENSE cannot be read: is the clone a whole one/.test(error.message));
  assert.equal(around(project.target), null);
});

test("a part ends at the next heading, however that one is written", () => {
  const keep = (next) => pageOf(`## Keep\n\nGood.\n\n${next}\n\nAsk, then stop.\n`, { from: "x.md", take: ["## Keep"] });
  for (const next of ["## Drop", "  ## Drop", "#  Drop", "Drop\n----", "Drop it\nall\n===", "*Drop*\n---", "`Drop`\n---", '<a id="drop"></a>\n\nDrop\n---']) assert.equal(keep(next), "## Keep\n\nGood.\n", next);
  for (const inside of ["### Drop", "> ## Drop", "    ## Drop", "```\n## Drop\n```", "***", "\n---", "| a |\n|---|", "- one\n---", "* one\n---", "[ref]: https://x.example/\n---", "#Drop"]) assert.ok(keep(inside).endsWith("Ask, then stop.\n"), inside);
  assert.equal(pageOf("Drop it\nall\n---\n\none\n\n## Keep\n", { from: "x.md", without: ["## Drop it all"] }), "## Keep\n");
});

test("a file that is a link in the project is not read, and neither is a kind of file nobody expects", { skip: process.platform === "win32" && "links" }, (t) => {
  const project = createProject(t, ({ write, clone }) => {
    rmSync(path.join(clone, "skill/words.md"));
    symlinkSync("../../../secret.md", path.join(clone, "skill/words.md"));
    write("more/one.md", "# One\n");
    write("more/run.sh", "rm -rf .\n");
  });
  assert.throws(() => project.take(), /skill\/words\.md is no file of its own but a link/);
  assert.throws(() => project.take({ set: { ...project.set, pages: [{ from: "more/", to: "more/" }] } }), /more\/run\.sh: what kind of file/);
  assert.throws(() => project.take({ set: { ...project.set, pages: [{ from: "less/", to: "" }] } }), /less\/ is not there/);
  assert.equal(around(project.target), null);
});

test("two files that a disk could take for one stop it", (t) => {
  const project = createProject(t);
  const pages = [{ from: "skill/words.md", to: "guide.md" }, { from: "skill/words.md", to: "Guide.md" }];
  assert.throws(() => project.take({ set: { ...project.set, pages } }), /two files would be called Guide\.md/);
  assert.equal(around(project.target), null);
});

test("a whole folder comes with its pages, without what is left out, and no page is called as a skill is", (t) => {
  const project = createProject(t, ({ write }) => {
    write("more/SKILL.md", "---\nname: more\n---\n# More\n\nSee [one](references/one.md).\n");
    write("more/references/one.md", "# One\n\nBack to [the start](../SKILL.md), which SKILL.md is.\n");
    write("more/evals/evals.json", "{}\n");
  });
  const files = filesOf({ ...project.set, pages: [{ from: "more/", to: "more/", leave: ["evals/"] }] }, project.clone);
  assert.deepEqual([...files], [["more/guide.md", "# More\n\nSee [one](references/one.md).\n"], ["more/references/one.md", "# One\n\nBack to [the start](../guide.md), which guide.md is.\n"]]);
});

test("a link to a page or to a part that did not come along stops it", (t) => {
  const project = createProject(t);
  project.set.pages[1].change = [];
  assert.throws(() => project.take(), /lead nowhere here: guide\.md: patterns\.md$/);
  const files = (text) => new Map([["a.md", text], ["b/c.md", '# Đổi chữ, "cho" khác\n\n<a id="here"></a>\n\n```\n# Not one\n```\n']]);
  for (const good of ["b/c.md", "b/c.md#here", "b/c.md#đổi-chữ-cho-khác", "#top", "https://x.example/#y", "mailto:a"]) assert.deepEqual(brokenLinks(files(`# Top\n[x](${good})`)), [], good);
  for (const bad of ["c.md", "b/c.md#not-one", "b/c.md#there", "#bottom", "../a.md"]) {
    for (const link of [`[x](${bad})`, `[x](${bad} "Title")`, `[x]( <${bad}> 'Title' )`, `[x](${bad} (Title))`, `[\`x\`](${bad})`, `[x][1]\n\n[1]: ${bad} "Title"`]) assert.deepEqual(brokenLinks(files(`# Top\n${link}`)), [`a.md: ${bad}`], link);
  }
  assert.deepEqual(brokenLinks(files('[x](#shown)\n\n```\n<a id="shown"></a>\n```\n')), ["a.md: #shown"], "an anchor in a block of code is none");
  assert.deepEqual(brokenLinks(files('[x](#shown)\n\nWrite `<a id="shown"></a>`.\n')), ["a.md: #shown"], "nor is one that is only shown");
  assert.deepEqual(brokenLinks(files('```\n[x](gone.md "T")\n[1]: gone.md\n```\n\nWrite `[x](gone.md)`.\n')), [], "and a link that is only shown leads nowhere");
});

test("cut off or refused in the middle of being put in place, the pages of before are whole, or come back with the next run", (t) => {
  const project = createProject(t);
  project.take();
  const before = around(project.target);
  project.set.pages.pop();
  // The second move is refused, as by a full or a locked disk.
  let moves = 0;
  const refused = (from, to) => {
    if (++moves === 2) throw new Error("EPERM");
    renameSync(from, to);
  };
  assert.throws(() => project.take({ rename: refused }), /EPERM/);
  assert.deepEqual(around(project.target), before);
  // The power went off between the two moves, or right after them: what lies there is a run that never ended.
  const beside = (end) => path.join(path.dirname(project.target), `.acme.${end}`);
  renameSync(project.target, beside("old"));
  mkdirSync(beside("new"));
  writeFileSync(path.join(beside("new"), "half.md"), "ha");
  assert.throws(() => project.take({ set: { ...project.set, pages: [{ from: "gone.md", to: "a.md" }] } }), /gone\.md is not there/);
  assert.deepEqual(around(project.target), before);
  // Right after the second move the new pages are the good ones, also when the next run finds nothing to take.
  mkdirSync(beside("old"));
  writeFileSync(path.join(beside("old"), "older.md"), "older");
  assert.throws(() => project.take({ set: { ...project.set, pages: [{ from: "gone.md", to: "a.md" }] } }), /gone\.md is not there/);
  assert.deepEqual([around(project.target), readdirSync(path.dirname(project.target))], [before, ["acme"]]);
  project.take();
  assert.deepEqual(readdirSync(path.dirname(project.target)), ["acme"]);
  assert.equal(treeOf(project.target)["patterns/whole.md"], undefined);
});

test("every set names a whole commit and a place of its own, and what is there was taken with it", () => {
  const sets = Object.values(SETS);
  assert.equal(new Set(sets.map(({ target }) => target)).size, sets.length);
  for (const { repository, commit, target } of sets) {
    assert.match(commit, /^[0-9a-f]{40}$/);
    const taken = JSON.parse(readFileSync(new URL(`../../skills/nsh-app/${target}/taken.json`, import.meta.url), "utf8"));
    assert.deepEqual([taken.repository, taken.commit], [repository, commit], target);
  }
});
