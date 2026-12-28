const NAMED = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
/** Not for reading: skipped with all that is in them. */
const SKIPPED = new Set(["script", "style", "svg", "button", "nav", "footer"]);
/** Only their own end closes these; what looks like a tag inside is text. */
const RAW = new Set(["script", "style"]);
const BLOCKS = new Set(["p", "ul", "ol", "table", "tr", "div", "br", "header", "section"]);
const RELEASE = /^nsh v(\d+\.\d+\.\d+)/;

const decoded = (text) =>
  text.replace(/&(?:#(\d{1,8})|#x([0-9a-f]{1,8})|([a-z]{1,8}));/gi, (all, decimal, hex, name) => {
    if (name) return NAMED[name.toLowerCase()] ?? all;
    const code = decimal ? Number(decimal) : Number.parseInt(hex, 16);
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : "";
  });

/** A page as its pieces, in one pass however broken it is: `{ text }`, or `{ tag, closing }`. */
function* pieces(page) {
  const lower = page.toLowerCase();
  let at = 0;
  while (at < page.length) {
    const open = page.indexOf("<", at);
    if (open < 0 || open > at) yield { text: page.slice(at, open < 0 ? undefined : open) };
    if (open < 0) return;
    const comment = page.startsWith("<!--", open);
    const end = page.indexOf(comment ? "-->" : ">", open);
    if (end < 0) return;
    at = end + (comment ? 3 : 1);
    if (comment) continue;
    const [, closing, tag] = /^<(\/?)([a-z][a-z0-9]*)/.exec(lower.slice(open, open + 40)) ?? [];
    if (!tag) continue;
    yield { tag, closing: closing === "/" };
    if (RAW.has(tag) && !closing) {
      at = lower.indexOf(`</${tag}`, at);
      if (at < 0) return;
    }
  }
}

/** The releases a page tells of, newest first as it has them, each as plain text: `[{ version, text }]`. */
export function releasesIn(page) {
  const found = [];
  let parts = [];
  let title = null;
  let skipped = null;
  let code = false;
  const say = (text) => parts.push(text);
  const finish = () => {
    const text = parts.join("").replace(/[ \t]+$/gm, "").replace(/\n{3,}/g, "\n\n");
    // Before the first heading there is only a date and a link.
    if (found.length > 0) found.at(-1).text = text.slice(Math.max(0, text.indexOf("### "))).trim();
    parts = [];
  };
  for (const { text, tag, closing } of pieces(page)) {
    if (skipped) {
      if (tag !== skipped.tag) continue;
      skipped.depth += closing ? -1 : 1;
      if (skipped.depth === 0) skipped = null;
    } else if (text !== undefined) {
      if (title !== null) title += decoded(text);
      else if (code) say(decoded(text));
      else {
        const words = text.replace(/\s+/g, " ");
        // Between two blocks a break in the page's source is no space.
        say(decoded(/(\n|\| )$/.test(parts.at(-1) ?? "\n") ? words.trimStart() : words));
      }
    } else if (SKIPPED.has(tag)) {
      if (!closing) skipped = { tag, depth: 1 };
    } else if (tag === "h2") {
      if (!closing) title = "";
      else if (title !== null) {
        const version = RELEASE.exec(title.trim())?.[1];
        if (version) {
          finish();
          found.push({ version, text: "" });
        } else say(`\n\n### ${title.trim()}\n`);
        title = null;
      }
    } else if (tag === "pre") {
      say(closing ? "\n```\n\n" : "\n\n```\n");
      code = !closing;
    } else if (code) continue;
    else if (tag === "code") say("`");
    else if (/^h[1-6]$/.test(tag)) say(closing ? "\n" : "\n\n### ");
    else if (tag === "li") say(closing ? "" : "\n- ");
    else if (tag === "td" || tag === "th") say(closing ? " | " : "");
    else if (BLOCKS.has(tag) && !(tag === "tr" && closing)) say("\n");
  }
  finish();
  return found;
}
