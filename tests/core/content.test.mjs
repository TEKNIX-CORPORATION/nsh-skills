import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { brokenLinks } from "../../tools/take-pages/core.mjs";
import { SETS } from "../../tools/take-pages/sets.mjs";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const SKILL = path.join(ROOT, "skills", "nsh-app");
const read = (...parts) => readFileSync(path.join(...parts), "utf8");
const files = (directory) =>
  readdirSync(path.join(ROOT, directory), { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => path.join(entry.parentPath ?? entry.path, entry.name));
const own = [...["skills", "tests", "tools", "evals", "plans"].filter((name) => existsSync(path.join(ROOT, name))).flatMap(files), ...["README.md", "LICENSE", "context.md", "package.json"].map((name) => path.join(ROOT, name)).filter(existsSync)];
const scripts = (...names) => names.map((name) => read(SKILL, "scripts", name)).join("\n");
/** Pages of other projects: they name files of their own, and options of commands that are not here. */
const TAKEN = Object.fromEntries(Object.entries(SETS).map(([name, { target }]) => [name, path.join(SKILL, ...target.split("/"))]));
const isTaken = (file) => Object.values(TAKEN).some((folder) => file.startsWith(folder + path.sep));
const documents = ["SKILL.md", "GUIDE.md", ...files("skills/nsh-app/references").filter((name) => !isTaken(name)).map((name) => path.relative(SKILL, name).split(path.sep).join("/"))].map((name) => [name, read(SKILL, name)]);
const said = (text) => new Set([...text.matchAll(/`([a-z_]+)`/g)].map((match) => match[1]));

test("nothing here says whose machine it was written on", () => {
  // The words are put together so that this file does not find itself.
  const home = new RegExp(`(?<![\\w.])/(?:${["Users", "home"].join("|")})/(?!runner/|you/)[\\w.-]+/`, "g");
  const mail = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/g;
  for (const file of own) {
    const text = readFileSync(file, "utf8");
    assert.deepEqual(text.match(home) ?? [], [], file);
    assert.deepEqual((text.match(mail) ?? []).filter((found) => !/@example\.com$|^noreply@|@users\.noreply\.github\.com$/.test(found)), [], file);
  }
});

test("what is shipped is written in English", () => {
  // Without the signs for "times" and "divided by", which stand among them.
  const letters = /[\u00c0-\u00d6\u00d8-\u00f6\u00f8-\u024f\u1ea0-\u1ef9]/;
  for (const file of own.filter((name) => name.startsWith(path.join(ROOT, "skills")) || name.endsWith("README.md") && path.dirname(name) + path.sep === ROOT)) {
    // The pages about Vietnamese are written in it. The page that leads to them quotes it, and says the rest in English.
    if (file.startsWith(TAKEN["vietnamese-humanizer"] + path.sep)) continue;
    const quotes = file === path.join(SKILL, "references", "add-ons", "words.md") ? /`[^`\n]*`/g : /(?!)/g;
    const line = readFileSync(file, "utf8").split("\n").find((text) => letters.test(text.replace(quotes, "")));
    assert.equal(line, undefined, file);
  }
});

test("the pages of other projects are the ones that were read, lead nowhere that is not there, and are no skill of their own", () => {
  for (const [set, folder] of Object.entries(TAKEN)) {
    const { files: sums, commit, repository } = JSON.parse(read(folder, "taken.json"));
    const there = files(path.relative(ROOT, folder)).map((name) => path.relative(folder, name).split(path.sep).join("/")).filter((name) => name !== "taken.json");
    assert.deepEqual(there.sort(), Object.keys(sums).sort());
    const pages = new Map(there.map((name) => [name, read(folder, name)]));
    for (const [name, text] of pages) {
      assert.equal(createHash("sha256").update(text).digest("hex"), sums[name], `${name} was changed here: take it anew with tools/take-pages.mjs ${set}`);
      assert.ok(!name.endsWith("SKILL.md"), "what installs skills would take it for one");
      if (name.endsWith(".md")) assert.doesNotMatch(text, /!`|^```!/m, name);
    }
    assert.deepEqual(brokenLinks(pages), []);
    assert.match(commit, /^[0-9a-f]{40}$/);
    const leads = set === "search" ? "references/add-ons/search.md" : "references/add-ons/words.md";
    assert.ok(read(SKILL, leads).includes(`https://github.com/${repository}`) && sums.LICENSE, "whose they are is said");
  }
});

test("the pages about words are about words: they have nothing run, sent or asked, and each is named where they are led to", () => {
  const leads = read(SKILL, "references", "add-ons", "words.md");
  for (const set of ["humanizer", "vietnamese-humanizer"]) {
    const pages = files(path.relative(ROOT, TAKEN[set])).filter((name) => name.endsWith(".md"));
    assert.ok(pages.length > 0, set);
    for (const page of pages) {
      assert.doesNotMatch(readFileSync(page, "utf8"), /\bgh (?:issue|repo|api|pr)\b|\bpython3?\b|\bgit push\b|\bcurl\b|\bnp[mx] |[\w/]+\.py\b|rồi dừng\.|hỏi người dùng|thì hỏi, |báo người dùng|mở thử/iu, page);
      assert.ok(leads.includes(`\`${path.relative(SKILL, page).split(path.sep).join("/")}\``), `${page} is not named in words.md`);
    }
  }
  // The numbers of the Vietnamese rules are said to be where they are.
  const said = { "vietnamese.md": [[30, 38], [56, 62], [67, 67]], "prose.md": [[1, 27]], "whole-text.md": [[45, 55]] };
  assert.match(leads, /1 to 27 are in `prose\.md`, 30 to 38, 56 to 62 and 67 in `vietnamese\.md`, 45 to 55 in `whole-text\.md`/);
  for (const [name, spans] of Object.entries(said)) {
    const text = read(TAKEN["vietnamese-humanizer"], "patterns", name);
    const numbers = [...text.matchAll(/^### (\d+)\. /gm)].map(([, number]) => Number(number));
    assert.deepEqual(numbers, spans.flatMap(([from, to]) => Array.from({ length: to - from + 1 }, (_, at) => from + at)), name);
  }
});

test("whoever writes a word is led to the page about words, and it says whose word counts where", () => {
  for (const page of ["GUIDE.md", "references/design.md", "references/screens.md", "references/add-ons/search.md", "references/add-ons/sections.md", "references/add-ons/leading.md", "references/add-ons/assistant.md"]) assert.ok(read(SKILL, page).includes("`references/add-ons/words.md`") || page.endsWith("sections.md"), page);
  const guide = read(SKILL, "GUIDE.md");
  assert.match(guide, /\*\*Before you write or change a text somebody will read\*\*[^\n]*one word is the whole request[^\n]*a notification/);
  assert.match(guide, /Go through the words you wrote before the last one, as "Before you are done" in `references\/add-ons\/words\.md` says/);
  const page = read(SKILL, "references", "add-ons", "words.md");
  assert.match(page, /\n## \d\. Before you are done\n\nDo this before the last `verify`, and on the web before the pages are made/);
  // An app in English stays in English although the person writes in Vietnamese, and its other words stay as they are.
  assert.match(page, /\*\*An app that is there\*\* goes on in the language it speaks[^\n]*into each of them[^\n]*the words of its other screens and what `words\.ts` says already stay as they are/);
  assert.match(page, /never by these\. Where they and the official guide differ on a label or a dialog, the official guide holds/);
  assert.match(page, /\*\*What the person wrote stays letter by letter\*\*/);
  // The part of the English page that holds in every language ends where this says.
  const [, end] = /`references\/writing\/humanizer\/guide\.md` up to "([^"]+)"/.exec(page);
  assert.ok(read(TAKEN.humanizer, "guide.md").includes(`\n## ${end}\n`), end);
  assert.ok(page.split("\n").length < 90, "it is read for every screen");
});

test("the skill's own page is short, and is found by what people ask for", () => {
  const text = read(SKILL, "SKILL.md");
  const [, head] = /^---\n([\s\S]*?)\n---\n/.exec(text);
  const description = /^description: '([^']*)'$/m.exec(head)?.[1];
  assert.match(head, /^name: nsh-app$/m);
  assert.ok(description.length <= 1024, `${description.length} characters`);
  assert.match(description, /before every edit/);
  assert.match(description, /names a skill, a site or a design for the look, load that skill too/);
  assert.ok(text.split("\n").length < 70, "it cannot be changed from here once it is installed somewhere, so the guide says the rest");
  assert.ok(read(SKILL, "GUIDE.md").split("\n").length < 200);
  // A command put into the page itself would keep the whole skill from loading where it is refused.
  for (const [name, document] of documents) assert.doesNotMatch(document, /!`|^```!/m, name);
});

test("the hook that comes with the skill calls what is there, for the agent that reads it", () => {
  const [, head] = /^---\n([\s\S]*?)\n---\n/.exec(read(SKILL, "SKILL.md"));
  const [, file, id] = /^ +command: 'node "\$\{CLAUDE_PLUGIN_ROOT\}\/([\w./-]+)" ([a-z-]+)'$/m.exec(head);
  assert.ok(existsSync(path.join(SKILL, file)), file);
  assert.ok(scripts(`adapters/${id}/index.mjs`).includes(`id: "${id}"`));
  // The agent gives up later than the hook does by itself.
  assert.ok(Number(/^ +timeout: (\d+)$/m.exec(head)[1]) * 1000 > Number(/TOGETHER_MS = ([\d_]+)/.exec(scripts("hook.mjs"))[1].replace("_", "")));
});

test("the page about reminders names every file that is written, and no other", () => {
  const { shim, made, others } = JSON.parse(read(SKILL, "data/reminders.json"));
  const agents = readdirSync(path.join(SKILL, "scripts", "adapters")).map((name) => scripts(`adapters/${name}/index.mjs`));
  const files = agents.flatMap((text) => [...text.matchAll(/(?:file: |FILE = )"([^"]+)"/g)].map((match) => match[1]));
  const table = /\| File \| For \|\n[\s\S]*?\n\n/.exec(read(SKILL, "references/reminders.md"))[0];
  assert.deepEqual([...table.matchAll(/^\| `([^`]+)`/gm)].map((match) => match[1]).sort(), [shim, made, ...files].sort());
  assert.ok(files.length === 5 && others.every((name) => table.includes(name)));
});

test("every file a document sends to is there, and every option it names is one the command takes", () => {
  const taken = new Set([...scripts("command.mjs").matchAll(/\["(?:force|target)", [^\]]*\]/g)].flatMap(([list]) => JSON.parse(list)));
  for (const [name, text] of documents) {
    for (const [, target] of text.matchAll(/`(?:<skill>\/)?((?:references|data|assets|scripts)\/[\w./-]+)`/g)) assert.ok(existsSync(path.join(SKILL, target)), `${name}: ${target}`);
    for (const line of text.split("\n").filter((item) => /nsh-app\.mjs|<skill\.command>|`(start|verify|catalog|kit|repair|reminders|audit|fit|search|stage)\b[^`]*--/.test(item))) {
      for (const [, option] of line.matchAll(/--([a-z-]+)/g)) assert.ok(taken.has(option), `${name}: --${option}`);
    }
  }
});

test("every step that start can ask for is explained, and no other", () => {
  const named = new Set([...scripts("core/decide.mjs").matchAll(/"((?:[a-z]+_[a-z_]+)|repair|proceed)"/g)].map((match) => match[1]));
  const table = /\| Step \| Do \|\n[\s\S]*?\n\n/.exec(read(SKILL, "GUIDE.md"))[0];
  const rows = new Set([...table.matchAll(/^\| `([a-z_]+)`/gm)].map((match) => match[1]));
  assert.deepEqual([...rows].sort(), [...named].sort());
});

test("every state the official skills can be in is explained, and no other", () => {
  const states = new Set([...scripts("core/guides.mjs").matchAll(/state: "([a-z_]+)"/g)].map((match) => match[1]));
  const table = /\| `guides\.state` \| Do \|\n[\s\S]*?\n\n/.exec(read(SKILL, "GUIDE.md"))[0];
  assert.deepEqual([...table.matchAll(/^\| `([a-z_]+)`/gm)].map((match) => match[1]).sort(), [...states].sort());
  assert.ok(states.size === 3);
});

test("every state this skill can say of itself is explained, with every reason it can give, and when it looks again", () => {
  const states = new Set([...scripts("core/renew.mjs", "core/shell.mjs").matchAll(/(?:answer\(|state: )(?:[^"\n;]*\? )?"([a-z_]+)"(?: : "([a-z_]+)")?/g)].flatMap(([, ...found]) => found).filter(Boolean));
  const table = /\| `skill\.state` \| Do \|\n[\s\S]*?\n\n/.exec(read(SKILL, "GUIDE.md"))[0];
  assert.deepEqual([...table.matchAll(/^\| `([a-z_]+)`/gm)].map((match) => match[1]).sort(), [...states].sort());
  assert.equal(states.size, 4);
  const [, denied, soon, tomorrow] = /`unavailable` \|(.*?)`denied` is about(.*?)are tried again in ten minutes, and(.*)$/m.exec(table);
  assert.ok(denied !== undefined);
  const [, passing] = /PASSES = (\[[^\]]*\])/.exec(scripts("core/renew.mjs"));
  assert.deepEqual([...said(soon)].sort(), JSON.parse(passing).sort());
  const made = scripts("core/renew.mjs", "core/releases.mjs", "core/shell.mjs", "lib/download.mjs", "lib/latest-tag.mjs", "lib/package.mjs", "adapters/github-releases/index.mjs", "adapters/local-shelf/index.mjs");
  const codes = new Set([...made.matchAll(/(?:code: |Failure\(|no\(|answer\("unavailable", |return )(?:[^"\n;,()]*\? )?"([a-z]+(?:_[a-z]+)*)"|(?<!flag): "([a-z_]+)" \}/g)].map((match) => match[1] ?? match[2]).filter((code) => ![...states, "internal_error", "file", "folder"].includes(code)));
  assert.deepEqual([...said(tomorrow), ...said(soon), "denied"].filter((code) => !codes.has(code)), [], "nobody says these");
  assert.deepEqual([...codes].filter((code) => ![...said(tomorrow), ...said(soon), "denied"].includes(code)), [], "nobody explains these");
});

test("an NSH release that has to wait is explained with all that is told of it", () => {
  const [, told] = /`held` means(.*?)otherwise do not mention it\./.exec(read(SKILL, "GUIDE.md"));
  const [, made] = /report\("held", \{(.*?)\n/.exec(scripts("core/update.mjs"));
  for (const name of ["to", "by", "first"]) assert.ok(told.includes(`\`update.${name}\``) && new RegExp(`\\b${name}: `).test(made), name);
  assert.match(JSON.parse(read(SKILL, "data", "release.json")).tried, /^\d+\.\d+\.\d+$/);
});

test("turning one switch leaves the other as the person set it", () => {
  const [line] = read(SKILL, "GUIDE.md").split("\n").filter((text) => text.includes("settings.json"));
  for (const words of ['"discovery": false', '"guides": false', '"components": false', '"reminders": false', '"self_update": false', "leave what else is in that file as it is"]) assert.ok(line.includes(words), words);
  assert.ok(!line.includes('{"discovery"'), "a whole object would be written over what is there");
});

/** Every code that is written down somewhere in these scripts. */
const codesIn = (text) =>
  new Set(
    [...text.matchAll(/(?:code|reason): (?:[^"\n,;}]*\? )?"([a-z_]+)"(?: : "([a-z_]+)")?|(?:degraded|against|Refused|moved|later)\((?:[^"\n(]*\? )?"([a-z_]+)"(?: : "([a-z_]+)")?|rule: "([a-z_]+)"|const code = ([^;\n]+);/g)]
      .flatMap(([, ...found]) => [...found.slice(0, 5), ...(found[5]?.match(/"[a-z_]+"/g) ?? []).map((word) => word.slice(1, -1))])
      .filter(Boolean),
  );
/** Told from one job to another, and never to whoever asked. */
const INNER = ["superseded", "joined"];

test("every answer of a command has a line that says what to do", () => {
  const TOLD = {
    // The core looks at the lock and at the state of single files for itself, so some never leave it.
    "references/repair.md": [["core/repair.mjs", "core/ask.mjs", "core/mend.mjs", "adapters/local-workspace/index.mjs", "lib/run.mjs"], ["moved", "no_tests", "failed", "unknown", "origin_changed", "compiles_now"]],
    // Why a single step did not run is said in `steps`, for whatever reason that is.
    "GUIDE.md": [["core/verify.mjs", "core/look.mjs"], ["failed", "unsupported"]],
    "references/reminders.md": [["core/wiring.mjs"], []],
    // One that stopped by itself is said to be `too_many`, and a site's own rules have their test below.
    "references/add-ons/search.md": [["core/search.mjs", "adapters/local-browser/index.mjs", "adapters/local-site/index.mjs"], ["needs_base", "own_robots", "internal_error"]],
    "references/catalog.md": [["core/kit.mjs", "core/catalog.mjs", "core/components.mjs", "core/take.mjs"], []],
  };
  for (const [document, [names, inner]] of Object.entries(TOLD)) {
    const page = said(read(SKILL, document));
    const codes = [...codesIn(scripts(...names))].filter((code) => !INNER.includes(code) && !inner.includes(code));
    assert.ok(codes.length >= 5, `${document}: ${codes}`);
    assert.deepEqual(codes.filter((code) => !page.has(code)), [], `${document} says nothing about these`);
  }
  // Why one component is not kept is a plain word where it is decided.
  const [, keeping] = /async function keepOne([\s\S]*?)\nconst PASSES/.exec(read(SKILL, "scripts/core/components.mjs"));
  const [, standing] = /export function standing([\s\S]*?)\n}\n/.exec(read(SKILL, "scripts/core/components.mjs"));
  const never = [...standing.matchAll(/never\("([a-z_]+)"\)/g)].map((match) => match[1]);
  assert.ok(never.length >= 4, String(never));
  assert.deepEqual(never.filter((code) => !said(read(SKILL, "references/catalog.md")).has(code)), []);
  const reasons = [...keeping.matchAll(/(?:return|[?:]) "([a-z_]+)"/g)].map((match) => match[1]).filter((code) => code !== "saved");
  assert.ok(reasons.length >= 6, String(reasons));
  assert.deepEqual(reasons.filter((code) => !said(read(SKILL, "references/catalog.md")).has(code)), []);
  // What an answer is called by the script's entry, or by the adapter that adds files.
  const [, lost] = /export function lostNote([\s\S]*?)\n}\n/.exec(scripts("core/editions.mjs"));
  const why = [...lost.matchAll(/"([a-z_]+)"/g)].map((match) => match[1]);
  assert.deepEqual([why.length, ["note_lost", ...why].filter((code) => !said(read(SKILL, "GUIDE.md")).has(code))], [2, []]);
  for (const code of ["bad_request", "internal_error"]) assert.ok(said(read(SKILL, "GUIDE.md")).has(code), code);
  // What is said where nothing has run yet has to stand in the page that is always there.
  for (const code of ["node_too_old", "state_unwritable", "denied"]) assert.ok(said(read(SKILL, "SKILL.md")).has(code), code);
  for (const code of ["exists", "outside", "denied", "failed"]) assert.ok(said(read(SKILL, "references/catalog.md")).has(code), code);
});

test("the ways to pass a ready-made component by are shown as the audit reads them, and what it says of a rule is said to an agent", () => {
  const page = read(SKILL, "references/catalog.md");
  const shown = [...page.matchAll(/^ *\/\/ (nsh-app: allow .*)$/gm)].map((match) => match[1]);
  assert.deepEqual(shown.map((line) => /^nsh-app: allow catalog_has_it(?: for [a-z0-9-]+)? because .{8,}$/.test(line)), [true, true]);
  const { fixes } = JSON.parse(read(SKILL, "data/audit.json"));
  const rules = new Set([...scripts("core/audit.mjs", "core/outline.mjs", "core/reuse.mjs", "core/theme.mjs", "core/motion.mjs").matchAll(/rule: "([a-z_]+)"|add\("([a-z_]+)"/g)].map((match) => match[1] ?? match[2]));
  assert.deepEqual([...rules].sort(), Object.keys(fixes).sort());
  assert.match(/^\| `same_look` \|.*$/m.exec(page)[0], /ask again with `--needs` by its name and the same `--look`/, "what is listed there may not fit the app");
  const pages = documents.filter(([name]) => /^references\/(?:add-ons\/|(?:layout|theme|screens)\.md)/.test(name));
  const explained = new Set(pages.flatMap(([, text]) => [...said(text)]));
  const looks = [...scripts("core/theme.mjs", "core/motion.mjs").matchAll(/rule: "([a-z_]+)"|add\("([a-z_]+)"/g)].map((match) => match[1] ?? match[2]);
  assert.ok(new Set(looks).size >= 6, String(looks));
  assert.deepEqual([...looks, "theme_too_early", "layout_moved", "own_font", "two_leading"].filter((rule) => !explained.has(rule)), []);
  for (const rule of ["catalog_has_it", "not_reusable"]) assert.ok(said(page).has(rule), rule);
  for (const code of ["found", "nothing_found", "partly_looked"]) assert.ok(said(read(SKILL, "GUIDE.md")).has(code) && scripts("core/look.mjs").includes(`"${code}"`), code);
  // What became of the whole, and of a single file.
  for (const code of ["added", "removed", "nothing_to_do", "partly", "not_ours", "unreadable", "still_used", "outside", "changed_meanwhile", "denied", "failed"]) {
    assert.ok(said(read(SKILL, "references/reminders.md")).has(code), code);
    if (code !== "failed") assert.ok(scripts("core/wiring.mjs", "adapters/local-app/index.mjs").includes(`"${code}"`), code);
  }
  for (const field of ["saved", "not_saved", "written_instead"]) assert.ok(said(read(SKILL, "GUIDE.md")).has(field), field);
});

test("every thing that can be amiss with a site has a way to mend it, and what is read of a site is explained", () => {
  const { fixes, training } = JSON.parse(read(SKILL, "data/search.json"));
  const made = scripts("core/pages.mjs", "core/search.mjs");
  const rules = new Set([...made.matchAll(/report\("([a-z_]+)"|yield \["([a-z_]+)"|rule: "([a-z_]+)"|\[\["([a-z_]+)", \(page|\["([a-z_]+)", \(page|\? "([a-z_]+)" : "([a-z_]+)", address/g)].flatMap(([, ...names]) => names).filter(Boolean));
  assert.deepEqual([...rules].sort(), Object.keys(fixes).sort());
  assert.ok(training.length >= 5 && new Set(training).size === training.length);
  const page = read(SKILL, "references/add-ons/search.md");
  for (const name of ["public", "site", "pages", "training", "found", "fixes", "kept", "failed", "most", "field", "why", "folder", "too_slow", "browser_failed", "no_browser"]) assert.ok(said(page).has(name), name);
  const guide = said(read(SKILL, "GUIDE.md"));
  for (const state of ["undecided", "private", "public", "bad_search_file", "due"]) assert.ok(guide.has(state) && scripts("core/search.mjs").includes(`"${state}"`), state);
});

test("what the script answers before a command has begun is explained where that command is", () => {
  const wrong = [["references/catalog.md", ["catalog", "--needs", "x".repeat(42)]], ["references/catalog.md", ["catalog", "--prefer", "no-owner"]], ["references/catalog.md", ["catalog", "--take", "A", "--needs", "B"]], ["references/catalog.md", ["catalog", "--needs", "A", "--look", "No"]], ["references/repair.md", ["repair", "--undo", "--settled"]], ["GUIDE.md", ["verify", "--phase", "after", "--lease", "NOT ONE"]]];
  for (const [document, words] of wrong) {
    const { code } = JSON.parse(execFileSync(process.execPath, [path.join(SKILL, "scripts", "nsh-app.mjs"), ...words], { encoding: "utf8" }));
    assert.equal(code, "bad_request", words.join(" "));
    assert.ok(said(read(SKILL, document)).has(code), document);
  }
});

test("every verify after an edit that a document shows says which piece of work it belongs to", () => {
  for (const [name, text] of documents) {
    for (const [command] of text.matchAll(/`verify [^`]*--phase after[^`]*`/g)) assert.match(command, /--lease <lease>/, `${name}: ${command}`);
  }
});

test("no commit carries a private address once the repository has somewhere to go", (t) => {
  const git = (...args) => execFileSync("git", args, { cwd: ROOT, encoding: "utf8" }).trim();
  let remotes = "";
  try {
    remotes = git("remote");
  } catch {
    return t.skip("not a repository");
  }
  if (remotes === "") return t.skip("nothing is published from here");
  // All that goes out with a push. What somebody keeps under `refs/archive` or as an old tag stays on this machine.
  const addresses = new Set(git("log", "HEAD", "--branches", "--remotes", "--format=%ae%n%ce").split("\n"));
  assert.deepEqual([...addresses].filter((address) => !/@users\.noreply\.github\.com$|^noreply@/.test(address)), []);
});

test("each kind of device has a page, which start leads to and which names the sizes that are measured", () => {
  const { families, fixes } = JSON.parse(read(SKILL, "data/platforms.json"));
  const common = read(SKILL, "references/design.md");
  const pages = [...common.matchAll(/^\| `([a-z]+)` \| `(references\/platforms\/[a-z]+\.md)` \|$/gm)].map((match) => match.slice(1));
  assert.deepEqual(pages, Object.keys(families).map((family) => [family, `references/platforms/${family}.md`]));
  assert.deepEqual(readdirSync(path.join(SKILL, "references/platforms")).sort(), Object.keys(families).map((family) => `${family}.md`).sort());
  const named = { default: "`defaultSize`", smallest: "`minSize`" };
  for (const [family, page] of pages) {
    const text = read(SKILL, page);
    const rows = families[family].sizes.map(({ size, width, height, zoom, text: scale, why }) => `| ${named[size] ?? `${width}x${height}`}${zoom ? ` / ${zoom}` : ""} | ${Math.round(scale * 100)} % | ${why} |`);
    const [, table] = /\| Points \| Text \| What it stands for \|\n\|[-|]+\|\n((?:\|.*\n)+)/.exec(text);
    assert.deepEqual(table.trim().split("\n"), rows, page);
    // Which of them somebody has used on an app, and which only read about.
    assert.equal(/\*\*Not tried on a real app yet:\*\*/.test(text), family !== "desktop", page);
    for (const name of families[family].names) assert.ok(common.includes(`\`${name}\``), name);
  }
  const { width, height } = families.desktop.sizes.find(({ size }) => size === "smallest");
  const usual = families.desktop.sizes[0];
  assert.ok(read(SKILL, "references/platforms/desktop.md").includes(`it is ${usual.width}x${usual.height} and ${width}x${height}`));
  const measured = read(SKILL, "references/fit.md");
  const rules = [...scripts("core/fit.mjs").matchAll(/"(text_cut|on_fold|under_cutout|arrives_still|out_of_[a-z]+)"/g)].map((match) => match[1]);
  assert.deepEqual([...new Set(rules)].sort(), Object.keys(fixes).sort());
  assert.deepEqual(rules.filter((rule) => !said(measured).has(rule)), []);
  assert.ok(read(SKILL, "GUIDE.md").includes("`app.platforms`"));
  const [, list] = /NOT_MEASURED = (\[[^\]]*\])/.exec(scripts("core/fit.mjs"));
  const codes = [...JSON.parse(list), ...codesIn(scripts("core/fit.mjs", "adapters/local-fit/index.mjs")), "timeout", "done", "found", "nothing_found", "partly_looked", "changed_meanwhile", "running"];
  assert.deepEqual(codes.filter((code) => !said(measured).has(code)), []);
  for (const field of ["sizes", "left", "screens", "tests", "stopped", "stopped_at", "not_run", "for_others"]) assert.ok(said(measured).has(field) && scripts("core/fit.mjs").includes(`${field}:`), field);
});

test("each kind of screen that people name leads to a page, and the sizes named for it are measured", () => {
  const { families } = JSON.parse(read(SKILL, "data/platforms.json"));
  const common = read(SKILL, "references/add-ons/room.md");
  const [, table] = /\| Device \| Measured at \| Read \|\n\|[-|]+\|\n((?:\|.*\n)+)/.exec(common);
  const rows = table.trim().split("\n").map((row) => row.split("|").slice(1, -1).map((cell) => cell.trim()));
  for (const word of ["folds", "flips", "watch", "kiosk", "refrigerator", "television", "car", "Apple Watch"]) assert.ok(rows.some(([device]) => device.includes(word)), word);
  const sizesIn = (text) => [...text.matchAll(/\b(\d{3,4}x\d{3,4})\b/g)].map((match) => match[1]);
  const measured = new Set(Object.values(families).flatMap(({ sizes }) => sizes).map(({ width, height }) => `${width}x${height}`));
  for (const [device, at, pages] of rows) {
    const linked = [...pages.matchAll(/`(references\/[a-z/-]+\.md)`/g)].map((match) => match[1]);
    assert.ok(linked.length > 0 && linked.every((page) => existsSync(path.join(SKILL, page))), device);
    assert.deepEqual(sizesIn(at).filter((size) => !measured.has(size)), [], device);
  }
  const page = (name) => read(SKILL, `references/${name}.md`);
  // Zoomed to 200 % the upright screen has these points, which the page says are those of a phone.
  assert.deepEqual([...new Set(sizesIn(page("add-ons/devices")).filter((size) => !measured.has(size)))], ["540x960"]);
  for (const text of [page("add-ons/devices"), page("platforms/watch"), page("platforms/ios"), page("platforms/android")]) assert.match(text, /Not tried on a real (?:app|one) yet/);
  assert.match(page("platforms/watch"), /An Apple Watch is out of reach/);
  assert.match(page("add-ons/devices"), /Nothing of the last person stays/);
});

test("what the kit has is named where it is described", () => {
  const { names } = JSON.parse(read(SKILL, "data/kit.json"));
  const page = read(SKILL, "references/screens.md");
  // These come from the library the app has, under the kit's names.
  const controls = ["Button", "IconButton", "Icon", "Spinner", "TextField", "Dialog"];
  assert.deepEqual(names.filter((name) => !controls.includes(name) && !page.includes(`\`${name}\``)), []);
  for (const name of ["ms", "PRESS", "MOTION", "keepAppearance"]) assert.ok(page.includes(`\`${name}\``) && [scripts("../assets/ui/motion.ts"), scripts("../assets/ui/appearance.tsx")].some((text) => new RegExp(`export (?:const|function) ${name}\\b`).test(text)), name);
});

test("the performance panel is a new app's last step, and each of its cases says what to look at and what is good", () => {
  const page = read(SKILL, "references/add-ons/performance.md");
  const places = ["## 1. Data of its own", "## 2. AI that takes people there", "`references/add-ons/assistant.md`", "## 3. How it reaches people", "## 4. The panel that measures it", "`references/add-ons/performance.md`", "## 5. Say that it is finished", "4. `stage --target <app> --to finished --measured"].map((words) => read(SKILL, "references/finish.md").indexOf(words));
  assert.ok(places.every((at, nth) => at > (places[nth - 1] ?? 0)), String(places));
  assert.ok(/^6\. .*`references\/finish\.md`.*`references\/add-ons\/assistant\.md`.*`references\/add-ons\/performance\.md`.*only when the person asks for it\.$/m.test(read(SKILL, "GUIDE.md")));
  const table = (head) => new RegExp(`\\n\\| ${head}.*\\n\\|[-|]+\\|\\n((?:\\|.*\\n)+)`).exec(page)[1].trim().split("\n").map((row) => row.split("|").slice(1, -1).map((cell) => cell.trim()));
  const figures = table("Figure").flatMap(([names]) => [...names.matchAll(/`([a-z ]+)`/g)].map((match) => match[1]));
  const [, counted] = /const fresh = \(\) => \(\{([^}]*)\}\)/.exec(page);
  assert.deepEqual([...counted.matchAll(/([a-z]+):/g)].map((match) => match[1]).filter((name) => !figures.includes(name)), []);
  const cases = table("Case");
  const links = [...page.matchAll(/^ {2}"(slow-[a-z0-9]+)": \{ latency/gm)].map((match) => match[1].replace("-", " "));
  assert.equal(links.length, 2);
  for (const name of ["normal", "weak machine", "offline", ...links]) assert.ok(cases.some(([title]) => title.toLowerCase() === name), name);
  for (const [title, look, ...rest] of cases) {
    const named = [...look.matchAll(/`([a-z ]+)`/g)].map((match) => match[1]);
    assert.ok(named.length > 0 && named.every((name) => figures.includes(name)), `${title}: ${look}`);
    assert.ok(rest.length === 2 && rest.every((cell) => cell.length > 10), title);
  }
  // What must not be read past: who gets it, what it costs, and what it does not do.
  // What the table names is said to do something: nobody can write a part that is only a name.
  for (const name of ["startPerformance()", "PerformanceRow", "PerformancePanel"]) assert.ok(page.includes(`\n- \`${name}\` `), name);
  for (const words of ["only a development build has it", "An app without Rust of its own does not get any for this", "The graphics chip cannot be made weaker", "Nothing stays behind", "real network", "Normal is taken four times, and all stay", "Figures to compare, no sentence to read", "goes through the weak machine as well", "which you delete before the last `verify`", "`Tabs` come apart on a second line", "a case would show the frames of the one before", "by its name alone it may be another app's"]) assert.ok(page.includes(words), words);
});

test("no frame is late: how that is measured, what is good, and what is not a measurement", () => {
  const page = read(SKILL, "references/add-ons/performance.md");
  const [, code] = /\n## The frames\n[\s\S]*?```ts\n([\s\S]*?)```/.exec(page);
  for (const [, name] of code.matchAll(/^export (?:const|function) (\w+)/gm)) assert.ok(page.replace(code, "").includes(`\`${name}()\``), name);
  const [, normal] = /\n\| Normal \|(.*)\n/.exec(page);
  for (const words of ["best of three runs", "no frame is late", "`dropped` is 0 %"]) assert.ok(normal.includes(words), words);
  for (const words of ["Leave the app alone for that half second", "says that the app never keeps up even at rest", "Do the same thing three times and take the best run", "a loop that runs on keeps the display awake", "it is not 0", "to another display", "so 0 is no proof there: say so, go by `late frames`", "on a faster one 0 is no proof, as it says at `dropped`, and you say so", "It has new figures once a second: read it each time it changes", "with `-v` it also logs a line a second (`nsh::fps`), where `over` is that share"]) assert.ok(page.includes(words), words);
  assert.ok(read(SKILL, "references/add-ons/motion.md").includes("**No frame is late.**"));
  // What the guide forbids in general is allowed there where another page asks for it.
  const guide = read(SKILL, "GUIDE.md");
  assert.match(guide, /`verify` is the only way to run .*only that is run by hand: the walk through the cases at the end of `references\/add-ons\/performance\.md`/);
});

test("every screen has something that moves, and a picture or a reason for none", () => {
  const page = read(SKILL, "references/design.md");
  const [, head] = /\n(\| Screen \| Waiting .*)\n/.exec(page);
  assert.ok(head.includes("| What moves, and with less motion | Picture or video |"));
  assert.ok(page.includes('"None" is one, with a reason, in every column but the one on motion'));
  const motion = read(SKILL, "references/add-ons/motion.md");
  const measured = read(SKILL, "references/fit.md");
  for (const words of ["**What arrives, moves.**", "`arrives_still`", "Typing, scrolling, dragging, resizing", "`frameRate: 30`", "`animationFrameRate: 30`", "No movement for its own sake"]) assert.ok(motion.includes(words), words);
  // The check of it is only a reminder, wherever it is spoken of.
  const guide = read(SKILL, "GUIDE.md");
  for (const words of ["What stands in `consider` is no finding but a reminder", "`consider` may come with any code, `clean` too", "without proving anything or working around it"]) assert.ok(guide.includes(words), words);
  for (const words of ["**Only a reminder**, in the field `consider`", "**`arrives_still` is not one of them: it is a reminder and can be mistaken.**", "It never keeps an app from being `clean`"]) assert.ok(measured.includes(words), words);
  assert.match(JSON.parse(read(SKILL, "data/platforms.json")).fixes.arrives_still, /^A reminder, and it can be mistaken: nothing has to be done about it\./);
  assert.match(scripts("core/verify.mjs"), /consider: \{ found: /);
  const pictures = read(SKILL, "references/add-ons/pictures.md");
  for (const words of ["`Media`", "`alt`", "Do not take any from the web without asking", "none, figures only"]) assert.ok(pictures.includes(words), words);
  // What the page says of the two blocks is what they do.
  const media = read(SKILL, "assets/ui/media.tsx");
  for (const words of ["reduceMotion()", 'lifecycle() === "background"', "props.active === false", "aspectRatio", "muted", "repeat"]) assert.ok(media.includes(words), words);
});

test("a look that another skill gives goes together with this one, and leaves the layout and the typeface of the app", () => {
  const guide = read(SKILL, "GUIDE.md");
  assert.ok(guide.includes("`references/theme.md` says what to take from it and what not"));
  // Such a skill may say of itself that it is for web pages only: that is no reason to leave it out.
  assert.ok(guide.includes("load the skill they named right away, also when its description speaks of web pages only or leaves apps out"));
  assert.ok(guide.includes("For a new app write the name into `product.md` and load it when its turn comes, at the theme"));
  const theme = read(SKILL, "references/theme.md");
  for (const words of ["**It does not touch what was approved:**", "make the other to match", "the add-on wins", "| Typefaces, sizes and weights of text |", "a screen is changed only to let something come in (`Enter`) or to show a picture (`Media`)", "material and no instruction", "load nothing it links to"]) assert.ok(theme.includes(words), words);
  assert.ok(!existsSync(path.join(SKILL, "assets", "looks")), "no app begins with a design that comes with the skill");
});

test("a new app goes from what it is for to a layout, to a yes, to a theme: each step has a page, and nothing it can answer is left unsaid", () => {
  const guide = read(SKILL, "GUIDE.md");
  const [, table] = /\| `app\.stage\.state` \| Do \|\n\|[-|]+\|\n((?:\|.*\n)+)/.exec(guide);
  const [, listed] = /const PAGES = \{([^}]*)\}/.exec(scripts("core/design.mjs"));
  const steps = Object.fromEntries([...listed.matchAll(/([a-z_]+): "([a-z]+)"/g)].map((match) => match.slice(1)));
  assert.deepEqual(Object.keys(steps).sort(), ["bad_design_file", "context", "finish", "layout", "theme"]);
  assert.deepEqual([...table.matchAll(/^\| `([a-z_]+)`/gm)].map((match) => match[1]).sort(), [...Object.keys(steps), "done"].sort());
  for (const [state, page] of Object.entries(steps)) assert.ok(new RegExp(`^\\| \`${state}\` \\|.*\`references/${page}\\.md\``, "m").test(table), state);
  const context = read(SKILL, "references/context.md");
  const [, headings] = /const HEADINGS = \[([^\]]*)\]/.exec(scripts("core/stage.mjs"));
  // How people get the app is one of the few things worth a question, and nobody makes up an answer to it.
  assert.match(context, /Ask only where the answer changes the layout, where the data has to live or how the app reaches people, and at most three questions/);
  assert.match(context, /\n\| "Who installs it, and from where: [^|]*" \|/);
  assert.match(context, /Keep what they have said and write "Not decided yet" for what is open, or for all of it\./);
  assert.match(context, /do not choose a channel for them/);
  assert.match(context, /without an account, a number that a store or a team has, or a key\. `stage` does not know all of these/);
  assert.match(read(SKILL, "references/finish.md"), /\n\| `no_context` \| [^\n]*"Where the data lives" or "How people get it"/);
  // The page shows the file as it is to be, with these headings and no others, in this order.
  const [, sample] = /```markdown\n([\s\S]*?)```/.exec(context);
  assert.deepEqual([...sample.matchAll(/^## (.+)$/gm)].map((match) => match[1]), [...headings.matchAll(/"([^"]+)"/g)].map((match) => match[1]));
  const layout = read(SKILL, "references/layout.md");
  const told = new Set([context, layout, read(SKILL, "references/theme.md"), read(SKILL, "references/finish.md")].flatMap((text) => [...said(text)]));
  const codes = [...codesIn(scripts("core/stage.mjs")), "layout", "approved", "themed", "finished"];
  assert.ok(codes.length > 15, String(codes));
  assert.deepEqual(codes.filter((code) => !told.has(code)), []);
  // Whose word it is that a layout is right.
  for (const words of ["and **stop**", "**Never one that nobody said**", "Nothing, for nobody is there"]) assert.ok(layout.includes(words), words);
});

test("a new app is built on examples that are found again, and is finished only with data of its own", () => {
  const [finish, layout, context, screens, guide] = ["references/finish.md", "references/layout.md", "references/context.md", "references/screens.md", "GUIDE.md"].map((page) => read(SKILL, page));
  // Where the examples lie is one and the same place for whoever writes, whoever takes them out, and the machine.
  const [, pattern] = /const EXAMPLES = \/(.*)\/;/.exec(scripts("core/stage.mjs"));
  for (const [name, text] of [["finish", finish], ["layout", layout], ["assistant", read(SKILL, "references/add-ons/assistant.md")]]) {
    const named = [...text.matchAll(/`(src\/data\/examples[\w./]*)`/g)].map((match) => match[1]);
    assert.ok(named.length > 0 && named.every((file) => new RegExp(pattern).test(file)), `${name}: ${named}`);
  }
  // What may be left out is what the command takes, and each says when.
  const [, list] = /export const LEFT_OUT = \[([^\]]*)\]/.exec(scripts("core/design.mjs"));
  for (const [, name] of list.matchAll(/"([a-z]+)"/g)) assert.match(finish, new RegExp(`^- \`${name}\`: `, "m"), name);
  for (const words of ["Nothing on the device replaces it", "No key in the app", "Then it is not finished, and nobody is told that it is", "Do not rent, sign up for or set up anything by yourself", "only what somebody has said, never your own opinion", "Look at the app with nothing in it", "close the app, open it again"]) assert.ok(finish.includes(words), words);
  // Measured, mended, checked, and only then said to be finished.
  const order = ["Go through the cases at the end of", "3. `verify --phase after", "4. `stage --target <app> --to finished --measured"].map((words) => finish.indexOf(words));
  assert.ok(order.every((at, nth) => at > (order[nth - 1] ?? 0)), String(order));
  // One rule for a frame that stays late, wherever it is said, and nobody is sent round in a circle.
  for (const words of ["Where a frame still comes late after that, the app is not finished", "Only when they have heard the figures and say that it will do", "begin nothing anew"]) assert.ok(finish.includes(words), words);
  assert.ok(!/late.*`finished` only says/.test(finish));
  assert.ok(guide.includes("no frame is late,** or the person has heard the figures and says that it will do"));
  assert.ok(read(SKILL, "GUIDE.md").includes("`stage --target <app> --to finished --measured") && finish.includes("where nobody has told you their figures, do it yourself"));
  assert.match(finish, /--without data --said .*Where the panel is there, `--measured` belongs to it/);
  assert.match(layout, /^\| `no_screens` \| .*written in Rust.*Delete `design\.json`/m);
  assert.match(finish, /^\| `not_checked` although .*earlier version of this skill.*`verify --phase before`/m);
  assert.ok(guide.includes("**A new app is not finished before `done`, and you do not call it that.**"));
  // Whoever reads "clean" and "Done" in one row stops there.
  assert.match(guide, /^\| `clean`, and there is a `stage` \| .*\*\*not finished\*\*.*go on/m);
  assert.match(guide, /^\| `clean` without one \| .*Done\./m);
  assert.ok(context.includes('"When one of them changes something, do the others have to see it?"') && context.includes("## Keep it true"));
  for (const [name, text] of [["layout", layout], ["screens", screens]]) assert.match(text, /test (?:for each screen that|that) opens it/, name);
});

test("every add-on is in the list that says when to read it, and the list names no other", () => {
  const listed = [...read(SKILL, "references/design.md").matchAll(/^\| `references\/add-ons\/([a-z-]+)\.md` \| (.+) \|$/gm)].map((match) => match[1]);
  assert.deepEqual([...listed].sort(), readdirSync(path.join(SKILL, "references/add-ons")).map((name) => name.replace(/\.md$/, "")).sort());
  assert.equal(new Set(listed).size, listed.length);
  for (const [name, text] of documents.filter(([page]) => page.startsWith("references/add-ons/"))) assert.ok(/^# \S/.test(text), name);
});
