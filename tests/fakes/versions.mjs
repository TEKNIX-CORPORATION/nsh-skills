import { generateKeyPairSync } from "node:crypto";
import { createLock } from "../../skills/nsh-app/scripts/core/lock.mjs";
import { digest, publicOf, signed, verifies } from "../../skills/nsh-app/scripts/lib/signed.mjs";
import { createFakeShelf } from "./library.mjs";
import { createFakeClock, createFakeStore } from "./world.mjs";

/** The secret half of a new key, as the 32 bytes it is. */
export const freshKey = () => generateKeyPairSync("ed25519").privateKey.export({ format: "der", type: "pkcs8" }).subarray(-32).toString("base64");

/** Who may sign from `serial` on, as the key at the root says. */
export function grantBy(root, serial, keys) {
  const text = JSON.stringify({ serial, keys: keys.map(publicOf) });
  return { text, signature: signed(root, text) };
}

/** All files of a version, signed. `says` changes what is said in its manifest. */
export function versionOf(version, { key, grant, files = {}, says = {} }) {
  const bytes = new Map(Object.entries({ "scripts/command.mjs": `// ${version}\n`, "GUIDE.md": `# ${version}\n`, "references/a.md": "a\n", ...files }).map(([name, text]) => [name, Buffer.from(text)]));
  const listed = Object.fromEntries([...bytes].map(([name, content]) => [name, digest(content)]));
  const manifest = JSON.stringify({ version, shell: 1, installed: "1.0.0", files: listed, ...says });
  return bytes.set("signed.json", Buffer.from(JSON.stringify({ manifest, signature: signed(key, manifest), grant })));
}

/** Where versions are published: `newest` and `files` are what is to be had, and each may be a function or a code. */
export function createFakeReleases(clock) {
  const releases = {
    calls: [],
    number: null,
    files: new Map(),
    trouble: null,
    ms: 0,
    async ask(call, within, answer) {
      releases.calls.push(call);
      await clock.sleep(Math.min(releases.ms, within));
      if (releases.ms > within) return { ok: false, code: "timeout" };
      const trouble = typeof releases.trouble === "function" ? releases.trouble(call) : releases.trouble;
      return trouble ? { ok: false, code: trouble } : answer();
    },
    newest: ({ within = 60_000 } = {}) => releases.ask("newest", within, () => (releases.number === null ? { ok: false, code: "incomplete" } : { ok: true, value: releases.number })),
    fetch: (version, { within = 60_000 } = {}) => releases.ask(`fetch ${version}`, within, () => (releases.files.has(version) ? { ok: true, value: new Map(releases.files.get(version)) } : { ok: false, code: "incomplete" })),
  };
  return releases;
}

/** A machine with an installed copy, a shelf and somewhere to get newer ones from. `runs` says what each version does; one that is null does not load. */
export function createShellWorld({ installed = "1.0.0", clock = createFakeClock() } = {}) {
  const [root, key] = [freshKey(), freshKey()];
  const answers = (name) => async ({ words }) => ({ answer: { status: "ok", code: `${name} ${words[0]}` }, told: [], keep: [] });
  const world = { root, key, clock, logged: [], store: createFakeStore(), records: createFakeStore(), shelf: createFakeShelf(clock), releases: createFakeReleases(clock), tried: [], works: true, runs: new Map(), asked: [] };
  world.grant = grantBy(root, 1, [key]);
  world.make = (version, more = {}) => versionOf(version, { key: world.key, grant: world.grant, ...more });
  /** On the shelf as if it had come there in the usual way. */
  world.lay = (version, more) => world.shelf.put(version, world.make(version, more));
  /** Published, and the newest from now on. */
  world.publish = (version, more) => {
    world.releases.number = version;
    world.releases.files.set(version, world.make(version, more));
  };
  let jobs = 0;
  world.as = (pid = 100) => {
    const processes = { self: () => ({ pid, started: `s${pid}` }), look: () => ({ running: true, started: null }) };
    processes.look = (other) => ({ running: true, started: `s${other}` });
    return {
      clock,
      home: "/skill",
      store: world.store,
      records: world.records,
      shelf: world.shelf,
      releases: world.releases,
      lockFor: (name) => createLock({ store: world.records, processes, clock }, name),
      editions: {
        async load(file) {
          const name = file === "/skill/scripts/command.mjs" ? "installed" : /^\/state\/guides\/([\d.]+)\/scripts\/command\.mjs$/.exec(file)[1];
          const run = world.runs.has(name) ? world.runs.get(name) : answers(name);
          return run && ((request) => {
            world.asked.push([name, request]);
            return run(request);
          });
        },
      },
      works: async (file) => {
        world.tried.push(file);
        return typeof world.works === "function" ? world.works(file) : world.works;
      },
      trust: { root: publicOf(root), grant: grantBy(root, 1, [key]) },
      verifies,
      digest,
      installed: { version: installed, name: () => `${installed}+0123456789abcdef`, place: (file) => `/skill/${file}` },
      commandFor: (name) => `run --as ${name}`,
      reinstall: "install it again",
      newJob: () => `job-${(jobs += 1)}`,
      log: { write: (topic, text) => world.logged.push([topic, text]), path: () => "/log" },
    };
  };
  world.deps = world.as();
  return world;
}
