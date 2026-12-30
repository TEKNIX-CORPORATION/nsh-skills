#!/usr/bin/env node
/**
 * For whoever maintains the skill: takes pages from another project, as they
 * are at the commit that was read. Which ones, and what is left out of them,
 * is in take-pages/sets.mjs.
 *
 *   git clone https://github.com/<repository of the set> <folder>
 *   node tools/take-pages.mjs <set> <folder>
 *
 * For a newer version read first what has changed there: these pages go to
 * agents, and somebody else has written them. Then write its commit into the
 * set.
 */
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Stop, takePages } from "./take-pages/core.mjs";
import { SETS } from "./take-pages/sets.mjs";

const [name, clone] = process.argv.slice(2);
const set = Object.hasOwn(SETS, name ?? "") ? SETS[name] : null;
if (!set || !clone) {
  console.error(`usage: take-pages.mjs <${Object.keys(SETS).join("|")}> <clone of the other project>`);
  process.exit(1);
}
try {
  const files = takePages({ set, clone, target: fileURLToPath(new URL(`../skills/nsh-app/${set.target}/`, import.meta.url)).replace(/[\\/]$/, "") });
  console.log(set.repository, set.commit.slice(0, 7), files.size, "files", path.normalize(set.target));
} catch (error) {
  if (!(error instanceof Stop)) throw error;
  console.error(`nothing was changed: ${error.message}`);
  process.exit(1);
}
