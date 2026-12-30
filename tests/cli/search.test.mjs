/** The command as an agent calls it, up to where a browser would be needed. */
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";
import { packaged } from "../fakes/published.mjs";
import { layDistribution, linkInto } from "../fakes/stub-toolchain.mjs";

const ENTRY = fileURLToPath(new URL("../../skills/nsh-app/scripts/nsh-app.mjs", import.meta.url));
const NEWEST = `--import ${JSON.stringify(new URL("../fakes/newest.mjs", import.meta.url).href)}`;
const box = realpathSync(mkdtempSync(path.join(tmpdir(), "nsh search ")));
const home = path.join(box, "home");
const state = path.join(home, ".local", "state", "nsh-skills", "state");
after(() => rmSync(box, { recursive: true, force: true }));
linkInto(path.join(box, "bin"), layDistribution(path.join(home, ".nsh"), { version: "0.11.1" }));
mkdirSync(state, { recursive: true });
writeFileSync(path.join(state, "settings.json"), '{"discovery":false,"guides":false,"self_update":false}');

function appOf(name, { manifest = { web: { base: "/" } }, search, out = [] } = {}) {
  const root = path.join(home, name);
  mkdirSync(root);
  writeFileSync(path.join(root, "nsh.json"), JSON.stringify({ name, ...manifest }));
  if (search !== undefined) writeFileSync(path.join(root, "search.json"), typeof search === "string" ? search : JSON.stringify(search));
  for (const site of out) {
    mkdirSync(path.join(root, ".nsh", "out", site), { recursive: true });
    for (const [file, text] of Object.entries(packaged())) writeFileSync(path.join(root, ".nsh", "out", site, file), text);
  }
  return root;
}
/** A browser that is there and runs into nothing. */
const env = { HOME: home, PATH: `${path.join(box, "bin")}:/usr/bin:/bin`, NODE_OPTIONS: NEWEST, CHROME_PATH: "/bin/ls" };
const call = (words, cwd = home) => new Promise((resolve, reject) => execFile(process.execPath, [ENTRY, ...words], { cwd, env, encoding: "utf8" }, (error, stdout) => (error ? reject(error) : resolve(JSON.parse(stdout)))));
const PUBLIC = { public: true, site: "https://garden.example" };

test("each thing that is missing is said before a browser is opened", { concurrency: true }, async () => {
  const search = async (name, options, words = []) => {
    const { code, field, folders } = await call(["search", "--target", appOf(name, options), ...words]);
    return field ?? (folders ? [code, folders.map((folder) => path.basename(folder))] : code);
  };
  const answers = await Promise.all([
    search("one"), search("two", { search: { public: false } }), search("three", { search: "{" }), search("four", { search: PUBLIC }), search("five", { search: PUBLIC, out: ["A", "B"] }),
    search("six", { search: PUBLIC, out: ["A"] }), search("seven", { search: PUBLIC, out: ["A"] }, ["--folder", path.join(home, "none")]), search("eight", { search: PUBLIC }, ["--folder", "/"]),
  ]);
  assert.deepEqual(answers, ["undecided", "not_public", "search.json", "not_packaged", ["which_folder", ["A", "B"]], "browser_failed", "not_packaged", "not_packaged"]);
  assert.ok(!existsSync(path.join(home, "six", ".nsh", "out", "A", "404.html")));
  for (const words of [["search", "--folder"], ["search", "--site", "x"]]) assert.equal((await call(words)).code, "bad_request");
});

test("start says how it stands with an app for the web, and is silent about another one", { concurrency: true }, async () => {
  const start = async (name, options) => (await call(["start", "--intent", "change", "--target", appOf(name, options)])).app.search;
  const folder = appOf("odd");
  // Not a file at all, and none that can be read.
  symlinkSync(home, path.join(folder, "search.json"));
  const [undecided, open, shut, desktop, odd] = await Promise.all([start("a"), start("b", { search: PUBLIC }), start("c", { search: { public: false } }), start("d", { manifest: { macos: {} } }), call(["start", "--intent", "change", "--target", folder]).then(({ app }) => app.search)]);
  assert.deepEqual([undecided.state, open.state, shut.state, desktop, odd.state], ["undecided", "public", "private", undefined, "bad_search_file"]);
  assert.ok(existsSync(undecided.page) && undecided.page.endsWith(path.join("references", "add-ons", "search.md")));
});
