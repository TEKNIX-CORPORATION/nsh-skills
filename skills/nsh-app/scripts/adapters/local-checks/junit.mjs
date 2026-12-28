const TAG = /<(\/?)(testcase|failure|error|skipped)((?:\s+[\w:.-]+="[^"]*")*)\s*(\/?)>/g;
const NAMED = { lt: "<", gt: ">", amp: "&", quot: '"', apos: "'" };

const unescaped = (text) =>
  text.replace(/&(?:#x([0-9a-f]{1,6})|#(\d{1,7})|(\w+));/gi, (whole, hex, decimal, name) => {
    if (name) return NAMED[name] ?? whole;
    const code = hex ? Number.parseInt(hex, 16) : Number(decimal);
    return code <= 0x10ffff ? String.fromCodePoint(code) : whole;
  });

const attributes = (text) => Object.fromEntries([...text.matchAll(/([\w:.-]+)="([^"]*)"/g)].map(([, name, value]) => [name, unescaped(value)]));

/**
 * The report `nsh test --junit` writes, as the `files` of its JSON report.
 * Not a reader of XML at large: this writer escapes every angle bracket and
 * quote that is not its own. Null when the text is no whole report.
 */
export function readJunit(text) {
  if (!/<testsuites[\s>]/.test(text) || !/<\/testsuites>\s*$/.test(text)) return null;
  const files = new Map();
  let current = null;
  for (const [, closing, tag, written, alone] of text.matchAll(TAG)) {
    if (closing) {
      if (tag === "testcase") current = null;
      continue;
    }
    const given = attributes(written);
    if (tag === "testcase") {
      const file = given.classname ?? "";
      if (!files.has(file)) files.set(file, { file, tests: [] });
      const test = { name: given.name ?? "", status: "passed" };
      files.get(file).tests.push(test);
      current = alone ? null : { test, entry: files.get(file) };
    } else if (current && tag === "skipped") {
      current.test.status = "skipped";
    } else if (current && tag === "failure") {
      Object.assign(current.test, { status: "failed", failure: { message: given.message ?? "" } });
    } else if (current) {
      // A file that could not be loaded stands there as a test named after itself.
      current.entry.tests = current.entry.tests.filter((item) => item !== current.test);
      current.entry.error = { message: given.message ?? "" };
    }
  }
  return [...files.values()];
}
