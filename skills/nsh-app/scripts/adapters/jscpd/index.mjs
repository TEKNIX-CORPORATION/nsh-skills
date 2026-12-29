import { randomUUID } from "node:crypto";
import { mkdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { pinnedProgram } from "../../lib/pinned.mjs";
import { run } from "../../lib/run.mjs";

/**
 * Names are ignored and texts are not: a list of users and a list of files in
 * the same frame are one block, two screens put together from shared blocks
 * with other labels are not.
 */
const OPTIONS = ["--no-gitignore", "--reporters", "json", "--mode", "weak", "--min-tokens", "25", "--min-lines", "3", "--ignore-identifiers", "--max-gap-lines", "3", "--silent"];

/** The program itself lies in `directory`, and what it is given to read in `workDir`. */
export function createJscpd({ directory, workDir, pin, log, request }) {
  const tool = pinnedProgram({ directory, name: "repeats", pin, request });
  return {
    id: "jscpd",
    capabilities: () => ({ repeats: tool.supported }),

    /** Stretches of code written twice in files below `root`, each read from its line `from` on. */
    async repeats(root, files) {
      if (files.length === 0) return { ok: true, value: [] };
      const ready = await tool.provide();
      if (!ready.ok) return ready;
      const work = path.join(workDir, `repeats-${randomUUID()}`);
      try {
        // Copies, so that no setting or ignore file of the app has a say, and nothing is written into it.
        const copies = path.join(work, "copies");
        for (const { name, from } of files) {
          const copy = path.join(copies, ...name.split("/"));
          mkdirSync(path.dirname(copy), { recursive: true });
          const lines = readFileSync(path.join(root, ...name.split("/")), "utf8").split("\n");
          // Emptied, not removed: the lines keep their numbers.
          writeFileSync(copy, lines.map((line, at) => (at + 1 < from ? "" : line)).join("\n"));
        }
        const args = [realpathSync(copies), ...OPTIONS, "--output", path.join(work, "out")];
        const result = await run(ready.program, args, { cwd: work, timeoutMs: 60_000 });
        let report;
        try {
          report = JSON.parse(readFileSync(path.join(work, "out", "jscpd-report.json"), "utf8"));
        } catch {
          log.write("repeats", `exit ${result.exit}\n${result.stdout.slice(0, 2000)}\n${result.stderr.slice(0, 2000)}`);
          return { ok: false, code: "failed" };
        }
        const known = new Set(files.map(({ name }) => name));
        const placed = ({ name, start, end }) => ({ file: path.relative(realpathSync(copies), path.resolve(realpathSync(copies), name)).split(path.sep).join("/"), from: start, to: end });
        const found = report.duplicates.map((pair) => ({ lines: pair.lines, tokens: pair.tokens, places: [placed(pair.firstFile), placed(pair.secondFile)] }));
        return { ok: true, value: found.filter((item) => item.places.every((place) => known.has(place.file))) };
      } finally {
        rmSync(work, { recursive: true, force: true });
      }
    },
  };
}
