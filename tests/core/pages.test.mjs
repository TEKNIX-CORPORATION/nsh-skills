import assert from "node:assert/strict";
import { test } from "node:test";
import { filesOf, headOf, htmlOf, isHidden, judge, lackedBy, leadsOf, listFor, NOWHERE, pathOf, placeOf, robotsFor, sitemapFor, unnamedIn, wordsOf } from "../../skills/nsh-app/scripts/core/pages.mjs";
import { link, LONG, seen, text } from "../fakes/published.mjs";

const SITE = "https://garden.example";
const at = { site: SITE, base: "/" };
const below = { site: SITE, base: "/apps/x/" };

test("an address is a page, a file, somewhere else, or nothing a file can be made for", () => {
  const cases = [
    ["/", "page /"], ["", "page /"], [SITE, "page /"], ["/notes/roses", "page /notes/roses"], ["/notes/roses/", "page /notes/roses"],
    [`${SITE}/notes/roses?from=home#top`, "page /notes/roses"],
    ["/a/../../b", "page /b"], ["/a/%2e%2e/%2e%2e/b", "page /b"],
    ["/report.pdf", "file report.pdf"], ["/index.html", "file index.html"],
    ["https://other.example/x", "other"], ["http://garden.example/x", "other"], ["mailto:a@example.com", "other"], ["tel:+123", "other"],
    ["javascript:alert(1)", "refused"], ["java\tscript:alert(1)", "refused"], [" JAVASCRIPT:alert(1)", "refused"], ["vbscript:x", "refused"], ["data:text/html,<b>", "refused"], ["blob:https://garden.example/1", "refused"], ["file:///etc/passwd", "refused"], ["https://", "refused"],
    ["/a%00b", "odd"], ["/a%2Fb", "odd"], ["/a%5Cb", "odd"], ["/%2e%2e%2fb", "odd"], ["/%", "odd"], ["/a:b", "odd"], ["/a*b", "odd"], ["/what%3F", "odd"], ["/a//b", "odd"], ["/.hidden", "odd"], ["/a.", "odd"], ["/a%20", "odd"], ["/CON", "odd"], ["/notes/aux", "odd"], ["/index", "odd"], ["/notes/Index", "odd"], ["/404", "odd"], ["/AUX.longextension/details", "odd"], ["/com1.old", "odd"], ["/COM¹/details", "odd"], ["/nul .x", "odd"], ["/console", "page /console"], ["/auxiliary/con-man", "page /auxiliary/con-man"], [`/${"a".repeat(201)}`, "odd"], [`/${"ạ".repeat(70)}`, "odd"], [`/${Array(90).fill("abcdefghi").join("/")}`, "odd"],
  ];
  for (const [href, expected] of cases) {
    const { kind, address, name } = placeOf(href, at);
    assert.equal([kind, address ?? name].filter(Boolean).join(" "), expected, href);
  }
  assert.equal(placeOf("/notes/404", at).address, "/notes/404", "only the first of that name is taken");
});

test("a name with marks is one name however it was typed, and is encoded for a browser only", () => {
  const [composed, taken] = ["/hoa-hồng".normalize("NFC"), "/hoa-hồng".normalize("NFD")];
  assert.notEqual(composed, taken);
  for (const href of [composed, taken, encodeURI(composed), encodeURI(taken)]) assert.equal(placeOf(href, at).address, composed);
  assert.equal(pathOf(composed, at), "/hoa-h%E1%BB%93ng");
  assert.equal(placeOf(pathOf(composed, below), below).address, composed);
  assert.equal(pathOf("/a+b/c,d", at), "/a+b/c,d");
  assert.deepEqual(filesOf(composed, [composed]), [`${composed.slice(1)}.html`]);
});

test("an app below another site knows its own addresses, and no others", () => {
  assert.deepEqual(["/apps/x", "/apps/x/", "/apps/x/a", "/apps/xy/a", "/a", "/"].map((href) => placeOf(href, below)).map(({ kind, address }) => address ?? kind), ["/", "/", "/a", "other", "other", "other"]);
  assert.equal(pathOf("/a", below), "/apps/x/a");
  assert.match(sitemapFor(["/", "/a"], below), /<loc>https:\/\/garden\.example\/apps\/x\/<\/loc>[\s\S]*<loc>https:\/\/garden\.example\/apps\/x\/a<\/loc>/);
  assert.equal(htmlOf([link("/apps/x/a?b=1#c"), link("/elsewhere")], below), '<a href="/apps/x/a?b=1#c">read on</a><a href="/elsewhere">read on</a>'.replace(/<\/a>/g, "</a>"));
});

test("an address with others below it has a folder of its name as well", () => {
  const all = ["/", "/notes", "/notes/roses", "/notes-of-old"];
  assert.deepEqual(all.map((address) => filesOf(address, all)), [["index.html"], ["notes.html", "notes/index.html"], ["notes/roses.html"], ["notes-of-old.html"]]);
});

test("words of the app stay words, whatever is in them", () => {
  const evil = '</p><script>alert("1")</script>&amp;';
  assert.equal(htmlOf([text(evil)], at), "<p>&lt;/p&gt;&lt;script&gt;alert(&quot;1&quot;)&lt;/script&gt;&amp;amp;</p>\n");
  assert.equal(htmlOf([{ tag: "script", inside: [{ text: "x()" }] }, { tag: 'p onclick="x()"', inside: [{ text: "y" }] }, { tag: "iframe", href: "https://other.example", inside: [] }], at), "x()y");
  assert.equal(htmlOf([{ image: 'https://other.example/a.png"onerror="x()', alt: '"><b>' }], at), '<img src="https://other.example/a.png%22onerror=%22x()" alt="&quot;&gt;&lt;b&gt;">');
  assert.equal(htmlOf([null, 5, { tag: "p" }, { text: 7 }, { tag: "p", inside: "no list" }], at), "");
});

test("only a link that leads somewhere is one, and its words stay either way", () => {
  for (const href of ["javascript:alert(1)", "java\nscript:alert(1)", "data:text/html,x", "vbscript:x", undefined, "https://"]) assert.equal(htmlOf([link(href)], at), "read on", String(href));
  assert.equal(htmlOf([link(`${SITE}/notes?a=1&b="2"`)], at), '<a href="/notes?a=1&amp;b=%222%22">read on</a>');
  assert.equal(htmlOf([link("https://other.example/x")], at), '<a href="https://other.example/x">read on</a>');
});

test("a link to an odd path of this site does not become one to another host", () => {
  assert.equal(htmlOf([link(`${SITE}//archive.example/notes`)], at), '<a href="https://garden.example//archive.example/notes">read on</a>');
  assert.equal(htmlOf([link(`${SITE}//archive.example/notes?a=1`)], below), '<a href="https://garden.example//archive.example/notes?a=1">read on</a>');
});

test("a part that holds lines is no line itself", () => {
  assert.equal(htmlOf([{ tag: "p", inside: [text("one"), text("two")] }], at), "<div><p>one</p>\n<p>two</p>\n</div>\n");
  assert.equal(htmlOf([{ tag: "h1", inside: [{ text: "one " }, link("/a", "two")] }], at), '<h1>one <a href="/a">two</a></h1>\n');
});

test("a picture only the app's memory has leaves its words", () => {
  assert.equal(htmlOf([{ image: "blob:https://garden.example/1", alt: "A rose" }, { image: "data:image/png;base64,x", alt: "" }], at), "<p>A rose</p>\n");
  assert.equal(htmlOf([{ image: `${SITE}/photos/a.jpg`, alt: "A rose" }], at), '<img src="/photos/a.jpg" alt="A rose">');
});

test("the head has what the app says, whole addresses, and nothing that ends it early", () => {
  const page = seen("/notes/roses", { title: "Roses & more", description: 'Say "yes"', head: [
    { tag: "meta", property: "og:image", content: "/cover.png" }, { tag: "meta", property: "og:title", content: "Own title" }, { tag: "meta", name: "x", content: "</head>" },
    { tag: "script", text: '{"a":"</script><SCRIPT>x()</SCRIPT><!--"}' }, { tag: "script", text: "alert(1)" }, { tag: "link", rel: "stylesheet", href: "https://other.example/x.css" },
  ] });
  const head = headOf(page, "/notes/roses", at);
  assert.match(head, /<meta property="og:image" content="https:\/\/garden\.example\/cover\.png" data-nsh-head>/);
  assert.equal(head.match(/og:title/g).length, 1, "the app's own is the one");
  assert.match(head, /<meta property="og:description" content="Say &quot;yes&quot;"/);
  assert.match(head, /<link rel="canonical" href="https:\/\/garden\.example\/notes\/roses" data-nsh-head>/);
  assert.match(head, /content="&lt;\/head&gt;"/);
  assert.deepEqual([head.match(/<script/gi).length, head.match(/<\/script/gi).length, head.includes("alert(1)"), head.includes("stylesheet")], [1, 1, false, false]);
  assert.deepEqual(JSON.parse(/ld\+json" data-nsh-head>(.*?)<\/script>/.exec(head)[1]), { a: "</script><SCRIPT>x()</SCRIPT><!--" });
  assert.match(headOf(seen("/b", { canonical: `${SITE}/notes/roses/?utm=1` }), "/b", at), /canonical" href="https:\/\/garden\.example\/notes\/roses\?utm=1"/);
  assert.match(headOf(seen("/fr", { canonical: "/article?lang=fr&x=1#top" }), "/fr", at), /canonical" href="https:\/\/garden\.example\/article\?lang=fr&amp;x=1"/, "behind the question mark can be another page");
  assert.match(headOf(seen("/b", { canonical: "javascript:x()" }), "/b", at), /canonical" href="https:\/\/garden\.example\/b"/);
});

const nothing = seen(NOWHERE, { title: "Nothing here", description: null, robots: "noindex", body: [text("Nothing here")] });
const judged = (pages, { asked = [], files = [], empty = { title: "Garden Notes" }, unknown = nothing, at: where = at } = {}) =>
  judge(new Map([[NOWHERE, unknown], ...Object.entries(pages).map(([address, more]) => [address, more.state ? more : seen(address, more)])]), { at: where, pages: asked, empty, exists: (name) => files.includes(name) });
const rules = ({ found }) => found.map(({ rule, address }) => `${rule} ${address}`);

test("a site where nothing is amiss has nothing found, and what nobody shall keep is not told of", () => {
  const { written, listed, found } = judged({ "/": { title: "Garden Notes" }, "/a": {}, "/copy": { canonical: `${SITE}/a` }, "/account": { robots: "noindex, nofollow" }, "/none": { robots: "none" } });
  assert.deepEqual([written, listed, found], [["/", "/a", "/copy"], ["/", "/a"], []]);
});

test("of several things that are said to those who keep pages, what forbids holds", () => {
  const twice = { head: [{ tag: "meta", name: "robots", content: "index, follow" }, { tag: "meta", name: "Robots", content: "noindex" }] };
  assert.deepEqual([isHidden(seen("/a", twice)), isHidden(seen("/a", { robots: "index" })), isHidden(seen("/a", { robots: "nofollow" }))], [true, false, false]);
  assert.deepEqual(judged({ "/": {}, "/rota": twice }).written, ["/"]);
});

test("each thing that is amiss is told with its address", () => {
  const h1 = (words) => ({ tag: "h1", inside: [{ text: words }] });
  const cases = [
    [{ "/a": { title: " " } }, ["no_title /a"]],
    [{ "/a": { title: "Garden Notes" } }, ["no_title /a"]],
    [{ "/a": { description: null } }, ["no_description /a"]],
    [{ "/a": { title: "Same" }, "/b": { title: "Same" } }, ["same_title /a"]],
    [{ "/a": { description: "Same" }, "/b": { description: "Same" } }, ["same_description /a"]],
    [{ "/a": { title: "Same", description: "Same" }, "/b": { title: "Same", description: "Same", canonical: `${SITE}/a` } }, []],
    [{ "/a": { body: [text(LONG)] } }, ["no_heading /a"]],
    [{ "/a": { body: [h1("one"), h1("two"), text(LONG)] } }, ["several_headings /a"]],
    [{ "/a": { body: [h1("one"), { tag: "h2", inside: [{ text: "two" }] }, text(LONG)] } }, []],
    [{ "/a": { body: [h1("one")] } }, ["little_text /a"]],
    [{ "/a": { body: [h1("Hoa hồng"), text("Trồng cà chua ngoài vườn hai tuần sau đợt lạnh cuối, khi đất đủ ấm trong nhiều ngày liền và không còn sương muối nữa.")] } }, ["no_language /a"]],
    [{ "/a": { lang: "vi", body: [h1("Hoa hồng"), text("Trồng cà chua ngoài vườn hai tuần sau đợt lạnh cuối, khi đất đủ ấm trong nhiều ngày liền và không còn sương muối nữa.")] } }, []],
    [{ "/a": { body: [h1("Café"), text(LONG)] } }, []],
    [{ "/a": { body: [h1("one"), text(LONG), { image: `${SITE}/a.jpg`, alt: " " }] } }, ["picture_without_words /a"]],
    [{ "/a": { unanswered: [`${SITE}/api/items`] } }, ["no_answer /a"]],
    [{ "/a": { cut: true } }, ["cut_off /a"]],
    [{ "/": { robots: "noindex" } }, ["hidden_page /"]],
  ];
  for (const [pages, expected] of cases) assert.deepEqual(rules(judged({ "/": {}, ...pages })), expected, JSON.stringify(pages).slice(0, 200));
});

test("an address where the app shows what it shows for none is told where the link is, and gets no page", () => {
  const lost = { title: "Nothing here", description: null, robots: "noindex", body: [text("Nothing here")] };
  const to = (...links) => ({ body: [{ tag: "h1", inside: [{ text: "one" }] }, text(LONG), ...links] });
  const result = judged({ "/": to(link("/gone"), link("/a"), link("/there.pdf"), link("/gone.pdf"), link("/a:b")), "/a": {}, "/gone": lost }, { files: ["there.pdf"] });
  assert.deepEqual(result.written, ["/", "/a"]);
  assert.deepEqual(result.found.map(({ rule, address, detail }) => `${rule} ${address} ${detail}`), ["leads_nowhere / the link to /gone", "leads_nowhere / the link to /gone.pdf", "odd_address / the link to /a:b"]);
  assert.deepEqual(rules(judged({ "/": {}, "/gone": lost }, { asked: ["/gone"] })), ["leads_nowhere /gone"]);
  // It names the address it was asked for.
  const naming = (address) => seen(address, { title: "Nothing here", robots: null, body: [text(`Nothing at ${address}`)] });
  assert.deepEqual(judged({ "/": {}, "/gone": naming("/gone") }, { unknown: naming(NOWHERE) }).written, ["/"]);
  // Also in a link, and there as a browser writes it.
  const asking = (address) => seen(address, { ...lost, body: [text("Nothing here"), link(`${SITE}/sign-in?next=${encodeURIComponent(address)}`), link(SITE + encodeURI(address))] });
  assert.deepEqual(judged({ "/": {}, "/hoa-hồng": asking("/hoa-hồng") }, { unknown: asking(NOWHERE) }).written, ["/"]);
});

test("a page with the same words as for an address that does not exist, and other links, stays and is told of", () => {
  const empty = (address, href) => seen(address, { title: "No results", description: null, robots: null, body: [text("Nothing to show"), link(href, "See all")] });
  assert.deepEqual(judged({ "/": {}, "/catalog": empty("/catalog", "/catalog/all") }, { unknown: empty(NOWHERE, "/") }).written, ["/", "/catalog"]);
  assert.deepEqual(rules(judged({ "/": {}, "/catalog": empty("/catalog", "/catalog/all") }, { asked: ["/catalog"], unknown: empty(NOWHERE, "/") })).filter((said) => /nothing|nowhere/.test(said)), ["like_nothing /catalog"]);
  // All is the same, but only one of the two says that nobody shall keep it.
  const lost = { ...empty(NOWHERE, "/"), head: [{ tag: "meta", name: "robots", content: "noindex" }] };
  assert.deepEqual(judged({ "/": {}, "/catalog": empty("/catalog", "/") }, { unknown: lost }).written, ["/", "/catalog"]);
});

test("an app that opens its first page at every address is told so, and has one page", () => {
  const start = (address) => seen(address, { title: "Garden Notes", body: [{ tag: "h1", inside: [{ text: "Garden" }] }, text(LONG)] });
  const result = judged({ "/": start("/"), "/a": start("/a"), "/b": start("/b") }, { asked: ["/a", "/b"], unknown: start(NOWHERE) });
  assert.deepEqual([result.written, rules(result)], [["/"], ["leads_nowhere /a", "leads_nowhere /b"]]);
  // The same, but it says so by moving there.
  const moved = (address) => seen(address, { at: "/", title: "Garden Notes" });
  const other = judged({ "/": start("/"), "/a": moved("/a"), "/b": {} }, { asked: ["/a"], unknown: moved(NOWHERE) });
  assert.deepEqual([other.written, rules(other)], [["/", "/b"], ["leads_nowhere /a"]]);
});

test("an address that only sends on to another one is no page, and nothing is wrong with it", () => {
  const result = judged({ "/": {}, "/old": { at: "/new" }, "/new": {} });
  assert.deepEqual([result.written, result.found], [["/", "/new"], []]);
});

test("a page the person has asked for and the app hides is told, and of two that differ in capitals one is made", () => {
  assert.deepEqual(rules(judged({ "/": {}, "/a": { robots: "noindex" } }, { asked: ["/a"] })), ["hidden_page /a"]);
  const twins = judged({ "/": {}, "/About": {}, "/about": {} });
  assert.deepEqual([twins.written, twins.found], [["/", "/About"], [{ rule: "odd_address", address: "/about", detail: "beside /About" }]]);
});

test("an address that was asked for and leads on to another one is told, and one that says it is private is not", () => {
  const { written, found } = judged({ "/": {}, "/old": { at: "/new" }, "/new": {}, "/staff": { at: "/sign-in", robots: "noindex" } }, { asked: ["/old", "/new", "/staff"] });
  assert.deepEqual([written, found], [["/", "/new"], [{ rule: "hidden_page", address: "/staff" }, { rule: "moved", address: "/old", detail: "to /new" }]]);
});

test("a page whose app goes on to a place that is no page of the site is not written under its name", () => {
  const leaving = { "/": {}, "/old": { at: "/catalog?all=1#top" }, "/older": { at: "/apps/x/a//b" }, "/list": { at: "/apps/x/list.pdf" }, "/short": { at: "/short" }, "/same": { at: "/apps/x/same/?a=1#b" } };
  const { written, found } = judged(leaving, { asked: ["/old", "/older", "/list", "/short", "/same"], at: below });
  assert.deepEqual([written, found.map(({ rule, address, detail }) => [rule, address, detail].join(" "))], [["/", "/same"], ["moved /old to https://garden.example/catalog?all=1#top", "moved /older to https://garden.example/apps/x/a//b", "moved /list to https://garden.example/apps/x/list.pdf", "moved /short to https://garden.example/short"]]);
  // One that sends all it does not know out of the site.
  const lost = judged({ "/": {}, "/a": { at: "/sign-in" }, "/b": { at: "/catalog", title: "All that we have" } }, { asked: ["/a", "/b"], unknown: seen(NOWHERE, { at: "/sign-in" }), at: below });
  assert.deepEqual([lost.written, rules(lost)], [["/"], ["leads_nowhere /a", "moved /b"]]);
  // What stands behind the question mark can be another page.
  const shown = judged({ "/": {}, "/a": { at: "/viewer.html?id=a", title: "The manual" } }, { asked: ["/a"], unknown: seen(NOWHERE, { at: "/viewer.html?id=404" }), at: below });
  assert.deepEqual(shown.found, [{ rule: "moved", address: "/a", detail: "to https://garden.example/viewer.html?id=a" }]);
  // A link leads to one that nobody has named. One that goes on within the site, or says it is private, is not told.
  const row = [text(LONG), link("/apps/x/old"), link("/apps/x/a"), link("/apps/x/staff"), link("/apps/x/not-seen")];
  const linked = judged({ "/": { body: [{ tag: "h1", inside: [{ text: "Garden" }] }, ...row] }, "/a": { at: "/apps/x/b" }, "/b": { at: "/apps/x/b" }, "/old": { at: "/old" }, "/staff": { at: "/sign-in", robots: "noindex" } }, { at: below });
  assert.deepEqual([linked.written, linked.found], [["/", "/b"], [{ rule: "moved", address: "/", detail: "the link to /old, which goes on to https://garden.example/old" }]]);
});

test("an address that does not exist is known by what the app does there, however it says so", () => {
  // One is called like a word that the app says for all.
  const FULL = { "/retired": "/apps/x/retired", "/café": "/apps/x/caf%C3%A9", "/notes/a": "/apps/x/notes/a", "/page": "/apps/x/page", [NOWHERE]: `/apps/x${NOWHERE}` };
  const slug = (address) => address.split("/").at(-1);
  const says = {
    "the same for all": () => "This page does not exist",
    "the path": (address) => `Nothing at ${FULL[address]}`,
    "the path as people read it": (address) => `Nothing at ${decodeURIComponent(FULL[address])}`,
    "the address in the app": (address) => `Nothing at ${address}`,
    "its last name": (address) => `No page called ${slug(address)}, or not any more`,
  };
  const goes = {
    nowhere: (address) => FULL[address],
    "to the start": () => "/apps/x/",
    "to one place": () => "/apps/x/not-found",
    "out of the site": () => "/404.html",
    "out of the site with the path": (address) => `/404.html?from=${encodeURIComponent(FULL[address])}#top`,
    "out of the site with what people read": (address) => `/404.html?from=${encodeURIComponent(decodeURIComponent(FULL[address]))}`,
    "out of the site with its last name": (address) => `/404.html?for=${encodeURIComponent(slug(address))}`,
  };
  const real = { "/": {}, "/roses": { at: "/apps/x/roses" } };
  for (const [what, words] of Object.entries(says)) for (const [where, at_] of Object.entries(goes)) for (const [robots, forNone] of [["noindex", "noindex"], [null, null], ["noindex", null], [null, "noindex"]]) {
    const [isFixed, isNamed] = [["to the start", "to one place", "out of the site"].includes(where), what === "its last name"];
    // Without a word that it is nothing, a name by itself may be all that a page of the app is about.
    if (robots === null && isNamed && !(isFixed && forNone === null)) continue;
    // It says that of one of the two only: this may be a list that is empty today, or a page for which one has to sign in.
    if (forNone !== robots && !isFixed) continue;
    const none = (address, robots) => seen(address, { at: at_(address), title: "Not here", description: null, robots, body: [text(words(address)), { image: `${SITE}/apps/x/assets/404.png`, alt: "" }, { image: `https://img.example/404.svg?from=${encodeURIComponent(FULL[address])}`, alt: "" }, link(`https://help.example/?about=${encodeURIComponent(FULL[address])}`, "Tell us")] });
    for (const address of ["/retired", "/café", "/notes/a", "/page"]) {
      const { written, found } = judged({ ...real, "/": { body: [{ tag: "h1", inside: [{ text: "Garden" }] }, text(LONG), link(FULL[address])] }, [address]: none(address, robots) }, { unknown: none(NOWHERE, forNone), at: below });
      assert.deepEqual([written, found], [["/", "/roses"], [{ rule: "leads_nowhere", address: "/", detail: `the link to ${address}` }]], `${address} says ${what} and goes ${where}, ${robots} and ${forNone}`);
    }
  }
  // The same place, and something to read there: the same viewer for all, which says of what it does not have that it is nothing.
  for (const [unknown, robots] of [[`/viewer.html?doc=${NOWHERE}`, null], [`/viewer.html?doc=${NOWHERE}`, "noindex"], ["/viewer.html", "noindex"]]) {
    const at_ = unknown.replace(NOWHERE, "/manual");
    const told = judged({ "/": {}, "/manual": { at: at_, title: "The manual" } }, { asked: ["/manual"], unknown: seen(NOWHERE, { at: unknown, title: "Not here", robots }), at: below });
    assert.deepEqual(told.found, [{ rule: "moved", address: "/manual", detail: `to https://garden.example${at_}` }], unknown);
  }
  // Pages that are for some people only are not taken for nothing, as long as they say something else.
  const own = judged({ "/": {}, "/orders": { at: "/apps/x/orders", robots: "noindex", title: "Your orders", body: [text("Sign in to see your orders")] } }, { asked: ["/orders"], unknown: seen(NOWHERE, { at: `/apps/x${NOWHERE}`, robots: "noindex", title: "Not here", body: [text(`No page called ${slug(NOWHERE)}`)] }), at: below });
  assert.deepEqual(rules(own), ["hidden_page /orders"]);
  // An app with a page for every name there is says so of none that it is nothing.
  const about = (address) => seen(address, { at: `/apps/x${address}`, title: "Who is who", body: [{ tag: "h1", inside: [{ text: `About ${slug(address)}` }] }, text(LONG)] });
  assert.deepEqual(judged({ "/": {}, "/alice": about("/alice") }, { asked: ["/alice"], unknown: about(NOWHERE), at: below }).written, ["/", "/alice"]);
  // One has to sign in for it, as for all that the app does not know. That it is not to be found is said of this one only.
  const gate = (address, robots) => seen(address, { at: `/apps/x${address}`, robots, title: "Sign in", body: [text("Sign in to go on")] });
  const account = judged({ "/": { body: [{ tag: "h1", inside: [{ text: "Garden" }] }, text(LONG), link("/apps/x/account/orders")] }, "/account/orders": gate("/account/orders", "noindex") }, { unknown: gate(NOWHERE, null), at: below });
  assert.deepEqual([account.written, account.found], [["/"], []]);
  // A picture is something to see, also where the words are the same for all but for the name.
  const preview = (address, ...more) => seen(address, { at: `/apps/x${address}`, robots: "noindex", title: "Preview", body: [text(`Preview: ${slug(address)}`), ...more] });
  for (const image of [`${SITE}/apps/x/roses.jpg`, "blob:https://garden.example/1"]) {
    const pictured = judged({ "/": { body: [{ tag: "h1", inside: [{ text: "Garden" }] }, text(LONG), link("/apps/x/roses")] }, "/roses": preview("/roses", { image, alt: "Roses" }) }, { unknown: preview(NOWHERE), at: below });
    assert.deepEqual(pictured.found, [], image);
    const drawn = judged({ "/": {}, "/roses": preview("/roses", { image: "blob:https://garden.example/2", alt: "" }) }, { asked: ["/roses"], unknown: preview(NOWHERE, { image: "blob:https://garden.example/1", alt: "" }), at: below });
    assert.deepEqual(rules(drawn), ["leads_nowhere /roses"], "the same drawing for all");
  }
  // Of what the app draws while it runs, only its words tell one from another.
  const sketch = (address, alt) => preview(address, { image: `blob:https://garden.example${address}`, alt });
  assert.deepEqual(rules(judged({ "/": {}, "/roses": sketch("/roses", "A red rose") }, { asked: ["/roses"], unknown: sketch(NOWHERE, "Nothing"), at: below })), ["hidden_page /roses"]);
});

test("whether an address is a page, is none, or cannot be told is the same for every way an app can do it", () => {
  const [SAME, OTHER] = ["same", "other"];
  // What is said there, all else that is shown, where the app goes on to (`stays`, or a place), and what it tells search engines, each beside what it is for an address that does not exist.
  const TABLE = [
    [SAME, SAME, "stays", SAME, "gone"],
    [SAME, SAME, "stays", OTHER, "page"],
    [SAME, SAME, SAME, SAME, "gone"],
    [SAME, SAME, SAME, OTHER, "gone"],
    [SAME, SAME, OTHER, SAME, "gone"],
    [SAME, SAME, OTHER, OTHER, "page"],
    [SAME, OTHER, "stays", SAME, "like"],
    [SAME, OTHER, "stays", OTHER, "page"],
    [SAME, OTHER, SAME, SAME, "gone"],
    [SAME, OTHER, SAME, OTHER, "like"],
    [SAME, OTHER, OTHER, SAME, "like"],
    [SAME, OTHER, OTHER, OTHER, "page"],
    [OTHER, SAME, "stays", SAME, "page"],
    [OTHER, SAME, "stays", OTHER, "page"],
    [OTHER, SAME, SAME, SAME, "gone"],
    [OTHER, SAME, SAME, OTHER, "page"],
    [OTHER, SAME, OTHER, SAME, "page"],
    [OTHER, SAME, OTHER, OTHER, "page"],
    [OTHER, OTHER, "stays", SAME, "page"],
    [OTHER, OTHER, "stays", OTHER, "page"],
    [OTHER, OTHER, SAME, SAME, "gone"],
    [OTHER, OTHER, SAME, OTHER, "page"],
    [OTHER, OTHER, OTHER, SAME, "page"],
    [OTHER, OTHER, OTHER, OTHER, "page"],
  ];
  assert.equal(new Set(TABLE.map((row) => row.slice(0, 4).join())).size, 24);
  const at_ = { stays: (address) => `/apps/x${address}`, [SAME]: () => "/apps/x/elsewhere", [OTHER]: (address) => (address === NOWHERE ? "/apps/x/elsewhere" : "/apps/x/roses") };
  const [logo, banner, home] = [{ image: `${SITE}/apps/x/brand/logo.svg`, alt: "The garden" }, { image: `${SITE}/apps/x/brand/banner.svg`, alt: "" }, link("/apps/x/", "Go home")];
  const NOTHING = [logo, home, banner];
  // Each thing that can be another one while the words stay.
  const ELSE = {
    "a copy of the picture": [{ ...logo, image: `${SITE}/apps/x/docs/brand/logo.svg` }, home, banner],
    "a banner less": [logo, home],
    "a banner more": [logo, home, banner, banner],
    "another banner, and no words for it in another way": [logo, home, { image: `${SITE}/apps/x/docs/brand/banner.svg`, alt: " \n" }],
    "the picture on the other side of the link": [home, logo, banner],
    "the picture in the link": [{ tag: "a", href: "/apps/x/", inside: [logo, { text: "Go home" }] }, banner],
    "another place that the link leads to": [logo, link("/apps/x/docs", "Go home"), banner],
    "a link without words more": [logo, home, banner, link("/apps/x/docs", "")],
    "one drawn while the app runs": [logo, home, { ...banner, image: "blob:https://garden.example/7" }],
  };
  for (const [said, all, goes, told, is] of TABLE) for (const robots of ["noindex", null]) for (const [how, parts] of Object.entries(all === SAME ? { nothing: NOTHING } : ELSE)) {
    const flip = (value) => (value === null ? "noindex" : null);
    const show = (address, words, parts, robots) => seen(address, { at: at_[goes](address), robots, title: "Garden", body: [text(LONG, " ", words), ...parts] });
    const place = show("/docs/retired", said === SAME ? "Not here." : "How to plant.", parts, told === SAME ? robots : flip(robots));
    const unknown = show(NOWHERE, "Not here.", NOTHING, robots);
    const start = { body: [{ tag: "h1", inside: [{ text: "Garden" }] }, text(LONG), link("/apps/x/docs/retired", "Docs")] };
    const pages = { "/": start, "/roses": { at: "/apps/x/roses" }, "/docs/retired": place };
    const { found, written } = judged(pages, { unknown, at: below });
    const what = `${[said, all, goes, told].join(", ")}, with ${robots}, and ${how}`;
    const lead = found.filter(({ rule }) => ["leads_nowhere", "like_nothing"].includes(rule));
    assert.deepEqual(lead, is === "page" ? [] : [{ rule: is === "gone" ? "leads_nowhere" : "like_nothing", address: "/", detail: "the link to /docs/retired" }], what);
    // What may be a page is never taken away, only told of.
    assert.equal(written.includes("/docs/retired"), is !== "gone" && goes === "stays" && !isHidden(place), what);
    const asked = judged({ ...pages, "/": {} }, { asked: ["/docs/retired"], unknown, at: below });
    assert.equal(rules(asked).includes("like_nothing /docs/retired"), is === "like", what);
    assert.equal(rules(asked).includes("leads_nowhere /docs/retired"), is === "gone", what);
  }
});

test("of an address that cannot be told from none, the place outside that it leads to is told as well", () => {
  const show = (address, at, image) => seen(address, { at, title: "Manual", body: [text(LONG), { image: `${SITE}/${image}`, alt: "The garden" }] });
  const start = { body: [{ tag: "h1", inside: [{ text: "Garden" }] }, text(LONG), link("/apps/x/manual", "Manual")] };
  const { found } = judged({ "/": start, "/manual": show("/manual", "/viewer.html", "docs.svg") }, { unknown: show(NOWHERE, `/apps/x${NOWHERE}`, "logo.svg"), at: below });
  assert.deepEqual(found, [{ rule: "moved", address: "/", detail: "the link to /manual, which goes on to https://garden.example/viewer.html" }, { rule: "like_nothing", address: "/", detail: "the link to /manual" }]);
});

test("what a page shows is compared part by part, so that no two parts read as one", () => {
  const show = (address, ...parts) => seen(address, { at: `/apps/x${address}`, robots: "noindex", title: "Catalog", body: [text(LONG), ...parts] });
  const is = (own, none) => rules(judged({ "/": {}, "/catalog": show("/catalog", ...own) }, { asked: ["/catalog"], unknown: show(NOWHERE, ...none), at: below })).join(", ");
  const picture = (image, alt = "") => ({ image, alt });
  const [code, open] = [picture(`${SITE}/qr.svg`, `${SITE}/all`), link(`${SITE}/all`, "Open catalog")];
  assert.equal(is([open, code], [code, open]), "hidden_page /catalog, like_nothing /catalog");
  assert.equal(is([picture(`${SITE}/a%0Ab`), picture(`${SITE}/c`)], [picture(`${SITE}/a`), picture(`b%0A${SITE}/c`)]), "hidden_page /catalog, like_nothing /catalog");
  // A title of its own is a word of its own.
  const titled = { ...show("/catalog", code), title: "Catalog of seeds" };
  assert.deepEqual(rules(judged({ "/": {}, "/catalog": titled }, { asked: ["/catalog"], unknown: show(NOWHERE, code), at: below })), ["hidden_page /catalog"]);
  // What a link holds, and on which side of a text something stands, belongs to it.
  const LIKE = "hidden_page /catalog, like_nothing /catalog";
  const holding = (...inside) => ({ tag: "a", href: `${SITE}/all`, inside });
  assert.equal(is([holding({ text: "Open catalog" }, code)], [open, code]), LIKE, "the picture in the link, and after it");
  assert.equal(is([holding(code, { text: "Open catalog" })], [code, open]), LIKE, "the picture in the link, and before it");
  assert.equal(is([text("Open ", holding({ text: "catalog" }))], [text(holding({ text: "Open catalog" }))]), LIKE, "more words in the link");
  assert.equal(is([text(holding(), "Open catalog")], [text("Open catalog", holding())]), LIKE, "the words on the other side of a link");
  assert.equal(is([code, text("Seeds")], [text("Seeds"), code]), LIKE, "the words on the other side of a picture");
  // How the words are cut into pieces does not, and no words are none however they are written.
  assert.equal(is([picture("/a", " \n")], [picture("/a", "")]), "leads_nowhere /catalog");
  assert.equal(is([text("Open ", "the ", "catalog")], [text("Open  the"), text("catalog")]), "leads_nowhere /catalog");
  assert.equal(is([open, text(" "), code], [open, code]), "leads_nowhere /catalog");
  // Nothing of it is taken away where everyone may read it.
  const everyone = (address, ...parts) => ({ ...show(address, ...parts), head: [] });
  assert.deepEqual(judged({ "/": {}, "/catalog": everyone("/catalog", holding({ text: "Open catalog" }, code)) }, { asked: ["/catalog"], unknown: everyone(NOWHERE, open, code), at: below }).written, ["/", "/catalog"]);
  // In which order pictures stand that say something is no other word.
  assert.equal(is([picture("/a", "one"), picture("/b", "two")], [picture("/b", "two"), picture("/a", "one")]), "hidden_page /catalog, like_nothing /catalog");
  assert.equal(is([picture("/a", "one")], [picture("/a", "two")]), "hidden_page /catalog");
});

test("two pictures are the same by their whole address, and say by their words what a page is", () => {
  const cover = (address, ...pictures) => seen(address, { at: `/apps/x${address}`, robots: "noindex", title: "Preview", body: [text(LONG), ...pictures] });
  const is = (own, none) => rules(judged({ "/": {}, "/gallery": cover("/gallery", ...own) }, { asked: ["/gallery"], unknown: cover(NOWHERE, ...none), at: below })).join(", ");
  for (const [image, other] of [
    [`${SITE}/apps/x/gallery/roses/cover.jpg`, `${SITE}/apps/x/gallery/default/cover.jpg`],
    ["data:image/svg+xml,%3Csvg%3E%3Cpath fill='green'/%3E%3C/svg%3E", "data:image/svg+xml,%3Csvg%3E%3Cpath fill='gray'/%3E%3C/svg%3E"],
    [`${SITE}/apps/x/cover.jpg?of=roses`, `${SITE}/apps/x/cover.jpg?of=none`],
  ]) {
    const [own, none] = [{ image, alt: "A cover" }, { image: other, alt: "A cover" }];
    assert.equal(is([own], [none]), "hidden_page /gallery, like_nothing /gallery", image);
    assert.equal(is([none], [none]), "leads_nowhere /gallery", other);
    assert.equal(is([{ ...own, alt: "Red roses" }], [none]), "hidden_page /gallery", "it says what it shows");
    assert.equal(is([own], []), "hidden_page /gallery", "words where there are none for what does not exist");
  }
});

test("a picture that cannot be shown is told in the line it stands in", () => {
  const drawn = { image: "data:image/png;base64,AAAA", alt: "a <rose>" };
  assert.equal(htmlOf([text("Plant ", drawn, " in spring.")], at), "<p>Plant a &lt;rose&gt; in spring.</p>\n");
  assert.equal(htmlOf([{ tag: "h1", inside: [{ tag: "a", href: "/a", inside: [drawn] }] }], at), '<h1><a href="/a">a &lt;rose&gt;</a></h1>\n');
  assert.equal(htmlOf([{ tag: "main", inside: [drawn, drawn] }], at), "<main><p>a &lt;rose&gt;</p>\n<p>a &lt;rose&gt;</p>\n</main>\n");
  // There are words beside it in other parts than a paragraph, too.
  const row = [{ text: "Plant " }, { tag: "a", href: "/a", inside: [drawn] }, drawn, { text: " now" }];
  assert.equal(htmlOf([{ tag: "li", inside: row }], at), '<li>Plant <a href="/a">a &lt;rose&gt;</a>a &lt;rose&gt; now</li>\n');
  assert.equal(htmlOf([{ tag: "li", inside: [{ text: "Plant" }, { tag: "section", inside: [drawn] }] }], at), "<li>Plant<section><p>a &lt;rose&gt;</p>\n</section>\n</li>\n");
  assert.equal(htmlOf([{ tag: "li", inside: [{ text: " \n" }, drawn] }], at), "<li> \n<p>a &lt;rose&gt;</p>\n</li>\n");
  assert.equal(htmlOf([{ tag: "li", inside: [link("/a", "Roses"), drawn] }], at), '<li><a href="/a">Roses</a>a &lt;rose&gt;</li>\n');
  assert.equal(htmlOf([{ tag: "li", inside: [{ text: "Plant" }, { tag: "section", inside: [{ text: "now" }] }, drawn] }], at), "<li>Plant<section>now</section>\n<p>a &lt;rose&gt;</p>\n</li>\n", "each line for itself");
});

test("a long row of words and pictures in turn is read once, and not again for each of them", () => {
  const looks = (length) => {
    let count = 0;
    const part = (more) => Object.defineProperty(more, "tag", { get: () => ((count += 1), "section") });
    htmlOf(Array.from({ length }, (_, i) => (i % 2 ? part({ inside: [{ text: "now" }] }) : { image: "data:image/png;base64,AAAA", alt: "a rose" })), at);
    return count;
  };
  assert.ok(looks(4000) < looks(400) * 11, `${looks(400)} and ${looks(4000)}`);
});

test("a visitor goes on to every page of the site, and to none from a page that is not for everyone", () => {
  const body = [link("/a?x=1"), link("/a#y"), { tag: "nav", inside: [link("/b/")] }, link("/c.pdf"), link("https://other.example/d"), link("/e:f")];
  assert.deepEqual(leadsOf(seen("/z", { body }), at), ["/z", "/a", "/b"]);
  assert.deepEqual(leadsOf(seen("/z", { body, robots: "noindex" }), at), []);
});

test("readers are let in, and those who train models only when the person says so", () => {
  const names = ["TrainerOne", "TrainerTwo"];
  const [all, some] = [true, false].map((training) => robotsFor({ ...at, training, names }));
  assert.match(all, /User-agent: \*\nAllow: \/\n/);
  assert.ok(!all.includes("Trainer") && !all.includes("Disallow"));
  assert.match(some, /User-agent: TrainerOne\nUser-agent: TrainerTwo\nDisallow: \/\n/);
  for (const text_ of [all, some]) assert.match(text_, /^Sitemap: https:\/\/garden\.example\/sitemap\.xml$/m);
});

test("a robots.txt of somebody else's is read for what it lacks", () => {
  const names = ["TrainerOne", "TrainerTwo"];
  const lacks = (words, training = true, listed = ["/", "/notes/roses", "/café"]) => lackedBy(words, { ...at, training, names, readers: ["FinderOne", "FinderTwo"], listed });
  assert.deepEqual(lacks("Sitemap: https://garden.example/sitemap.xml # ours\n"), []);
  assert.deepEqual(lacks(robotsFor({ ...at, training: false, names }), false), []);
  assert.deepEqual(lacks("User-agent: *\r\nDisallow: /private\r\n"), ["Sitemap: https://garden.example/sitemap.xml"]);
  assert.deepEqual(lacks("user-agent: *\ndisallow: /\nSitemap: https://garden.example/sitemap.xml"), ['under "User-agent: *" "Disallow: /" shuts out /, /notes/roses, /caf%C3%A9']);
  assert.deepEqual(lacks("User-agent: TrainerOne\nDisallow: /\n\nUser-agent: *\nAllow: /\nSitemap: https://garden.example/sitemap.xml", false), ["User-agent: TrainerTwo / Disallow: /"]);
  const shutBut = (allow) => `User-agent: TrainerOne\nUser-agent: TrainerTwo\nDisallow: /\n${allow}\nSitemap: https://garden.example/sitemap.xml`;
  assert.deepEqual(lacks(shutBut("Allow: /articles/"), false), ["User-agent: TrainerOne / User-agent: TrainerTwo / Disallow: /"], "a part that is open is open to them");
  assert.deepEqual(lacks(shutBut("Allow:"), false), []);
  assert.equal(lacks("nonsense")[0], "Sitemap: https://garden.example/sitemap.xml");
  // Those who read for a search have rules of their own, and what they say holds for them.
  const ruled = (words, listed) => lacks(`${words}\nSitemap: https://garden.example/sitemap.xml`, true, listed);
  const all = '"Disallow: /" shuts out /, /notes/roses, /caf%C3%A9';
  // Behind a name a version or a star may stand, and lines that say something else do not end a group.
  for (const name of ["finderone", "FinderOne*", "FinderOne/1.2", "FinderOne\nCrawl-delay: 5\nUser-agent: Somebody"]) assert.deepEqual(ruled(`User-agent: *\nAllow: /\n\nUser-agent: ${name}\nDisallow: /`), [`under "User-agent: FinderOne" ${all}`], name);
  assert.deepEqual(ruled("User-agent: FinderOneMore\nDisallow: /"), []);
  assert.deepEqual(ruled("User-agent: * # all\nDisallow: /\n\nUser-agent: *bot\nAllow: /"), [`under "User-agent: *" ${all}`], "only a star by itself is for all");
  assert.deepEqual(ruled("User-agent: FinderOne\nUser-agent: FinderTwo\nDisallow: /\n\nUser-agent: *\nAllow: /"), [`under "User-agent: FinderOne", "User-agent: FinderTwo" ${all}`]);
  assert.deepEqual(ruled("User-agent: *\nDisallow: /\n\nUser-agent: FinderOne\nAllow: /"), [`under "User-agent: *" ${all}`], "the other one goes by those for all");
  assert.deepEqual(ruled("User-agent: *\nDisallow: /\n\nUser-agent: FinderOne\nUser-agent: FinderTwo\nAllow: /"), [], "all others are shut out on purpose");
  assert.deepEqual(ruled("User-agent: NobodyKnown\nDisallow: /"), [], "whom somebody shuts out for a reason is theirs to say");
  // Only what is listed matters, the longest rule holds, and of two as long the one that lets in.
  for (const [rules, shut] of [
    ["Disallow: /notes", ["/notes/roses"]], ["Disallow: /private", []], ["Disallow:", []], ["Disallow: /notes\nAllow: /notes/roses", []], ["Allow: /notes\nDisallow: /notes", []],
    ["Disallow: /*roses$", ["/notes/roses"]], ["Disallow: /*rose$", []], ["Disallow: /caf%c3%a9", ["/caf%C3%A9"]], ["Disallow: /$", ["/"]], ["Disallow: /notes/r.ses", []], ["Disallow: /\nAllow: /notes/\nAllow: /$", ["/caf%C3%A9"]],
    ["Disallow: /café", ["/caf%C3%A9"]], ["Disallow: /%6eotes", ["/notes/roses"]], ["Disallow: /notes%2Froses", []], ["Disallow: /notes\nAllow: /%6eotes", ["/notes/roses"]], ["Disallow: /$\nAllow: /", ["/"]], ["Disallow: /café\nAllow: /caf%C3%A9", []], ["Disallow: /%zz", []],
  ]) assert.deepEqual(ruled(`User-agent: *\n${rules}`), shut.map((path) => `under "User-agent: *" "${rules.split("\n")[0]}" shuts out ${path}`), rules);
  assert.deepEqual(ruled("User-agent: *\nDisallow: /notes\nDisallow: /caf"), ['under "User-agent: *" "Disallow: /notes" shuts out /notes/roses', 'under "User-agent: *" "Disallow: /caf" shuts out /caf%C3%A9'], "each line that has to go");
  const many = Array.from({ length: 7 }, (_, i) => `/a/${i}`);
  assert.deepEqual(ruled("User-agent: *\nDisallow: /a/", ["/", ...many]), ['under "User-agent: *" "Disallow: /a/" shuts out /a/0, /a/1, /a/2, /a/3, /a/4 and 2 more']);
  assert.deepEqual(ruled("User-agent: *\nDisallow: /", []), [], "with nothing to be found nothing is kept from anybody");
});

test("the list of pages is one line each, also where a title has brackets or lines", () => {
  const told = new Map([["/", seen("/", { title: "Garden\nNotes" })], ["/a", seen("/a", { title: "[Roses](x)", description: "One\ntwo" })]]);
  assert.match(listFor(["/", "/a"], told, { ...at, name: "App" }), /^# Garden Notes\n\n> What stands at \/\n\n## Pages\n\n- \[Garden Notes\]\(https:\/\/garden\.example\/\): What stands at \/\n- \[\\\[Roses\\\]\(x\)\]\(https:\/\/garden\.example\/a\): One two\n/);
  const marked = new Map([["/", seen("/", { title: "Garden <em>Notes</em>", description: "Read [seed labels](https://example.org/labels) `now`, **all** of a_b." })], ["/plant)(", seen("/plant)(")]]);
  const list = listFor(["/", "/plant)("], marked, { ...at, name: "App" });
  assert.match(list, /^# Garden \\<em\\>Notes\\<\/em\\>\n\n> Read \\\[seed labels\\\]\(https:\/\/example\.org\/labels\) \\`now\\`, \\\*\\\*all\\\*\\\* of a\\_b\.\n/);
  assert.match(list, /\]\(https:\/\/garden\.example\/plant%29%28\): /);
  assert.equal(wordsOf([text("a"), { tag: "ul", inside: [text("b"), text("c")] }]), "a b c");
});

test("a first page that is not for everyone is not told of in the list either", () => {
  const told = new Map([["/", seen("/", { title: "Staff rota", description: "Who works when", robots: "noindex" })], ["/a", seen("/a")]]);
  const list = listFor(["/a"], told, { ...at, name: "Garden Notes" });
  assert.match(list, /^# Garden Notes\n\n## Pages\n/);
  assert.ok(!/Staff|works/.test(list));
});

test("a sitemap of somebody else's names a page only where a reader of it finds one", () => {
  const at = { site: "https://garden.example", base: "/" };
  const row = (address, [open, close] = ["", ""]) => `<url><loc>${open}https://garden.example${address}${close}</loc></url>`;
  const text_ = [row("/"), `<!-- ${row("/off")}\n${row("/off-too")} -->`, row("/a", ["\n  ", "\n"]), row("/b", ["<![CDATA[", "]]>"]), row("/c&amp;d"), row("/roses-old")].join("\n");
  assert.deepEqual(unnamedIn(text_, ["/", "/off", "/off-too", "/a", "/b", "/c&d", "/roses"], at), ["/off", "/off-too", "/roses"]);
  assert.deepEqual(unnamedIn("", ["/"], at), ["/"]);
  // A list of other lists names no page, a picture is none, and a name may be written in more than one way.
  assert.deepEqual(unnamedIn("<sitemapindex><sitemap><loc>https://garden.example/</loc></sitemap></sitemapindex>", ["/"], at), ["/"]);
  assert.deepEqual(unnamedIn("<url><image:image><image:loc>https://garden.example/a</image:loc></image:image><loc>https://garden.example/b</loc></url>", ["/a", "/b"], at), ["/a"]);
  assert.deepEqual(unnamedIn("<url><lastmod>2026-01-01</lastmod></url><sitemap><loc>https://garden.example/</loc></sitemap><url><location>https://garden.example/a</location></url>", ["/", "/a"], at), ["/", "/a"]);
  assert.deepEqual(unnamedIn("<url><loc>https://garden.example/caf%c3%a9</loc></url>", ["/café"], at), []);
  const other = ['<sm:urlset xmlns:sm="x"><sm:url>', "<sm:loc>https://garden.example</sm:loc></sm:url>", '<sm:url><sm:loc>https://garden.example/caf&#xe9;</sm:loc></sm:url>', "<sm:url><sm:loc>/c</sm:loc></sm:url></sm:urlset>"].join("\n");
  assert.deepEqual(unnamedIn(other, ["/", "/café", "/c"], at), ["/c"], "half an address is none");
});
