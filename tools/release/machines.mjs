/** Machines that have a copy of the skill installed, to see what becomes of it when a version comes out. Their NSH is a stand-in: here it is only about the skill. */
import { execFile } from "node:child_process";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { layDistribution, linkInto } from "../../tests/fakes/stub-toolchain.mjs";
import { DATA, SIGNED } from "./core.mjs";

const SITE = new URL("../../tests/fakes/site.mjs", import.meta.url).href;

/** Installs these files as somebody who takes them from the repository, begins work, and gives what was answered and by which version. */
export async function beginOn(files, { site = null } = {}) {
  const box = realpathSync(mkdtempSync(path.join(tmpdir(), "nsh release ")));
  try {
    const home = path.join(box, "home");
    const skill = path.join(home, ".agents", "skills", "nsh-app");
    for (const [name, bytes] of files) {
      // A copy from the repository is signed by nobody.
      if (name === SIGNED) continue;
      mkdirSync(path.dirname(path.join(skill, name)), { recursive: true });
      writeFileSync(path.join(skill, name), bytes);
    }
    const { source, tried } = JSON.parse(files.get(DATA).toString("utf8"));
    const state = path.join(home, ".local", "state", "nsh-skills", "state");
    mkdirSync(state, { recursive: true });
    writeFileSync(path.join(state, "settings.json"), '{"discovery":false,"guides":false,"reminders":false}');
    linkInto(path.join(box, "bin"), layDistribution(path.join(home, ".nsh"), { version: tried }));
    const app = path.join(home, "work", "app");
    mkdirSync(app, { recursive: true });
    writeFileSync(path.join(app, "nsh.json"), JSON.stringify({ name: "a", id: "com.example.a" }));
    writeFileSync(path.join(app, "App.tsx"), 'import { mount, View } from "nsh";\nmount(() => <View />);\n');
    const env = { HOME: home, PATH: [path.join(box, "bin"), path.dirname(process.execPath), "/usr/bin", "/bin"].join(path.delimiter), TMPDIR: tmpdir() };
    if (site) {
      const at = path.join(box, "site");
      mkdirSync(at);
      writeFileSync(path.join(at, `${site.version}.gz`), site.bytes);
      writeFileSync(path.join(at, "latest"), site.version);
      writeFileSync(path.join(at, "mode"), "fine");
      Object.assign(env, { NODE_OPTIONS: `--import ${JSON.stringify(SITE)}`, SITE: at, SITE_REPOSITORY: source, NSH_NEWEST: tried });
    }
    const call = (...words) =>
      new Promise((resolve, reject) => {
        execFile(process.execPath, [path.join(skill, "scripts", "nsh-app.mjs"), ...words], { cwd: app, env, encoding: "utf8", timeout: 130_000 }, (error, stdout) => (error ? reject(error) : resolve(JSON.parse(stdout))));
      });
    const begun = await call("start", "--intent", "change");
    // What it says of itself, and that it also does the next thing.
    const found = await call("--as", begun.skill.version, "catalog", "--needs", "Button");
    return { version: begun.skill.version, state: begun.skill.state, code: begun.skill.code, status: begun.status, next: found.status, reinstall: begun.skill.reinstall ?? null };
  } finally {
    rmSync(box, { recursive: true, force: true, maxRetries: 5 });
  }
}
