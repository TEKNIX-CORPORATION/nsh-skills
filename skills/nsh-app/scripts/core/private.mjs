/** What must not lie in an app's repository: how to reach a person, numbers of papers and cards, keys. */

const MAIL = /[\p{L}\p{N}._%+-]+@(?!example\.(?:com|org|net)(?!\.?[\p{L}\p{N}-]))[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)+/giu;
const KEYS = [
  /-----BEGIN [A-Z ]*PRIVATE KEY/g,
  /\b(?:sk|pk|rk)[-_][A-Za-z0-9_-]{16,}/g,
  /\bAKIA[0-9A-Z]{16}\b/g,
  /\bAIza[0-9A-Za-z_-]{30,}/g,
  /\b(?:xox[abeoprs]|glpat)-[A-Za-z0-9_-]{16,}/g,
  // A short word, a line and a long row of letters and digits, as many services make them.
  /\b[a-z]{2,10}(?:_[a-z]{2,6})?_(?=[A-Za-z]*\d)[A-Za-z0-9]{30,}/g,
  /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\./g,
];
const DATE = /(?<!\d)(?:\d{1,2}([./-])\d{1,2}\1\d{2,4}|\d{4}([./-])\d{1,2}\2\d{1,2})(?!\d)/g;
const NUMBERS = [
  /\d{12,}/g,
  // Four groups of four, as on a card.
  /(?<!\d)\d{4}([ -])\d{4}\1\d{4}\1\d{4}(?!\d)/g,
  // With the sign of a country, or with the zero that a number at home begins with.
  /(?<![\w.,])(?:\+|00)[1-9](?:[ .()-]{0,2}\d){7,14}(?!\d)/g,
  /(?<![\w.,+-])\(?0[1-9](?:[ .()-]{0,2}\d){7,10}(?!\d)/g,
  /(?<![\w.,])(?:\(\d{3}\) ?|\d{3}[-.])\d{3}[-.]\d{4}(?!\d)/g,
  // Three, three and four, whatever stands between them. A sum has threes to its end.
  /(?<![\w.,])\(?[2-9]\d{2}\)?[ .-][2-9]\d{2}[ .-]\d{4}(?!\d)/g,
];

/** The numbers of the lines that have such a thing in them. */
export function privateLines(text) {
  const isPrivate = (line) => {
    // Copied from a page or a document, a number may have other gaps and hyphens in it that look the same.
    const plain = line.replace(/\p{Zs}/gu, " ").replace(/\p{Pd}/gu, "-").replace(DATE, " ; ");
    return [MAIL, ...KEYS].some((sign) => line.search(sign) >= 0) || NUMBERS.some((sign) => plain.search(sign) >= 0);
  };
  return text.split(/\r?\n/).flatMap((line, at) => (isPrivate(line) ? [at + 1] : []));
}
