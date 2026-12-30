import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const SKILL = path.join(ROOT, "skills", "nsh-app");
const read = (...parts) => readFileSync(path.join(...parts), "utf8");
const files = (directory) =>
  readdirSync(path.join(ROOT, directory), { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => path.join(entry.parentPath ?? entry.path, entry.name));
/** What is no text: it is not read here, and only these kinds may lie among the files that are shipped. */
const BINARY = /\.(?:woff2|jpg)$/;
const own = [...["skills", "tests", "tools", "evals", "plans"].filter((name) => existsSync(path.join(ROOT, name))).flatMap(files), ...["README.md", "LICENSE", "context.md", "package.json"].map((name) => path.join(ROOT, name)).filter(existsSync)].filter((name) => !BINARY.test(name));
const scripts = (...names) => names.map((name) => read(SKILL, "scripts", name)).join("\n");
/** Pages of another project: they name files of their own, and options of commands that are not here. */
const TAKEN = path.join(SKILL, "references", "search");
const documents = ["SKILL.md", "GUIDE.md", ...files("skills/nsh-app/references").filter((name) => !name.startsWith(TAKEN + path.sep)).map((name) => path.relative(SKILL, name).split(path.sep).join("/"))].map((name) => [name, read(SKILL, name)]);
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

test("whatever is shipped is text, or one of the few kinds that are none", () => {
  for (const file of files("skills")) assert.equal(readFileSync(file).includes(0), BINARY.test(file), file);
});

test("what is shipped is written in English", () => {
  // Without the signs for "times" and "divided by", which stand among them.
  const letters = /[\u00c0-\u00d6\u00d8-\u00f6\u00f8-\u024f\u1ea0-\u1ef9]/;
  for (const file of own.filter((name) => name.startsWith(path.join(ROOT, "skills")) || name.endsWith("README.md") && path.dirname(name) + path.sep === ROOT)) {
    const line = readFileSync(file, "utf8").split("\n").find((text) => letters.test(text));
    assert.equal(line, undefined, file);
  }
});

test("the pages of another project are the ones that were read, lead nowhere that is not there, and are no skill of their own", () => {
  const { files: sums, commit, repository } = JSON.parse(read(TAKEN, "taken.json"));
  const there = files("skills/nsh-app/references/search").map((name) => path.relative(TAKEN, name).split(path.sep).join("/"));
  assert.deepEqual(there.filter((name) => name !== "taken.json").sort(), Object.keys(sums).sort());
  for (const [name, sum] of Object.entries(sums)) {
    const text = read(TAKEN, name);
    assert.equal(createHash("sha256").update(text).digest("hex"), sum, `${name} was changed here: take it anew with tools/take-search-pages.mjs`);
    assert.ok(!name.endsWith("SKILL.md"), "what installs skills would take it for one");
    if (!name.endsWith(".md")) continue;
    assert.doesNotMatch(text, /!`|^```!/m, name);
    for (const [, link] of text.matchAll(/\]\(([^)\s]+)\)/g)) if (!/^(?:https?:|mailto:|#)/.test(link)) assert.ok(existsSync(path.join(TAKEN, path.dirname(name), link.split("#")[0])), `${name}: ${link}`);
  }
  assert.match(commit, /^[0-9a-f]{40}$/);
  assert.ok(read(SKILL, "references/search.md").includes(`https://github.com/${repository}`) && sums.LICENSE, "whose they are is said");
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
    for (const line of text.split("\n").filter((item) => /nsh-app\.mjs|<skill\.command>|`(start|verify|catalog|kit|repair|reminders|audit|fit|search)\b[^`]*--/.test(item))) {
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
    [...text.matchAll(/(?:code|reason): (?:[^"\n,;}]*\? )?"([a-z_]+)"(?: : "([a-z_]+)")?|(?:degraded|against|Refused|moved)\((?:[^"\n(]*\? )?"([a-z_]+)"(?: : "([a-z_]+)")?|rule: "([a-z_]+)"|const code = ([^;\n]+);/g)]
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
    "references/search.md": [["core/search.mjs", "adapters/local-browser/index.mjs", "adapters/local-site/index.mjs"], ["needs_base", "own_robots", "internal_error"]],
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
  const rules = new Set([...scripts("core/audit.mjs", "core/reuse.mjs", "core/theme.mjs", "core/motion.mjs").matchAll(/rule: "([a-z_]+)"|add\("([a-z_]+)"/g)].map((match) => match[1] ?? match[2]));
  assert.deepEqual([...rules].sort(), Object.keys(fixes).sort());
  assert.match(/^\| `same_look` \|.*$/m.exec(page)[0], /ask again with `--needs` by its name and the same `--look`/, "what is listed there may not fit the app");
  const design = said(read(SKILL, "references/design.md"));
  const looks = [...scripts("core/theme.mjs", "core/motion.mjs").matchAll(/rule: "([a-z_]+)"|add\("([a-z_]+)"/g)].map((match) => match[1] ?? match[2]);
  assert.ok(new Set(looks).size >= 6, String(looks));
  assert.deepEqual(looks.filter((rule) => !design.has(rule)), []);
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
  const page = read(SKILL, "references/search.md");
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
  const rules = [...scripts("core/fit.mjs").matchAll(/"(text_cut|on_fold|arrives_still|out_of_[a-z]+)"/g)].map((match) => match[1]);
  assert.deepEqual([...new Set(rules)].sort(), Object.keys(fixes).sort());
  assert.deepEqual(rules.filter((rule) => !said(common).has(rule)), []);
  assert.ok(read(SKILL, "GUIDE.md").includes("`app.platforms`"));
  const [, list] = /NOT_MEASURED = (\[[^\]]*\])/.exec(scripts("core/fit.mjs"));
  const codes = [...JSON.parse(list), ...codesIn(scripts("core/fit.mjs", "adapters/local-fit/index.mjs")), "timeout", "done", "found", "nothing_found", "partly_looked", "changed_meanwhile", "running"];
  assert.deepEqual(codes.filter((code) => !said(common).has(code)), []);
  for (const field of ["sizes", "left", "screens", "tests", "stopped", "stopped_at", "not_run", "for_others"]) assert.ok(said(common).has(field) && scripts("core/fit.mjs").includes(`${field}:`), field);
});

test("each kind of screen that people name leads to a page, and the sizes named for it are measured", () => {
  const { families } = JSON.parse(read(SKILL, "data/platforms.json"));
  const common = read(SKILL, "references/design.md");
  const [, table] = /\| Device \| Measured at \| Read \|\n\|[-|]+\|\n((?:\|.*\n)+)/.exec(common);
  const rows = table.trim().split("\n").map((row) => row.split("|").slice(1, -1).map((cell) => cell.trim()));
  for (const word of ["folds", "flips", "watch", "kiosk", "refrigerator", "television", "car", "Apple Watch"]) assert.ok(rows.some(([device]) => device.includes(word)), word);
  const sizesIn = (text) => [...text.matchAll(/\b(\d{3,4}x\d{3,4})\b/g)].map((match) => match[1]);
  const measured = new Set(Object.values(families).flatMap(({ sizes }) => sizes).map(({ width, height }) => `${width}x${height}`));
  for (const [device, at, pages] of rows) {
    const linked = [...pages.matchAll(/`(references\/[a-z/]+\.md)`/g)].map((match) => match[1]);
    assert.ok(linked.length > 0 && linked.every((page) => existsSync(path.join(SKILL, page))), device);
    assert.deepEqual(sizesIn(at).filter((size) => !measured.has(size)), [], device);
  }
  const page = (name) => read(SKILL, `references/${name}.md`);
  // Zoomed to 200 % the upright screen has these points, which the page says are those of a phone.
  assert.deepEqual([...new Set(sizesIn(page("devices")).filter((size) => !measured.has(size)))], ["540x960"]);
  for (const text of [page("devices"), page("platforms/watch"), page("platforms/ios"), page("platforms/android")]) assert.match(text, /Not tried on a real (?:app|one) yet/);
  assert.match(page("platforms/watch"), /An Apple Watch is out of reach/);
  assert.match(page("devices"), /Nothing of the last person stays/);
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
  const page = read(SKILL, "references/performance.md");
  const steps = read(SKILL, "references/screens.md").match(/^\d+\. .*$/gm);
  assert.ok(steps.at(-1).includes("`references/performance.md`"), steps.at(-1));
  assert.ok(/^6\. .*`references\/performance\.md`.*only when the person asks for it\.$/m.test(read(SKILL, "GUIDE.md")));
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
  const page = read(SKILL, "references/performance.md");
  const [, code] = /\n## The frames\n[\s\S]*?```ts\n([\s\S]*?)```/.exec(page);
  for (const [, name] of code.matchAll(/^export (?:const|function) (\w+)/gm)) assert.ok(page.replace(code, "").includes(`\`${name}()\``), name);
  const [, normal] = /\n\| Normal \|(.*)\n/.exec(page);
  for (const words of ["best of three runs", "no frame is late", "`dropped` is 0 %"]) assert.ok(normal.includes(words), words);
  for (const words of ["Leave the app alone for that half second", "says that the app never keeps up even at rest", "Do the same thing three times and take the best run", "a loop that runs on keeps the display awake", "it is not 0", "to another display", "so 0 is no proof there: say so, go by `late frames`", "on a faster one 0 is no proof, as it says at `dropped`, and you say so", "It has new figures once a second: read it each time it changes", "with `-v` it also logs a line a second (`nsh::fps`), where `over` is that share"]) assert.ok(page.includes(words), words);
  assert.ok(read(SKILL, "references/design.md").includes("**No frame is late.**"));
  // What the guide forbids in general is allowed there where another page asks for it.
  const guide = read(SKILL, "GUIDE.md");
  assert.match(guide, /`verify` is the only way to run .*only that is run by hand: the walk through the cases at the end of `references\/performance\.md`/);
});

test("every screen has something that moves, and a picture or a reason for none", () => {
  const page = read(SKILL, "references/design.md");
  const [, head] = /\n(\| Screen \| Waiting .*)\n/.exec(page);
  assert.ok(head.includes("| What moves, and with less motion | Picture or video |"));
  assert.ok(page.includes('"None" is one, with a reason, in every column but the one on motion'));
  const motion = /\n## Motion\n([\s\S]*?)\n## /.exec(page)[1];
  for (const words of ["**What arrives, moves.**", "`arrives_still`", "Typing, scrolling, dragging, resizing", "`frameRate: 30`", "`animationFrameRate: 30`", "No movement for its own sake"]) assert.ok(motion.includes(words), words);
  // The check of it is only a reminder, wherever it is spoken of.
  const guide = read(SKILL, "GUIDE.md");
  for (const words of ["What stands in `consider` is no finding but a reminder", "`consider` may come with any code, `clean` too", "without proving anything or working around it"]) assert.ok(guide.includes(words), words);
  for (const words of ["**Only a reminder**, in the field `consider`", "**`arrives_still` is not one of them: it is a reminder and can be mistaken.**", "It never keeps an app from being `clean`"]) assert.ok(page.includes(words), words);
  assert.match(JSON.parse(read(SKILL, "data/platforms.json")).fixes.arrives_still, /^A reminder, and it can be mistaken: nothing has to be done about it\./);
  assert.match(scripts("core/verify.mjs"), /consider: \{ found: /);
  const pictures = /\n## Pictures and video\n([\s\S]*?)\n## /.exec(page)[1];
  for (const words of ["`Media`", "`alt`", "Do not take any from the web without asking", "none, figures only"]) assert.ok(pictures.includes(words), words);
  // What the page says of the two blocks is what they do.
  const media = read(SKILL, "assets/ui/media.tsx");
  for (const words of ["reduceMotion()", 'lifecycle() === "background"', "props.active === false", "aspectRatio", "muted", "repeat"]) assert.ok(media.includes(words), words);
});

test("a look that another skill gives goes together with this one", () => {
  const skill = read(SKILL, "GUIDE.md");
  const design = read(SKILL, "references/design.md");
  const [, name] = /"([^"]+)" in `references\/design\.md` says what to take from it/.exec(skill);
  assert.ok(design.includes(`\n## ${name}\n`), name);
  // Such a skill may say of itself that it is for web pages only: that is no reason to leave it out.
  assert.ok(skill.includes("Load the skill they named right away, also when its description speaks of web pages only or leaves apps out"));
  const section = design.slice(design.indexOf(`\n## ${name}\n`), design.indexOf("\n## Light and dark"));
  // A design that was named is followed in everything that can be seen, down to the controls, and what is checked stays all the same.
  for (const words of ["everything that can be seen follows that design", "the navigation, buttons, fields, corners, type, colours and motion", "The ready-made looks of this skill and the usual style of the kit and the libraries are left aside", "make the other to match", "What is checked stays", "this page wins"]) assert.ok(section.includes(words), words);
  for (const words of ["text that fits, contrast, light and dark, every size of window, all of it by keyboard", "do not go back to the ready-made one"]) assert.ok(section.includes(words), words);
  // Where it sends people for the shape of the controls there is one, in the kit for either library, and the controls have it.
  assert.ok(section.includes("`SHAPE` in `primitives.tsx`"));
  for (const base of ["nsh-ui", "tsx-base"]) for (const part of ["button", "iconButton", "field", "dialog"]) assert.match(read(SKILL, `assets/ui/primitives.${base}.tsx`), new RegExp(`class=\\{(?:\`\\$\\{)?SHAPE\\.${part}\\b`), `${base} ${part}`);
  // What the check says comes to the same: a design is a reason to keep it, and is named first.
  const { catalog_has_it: hint } = JSON.parse(read(SKILL, "data/audit.json")).fixes;
  assert.match(hint, /drawn for a design the person named.*keep it and write above the component: nsh-app: allow catalog_has_it for <look> because/);
});

test("without a design to follow, an app begins with a look or the kit and is made its own", () => {
  const skill = read(SKILL, "GUIDE.md");
  assert.match(skill, /\*\*When they name none\*\*, a new app begins with a ready-made look or the kit, and is made its own from there: `references\/looks\.md`/);
  const looks = read(SKILL, "references/looks.md");
  const own = looks.slice(looks.indexOf("\n## 4. Make it this app's\n"));
  for (const words of ["no uniform", "without asking", "**Navigation**", "**Buttons and fields:**", "**A colour of its own:**", "What stays:"]) assert.ok(own.includes(words), words);
  assert.match(looks, /begin with the kit alone, say so in one sentence, and go on with "Make it this app's" below/);
  // Whoever begins a new app is led there before anything is drawn.
  assert.match(read(SKILL, "references/screens.md"), /2\. \*\*Settle the look of a new app\*\*.*"A look from somewhere else" in `references\/design\.md`.*`references\/looks\.md`/);
});
