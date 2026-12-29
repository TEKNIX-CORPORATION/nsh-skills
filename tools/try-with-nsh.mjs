#!/usr/bin/env node
/**
 * For whoever maintains the skill: does what an agent does, with a real NSH, on
 * a machine that has nothing yet. Everything lies in a folder of its own, so
 * that the NSH of whoever runs this is neither used nor changed.
 *
 *   node tools/try-with-nsh.mjs [folder of the skill]
 *
 * It takes some minutes: the app with Rust in it is compiled.
 */
import path from "node:path";
import { fileURLToPath } from "node:url";
import { tryWithNsh } from "./release/trial.mjs";

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const skill = path.resolve(process.argv[2] ?? fileURLToPath(new URL("../skills/nsh-app", import.meta.url)));
  const result = await tryWithNsh({ skill, say: (line) => console.log(line) });
  console.log(result.ok ? `works with NSH ${result.version}` : `does not work: ${result.why}\n${result.about ?? ""}\nwhat there is to see: ${result.box}`);
  process.exitCode = result.ok ? 0 : 1;
}
