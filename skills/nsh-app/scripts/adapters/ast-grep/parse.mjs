const WORD = "[A-Za-z_$][\\w$]*";
const FROM = /\bfrom\s*(["'])([^"'\\]*)\1\s*;?\s*$/d;

function named(text) {
  const names = [];
  for (const part of text.split(",").map((item) => item.trim()).filter(Boolean)) {
    const match = new RegExp(`^(type\\s+)?(${WORD})(?:\\s+as\\s+(${WORD}))?$`).exec(part);
    if (!match) return null;
    // `type` may itself be the name.
    names.push({ original: match[2], name: match[3] ?? match[2], type: match[1] !== undefined });
  }
  return names;
}

/** Without its comments, and with all the rest in its place. */
export const plain = (text) => text.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, (all) => " ".repeat(all.length)).trimEnd();
/** What begins like an import and is a line of code that runs: `import("x")`, `import.meta`. */
const RUNS = /^import\s*(?:\(|\.\s*meta\b)/;
/** Whether a part of a file is an import of it. */
export const isImport = ({ text }) => /^import\b/.test(text) && !RUNS.test(plain(text));
/** Where a statement says what it loads, and what that is. */
const source = (match) => match && { from: match[2], at: match.indices[2][0] };
const onlyTypes = (names) => names.filter((item) => item.type).map((item) => item.original);

/** One import statement; null when it is written in a way not understood here. */
export function readImport(raw) {
  const text = plain(raw);
  const bare = source(/^import\s*(["'])([^"'\\]*)\1\s*;?$/d.exec(text));
  if (bare) return { ...bare, names: [], types: [], locals: [], whole: false, typeOnly: false };
  const to = source(FROM.exec(text));
  const clause = /^import\s+([\s\S]*?)\s*\bfrom\s*["']/.exec(text)?.[1];
  if (!to || clause === undefined) return null;
  const typeOnly = /^type\s+(?!from\b)[\w$*{]/.test(clause);
  const body = typeOnly ? clause.replace(/^type\s+/, "") : clause;
  const braces = /\{([\s\S]*)\}/.exec(body);
  const names = braces ? named(braces[1]) : [];
  if (names === null) return null;
  const rest = body.replace(/\{[\s\S]*\}/, "").split(",").map((item) => item.trim()).filter(Boolean);
  const locals = names.filter((item) => !item.type).map((item) => item.name);
  let whole = false;
  for (const item of rest) {
    const star = new RegExp(`^\\*\\s+as\\s+(${WORD})$`).exec(item);
    if (!star && !new RegExp(`^${WORD}$`).test(item)) return null;
    whole = whole || star !== null;
    locals.push(star ? star[1] : item);
    if (!star) names.push({ original: "default", name: item, type: false });
  }
  const values = names.filter((item) => !item.type);
  return { ...to, names: values.map((item) => item.original), types: onlyTypes(names), pairs: values, locals, whole, typeOnly: typeOnly || (values.length === 0 && names.length > 0 && !whole) };
}

const typesIn = (text) => (named(/\{([\s\S]*?)\}/.exec(text)?.[1] ?? "") ?? []).map((item) => ({ ...item, type: true }));

/** One export statement: the names it gives, where from, or null when not understood. */
export function readExport(raw) {
  const text = plain(raw);
  const to = source(FROM.exec(text));
  const from = to?.from;
  if (/^export\s+type\s*(\*|\{)/.test(text)) {
    const types = typesIn(text);
    return { names: types.map(({ name }) => ({ name, type: true })), link: to && { ...to, names: [], types: onlyTypes(types), whole: /^export\s+type\s*\*/.test(text), typeOnly: true, exportsAll: false } };
  }
  if (/^export\s*\*/.test(text)) {
    if (from === undefined) return null;
    const space = new RegExp(`^export\\s*\\*\\s*as\\s+(${WORD})\\s+from`).exec(text);
    const link = { ...to, names: [], types: [], whole: true, typeOnly: false, exportsAll: !space };
    return { names: space ? [{ name: space[1], from, original: "*" }] : [], link };
  }
  const braces = /^export\s*\{([\s\S]*?)\}\s*(?:from\b[\s\S]*)?;?$/.exec(text);
  if (braces) {
    const names = named(braces[1]);
    if (names === null) return null;
    const values = names.filter((item) => !item.type);
    const link = to && { ...to, names: values.map((item) => item.original), types: onlyTypes(names), whole: false, typeOnly: values.length === 0, exportsAll: false };
    return { names: names.map((item) => ({ name: item.name, from, original: item.original, type: item.type })), link, local: from === undefined };
  }
  const type = new RegExp(`^export\\s+(?:declare\\s+)?(?:interface|type)\\s+(${WORD})`).exec(text);
  if (type) return { names: [{ name: type[1], type: true }], link: null };
  if (/^export\s+default\b/.test(text)) return { names: [{ name: "default" }], link: null };
  const value = new RegExp(`^export\\s+(?:async\\s+)?(?:function\\s*\\*?|const|let|var|(?:abstract\\s+)?class|(?:const\\s+)?enum)\\s+(${WORD})`).exec(text);
  return value ? { names: [{ name: value[1] }], link: null } : null;
}

/** What a call made while a file loads calls, or "unknown". */
export function calleeOf(text) {
  const match = new RegExp(`^(?:new\\s+)?(${WORD}(?:\\.${WORD})*)\\s*(?:<[^()]*>)?\\s*\\(`).exec(text);
  return match ? match[1] : "unknown";
}
