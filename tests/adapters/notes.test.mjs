import assert from "node:assert/strict";
import { test } from "node:test";
import { createNshSite } from "../../skills/nsh-app/scripts/adapters/nsh-site/index.mjs";
import { withValue } from "../../skills/nsh-app/scripts/lib/json-edit.mjs";

const release = (version, body) =>
  `<article id="v${version}" class="release"><header><h2 data-astro-cid-x><a href="#v${version}">nsh v${version}</a></h2><div><time datetime="2026-12-23">2026-12-23</time><a href="https://example.com">GitHub</a></div></header><div class="release__body">${body}</div></article>`;
// The shape of the real page: a search box with a heading of its own, one article a release, a footer.
const PAGE = `<!doctype html><script>const a = "<h2>nsh v9.9.9</h2><script>".length;</script><dialog><h2 class="sr-only">Search documentation</h2></dialog><main>
${release("0.11.0", `<h5 id="a">Upgrading from 0.10</h5>
<table><thead><tr><th>Area</th><th>0.10</th><th>0.11</th></tr></thead><tbody>
<tr><td>TSX</td><td><code>Picker.pickFolder({ limit })</code></td><td><code>&#x3C;NavPage animation="slide"></code></td></tr></tbody></table>
<ul><li><strong>Dialogs</strong> moved to <code>FileDialog</code>
 (<a href="https://example.com/6426">#6426</a>).</li></ul>
<pre class="shiki"><code><span class="line"><span style="user-select: none;">-</span>pick()</span>
<span class="line">  if (a &#x26;&#x26; b) {}</span></code></pre><button>Copy</button>`)}
${release("0.10.0", "<h5>Breaking changes</h5><p>Older &amp; other.</p>")}</main><footer>Terms of use</footer>`;
const site = (answer) => createNshSite({ request: async (url, options) => (typeof answer === "function" ? answer(url, options) : new Response(answer)) });

test("what each release changed is read from the site, code as it stands there", async () => {
  const { ok, value } = await site(PAGE).releases();
  assert.equal(ok, true);
  assert.deepEqual(value.map((item) => item.version), ["0.11.0", "0.10.0"]);
  assert.deepEqual(value[0].text.split("\n").filter(Boolean), [
    "### Upgrading from 0.10",
    "Area | 0.10 | 0.11 |",
    'TSX | `Picker.pickFolder({ limit })` | `<NavPage animation="slide">` |',
    "- Dialogs moved to `FileDialog` (#6426).",
    "```",
    "-pick()",
    "  if (a && b) {}",
    "```",
  ]);
  assert.equal(value[1].text, "### Breaking changes\n\nOlder & other.");
});

test("no page, another page or no network: said so, and nothing made up", async () => {
  assert.deepEqual(await site("<html><body>moved</body></html>").releases(), { ok: false, code: "failed" });
  assert.deepEqual(await site("").releases(), { ok: false, code: "failed" });
  assert.deepEqual(await site(() => new Response("no", { status: 503 })).releases(), { ok: false, code: "failed" });
  assert.deepEqual(await site(() => Promise.reject(new TypeError("fetch failed"))).releases(), { ok: false, code: "offline" });
});

test("the site is told nothing about the user", async () => {
  let asked;
  await site((url, options) => {
    asked = [url, options.method ?? "GET", options.body ?? null, options.headers];
    return new Response(PAGE);
  }).releases();
  assert.deepEqual(asked, ["https://nsh.dev/releases/upgrade/", "GET", null, { "user-agent": "nsh-skills" }]);
});

test("a hostile page costs no time and breaks nothing", async () => {
  const heading = "<h2>nsh v1.2.3</h2>";
  const bad = ["<h2", "<pre>", "<!--", "<script>", "</script", "<svg>", "&#", "&#x110000;", "\n ", "`", "<td>"].flatMap((piece) => [piece, heading + piece.repeat(30_000), piece.repeat(30_000) + heading]);
  for (const text of [...bad, `${heading}<pre>a`, `${heading}&#99999999999;&#0;&unknown;`]) {
    const started = Date.now();
    const { ok, value } = await site(text).releases();
    if (ok) assert.deepEqual(value.map((item) => item.version), ["1.2.3"]);
    assert.ok(Date.now() - started < 1_000, `${text.slice(0, 40)}: ${Date.now() - started} ms`);
  }
  assert.equal((await site(`${heading}&#99999999999;&#0;&unknown;`).releases()).value[0].text, "&#99999999999;&unknown;");
});

test("one value of a JSON text is replaced and the person's layout stays", () => {
  const text = '{\n\t"nsh" :  "^0.10" ,\n  "a": { "nsh": 1, "k": [ { "nsh": "x" }, "}" ] },\n  "d": {"x\\"y": {"rev": "a"}, "ui": { "github": "a/b", "version": "1" }}\n}\n';
  assert.equal(withValue(text, ["nsh"], '"^0.11"'), text.replace('"^0.10"', '"^0.11"'));
  assert.equal(withValue(text, ["a", "nsh"], "2"), text.replace('"nsh": 1', '"nsh": 2'));
  assert.equal(withValue(text, ["d", 'x"y', "rev"], '"b"'), text.replace('"rev": "a"', '"rev": "b"'));
  assert.equal(withValue(text, ["d", "ui"], "null"), text.replace('{ "github": "a/b", "version": "1" }', "null"));
  for (const none of [["missing"], ["nsh", "deeper"], ["a", "k", "nsh"]]) assert.equal(withValue(text, none, "1"), null, none.join("."));
  // The last of two is the one that counts, and a key may be written in another way.
  assert.equal(withValue('{"nsh":1,"nsh":2}', ["nsh"], "3"), '{"nsh":1,"nsh":3}');
  assert.equal(withValue('{"\\u006esh":1}', ["nsh"], "3"), '{"\\u006esh":3}');
  assert.equal(withValue("{}", ["nsh"], "3"), null);
  for (const broken of ["", "{", '{"nsh":1,}', '{"nsh":1} // no']) assert.throws(() => withValue(broken, ["nsh"], "3"), SyntaxError);
});
