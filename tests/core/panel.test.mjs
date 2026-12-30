import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import nodeModule from "node:module";
import { test } from "node:test";

// The code an agent copies out of the page is run here as it stands there.
const page = readFileSync(new URL("../../skills/nsh-app/references/add-ons/performance.md", import.meta.url), "utf8");
const [, typed] = /```ts\n([\s\S]*?)```/.exec(page);
const strip = nodeModule.stripTypeScriptTypes;
const skip = strip && AbortSignal.any ? false : "this Node cannot run TypeScript";

/** Time that only passes when everybody waits for it. Every timer comes `late` by that much, as on a busy machine. */
function clock(late = 0) {
  const timers = new Map();
  let now = 0;
  let last = 0;
  const settle = async () => {
    for (let turn = 0; turn < 8; turn += 1) await new Promise(setImmediate);
  };
  return {
    performance: { now: () => now },
    setTimeout: (run, ms) => (timers.set((last += 1), { at: now + Math.max(0, ms), run }), last),
    clearTimeout: (id) => void timers.delete(id),
    get waiting() {
      return timers.size;
    },
    async over(promise) {
      let done = false;
      promise.then(() => (done = true), () => (done = true));
      for (let step = 0; step < 5000; step += 1) {
        await settle();
        if (done) return promise;
        const [id, next] = [...timers].sort(([, a], [, b]) => a.at - b.at)[0] ?? assert.fail("it waits for nothing");
        timers.delete(id);
        now = Math.max(now, next.at + late);
        next.run();
      }
      assert.fail("it does not come to an end");
    },
  };
}

const BIG = 360_000;
const bytesOf = async (answer) => (await (await answer).arrayBuffer()).byteLength;

/** One app that runs: `load` is its start, and a second one what a hot reload does to it. */
function app({ development = true, late = 0, answer = () => new Response(new Uint8Array(BIG)) } = {}) {
  const time = clock(late);
  const sent = [];
  const world = {
    fetch: async (input, init) => {
      sent.push({ input, init });
      const signal = init?.signal;
      return Promise.race([answer(input, init, time), new Promise((_, reject) => signal?.addEventListener("abort", () => reject(signal.reason)))]);
    },
  };
  const real = world.fetch;
  const source = strip(typed).replace(/^import .*$/m, "").replace(/^export (?=const|function)/gm, "");
  const names = ["requests", "countAgain", "watchRequests", "setLink", "emulateNetwork"];
  const load = () => {
    const part = new Function("appInfo", "performance", "setTimeout", "clearTimeout", "globalThis", `${source}\nreturn { ${names.join(", ")} };`)(() => ({ development }), time.performance, time.setTimeout, time.clearTimeout, world);
    part.emulateNetwork();
    return part;
  };
  return { world, real, sent, time, load };
}
const at = (time, ms, run) => time.setTimeout(run, ms);
/** What the panel shows at these moments, beginning with the first request. */
const look = (time, part, moments) => moments.map((ms) => new Promise((resolve) => at(time, ms, () => resolve(part.requests().waiting))));
const OFFLINE = { name: "TypeError", message: /^Network request failed:/ };
const URL_ = "https://api.example.com/items";

test("an app that people get is left alone, and so is one whose panel is off", { skip }, async () => {
  const released = app({ development: false });
  released.load().watchRequests(true);
  assert.equal(released.world.fetch, released.real);
  const body = new Response("x");
  const off = app({ answer: () => body });
  const part = off.load();
  part.setLink("offline");
  const init = { method: "POST", body: "a" };
  assert.equal(await off.world.fetch(URL_, init), body, "the very answer, not a copy");
  assert.equal(off.sent[0].init, init);
  assert.deepEqual(part.requests(), { sent: 0, waiting: 0, failed: 0, slowest: 0 });
});

test("a hot reload does not hold a request back twice", { skip }, async () => {
  const { world, sent, time, load } = app({ answer: () => new Response(null, { status: 204 }) });
  // The reload comes while the panel is on and the connection is slow.
  let part;
  for (let turn = 0; turn < 3; turn += 1) {
    part = load();
    part.watchRequests(true);
    part.setLink("slow-3g");
  }
  assert.equal((await time.over(world.fetch(URL_))).status, 204);
  assert.equal(time.performance.now(), 2000);
  assert.equal(sent.length, 1);
});

test("whoever took hold of fetch at the start follows the panel after a hot reload too", { skip }, async () => {
  const { world, load } = app({ answer: () => new Response("x") });
  const before = load();
  const library = world.fetch;
  before.watchRequests(true);
  before.setLink("offline");
  await assert.rejects(library(URL_), OFFLINE);
  const after = load();
  after.watchRequests(true);
  assert.equal(await (await library(URL_)).text(), "x");
  assert.equal(after.requests().sent, 1);
  after.setLink("offline");
  await assert.rejects(library(URL_), OFFLINE);
});

test("what the app carries itself is read without a connection", { skip }, async () => {
  const { world, sent, load } = app({ answer: () => new Response("x") });
  const part = load();
  part.watchRequests(true);
  part.setLink("offline");
  for (const url of ["asset:/words.json", "data:text/plain,x", "blob:x", new URL("asset:/a")]) assert.equal(await (await world.fetch(url)).text(), "x");
  assert.equal(sent.length, 4);
  for (const input of [new URL(URL_), new Request(URL_), "/items", "items"]) await assert.rejects(world.fetch(input), OFFLINE, String(input));
  assert.equal(sent.length, 4);
});

test("three downloads at once share one line", { skip }, async () => {
  const { world, time, load } = app();
  const part = load();
  part.watchRequests(true);
  part.setLink("slow-4g");
  const got = await time.over(Promise.all([1, 2, 3].map(() => bytesOf(world.fetch(URL_)))));
  assert.deepEqual(got, [BIG, BIG, BIG]);
  // 562.5 ms, and then 1,080,000 bytes at 180,000 a second.
  const { slowest, ...rest } = part.requests();
  for (const ms of [time.performance.now(), slowest]) assert.ok(Math.abs(ms - 6562.5) < 1, String(ms));
  assert.deepEqual(rest, { sent: 3, waiting: 0, failed: 0 });
});

test("timers that come late do not slow the line down any further", { skip }, async () => {
  const { world, time, load } = app({ late: 40 });
  const part = load();
  part.watchRequests(true);
  part.setLink("slow-4g");
  await time.over(bytesOf(world.fetch(URL_)));
  // 72 pieces of 28 ms each, with 40 ms on top of every single one, would take 4.9 seconds.
  assert.ok(time.performance.now() >= 2562 && time.performance.now() < 2700, String(time.performance.now()));
});

test("the app sees a download come in bit by bit, though the system hands it over at once", { skip }, async () => {
  const { world, time, load } = app();
  const part = load();
  part.watchRequests(true);
  part.setLink("slow-3g");
  const seen = [];
  const read = async () => {
    for await (const piece of (await world.fetch(URL_)).body) seen.push([time.performance.now(), piece.length]);
  };
  await time.over(read());
  assert.equal(seen.reduce((sum, [, length]) => sum + length, 0), BIG);
  assert.ok(seen.length >= 36 && seen[0][0] < 2300 && Math.abs(seen.at(-1)[0] - 9200) < 2, JSON.stringify([seen.length, seen[0], seen.at(-1)]));
});

test("what is sent takes its time too, however it is handed over", { skip }, async () => {
  const form = new FormData();
  form.append("photo", new Blob([new Uint8Array(84_375)]), "a.jpg");
  const ways = [[URL_, { method: "POST", body: "x".repeat(84_375) }], [URL_, { method: "POST", body: new Uint8Array(84_375) }], [URL_, { method: "POST", body: form }]];
  for (const [input, init] of ways) {
    const { world, sent, time, load } = app({ answer: () => new Response(null, { status: 201 }) });
    const part = load();
    part.watchRequests(true);
    part.setLink("slow-4g");
    await time.over(world.fetch(input, init));
    assert.ok(time.performance.now() >= 1562 && time.performance.now() < 1580, String(time.performance.now()));
    assert.equal(sent.length, 1);
  }
});

test("a body that nobody can measure goes out untouched, and without waiting for its end", { skip }, async () => {
  const endless = () => new ReadableStream({ start: (out) => out.enqueue(new Uint8Array(10)) });
  const init = { method: "POST", duplex: "half" };
  for (const make of [() => [new Request(URL_, { ...init, body: endless() })], () => [URL_, { ...init, body: endless() }]]) {
    const { world, sent, time, load } = app({ answer: () => new Response(null, { status: 201 }) });
    const part = load();
    part.watchRequests(true);
    part.setLink("slow-4g");
    const [input, given] = make();
    assert.equal((await time.over(world.fetch(input, given))).status, 201);
    assert.equal(time.performance.now(), 562.5);
    const body = given?.body ?? input.body;
    assert.deepEqual([sent.length, body.locked, input.bodyUsed ?? false], [1, false, false]);
  }
});

test("a request that is given up before it leaves is never sent, and is no failure", { skip }, async () => {
  for (const signalled of [(signal) => [URL_, { method: "POST", body: "x", signal }], (signal) => [new Request(URL_, { method: "POST", body: "x", signal })]]) {
    const { world, sent, time, load } = app();
    const part = load();
    part.watchRequests(true);
    part.setLink("slow-3g");
    const stop = new AbortController();
    at(time, 100, () => stop.abort(new Error("left the screen")));
    await assert.rejects(time.over(world.fetch(...signalled(stop.signal))), stop.signal.reason ?? /left the screen/);
    assert.equal(sent.length, 0);
    assert.deepEqual(part.requests(), { sent: 1, waiting: 0, failed: 0, slowest: 0 });
    assert.equal(time.waiting, 0, "no timer is left");
  }
});

test("a request that is given up later is no failure either, and nothing of it stays", { skip }, async () => {
  // While the server thinks about it, and while the answer comes in.
  for (const [answer, moment] of [[() => new Promise(() => {}), 2100], [undefined, 2500]]) {
    const { world, time, load } = app({ answer });
    const part = load();
    part.watchRequests(true);
    part.setLink("slow-3g");
    const stop = new AbortController();
    at(time, moment, () => stop.abort(new Error("left the screen")));
    await assert.rejects(time.over(bytesOf(world.fetch(URL_, { signal: stop.signal }))), /left the screen/);
    assert.equal(time.performance.now(), moment);
    part.setLink("offline");
    assert.deepEqual(part.requests(), { sent: 1, waiting: 0, failed: 0, slowest: 0 });
    assert.equal(time.waiting, 0, "no timer is left");
  }
});

test("`signal: null` takes the signal of a Request away, as it does in fetch itself", { skip }, async () => {
  const { world, time, load } = app({ answer: () => new Response("x") });
  const part = load();
  part.watchRequests(true);
  part.setLink("slow-3g");
  const stop = new AbortController();
  at(time, 100, () => stop.abort());
  const answer = await time.over(world.fetch(new Request(URL_, { signal: stop.signal }), { signal: null }));
  assert.equal(await time.over(answer.text()), "x");
});

test("a request waits until its answer is in to the end", { skip }, async () => {
  const { world, sent, time, load } = app({ answer: (_, __, clocked) => new Promise((resolve) => clocked.setTimeout(() => resolve(new Response(new Uint8Array(BIG))), 1000)) });
  const part = load();
  part.watchRequests(true);
  part.setLink("slow-3g");
  // It leaves at 2000, the server answers at 3000, and the last byte is there at 10,200.
  const seen = look(time, part, [1000, 2500, 3500, 10_000, 10_300]);
  world.fetch(URL_).then(bytesOf);
  assert.deepEqual(await time.over(Promise.all(seen)), [1, 1, 1, 1, 0]);
  assert.ok(Math.abs(part.requests().slowest - 10_200) < 2, String(part.requests().slowest));
  part.setLink("offline");
  assert.equal(sent[0].init.signal.aborted, false, "what is over is not kept to be cut off");
});

test("an answer that nobody reads, or not to its end, does not wait for ever", { skip }, async () => {
  const unread = app({ answer: () => new Response("saved") });
  const first = unread.load();
  first.watchRequests(true);
  first.setLink("slow-3g");
  const seen = look(unread.time, first, [1000, 3000]);
  void unread.world.fetch(URL_, { method: "POST", body: "x" });
  assert.deepEqual(await unread.time.over(Promise.all(seen)), [1, 0]);
  let why;
  const { world, time, load } = app({ answer: () => new Response(new ReadableStream({ pull: (out) => out.enqueue(new Uint8Array(20_000)), cancel: (reason) => void (why = reason) })) });
  const part = load();
  part.watchRequests(true);
  part.setLink("slow-3g");
  const reader = (await time.over(world.fetch(URL_))).body.getReader();
  await time.over(reader.read());
  assert.equal(part.requests().waiting, 1);
  // The next piece is on its way at this moment, and comes after the end.
  await time.over(reader.cancel("enough"));
  part.setLink("offline");
  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.deepEqual([why, part.requests().waiting, part.requests().failed], ["enough", 0, 0]);
});

test("a request ends at once though nobody reads on, and what was taken in ahead is gone", { skip }, async () => {
  for (const [how, failed] of [[(part) => part.setLink("offline"), 1], [(_, stop) => stop.abort(new TypeError("Network request failed: left")), 0]]) {
    // More than is ever taken in ahead: the line stands still with a full store.
    const { world, load } = app({ answer: () => new Response(new ReadableStream({ pull: (out) => out.enqueue(new Uint8Array(100_000)) })) });
    const part = load();
    part.watchRequests(true);
    const stop = new AbortController();
    const reader = (await world.fetch(URL_, { signal: stop.signal })).body.getReader();
    await reader.read();
    await new Promise((resolve) => setTimeout(resolve, 20));
    assert.equal(part.requests().waiting, 1);
    how(part, stop);
    assert.deepEqual([part.requests().waiting, part.requests().failed], [0, failed]);
    await assert.rejects(reader.read(), OFFLINE);
  }
});

test("a body is read into memory of the app's own as well", { skip }, async () => {
  for (const link of ["normal", "slow-3g"]) {
    const { world, time, load } = app();
    const part = load();
    part.watchRequests(true);
    part.setLink(link);
    const read = async () => {
      const reader = (await world.fetch(URL_)).body.getReader({ mode: "byob" });
      for (let sum = 0, memory = new ArrayBuffer(70_000); ; ) {
        const { done, value } = await reader.read(new Uint8Array(memory));
        if (done) return sum;
        sum += value.length;
        memory = value.buffer;
      }
    };
    assert.equal(await time.over(read()), BIG, link);
    assert.equal(part.requests().waiting, 0);
  }
});

test("an answer that breaks off is one failure, whatever comes after", { skip }, async () => {
  const broken = new TypeError("Network request failed: connection reset");
  let pieces = 0;
  const { world, time, load } = app({ answer: () => new Response(new ReadableStream({ pull: (out) => ((pieces += 1) > 2 ? out.error(broken) : out.enqueue(new Uint8Array(20_000))) })) });
  const part = load();
  part.watchRequests(true);
  await assert.rejects(time.over(bytesOf(world.fetch(URL_))), (error) => error === broken);
  for (const link of ["normal", "offline"]) {
    part.setLink(link);
    assert.deepEqual(part.requests(), { sent: 1, waiting: 0, failed: 1, slowest: 0 }, link);
  }
});

test("a change takes hold in every phase of a request", { skip }, async () => {
  // While it waits to leave.
  const one = app();
  const first = one.load();
  first.watchRequests(true);
  first.setLink("slow-3g");
  at(one.time, 300, () => first.setLink("offline"));
  await assert.rejects(one.time.over(one.world.fetch(URL_)), OFFLINE);
  assert.deepEqual([one.time.performance.now(), one.sent.length, first.requests().failed], [300, 0, 1]);
  first.setLink("slow-3g");
  at(one.time, 300, () => first.setLink("normal"));
  assert.equal(await one.time.over(bytesOf(one.world.fetch(URL_))), BIG);
  assert.equal(one.time.performance.now(), 600);
  // While the server thinks about it.
  const two = app({ answer: () => new Promise(() => {}) });
  const second = two.load();
  second.watchRequests(true);
  at(two.time, 50, () => second.setLink("offline"));
  await assert.rejects(two.time.over(two.world.fetch(URL_)), OFFLINE);
  assert.ok(two.sent[0].init.signal.aborted, "the real one is given up as well");
  assert.equal(second.requests().failed, 1);
  // While the answer comes in, which the system may hand over in one piece.
  const three = app();
  const third = three.load();
  third.watchRequests(true);
  third.setLink("slow-3g");
  at(three.time, 2500, () => third.setLink("offline"));
  await assert.rejects(three.time.over(bytesOf(three.world.fetch(URL_))), OFFLINE);
  assert.deepEqual([three.time.performance.now(), third.requests().failed, third.requests().slowest], [2500, 1, 0]);
});

test("a write that has left gets its answer, and goes out once", { skip }, async () => {
  for (const [input, init] of [[URL_, { method: "POST", body: "x" }], [URL_, { method: "delete" }], [new Request(URL_, { method: "PUT", body: "x" })]]) {
    let part;
    const { world, sent, time, load } = app({
      answer: (_, __, clocked) => new Promise((resolve) => {
        clocked.setTimeout(() => part.setLink("offline"), 10);
        clocked.setTimeout(() => resolve(new Response("saved")), 20);
      }),
    });
    part = load();
    part.watchRequests(true);
    part.setLink("slow-4g");
    assert.equal(await time.over(world.fetch(input, init).then((answer) => answer.text())), "saved");
    assert.deepEqual([sent.length, part.requests().failed], [1, 0]);
    await assert.rejects(world.fetch(input instanceof Request ? URL_ : input, init ?? { method: "PUT" }), OFFLINE);
    assert.equal(sent.length, 1, "without a connection it does not leave at all");
  }
});

test("a stream that stays open ends when the connection does, also one that was asked for with a POST", { skip }, async () => {
  const events = (_, { signal }) =>
    new Response(
      new ReadableStream({
        start(out) {
          out.enqueue(new TextEncoder().encode("data: 1\n\n"));
          signal.addEventListener("abort", () => out.error(signal.reason));
        },
      }),
      { headers: { "content-type": "text/event-stream; charset=utf-8" } },
    );
  for (const init of [undefined, { method: "POST", body: "{}" }]) {
    const { world, time, load } = app({ answer: events });
    const part = load();
    part.watchRequests(true);
    let heard = 0;
    const listen = async () => {
      for await (const piece of (await world.fetch(URL_, init)).body) heard += piece.length;
    };
    at(time, 500, () => part.setLink("offline"));
    await assert.rejects(time.over(listen()), OFFLINE);
    assert.deepEqual([heard, part.requests().failed], [9, 1]);
  }
});

test("such a stream does not begin either when the connection went while the server thought about it", { skip }, async () => {
  let answered;
  const { world, sent, load } = app({ answer: () => new Promise((resolve) => (answered = resolve)) });
  const part = load();
  part.watchRequests(true);
  const listening = world.fetch(URL_, { method: "POST", body: "{}" });
  await new Promise(setImmediate);
  part.setLink("offline");
  answered(new Response("data: 1\n\n", { headers: { "content-type": "text/event-stream" } }));
  await assert.rejects(listening, OFFLINE);
  assert.deepEqual([part.requests().waiting, part.requests().failed, sent[0].init.signal.aborted], [0, 1, true]);
});

test("a request goes out as it was meant, also from an object of a class", { skip }, async () => {
  class Post {
    get method() { return "POST"; }
    get body() { return "saved"; }
    get headers() { return { "x-page": "2" }; }
  }
  const { world, sent, load } = app({ answer: () => new Response("x") });
  load().watchRequests(true);
  await world.fetch(URL_, new Post());
  await world.fetch(URL_, Object.freeze({ method: "PUT", keepalive: true }));
  await world.fetch(new Request(URL_, { method: "DELETE" }));
  const [post, put, gone] = sent.map(({ init }) => init);
  assert.deepEqual([post.method, post.body, post.headers["x-page"], put.method, put.keepalive, gone.method], ["POST", "saved", "2", "PUT", true, undefined]);
});

test("an answer keeps what the app reads from it", { skip }, async () => {
  const answers = [new Response("no", { status: 404, statusText: "Not Found", headers: { "x-page": "2" } }), new Response(null, { status: 204 })];
  Object.defineProperties(answers[0], { url: { value: "https://api.example.com/moved" }, redirected: { value: true } });
  const { world, load } = app({ answer: () => answers.shift() });
  load().watchRequests(true);
  const moved = await world.fetch(URL_);
  assert.deepEqual([moved.status, moved.statusText, moved.ok, moved.url, moved.redirected, moved.headers.get("x-page"), await moved.text()], [404, "Not Found", false, "https://api.example.com/moved", true, "2", "no"]);
  assert.deepEqual([(await world.fetch(URL_)).status], [204]);
});

test("a real error stays the one it is", { skip }, async () => {
  const refused = Object.assign(new TypeError("Network request failed: not granted"), { code: "ERR_ACCESS_DENIED" });
  const { world, load } = app({ answer: () => Promise.reject(refused) });
  const part = load();
  part.watchRequests(true);
  await assert.rejects(world.fetch(URL_), (error) => error === refused);
  assert.equal(part.requests().failed, 1);
});

test("figures belong to the case a request was sent in", { skip }, async () => {
  const { world, time, load } = app();
  const part = load();
  part.watchRequests(true);
  part.setLink("slow-3g");
  at(time, 1000, () => (part.setLink("normal"), part.countAgain()));
  await time.over(bytesOf(world.fetch(URL_)));
  assert.deepEqual(part.requests(), { sent: 0, waiting: 0, failed: 0, slowest: 0 });
});
