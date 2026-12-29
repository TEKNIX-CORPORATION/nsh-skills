/** Findings of any step, held against those that were there before. */

const MOST_LINES = 8;
export const MOST_SHOWN = 30;
const ORDER = ["rules", "update", "check", "build", "test", "audit", "fit"];

export const keyOf = (finding) => JSON.stringify([finding.step, finding.rule, finding.file, finding.key ?? finding.text]);

/** Findings that were not there before: the same one twice counts twice. */
export function newOnes(findings, before) {
  const left = new Map(Object.entries(before));
  return findings.filter((finding) => {
    const key = keyOf(finding);
    const count = left.get(key) ?? 0;
    if (count > 0) left.set(key, count - 1);
    return count === 0;
  });
}

export function counted(findings) {
  const counts = {};
  for (const finding of findings) counts[keyOf(finding)] = (counts[keyOf(finding)] ?? 0) + 1;
  return counts;
}

/** Tests that passed before and neither pass nor fail now: they are gone, or go by another name. */
export function lostTests(before, { passed = [], findings }) {
  const passing = new Set((passed ?? []).map(({ file, name }) => `${file}\n${name}`));
  const accounted = ({ file, name }) => findings.some((item) => item.file === file && (item.rule === "test_file_failed" || item.test === name));
  return before.filter((item) => !passing.has(`${item.file}\n${item.name}`) && !accounted(item));
}

/** Tests by name, and where those are too many by the file they were in: none is left out, as this is said once. */
export function shownTests(tests) {
  if (tests.length <= MOST_SHOWN) return tests.map(({ file, name }) => `${file}: ${name}`);
  const files = new Map();
  for (const { file } of tests) files.set(file, (files.get(file) ?? 0) + 1);
  return [...files].map(([file, count]) => `${file}: ${count} ${count === 1 ? "test" : "tests"}`);
}

/** Told once with all its lines, however often it was found. */
export function shown(findings) {
  const groups = new Map();
  for (const { step, rule, severity, file, line, text } of [...findings].sort((a, b) => ORDER.indexOf(a.step) - ORDER.indexOf(b.step))) {
    const key = JSON.stringify([step, rule, file, text]);
    if (!groups.has(key)) groups.set(key, { step, rule, severity, file, lines: [], count: 0, text });
    const group = groups.get(key);
    group.count += 1;
    if (line !== null && group.lines.length < MOST_LINES && !group.lines.includes(line)) group.lines.push(line);
  }
  return [...groups.values()];
}
