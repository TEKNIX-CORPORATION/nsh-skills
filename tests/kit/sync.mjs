import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const kitDir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(kitDir, "../..");
const sourceUiDir = path.join(repoRoot, "skills/nsh-app/assets/ui");

const { files: sharedFiles } = JSON.parse(fs.readFileSync(path.join(repoRoot, "skills/nsh-app/data/kit.json"), "utf8"));

const fixtures = [
  { name: "nsh-ui", primitives: "primitives.nsh-ui.tsx" },
  { name: "tsx-base", primitives: "primitives.tsx-base.tsx" },
];

for (const fixture of fixtures) {
  const targetDir = path.join(kitDir, fixture.name, "src/ui");
  fs.rmSync(targetDir, { recursive: true, force: true });
  fs.mkdirSync(targetDir, { recursive: true });
  for (const file of sharedFiles) {
    fs.copyFileSync(path.join(sourceUiDir, file), path.join(targetDir, file));
  }
  fs.copyFileSync(
    path.join(sourceUiDir, fixture.primitives),
    path.join(targetDir, "primitives.tsx"),
  );
}

const tsxBaseFixtureDir = path.join(kitDir, "tsx-base");
const tsxBaseManifestPath = path.join(tsxBaseFixtureDir, "nsh.json");
const tsxBaseDir = process.env.TSX_BASE_DIR;

/** Where the library lies: as given, or as it was given the last time. */
function libraryPath() {
  if (tsxBaseDir) return path.relative(tsxBaseFixtureDir, path.resolve(tsxBaseDir)).split(path.sep).join("/");
  if (!fs.existsSync(tsxBaseManifestPath)) throw new Error("TSX_BASE_DIR must be set to generate tests/kit/tsx-base/nsh.json");
  return JSON.parse(fs.readFileSync(tsxBaseManifestPath, "utf8")).dependencies["tyray-nsh-ui"].path;
}

// Written every time: the tests know this version by heart, and one from an earlier run would not be it.
const manifest = {
  name: "kit-tsx-base",
  id: "com.example.kit.tsxbase",
  version: "5.0.3-beta.2",
  build: 118,
  nsh: ">=0.11, <0.13",
  dependencies: {
    "tyray-nsh-ui": { path: libraryPath() },
  },
};
fs.writeFileSync(tsxBaseManifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
