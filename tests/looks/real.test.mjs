/**
 * The looks with a real toolchain: in a new app, from the package as others
 * get it, and with every screen of their sample apps. It takes some minutes:
 *
 *   NSH_BIN=<path to nsh> node --test tests/looks/real.test.mjs
 *
 * With TSX_BASE_DIR, the folder of the second library, also on that one.
 */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { createAstGrep } from "../../skills/nsh-app/scripts/adapters/ast-grep/index.mjs";
import { createLocalApp } from "../../skills/nsh-app/scripts/adapters/local-app/index.mjs";
import { createLocalFit } from "../../skills/nsh-app/scripts/adapters/local-fit/index.mjs";
import { fitStep } from "../../skills/nsh-app/scripts/core/fit.mjs";
import { canConfine } from "../../skills/nsh-app/scripts/lib/confine.mjs";
import { filesOf } from "../../skills/nsh-app/scripts/lib/files-of.mjs";
import { pack, unpack } from "../../skills/nsh-app/scripts/lib/package.mjs";
import { example, LIBRARIES, sample, SKILL } from "./assemble.mjs";
import { missing } from "./coverage.mjs";

const toolchain = process.env.NSH_BIN;
const data = (name) => JSON.parse(readFileSync(path.join(SKILL, "data", `${name}.json`), "utf8"));
const LOOKS = readdirSync(path.join(SKILL, "assets", "looks"));
/** Whatever the page of a look shows, it can be opened and says its title. */
const OPENS = 'import { expect, open, test } from "nsh/test";\ntest("it opens", async () => {\n  const app = await open("./App.tsx");\n  await app.waitFor("role:header");\n  await app.waitFor("id:chart");\n  expect(app.count("role:tab")).toBe(2);\n});\n';

const nsh = (root, ...words) => {
  const { status, stdout, stderr } = spawnSync(toolchain, words, { cwd: root, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  assert.equal(status, 0, `${words.join(" ")}: ${stdout}${stderr}`);
  return `${stdout}${stderr}`;
};
async function aside(work) {
  const box = realpathSync(mkdtempSync(path.join(tmpdir(), "nsh look ")));
  try {
    return await work(box);
  } finally {
    rmSync(box, { recursive: true, force: true });
  }
}
/** The skill as it comes out of its package. */
function brought(box) {
  const skill = path.join(box, "skill");
  for (const [name, bytes] of unpack(pack(filesOf(SKILL))).value) {
    mkdirSync(path.dirname(path.join(skill, name)), { recursive: true });
    writeFileSync(path.join(skill, name), bytes);
  }
  return skill;
}
/** A new app as the toolchain makes one, and what the guide has an agent say in it of what it is for. */
function fresh(root) {
  mkdirSync(root, { recursive: true });
  nsh(root, "init", ".", "--template", "ts", "--name", "Example");
  const file = path.join(root, "nsh.json");
  writeFileSync(file, JSON.stringify({ ...JSON.parse(readFileSync(file, "utf8")), nsh: ">=0.11, <0.12", macos: {}, ios: {}, window: { defaultSize: { width: 1180, height: 780 }, minSize: { width: 360, height: 560 } } }));
}

for (const look of LOOKS) for (const base of Object.keys(LIBRARIES)) {
  test(`${look} on ${base}: the screen of its page is sound, wherever the kit lies`, { skip: !toolchain }, () =>
    aside((box) => {
      const skill = brought(box);
      for (const place of ["src/ui", "src/ui/kit"]) {
        const root = path.join(box, place.replaceAll("/", " "));
        fresh(root);
        example({ root, look, place, base, skill });
        writeFileSync(path.join(root, "App.test.tsx"), OPENS);
        assert.match(nsh(root, "check"), /No type errors/);
        nsh(root, "test");
      }
    }));

  test(`${look} on ${base}: a new app with it is clean, and nothing is said of the look`, { skip: !toolchain || !canConfine() }, () =>
    aside((box) => {
      const skill = brought(box);
      const root = path.join(box, "app");
      const homes = { XDG_STATE_HOME: path.join(box, "state"), XDG_DATA_HOME: path.join(box, "data") };
      const settings = path.join(homes.XDG_STATE_HOME, "nsh-skills", "state", "settings.json");
      mkdirSync(path.dirname(settings), { recursive: true });
      writeFileSync(settings, '{"discovery":false,"guides":false,"self_update":false}');
      const call = (...words) => {
        const { stdout, stderr } = spawnSync(process.execPath, [path.join(skill, "scripts", "nsh-app.mjs"), words[0], "--target", root, ...words.slice(1)], { encoding: "utf8", env: { ...process.env, ...homes, PATH: `${path.dirname(toolchain)}:${process.env.PATH}` } });
        assert.equal(stderr, "");
        return JSON.parse(stdout);
      };
      fresh(root);
      const { lease, ...noted } = call("verify", "--phase", "before");
      assert.ok(lease, JSON.stringify(noted));
      example({ root, look, base, skill });
      writeFileSync(path.join(root, "App.test.tsx"), OPENS);
      // The same command again, as the guide says: while it runs, once NSH has written its lock file, and where the test that came with the new app is gone.
      const again = ["running", "changed_meanwhile", "tests_gone"];
      let after = { code: "running" };
      for (let turn = 0; turn < 20 && again.includes(after.code); turn += 1) after = call("verify", "--phase", "after", "--lease", lease);
      assert.deepEqual([after.code, after.consider, after.saved, after.not_saved], ["clean", undefined, [], []], JSON.stringify(after, null, 1));
      const fit = call("fit");
      assert.deepEqual([fit.code, fit.found, fit.consider, fit.seen?.motion, fit.seen?.left, fit.seen?.stopped], ["nothing_found", [], undefined, "seen", [], 0], JSON.stringify(fit, null, 1));
      const audit = call("audit");
      assert.deepEqual([audit.code, audit.found], ["nothing_found", []], JSON.stringify(audit, null, 1));
    }));
}

for (const look of LOOKS) {
  test(`${look}: every screen of its sample app, in everything it can be, is seen whole at every size`, { skip: !toolchain }, () =>
    aside(async (box) => {
      const root = path.join(box, "app");
      sample({ root, look });
      const wanted = JSON.parse(readFileSync(path.join(root, "screens.json"), "utf8"));
      nsh(root, "check");
      const said = [];
      const log = { write: (topic, text) => said.push(`${topic}: ${text}`) };
      const local = createLocalFit({ log });
      const kept = [];
      /** The real one, and what went in and came out of it. */
      const fit = { ...local, measure: async (given) => kept[kept.push({ ...given, ...(await local.measure(given)) }) - 1] };
      const deps = { apps: createLocalApp(), scanner: createAstGrep({ directory: process.env.NSH_FIT_TOOLS ?? path.join(box, "tools"), workDir: path.join(box, "work"), pin: data("tools").scanner, log }), fit, sizing: data("platforms"), auditRules: data("audit") };
      const { ran, code, findings, seen } = await fitStep(deps, { path: toolchain, root, job: "looks-run", untouched: canConfine() });
      assert.deepEqual([ran, code, kept.length], [true, null, 1], said.join("\n"));
      const [{ screens, sizes, tests }] = kept;
      assert.deepEqual([findings, seen.left, seen.stopped, seen.not_run, seen.motion], [[], [], 0, [], "seen"], JSON.stringify(findings, null, 1));
      assert.deepEqual(tests.map(({ name }) => name).sort(), Object.keys(wanted).sort(), "one test file for each screen");
      for (const [width, height] of [[1180, 780], [360, 640], [1080, 1920]]) assert.ok(sizes.some((size) => size.width === width && size.height === height), `${width}x${height}`);
      assert.deepEqual(missing({ screens, sizes, tests }, wanted), []);
      assert.deepEqual(missing({ screens, sizes, tests }, { ...wanted, "tests/trips.test.tsx": ["nobody-has-this"] }).length, sizes.length, "and one that is not there is missed");
    }));
}
