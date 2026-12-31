import assert from "node:assert/strict";
import { test } from "node:test";
import { NOWHERE } from "../../skills/nsh-app/scripts/core/pages.mjs";
import { readSearch, runSearch, search, searchLeft, searchOf } from "../../skills/nsh-app/scripts/core/search.mjs";
import { start } from "../../skills/nsh-app/scripts/core/start.mjs";
import { verify } from "../../skills/nsh-app/scripts/core/verify.mjs";
import { link, LONG, packaged, seen, shell, text } from "../fakes/published.mjs";
import { createWorld } from "../fakes/world.mjs";

/** What the toolchain has packaged, and what is made from it. */
const OUT = "/work/app-a/.out/Garden";
const SITE = "/work/app-a/.site/Garden";
/** Beside the app, for what its maker wants on the site as it is. */
const OWN = "/work/app-a/public";
const PUBLIC = { public: true, site: "https://garden.example" };
const start_ = () => seen("/", { title: "Garden Notes", body: [{ tag: "h1", inside: [{ text: "Garden Notes" }] }, text(LONG), link("/notes/roses"), link("/notes")] });

/** An app for the web with three pages, packaged and decided on. */
function site(options = {}) {
  const world = createWorld();
  world.app.design = { platforms: ["web"], window: null };
  if (options.said !== null) world.files.set("search.json", typeof options.said === "string" ? options.said : JSON.stringify({ ...PUBLIC, ...options.said }));
  world.site.folders[OUT] = packaged(options.shell);
  Object.assign(world.visitor.pages, { "/": start_(), "/notes": seen("/notes"), "/notes/roses": seen("/notes/roses") }, options.pages);
  let jobs = 0;
  world.ask = (more = {}, as = 100) => search({ ...world.as(as), ...more.deps }, { target: "/work/app-a", folder: more.folder ?? null, job: more.job ?? `ask-${(jobs += 1)}` });
  world.packaged = () => world.site.folders[OUT];
  world.files_ = () => world.site.folders[SITE];
  return world;
}

test("what the person has decided is read strictly", () => {
  const state = (said) => {
    const { state, field } = readSearch(typeof said === "string" ? said : JSON.stringify(said));
    return field ? `${state} ${field}` : state;
  };
  assert.deepEqual(readSearch(null), { state: "undecided" });
  assert.equal(state({ public: false }), "private", "nothing else is needed for that");
  assert.equal(state({ public: false, site: "nonsense" }), "private");
  assert.deepEqual(readSearch(JSON.stringify({ ...PUBLIC, site: "https://Garden.example/", pages: ["/a", "/a/", "/b"], training: false })), { state: "public", site: "https://garden.example", pages: ["/a", "/b"], training: false });
  const cases = [["", "search.json"], ["[]", "search.json"], ["null", "search.json"], [{}, "public"], [{ ...PUBLIC, public: "yes" }, "public"], [{ ...PUBLIC, pagse: [] }, "pagse"], [{ public: true }, "site"], [{ ...PUBLIC, training: "no" }, "training"]];
  for (const address of ["http://garden.example", "garden.example", "https://garden.example/x", "https://garden.example/?a", "https://garden.example#a", `https://me:x${"@"}garden.example`, "https://localhost", "https://garden.local", "https://127.0.0.1", "https://10.0.0.1:8443", "https://[::1]", "https://garden", 5]) cases.push([{ ...PUBLIC, site: address }, "site"]);
  for (const pages of ["/a", ["a"], ["//other.example/a"], ["https://garden.example/a"], ["/a:b"], ["/a.pdf"], ["/a//b"], ["/b?x=1"], ["/c#d"], ["/b?"], ["/c#"], [5], Array(301).fill("/a")]) cases.push([{ ...PUBLIC, pages }, "pages"]);
  for (const [said, field] of cases) assert.equal(state(said), `bad_search_file ${field}`, JSON.stringify(said));
});

test("every address gets a page with its words, and the site a list of them", async () => {
  const world = site();
  const answer = await world.ask();
  assert.deepEqual([answer.status, answer.code, answer.pages, answer.listed, answer.found, answer.folder, answer.kept, answer.before], ["ok", "clean", 3, 3, [], SITE, undefined, undefined]);
  const files = world.files_();
  assert.deepEqual(Object.keys(files).filter((name) => !name.startsWith("page-text.")).sort(), ["404.html", "index.html", "llms.txt", "manifest.webmanifest", "notes.html", "notes/index.html", "notes/roses.html", "robots.txt", "sitemap.xml", "start.js"]);
  assert.match(files["notes/roses.html"], /<title>About \/notes\/roses<\/title>[\s\S]*canonical" href="https:\/\/garden\.example\/notes\/roses"[\s\S]*Plant tomatoes/);
  assert.match(files["404.html"], /content="noindex"/);
  assert.ok(!files["index.html"].includes("noindex") && !files["index.html"].includes("JavaScript"));
  assert.equal(files["notes.html"], files["notes/index.html"]);
  assert.equal((files["sitemap.xml"].match(/<loc>/g) ?? []).length, 3);
  assert.deepEqual([world.packaged(), world.site.open], [packaged(), 0], "what the toolchain has made is only read");
});

test("words are not taken from a package that is older than the app", async () => {
  const world = site();
  const now = world.clock.now();
  Object.assign(world, { changed: { "App.tsx": now - 10, "search.json": now, "public/robots.txt": now } });
  world.site.packagedAt = now - 20;
  world.site.links["/tmp/link"] = OUT;
  for (const folder of [null, OUT, "/tmp/link"]) assert.deepEqual(await world.ask({ folder }), { status: "degraded", code: "package_again", folder: folder ?? OUT });
  assert.equal(world.visitor.visits.length, 0);
  world.site.packagedAt = now - 10;
  assert.equal((await world.ask()).code, "clean", "what was decided after that is in no package");
  // A date that is still to come says nothing, and neither does that of a folder somebody has brought from elsewhere.
  world.changed["App.tsx"] = now + 1e9;
  assert.equal((await world.ask()).code, "clean");
  world.changed["App.tsx"] = now;
  world.site.folders["/elsewhere/Garden"] = packaged();
  assert.equal((await world.ask({ folder: "/elsewhere/Garden" })).code, "clean");
});

test("words are not taken from a package that still has what the app has not any more", async () => {
  const world = site();
  world.site.packagedAt = 5;
  await world.ask();
  // A source file was taken away: no date tells of it.
  world.fingerprint = "without it";
  assert.deepEqual([(await world.ask()).code, world.site.writes], ["package_again", 1]);
  assert.equal(await searchLeft(world.deps, world.app), "due");
  world.site.packagedAt = 6;
  assert.equal((await world.ask()).code, "clean");
  assert.equal(await searchLeft(world.deps, world.app), null);
  world.files.set("search.json", JSON.stringify({ ...PUBLIC, training: false }));
  assert.equal(await searchLeft(world.deps, world.app), "due");
  assert.equal((await world.ask()).code, "clean", "another decision needs no other package");
  assert.equal(await searchLeft(world.deps, world.app), null);
});

test("a file that is gone is noticed by whoever looks next, and only a package made after that will do", async () => {
  const world = site();
  world.names = ["App.tsx", "old.tsx"];
  world.site.packagedAt = world.clock.now();
  // Nothing has been made of this app yet. Somebody has only looked at it once.
  assert.equal(await searchLeft(world.deps, world.app), "due");
  await world.clock.sleep(10);
  world.names = ["App.tsx"];
  for (let i = 0; i < 2; i += 1) assert.equal((await world.ask()).code, "package_again");
  await world.clock.sleep(10);
  world.site.packagedAt = world.clock.now();
  assert.equal((await world.ask()).code, "clean");
  // Packaged twice, and gone after that; what lies there besides is in no list.
  await world.clock.sleep(10);
  world.site.packagedAt = world.clock.now();
  await world.clock.sleep(10);
  Object.assign(world, { names: ["Main.tsx"], fingerprint: "under another name" });
  assert.equal((await world.ask()).code, "package_again");
  // Another file was changed as well: once is enough all the same.
  await world.clock.sleep(10);
  world.changed = { "nsh.json": world.clock.now() };
  world.names = ["App.tsx"];
  assert.equal((await world.ask()).code, "package_again");
  await world.clock.sleep(10);
  world.site.packagedAt = world.clock.now();
  await world.clock.sleep(10);
  assert.equal((await world.ask()).code, "clean");
  // The package had been cleared away when it was noticed.
  Object.assign(world, { names: ["Main.tsx"], fingerprint: "renamed again" });
  const kept = world.packaged();
  delete world.site.folders[OUT];
  assert.equal((await world.ask()).code, "not_packaged");
  await world.clock.sleep(10);
  Object.assign(world.site, { packagedAt: world.clock.now() }).folders[OUT] = kept;
  await world.clock.sleep(10);
  assert.equal((await world.ask()).code, "clean");
  // It was looked at after the work and before it was packaged, as is usual: nothing is asked for twice.
  await world.clock.sleep(10);
  Object.assign(world, { names: ["Main.tsx", "more.tsx"], fingerprint: "one more" });
  assert.equal(await searchLeft(world.deps, world.app), "due");
  world.names = ["Main.tsx"];
  assert.equal(await searchLeft(world.deps, world.app), "due");
  await world.clock.sleep(10);
  world.site.packagedAt = world.clock.now();
  assert.equal((await world.ask()).code, "clean");
  assert.equal(await searchLeft(world.deps, world.app), null);
});

test("whoever begins with an app has seen which files there are, and is not stopped by any that cannot be read", async () => {
  const world = site();
  world.names = ["App.tsx", "old.tsx"];
  await searchOf(world.deps, world.app);
  await world.clock.sleep(10);
  world.site.packagedAt = world.clock.now();
  await world.clock.sleep(10);
  world.names = ["App.tsx"];
  assert.equal((await world.ask()).code, "package_again", "nobody has looked at it in between");
  const { source } = world.deps.apps;
  world.deps.apps.source = async () => Promise.reject(new Error("closed"));
  assert.equal((await searchOf(world.deps, world.app)).state, "public");
  world.deps.apps.source = source;
  // One for a company needs no look at all.
  world.files.set("search.json", '{"public":false}');
  world.deps.apps.source = async () => assert.fail();
  assert.equal((await searchOf(world.deps, world.app)).state, "private");
});

test("a script that takes a file away with each package is sent to make one without it", async () => {
  const world = site();
  let run = 0;
  const pack = async (isBare) => {
    await world.clock.sleep(10);
    if (!isBare) world.names = ["App.tsx", `report-${(run += 1)}.json`];
    await world.clock.sleep(10);
    world.site.packagedAt = world.clock.now();
    await world.clock.sleep(10);
  };
  await pack();
  assert.equal((await world.ask()).code, "clean");
  await pack();
  assert.equal((await world.ask()).code, "package_again");
  await pack(true);
  for (let i = 0; i < 2; i += 1) assert.equal((await world.ask()).code, "clean");
});

test("a package that is older than what was taken away stays so, whatever else is packaged", async () => {
  const world = site();
  const other = OUT.replace("Garden", "Preview");
  const at = {};
  world.site.packagedAt = at;
  const goes = async (...names) => {
    await world.clock.sleep(10);
    Object.assign(world, { names, fingerprint: names.join() });
    await world.clock.sleep(10);
    assert.equal(await searchLeft(world.deps, world.app), "due");
  };
  const pack = async (folder) => {
    await world.clock.sleep(10);
    world.site.folders[folder] = packaged();
    at[folder] = world.clock.now();
    await world.clock.sleep(10);
  };
  world.names = ["App.tsx", "notes/a.md", "notes/b.md"];
  await pack(OUT);
  await searchOf(world.deps, world.app);
  await goes("App.tsx", "notes/b.md");
  assert.equal((await world.ask({ folder: OUT })).code, "package_again");
  await pack(other);
  assert.equal((await world.ask({ folder: other })).code, "clean");
  assert.equal((await world.ask({ folder: OUT })).code, "package_again", "another one is without it, and this one is not");
  // Whoever has packaged again as told, and takes another one away after that.
  await searchOf(world.deps, world.app);
  await pack(OUT);
  await goes("App.tsx");
  for (const folder of [OUT, other]) assert.equal((await world.ask({ folder })).code, "package_again");
});

test("whatever is done in whatever order, no words of an older app are taken, and nobody packages for nothing", async () => {
  let seed = 7;
  const chance = (most) => (seed = (seed * 48_271) % 2_147_483_647) % most;
  const places = [OUT, OUT.replace("Garden", "Preview")];
  for (let round = 0; round < 250; round += 1) {
    const world = site({ said: [null, {}, '{"public":false}'][round % 3] });
    const [steps, pages, has, at] = [[], new Set(["App.tsx", "a", "b", "c", "d", "e"]), {}, {}];
    let [version, shown] = [0, null];
    world.site.packagedAt = at;
    const app = () => JSON.stringify([[...pages], version]);
    const saved = () => Object.assign(world, { names: [...pages], fingerprint: app() });
    const pause = () => world.clock.sleep(1 + chance(20));
    const pack = async (place = places[chance(4) === 0 ? 1 : 0]) => {
      world.site.folders[place] = packaged();
      [at[place], has[place]] = [world.clock.now(), app()];
    };
    const search_ = async (place) => {
      const { code } = await world.ask({ folder: place });
      if (code === "clean") assert.equal((shown = has[place]), app(), `words of an older app: ${steps}`);
      return code;
    };
    const verify_ = async () => {
      const left = await searchLeft(world.deps, world.app);
      if (left === null && JSON.parse(world.files.get("search.json")).public) assert.equal(shown, app(), `something is left to do: ${steps}`);
      return left;
    };
    const does = {
      start: () => searchOf(world.deps, world.app),
      verify: verify_,
      // Whoever works on an app begins with `start`. What comes between that and the work may be anything.
      remove: () => (pages.delete([...pages].at(1 + chance(6))), saved()),
      change: () => ((version += 1), (world.changed = { "App.tsx": world.clock.now() }), saved()),
      decide: () => world.files.set("search.json", JSON.stringify(chance(4) > 0 ? PUBLIC : { public: false })),
      pack: () => pack(),
      search: () => search_(places.filter((place) => at[place]).at(-chance(2))),
    };
    const names = Object.keys(does);
    saved();
    await pack(OUT);
    await does.start();
    for (let i = 0; i < 16; i += 1) {
      steps.push(names[chance(names.length)]);
      await pause();
      await does[steps.at(-1)]();
    }
    // From wherever that has led to, whoever goes on as usual packages once. Asking again changes nothing.
    world.files.set("search.json", JSON.stringify(PUBLIC));
    for (const next of [does.verify, () => pack(OUT)]) await pause().then(next);
    for (let i = 0; i < 2; i += 1) {
      await pause();
      assert.equal(await search_(OUT), "clean", `packaged for nothing: ${steps}`);
      assert.equal(await does.verify(), null, String(steps));
    }
  }
});

test("the package of another app is not published under the decision for this one", async () => {
  const world = site();
  world.app.id = "org.example.garden";
  world.site.folders["/other/Garden"] = packaged({ id: "org.example.rota" });
  assert.deepEqual(await world.ask({ folder: "/other/Garden" }), { status: "degraded", code: "other_app", folder: "/other/Garden", id: "org.example.rota" });
  world.site.folders["/other/Garden"] = packaged({ id: "org.example.garden" });
  assert.equal((await world.ask({ folder: "/other/Garden" })).code, "clean");
  // Where the toolchain has put it, it is this one, packaged under a name to try it with.
  world.site.folders[OUT] = packaged({ id: "org.example.garden.preview" });
  assert.equal((await world.ask()).code, "clean");
});

test("a second time gives the same, also when others before it were cut short at any point", async () => {
  const world = site();
  await world.ask();
  const first = { ...world.files_() };
  assert.deepEqual([(await world.ask()).code, world.files_()], ["clean", first]);
  const record = [...world.store.files.keys()].find((key) => key.startsWith("site-"));
  const { made } = world.store.read(record);
  assert.equal(made.length, 1);
  // They ended right before the new site took its place, or right after.
  for (let i = 0; i < 3; i += 1) {
    world.visitor.pages["/notes"] = seen("/notes", { title: `Notes ${i}` });
    const { begin } = world.site;
    world.site.begin = async (...given) => {
      const begun = await begin(...given);
      const { finish } = begun.value;
      begun.value.finish = () => (i === 1 && finish(), { ok: false, code: "failed" });
      return begun;
    };
    assert.equal((await world.ask()).code, "not_written");
    world.site.begin = begin;
  }
  assert.equal(world.store.read(record).made.length, 4);
  const answer = await world.ask();
  assert.deepEqual([answer.code, answer.before, world.store.read(record).made.length], ["clean", undefined, 1], "nothing was made there that nobody knows");
  assert.match(world.files_()["notes.html"], /Notes 2/);
});

test("the site has nothing of before, and all that lies beside the app for it", async () => {
  const world = site();
  world.site.folders[OWN] = { "google1234.html": "google-site-verification", "og/roses.png": "a picture", "index.html": "a page of theirs", "start.js.br": "small" };
  const told = [{ rule: "own_unused", address: "/index.html" }, { rule: "own_unused", address: "/start.js.br" }];
  const one = await world.ask();
  assert.deepEqual([one.code, one.found, one.fixes], ["found", told, { own_unused: "mend own_unused" }]);
  assert.deepEqual([world.files_()["google1234.html"], world.files_()["og/roses.png"], world.files_()["start.js.br"]], ["google-site-verification", "a picture", undefined]);
  assert.match(world.files_()["index.html"], /id="nsh-app"/);
  delete world.visitor.pages["/notes/roses"];
  world.visitor.pages["/"] = seen("/", { title: "Garden Notes" });
  world.files.set("search.json", JSON.stringify({ ...PUBLIC, pages: ["/notes"] }));
  world.site.folders[OWN] = { "google5678.html": "google-site-verification" };
  const two = await world.ask();
  assert.deepEqual([two.code, two.pages, two.before], ["clean", 2, undefined]);
  assert.deepEqual(Object.keys(world.files_()).filter((name) => /roses|google/.test(name)), ["google5678.html"]);
});

test("whatever somebody has done to a site is kept beside the new one, and told as long as it is there", async () => {
  const world = site();
  await world.ask();
  const theirs = world.files_()["index.html"].replace("</head>", '<meta name="google-site-verification" content="1">\n</head>');
  Object.assign(world.files_(), { "index.html": theirs, "vercel.json": "{}", "notes-archive.html": world.files_()["notes.html"] });
  const answer = await world.ask();
  const beside = `${SITE} before`;
  assert.deepEqual([answer.code, answer.before, answer.edited, world.site.folders[beside]["index.html"]], ["clean", [beside], ["index.html", "notes-archive.html", "vercel.json"], theirs]);
  assert.ok(!world.files_()["index.html"].includes("google-site") && !world.files_()["vercel.json"]);
  const next = await world.ask();
  assert.deepEqual([next.before, next.edited], [[beside], []]);
  delete world.site.folders[beside];
  assert.equal((await world.ask()).before, undefined);
  // Nobody knows any more what was made there.
  for (const key of [...world.store.files.keys()]) if (key.startsWith("site-")) world.store.files.delete(key);
  const lost = await world.ask();
  assert.deepEqual([lost.before, lost.edited], [[beside], []]);
});

test("a file in the way is kept, and a robots.txt that shuts readers out is told", async () => {
  const world = site({ said: { training: false } });
  world.site.folders[OWN] = { "robots.txt": "User-agent: *\nDisallow: /\n", "notes.html": "by hand" };
  const answer = await world.ask();
  assert.deepEqual([answer.code, answer.kept, world.files_()["notes.html"], world.files_()["robots.txt"]], ["found", ["robots.txt"], "by hand", "User-agent: *\nDisallow: /\n"]);
  const { rule, detail } = answer.found.at(-1);
  assert.equal(rule, "own_robots");
  for (const words of ['"Disallow: /" shuts out /, /notes/roses', "Sitemap: https://garden.example/sitemap.xml"]) assert.ok(detail.includes(words), detail);
  assert.ok(!detail.includes("TrainerOne"), "they are shut out with all others");
  assert.deepEqual(answer.fixes, { own_file: "mend own_file", own_robots: "mend own_robots" });
});

test("where somebody's own file lies in the place of a page, that is said, and no page is claimed to be there", async () => {
  const world = site();
  world.site.folders[OWN] = { "notes/index.html": "by hand" };
  const answer = await world.ask();
  assert.deepEqual([answer.code, answer.pages, answer.listed, answer.found], ["found", 2, 2, [{ rule: "own_file", address: "/notes", detail: "notes/index.html" }]]);
  const files = world.files_();
  assert.deepEqual([files["notes.html"], files["notes/index.html"], "notes/roses.html" in files], [undefined, "by hand", true], "neither of its two files, as hosts look into one or the other");
  assert.ok(!files["sitemap.xml"].includes("/notes<") && !files["llms.txt"].includes("/notes)"));
  assert.ok(!world.visitor.visits[1].paths.includes("/notes"));

  // No page lies below this one, and some hosts look into the folder all the same.
  const leaf = site();
  leaf.site.folders[OWN] = { "notes/roses/index.html": "by hand" };
  assert.deepEqual((await leaf.ask()).found, [{ rule: "own_file", address: "/notes/roses", detail: "notes/roses/index.html" }]);
  // A file that has the very name of the address is what a host looks for first.
  const bare = site();
  bare.site.folders[OWN] = { "notes/roses": "by hand" };
  const told = await bare.ask();
  assert.deepEqual([told.found, told.listed, "notes/roses.html" in bare.files_()], [[{ rule: "own_file", address: "/notes/roses", detail: "notes/roses" }], 2, false]);
  const pictures = site();
  pictures.site.folders[OWN] = { "notes/roses/red.png": "x" };
  assert.equal((await pictures.ask()).code, "clean");
  assert.equal(pictures.files_()["notes/roses/index.html"], pictures.files_()["notes/roses.html"]);
});

test("a sitemap of somebody else's stays, and the pages it does not name are told", async () => {
  const world = site();
  const theirs = "<urlset><url><loc>https://garden.example/</loc></url><url><loc>https://garden.example/notes</loc></url></urlset>";
  world.site.folders[OWN] = { "sitemap.xml": theirs };
  const answer = await world.ask();
  assert.deepEqual([answer.code, answer.kept, answer.found, world.files_()["sitemap.xml"]], ["found", ["sitemap.xml"], [{ rule: "own_sitemap", address: "/sitemap.xml", detail: "/notes/roses" }], theirs]);
  world.site.folders[OWN]["sitemap.xml"] = theirs.replace("</urlset>", "<url><loc>https://garden.example/notes/roses</loc></url></urlset>");
  assert.equal((await world.ask()).code, "clean");
});

test("somebody's own page for lost visitors stays", async () => {
  const world = site();
  world.site.folders[OWN] = { "404.html": "<h1>Lost?</h1>" };
  for (let i = 0; i < 2; i += 1) {
    const answer = await world.ask();
    assert.deepEqual([answer.code, world.files_()["404.html"], answer.kept, answer.before], ["clean", "<h1>Lost?</h1>", ["404.html"], undefined]);
  }
  // A small copy alone would leave a host that sends none with nothing.
  world.site.folders[OWN] = { "404.html.br": "small" };
  const answer = await world.ask();
  assert.deepEqual([answer.found, answer.kept, "404.html.br" in world.files_()], [[{ rule: "own_unused", address: "/404.html.br" }], undefined, false]);
  assert.match(world.files_()["404.html"], /noindex/);
});

test("a first page that is not for everyone is written without a word of it", async () => {
  const secret = () => seen("/", { title: "Staff rota", description: "Who works when", robots: "noindex", body: [{ tag: "h1", inside: [{ text: "Staff rota" }] }, text(LONG)] });
  const world = site({ pages: { "/": secret() }, said: { pages: ["/notes"] } });
  const answer = await world.ask();
  assert.deepEqual([answer.code, answer.found.map(({ rule, address }) => `${rule} ${address}`), answer.pages, answer.listed], ["found", ["hidden_page /"], 2, 1]);
  const files = world.files_();
  for (const name of ["index.html", "llms.txt", "sitemap.xml", "404.html"]) assert.ok(!/Staff|works when/.test(files[name]), name);
  assert.match(files["index.html"], /content="noindex"[\s\S]*id="nsh-app"/);
  assert.equal((await world.ask()).code, "found", "and it can be done again");
});

test("nothing is written unless every page was read", async () => {
  const bad = { failed: { state: "failed", error: "This app could not start. boom", body: [], at: "/notes" }, not_started: { state: "not_started", error: null, body: [], at: "/notes" }, lost: { state: "lost", error: "the browser ended", body: [], at: "/notes" } };
  for (const [state, page] of Object.entries(bad)) {
    const world = site({ pages: { "/notes": page } });
    const answer = await world.ask();
    assert.deepEqual([answer.status, answer.code, answer.failed, world.files_(), world.site.open], ["degraded", "not_read", [{ address: "/notes", said: page.error ?? state }], undefined, 0]);
  }
});

test("nothing is written when the app does not start on what was made", async () => {
  // It starts on the empty page, and not on the one that has words in it.
  const world = site({ pages: { "/notes/roses": (html) => (html.includes("page-text") ? { state: "not_started", error: "no wasm", body: [], at: "/notes/roses" } : seen("/notes/roses")) } });
  const answer = await world.ask();
  assert.deepEqual([answer.code, answer.failed, world.files_()], ["not_read", [{ address: "/notes/roses", said: "no wasm" }], undefined]);
  assert.equal(world.visitor.visits.length, 2);
});

test("the pages that are tried are the ones that would be written, with their style", async () => {
  const world = site();
  await world.ask();
  const [, second] = world.visitor.visits;
  assert.deepEqual(second.paths.sort(), ["/", "/notes", "/notes/roses"]);
  const files = world.files_();
  assert.equal(world.visitor.given.get("/notes/roses"), files["notes/roses.html"]);
  const [style] = /page-text\.[a-z0-9]+\.css/.exec(files["notes/roses.html"]);
  assert.equal(String(second.asset(`/${style}`)), files[style]);
  assert.equal(second.asset("/none.css"), null);
});

test("too many addresses are said to be too many, and half of them are not written", async () => {
  const many = (count) => Array.from({ length: count }, (_, at) => link(`/n/${at}`));
  const pages = (count) => ({ "/": seen("/", { title: "Garden Notes", body: [{ tag: "h1", inside: [{ text: "x" }] }, text(LONG), ...many(count)] }), ...Object.fromEntries(many(count).map(({ href }) => [href, seen(href)])) });
  const world = site({ pages: pages(300) });
  world.visitor.ms = 1;
  const answer = await world.ask();
  assert.deepEqual([answer.code, answer.most, world.files_()], ["too_many", 300, undefined]);
  const fits = site({ pages: pages(299) });
  fits.visitor.ms = 1;
  assert.deepEqual([(await fits.ask()).code, Object.keys(fits.files_()).filter((name) => name.startsWith("n/")).length], ["clean", 299]);
});

test("an app whose files are found from its first page only gets that page, and is told why", async () => {
  const world = site({ shell: { base: null }, said: { pages: ["/about"] } });
  const answer = await world.ask();
  assert.deepEqual([answer.code, answer.pages, answer.found], ["found", 1, [{ rule: "needs_base", address: "/", detail: "/about, /notes/roses, /notes" }]]);
  assert.deepEqual(world.visitor.visits[0].paths, ["/"]);
  assert.match(world.files_()["index.html"], /href="page-text\./);
});

test("an app below another site leaves the robots.txt of that site to its owner, and says what the person wanted there", async () => {
  const pages = { "/apps/x/": seen("/apps/x/", { title: "Garden Notes", body: [{ tag: "h1", inside: [{ text: "x" }] }, text(LONG), link("/apps/x/a"), link("/other")] }), "/apps/x/a": seen("/apps/x/a") };
  const world = site({ shell: { base: "/apps/x/" }, pages, said: { training: false } });
  const answer = await world.ask();
  assert.deepEqual([answer.code, answer.pages, world.files_()["robots.txt"], answer.found.map(({ rule }) => rule)], ["found", 2, undefined, ["own_robots"]]);
  assert.match(answer.found[0].detail, /garden\.example\/robots\.txt.*TrainerOne.*TrainerTwo/);
  assert.match(world.files_()["a.html"], /canonical" href="https:\/\/garden\.example\/apps\/x\/a"/);
  assert.match(world.files_()["a.html"], /href="\/apps\/x\/page-text\./);
  const open = site({ shell: { base: "/apps/x/" }, pages });
  assert.equal((await open.ask()).code, "clean");
});

test("what is packaged or changed anew meanwhile is not mixed with what was read before", async () => {
  const changes = [(world) => (world.packaged()["index.html"] = shell({ title: "New" })), (world) => (world.packaged()["start.js"] = "// starts what is new"), (world) => (world.site.folders[OWN] = { "robots.txt": "" })];
  for (const change of changes) {
    // While the pages are read, and before the job has even begun.
    for (const early of [false, true]) {
      const world = site();
      await world.ask();
      const before = structuredClone(world.files_());
      let again = false;
      const once = () => again || ((again = true), change(world));
      if (early) world.processes.boots = 2000;
      else world.site.meanwhile = once;
      const asked = world.ask();
      if (early) await world.clock.sleep(1000).then(once);
      assert.equal((await asked).code, "changed_meanwhile", String(change));
      assert.deepEqual([world.site.writes, world.site.open, world.files_()], [1, 0, before]);
      assert.equal((await world.ask()).status, "ok");
    }
  }
});

test("an app that is changed while its pages are made does not get those of the one before", async () => {
  const world = site();
  world.visitor.during = () => (world.fingerprint = "changed");
  assert.deepEqual([(await world.ask()).code, world.site.writes], ["changed_meanwhile", 0]);
  assert.equal(await searchLeft(world.deps, world.app), "due");
  world.visitor.during = () => {};
  await world.ask();
  assert.equal(await searchLeft(world.deps, world.app), null);
});

test("what the person decides while the pages are read holds", async () => {
  for (const said of ['{"public":false}', JSON.stringify({ ...PUBLIC, site: "https://other.example" }), null]) {
    const world = site();
    world.visitor.during = (_, visit) => visit === 2 && (said === null ? world.files.delete("search.json") : world.files.set("search.json", said));
    assert.deepEqual([(await world.ask()).code, world.site.writes], ["changed_meanwhile", 0], String(said));
    // Also while the pages are being written.
    const late = site();
    const { begin } = late.site;
    late.site.begin = async (...given) => {
      const begun = await begin(...given);
      const { lay } = begun.value;
      begun.value.lay = (files) => (said === null ? late.files.delete("search.json") : late.files.set("search.json", said), lay(files));
      return begun;
    };
    assert.deepEqual([(await late.ask()).code, late.site.writes], ["changed_meanwhile", 0], String(said));
  }
});

test("a job that comes late leaves the request of somebody else alone", async () => {
  const world = site();
  await world.ask();
  const [name] = [...world.store.files.keys()].filter((key) => key.startsWith("search-"));
  const newer = { ...world.store.read(name), job: "newer", done: false, taken: false };
  world.store.write(name, newer);
  const writes = world.site.writes;
  assert.deepEqual(await runSearch(world.deps, { job: "older", app: name.slice("search-".length) }), { code: "superseded" });
  assert.deepEqual([world.store.read(name), world.site.writes], [newer, writes]);

  // It was still its own when the job began, and is not when it ends.
  world.store.write(name, { ...newer, job: "older" });
  world.visitor.during = () => world.store.write(name, newer);
  await runSearch(world.deps, { job: "older", app: name.slice("search-".length) });
  assert.deepEqual([world.store.read(name), world.site.writes], [newer, writes + 1]);
});

test("what keeps it from beginning or from writing is said as what it is", async () => {
  const code = async (change, more) => {
    const world = site();
    change(world);
    return world.ask(more);
  };
  assert.equal((await code((world) => (world.visitor.is = false))).code, "no_browser");
  for (const why of ["no_browser", "browser_failed", "too_slow"]) assert.equal((await code((world) => (world.visitor.fails = why))).code, why);
  assert.equal((await code((world) => delete world.site.folders[OUT])).code, "not_packaged");
  assert.equal((await code(() => {}, { folder: "/nowhere" })).code, "not_packaged");
  // Where sites are made is no place to take one from.
  assert.equal((await code((world) => (world.site.folders[SITE] = packaged()), { folder: SITE })).code, "not_packaged");
  const two = await code((world) => (world.site.folders[`${OUT} 2`] = packaged()));
  assert.deepEqual([two.code, two.folders], ["which_folder", [OUT, `${OUT} 2`]]);
  const refused = await code((world) => (world.site.refuses = "no_room"));
  assert.deepEqual([refused.code, refused.why], ["not_written", "no_room"]);
  assert.equal((await code((world) => (world.packaged()["index.html"] = '<html><script id="nsh-app">{}</script>'))).code, "unknown_page");
  assert.equal((await code((world) => (world.store.broken = true))).code, "state_unwritable");
  assert.equal((await code((world) => Object.assign(world.app, { kind: "none" }))).code, "nothing_to_do");
  assert.equal((await code((world) => Object.assign(world.app, { kind: "broken" }))).code, "fix_manifest");
  assert.deepEqual([(await site({ said: null }).ask()).code, (await site({ said: { public: false } }).ask()).code], ["undecided", "not_public"]);
  const bad = await site({ said: "{" }).ask();
  assert.deepEqual([bad.status, bad.code, bad.field], ["degraded", "bad_search_file", "search.json"]);
});

test("two who ask at once are served by one visit, also by two names of the folder", async () => {
  const world = site();
  world.site.links["/tmp/link"] = OUT;
  const [one, two] = await Promise.all([world.ask(), world.ask({ folder: "/tmp/link" }, 200)]);
  assert.deepEqual([one.code, two.code, world.site.writes, world.processes.kinds], ["clean", "clean", 1, ["search"]]);
  // Another package that belongs in the same place is another question.
  world.site.folders["/release/Garden"] = packaged({ title: "Released" });
  const [here, there] = await Promise.all([world.ask(), world.ask({ folder: "/release/Garden" }, 200)]);
  assert.deepEqual([here.code, there.code, here.folder, there.folder, world.site.writes], ["clean", "clean", SITE, SITE, 3]);
});

test("an answer that took too long is picked up by the same command, once, and only while it holds", async () => {
  const world = site();
  world.visitor.ms = 40_000;
  assert.equal((await world.ask()).code, "running");
  assert.equal((await world.ask()).code, "running", "it goes on, and is not begun again");
  assert.equal((await world.ask()).code, "clean");
  assert.equal(world.processes.kinds.length, 1);
  world.visitor.ms = 10;
  await world.ask();
  assert.equal(world.processes.kinds.length, 2, "it was told, and is asked anew");

  // Nobody has heard these, and then something is changed.
  let runs = 2;
  for (const change of [() => {}, () => (world.site.folders[OUT] = { ...packaged(), "start.js": "// another" }), () => (world.files_()["notes.html"] = "by hand"), () => delete world.files_()["sitemap.xml"]]) {
    world.visitor.ms = 40_000;
    await world.ask();
    await world.settle();
    const same = String(change) === "() => {}";
    change();
    world.visitor.ms = 10;
    assert.equal((await world.ask()).code, "clean");
    runs += same ? 1 : 2;
    assert.equal(world.processes.kinds.length, runs, String(change));
    assert.ok(world.files_()["sitemap.xml"] && world.files_()["notes.html"] !== "by hand");
  }
});

test("a job that ends without a word is said to have, and does not keep the next one away", async () => {
  const world = site();
  world.processes.dies = 1;
  assert.deepEqual(await world.ask(), { status: "failed", code: "worker_lost" });
  assert.equal((await world.ask()).code, "clean");
});

test("something that breaks is written down, and the site is as it was", async () => {
  const world = site();
  world.visitor.during = () => {
    throw new Error("boom");
  };
  assert.deepEqual([(await world.ask()).code, world.files_(), world.site.open], ["internal_error", undefined, 0]);
  assert.ok(world.logged.some(([topic, words]) => topic === "search" && words.includes("boom")));
});

test("a decision that is taken back meanwhile is not carried out", async () => {
  const world = site();
  world.processes.boots = 2000;
  const asked = world.ask();
  await world.clock.sleep(1000);
  world.files.set("search.json", JSON.stringify({ public: false }));
  assert.equal((await asked).code, "changed_meanwhile");
  assert.equal(world.site.writes, 0);
});

test("whoever begins with an app for the web is told how it stands, and nobody else is", async () => {
  const stateOf = async (change) => {
    const world = site();
    change(world);
    return (await searchOf(world.deps, world.app))?.state;
  };
  assert.equal(await stateOf(() => {}), "public");
  assert.equal(await stateOf((world) => world.files.delete("search.json")), "undecided");
  assert.equal(await stateOf((world) => world.files.set("search.json", '{"public":false}')), "private");
  assert.equal(await stateOf((world) => world.files.set("search.json", "{")), "bad_search_file");
  const forDesks = (world) => (world.files.delete("search.json"), (world.app.design.platforms = ["macos"]));
  assert.equal(await stateOf((world) => (forDesks(world), delete world.site.folders[OUT])), undefined);
  assert.equal(await stateOf(forDesks), "undecided", "its manifest says nothing of the web, and somebody has packaged it for that");
  const closed = (world) => (forDesks(world), (world.site.find = async () => Promise.reject(Object.assign(new Error("no"), { code: "EACCES" }))));
  assert.equal(await stateOf(closed), undefined, "a folder that nobody may look into is no reason to stop at the door");
  assert.equal(await stateOf((world) => (world.app.design.platforms = [])), "public", "somebody has thought about it, so it is for the web");
  assert.equal(await stateOf((world) => (world.app.kind = "broken")), undefined);

  const world = site({ said: null });
  world.deps.sizing.families.web = { names: ["web"], sizes: [] };
  const answer = await start({ ...world.deps, whenTold: (work) => work() }, { target: "/work/app-a", intent: "change", force: false, still: false, job: "s", until: Infinity });
  assert.deepEqual(answer.app.search, { state: "undecided", page: "/skill/references/add-ons/search.md" });
  world.app.design.platforms = ["macos"];
  delete world.site.folders[OUT];
  assert.ok(!("search" in (await start({ ...world.deps, whenTold: (work) => work() }, { target: "/work/app-a", intent: "change", force: false, still: false, job: "t", until: Infinity })).app));
});

test("a clean app says what is left to do for it to be found, until it is done and whenever it is due again", async () => {
  const world = site();
  const left = () => searchLeft(world.deps, world.app);
  assert.equal(await left(), "due", "no page was ever made");
  await world.ask();
  assert.equal(await left(), null);
  world.fingerprint = "f2";
  assert.equal(await left(), "due", "the app is another one");
  world.site.packagedAt += 1;
  await world.ask();
  assert.equal(await left(), null);
  for (const name of ["sitemap.xml", "index.html"]) {
    const { [name]: words, ...rest } = world.files_();
    world.site.folders[SITE] = rest;
    assert.equal(await left(), "due", `${name} is gone`);
    await world.ask();
    assert.deepEqual([await left(), world.files_()[name]], [null, words]);
  }
  // Last year's page over the one that was made.
  world.files_()["index.html"] = "<h1>Closed</h1>";
  assert.equal(await left(), "due");
  await world.ask();
  assert.equal(await left(), null);
  world.files_()[".host/project.json"] = "{}";
  assert.equal(await left(), null, "what the tool of a host leaves is sent for no page");
  world.files_()["notes/roses"] = "by hand";
  assert.equal(await left(), "due", "a host sends this one for the address");
  await world.ask();
  assert.equal(await left(), null);
  world.site.folders[OWN] = { "og.png": "a picture" };
  assert.equal(await left(), "due", "it is to be on the site as well");
  await world.ask();
  assert.equal(await left(), null);
  world.site.folders[OUT] = packaged();
  assert.equal(await left(), null, "packaged once more it is the same app");
  world.site.folders[OUT] = { ...packaged(), "start.js": "// packaged for the real server" };
  assert.equal(await left(), "due", "the same app, and another package");
  await world.ask();
  assert.equal(await left(), null);
  delete world.site.folders[OUT];
  assert.equal(await left(), null, "the site is there still");
  delete world.site.folders[SITE];
  assert.equal(await left(), "due");
  world.site.folders[OUT] = packaged();
  await world.ask();
  world.files.set("search.json", '{"public":false}');
  assert.equal(await left(), null);
  world.files.set("search.json", "{");
  assert.equal(await left(), "bad_search_file");
});

test("no pages are asked for while an app is still being designed", async () => {
  const world = site();
  const checked = async (design) => {
    if (design) world.files.set("design.json", JSON.stringify(design));
    const { code, stage, search } = await verify(world.deps, { target: "/work/app-a", phase: "after", only: null, job: `j${JSON.stringify(design)?.length}` });
    return [code, stage?.state, search];
  };
  const yes = { layout: "approved", approved: "2026-03-10", said: "ok", screens: {}, theme: null };
  assert.deepEqual(await checked({ layout: "draft", theme: null }), ["clean", "layout", undefined]);
  assert.deepEqual(await checked(yes), ["clean", "theme", undefined]);
  assert.deepEqual(await checked({ ...yes, theme: "none" }), ["clean", "finish", undefined], "it may still show examples");
  const done = { ...yes, theme: "none", finished: "2026-03-10" };
  assert.deepEqual(await checked(done), ["clean", undefined, "due"]);
  assert.deepEqual(await checked({ ...done, without: { panel: "not needed" } }), ["clean", undefined, "due"]);
  assert.deepEqual(await checked({ ...done, without: { data: "a demo" } }), ["clean", undefined, undefined], "nor are pages made of examples");
  assert.deepEqual(await checked({ layout: "no" }), ["clean", "bad_design_file", undefined], "nobody knows how far this one is, and it may show examples");
  world.files.delete("search.json");
  assert.deepEqual(await checked({ layout: "draft", theme: null }), ["clean", "layout", "undecided"], "whether it is for everyone has to be known before");
});

test("verify says so with a clean, and with nothing else, and never fails because of it", async () => {
  const world = site({ said: null });
  const checked = (job) => verify(world.deps, { target: "/work/app-a", phase: "after", only: null, job });
  assert.deepEqual(await checked("one").then(({ code, search }) => [code, search]), ["clean", "undecided"]);
  world.checks.results.check = { ran: true, code: null, findings: [{ rule: "x", severity: "error", file: "a.tsx", line: 1, text: "x", key: "x" }] };
  world.fingerprint = "f2";
  assert.deepEqual(await checked("two").then(({ code, search }) => [code, search]), ["new_problems", undefined]);
  world.checks.results.check = { ran: true, code: null, findings: [] };
  world.fingerprint = "f3";
  world.files.set("search.json", JSON.stringify(PUBLIC));
  world.store.write("app-workappa", { ...world.store.read("app-workappa"), search: { said: JSON.stringify(PUBLIC), source: "f3", own: await world.site.own("/work/app-a"), folder: SITE } });
  world.site.state = async () => {
    throw new Error("no such disk");
  };
  assert.deepEqual(await checked("three").then(({ code, search }) => [code, search]), ["clean", undefined]);
  assert.ok(world.logged.some(([, words]) => words.includes("no such disk")));
});

test("an address nobody has is asked for once, and is not told of", async () => {
  const world = site();
  await world.ask();
  assert.equal(world.visitor.visits[0].paths.filter((path) => path === NOWHERE).length, 1);
  assert.ok(!Object.values(world.files_()).some((words) => words.includes(NOWHERE.slice(1))));
});
