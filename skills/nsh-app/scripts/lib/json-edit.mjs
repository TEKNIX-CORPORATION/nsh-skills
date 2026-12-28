/** Where the value at `keys` stands in a JSON text, or null. The rest of the text is not touched by an edit, so a person's layout stays. */
function spanOf(text, keys) {
  let at = 0;
  const blank = () => {
    while (/\s/.test(text[at] ?? "")) at += 1;
  };
  const string = () => {
    const from = at;
    at += 1;
    while (at < text.length && text[at] !== '"') at += text[at] === "\\" ? 2 : 1;
    at += 1;
    return JSON.parse(text.slice(from, at));
  };
  /** Goes over one value; `left` are the keys still to follow, null when this branch is not the one. */
  const value = (left) => {
    blank();
    const from = at;
    let found = null;
    const open = text[at];
    if (open === "{" || open === "[") {
      const close = open === "{" ? "}" : "]";
      at += 1;
      for (blank(); at < text.length && text[at] !== close; blank()) {
        if (text[at] === ",") {
          at += 1;
          continue;
        }
        let next = null;
        if (open === "{") {
          const key = string();
          blank();
          at += 1;
          if (left?.length > 0 && key === left[0]) next = left.slice(1);
        }
        found = value(next) ?? found;
      }
      at += 1;
    } else if (open === '"') string();
    else while (at < text.length && !/[\s,}\]]/.test(text[at])) at += 1;
    return left?.length === 0 ? [from, at] : found;
  };
  return value(keys);
}

/** The text with the value at `keys` replaced; null when there is no such value. */
export function withValue(text, keys, replacement) {
  JSON.parse(text);
  const span = spanOf(text, keys);
  return span && text.slice(0, span[0]) + replacement + text.slice(span[1]);
}
