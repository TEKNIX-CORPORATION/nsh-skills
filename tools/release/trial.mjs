/** The skill with a real NSH: a machine without one, a new app on each of the two libraries, and an app of the NSH before that has to be brought along. */
import { cpSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import path from "node:path";
import { createNshSite } from "../../skills/nsh-app/scripts/adapters/nsh-site/index.mjs";
import { compareVersions, parseVersion } from "../../skills/nsh-app/scripts/core/version.mjs";
import { canConfine } from "../../skills/nsh-app/scripts/lib/confine.mjs";
import { run } from "../../skills/nsh-app/scripts/lib/run.mjs";

const LONG_MS = 20 * 60 * 1000;
const ENDED = ["running", "changed_meanwhile"];

const APP = `import { mount, signal, View } from "nsh";
import { AppRoot, Body, Button, PageHeader, Section } from "./src/ui";

function App() {
  const count = signal(0);
  return (
    <AppRoot testID="root">
      <View class="flex-1 pt-[env(safe-area-inset-top)] pr-[env(safe-area-inset-right)] pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)]">
        <PageHeader title="Trial" />
        <Section title="Taps">
          <Body>{String(count())}</Body>
          <Button onPress={() => count.update((value) => value + 1)}>Tap</Button>
        </Section>
      </View>
    </AppRoot>
  );
}

mount(App);
`;
const TEST = `import { expect, open, test } from "nsh/test";

test("counts taps", async () => {
  const app = await open("./App.tsx");
  expect(app.texts()).toContain("0");
  await app.press("Tap");
  expect(app.texts()).toContain("1");
});
`;

class Trouble extends Error {
  constructor(why, about) {
    super(why);
    this.about = typeof about === "string" ? about : JSON.stringify(about, null, 1);
  }
}

/** A person's machine: a home of its own, and nothing on it but what the system brings, Node and Rust. */
function machine(box, name, skill) {
  const home = path.join(box, name);
  const state = path.join(home, ".local", "state", "nsh-skills", "state");
  mkdirSync(state, { recursive: true });
  writeFileSync(path.join(state, "settings.json"), '{"discovery":false,"self_update":false}');
  const { CARGO_HOME = path.join(homedir(), ".cargo"), RUSTUP_HOME = path.join(homedir(), ".rustup"), TMPDIR = tmpdir(), LANG = "en_US.UTF-8" } = process.env;
  const env = { HOME: home, PATH: [path.dirname(process.execPath), path.join(CARGO_HOME, "bin"), "/usr/bin", "/bin"].join(path.delimiter), RUSTUP_HOME, CARGO_HOME: path.join(home, ".cargo"), TMPDIR, LANG, NSH_PREBUILD: "0", NO_COLOR: "1" };
  const entry = path.join(skill, "scripts", "nsh-app.mjs");
  const command = async (file, args, cwd = home, more = {}) => {
    const result = await run(file, args, { cwd, env: { ...env, ...more }, timeoutMs: LONG_MS });
    if (result.exit !== 0) throw new Trouble(`${path.basename(file)} ${args.join(" ")}: ${result.timedOut ? "it took too long" : `exit ${result.exit}`}`, `${result.stdout}\n${result.stderr}`.trim().slice(-4000));
    return result.stdout;
  };
  return {
    home,
    command,
    nsh: (args, cwd) => command(path.join(home, ".nsh", "bin", "nsh"), args, cwd),
    /** As an agent asks: again for as long as something is still under way. */
    async ask(...words) {
      for (;;) {
        const answer = JSON.parse(await command(process.execPath, [entry, ...words]));
        if (!ENDED.includes(answer.code) && answer.steps?.[0] !== "update_continues" && !Object.values(typeof answer.steps === "object" && !Array.isArray(answer.steps) ? answer.steps : {}).includes("running")) return answer;
      }
    },
  };
}

function expect(what, answer, wanted) {
  for (const [name, value] of Object.entries(wanted)) {
    const found = name.split(".").reduce((from, part) => from?.[part], answer);
    if (JSON.stringify(found) !== JSON.stringify(value)) throw new Trouble(`${what}: ${name} is ${JSON.stringify(found)} and not ${JSON.stringify(value)}`, answer);
  }
  return answer;
}

/** What an app writes to take a library in, as the catalog has it. */
const adding = ({ native, module, version, commit, address, repository }) => ["add", native ? `${module}@${version}` : address ?? `https://github.com/${repository}.git`, ...(commit ? ["--rev", commit] : [])];

/** A new app with the kit. The kit stands on what the app has already, so an app that is to have the library with Rust in it takes that one first. */
async function newApp(on, name, template, module, first = null) {
  const app = path.join(on.home, "work", name);
  mkdirSync(path.dirname(app), { recursive: true });
  await on.nsh(["init", app, "--template", template], path.dirname(app));
  // It is only measured where it says what it is made for.
  const manifest = path.join(app, "nsh.json");
  writeFileSync(manifest, JSON.stringify({ ...JSON.parse(readFileSync(manifest, "utf8")), ios: {}, macos: {} }, null, 2));
  // The template's own test speaks of the template's screen, which is about to go. Later on it would be missed.
  rmSync(path.join(app, "App.test.tsx"), { force: true });
  expect(name, await on.ask("reminders", "--target", app), { status: "ok" });
  const { lease } = expect(name, await on.ask("verify", "--target", app, "--phase", "before"), { code: "noted" });
  if (first) await on.nsh(adding(first), app);
  const { library } = expect(`${name}, the kit`, await on.ask("kit", "--target", app), { code: "added", "library.module": module });
  if (!library.installed) await on.nsh(adding(library), app);
  writeFileSync(path.join(app, "App.tsx"), APP);
  writeFileSync(path.join(app, "App.test.tsx"), TEST);
  // An app is clean as well where nothing could be measured: then the toolchain prints in another way than the skill reads. There was no screen before the work that what moves could be held against, and a machine that cannot confine a run does not look at that at all.
  expect(name, await on.ask("verify", "--target", app, "--phase", "after", "--lease", lease), { code: "clean", compared: true, "steps.fit": "done", "fit.left": [], "fit.motion": canConfine() ? "not_compared" : "not_seen" });
}

/** An app that says it is made for the NSH before, on a machine that has that one: the first step brings the new one, and the repair brings the app along. */
async function oldApp(on, before, newest) {
  const script = path.join(on.home, "install.sh");
  await on.command("/usr/bin/curl", ["-fsSL", "-o", script, "https://nsh.dev/install.sh"]);
  await on.command("/bin/sh", [script], on.home, { NSH_VERSION: `v${before}` });
  const app = path.join(on.home, "work", "old");
  mkdirSync(path.dirname(app), { recursive: true });
  await on.nsh(["init", app, "--template", "ts"], path.dirname(app));
  const manifest = JSON.parse(await on.command("/bin/cat", [path.join(app, "nsh.json")]));
  const [major, minor] = parseVersion(before);
  writeFileSync(path.join(app, "nsh.json"), JSON.stringify({ ...manifest, nsh: `>=${major}.${minor}, <${major}.${minor + 1}` }, null, 2));
  const started = expect("an app of the NSH before", await on.ask("start", "--target", app, "--intent", "change"), { "update.to": newest, "toolchain.version": newest });
  if (started.steps[0] !== "repair") throw new Trouble("an app of the NSH before: nobody offers to repair it", started);
  expect("the repair", await on.ask("repair", "--target", app), { code: "repaired", compared: true });
  const { lease } = expect("the repaired app", await on.ask("verify", "--target", app, "--phase", "before"), { code: "noted" });
  expect("the repaired app", await on.ask("verify", "--target", app, "--phase", "after", "--lease", lease), { code: "clean" });
}

/** `{ ok, version }`, or why not. What is tried is a copy of the skill that says it was tried with the newest NSH already, as this one will when all of it works: it would keep that away otherwise. */
export async function tryWithNsh({ skill: given, say = () => {}, site = createNshSite() }) {
  const box = realpathSync(mkdtempSync(path.join(tmpdir(), "nsh-trial-")));
  const timed = async (what, work) => {
    const began = Date.now();
    const result = await work;
    say(`${what}: ${Math.round((Date.now() - began) / 1000)} s`);
    return result;
  };
  try {
    const skill = path.join(box, "skill");
    cpSync(realpathSync(given), skill, { recursive: true });
    // The copy is written to, and nothing that it was made from: a link in it still leads there.
    const facts = path.join(skill, "data", "release.json");
    if (realpathSync(facts) !== facts) throw new Trouble("data/release.json is reached by a link", realpathSync(facts));
    const on = machine(box, "new", skill);
    const withRust = JSON.parse(readFileSync(path.join(skill, "data", "catalog.json"), "utf8")).libraries.find((one) => one.module === "nsh-ui");
    const app = path.join(on.home, "work", "first");
    expect("a machine without NSH", await timed("installed", on.ask("start", "--target", app, "--intent", "create")), { "steps": ["proceed"], "update.code": "installed" });
    const { toolchain: { version } } = expect("asked for the newest", await timed("the newest", on.ask("start", "--target", app, "--intent", "update")), { "steps": ["report_update"], "update.state": "done" });
    writeFileSync(facts, JSON.stringify({ ...JSON.parse(readFileSync(facts, "utf8")), tried: version }));
    const notes = await site.releases();
    if (!notes.ok) throw new Trouble(`which NSH was before this one: ${notes.code}`);
    const [major, minor] = parseVersion(version);
    const older = notes.value.map((item) => item.version).filter((one) => compareVersions(parseVersion(one), [major, minor, 0]) < 0);
    const before = older.sort((one, other) => compareVersions(parseVersion(other), parseVersion(one)))[0];
    if (!before) throw new Trouble("there is no NSH before this one");
    const works = [timed("an app in TSX", newApp(on, "tsx", "ts", "tyray-nsh-ui")), timed("an app with Rust", newApp(on, "mixed", "mixed", "nsh-ui", withRust)), timed(`an app of ${before}`, oldApp(machine(box, "old", skill), before, version))];
    // All of them to their end, so that nothing is left running when one has failed.
    for (const { status, reason } of await Promise.allSettled(works)) if (status === "rejected") throw reason;
    rmSync(box, { recursive: true, force: true });
    return { ok: true, version };
  } catch (error) {
    return { ok: false, why: error.message, about: error.about ?? String(error.stack), box };
  }
}
