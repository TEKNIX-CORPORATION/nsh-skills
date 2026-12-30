/**
 * What becomes of the addresses of a site: which are pages, what stands in
 * each, and what is amiss with them. Nothing here reads or writes.
 */

/** An address that no app has. What is shown there is shown for all that do not exist. */
export const NOWHERE = "/nothing-is-here-7f3a9c";
/** What hosts send for an address that does not exist. */
export const UNKNOWN = "404.html";
const LEAST_TEXT = 100;
/** With what stands behind it, no name of a file may be longer than 255 bytes. */
const LONGEST_NAME = 200;
const LONGEST_ADDRESS = 800;

const UNFIT = /[\u0000-\u001f\u007f\\/:*?"<>|]|^\.|[. ]$|^ /;
/** What a name on Windows may not be, whatever comes behind a dot. */
const RESERVED = /^(?:con|prn|aux|nul|com[\d\u00b9\u00b2\u00b3]|lpt[\d\u00b9\u00b2\u00b3]) *(?:\.|$)/i;
const ENDING = /\.[a-z0-9]{1,8}$/i;

const bytes = (text) => new TextEncoder().encode(text).length;
const fits = (name) => name !== "" && !UNFIT.test(name) && !RESERVED.test(name) && bytes(name) <= LONGEST_NAME;

/**
 * Where a link leads, for a site whose pages lie at `site` below `base`: to a
 * page of it, a file, an address no file can be made for, somewhere else, or
 * to something that is no place at all.
 */
export function placeOf(href, { site, base }) {
  let url;
  try {
    if (typeof href !== "string") return { kind: "refused" };
    url = new URL(href, `${site}${base}`);
  } catch {
    return { kind: "refused" };
  }
  if (["mailto:", "tel:"].includes(url.protocol)) return { kind: "other", href: url.href };
  if (!["http:", "https:"].includes(url.protocol)) return { kind: "refused" };
  if (url.origin !== site) return { kind: "other", href: url.href };
  const path = `${url.pathname}/`.startsWith(base) ? `${url.pathname}/`.slice(base.length) : null;
  const rest = url.search + url.hash;
  // With two slashes at its beginning a path is the name of another host.
  const own = url.pathname.startsWith("//") ? url.origin + url.pathname : url.pathname;
  if (path === null) return { kind: "other", href: own + rest };
  let names;
  try {
    // One slash is what was put there, and another one may stand at the end of an address.
    names = path.replace(/\/{1,2}$/, "").split("/").map((name) => decodeURIComponent(name).normalize("NFC"));
  } catch {
    return { kind: "odd", path: own };
  }
  if (names.length === 1 && names[0] === "") return { kind: "page", address: "/", rest };
  const last = names[names.length - 1];
  const taken = last.toLowerCase() === "index" || (names.length === 1 && `${last}.html` === UNKNOWN);
  if (!names.every(fits) || taken || bytes(names.join("/")) > LONGEST_ADDRESS) return { kind: "odd", path: own };
  if (ENDING.test(last)) return { kind: "file", name: names.join("/"), href: url.pathname + rest };
  return { kind: "page", address: `/${names.join("/")}`, rest };
}

/** The path of an address in a browser, such as "/apps/x/caf%C3%A9". */
export function pathOf(address, { base }) {
  const encoded = (name) => encodeURIComponent(name).replace(/%(?:2B|2C|3B|3D|40|24|26)/g, decodeURIComponent);
  return base + address.slice(1).split("/").map(encoded).join("/");
}

/** The files of an address. With others below it there is a folder of its name as well, which some hosts look into first. */
export function filesOf(address, all) {
  if (address === "/") return ["index.html"];
  const name = address.slice(1);
  return [`${name}.html`, ...(all.some((other) => other.startsWith(`${address}/`)) ? [`${name}/index.html`] : [])];
}

export const escaped = (text) => String(text).replace(/[&<>"]/g, (sign) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[sign]);

const HEADINGS = ["h1", "h2", "h3", "h4", "h5", "h6"];
const KEPT = new Set([...HEADINGS, "p", "a", "article", "main", "nav", "section", "header", "footer", "aside", "ul", "ol", "li", "time", "figure", "figcaption", "blockquote"]);
/** These hold words, and nothing that begins a line of its own. */
const LINES = new Set([...HEADINGS, "p", "time"]);
/** These stand among words, and begin no line. */
const AMONG = new Set(["a", "time"]);
const listOf = (value) => (Array.isArray(value) ? value : []);
const isWords = (node) => typeof node?.text === "string";
const inLine = (node) => isWords(node) || node?.image !== undefined || (AMONG.has(node?.tag) && listOf(node.inside).every(inLine));

/** What a page shows, as HTML. Only words, links, pictures and the kinds of parts named above get through. */
export function htmlOf(nodes, at, { line = false } = {}) {
  const all = listOf(nodes);
  let isLine = false;
  const parts = all.map((node, i) => {
    if (!inLine(node)) isLine = false;
    else if (i === 0 || !inLine(all[i - 1])) {
      // Those side by side are one line, up to the next part that begins its own.
      let end = i + 1;
      while (end < all.length && inLine(all[end])) end += 1;
      isLine = line || wordsOf(all.slice(i, end)) !== "";
    }
    return partOf(node, at, isLine);
  });
  return parts.join("");
}

/** `isLine` where it stands in a line of text, which another part that begins one would end. */
function partOf(node, at, isLine) {
  if (isWords(node)) return escaped(node.text);
  if (node?.image !== undefined) return pictureOf(node, at, isLine);
  const holds = LINES.has(node?.tag) && listOf(node.inside).every(inLine);
  const inside = htmlOf(node?.inside, at, { line: isLine || holds });
  if (inside === "" || !KEPT.has(node.tag)) return inside;
  if (node.tag === "a") {
    const href = linkOf(node.href, at);
    return href === null ? inside : `<a href="${escaped(href)}">${inside}</a>`;
  }
  const tag = LINES.has(node.tag) && !holds ? "div" : node.tag;
  return `<${tag}>${inside}</${tag}>\n`;
}

function linkOf(href, at) {
  const place = placeOf(href, at);
  if (place.kind === "page") return pathOf(place.address, at) + place.rest;
  return place.kind === "odd" ? place.path : place.href ?? null;
}

function pictureOf({ image, alt }, at, line) {
  const words = typeof alt === "string" ? alt : "";
  const place = placeOf(image, at);
  // One that is only in the app's memory cannot be shown, and what it says still can.
  if (!["file", "other", "page"].includes(place.kind)) return words && (line ? escaped(words) : `<p>${escaped(words)}</p>\n`);
  return `<img src="${escaped(linkOf(image, at))}" alt="${escaped(words)}">`;
}

/** All words of a page in a row. */
export function wordsOf(nodes) {
  return listOf(nodes).map((node) => (typeof node?.text === "string" ? node.text : `${wordsOf(node?.inside)} `)).join("").replace(/\s+/g, " ").trim();
}

function each(nodes, look) {
  for (const node of listOf(nodes)) {
    look(node);
    each(node?.inside, look);
  }
}

/** The texts, links and pictures of a page as they follow each other, with the place where each link ends. */
function partsOf(nodes) {
  const parts = [];
  const add = (inside) => {
    for (const node of listOf(inside)) {
      if (typeof node?.text === "string") {
        if (parts.at(-1)?.[0] !== "text") parts.push(["text", ""]);
        parts.at(-1)[1] += node.text;
      } else if (node?.image !== undefined) parts.push(["picture", String(node.image), String(node.alt ?? "")]);
      else if (node?.tag === "a") {
        parts.push(["link", String(node.href ?? "")]);
        add(node.inside);
        parts.push(["end"]);
      } else {
        add(node?.inside);
        if (parts.at(-1)?.[0] === "text") parts.at(-1)[1] += " ";
      }
    }
  };
  add(nodes);
  return parts.map(([kind, ...said]) => (kind === "text" ? [kind, said[0].replace(/\s+/g, " ").trim()] : [kind, ...said])).filter(([kind, said]) => kind !== "text" || said);
}

const metasOf = (told, name) => listOf(told.head).filter((item) => item.tag === "meta" && (item.name ?? item.property)?.toLowerCase() === name).map((item) => String(item.content ?? "").trim());
const metaOf = (told, name) => metasOf(told, name)[0] ?? "";
/** Of several that are said, what forbids holds. */
export const isHidden = (told) => metasOf(told, "robots").some((said) => /\b(?:noindex|none)\b/i.test(said));

/** What the `Head` of a page has, with the addresses it needs to be known by. */
export function headOf(told, address, at) {
  const own = `${at.site}${pathOf(address, at)}`;
  const [title, description] = [String(told.title ?? "").trim(), metaOf(told, "description")];
  const canonical = canonicalOf(told, at) ?? own;
  const metas = listOf(told.head).filter((item) => item.tag === "meta" && (item.name || item.property) && typeof item.content === "string").map((item) => [item.name ? "name" : "property", item.name ?? item.property, item.content]);
  const said = new Set(metas.map(([, name]) => name.toLowerCase()));
  for (const [name, content] of [["og:title", title], ["og:description", description], ["og:url", canonical]]) if (content && !said.has(name)) metas.push(["property", name, content]);
  const whole = (name, content) => (/^(?:og|twitter):(?:image|url)$/i.test(name) ? absolute(content, at) : content);
  const lines = metas.map(([kind, name, content]) => `<meta ${kind}="${escaped(name)}" content="${escaped(whole(name, content))}" data-nsh-head>`);
  lines.push(`<link rel="canonical" href="${escaped(canonical)}" data-nsh-head>`);
  for (const { tag, text } of listOf(told.head)) {
    if (tag !== "script") continue;
    try {
      lines.push(`<script type="application/ld+json" data-nsh-head>${JSON.stringify(JSON.parse(text)).replace(/</g, "\\u003c")}</script>`);
    } catch {
      // What is no JSON says nothing to anybody.
    }
  }
  return lines.join("\n");
}

function absolute(address, { site, base }) {
  try {
    return new URL(address, `${site}${base}`).href;
  } catch {
    return address;
  }
}

function canonicalOf(told, at) {
  const { href } = listOf(told.head).find((item) => item.tag === "link" && item.rel === "canonical") ?? {};
  if (!href) return null;
  const place = placeOf(href, at);
  // What stands behind the question mark can be another page.
  return place.kind === "page" ? `${at.site}${pathOf(place.address, at)}${place.rest.replace(/#.*/s, "")}` : place.kind === "refused" ? null : absolute(href, at);
}

/** Letters that no English text is written in, but for a borrowed word or a name. */
const FOREIGN = /[\u00c0-\u00d6\u00d8-\u00f6\u00f8-\u024f\u0370-\u1fff\u3040-\ud7af]/g;

/** Without the signs that stand for others in an address, also where one address is in another. */
function asRead(text) {
  const read = text.replace(/(?:%[\da-f]{2})+/gi, (signs) => {
    try {
      return decodeURIComponent(signs);
    } catch {
      return signs;
    }
  });
  return read === text ? text : asRead(read);
}

/**
 * Sorts what a visitor has told of each address, in the order of the
 * addresses: `written` are those that get a page, `listed` those a search
 * engine is told of, and `found` is what is amiss.
 */
export function judge(told, { at, pages, empty, exists }) {
  const found = [];
  const report = (rule, address, detail) => found.push({ rule, address, ...(detail && { detail }) });
  const all = [...told.keys()].filter((address) => address !== NOWHERE).sort((a, b) => (a < b ? -1 : 1));
  /**
   * What a page shows: `words` is all that can be read there, with what its
   * pictures say, and `whole` has every text, link and picture in its place.
   * `named` puts another name into each text. A picture that the app draws
   * while it runs has another address each time.
   */
  const shown = (address, named = (text) => text) => {
    const { title, body } = told.get(address);
    const own = (text) => named(asRead(String(text ?? ""))).trim();
    const parts = partsOf(body).map(([kind, ...said]) => [kind, ...said.map((text) => (kind === "picture" && /^blob:/.test(text) ? "" : own(text)))]);
    const alts = parts.filter(([kind, , alt]) => kind === "picture" && alt).map(([, , alt]) => alt);
    return { words: JSON.stringify([own(title), own(wordsOf(body)), ...alts.sort()]), whole: JSON.stringify([own(title), parts]) };
  };
  /** Where the app has gone on to from there: another address of it, or the whole one of what is no page of this site. */
  const movedTo = (address) => {
    const now = placeOf(told.get(address).at, at);
    if (now.kind === "page") return now.address === address ? null : now.address;
    return now.kind === "refused" ? null : new URL(told.get(address).at, at.site).href;
  };
  /** What the app would show at an address if there were nothing: what it shows at `NOWHERE`, with that name in it. */
  const none = (address, { byName }) =>
    shown(NOWHERE, (text) => {
      const own = text.split(NOWHERE).join(address);
      return byName ? own.split(NOWHERE.slice(1)).join(address.split("/").at(-1)) : own;
    });
  /**
   * Whether an address does not exist, which no app says in so many words:
   * `gone`, or `like` one that does not, or null for a page. Two of three have
   * to be as at `NOWHERE`: what is shown, the place that the app goes on to,
   * such as its start page, and whether it says `noindex`. A page that
   * everyone may find can be about no more than its own name. Where the words
   * are the same and anything else is not, such as a picture or where a link
   * leads, it can be either: a page that says nothing of its own, or what a
   * part of the app shows for all that it does not have. So that is told, and
   * the page stays.
   */
  const standsFor = (address) => {
    if (address === "/" || !told.has(NOWHERE)) return null;
    const [hides, hidesNone] = [address, NOWHERE].map((item) => isHidden(told.get(item)));
    const [here, nothing] = [shown(address), none(address, { byName: hides })];
    const others = [movedTo(address) !== null && movedTo(address) === movedTo(NOWHERE), hides === hidesNone].filter(Boolean).length;
    if (others === 2 || (others === 1 && here.whole === nothing.whole)) return "gone";
    return others === 1 && here.words === nothing.words ? "like" : null;
  };
  /** One that everyone may read, and from which the app leaves the site. */
  const leaves = (address) => told.has(address) && !isHidden(told.get(address)) && Boolean(movedTo(address)?.startsWith("http"));

  const [lost, unsure, written] = [new Set(), new Set(), []];
  const names = new Map();
  for (const address of all) {
    const page = told.get(address);
    const twin = names.get(address.toLowerCase());
    const stands = standsFor(address);
    if (stands === "like") unsure.add(address);
    if (stands === "gone") lost.add(address);
    else if (address !== "/" && isHidden(page)) pages.includes(address) && report("hidden_page", address);
    else if (address !== "/" && movedTo(address) !== null) continue;
    else if (twin) report("odd_address", address, `beside ${twin}`);
    else {
      names.set(address.toLowerCase(), address);
      written.push(address);
    }
  }
  if (isHidden(told.get("/"))) report("hidden_page", "/");
  for (const address of pages) {
    if (unsure.has(address)) report("like_nothing", address, "from search.json");
    if (lost.has(address)) report("leads_nowhere", address, "from search.json");
    else if (address !== "/" && !isHidden(told.get(address)) && movedTo(address) !== null) report("moved", address, `to ${movedTo(address)}`);
  }

  for (const address of written) {
    const leads = new Set();
    each(told.get(address).body, (node) => {
      if (node?.tag !== "a") return;
      const place = placeOf(node.href, at);
      if (place.kind === "odd") leads.add(`odd ${place.path}`);
      else if (place.kind === "file" && !exists(place.name)) leads.add(`gone /${place.name}`);
      else if (place.kind === "page" && lost.has(place.address)) leads.add(`gone ${place.address}`);
      else if (place.kind === "page") {
        if (unsure.has(place.address)) leads.add(`like ${place.address}`);
        if (leaves(place.address)) leads.add(`left ${place.address}, which goes on to ${movedTo(place.address)}`);
      }
    });
    for (const lead of [...leads].sort()) report({ odd: "odd_address", gone: "leads_nowhere", like: "like_nothing", left: "moved" }[lead.split(" ")[0]], address, `the link to ${lead.slice(lead.indexOf(" ") + 1)}`);
  }

  const listed = written.filter((address) => !isHidden(told.get(address)) && (canonicalOf(told.get(address), at) ?? `${at.site}${pathOf(address, at)}`) === `${at.site}${pathOf(address, at)}`);
  for (const address of listed) for (const [rule, detail] of amiss(told.get(address), { address, empty })) report(rule, address, detail);
  for (const [rule, of] of [["same_title", (page) => String(page.title ?? "").trim()], ["same_description", (page) => metaOf(page, "description")]]) {
    const groups = new Map();
    for (const address of listed) {
      const text = of(told.get(address));
      if (text) groups.set(text, [...(groups.get(text) ?? []), address]);
    }
    for (const [text, [first, ...others]] of groups) if (others.length > 0) report(rule, first, `"${text.slice(0, 80)}", also on ${others.slice(0, 5).join(", ")}${others.length > 5 ? ` and ${others.length - 5} more` : ""}`);
  }
  return { written, listed, found };
}

/** What is wrong with one page by itself. */
function* amiss(page, { address, empty }) {
  const title = String(page.title ?? "").trim();
  // The name of the app stands on every page that has not said its own.
  if (title === "" || (address !== "/" && title === empty.title)) yield ["no_title"];
  if (metaOf(page, "description") === "") yield ["no_description"];
  const words = wordsOf(page.body);
  let headings = 0;
  const mute = new Set();
  each(page.body, (node) => {
    if (node?.tag === "h1") headings += 1;
    if (node?.image !== undefined && !String(node.alt ?? "").trim()) mute.add(String(node.image).slice(0, 120));
  });
  if (headings === 0) yield ["no_heading"];
  if (headings > 1) yield ["several_headings", `${headings} of them`];
  if (words.length < LEAST_TEXT) yield ["little_text", `${words.length} characters`];
  if (/^en\b|^$/i.test(page.lang ?? "") && (words.match(FOREIGN) ?? []).length > words.length * 0.05) yield ["no_language", page.lang ? `it says "${page.lang}"` : "it says none"];
  if (mute.size > 0) yield ["picture_without_words", [...mute].slice(0, 3).join(", ")];
  if (listOf(page.unanswered).length > 0) yield ["no_answer", page.unanswered.slice(0, 3).join(", ")];
  if (page.cut) yield ["cut_off"];
}

/** The addresses of a page that a visitor goes on to. One that is not for everyone leads to more of its kind. */
export function leadsOf(told, at) {
  if (isHidden(told)) return [];
  const found = new Set();
  const add = (href) => {
    const place = placeOf(href, at);
    if (place.kind === "page") found.add(place.address);
  };
  if (told.at) add(told.at);
  each(told.body, (node) => node?.tag === "a" && add(node.href));
  return [...found];
}

export function robotsFor({ site, base, training, names }) {
  const kept = training ? [] : [...names.map((name) => `User-agent: ${name}`), "Disallow: /", ""];
  return ["User-agent: *", "Allow: /", "", ...kept, `Sitemap: ${site}${base}sitemap.xml`, ""].join("\n");
}

/** A path or a pattern as a robot compares it: each sign written in one way. For letters that somebody wrote as `%61` the standard has the letter, and Google does not. */
const asCompared = (text, { letters }) =>
  text
    .replace(/[^\u0000-\u007f]+/g, encodeURIComponent)
    .replace(/%[\da-f]{2}/gi, (sign) => {
      const said = String.fromCharCode(Number.parseInt(sign.slice(1), 16));
      return letters && /[\w.~-]/.test(said) ? said : sign.toUpperCase();
    });

/** Words as a pattern that fits them and nothing else. */
const exactly = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** How far a pattern of a `robots.txt` fits a path; 0 where it does not. */
function reachOf(pattern, path, way) {
  const all = asCompared(pattern, way);
  const ends = all.endsWith("$");
  const parts = (ends ? all.slice(0, -1) : all).split(/\*+/);
  const fits = new RegExp(`^${parts.map(exactly).join(".*")}${ends ? "$" : ""}`, "s");
  return fits.test(asCompared(path, way)) ? all.length : 0;
}

/** What is amiss with a `robots.txt` that somebody else wrote: the lines that shut a page out, and those it lacks. `readers` are those of the search engines, who are to read all of `listed`. */
export function lackedBy(text, { site, base, training, names, readers, listed }) {
  const groups = [];
  const sitemaps = [];
  let open = null;
  for (const line of text.split(/\r?\n/)) {
    const [, field, value] = /^\s*([A-Za-z-]+)\s*:\s*([^#]*?)\s*(?:#.*)?$/.exec(line) ?? [];
    const kind = field?.toLowerCase();
    if (kind === "sitemap") sitemaps.push(value);
    else if (kind === "user-agent") {
      if (!open || open.rules.length > 0) groups.push((open = { names: [], rules: [] }));
      // Behind the name there may be a version or a star. What else stands between two names, such as a delay, does not part them.
      open.names.push(/^(?:\*(?!\S)|[a-z_-]*)/.exec(value.toLowerCase())[0]);
    } else if (["allow", "disallow"].includes(kind) && open) open.rules.push([kind, value]);
  }
  const groupsOf = (name) => groups.filter((group) => group.names.includes(name.toLowerCase()));
  const rulesFor = (name) => (groupsOf(name).length > 0 ? groupsOf(name) : groupsOf("*")).flatMap((group) => group.rules);
  /** Nothing at all is open to them. */
  const isShut = (name) => rulesFor(name).some(([kind, value]) => kind === "disallow" && /^\/\*?$/.test(value)) && !rulesFor(name).some(([kind, value]) => kind === "allow" && value !== "");
  /** The line that shuts them out from a path, or null. Of those that fit it the longest holds, and of two as long the one that lets in. */
  const shutBy = (name, path, way) => {
    const longest = (wanted) => rulesFor(name).filter(([kind]) => kind === wanted).map(([, value]) => ({ value, reach: reachOf(value, path, way) })).reduce((most, next) => (next.reach > most.reach ? next : most), { value: null, reach: 0 });
    const [allow, disallow] = ["allow", "disallow"].map(longest);
    return disallow.reach > allow.reach ? disallow.value : null;
  };
  const lacks = [];
  const shut = new Map();
  // Those without lines of their own go by those for all. When each has its own, the others are the person's business.
  for (const name of new Set(readers.map((reader) => (groupsOf(reader).length > 0 ? reader : "*")))) {
    const lines = new Map();
    for (const path of listed.map((address) => pathOf(address, { base }))) {
      const line = shutBy(name, path, { letters: true }) ?? shutBy(name, path, { letters: false });
      if (line !== null) lines.set(line, [...(lines.get(line) ?? []), path]);
    }
    for (const [line, paths] of lines) {
      const what = `"Disallow: ${line}" shuts out ${paths.slice(0, 5).join(", ")}${paths.length > 5 ? ` and ${paths.length - 5} more` : ""}`;
      shut.set(what, [...(shut.get(what) ?? []), name]);
    }
  }
  for (const [what, agents] of shut) lacks.push(`under ${agents.map((name) => `"User-agent: ${name}"`).join(", ")} ${what}`);
  if (!sitemaps.includes(`${site}${base}sitemap.xml`)) lacks.push(`Sitemap: ${site}${base}sitemap.xml`);
  const welcome = training ? [] : names.filter((name) => !isShut(name));
  if (welcome.length > 0) lacks.push([...welcome.map((name) => `User-agent: ${name}`), "Disallow: /"].join(" / "));
  return lacks;
}

export function sitemapFor(listed, at) {
  const rows = listed.map((address) => `  <url><loc>${escaped(`${at.site}${pathOf(address, at)}`)}</loc></url>`);
  return [`<?xml version="1.0" encoding="UTF-8"?>`, `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">`, ...rows, "</urlset>", ""].join("\n");
}

const NAMED = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
/** What the words between two tags of an XML file say. */
function saidInXml(words) {
  const whole = words.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, (_, inside) => inside.replaceAll("&", "&amp;"));
  return whole.replace(/&(?:#(\d{1,6})|#x([\da-f]{1,5})|(\w+));/gi, (sign, ten, sixteen, name) => (name ? NAMED[name] ?? sign : String.fromCodePoint(ten ? Number(ten) : parseInt(sixteen, 16)))).trim();
}

function wholeAddress(text) {
  try {
    return new URL(text).href.replace(/%[\da-f]{2}/gi, (sign) => sign.toUpperCase());
  } catch {
    return null;
  }
}

/** Which of the listed pages a sitemap that somebody else wrote does not name. */
export function unnamedIn(text, listed, at) {
  const rows = [...text.replace(/<!--[\s\S]*?-->/g, "").matchAll(/<((?:[\w.-]+:)?)url(?:\s[^>]*)?>([\s\S]*?)<\/\1url\s*>/g)].map(([, prefix, inside]) => inside.split(`<${prefix}loc`)[1]);
  const named = new Set(rows.map((row) => wholeAddress(saidInXml(/^(?:\s[^>]*)?>([\s\S]*?)<\//.exec(row ?? "")?.[1] ?? ""))));
  return listed.filter((address) => !named.has(wholeAddress(`${at.site}${pathOf(address, at)}`)));
}

/** The pages with a sentence on each, for whoever reads a site by a list. `name` is that of the app. */
export function listFor(listed, told, { name, ...at }) {
  const plain = (text) => String(text ?? "").replace(/\s+/g, " ").trim().replace(/[\\[\]<>`*_]/g, "\\$&");
  // What the first page says is said here only where that page may be told of.
  const start = isHidden(told.get("/")) ? { title: name } : told.get("/");
  const rows = listed.map((address) => {
    const page = told.get(address);
    const about = plain(metaOf(page, "description"));
    const place = pathOf(address, at).replace(/[()]/g, (sign) => (sign === "(" ? "%28" : "%29"));
    return `- [${plain(page.title) || plain(address)}](${at.site}${place})${about && `: ${about}`}`;
  });
  return [`# ${plain(start.title)}`, "", ...(metaOf(start, "description") ? [`> ${plain(metaOf(start, "description"))}`, ""] : []), "## Pages", "", ...rows, ""].join("\n");
}

/** How the words of a page look until the app has started, and where it cannot. */
export const STYLE = `/* The words of the page, until the app has started. */
#page-text { box-sizing: border-box; position: fixed; inset: 0; overflow: auto; background: inherit; padding: 24px max(24px, calc(50% - 22rem)); font: 17px/1.6 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; }
#page-text :is(p, h1, h2, h3, h4, h5, h6) { white-space: pre-line; }
#page-text a { color: inherit; display: inline-block; }
#page-text img { max-width: 100%; height: auto; }
#status[hidden] ~ #page-text { display: none; }
#status:not([hidden]) { inset: auto 0 0 auto; z-index: 1; }
#status.failed { left: 0; background: inherit; }
`;
