import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { privateLines } from "../../skills/nsh-app/scripts/core/private.mjs";
import { answersIn } from "../../tools/release/core.mjs";

const SKILL = new URL("../../skills/nsh-app/", import.meta.url);
const read = (name) => readFileSync(new URL(name, SKILL), "utf8");
const page = existsSync(new URL("references/ship.md", SKILL)) ? read("references/ship.md") : "";
const LINK = "`references/ship.md`";
/** The rows below a table's head, as cells. */
function rows(head, text = page) {
  const lines = text.split("\n");
  const at = lines.findIndex((line) => line.startsWith(`| ${head} |`));
  assert.ok(at >= 0, `no table begins with ${head}`);
  const end = lines.findIndex((line, nth) => nth > at && !line.startsWith("|"));
  return lines.slice(at + 2, end).map((line) => line.split("|").slice(1, -1).map((cell) => cell.trim()));
}

test("what updates can answer is the same on the page and in the code, and none of it is an answer of a command", () => {
  const code = read("assets/ui/updates.ts");
  const [, union] = /export type UpdateAnswer =([\s\S]*?\});\n/.exec(code);
  const codes = [...union.matchAll(/code: "([a-z_]+)"/g)].map((match) => match[1]).sort();
  const table = rows("When");
  const told = table.map(([, says]) => /^`([a-z_]+)`/.exec(says)?.[1]).sort();
  assert.deepEqual(told, codes);
  assert.deepEqual(codes, ["available", "failed", "not_set_up", "up_to_date"]);
  assert.equal(answersIn(new Map([["references/ship.md", Buffer.from(page)]])).size, 0, "a release would compare them with what the commands say");
  const says = Object.fromEntries(table.map(([, name, screen]) => [/[a-z_]+/.exec(name)[0], screen]));
  assert.match(says.not_set_up, /^Nothing\b.*no button.*not that it is up to date/);
  assert.match(says.failed, /never that it is up to date/);
  assert.match(page, /`isSetUp` is false exactly where `check\(\)` answers `not_set_up`/);
  for (const name of ["isSetUp", "check()"]) assert.ok(code.includes(name) && page.includes(name), name);
});

test("whoever finishes an app has come by the page before any command can say so", () => {
  const finish = read("references/finish.md");
  const link = finish.indexOf(LINK);
  assert.ok(link > 0 && link < finish.indexOf("--to finished"), "also for one that is finished without something");
  assert.ok(link < finish.indexOf("\n## "), "nobody can jump over it to a section");
  assert.match(finish.slice(0, finish.indexOf("\n## ")), /also one with `--without`/);
  const sections = [...finish.matchAll(/^## (?:(\d)\. )?(.+)$/gm)].map(([, number, name]) => [number, name]);
  assert.deepEqual(sections.map(([number]) => number), ["1", "2", "3", "4", "5", undefined, undefined]);
  const ship = finish.slice(finish.indexOf("\n## 3. "), finish.indexOf("\n## 4. "));
  assert.ok(ship.includes(LINK) && ship.trim().split("\n").length <= 3, "a link, and not the rules once more");
  assert.match(finish, /\n## 4\. The panel that measures it\n/);
  assert.match(finish, /\| `no_panel` \|[^\n]*See 4 \|/);
  // The app that has none of its screens in TSX goes through none of this, and is given to people all the same.
  assert.ok(new RegExp(`\\n\\| \`no_screens\` \\|[^\\n]*${LINK}[^\\n]*Delete \`design\\.json\``).test(read("references/layout.md")), "before the file is gone that says where the app is");
  const guide = read("GUIDE.md");
  assert.ok(guide.includes(LINK));
  for (const words of ["not_set_up", "VersionRow", "icon.png", "Developer"]) assert.ok(!guide.includes(words) && !finish.includes(words), `${words} belongs on the page`);
});

test("each way to people says who brings the next version", () => {
  const ways = Object.fromEntries(rows("People get it").map(([way, ...rest]) => [way.toLowerCase(), rest.join(" ")]));
  const of = (name) => ways[Object.keys(ways).find((way) => way.includes(name))] ?? assert.fail(name);
  assert.match(of("store"), /The store/);
  assert.match(of("the web"), /Nothing/);
  assert.match(of("direct download"), /\*\*Nobody yet\.\*\*.*updater/);
  assert.match(of("not decided"), /direct download/);
});

test("each platform says for each channel what is needed, and the same platform is not the same in two of them", () => {
  const table = rows("Platform and channel");
  const names = new Set(table.map(([name]) => name));
  const least = ["iOS, App Store", "macOS, Mac App Store", "macOS, direct download", "Android, Google Play", "Android, direct download (APK)", "Windows, Microsoft Store", "Windows, direct download", "Linux, Flathub", "Linux, direct download", "The web"];
  assert.deepEqual(least.filter((name) => !names.has(name)), []);
  for (const [name, ...cells] of table) for (const cell of cells.slice(0, 2)) assert.match(cell, /^(?:Needed|Wanted|Not needed)\b/, `${name}: ${cell}`);
  const row = (name) => table.find(([first]) => first === name).join(" ");
  assert.match(row("Android, Google Play"), /AAB.*upload key/);
  assert.match(row("Android, direct download (APK)"), /release key.*for good/);
  assert.match(row("macOS, direct download"), /Developer ID.*notari/i);
  assert.match(row("macOS, Mac App Store"), /sandbox/);
  assert.match(row("iOS, App Store"), /opaque/i);
  // What a store does for an MSIX it does for no installer.
  assert.match(row("Windows, Microsoft Store"), /MSIX: the store signs it.*installer \(EXE, MSI\) has to be signed/);
  assert.match(row("Windows, direct download"), /MSIX cannot be installed without/);
  assert.match(page, /The Microsoft Store does this for an MSIX only/);
  assert.match(row("Android, direct download (APK)"), /verified developer/);
  assert.doesNotMatch(page, /iOS has no direct download/);
  // An app that came from the store and one from elsewhere are two different ones to Android, unless one key signs both.
  assert.match(page, /upload key is not the key that people's devices see.*same `id`.*same app signing key.*`build` is not lower/);
});

test("one sentence about updates is said of every app, and it is the true one", () => {
  const table = rows("The app");
  assert.equal(table.length, 4);
  const [plain, store, web, own] = table.map(([, sentence]) => sentence);
  assert.match(plain, /^"[^"]*not set up[^"]*directly downloaded version[^"]*install the next one by hand[^"]*"/);
  assert.match(web, /nothing to install/i);
  assert.match(own, /keeps/);
  assert.match(store, /with the store.*not set up.*from a file/);
  assert.match(table[0][0], /direct download.*nobody has decided/);
  assert.match(table[1][0], /store.*only/);
  assert.match(page, /exactly one of these about updates, the first that fits/i);
});

test("nothing here is made up, and no app is called ready to release", () => {
  assert.deepEqual(privateLines(page), []);
  assert.doesNotMatch(page, /\b(?=[A-Z0-9]*\d)[A-Z0-9]{10}\b/, "the number of a team");
  assert.doesNotMatch(page, /BEGIN|\.p12|\.jks|storepass/);
  assert.match(page, /\*\*Never say that an app is ready to release\*\*/);
  assert.match(page, /None of (?:these|them) keeps an app from being `finished`/);
  assert.match(page, /\*\*No key, certificate, password or account goes into the app's folder\*\*/);
  assert.match(page, /Do not create, buy, sign up for or ask for one/);
  assert.match(page, /Nothing on this page signs, uploads, downloads or installs anything/);
});

test("the number has one source, and a row in Settings that knows its place", () => {
  assert.match(page, /neither a number in the code nor `--app-version` or `--build`/i);
  assert.match(page, /Where `version` is missing, write it in/);
  assert.match(page, /straight above `PerformanceRow`/);
  assert.match(page, /last one where there is no such row/);
  assert.match(page, /a section "Settings" in the menu/);
  assert.match(page, /never on a page that only development builds have/);
  assert.match(page, /one without a menu shows the row at the very end of its screen/);
  assert.match(read("references/add-ons/performance.md"), /An app without Settings has a place for its version, as `references\/ship\.md` says: the row goes there/);
  assert.match(page, /`app_info\(\)`/);
  assert.match(read("references/screens.md"), /\| Version and updates \| `VersionRow` for Settings; `updates`,.*`references\/ship\.md` \|/);
});

test("the icon has a place, and the manifest names no file that is not there", () => {
  assert.match(page, /`icon\.png` beside `nsh\.json`/);
  assert.match(page, /only together with the file/);
  assert.match(page, /every path in it, also at those of `android`.*a colour is no path.*name each file that is not there/);
  assert.match(page, /Leave `"updater"` out of `nsh\.json`/);
});

test("an app that has something of its own keeps it", () => {
  assert.match(page, /An app that updates itself already keeps what it has/);
  assert.match(page, /an `updates\.ts` or a `version\.tsx` of its own/);
  assert.match(page, /do not run `kit`.*import `updates` from the new name.*`version` to `words\.ts` and the row to `index\.ts`/i);
  assert.match(page, /`lacks`/);
  assert.match(page, /An app that was there before gets none of this unasked/);
  assert.ok(page.split("\n").length < 115, "one page");
});
