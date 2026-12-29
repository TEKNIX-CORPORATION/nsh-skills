import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createLocalShelf } from "../../skills/nsh-app/scripts/adapters/local-shelf/index.mjs";
import { filesOf } from "../../skills/nsh-app/scripts/lib/files-of.mjs";
import { pack } from "../../skills/nsh-app/scripts/lib/package.mjs";
import { digest, publicOf, signed } from "../../skills/nsh-app/scripts/lib/signed.mjs";
import { shareReaders } from "./readers.mjs";
import { layDistribution, linkInto } from "./stub-toolchain.mjs";
import { freshKey, grantBy } from "./versions.mjs";

const SKILL = fileURLToPath(new URL("../../skills/nsh-app", import.meta.url));
const SITE = pathToFileURL(fileURLToPath(new URL("./site.mjs", import.meta.url))).href;
const [ROOT, KEY] = [freshKey(), freshKey()];
const GRANT = grantBy(ROOT, 1, [KEY]);

/** The real command, installed in a folder of its own on a machine of its own, with an app, a toolchain and a place that versions come from. */
export function installSkill({ settings = {} } = {}) {
  const box = realpathSync(mkdtempSync(path.join(tmpdir(), "nsh edition ")));
  const home = path.join(box, "home");
  const app = path.join(box, "app");
  const skill = path.join(home, ".agents", "skills", "nsh-app");
  const state = path.join(home, ".local", "state", "nsh-skills", "state");
  const programs = path.join(home, ".local", "share", "nsh-skills");
  const site = path.join(box, "site");
  const sets = path.join(programs, "releases", "sets");

  const dataOf = (version) => ({ ...JSON.parse(readFileSync(path.join(SKILL, "data", "release.json"), "utf8")), version, installed: "1.0.0", source: "acme/tool", root: publicOf(ROOT), grant: GRANT });
  /** All files of a version, signed. `change` does what is new in it, on a map of its files. */
  function make(version, change = () => {}) {
    const files = filesOf(SKILL);
    files.set("data/release.json", Buffer.from(JSON.stringify(dataOf(version))));
    change(files);
    const manifest = JSON.stringify({ version, shell: 1, installed: "1.0.0", files: Object.fromEntries([...files].map(([name, bytes]) => [name, digest(bytes)])) });
    return files.set("signed.json", Buffer.from(JSON.stringify({ manifest, signature: signed(KEY, manifest), grant: GRANT })));
  }

  const world = {
    box, home, app, skill, state, programs, sets,
    /** The installed copy is of this number from now on. */
    install: (version) => writeFileSync(path.join(skill, "data", "release.json"), JSON.stringify(dataOf(version))),
    settings: (values) => writeFileSync(path.join(state, "settings.json"), JSON.stringify({ discovery: false, guides: false, ...values })),
    /** Puts a version on the shelf of this machine. */
    lay: async (version, change) => assert.deepEqual(await createLocalShelf({ directory: sets }).put(version, make(version, change)), { ok: true }),
    /** Publishes one, which is the newest from now on. */
    publish(version, change) {
      writeFileSync(path.join(site, `${version}.gz`), pack(make(version, change)));
      writeFileSync(path.join(site, "latest"), version);
    },
    /** How the network does: "fine", "offline", "silent", or "half" of a file. */
    network: (mode) => writeFileSync(path.join(site, "mode"), mode),
    asked: () => (existsSync(path.join(site, "asked")) ? readFileSync(path.join(site, "asked"), "utf8").trim().split("\n") : []),
    env: (more = {}) => ({ HOME: home, PATH: `${path.join(box, "bin")}:/usr/bin:/bin`, NODE_OPTIONS: `--import ${JSON.stringify(SITE)}`, SITE: site, ...more }),
    entry: path.join(skill, "scripts", "nsh-app.mjs"),
    call: (words, { env = {} } = {}) =>
      new Promise((resolve, reject) => {
        execFile(process.execPath, [world.entry, ...words], { cwd: app, env: world.env(env), encoding: "utf8" }, (error, stdout, stderr) => {
          if (error) return reject(error);
          assert.equal(stderr, "");
          assert.equal(stdout.trim().split("\n").length, 1, "one answer, whoever gives it");
          return resolve(JSON.parse(stdout));
        });
      }),
    start: (options) => world.call(["start", "--intent", "change"], options),
    verify: (phase, lease, as) => world.call([...(as ? ["--as", as] : []), "verify", "--phase", phase, ...(lease ? ["--lease", lease] : [])]),
    leave() {
      for (const place of [programs, path.dirname(state), state]) if (existsSync(place)) chmodSync(place, 0o700);
      rmSync(box, { recursive: true, force: true });
    },
  };

  mkdirSync(site);
  world.network("fine");
  cpSync(SKILL, skill, { recursive: true });
  world.install("1.0.0");
  linkInto(path.join(box, "bin"), layDistribution(path.join(home, ".nsh"), { version: "0.11.1" }));
  mkdirSync(app);
  writeFileSync(path.join(app, "nsh.json"), JSON.stringify({ name: "a", id: "com.example.a", nsh: ">=0.11" }));
  writeFileSync(path.join(app, "App.tsx"), 'import { mount, View } from "nsh";\nmount(() => <View class="bg-red-500" />);\n');
  mkdirSync(state, { recursive: true });
  world.settings(settings);
  shareReaders(home);
  return world;
}
