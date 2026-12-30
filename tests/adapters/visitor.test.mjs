/**
 * The browser that reads a packaged site, on pages that do what the runtime
 * does and need no toolchain. Skipped where there is no browser.
 */
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync } from "node:fs";
import http from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, describe, it as test } from "node:test";
import { fileURLToPath } from "node:url";
import { createLocalBrowser, startedFor } from "../../skills/nsh-app/scripts/adapters/local-browser/index.mjs";
import { createFakeVisitor, link, LONG, seen, shell, text } from "../fakes/published.mjs";
import { createFakeClock } from "../fakes/world.mjs";

const box = realpathSync(mkdtempSync(path.join(tmpdir(), "nsh visitor ")));
after(() => rmSync(box, { recursive: true, force: true, maxRetries: 5 }));
const said = [];
const log = { write: (topic, words) => said.push(`${topic}: ${words}`) };
const SITE = "https://garden.example";
let count = 0;
const browser = (options = {}) => createLocalBrowser({ workDir: path.join(box, `work ${(count += 1)}`), log, longestMs: 3000, silentMs: 6000, ...options });
const skip = !(await browser().ready()) && "there is no browser on this machine";

/** An app as a script: `show` is given the address, and what it does stands in the page. */
const appOf = (show) => `
  const at = location.pathname, app = document.getElementById("app"), status = document.getElementById("status");
  const add = (html, to = app) => to.insertAdjacentHTML("beforeend", html);
  const head = (html) => add(html, document.head);
  const run = (words) => '<div class="nsh-v"><span class="nsh-run">' + words + "</span></div>";
  const ready = () => { status.hidden = true; };
  (${show})({ at, app, status, add, head, run, ready });`;

/** Visits with an app, and gives back what was told of each address. */
async function visited(show, { first = ["/"], found = () => [], files = {}, ...options } = {}) {
  const told = new Map();
  const asked = [];
  const visitor = browser(options);
  const result = await visitor.visit({
    site: SITE,
    first,
    page: (at) => (at.includes(".") ? null : shell()),
    asset: (name) => (asked.push(name), name === "/start.js" ? appOf(show) : files[name] ?? null),
    found: (at, page) => (told.set(at, page), found(at, page)),
  });
  return { result, told, asked, one: told.get(first[0]) };
}

// Most of the time is spent on waiting, so some of them wait together.
describe("a browser that visits", { concurrency: 4 }, () => {
test("a page is told of as it stands on the site, and not where it was looked at", { skip }, async () => {
  const { result, one } = await visited(({ add, head, run, ready }) => {
    document.title = "Roses";
    document.documentElement.lang = "vi";
    head(`<meta name="description" content="About roses" data-nsh-head><meta property="og:image" content="${location.origin}/a.png" data-nsh-head><link rel="canonical" href="/roses" data-nsh-head><script type="application/ld+json" data-nsh-head>{"url":"${location.origin}/roses"}</script>`);
    add(`<main><h1><span class="nsh-run">Hoa hồng</span></h1>${run('Read <a class="nsh-link" href="/notes/a?x=1">this</a> &lt;b&gt;')}<a href="/b">${run("On")}</a><img src="/a.png" alt="A rose"><div>${run(`share ${encodeURIComponent(location.origin)}`)}</div></main>`);
    ready();
  }, { files: { "/a.png": "x" } });
  assert.deepEqual(result, { ok: true });
  assert.deepEqual({ ...one, body: null }, {
    state: "still", error: null, at: "/", title: "Roses", lang: "vi", unanswered: [], cut: false, body: null,
    head: [{ tag: "meta", name: "description", content: "About roses" }, { tag: "meta", property: "og:image", content: `${SITE}/a.png` }, { tag: "link", rel: "canonical", href: `${SITE}/roses` }, { tag: "script", text: `{"url":"${SITE}/roses"}` }],
  });
  const paragraph = (...inside) => ({ tag: "p", inside });
  assert.deepEqual(one.body, [{ tag: "main", inside: [
    { tag: "h1", inside: [{ text: "Hoa hồng" }] },
    paragraph({ text: "Read " }, { tag: "a", href: `${SITE}/notes/a?x=1`, inside: [{ text: "this" }] }, { text: " <b>" }),
    { tag: "a", href: `${SITE}/b`, inside: [paragraph({ text: "On" })] },
    { image: `${SITE}/a.png`, alt: "A rose" },
    paragraph({ text: "share https%3A%2F%2Fgarden.example" }),
  ] }]);
});

test("what is hidden, covered, typed or only drawn is not told", { skip }, async () => {
  const { one } = await visited(({ add, run, ready }) => {
    const full = 'style="position:absolute;inset:0"';
    add(`<div class="nsh-screen" ${full}>${run("covered")}</div><div class="nsh-screen nsh-hidden" ${full}>${run("hidden page")}</div><div class="nsh-screen" ${full}>
      ${run("shown")}<div class="nsh-live">${run("spoken")}</div><div aria-hidden="true">${run("decoration")}</div><div style="display:none">${run("none")}</div><div style="visibility:hidden">${run("invisible")}</div>
      <div class="nsh-asleep">${run("asleep")}</div><input value="typed by somebody"><textarea>typed as well</textarea><div class="nsh-inert"><span class="nsh-run">•</span></div><div class="nsh-inert"><span class="nsh-run">on a picture</span></div>
      <div style="height:0;overflow:hidden">${run("folded")}</div><div style="height:0;overflow:hidden;border:2px solid">${run("folded in a frame")}</div><div style="width:0;overflow-x:clip">${run("pushed aside")}</div><div style="height:0">${run("on no ground of its own")}</div><div style="display:contents;overflow:hidden">${run("without a box")}</div></div>`);
    ready();
  });
  assert.deepEqual(one.body, [text("shown"), text("on a picture"), text("on no ground of its own"), text("without a box")]);
});

test("words are told also where the app has made its parts by itself, and what is hidden within a line is not", { skip }, async () => {
  const { one } = await visited(({ add, ready }) => {
    add(`<style>.nsh-run { display: block; }</style><h2><span class="nsh-run">As the runtime lays it out</span></h2><h1>Plain heading</h1><p>Plain <b>words</b> with <a href="/next">a link<span style="display:none"> of old</span></a>.</p>
      <div class="nsh-v"><span class="nsh-run">seen</span><span class="nsh-run" style="display:none"> secret</span><span class="nsh-run"> and <span aria-hidden="true">decoration</span>more</span></div>
      <div>loose words<h2>Inside</h2><img src="/a.png" alt="A rose"></div><svg><title>drawn</title><text>axis</text></svg><template>kept back</template>`);
    ready();
  });
  assert.deepEqual(one.body, [
    { tag: "h2", inside: [{ text: "As the runtime lays it out" }] },
    { tag: "h1", inside: [{ text: "Plain heading" }] },
    { tag: "p", inside: [{ text: "Plain " }, { text: "words" }, { text: " with " }, { tag: "a", href: `${SITE}/next`, inside: [{ text: "a link" }] }, { text: "." }] },
    { tag: "p", inside: [{ text: "seen" }, { text: " and " }, { text: "more" }] },
    { tag: "p", inside: [{ text: "loose words" }, { tag: "h2", inside: [{ text: "Inside" }] }, { image: `${SITE}/a.png`, alt: "A rose" }] },
  ]);
});

test("what has not come when the time is up is told as not having come", { skip }, async () => {
  const never = http.createServer(() => {});
  await new Promise((resolve) => never.listen(0, "127.0.0.1", resolve));
  try {
    const { one } = await visited(`({ add, run, ready }) => { add(run("Waiting for the plants")); ready(); fetch("http://127.0.0.1:${never.address().port}/plants").catch(() => {}); }`, { longestMs: 1200 });
    assert.deepEqual([one.state, one.unanswered.map((address) => new URL(address).pathname)], ["moving", ["/plants"]]);
  } finally {
    never.close();
    never.closeAllConnections?.();
  }
});

test("an app that is slow to know what to show is waited for", { skip }, async () => {
  const slow = http.createServer((_, response) => setTimeout(() => response.writeHead(200, { "access-control-allow-origin": "*" }).end("late words"), 900));
  await new Promise((resolve) => slow.listen(0, "127.0.0.1", resolve));
  try {
    const { one } = await visited(`async ({ add, run, ready }) => {
      add(run("waiting")); ready();
      const words = await (await fetch("http://127.0.0.1:${slow.address().port}/")).text();
      app.textContent = ""; add(run(words)); setTimeout(() => add(run("and more")), 200);
    }`);
    assert.deepEqual([one.state, one.body, one.unanswered], ["still", [text("late words"), text("and more")], []]);
  } finally {
    slow.close();
    slow.closeAllConnections?.();
  }
});

test("words that are still on their way are waited for, and told where they never come", { skip }, async () => {
  const slow = http.createServer(({ url }, response) => {
    response.writeHead(200, { "access-control-allow-origin": "*" }).write('{"words":');
    if (url === "/late") setTimeout(() => response.end('"late words"}'), 900);
  });
  await new Promise((resolve) => slow.listen(0, "127.0.0.1", resolve));
  try {
    const { told } = await visited(`async ({ at, add, run, ready }) => {
      add(run("waiting")); ready();
      const answer = await fetch("http://127.0.0.1:${slow.address().port}" + at);
      const { words } = await (at === "/late" ? answer.clone() : answer).json();
      app.textContent = ""; add(run(words));
    }`, { first: ["/late", "/never"], longestMs: 2000 });
    assert.deepEqual([...told].map(([, { state, body, unanswered }]) => [state, body, unanswered.map((address) => new URL(address).pathname)]), [["still", [text("late words")], []], ["moving", [text("waiting")], ["/never"]]]);
  } finally {
    slow.close();
    slow.closeAllConnections?.();
  }
});

test("words that come piece by piece are waited for, however they are read", { skip }, async () => {
  const slow = http.createServer((_, response) => {
    response.writeHead(200, { "access-control-allow-origin": "*" }).flushHeaders();
    for (const [at, word] of ["one ", "two ", "three"].entries()) setTimeout(() => response.write(word), 700 * (at + 1));
    setTimeout(() => response.end(), 2200);
  });
  await new Promise((resolve) => slow.listen(0, "127.0.0.1", resolve));
  try {
    const ways = ["/reader", "/words", "/turn", "/values", "/halves", "/into", "/own"];
    const { told } = await visited(`async ({ at, app, add, run, ready }) => {
      add(run("waiting")); ready();
      const { body } = await fetch("http://127.0.0.1:${slow.address().port}/");
      const text = new TextDecoder();
      let all = "";
      if (at === "/reader") for (let reader = body.getReader(), next; !(next = await reader.read()).done; ) all += text.decode(next.value);
      if (at === "/words") for (let reader = body.pipeThrough(new TextDecoderStream()).getReader(), next; !(next = await reader.read()).done; ) all += next.value;
      if (at === "/turn") for await (const part of body) all += text.decode(part);
      if (at === "/values") for await (const part of body.values({ preventCancel: true })) all += text.decode(part);
      if (at === "/halves") {
        const [kept, shown] = body.tee();
        new Response(kept).text();
        for await (const part of shown) all += text.decode(part);
      }
      if (at === "/into") await body.pipeTo(new WritableStream({ write: (part) => void (all += text.decode(part)) }));
      if (at === "/own") {
        // One that comes from no server is the app's own business, and one that is left early is closed as ever.
        body.cancel();
        let closed = "open";
        const mine = new ReadableStream({ pull: (to) => to.enqueue("mine "), cancel: () => void (closed = "closed") });
        for await (const part of mine) { all += part; break; }
        all += closed;
        new ReadableStream({}).getReader().read();
      }
      app.textContent = ""; add(run(all));
    }`, { first: ways, longestMs: 6000, silentMs: 12_000 });
    for (const at of ways) assert.deepEqual([at, told.get(at).state, told.get(at).body, told.get(at).unanswered], [at, "still", [text(at === "/own" ? "mine closed" : "one two three")], []]);
  } finally {
    slow.close();
    slow.closeAllConnections?.();
  }
});

test("the older way of asking a server is waited for as well", { skip }, async () => {
  const slow = http.createServer(({ url }, response) => setTimeout(() => response.writeHead(url === "/gone" ? 404 : 200, { "access-control-allow-origin": "*" }).end("late words"), 900));
  await new Promise((resolve) => slow.listen(0, "127.0.0.1", resolve));
  try {
    const ways = ["/late", "/gone", "/left", "/never"];
    const { told } = await visited(`({ at, app, add, run, ready }) => {
      add(run("waiting")); ready();
      const asked = new XMLHttpRequest();
      asked.open("GET", at === "/never" ? "http://127.0.0.1:1/never" : "http://127.0.0.1:${slow.address().port}" + at);
      asked.onload = () => { app.textContent = ""; add(run(asked.status + " " + asked.responseText)); };
      asked.send();
      if (at === "/left") {
        asked.abort();
        const now = new XMLHttpRequest();
        now.open("GET", "/words.txt", false);
        now.send();
        try { now.send(); } catch { add(run(now.responseText)); }
      }
    }`, { first: ways, files: { "/words.txt": "at once" } });
    const paths = ({ unanswered }) => unanswered.map((address) => new URL(address).pathname);
    assert.deepEqual(ways.map((at) => [told.get(at).state, told.get(at).body, paths(told.get(at))]), [["still", [text("200 late words")], []], ["still", [text("404 late words")], ["/gone"]], ["still", [text("waiting"), text("at once")], []], ["still", [text("waiting")], ["/never"]]]);
  } finally {
    slow.close();
    slow.closeAllConnections?.();
  }
});

test("one that asks a second time is waited for a second time", { skip }, async () => {
  const slow = http.createServer(({ url }, response) => setTimeout(() => response.writeHead(url === "/gone" ? 404 : 200, { "access-control-allow-origin": "*" }).end(url), url === "/first" ? 50 : 900));
  await new Promise((resolve) => slow.listen(0, "127.0.0.1", resolve));
  try {
    const ways = ["/load", "/loadend", "/gone", "/idle", "/instead", "/begun", "/heard", "/opened", "/timed", "/twice", "/bad", "/busy", "/ready", "/next", "/odd"];
    const { told } = await visited(`({ at, app, add, run, ready }) => {
      add(run("waiting")); ready();
      const from = "http://127.0.0.1:${slow.address().port}";
      const asked = new XMLHttpRequest();
      const again = () => {
        if (asked.responseURL.endsWith("/first")) { asked.open("GET", from + (at === "/gone" ? at : "/second")); return at === "/idle" ? undefined : asked.send(); }
        app.textContent = ""; add(run(asked.status + " " + asked.responseText));
      };
      asked[at === "/loadend" ? "onloadend" : "onload"] = again;
      if (at === "/begun") { asked.addEventListener("loadstart", () => asked.abort()); asked.open("GET", from + "/second"); return asked.send(); }
      if (at === "/busy" || at === "/next") {
        asked.onload = () => { for (const end = performance.now() + 450; performance.now() < end; ); if (at === "/next") asked.open("GET", from + "/second"); setTimeout(() => { app.textContent = ""; add(run("made of it")); }, 120); };
      }
      if (at === "/ready") setInterval(() => new XMLHttpRequest().open("GET", from + "/first"), 100);
      if (at === "/heard") { asked.onload = () => asked.abort(); }
      if (at === "/opened") { asked.onreadystatechange = () => asked.readyState === 1 && asked.send(); return asked.open("GET", from + "/second"); }
      if (at === "/timed") { asked.timeout = 100; asked.ontimeout = () => { asked.timeout = 0; asked.open("GET", from + "/second?again"); asked.send(); }; asked.open("GET", from + "/second"); return asked.send(); }
      asked.open("GET", from + (at === "/instead" ? "/gone" : "/first"));
      asked.send();
      if (at === "/twice") try { asked.send(); } catch {}
      if (at === "/odd") { asked.onload = again; for (const odd of [Object.create(null), Symbol("route")]) try { asked.open("GET", odd); add(run("taken")); } catch {} }
      if (at === "/bad") try { asked.open("GET", "http://["); } catch {}
      if (at === "/instead") { asked.open("GET", from + "/second"); asked.send(); }
    }`, { first: ways });
    const paths = ({ unanswered }) => unanswered.map((address) => new URL(address).pathname);
    assert.deepEqual(ways.map((at) => [at, told.get(at).state, told.get(at).body, paths(told.get(at))]), [
      ["/load", "still", [text("200 /second")], []],
      ["/loadend", "still", [text("200 /second")], []],
      ["/gone", "still", [text("404 /gone")], ["/gone"]],
      ["/idle", "still", [text("waiting")], []],
      ["/instead", "still", [text("200 /second")], []],
      ["/begun", "still", [text("waiting")], []],
      ["/heard", "still", [text("waiting")], []],
      ["/opened", "still", [text("200 /second")], []],
      ["/timed", "still", [text("200 /second?again")], ["/second"]],
      ["/twice", "still", [text("200 /second")], []],
      ["/bad", "still", [text("200 /second")], []],
      ["/busy", "still", [text("made of it")], []],
      ["/ready", "still", [text("200 /second")], []],
      ["/next", "still", [text("made of it")], []],
      ["/odd", "still", [text("200 /second")], []],
    ]);
  } finally {
    slow.close();
    slow.closeAllConnections?.();
  }
});

test("what the page asked for in vain is told, and is not answered with a page", { skip }, async () => {
  const { one, asked } = await visited(async ({ add, run, ready }) => {
    ready();
    const answer = await fetch("/api/items");
    add(run(`${answer.status} ${await answer.text()}`));
    await fetch("http://127.0.0.1:1/").catch(() => {});
  });
  assert.deepEqual([one.body, one.unanswered], [[text("404 ")], [`${SITE}/api/items`, "http://127.0.0.1:1/"]]);
  assert.ok(asked.includes("/api/items"));
});

test("what never comes to rest is taken as it is, and does not hold the others up for ever", { skip }, async () => {
  const { one, told } = await visited(({ at, add, run, ready }) => {
    add(run("words"));
    ready();
    if (at === "/") setInterval(() => add('<i class="x"></i>'), 50);
    // Something that turns, as while waiting, changes no word.
    if (at === "/b") app.animate([{ opacity: 0.5 }, { opacity: 1 }], { duration: 300, iterations: Infinity });
  }, { first: ["/", "/b"] });
  assert.deepEqual([one.state, one.body, told.get("/b").state], ["moving", [text("words")], "still"]);
});

test("an app that does not start is asked twice, and what it said is told", { skip }, async () => {
  const { told, asked } = await visited(({ at, status, add, run, ready }) => {
    fetch(`/seen${at}`);
    if (at === "/failed") return void ((status.className = "failed"), (status.textContent = "This app could not start. boom"));
    if (at === "/thrown") throw new Error("no such thing");
    add(run("fine"));
    ready();
  }, { first: ["/failed", "/thrown", "/fine"], longestMs: 1200 });
  assert.deepEqual([...told].map(([at, { state, error, body }]) => [at, state, /boom|no such thing/.exec(error)?.[0] ?? null, body.length]), [["/fine", "still", null, 1], ["/failed", "failed", "boom", 0], ["/thrown", "not_started", "no such thing", 0]]);
  assert.deepEqual(["/seen/failed", "/seen/thrown", "/seen/fine"].map((name) => asked.filter((item) => item === name).length), [2, 2, 1]);
});

test("a page that says nothing is given up, and the others are read all the same", { skip }, async () => {
  const { result, told } = await visited(({ at, add, run, ready }) => {
    if (at === "/stuck") for (;;);
    add(run(at));
    ready();
  }, { first: ["/a", "/stuck", "/b"], silentMs: 4000 });
  assert.deepEqual([result, told.get("/stuck").state, told.get("/a").body, told.get("/b").body], [{ ok: true }, "lost", [text("/a")], [text("/b")]]);
});

test("every address is opened as by somebody who was never there", { skip }, async () => {
  const { told } = await visited(async ({ add, run, ready }) => {
    const open = () => new Promise((resolve) => {
      const asked = indexedDB.open("app");
      asked.onupgradeneeded = () => asked.result.createObjectStore("been");
      asked.onsuccess = () => resolve(asked.result);
    });
    const store = (await open()).transaction("been", "readwrite").objectStore("been");
    const before = await new Promise((resolve) => (store.get("x").onsuccess = ({ target }) => resolve(target.result)));
    store.put(1, "x");
    add(run(`${localStorage.been ?? "first time"} ${sessionStorage.been ?? "first time"} ${before ?? "first time"}`));
    localStorage.been = sessionStorage.been = "again";
    const worker = await navigator.serviceWorker.register("/worker.js").then(() => "a worker", () => "no worker");
    add(run(`${document.cookie || "first time"} ${worker}`));
    add(run((await caches.match("/kept")) ? "again" : "first time"));
    await (await caches.open("app")).put("/kept", new Response("x"));
    document.cookie = "variant=B; path=/";
    ready();
  }, { first: ["/a", "/b", "/c"], files: { "/worker.js": "" } });
  assert.equal(told.size, 3);
  for (const [at, { body }] of told) assert.deepEqual(body, [text("first time first time first time"), text("first time no worker"), text("first time")], at);
});

test("an app that moves on by itself is told of where it was asked for, with where it went", { skip }, async () => {
  const { told } = await visited(({ at, add, run, ready }) => {
    if (at === "/old") return void location.replace("/new");
    if (at === "/alias") history.replaceState(null, "", "/home?x=1");
    add(run(at));
    ready();
  }, { first: ["/old", "/alias"] });
  assert.deepEqual([...told].map(([at, page]) => [at, page.at, page.body]), [["/old", "/new", [text("/new")]], ["/alias", "/home?x=1", [text("/alias")]]]);
});

test("many addresses that are found on the way are each read once", { skip }, async () => {
  const all = Array.from({ length: 40 }, (_, at) => `/n/${at}`);
  const { told, asked } = await visited(({ at, add, run, ready }) => {
    fetch(`/seen${at}`);
    add(run(at));
    ready();
  }, { found: () => all });
  assert.deepEqual([...told.keys()].sort(), ["/", ...all].sort());
  for (const [at, { body }] of told) assert.deepEqual(body, [text(at)]);
  assert.equal(asked.filter((name) => name.startsWith("/seen")).length, 41);
});

test("a list is read to its end, and one without an end is told to be cut", { skip }, async () => {
  const { told } = await visited(({ at, add, run, ready }) => {
    const high = at === "/long" ? 40_000 : 9_000;
    add(`<div style="position:absolute;inset:0;overflow-y:auto">${run("rows")}<div style="height:${high}px"></div></div><div style="height:100px;overflow-y:auto"><div style="height:5000px"></div></div>`);
    ready();
  }, { first: ["/short", "/long"] });
  assert.deepEqual([told.get("/short").cut, told.get("/long").cut], [false, true]);
});

test("nobody else can use the server while it is there, and nothing is left afterwards", { skip }, async () => {
  let answers = null;
  const workDir = path.join(box, "alone");
  const visitor = createLocalBrowser({ workDir, log, longestMs: 3000, silentMs: 6000 });
  const ask = (port, headers, name = "/start.js") => new Promise((resolve) => http.get({ host: "127.0.0.1", port, path: name, headers }, (response) => (response.resume(), resolve(response.statusCode))));
  await visitor.visit({
    site: SITE,
    first: ["/"],
    page: () => shell(),
    asset: (name) => {
      const port = Number(/^\/port-(\d+)$/.exec(name)?.[1]);
      if (port) answers = Promise.all([ask(port, { host: "evil.example" }), ask(port, { host: `127.0.0.1:${port}` }), ask(port, { host: `127.0.0.1:${port}` }, "/told"), port]);
      return name === "/start.js" ? appOf(async ({ add, run, ready }) => (await fetch(`/port-${location.port}`), await new Promise((go) => setTimeout(go, 300)), add(run("x")), ready())) : null;
    },
    found: () => [],
  });
  const [foreign, own, guessed, port] = await answers;
  assert.deepEqual([foreign, own, guessed], [403, 200, 404]);
  await assert.rejects(new Promise((resolve, reject) => http.get({ host: "127.0.0.1", port, path: "/" }, resolve).on("error", reject)));
  assert.deepEqual(readdirSync(workDir), []);
});

test("the browser of a job that was killed is ended by the next one, and nobody else's is touched", { skip: skip || process.platform === "win32" }, async () => {
  const workDir = path.join(box, "killed");
  const module = fileURLToPath(new URL("../../skills/nsh-app/scripts/adapters/local-browser/index.mjs", import.meta.url));
  const script = `const { createLocalBrowser } = await import(${JSON.stringify(module)});
    await createLocalBrowser({ workDir: ${JSON.stringify(workDir)}, log: { write() {} } }).visit({ site: "${SITE}", first: ["/"], page: () => (console.log("open"), ${JSON.stringify(shell())}), asset: () => null, found: () => [] });`;
  const child = spawn(process.execPath, ["--input-type=module", "-e", script], { stdio: ["ignore", "pipe", "inherit"] });
  await new Promise((resolve) => child.stdout.once("data", resolve));
  child.kill("SIGKILL");
  await new Promise((resolve) => child.once("exit", resolve));
  const browsers = () => spawnSync("ps", ["-A", "-ww", "-o", "command="], { encoding: "utf8" }).stdout.split("\n").filter((line) => line.includes(`--user-data-dir=${workDir}`)).length;
  assert.ok(browsers() > 0, "it goes on by itself");
  const theirs = path.join(workDir, `visit-${process.pid}-00000000-0000-0000-0000-000000000000`);
  mkdirSync(theirs);
  mkdirSync(path.join(workDir, "job-of-another-kind"));
  const { told } = await (async () => {
    const seen_ = new Map();
    await createLocalBrowser({ workDir, log, longestMs: 3000 }).visit({ site: SITE, first: ["/"], page: () => shell(), asset: (name) => (name === "/start.js" ? appOf(({ add, run, ready }) => (add(run("x")), ready())) : null), found: (at, page) => (seen_.set(at, page), []) });
    return { told: seen_ };
  })();
  assert.equal(told.get("/").state, "still");
  for (let i = 0; i < 150 && browsers() > 0; i += 1) await new Promise((resolve) => setTimeout(resolve, 100));
  assert.equal(browsers(), 0);
  assert.deepEqual(readdirSync(workDir).sort(), ["job-of-another-kind", path.basename(theirs)]);
});

test("a run that cannot see what runs on the machine leaves what an earlier one left", { skip: process.platform === "win32" }, async () => {
  const workDir = path.join(box, "blind");
  const left = path.join(workDir, "visit-999999999-00000000-0000-0000-0000-000000000000");
  mkdirSync(left, { recursive: true });
  const run = (platform) => createLocalBrowser({ workDir, log, platform, env: { CHROME_PATH: "/bin/ls" } }).visit({ site: SITE, first: ["/"], page: () => shell(), asset: () => null, found: () => [] });
  // There is no such program to ask here.
  await run("win32");
  assert.deepEqual(readdirSync(workDir), [path.basename(left)]);
  await run(process.platform);
  assert.deepEqual(readdirSync(workDir), []);
});

test("of all that runs on a machine only a browser that was started for that very profile is meant", () => {
  const [mine, other] = ["/state/work/visit-7-0000", "/state/work/visit-8-0000"];
  const flags = /const BARE = (\[.*?\]);/.exec(readFileSync(new URL("../../skills/nsh-app/scripts/adapters/local-browser/index.mjs", import.meta.url), "utf8"))[1];
  const bare = JSON.parse(flags).join(" ");
  const lines = [
    `  101 /Applications/Google Chrome.app/Contents/MacOS/Google Chrome ${bare} --user-data-dir=${mine} http://127.0.0.1:5/`,
    `  102 /opt/google/chrome/chrome ${bare} --no-sandbox --user-data-dir=${mine} http://127.0.0.1:5/`,
    `  103 /opt/google/chrome/chrome ${bare} --user-data-dir=${other} http://127.0.0.1:5/`,
    `  104 /opt/google/chrome/chrome ${bare} --user-data-dir=${mine}1 http://127.0.0.1:5/`,
    `  105 grep -- --user-data-dir=${mine}`,
    `  106 /opt/google/chrome/chrome --user-data-dir=${mine}`,
    `  107 /opt/google/chrome/chrome --type=renderer ${bare} --user-data-dir=${mine} x`,
    `108 "C:\\Program Files\\Google\\Chrome\\chrome.exe" ${bare} "--user-data-dir=C:\\Users\\A B\\visit-9-0000" http://127.0.0.1:5/`,
    "",
  ].join("\r\n");
  assert.deepEqual(startedFor([mine], lines), [101, 102]);
  assert.deepEqual(startedFor(["C:\\Users\\A B\\visit-9-0000"], lines), [108]);
  assert.deepEqual(startedFor([], lines), []);
});

test("a machine without a browser, and a browser that does not run, are told apart", async () => {
  const request = { site: SITE, first: ["/", "/a"], page: () => shell(), asset: () => null, found: () => [] };
  const none = createLocalBrowser({ workDir: box, log, env: { HOME: box, PATH: "" }, platform: "win32" });
  assert.deepEqual([await none.ready(), await none.visit(request)], [false, { ok: false, code: "no_browser" }]);
  const broken = createLocalBrowser({ workDir: path.join(box, "broken"), log, env: { CHROME_PATH: "/bin/ls" } });
  assert.deepEqual([await broken.ready(), await broken.visit(request)], [true, { ok: false, code: "browser_failed" }]);
  assert.ok(!existsSync(path.join(box, "broken")) || readdirSync(path.join(box, "broken")).length === 0);
});

test("the visitor that stands in for a browser answers as it does", { skip }, async () => {
  const shown = { "/": [link("/a"), link("/a?x=1")], "/a": [] };
  const app = ({ at, add, run, ready }) => {
    document.title = `About ${at}`;
    const links = { "/": ["/a", "/a?x=1"] }[at] ?? [];
    add(`<main><h1><span class="nsh-run">About ${at}</span></h1>${run("Plant tomatoes outside two weeks after the last frost, when the soil has been at 16 degrees or more for some days in a row.")}${links.map((href) => `<a href="${href}"><span class="nsh-run">read on</span></a>`).join("")}</main>`);
    ready();
  };
  const pages = Object.fromEntries(Object.entries(shown).map(([at, links]) => [at, seen(at, { description: null, body: [{ tag: "main", inside: [{ tag: "h1", inside: [{ text: `About ${at}` }] }, text(LONG), ...links] }] })]));
  const outcomes = [];
  for (const visitor of [browser(), createFakeVisitor(createFakeClock(), pages)]) {
    const told = [];
    const visit = (found) => visitor.visit({ site: SITE, first: ["/"], page: (at) => (at.includes(".") ? null : shell()), asset: (name) => (name === "/start.js" ? appOf(app) : null), found: (at, page) => found(at, page) });
    const whole = await visit((at, page) => {
      const inSite = (node) => (node.href ? { ...node, href: new URL(node.href, SITE).href } : node.inside ? { ...node, inside: node.inside.map(inSite) } : node);
      told.push([at, { ...page, body: page.body.map(inSite) }]);
      return at === "/" ? ["/a", "/"] : ["/a"];
    });
    outcomes.push({ ready: await visitor.ready(), whole, told, stopped: await visit(() => null) });
  }
  assert.deepEqual(outcomes[0], outcomes[1]);
  assert.deepEqual([outcomes[0].told.length, outcomes[0].stopped], [2, { ok: false, code: "stopped" }]);
});
});
