#!/usr/bin/env node
/**
 * For whoever maintains the skill: writes data/catalog.json, which machines
 * that cannot check libraries themselves rely on.
 *
 *   node tools/ship-catalog.mjs <types of the native library>.d.ts <its version>
 */
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { examine } from "../skills/nsh-app/scripts/core/discovery.mjs";
import { locateToolchain } from "../skills/nsh-app/scripts/core/update.mjs";
import { compose } from "../skills/nsh-app/scripts/composition.mjs";

const target = new URL("../skills/nsh-app/data/catalog.json", import.meta.url);
const [types, version] = process.argv.slice(2);
if (!types || !/^\d+\.\d+\.\d+$/.test(version ?? "")) {
  console.error("usage: ship-catalog.mjs <library.d.ts> <version>");
  process.exit(1);
}

const composed = compose({ home: path.dirname(path.dirname(fileURLToPath(target))) });
const deps = { ...composed, ...composed.discovery() };
const { info } = await locateToolchain(deps.toolchains);
const libraries = [];
for (const { id, name, commit, native } of deps.chosen) {
  const repository = await deps.index.repository(name);
  if (!repository.ok || repository.value.id !== id) throw new Error(`${name}: ${repository.code ?? "another repository has this name"}`);
  if (native) {
    const module = name.split("/")[1];
    const names = [...readFileSync(types, "utf8").matchAll(/^\s*export (?:declare )?(?:const|function|class) ([A-Z][A-Za-z0-9]+)/gm)].map((match) => match[1]);
    const components = [...new Set(names)].filter((item) => /[a-z]/.test(item)).sort().map((item) => ({ name: item, specifier: module }));
    libraries.push({ id, repository: name, module, version, native: true, components });
    continue;
  }
  const verdict = await examine(deps, { name, commit }, info);
  if (verdict.status !== "usable") throw new Error(`${name}: ${verdict.status} ${verdict.code}`);
  libraries.push({ id, repository: name, module: verdict.module, commit, components: verdict.components, files: verdict.files });
}

const rows = libraries.map(({ components, files, ...rest }) => {
  const list = (items) => items.map((item) => `        ${JSON.stringify(item)}`).join(",\n");
  const parts = [JSON.stringify(rest, null, 2).slice(2, -2).replace(/^/gm, "    ")];
  parts.push(`      "components": [\n${list(components)}\n      ]`);
  if (files) parts.push(`      "files": {\n${Object.entries(files).map(([file, hash]) => `        ${JSON.stringify(file)}: ${JSON.stringify(hash)}`).join(",\n")}\n      }`);
  return `    {\n${parts.join(",\n")}\n    }`;
});
const about = "What the chosen libraries offer, checked when this file was made. Made by tools/ship-catalog.mjs.";
writeFileSync(target, `{\n  "about": ${JSON.stringify(about)},\n  "checkedWith": ${JSON.stringify(info.version)},\n  "libraries": [\n${rows.join(",\n")}\n  ]\n}\n`);
JSON.parse(readFileSync(target, "utf8"));
for (const item of libraries) console.log(item.repository, item.components.length, "components");
