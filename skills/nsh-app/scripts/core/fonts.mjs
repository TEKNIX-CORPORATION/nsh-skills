/** Which typefaces an app names, and whether they are the system's. */

const FILE = /\.(?:ttf|otf|ttc|woff2?)$/i;

/** The family that text is set in: the first one of a list that is there. */
function firstOf(value) {
  const [first] = Array.isArray(value) ? value : [value];
  if (typeof first !== "string") return "";
  const [, quoted, plain] = /^\s*(?:["']([^"']*)["']|([^,]*))/.exec(first) ?? [];
  return (quoted ?? plain ?? "").trim();
}

/** Whether a family is one that the app has to bring along, or that only some machines have. */
export function isOwnFont(value, system) {
  const family = firstOf(value).toLowerCase();
  return family !== "" && !/^(?:var\(|--|inherit$)/.test(family) && !system.includes(family);
}

/** The family that a class such as `font-[Inter]` names, null where it gives a weight or is another class. */
export function familyIn(word) {
  const [, inside] = /^font-\[(.+)\]$/.exec(word) ?? [];
  if (inside === undefined || /^(?:weight:|number:|\d+$|calc\()/.test(inside)) return null;
  return inside.replace(/^family-name:/, "").replaceAll("_", " ");
}

/** The family in `fontFamily: …`, null where that is worked out. */
export function familyGiven(value) {
  const [, , text] = /^\[?\s*(["'`])((?:(?!\1)[^$])*)\1?/.exec(value) ?? [];
  return text ?? null;
}

/** What the manifest and the theme name. */
export const namedFonts = ({ fonts = [] }, system) => fonts.filter(({ value }) => isOwnFont(value, system)).map(({ file, line, name, value }) => ({ rule: "own_font", file, line, detail: `${name}: ${firstOf(value)}`.slice(0, 80), key: name }));

/** The files with typefaces that a file of the app loads, and typefaces it fetches as it runs. */
export function loadedFonts({ links, loads, text = "" }, isPlatform) {
  const lineAt = (at) => (at === undefined ? 1 : text.slice(0, at).split("\n").length);
  const files = [...links, ...loads].filter(({ from }) => FILE.test(from)).map(({ from, at }) => ({ rule: "own_font", line: lineAt(at), detail: from }));
  const fetched = links.filter(({ from, names }) => isPlatform(from) && names.includes("registerFont")).map(({ at }) => ({ rule: "own_font", line: lineAt(at), detail: "registerFont" }));
  return [...files, ...fetched];
}
