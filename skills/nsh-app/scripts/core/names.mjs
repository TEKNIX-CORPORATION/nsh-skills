/** What components are called: the same thing goes by several names, and a longer name says what it is at its end. */

export const plain = (name) => name.toLowerCase().replace(/[^a-z0-9]/g, "");

/** Names that mean the same thing, the asked one first. */
export function namesFor(need, groups) {
  const asked = plain(need);
  const group = groups.find((names) => names.some((name) => plain(name) === asked)) ?? [];
  return [...new Set([asked, ...group.map(plain)])];
}

/** The first of a list that goes by one of these names, the first name before the others. */
export function called(list, names, nameOf = (item) => item.name) {
  for (const wanted of names) {
    const found = list.find((item) => plain(nameOf(item)) === wanted);
    if (found) return found;
  }
  return null;
}

const wordsOf = (name) => (name.match(/[A-Z]+(?![a-z])|[A-Z][a-z]*|[a-z]+|\d+/g) ?? []).map((word) => word.toLowerCase());

/**
 * What a component is, going by its name: first what it is called itself, then
 * every ending that names one of the usual kinds, the longest first. Each is
 * the list of names for one thing.
 */
export function kindsOf(name, { groups, kinds }) {
  const words = wordsOf(name);
  const usual = new Set(kinds.map(plain));
  const endings = words.slice(1).map((_, at) => words.slice(at + 1).join("")).filter((ending) => usual.has(ending));
  return [name, ...endings].map((item) => namesFor(item, groups));
}

/** What a component of these names may be put together from: another of its kind, or what does the same work in another shape. */
export const standsOn = (names, { foundations }) => [...names, ...Object.entries(foundations).flatMap(([name, others]) => (names.includes(plain(name)) ? others.map(plain) : []))];

/** Whether two names have a word in common, such as `SeatMap` and `SeatPlan`. */
export const akin = (one, other) => wordsOf(one).some((word) => word.length > 2 && wordsOf(other).includes(word));

/** Whether a component of this name is one of these, or a part of one: `TableRow` and `BaseTable` for a table. */
export function isOneOf(name, wanted) {
  const words = wordsOf(name);
  return words.some((_, at) => wanted.includes(words.slice(at).join("")) || wanted.includes(words.slice(0, at + 1).join("")));
}
