/** A packaged site that lies in memory, and somebody who visits it without a browser. */
import { createHash } from "node:crypto";

const LIST = "manifest.webmanifest";
/** The page the toolchain writes, as far as anything here looks at it. */
export const shell = ({ id = "a", base = "/", title = "Garden Notes", lang = "en" } = {}) =>
  [
    "<!doctype html>",
    `<html lang="${lang}">`,
    "<head>",
    '<meta charset="utf-8">',
    `<title>${title}</title>`,
    "</head>",
    "<body>",
    '<div id="app"></div>',
    '<div id="status" role="status"><div class="spinner"></div></div>',
    '<noscript><div id="nojs">It needs JavaScript.</div></noscript>',
    `<script type="application/json" id="nsh-app">${JSON.stringify({ id, ...(base && { base }) })}</script>`,
    `<script type="module" src="${base ?? "./"}start.js"></script>`,
    "</body>",
    "</html>",
    "",
  ].join("\n");

/** What `package` leaves behind. */
export const packaged = (options) => ({ "index.html": shell(options), [LIST]: "{}", "start.js": "// starts" });

const HIDDEN = '<meta name="robots" content="noindex">\n';
const digestOf = (words) => createHash("sha256").update(words).digest("hex").slice(0, 16);
const saidIn = (files) => Object.fromEntries(Object.entries(files ?? {}).map(([name, words]) => [name, digestOf(words)]).sort());
const strangeIn = (said, files) => Object.keys(said).filter((name) => said[name] !== files[name]);
const closest = (said, made) => [...made].sort((a, b) => strangeIn(said, a).length - strangeIn(said, b).length)[0] ?? null;

/** Folders by their path, each an object of files by name. A name in `links` is another one for a folder. */
export function createFakeSite(folders = {}, { links = {} } = {}) {
  const look = (named) => {
    const place = links[named] ?? named;
    const files = folders[place];
    const empty = files?.["index.html"];
    if (!empty?.includes('id="nsh-app"') || empty.includes("page-text") || !files[LIST]) return { ok: false, code: "not_packaged" };
    if (!/<title>/.test(empty) || !empty.includes("</head>")) return { ok: false, code: "unknown_page" };
    const { base = null, id = null } = JSON.parse(/id="nsh-app">(.*?)<\/script>/.exec(empty)[1]);
    return { ok: true, value: { place, empty, id, base, title: /<title>(.*?)<\/title>/.exec(empty)[1], lang: /lang="(.*?)"/.exec(empty)[1] } };
  };
  const own = (root) => folders[`${root}/public`] ?? {};
  const stampOf = (...said) => digestOf(JSON.stringify(said));
  const fake = {
    folders,
    links,
    /** What becomes of the next time something is written. */
    refuses: null,
    /** Right before anybody looks whether all is still the same. */
    meanwhile: () => {},
    /** So many sites have taken their place. */
    writes: 0,
    packagedAt: 0,
    /** So many are being made. */
    open: 0,
    async find(root) {
      return Object.keys(folders).filter((folder) => folder.startsWith(`${root}/.out/`) && folders[folder]["index.html"] && folders[folder][LIST]).sort();
    },
    async look(root, folder) {
      const seen = look(folder);
      if (!seen.ok) return seen;
      const { place } = seen.value;
      if (place.startsWith(`${root}/.site/`) || `${root}/.site/`.startsWith(`${place}/`)) return { ok: false, code: "not_packaged" };
      return { ok: true, value: { place, home: `${root}/.site/${place.split("/").at(-1)}`, here: place.startsWith(`${root}/.out/`), id: seen.value.id, at: fake.packagedAt?.[place] ?? fake.packagedAt, stamp: stampOf(saidIn(folders[place]), saidIn(own(root))) } };
    },
    beside: "public",
    own: async (root) => stampOf(saidIn(own(root))),
    async state(home, made) {
      const said = saidIn(folders[home]);
      const files = closest(said, made) ?? { "index.html": "" };
      return { missing: Object.keys(files).filter((name) => !(name in said)), changed: strangeIn(said, files).filter((name) => name in files || !name.startsWith(".")) };
    },
    async begin(root, folder, home, { made }) {
      const seen = look(folder);
      if (!seen.ok) return seen;
      const { place, empty, id, ...parts } = seen.value;
      const packaged = saidIn(folders[place]);
      const owned = saidIn(own(root));
      const unused = Object.keys(owned).filter((name) => name.replace(/\.(br|gz)$/, "") in packaged);
      const draft = { ...folders[place], ...Object.fromEntries(Object.entries(own(root)).filter(([name]) => !unused.includes(name))) };
      const has = (name) => Object.hasOwn(draft, name);
      fake.open += 1;
      const value = {
        ...parts,
        empty,
        stamp: stampOf(packaged, owned),
        own: stampOf(owned),
        unused,
        unknown: empty.replace("<head>", parts.base === null ? '<head>\n<base href="/">' : "<head>").replace("</head>", `${HIDDEN}</head>`),
        has,
        hasFolder: (name) => Object.keys(draft).some((other) => other.startsWith(`${name}/`)),
        text: (name) => draft[name] ?? null,
        asset: (name) => (has(name) ? Buffer.from(draft[name]) : null),
        theirs: (name) => name !== "index.html" && has(name),
        fill: ({ lang, title, head, body, style }) => empty.replace(/lang=".*?"/, `lang="${lang}"`).replace(/<title>.*?<\/title>/, () => `<title>${title.replace(/&/g, "&amp;").replace(/</g, "&lt;")}</title>`).replace("</head>", () => `<link rel="stylesheet" href="${style}">\n${head}\n</head>`).replace(/<noscript>.*<\/noscript>\n/, "").replace("<script type", () => `<div id="page-text">\n${body}</div>\n<script type`),
        lay(files) {
          if (fake.refuses) return { ok: false, code: fake.refuses };
          for (const [name, words] of files) {
            draft[name] = String(words);
            for (const ending of [".br", ".gz"]) if (has(name + ending)) delete draft[(unused.push(name + ending), name + ending)];
          }
          return { ok: true, value: saidIn(draft) };
        },
        same() {
          fake.meanwhile(folders[place]);
          return JSON.stringify([saidIn(folders[place]), saidIn(own(root))]) === JSON.stringify([packaged, owned]);
        },
        finish() {
          fake.writes += 1;
          const said = saidIn(folders[home]);
          const files = closest(said, made);
          const strange = strangeIn(said, files ?? {});
          const free = [`${home} before`, `${home} before 2`, `${home} before 3`];
          if (strange.length > 0) folders[free.find((name) => !folders[name])] = folders[home];
          folders[home] = draft;
          return { ok: true, value: { before: free.filter((name) => folders[name]), edited: files ? strange.sort() : [] } };
        },
        leave: () => void (fake.open -= 1),
      };
      return { ok: true, value };
    },
  };
  return fake;
}

export const text = (...words) => ({ tag: "p", inside: words.map((word) => (typeof word === "string" ? { text: word } : word)) });
export const link = (href, words = "read on") => ({ tag: "a", href, inside: [{ text: words }] });
export const LONG = "Plant tomatoes outside two weeks after the last frost, when the soil has been at 16 degrees or more for some days in a row.";

/** What an app shows at an address where nothing is amiss. */
export function seen(at, { title = `About ${at}`, description = `What stands at ${at}`, robots = null, canonical = null, body = null, head = [], ...more } = {}) {
  const meta = (name, content) => (content === null ? [] : [{ tag: "meta", name, content }]);
  return {
    state: "still", error: null, at, title, lang: "en", unanswered: [], cut: false,
    head: [...meta("description", description), ...meta("robots", robots), ...(canonical ? [{ tag: "link", rel: "canonical", href: canonical }] : []), ...head],
    body: body ?? [{ tag: "main", inside: [{ tag: "h1", inside: [{ text: title }] }, text(LONG, at)] }],
    ...more,
  };
}

/** Shows for each address what `pages` has for it, and for every other one what an app shows where nothing is. */
export function createFakeVisitor(clock, pages = {}) {
  const fake = {
    pages,
    is: true,
    /** What a whole visit ends with, instead of being made. */
    fails: null,
    visits: [],
    /** What the visitor was given for each address, the last time. */
    given: new Map(),
    ms: 1000,
    during: () => {},
    ready: async () => fake.is,
    async visit({ site, first, page, asset, found }) {
      if (fake.fails) return { ok: false, code: fake.fails };
      const [waiting, known] = [[...first], new Set(first)];
      const visit = { site, paths: [], asset };
      fake.visits.push(visit);
      for (const path of waiting) {
        visit.paths.push(path);
        await clock.sleep(fake.ms);
        await fake.during(path, fake.visits.length);
        const html = page(path);
        fake.given.set(path, html);
        const made = fake.pages[decodeURIComponent(path)];
        const shown = html === null ? { state: "lost", error: "nothing came", body: [], at: path } : typeof made === "function" ? made(html, fake.visits.length) : made ?? seen(path, { title: "Nothing here", description: null, robots: "noindex", body: [text("Nothing here")] });
        const more = found(path, { ...shown, at: new URL(shown.at ?? path, site).pathname });
        if (more === null) return { ok: false, code: "stopped" };
        for (const item of more) if (!known.has(item) && known.add(item)) waiting.push(item);
      }
      return { ok: true };
    },
  };
  return fake;
}
