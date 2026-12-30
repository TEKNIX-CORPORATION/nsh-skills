/**
 * The pages of a real app, made with a real toolchain and a real browser. It
 * needs both: NSH_BIN=<path to nsh> node --test tests/search/real.test.mjs
 */
import assert from "node:assert/strict";
import { execFile, spawnSync } from "node:child_process";
import { appendFileSync, cpSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";

const toolchain = process.env.NSH_BIN;
const skip = !toolchain;
const ENTRY = fileURLToPath(new URL("../../skills/nsh-app/scripts/nsh-app.mjs", import.meta.url));
const box = realpathSync(mkdtempSync(path.join(tmpdir(), "nsh search ")));
const app = path.join(box, "app");
const env = { ...process.env, XDG_STATE_HOME: path.join(box, "state"), XDG_DATA_HOME: path.join(box, "data") };
after(() => rmSync(box, { recursive: true, force: true, maxRetries: 5 }));

const packaged = () => {
  const { status, stdout, stderr } = spawnSync(toolchain, ["package", "--target", "web"], { cwd: app, encoding: "utf8", env });
  assert.equal(status, 0, stdout + stderr);
};
const search = () =>
  new Promise((resolve, reject) => execFile(process.execPath, [ENTRY, "search", "--target", app], { encoding: "utf8", env }, (error, stdout) => (error ? reject(error) : resolve(JSON.parse(stdout)))));
let answer;
let folder;
let whole;
const all = (at) => new Map(readdirSync(at, { recursive: true, withFileTypes: true }).filter((entry) => entry.isFile()).map((entry) => path.join(entry.parentPath ?? entry.path, entry.name)).map((file) => [path.relative(at, file), readFileSync(file, "latin1")]));
const packedIn = () => path.join(app, ".nsh", "out", path.basename(folder));
const page = (name) => readFileSync(path.join(folder, name), "utf8");

before(async () => {
  if (skip) return;
  cpSync(fileURLToPath(new URL("./app", import.meta.url)), app, { recursive: true });
  packaged();
  const out = path.join(app, ".nsh", "out");
  whole = all(path.join(out, readdirSync(out)[0]));
  answer = await search();
  folder = answer.folder;
});

test("every address of the app has a page, and its known mistakes are found and nothing else is", { skip }, () => {
  assert.deepEqual([answer.status, answer.code, answer.pages, answer.listed], ["ok", "found", 5, 5], JSON.stringify(answer));
  const found = answer.found.map(({ rule, address, detail }) => `${rule} ${address}${rule === "leads_nowhere" ? ` ${detail}` : ""}`).sort();
  assert.deepEqual(found, ["leads_nowhere / the link to /gone", "little_text /about", "same_description /"]);
  assert.match(answer.found.find(({ rule }) => rule === "same_description").detail, /also on \/about$/, "it has none of its own, and shows that of the page below it");
  const made = readdirSync(folder, { recursive: true }).map(String).filter((name) => name.endsWith(".html")).sort();
  assert.deepEqual(made, ["404.html", "about.html", "index.html", "notes/roses.html", "notes/tomatoes.html", "plants.html"].map((name) => name.split("/").join(path.sep)));
});

test("a page has its own words without a script being run, and none of the page below it or of what is hidden", { skip }, () => {
  const roses = page("notes/roses.html");
  assert.match(roses, /<h1>Pruning &lt;\/script&gt;&lt;b&gt;roses&lt;\/b&gt; &amp; more<\/h1>/);
  assert.match(roses, /<p>Cut &lt;above&gt; an outward bud &amp; keep the centre open, so that air gets in\.<\/p>/);
  assert.match(roses, /<link rel="canonical" href="https:\/\/garden\.example\/notes\/roses" data-nsh-head>/);
  assert.match(roses, /<meta name="description" content="Prune roses in late &quot;winter&quot;\." data-nsh-head>/);
  assert.equal(JSON.parse(/ld\+json" data-nsh-head>(.*?)<\/script>/.exec(roses)[1]).headline, "Pruning </script><b>roses</b> & more");
  for (const words of ["never shown", "typed by somebody", "Notes on a garden", "127.0.0.1", "needs JavaScript"]) assert.equal(roses.includes(words), false, words);
  assert.equal(roses.match(/<h1>/g).length, 1);
  const home = page("index.html");
  for (const words of ['href="/notes/tomatoes"', 'href="/plants"', 'href="https://example.com/seeds"', "About us"]) assert.ok(home.includes(words), words);
});

test("a list of three hundred is there from its first line to its last", { skip }, () => {
  const plants = page("plants.html");
  assert.equal(plants.match(/<p>Plant number \d+<\/p>/g).length, 300);
});

test("what is for nobody else is not told of, and starts the app all the same", { skip }, () => {
  const all = [page("sitemap.xml"), page("llms.txt")].join("\n");
  for (const word of ["account", "gone", "127.0.0.1"]) assert.equal(all.includes(word), false, word);
  for (const word of ["/notes/roses", "/notes/tomatoes", "/plants", "/about"]) assert.ok(all.includes(`https://garden.example${word}`), word);
  const aside = page("404.html");
  assert.ok(aside.includes('content="noindex"') && aside.includes('id="nsh-app"') && !aside.includes("page-text"));
  assert.match(page("robots.txt"), /Sitemap: https:\/\/garden\.example\/sitemap\.xml/);
});

test("the site has all of the packaged app, which stays as it was packaged", { skip }, () => {
  assert.equal(path.dirname(folder), path.join(app, ".nsh", "site"));
  assert.deepEqual([...all(packedIn())].sort(), [...whole].sort());
  for (const [name, bytes] of whole) if (!/^index\.html/.test(name)) assert.ok(page(name) === readFileSync(path.join(packedIn(), name), "utf8"), `${name} ${bytes.length}`);
  assert.notEqual(page("index.html"), whole.get("index.html"));
});

test("an app that was changed after it was packaged is packaged again first", { skip }, async () => {
  appendFileSync(path.join(app, "App.tsx"), "\n");
  assert.equal((await search()).code, "package_again");
});

test("a package that has what the app has not any more is not taken either", { skip }, async () => {
  const extra = path.join(app, "extra.ts");
  writeFileSync(extra, "export const extra = 1;\n");
  packaged();
  assert.equal((await search()).code, "found");
  rmSync(extra);
  assert.equal((await search()).code, "package_again");
});

test("the same again makes the same site, and packaging anew takes nothing from it", { skip }, async () => {
  packaged();
  mkdirSync(path.join(app, "public"));
  writeFileSync(path.join(app, "public", "google1.html"), "mine");
  assert.equal((await search()).code, "found");
  const before_ = all(folder);
  assert.equal(before_.get("google1.html"), "mine");
  packaged();
  assert.deepEqual([...all(folder).keys()].sort(), [...before_.keys()].sort());
  const { code, pages, before: kept } = await search();
  assert.deepEqual([code, pages, kept], ["found", 5, undefined]);
  const after_ = all(folder);
  assert.deepEqual([...after_.keys()].sort(), [...before_.keys()].sort());
  for (const [name, bytes] of before_) assert.equal(after_.get(name) === bytes, true, name);
});
