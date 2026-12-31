import { randomUUID } from "node:crypto";
import { mkdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { canConfine, confined } from "../../lib/confine.mjs";
import { pinnedProgram } from "../../lib/pinned.mjs";
import { run } from "../../lib/run.mjs";
import { lookOf, lookText } from "./look.mjs";
import { calleeOf, isImport, plain, readExport, readImport } from "./parse.mjs";
import { ruleText } from "./rules.mjs";

const UNFILTERED = ["hidden", "dot", "vcs", "exclude", "global", "parent"].flatMap((kind) => ["--no-ignore", kind]);
const MOST_OUTPUT = 200 * 1024 * 1024;

/** `import("x").Name`, a type written where it is used; the scanner's grammar does not know all of its forms. */
const INLINE_TYPE = /\bimport\((["'])([\w@./-]+)\1\)(?=\.[A-Z])/g;
/** What may stand between two words of the code. There is one way only to read each comment, or a long row of them would be read in all ways there are. */
const BETWEEN = String.raw`(?:\s|/\*[^*]*\*+(?:[^/*][^*]*\*+)*/|//[^\n\r\u2028\u2029]*[\n\r\u2028\u2029])*`;
/** `import("x")` up to the name of what it loads, and that name. One that is put together as it runs is none. */
const LATER = new RegExp(String.raw`^(import${BETWEEN}\(${BETWEEN}(["'\x60]))((?:(?!\2|\$\{)[^\\\n])+)\2${BETWEEN}[,)]`);
const WORDS = /[\p{ID_Start}$_][\p{ID_Continue}$\u200c\u200d]*/gu;

function addExport(facts, imported, part, before) {
  const read = readExport(part.text);
  if (!read) {
    facts.odd = true;
    return;
  }
  if (read.link) facts.links.push({ ...read.link, at: before(part) + read.link.at });
  for (const item of read.names) {
    if (item.type) {
      facts.exports.push({ name: item.name, type: true });
      continue;
    }
    const source = read.local ? imported[item.original] : undefined;
    facts.exports.push(source ? { name: item.name, from: source.from, original: source.original } : { name: item.name, from: item.from, original: item.original ?? item.name });
  }
}

/** Only blank text is left between the statements that were matched. */
function covers(parts, source) {
  let at = 0;
  for (const { start, end } of parts) {
    if (source.subarray(at, start).toString("utf8").replace(/^\uFEFF/, "").trim() !== "") return false;
    at = Math.max(at, end);
  }
  return source.subarray(at).toString("utf8").trim() === "";
}

/** Gives each match its place in the text: the scanner counts bytes. */
function place(matches, source) {
  let bytes = 0;
  let at = 0;
  for (const match of matches.sort((a, b) => a.start - b.start)) {
    at += source.subarray(bytes, match.start).toString("utf8").length;
    bytes = match.start;
    match.at = at;
  }
}

/** The same text with inline types as plain words of the same length, and what they named. */
export function plainly(text) {
  const named = [];
  const plain = text.replace(INLINE_TYPE, (all, _quote, from) => {
    named.push(from);
    return "_".repeat(all.length);
  });
  return { plain, named };
}

/** How much text there is before a match. Asked from the top to the bottom it reads everything once. */
function lengths(source) {
  let at = 0;
  let length = 0;
  return ({ start }) => {
    if (start < at) at = length = 0;
    length += source.subarray(at, start).toString("utf8").length;
    at = start;
    return length;
  };
}

/** Turns the matches of one file into facts; `source` is the bytes they were found in, `named` the modules its inline types name. */
export function factsOf(matches, source, named = []) {
  const grouped = new Map();
  for (const match of matches) {
    if (!grouped.has(match.id)) grouped.set(match.id, []);
    grouped.get(match.id).push(match);
  }
  for (const list of grouped.values()) list.sort((a, b) => a.start - b.start || b.end - a.end);
  const of = (id) => grouped.get(id) ?? [];
  const parts = of("part");
  const facts = { complete: false, odd: false, links: [], loads: [], exports: [], imported: Object.create(null), parts: [] };
  const before = lengths(source);
  // A file can switch the scanner off for a line, so one that tries is not read at all.
  facts.complete = of("file").length === 1 && !source.includes("ast-grep-ignore") && covers(parts, source);
  facts.odd = ["odd", "escaped"].some((id) => of(id).length > 0);

  for (const match of of("dynamic")) {
    const [, start, , from] = LATER.exec(match.text) ?? [];
    if (from) facts.loads.push({ from, at: before(match) + start.length });
    // Nobody can say what is loaded there.
    else facts.odd = true;
  }
  // Written outside a type it would load the module, so it counts as a load.
  for (const from of new Set(named)) facts.links.push({ from, names: [], types: [], whole: false, typeOnly: false, exportsAll: false });
  for (const part of parts.filter(isImport)) {
    const read = readImport(part.text);
    if (!read) {
      facts.odd = true;
      continue;
    }
    const { from, names, types, whole, typeOnly, locals, pairs = [] } = read;
    facts.links.push({ from, names, types, whole, typeOnly, exportsAll: false, at: before(part) + read.at });
    if (typeOnly) continue;
    for (const local of locals) facts.imported[local] = { from, original: "*" };
    for (const pair of pairs) facts.imported[pair.name] = { from, original: pair.original };
  }

  for (const part of parts) {
    if (isImport(part) || /^(\/[/*]|#!)/.test(part.text)) continue;
    if (/^export\b/.test(part.text)) addExport(facts, facts.imported, part, before);
    const own = (id) => of(id).filter((match) => match.start >= part.start && match.end <= part.end).map((match) => match.text);
    const names = own("declared");
    if (/^export\s+default\b/.test(plain(part.text))) names.push("default");
    const declares = names.length > 0 || /^(export\s+)?(declare\s+)?(type|interface|enum)\b|^export\s*(type\s*)?[{*]|^;/.test(part.text);
    facts.parts.push({
      line: part.line,
      lastLine: part.lastLine,
      names: [...new Set(names)],
      gives: own("handed")[0] ?? null,
      words: [...new Set(part.text.match(WORDS))],
      globals: [...new Set(own("global"))].filter((name) => facts.imported[name] === undefined),
      calls: [...new Set(own("loadCall").map(calleeOf))],
      acts: !declares || own("loadAct").length > 0,
      urls: [...new Set(own("url"))],
    });
  }
  const declared = new Set(facts.parts.flatMap((part) => part.names));
  for (const part of facts.parts) part.globals = part.globals.filter((name) => !declared.has(name));
  return facts;
}

/** The program itself lies in `directory`, and what it is given to read in `workDir`. */
export function createAstGrep({ directory, workDir, pin, log, request }) {
  const tool = pinnedProgram({ directory, name: "scanner", pin, request });

  /** Every match of these rules in the files named, by file, with the bytes that were read. */
  async function matchesIn(root, names, rules, { confine }) {
    const ready = await tool.provide();
    if (!ready.ok) return ready;
    const { program } = ready;
    const work = path.join(workDir, `scan-${randomUUID()}`);
    try {
      mkdirSync(work, { recursive: true });
      const ruleFile = path.join(work, "rules.yml");
      writeFileSync(ruleFile, rules);
      const target = realpathSync(root);
      const copies = path.join(realpathSync(work), "plain");
      mkdirSync(copies);
      const files = new Map();
      for (const name of names) {
        const source = readFileSync(path.join(target, ...name.split("/")));
        const text = source.toString("utf8");
        const { plain, named } = plainly(text);
        const copied = named.length > 0 || !confine;
        files.set(name, { matches: [], text, source: copied ? Buffer.from(plain) : source, named });
        if (!copied) continue;
        const copy = path.join(copies, ...name.split("/"));
        mkdirSync(path.dirname(copy), { recursive: true });
        writeFileSync(copy, plain);
      }
      // An app's directory holds far more than its sources, so only the copies of those are read.
      const places = confine ? [target, copies] : [copies];
      const args = ["scan", "--rule", ruleFile, "--json=compact", "--threads", "4", ...UNFILTERED, ...places];
      const [command, words] = confine ? confined(program, args, { read: [program, work, target] }) : [program, args];
      const result = await run(command, words, { cwd: work, timeoutMs: 60_000, sink: path.join(work, "out.json"), most: MOST_OUTPUT });
      let matches = null;
      try {
        // A warning may come before the list; the list is one line.
        matches = JSON.parse(result.stdout.slice(Math.max(0, result.stdout.indexOf("[{"))));
      } catch {
        // Told below, with all else that is no answer.
      }
      // A scanner in trouble prints a list as well, of nothing or of what it had found by then. None of our rules is one that it ends with an error for.
      if (result.exit !== 0 || result.timedOut || !Array.isArray(matches)) {
        log.write("scan", `exit ${result.exit}\n${result.stdout.slice(0, 4000)}`);
        return { ok: false, code: "failed" };
      }
      for (const match of matches) {
        const copied = !path.relative(copies, match.file).startsWith("..");
        const file = files.get(path.relative(copied ? copies : target, match.file).split(path.sep).join("/"));
        if (!file || copied !== (!confine || file.named.length > 0)) continue;
        const { byteOffset, start, end } = match.range;
        file.matches.push({ id: match.ruleId.replace(/-tsx?$/, ""), text: match.text, start: byteOffset.start, end: byteOffset.end, line: start.line + 1, lastLine: end.line + 1 });
      }
      for (const { matches: own, source } of files.values()) place(own, source);
      return { ok: true, value: files };
    } finally {
      rmSync(work, { recursive: true, force: true });
    }
  }

  return {
    id: "ast-grep",
    capabilities: () => ({ scan: canConfine() && tool.supported, look: tool.supported }),

    /** Facts about every TypeScript file named, read from disk below `root`. Nothing of it is trusted. */
    async scan(root, names) {
      const found = await matchesIn(root, names, ruleText(), { confine: true });
      if (!found.ok) return found;
      return { ok: true, value: new Map([...found.value].map(([name, file]) => [name, factsOf(file.matches, file.source, file.named)])) };
    },

    /** The same about the user's own app, and what its interface is written with. */
    async look(root, names) {
      if (names.length === 0) return { ok: true, value: new Map() };
      const found = await matchesIn(root, names, `${ruleText()}\n---\n${lookText()}`, { confine: false });
      if (!found.ok) return found;
      const read = (file) => ({ ...factsOf(file.matches, file.source, file.named), look: lookOf(file.matches), text: file.text });
      return { ok: true, value: new Map([...found.value].map(([name, file]) => [name, read(file)])) };
    },
  };
}
