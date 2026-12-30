/**
 * Runs in the page, before the app: waits until the app has started and
 * stands still, tells what it shows to whoever has sent the page, and goes on
 * to the next address. Every address is opened as by somebody who has never
 * been there.
 */
(() => {
  const QUIET_MS = 350;
  const MOST_PARTS = 20_000;
  /** So high a window shows all of a list, but for one that never ends. */
  const HIGH = 8_000;
  const me = document.currentScript;
  const { back, visit, longest } = JSON.parse(me.dataset.visit);
  me.remove();
  try {
    localStorage.clear();
    sessionStorage.clear();
  } catch {
    // The page may have none.
  }

  let error = null;
  addEventListener("error", (event) => (error ??= String(event.message ?? "")));
  addEventListener("unhandledrejection", (event) => (error ??= String(event.reason?.message ?? event.reason)));

  const unanswered = new Set();
  const ask = window.fetch.bind(window);
  const waiting = new Map();
  let last = performance.now();
  /** Something the page waits for. What it does with it comes right after. */
  async function held(address, work) {
    const question = Symbol(address);
    waiting.set(question, address);
    try {
      return await work;
    } catch (failure) {
      if (failure?.name !== "AbortError") unanswered.add(address);
      throw failure;
    } finally {
      waiting.delete(question);
      last = performance.now();
    }
  }
  /** An answer has begun when its first line is there. Its words may take longer. */
  function watchedAnswer(address, answer) {
    for (const name of ["arrayBuffer", "blob", "bytes", "formData", "json", "text"]) {
      const read = answer[name]?.bind(answer);
      if (read) answer[name] = () => held(address, read());
    }
    const { body } = Object.getOwnPropertyDescriptors(Response.prototype);
    Object.defineProperty(answer, "body", { get: () => partOf(address, body.get.call(answer)) });
    const clone = answer.clone.bind(answer);
    answer.clone = () => watchedAnswer(address, clone());
    return answer;
  }
  /** One that is read piece by piece, also through something that makes words of it. */
  const streams = new WeakMap();
  const partOf = (address, stream) => (stream && streams.set(stream, address), stream);
  const { getReader, pipeThrough, pipeTo, tee, values } = ReadableStream.prototype;
  function inTurn(...options) {
    const parts = values.apply(this, options);
    const address = streams.get(this);
    const next = parts.next.bind(parts);
    if (address) parts.next = () => held(address, next());
    return parts;
  }
  Object.assign(ReadableStream.prototype, {
    getReader(...options) {
      const reader = getReader.apply(this, options);
      const address = streams.get(this);
      const read = reader.read.bind(reader);
      if (address) reader.read = (...into) => held(address, read(...into));
      return reader;
    },
    pipeThrough(...through) {
      return partOf(streams.get(this), pipeThrough.apply(this, through));
    },
    pipeTo(...to) {
      const work = pipeTo.apply(this, to);
      return streams.get(this) ? held(streams.get(this), work) : work;
    },
    tee() {
      return tee.call(this).map((half) => partOf(streams.get(this), half));
    },
    // Not every browser has it.
    ...(values && { values: inTurn, [Symbol.asyncIterator]: inTurn }),
  });
  window.fetch = async (...given) => {
    const address = new URL(given[0]?.url ?? String(given[0]), document.baseURI).href;
    const answer = await held(address, ask(...given));
    if (!answer.ok) unanswered.add(address);
    return watchedAnswer(address, answer);
  };

  const { open, send } = XMLHttpRequest.prototype;
  /** What each of the older kind asks for now. The same one may ask again, also before all have heard of its last answer, so it is not followed but looked at. */
  const asked = new WeakMap();
  const sent = new Set();
  /** Those that are heard, before the app hears them. */
  const heard = new WeakSet();
  function hear(request) {
    heard.add(request);
    let address = null;
    const on = (name, act) => request.addEventListener(name, act, { capture: true });
    const inVain = () => address !== null && unanswered.add(address);
    on("readystatechange", () => {
      if (request.readyState !== XMLHttpRequest.DONE) return;
      address = asked.get(request) ?? null;
      if (request.status >= 400) inVain();
    });
    for (const name of ["error", "timeout"]) on(name, inVain);
  }
  Object.assign(XMLHttpRequest.prototype, {
    open(method, address, ...more) {
      const words = `${address}`;
      const [before, wasSent] = [asked.get(this), sent.delete(this)];
      // What it does with the last answer may still be to come.
      if (wasSent) last = performance.now();
      if (!heard.has(this)) hear(this);
      // It can be sent off by whoever hears that it is open.
      asked.set(this, words);
      try {
        asked.set(this, new URL(words, document.baseURI).href);
        open.call(this, method, words, ...more);
      } catch (failure) {
        asked.set(this, before);
        if (wasSent) sent.add(this);
        throw failure;
      }
    },
    send(...given) {
      const wasSent = sent.has(this);
      sent.add(this);
      try {
        send.apply(this, given);
      } catch (failure) {
        if (failure.name === "NetworkError") unanswered.add(asked.get(this));
        if (!wasSent) sent.delete(this);
        throw failure;
      }
    },
  });
  /** What the page still waits for. What it does with an answer comes after it. */
  function leftOpen() {
    const all = [...waiting.values()];
    for (const request of sent) {
      last = performance.now();
      if ([XMLHttpRequest.UNSENT, XMLHttpRequest.DONE].includes(request.readyState)) sent.delete(request);
      else all.push(asked.get(request));
    }
    return all;
  }

  const watched = { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ["href", "src", "alt", "hidden", "class", "content"] };
  new MutationObserver(() => (last = performance.now())).observe(document, watched);

  const KEPT = /^(?:H[1-6]|P|A|ARTICLE|MAIN|NAV|SECTION|HEADER|FOOTER|ASIDE|UL|OL|LI|TIME|FIGURE|FIGCAPTION|BLOCKQUOTE)$/;
  const SILENT = ".nsh-hidden, .nsh-live, .nsh-asleep, [aria-hidden=true], input, textarea, select, iframe, script, style, noscript, template, canvas, svg, video, audio";
  let left = MOST_PARTS;
  let cut = false;
  /** Of the pages that lie on top of each other only the last one shows. The runtime hides the others a while after it has started. */
  const isCovered = (element) => {
    const { left: x, top: y, right, bottom } = element.getBoundingClientRect();
    for (let next = element.nextElementSibling; next; next = next.nextElementSibling) {
      const over = next.classList.contains("nsh-screen") && !next.matches(SILENT) && next.getBoundingClientRect();
      if (over && over.left <= x && over.top <= y && over.right >= right && over.bottom >= bottom) return true;
    }
    return false;
  };
  const isGone = (element) => {
    if (element.matches(SILENT) || (element.classList.contains("nsh-screen") && isCovered(element))) return true;
    const { display, visibility, overflowX, overflowY } = getComputedStyle(element);
    // One that is closed, such as a part that somebody has to unfold, has its words and no room for them.
    const isClosed = !/^(?:inline|contents)$/.test(display) && ((overflowY !== "visible" && element.clientHeight === 0) || (overflowX !== "visible" && element.clientWidth === 0));
    return display === "none" || visibility === "hidden" || isClosed;
  };

  const isWords = (node) => node.nodeType === Node.TEXT_NODE && node.data.trim() !== "";
  /** What stands in a line of text, and does not begin one of its own. The runtime lays its runs out as blocks, and they are the text all the same. */
  const isInLine = (element) => element.classList.contains("nsh-run") || (getComputedStyle(element).display.startsWith("inline") && !/^(?:IMG|H[1-6]|P)$/.test(element.nodeName));

  /** The words of a text: runs side by side, with links among them, and what else somebody has put there. */
  const wordsIn = (element) =>
    [...element.childNodes].flatMap((node) => {
      if (node.nodeType === Node.TEXT_NODE) return [{ text: node.data }];
      if (node.nodeType !== Node.ELEMENT_NODE) return [];
      if (node.nodeName === "BR") return [{ text: "\n" }];
      if (!isInLine(node)) return read(node);
      if ((left -= 1) < 0) cut = true;
      if (left < 0 || isGone(node)) return [];
      const inside = wordsIn(node);
      return node.nodeName === "A" && inside.length > 0 ? [{ tag: "a", href: node.href, inside }] : inside;
    });

  function read(element) {
    if ((left -= 1) < 0) cut = true;
    if (left < 0 || isGone(element)) return [];
    if (element.nodeName === "IMG") return [{ image: element.currentSrc || element.src, alt: element.alt || element.closest("[aria-label]")?.getAttribute("aria-label") || "" }];
    if (element.clientHeight > HIGH && element.scrollHeight - element.clientHeight > 500 && getComputedStyle(element).overflowY !== "visible") cut = true;
    const isText = [...element.childNodes].some((child) => isWords(child) || child.classList?.contains("nsh-run"));
    // The dot before a line of a list is drawn as a text of its own.
    if (isText && element.classList.contains("nsh-inert") && !/[\p{L}\p{N}]/u.test(element.textContent)) return [];
    const inside = isText ? wordsIn(element) : [...element.children].flatMap(read);
    if (inside.length === 0) return [];
    const tag = KEPT.test(element.nodeName) ? element.nodeName.toLowerCase() : null;
    if (tag) return [{ tag, ...(tag === "a" && { href: element.href }), inside }];
    return isText ? [{ tag: "p", inside }] : inside;
  }

  const headOf = () =>
    [...document.head.querySelectorAll("[data-nsh-head]")].map((element) => ({
      tag: element.nodeName.toLowerCase(),
      ...Object.fromEntries(["name", "property", "content", "rel", "href"].filter((name) => element.hasAttribute(name)).map((name) => [name, name === "href" ? element.href : element.getAttribute(name)])),
      ...(element.nodeName === "SCRIPT" && { text: element.textContent }),
    }));

  const forget = async () => {
    for (const { name } of (await indexedDB.databases?.()) ?? []) indexedDB.deleteDatabase(name);
    for (const name of await caches.keys()) await caches.delete(name);
  };

  async function tell(told) {
    const answer = await ask(back, { method: "POST", body: JSON.stringify({ visit, told }) });
    const { go, wait } = await answer.json();
    if (go) location.replace(go);
    else if (wait) setTimeout(() => tell(null), wait);
  }

  /** What comes in is waited for, and what turns for ever is not. */
  const isMoving = () => document.getAnimations().some((animation) => animation.playState === "running" && Number.isFinite(animation.effect?.getComputedTiming().endTime));

  const timer = setInterval(() => {
    const status = document.getElementById("status");
    if (!status || document.readyState === "loading") return;
    const open = leftOpen();
    const now = performance.now();
    const failed = status.className === "failed";
    const isUp = status.hidden && !failed;
    const isStill = isUp && open.length === 0 && now - last > QUIET_MS && !isMoving();
    if (!failed && !isStill && now < longest) return;
    clearInterval(timer);
    const state = failed ? "failed" : isStill ? "still" : isUp ? "moving" : "not_started";
    const app = document.getElementById("app");
    const told = { state, error: failed ? status.textContent : error, at: location.pathname + location.search + location.hash, title: document.title, lang: document.documentElement.lang, head: headOf(), body: isUp ? read(app) : [], unanswered: [...new Set([...unanswered, ...open])].slice(0, 20) };
    forget().catch(() => {}).then(() => tell({ ...told, cut }));
  }, 50);
})();
