/** Edits of a JSON text that touch nothing but what they are about, so that a person's layout stays. */

/** Where everything stands in a JSON text: `{ kind, from, to, items }`, an item of an object with its `key` and where that begins. */
function outline(text) {
  JSON.parse(text);
  let at = 0;
  const blank = () => {
    while (/\s/.test(text[at] ?? "")) at += 1;
  };
  const string = () => {
    const from = at;
    for (at += 1; text[at] !== '"'; ) at += text[at] === "\\" ? 2 : 1;
    at += 1;
    return JSON.parse(text.slice(from, at));
  };
  const value = () => {
    blank();
    const from = at;
    const kind = { "{": "object", "[": "list" }[text[at]] ?? "plain";
    const items = [];
    if (kind !== "plain") {
      at += 1;
      for (blank(); !"}]".includes(text[at]); blank()) {
        if (text[at] === ",") {
          at += 1;
          blank();
        }
        const begins = at;
        let key = null;
        if (kind === "object") {
          key = string();
          blank();
          at += 1;
        }
        items.push({ ...value(), key, begins });
      }
      at += 1;
    } else if (text[at] === '"') string();
    else while (at < text.length && !/[\s,}\]]/.test(text[at])) at += 1;
    return { kind, from, to: at, items };
  };
  return value();
}

/** Of a name that is there twice the last one counts, as it does for whoever reads the text. */
const child = (node, key) => (typeof key === "number" ? node.items[key] : node.kind === "object" ? node.items.filter((item) => item.key === key).at(-1) : undefined);

/** The nodes from the outermost one to the one at `keys`, as far as they are there. */
function way(text, keys) {
  const nodes = [outline(text)];
  for (const key of keys) {
    const next = child(nodes.at(-1), key);
    if (!next) break;
    nodes.push(next);
  }
  return nodes;
}

/** The text with the value at `keys` replaced; null when there is no such value. */
export function withValue(text, keys, replacement) {
  const nodes = way(text, keys);
  const { from, to } = nodes.at(-1);
  return nodes.length > keys.length ? text.slice(0, from) + replacement + text.slice(to) : null;
}

/** The white space a line begins with, and one step of it, as the text has them. */
const indentAt = (text, at) => /^[ \t]*/.exec(text.slice(text.lastIndexOf("\n", at - 1) + 1))[0];
const stepOf = (text) => /\n([ \t]+)\S/.exec(text)?.[1] ?? "  ";

/** One more value at the end of an object or a list, laid out as what is there. */
function append(text, node, key, value) {
  const written = (indent) => {
    const name = key === null ? "" : `${JSON.stringify(key)}:`;
    if (indent === null) return `${name}${JSON.stringify(value)}`;
    const line = text.includes("\r\n") ? "\r\n" : "\n";
    return `${name && `${name} `}${JSON.stringify(value, null, stepOf(text)).replaceAll("\n", `${line}${indent}`)}`;
  };
  const last = node.items.at(-1);
  if (last) {
    const before = node.items.at(-2)?.to;
    // What stands before the last one, without the comma: that goes before the next one, too.
    const gap = text.slice(before === undefined ? node.from + 1 : before, last.begins).replace(/^\s*,/, "");
    return `${text.slice(0, last.to)},${gap}${written(gap.includes("\n") ? gap.slice(gap.lastIndexOf("\n") + 1) : null)}${text.slice(last.to)}`;
  }
  const [open, close] = [text[node.from], text[node.to - 1]];
  // An empty one all by itself, or in a text of several lines, is laid out like any that is written anew.
  const lines = node.from === 0 || /\n/.test(text.trim());
  const line = text.includes("\r\n") ? "\r\n" : "\n";
  const outer = indentAt(text, node.from);
  const inner = lines ? `${line}${outer}${stepOf(text)}${written(outer + stepOf(text))}${line}${outer}` : written(null);
  return `${text.slice(0, node.from)}${open}${inner}${close}${text.slice(node.to)}`;
}

/** Whether a person reading the text and a program may see two different things in it on the way to `keys`. */
const twice = (nodes, keys) => nodes.some((node, at) => node.items.filter((item) => item.key !== null && item.key === keys[at]).length > 1);

/** The text with one more item in the list at `keys`, which is made where there is none; null where something else is in the way. */
export function withItem(text, keys, item) {
  const nodes = way(text, keys);
  if (twice(nodes, keys)) return null;
  const node = nodes.at(-1);
  const missing = keys.slice(nodes.length - 1);
  if (node.kind !== (missing.length > 0 ? "object" : "list")) return null;
  if (missing.length === 0) return append(text, node, null, item);
  return append(text, node, missing[0], missing.slice(1).reduceRight((inner, key) => ({ [key]: inner }), [item]));
}

/** The same for one value of an object that is not there yet. */
export function withMember(text, keys, value) {
  const nodes = way(text, keys);
  const missing = keys.slice(nodes.length - 1);
  if (missing.length === 0 || twice(nodes, keys) || nodes.at(-1).kind !== "object") return null;
  return append(text, nodes.at(-1), missing[0], missing.slice(1).reduceRight((inner, key) => ({ [key]: inner }), value));
}

/** The text without what is at `keys`, and without whatever holds nothing any more once that is gone; "" when that is all of it. */
export function without(text, keys) {
  const nodes = way(text, keys);
  if (nodes.length <= keys.length) return text;
  let depth = nodes.length - 1;
  while (depth > 0 && nodes[depth - 1].items.length === 1) depth -= 1;
  if (depth === 0) return "";
  const { items } = nodes[depth - 1];
  const at = items.findIndex((item) => item.from === nodes[depth].from);
  const [from, to] = at > 0 ? [items[at - 1].to, items[at].to] : [items[0].begins, items[1].begins];
  return text.slice(0, from) + text.slice(to);
}
