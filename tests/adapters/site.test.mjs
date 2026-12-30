/** The folder a site was packaged into and the one it is made in: the same questions to the real ones and to those in memory, and what only a disk can do. */
import assert from "node:assert/strict";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, readlinkSync, realpathSync, renameSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, test } from "node:test";
import { spawnSync } from "node:child_process";
import { brotliCompressSync, brotliDecompressSync, gunzipSync, gzipSync } from "node:zlib";
import { createLocalSite } from "../../skills/nsh-app/scripts/adapters/local-site/index.mjs";
import { createFakeSite, packaged, shell } from "../fakes/published.mjs";

const box = realpathSync(mkdtempSync(path.join(tmpdir(), "nsh site ")));
after(() => rmSync(box, { recursive: true, force: true }));
const local = createLocalSite();
let count = 0;

function lay(folder, files) {
  for (const [name, text] of Object.entries(files)) {
    mkdirSync(path.dirname(path.join(folder, name)), { recursive: true });
    writeFileSync(path.join(folder, name), text);
  }
  return folder;
}
const listed = (folder) => (existsSync(folder) ? readdirSync(folder, { recursive: true, withFileTypes: true }).filter((entry) => !entry.isDirectory()).map((entry) => path.relative(folder, path.join(entry.parentPath ?? entry.path, entry.name))).sort() : []);
const textOf = (folder) => Object.fromEntries(listed(folder).map((name) => [name, readFileSync(path.join(folder, name), "latin1")]));
const PAGE = { lang: "vi", title: 'Roses & "more" <b>', head: '<meta name="description" content="$& $1">', style: "/s.css", body: "<p>$& words $`</p>\n" };

/** An app with a packaged site. `make` goes the whole way, and gives back what was said at the end. `own` lies beside the app for the site. */
function app(files = packaged(), own = {}) {
  const root = path.join(box, `app ${(count += 1)}`);
  const from = lay(path.join(root, ".nsh", "out", "Garden"), files);
  lay(path.join(root, "public"), own);
  const beside = path.join(root, ".nsh", "site");
  const it = { root, from, own: path.join(root, "public"), beside, home: path.join(beside, "Garden"), made: [] };
  it.look = async () => (await local.look(root, from)).value;
  it.begin = async () => {
    const { ok, value, code, why } = await local.begin(root, from, it.home, { made: it.made });
    assert.ok(ok, `${code} ${why}`);
    return value;
  };
  it.pages = (site, more = {}) => new Map(Object.entries({ "404.html": site.unknown, "s.css": "p {}", "index.html": site.fill(PAGE), "notes.html": site.fill(PAGE), "notes/index.html": site.fill(PAGE), ...more }));
  it.make = async (more) => {
    const site = await it.begin();
    const laid = site.lay(it.pages(site, more));
    assert.ok(laid.ok, laid.code);
    const { ok, value } = site.finish();
    assert.ok(ok);
    it.made = [laid.value];
    return value;
  };
  return it;
}
const NOTHING = { before: [], edited: [] };

test("a folder on the disk and one in memory answer the same", async () => {
  const outcomes = [];
  for (const kind of ["disk", "memory"]) {
    const root = path.join(box, "app");
    const at = kind === "disk" ? path.join(root, ".nsh", "out", "Garden") : `${root}/.out/Garden`;
    const own = path.join(root, "public");
    const folders = { [at]: packaged(), [own]: {} };
    const site = kind === "disk" ? local : createFakeSite(folders);
    if (kind === "disk") lay(at, packaged());
    const put = (folder, name, text) => (kind === "disk" ? lay(folder, { [name]: text }) : (folders[folder][name] = text));
    const get = (name, folder) => (kind === "disk" ? textOf(folder)[name] : folders[folder]?.[name]);
    const said = [];
    const { value: first } = await site.look(root, at);
    const { home } = first;
    said.push((await site.find(root)).map((folder) => folder === at), await site.find(`${root}/none`), await site.look(root, `${at}/none`), await site.begin(root, `${at}/none`, home, { made: [] }));
    said.push(first.place === at, first.id, path.basename(home), typeof first.at, first.here, (await site.look(root, at)).value.stamp === first.stamp, await site.state(home, [{ "a.html": "x" }]), await site.state(home, []));

    const { value } = await site.begin(root, at, home, { made: [] });
    const { base, title, lang, empty, unknown, unused } = value;
    said.push({ base, title, lang, empty, unknown, unused }, value.fill({ ...PAGE, title: "Roses" }), value.stamp === first.stamp, value.own === (await site.own(root, at)));
    said.push(value.has("start.js"), value.has("none.js"), String(value.asset("start.js")), value.asset("none.js"), value.text("none.txt"), value.hasFolder("notes"), value.theirs("notes.html"), value.theirs("start.js"), value.theirs("index.html"), value.same());
    const files = new Map([["index.html", value.fill({ ...PAGE, title: "Roses" })], ["notes/a.html", "a"]]);
    const laid = value.lay(files);
    said.push(Object.keys(laid.value).sort(), value.hasFolder("notes"), value.same(), get("index.html", home) ?? "nothing yet", value.finish(), get("notes/a.html", home));
    value.leave();
    said.push(await site.state(home, [{ "a.html": "x" }, laid.value]), (await site.look(root, at)).value.stamp === first.stamp, await site.look(root, home), await site.look(root, root));

    // Something is put beside the app, and something into the site itself.
    const nothing = await site.own(root, at);
    for (const [name, text] of [["mine.txt", "mine"], ["index.html", "mine"], ["start.js.br", "mine"], ["og/a.png", "mine"]]) put(own, name, text);
    put(home, "theirs.txt", "theirs");
    put(home, "notes/a.html", "worked on");
    said.push((await site.look(root, at)).value.stamp === first.stamp, (await site.own(root, at)) === nothing, await site.state(home, [{ ...laid.value, "gone.html": "x" }]));
    const { value: next } = await site.begin(root, at, home, { made: [{ "notes/a.html": "never so" }, laid.value] });
    said.push(next.unused, next.has("mine.txt"), next.theirs("mine.txt"), next.has("theirs.txt"), next.has("notes/a.html"), next.same());
    put(own, "later.txt", "mine");
    said.push(next.same(), Object.keys(next.lay(files).value).sort());
    const { ok, value: end } = next.finish();
    next.leave();
    const beside = `${home} before`;
    said.push(ok, end.edited, end.before.map((folder) => folder === beside), get("notes/a.html", home), get("theirs.txt", home), get("mine.txt", home), get("notes/a.html", beside), get("theirs.txt", beside));
    outcomes.push(said);
  }
  assert.deepEqual(outcomes[0], outcomes[1]);
  assert.match(outcomes[0].find((item) => /page-text/.test(item)), /<html lang="vi">[\s\S]*<title>Roses<\/title>[\s\S]*<div id="page-text">\n<p>\$& words \$`<\/p>\n<\/div>\n<script type="application\/json" id="nsh-app">/);
});

test("the page the toolchain writes keeps all that starts the app, and nothing in the words gets out of its place", async () => {
  const site = await app().begin();
  const page = site.fill(PAGE);
  assert.match(page, /<title>Roses &amp; &quot;more&quot; &lt;b&gt;<\/title>/);
  assert.ok(page.includes('content="$& $1"'));
  assert.equal(page.includes("needs JavaScript"), false);
  assert.ok(page.indexOf('id="status"') < page.indexOf('id="page-text"'), "what hides the words stands before them");
  for (const part of ['<div id="app"></div>', 'id="nsh-app"', '<script type="module" src="/start.js"></script>']) assert.ok(page.includes(part), part);
  assert.equal(site.fill({ ...PAGE, lang: "" }).includes('<html lang="en">'), true);
  assert.equal(site.fill({ ...PAGE, lang: '"><b>' }).includes("<html lang=\"&quot;&gt;&lt;b&gt;\">"), true);
});

test("only what the toolchain has packaged is taken for it", async () => {
  const code = async (files) => {
    const { root, from } = app(files);
    return (await local.look(root, from)).code;
  };
  assert.equal(await code({ "index.html": "<html></html>", "manifest.webmanifest": "{}" }), "not_packaged");
  assert.equal(await code({ "index.html": shell() }), "not_packaged");
  for (const part of ["</head>", "<head>", "</body>"]) assert.equal(await code({ ...packaged(), "index.html": shell().replace(part, "") }), "unknown_page", part);
  assert.equal(await code({ ...packaged(), "index.html": shell().replace("<title>", "<title>x</title><title>") }), "unknown_page");
  assert.equal(await code({ ...packaged(), "index.html": shell().replace(/{"id".*?}/, "{") }), "unknown_page");
  for (const [base, expected] of [["/apps/x/", "/apps/x/"], ["./", null], ["https://other.example/", null], ["/a?b/", null]]) assert.equal((await app(packaged({ base })).begin()).base, expected);
  for (const [id, expected] of [["org.example.garden", "org.example.garden"], ["", null], [5, null]]) assert.equal((await app(packaged({ id })).look()).id, expected);

  // A site that was made from one, also where it lies elsewhere by now, and one that lies where sites are made.
  const made = app();
  await made.make();
  const moved = lay(path.join(box, "moved"), textOf(made.home));
  lay(path.join(made.beside, "Export"), packaged());
  lay(made.root, packaged());
  for (const folder of [made.home, moved, path.join(made.beside, "Export"), made.root]) assert.deepEqual(await local.look(made.root, folder), { ok: false, code: "not_packaged" }, folder);
  // Another app may well be asked about it.
  assert.ok((await local.look(app().root, path.join(made.beside, "Export"))).ok);
});

test("an app whose files lie beside its first page finds them from every address that does not exist", async () => {
  assert.match((await app(packaged({ base: null })).begin()).unknown, /<head>\n<base href="\/">\n<meta charset/);
  assert.ok(!(await app().begin()).unknown.includes("<base"), "with a base of its own it needs none");
});

test("what the toolchain has packaged stays as it is, and nobody sees the new site before all of it is there", async () => {
  const it = app();
  const before = textOf(it.from);
  const site = await it.begin();
  site.lay(it.pages(site));
  assert.equal(existsSync(it.home), false);
  site.finish();
  site.leave();
  assert.deepEqual([textOf(it.from), readdirSync(it.beside)], [before, ["Garden"]]);
  assert.deepEqual(listed(it.home), ["404.html", "index.html", "manifest.webmanifest", "notes.html", "notes/index.html", "s.css", "start.js"]);
  // One that is given up leaves nothing.
  const made = textOf(it.home);
  const next = await it.begin();
  next.lay(new Map([["index.html", "half"]]));
  next.leave();
  assert.deepEqual([textOf(it.home), readdirSync(it.beside)], [made, ["Garden"]]);
});

test("what is served small is written small as well, and says the same", async () => {
  const it = app({ ...packaged(), "index.html.br": brotliCompressSync("old"), "index.html.gz": gzipSync("old") });
  await it.make();
  for (const name of ["index.html", "notes/index.html", "404.html", "s.css"]) {
    const page = readFileSync(path.join(it.home, name), "utf8");
    assert.equal(brotliDecompressSync(readFileSync(path.join(it.home, `${name}.br`))).toString(), page, name);
    assert.equal(gunzipSync(readFileSync(path.join(it.home, `${name}.gz`))).toString(), page, name);
  }
  const plain = app();
  await plain.make();
  assert.deepEqual(listed(plain.home).filter((name) => /\.(br|gz)$/.test(name)), []);
});

test("a page that is not made any more is gone with all that belonged to it, and one of another spelling is not", async () => {
  const it = app({ ...packaged(), "index.html.br": "old" });
  await it.make({ "deep/er/a.html": "x", "Notes-old.html": "x" });
  assert.deepEqual(await it.make({ "notes-old.html": "y" }), NOTHING);
  assert.equal(existsSync(path.join(it.home, "deep")), false);
  assert.deepEqual(listed(it.home).filter((name) => /old/i.test(name)), ["notes-old.html", "notes-old.html.br"]);
});

test("what lies beside the app for the site is on it, as long as it lies there, and is in the way of nothing the app has", async () => {
  const own = { "google1.html": "mine", "deep/er/x.txt": "mine", "404.html": "mine", "404.html.br": "mine", "notes.html.gz": "mine", ".well-known/x": "mine", ".DS_Store": "x" };
  assert.equal(local.beside, createFakeSite().beside);
  const it = app(packaged(), { ...own, "index.html": "mine", "index.html.br": "mine", "start.js.gz": "mine", "manifest.webmanifest/x": "mine" });
  for (let i = 0; i < 2; i += 1) {
    const site = await it.begin();
    assert.deepEqual(["google1.html", "deep/er/x.txt", "404.html", "s.css", "notes.html"].map((name) => site.theirs(name)), [true, true, true, false, false], "a small copy alone keeps no page away");
    assert.deepEqual(site.unused, ["index.html", "index.html.br", "manifest.webmanifest/x", "start.js.gz"]);
    const files = it.pages(site);
    files.delete("404.html");
    it.made = [site.lay(files).value];
    assert.ok(site.unused.includes("notes.html.gz") && !site.unused.includes("404.html.br"));
    assert.deepEqual(site.finish().value, NOTHING);
    assert.deepEqual(listed(it.home), [".well-known/x", "404.html", "404.html.br", "deep/er/x.txt", "google1.html", "index.html", "manifest.webmanifest", "notes.html", "notes/index.html", "s.css", "start.js"]);
  }
  // The same words are in the package for once.
  lay(it.from, { "google1.html": "mine" });
  assert.deepEqual((await it.begin()).unused.includes("google1.html"), true);
  await it.make();
  rmSync(path.join(it.from, "google1.html"));
  await it.make({ "404.html": "x" });
  assert.equal(readFileSync(path.join(it.home, "google1.html"), "utf8"), "mine");
  rmSync(it.own, { recursive: true });
  assert.deepEqual(await it.make(), NOTHING);
  assert.deepEqual(listed(it.home), ["404.html", "index.html", "manifest.webmanifest", "notes.html", "notes/index.html", "s.css", "start.js"]);
});

test("a site that somebody has done something to is kept whole beside the new one, each time under a name of its own", async () => {
  const it = app();
  await it.make();
  const before = [];
  const [first, second, third] = ["Garden before", "Garden before 2", "Garden before 3"].map((name) => path.join(it.beside, name));
  const kept = async (edited, folder, change) => {
    change();
    before.push(folder);
    assert.deepEqual(await it.make(), { before, edited });
  };
  await kept(["index.html"], first, () => lay(it.home, { "index.html": "worked on" }));
  assert.equal(readFileSync(path.join(first, "index.html"), "utf8"), "worked on");
  assert.notEqual(readFileSync(path.join(it.home, "index.html"), "utf8"), "worked on");
  // Something small of theirs, that would be sent for the new page, and a folder that the tool of a host has left.
  await kept([".host/project.json", "index.html.br"], second, () => lay(it.home, { "index.html.br": "worked on", ".host/project.json": "{}" }));
  assert.deepEqual([existsSync(path.join(it.home, "index.html.br")), readFileSync(path.join(second, ".host", "project.json"), "utf8")], [false, "{}"]);
  it.made = [];
  await kept([], third, () => {});
  assert.deepEqual(await it.make(), { before, edited: [] }, "it is said as long as they are there");
  for (const folder of before) rmSync(folder, { recursive: true });
  assert.deepEqual(await it.make(), NOTHING);
});

test("what is saved in the site in the very last moment is not lost", async () => {
  const it = app();
  await it.make();
  const site = await it.begin();
  const laid = site.lay(it.pages(site));
  assert.ok(site.same());
  lay(it.home, { "robots.txt": "saved just now" });
  assert.deepEqual(site.finish().value, { before: [`${it.home} before`], edited: ["robots.txt"] });
  assert.ok(laid.ok && !existsSync(path.join(it.home, "robots.txt")));
  assert.equal(readFileSync(path.join(`${it.home} before`, "robots.txt"), "utf8"), "saved just now");
});

test("a run that ended at any point is put away by the next, which goes on from the site that was there", async () => {
  const id = "0b9f0c4e-1111-4222-8333-444455556666";
  const it = app();
  await it.make();
  const whole = textOf(it.home);
  const beside = (kind, name = "Garden") => path.join(it.beside, `.${name}.${kind}-${id}`);
  // While the new one was made; then after the old one was moved, and before the new one had its name.
  lay(beside("new"), { "index.html": "half" });
  assert.deepEqual([await it.make(), readdirSync(it.beside), textOf(it.home)], [NOTHING, ["Garden"], whole]);
  lay(beside("new"), { "index.html": "whole, and nobody knows" });
  renameSync(it.home, beside("old"));
  assert.deepEqual([await it.make(), readdirSync(it.beside), textOf(it.home)], [NOTHING, ["Garden"], whole]);
  // After both, and before the old one was taken away, or while it was.
  lay(beside("old"), { "index.html": whole["index.html"] });
  assert.deepEqual([await it.make(), readdirSync(it.beside)], [NOTHING, ["Garden"]]);
  lay(beside("old"), { ...whole, "index.html": "worked on" });
  assert.deepEqual(await it.make(), { before: [`${it.home} before`], edited: ["index.html"] });
  assert.equal(readFileSync(path.join(it.beside, "Garden before", "index.html"), "utf8"), "worked on");
  // Another site is being made beside it, and somebody has a file of nearly such a name.
  const others = [beside("new", "Garden 2"), path.join(it.beside, ".Garden.new-idea"), path.join(it.beside, "Garden before noon")];
  for (const other of others) lay(other, { "index.html": "x" });
  assert.deepEqual((await it.make()).before, [`${it.home} before`]);
  assert.ok(others.every((other) => existsSync(other)));
});

test("a page that was to go is gone, also when the run that took it away was cut short", async () => {
  const it = app();
  await it.make({ "old.html": "x" });
  const [older] = it.made;
  // This one was written down, and did not come to change the site.
  const site = await it.begin();
  const newer = site.lay(it.pages(site)).value;
  site.leave();
  for (const made of [[older, newer], [newer, older]]) {
    assert.deepEqual(await local.state(it.home, made), { missing: [], changed: [] });
    it.made = made;
    assert.deepEqual([await it.make(), existsSync(path.join(it.home, "old.html"))], [NOTHING, false]);
    await it.make({ "old.html": "x" });
  }
});

test("whatever is changed in the package or beside the app is seen, also where size and date stay", async () => {
  const it = app(packaged(), { "robots.txt": "one" });
  await it.make();
  const change = async (how) => {
    const [{ stamp }, own] = [await it.look(), await local.own(it.root, it.from)];
    const site = await it.begin();
    assert.deepEqual([site.stamp, site.own], [stamp, own]);
    how();
    const same = [site.same(), (await it.look()).stamp === stamp, (await local.own(it.root, it.from)) === own];
    site.leave();
    return same;
  };
  assert.deepEqual(await change(() => {}), [true, true, true]);
  assert.deepEqual(await change(() => lay(it.from, { "start.js": "// STARTS" })), [false, false, true], "the page is the same and the app is not");
  assert.deepEqual(await change(() => lay(it.from, { "assets/new.png": "x" })), [false, false, true]);
  assert.deepEqual(await change(() => lay(it.own, { "robots.txt": "two" })), [false, false, false]);
  assert.deepEqual(await change(() => lay(it.own, { "index.html": "not used" })), [false, false, false]);
  assert.deepEqual(await change(() => lay(it.home, { "new.html": "mine" })), [true, true, true]);
  assert.deepEqual(await change(() => lay(it.from, { ".DS_Store": "x" })), [true, true, true], "a desk writes it by itself");
  lay(it.home, { "notes.html": "mine" });
  assert.deepEqual(await local.state(it.home, it.made), { missing: [], changed: ["new.html", "notes.html"] });
  rmSync(path.join(it.home, "index.html"));
  assert.deepEqual(await local.state(it.home, it.made), { missing: ["index.html"], changed: ["new.html", "notes.html"] });
});

test("what is no file, or cannot be looked into, is told the same each time and holds nothing up", { skip: process.getuid?.() === 0 || process.platform === "win32" }, async () => {
  const it = app(packaged(), { "robots.txt": "mine" });
  assert.equal(spawnSync("mkfifo", [path.join(it.own, "pipe")]).status, 0);
  const site = await it.begin();
  assert.deepEqual([site.unused, site.stamp === (await it.look()).stamp, site.same()], [["pipe"], true, true]);
  site.leave();
  await it.make();
  // The tool of a host has left a folder that nobody else may open.
  const shut = path.join(it.home, "shut");
  mkdirSync(shut, { mode: 0 });
  assert.deepEqual((await local.state(it.home, it.made)).changed, ["shut"]);
  const kept = path.join(it.beside, "Garden before");
  assert.deepEqual([await it.make(), readdirSync(it.beside)], [{ before: [kept], edited: ["shut"] }, ["Garden", "Garden before"]]);
  assert.deepEqual(await it.make(), { before: [kept], edited: [] });
  chmodSync(path.join(kept, "shut"), 0o700);
});

test("what cannot be written is said, and the site is as it was", { skip: process.getuid?.() === 0 || process.platform === "win32" }, async () => {
  const it = app();
  await it.make();
  const before = textOf(it.home);
  const site = await it.begin();
  site.lay(it.pages(site, { "notes.html": "newer" }));
  chmodSync(it.beside, 0o500);
  try {
    assert.deepEqual(site.finish(), { ok: false, code: "denied" });
    assert.deepEqual(await local.begin(it.root, it.from, it.home, { made: it.made }), { ok: false, code: "not_written", why: "denied" });
  } finally {
    chmodSync(it.beside, 0o700);
  }
  site.leave();
  assert.deepEqual([textOf(it.home), readdirSync(it.beside)], [before, ["Garden"]]);
  // A file that a page needs as a folder.
  const other = app(packaged(), { notes: "a file" });
  const draft = await other.begin();
  assert.deepEqual([draft.theirs("notes/index.html"), draft.has("notes/index.html"), draft.has("notes"), draft.lay(other.pages(draft)).ok], [true, false, true, false]);
  draft.leave();
  assert.deepEqual(readdirSync(other.beside), []);
  // What lies beside the app for the site and cannot be read is missed, and not left out without a word.
  const shut = app(packaged(), { "robots.txt": "mine" });
  chmodSync(path.join(shut.own, "robots.txt"), 0);
  assert.deepEqual(await local.begin(shut.root, shut.from, shut.home, { made: [] }), { ok: false, code: "not_written", why: "denied" });
  assert.deepEqual(readdirSync(shut.beside), []);
});

test("nothing is read or written through a link, and a link of somebody's is not lost either", { skip: process.platform === "win32" }, async () => {
  const outside = lay(path.join(box, "outside"), { "secret.html": "secret", "secret.txt": "secret" });
  const it = app(packaged(), { "policy.txt": "mine" });
  symlinkSync(outside, path.join(it.from, "notes"));
  symlinkSync(path.join(outside, "secret.txt"), path.join(it.from, "robots.txt"));
  symlinkSync("policy.txt", path.join(it.own, "robots.txt"));
  symlinkSync(outside, path.join(it.own, "all"));
  const site = await it.begin();
  assert.deepEqual([site.asset("notes/secret.txt"), site.asset("robots.txt"), site.has("notes/secret.html"), site.theirs("notes.html"), site.theirs("robots.txt"), site.unused], [null, null, false, false, false, ["all", "robots.txt"]]);
  site.leave();
  const before = textOf(outside);
  await it.make();
  assert.deepEqual([textOf(outside), listed(it.home).includes("robots.txt"), await it.make()], [before, false, NOTHING]);
  symlinkSync("policy.txt", path.join(it.home, "robots.txt"));
  assert.deepEqual(await it.make(), { before: [`${it.home} before`], edited: ["robots.txt"] });
  assert.equal(readlinkSync(path.join(`${it.home} before`, "robots.txt")), "policy.txt");
  // By another name it is the same folder.
  symlinkSync(it.from, path.join(box, "another-name"));
  symlinkSync(it.root, path.join(box, "another-app"));
  const { place, home } = (await local.look(path.join(box, "another-app"), path.join(box, "another-name"))).value;
  assert.deepEqual([place, home], [it.from, it.home]);
  const linked = app({ "manifest.webmanifest": "{}" });
  symlinkSync(path.join(it.from, "index.html"), path.join(linked.from, "index.html"));
  assert.equal((await local.look(linked.root, linked.from)).code, "not_packaged");
  // The whole folder may lie elsewhere: that is somebody's own doing.
  const shared = app();
  rmSync(shared.own, { recursive: true, force: true });
  symlinkSync(it.own, shared.own);
  assert.ok((await shared.begin()).has("policy.txt"));
  // The site was moved to where a host wants it, and a link left in its place.
  const away = app();
  await away.make();
  renameSync(away.home, path.join(away.root, "staging"));
  symlinkSync(path.join(away.root, "staging"), away.home);
  assert.deepEqual((await away.make()).before, [`${away.home} before`]);
  assert.equal(readlinkSync(`${away.home} before`), path.join(away.root, "staging"));
  assert.ok(existsSync(path.join(away.root, "staging", "index.html")));
  // The place where sites are made leads to that of the packages.
  const same = app();
  symlinkSync(path.join(same.root, ".nsh", "out"), same.beside);
  assert.equal((await local.look(same.root, same.from)).code, "not_packaged");
  // It is known where a package lies, whatever it is called.
  symlinkSync(shared.from, path.join(box, "a-package"));
  assert.deepEqual([(await local.look(shared.root, path.join(box, "a-package"))).value.here, (await local.look(it.root, shared.from)).value.here], [true, false]);
  // One that the site itself was packaged into is not there for it.
  const within = app();
  lay(path.join(within.own, "Garden"), packaged());
  const begun = await local.begin(within.root, path.join(within.own, "Garden"), within.home, { made: [] });
  assert.deepEqual([begun.value.unused, begun.value.hasFolder("Garden")], [[], false]);
  assert.equal(await local.own(within.root, path.join(within.own, "Garden")), begun.value.own, "and is not due again for it");
});
