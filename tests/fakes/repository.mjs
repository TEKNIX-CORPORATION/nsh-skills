import { runRepair } from "../../skills/nsh-app/scripts/core/repair.mjs";
import { repair } from "../../skills/nsh-app/scripts/core/ask.mjs";
import { createWorld } from "./world.mjs";

const entryOf = (file) => (file ? { hash: `h:${file.text}`, mode: file.mode } : null);
const sameEntry = (a, b) => (a === null || b === null ? a === b : a.hash === b.hash && a.mode === b.mode);
const copyOf = (files) => new Map([...files].map(([name, file]) => [name, { ...file }]));

/** A repository and copies of it, in memory. `files` is what the user has. */
export function createFakeWorkspace({ clock, inTop = "" } = {}) {
  let next = 0;
  const copies = new Map();
  const bundles = new Map();
  const asides = new Map();
  const at = new Map();
  const newId = (kind) => {
    const id = `${kind}-${(next += 1)}`;
    at.set(id, clock?.now() ?? 0);
    return id;
  };
  const describe = (id) => ({ id, top: "/repo", tree: `/copies/${id}`, inTop, app: `/copies/${id}${inTop ? `/${inTop}` : ""}` });
  const entries = (files) => Object.fromEntries([...files].map(([name, file]) => [name, entryOf(file)]).sort());

  const fake = {
    files: new Map(),
    refuses: null,
    ignored: /(^|\/)(\.nsh|node_modules|dist)\//,
    /** Runs before a file is written: to save something in between, to fail, or to die. */
    onPut: async () => {},
    calls: [],
    write: (name, text, mode = 0o644) => fake.files.set(name, { text, mode }),
    text: (name) => fake.files.get(name)?.text ?? null,
    /** The files below a root, whichever copy or repository it is in. */
    tree(root) {
      const id = /^\/copies\/([^/]+)/.exec(root)?.[1];
      return id ? copies.get(id).files : fake.files;
    },
    within: (name) => (inTop ? `${inTop}/${name}` : name),
    copies,
    bundles,

    async stage() {
      if (fake.refuses) return { ok: false, code: fake.refuses };
      const id = newId("copy");
      const files = copyOf(fake.files);
      copies.set(id, { files, original: entries(files) });
      return { ok: true, value: describe(id) };
    },
    async clone(from) {
      const id = newId("copy");
      copies.set(id, { files: copyOf(copies.get(from).files), original: copies.get(from).original });
      return { ok: true, value: describe(id) };
    },
    original: (id) => copies.get(id).original,
    entries: async (id) => entries(new Map([...copies.get(id).files].filter(([name]) => Object.hasOwn(copies.get(id).original, name) || !fake.ignored.test(name)))),
    live: async () => entries(fake.files),
    /** What tools have installed beside the app's own files. */
    tools: "as copied",
    installed: async () => fake.tools === "as copied",
    texts: async (id, names) => new Map(names.map((name) => [name, copies.get(id).files.get(name)?.text ?? null])),
    async references(id, names) {
      const texts = await fake.texts(id, names);
      return names.filter((name) => /(^|\/)nsh\.json$/.test(name) && texts.get(name)).flatMap((name) =>
        Object.values(JSON.parse(texts.get(name)).dependencies ?? {}).filter((from) => from?.path).map((from) => {
          const { pathname } = new URL(from.path, `file:///top/tree/${name}`);
          // Upwards only at the beginning, and from the file on.
          if (from.path.startsWith("/") || /[^./][^/]*\/(.*\/)?\.\.(\/|$)/.test(from.path)) return { name, place: null };
          return { name, place: pathname === "/top/tree" || pathname.startsWith("/top/tree/") ? pathname.slice("/top/tree/".length).replace(/\/$/, "") : null };
        }),
      );
    },
    async fetched(id, names) {
      const texts = await fake.texts(id, names);
      return names.filter((name) => /(^|\/)Cargo\.toml$/.test(name) && texts.get(name)).flatMap((name) => [...texts.get(name).matchAll(/^crate (\S+)(?: from (\S+))?$/gm)].map((match) => ({ name, package: match[1], from: match[2] ?? "" })));
    },
    async mirror(from, to) {
      const [wanted, there] = [await fake.entries(from), await fake.entries(to)];
      if (wanted === null || there === null) return { ok: false, code: "unreadable" };
      const target = copies.get(to).files;
      const same = (name) => wanted[name] !== undefined && there[name] !== undefined && sameEntry(wanted[name], there[name]);
      for (const name of Object.keys(there)) if (typeof wanted[name]?.mode !== "number" && !same(name)) target.delete(name);
      for (const [name, entry] of Object.entries(wanted)) if (typeof entry.mode === "number" && !same(name)) target.set(name, { ...copies.get(from).files.get(name) });
      return { ok: true, value: wanted };
    },
    /** Runs before files are carried over: to save something in between. */
    onCarry: async () => {},
    async carry(from, to, names, over = null) {
      await fake.onCarry(to);
      const { files } = copies.get(to);
      return names.filter((name) => {
        if (over !== null && !sameEntry(entryOf(files.get(name)), over[name] ?? null)) return true;
        files.set(name, { ...copies.get(from).files.get(name) });
        return false;
      });
    },
    async note(id, name, text) {
      fake.notes = text;
      return `/copies/${id}-${name}`;
    },
    async bundle({ original, work, changes }) {
      const saved = new Map();
      for (const { name, before, after } of changes) {
        for (const [from, entry] of [[original, before], [work, after]]) {
          if (entry === null) continue;
          if (typeof entry.mode !== "number") return { ok: false, code: "unsupported" };
          const file = copies.get(from).files.get(name);
          if (entryOf(file)?.hash !== entry.hash) return { ok: false, code: "moved" };
          saved.set(entry.hash, file.text);
        }
      }
      const id = newId("bundle");
      bundles.set(id, saved);
      return { ok: true, value: id };
    },
    async stateOf(bundle, { name, before, after }) {
      const now = entryOf(fake.files.get(name));
      const aside = entryOf(asides.get(`${bundle}/${name}`));
      if (aside !== null && !sameEntry(aside, before)) return "other";
      if (now === null && aside !== null) return after === null ? "after" : "taken";
      if (sameEntry(now, before)) return "before";
      return sameEntry(now, after) ? "after" : "other";
    },
    async put(bundle, change) {
      const { name, before, after } = change;
      const key = `${bundle}/${name}`;
      fake.calls.push(name);
      const told = await fake.onPut({ name, change, count: fake.calls.length, take: () => {
        asides.set(key, fake.files.get(name));
        fake.files.delete(name);
      } });
      if (told) return told;
      const state = await fake.stateOf(bundle, change);
      if (state === "other") return { ok: false, code: "moved" };
      asides.delete(key);
      if (state === "after") return { ok: true };
      if (after === null) fake.files.delete(name);
      else fake.files.set(name, { text: bundles.get(bundle).get(after.hash), mode: after.mode });
      return { ok: true };
    },
    async settle(bundle, change) {
      const key = `${bundle}/${change.name}`;
      const state = await fake.stateOf(bundle, change);
      if (state === "taken") fake.files.set(change.name, asides.get(key));
      if (state !== "other") asides.delete(key);
      return { ok: true };
    },
    kept(bundle, { name, before, after }) {
      const place = (entry) => (entry === null ? null : `/copies/${bundle}/${entry.hash}`);
      return { before: place(before), after: place(after), aside: asides.has(`${bundle}/${name}`) ? `/repo/${name}.old` : null };
    },
    list: () => [...copies.keys(), ...bundles.keys()].map((id) => ({ id, at: at.get(id) })),
    async remove(id) {
      copies.delete(id);
      bundles.delete(id);
    },
  };
  return fake;
}

const OLD = { id: "0.10.1-aaa", path: "/kept/old", version: "0.10.1", build: "aaa", channel: "stable" };
const NEW = "/opt/tool/bin/tool";

/**
 * An app made for 0.10 on a machine that has just been given 0.11. `judge`
 * says what each step finds, from the toolchain and the files it is run on.
 */
export function createRepairWorld({ inTop = "", files = {}, kept = [OLD], lock } = {}) {
  const world = createWorld({ toolchain: { current: { version: "0.11.1", build: "bbb" } } });
  const { clock, store } = world;
  const space = createFakeWorkspace({ clock, inTop });
  world.space = space;
  const own = (name) => space.within(name);
  const start = { "nsh.json": '{ "nsh": "^0.10" }', "App.tsx": "pick()", "App.test.tsx": 'test("adds", () => expect(1));', ...files };
  for (const [name, text] of Object.entries(start)) if (text !== null) space.write(own(name), text);
  if (lock) space.write(own("nsh.lock"), JSON.stringify(lock));
  store.write("update", { sequence: 1, doneOn: clock.day(), retryAt: 0, kept, expected: [] });

  const passes = (names) => ({ ran: true, code: null, findings: [], passed: names.map((name) => ({ file: "App.test.tsx", name })) });
  world.error = (rule, file, text = rule) => ({ rule, severity: "error", file, line: 1, text });
  world.fine = { check: { ran: true, code: null, findings: [] }, test: passes(["adds"]), build: { ran: true, code: null, findings: [] } };
  world.passes = passes;
  world.ran = [];
  /** Every toolchain that anything of the app was given to. */
  world.programs = new Set();
  world.relock = async () => ({ ok: true });
  world.during = async () => {};
  /** The new toolchain has no pick(). */
  world.judge = ({ step, isNew, text }) => (step === "check" && isNew && text("App.tsx").includes("pick()") ? { ran: false, code: "failed", findings: [world.error("TS2305", "App.tsx", "no pick")] } : world.fine[step]);

  const reader = (root) => (name) => space.tree(root).get(own(name))?.text ?? null;
  const manifest = (root) => JSON.parse(reader(root)("nsh.json"));
  const lockOf = (root) => {
    const text = reader(root)("nsh.lock");
    if (text === null) return { state: "none", packages: [] };
    try {
      return { state: "read", packages: JSON.parse(text).packages };
    } catch {
      return { state: "unreadable", packages: [] };
    }
  };
  world.lockOf = lockOf;
  const change = (root, edit) => {
    const file = space.tree(root).get(own("nsh.json"));
    const value = JSON.parse(file.text);
    edit(value);
    file.text = JSON.stringify(value);
  };
  const apps = {
    isManifest: (name) => /(^|\/)nsh\.json$/.test(name),
    asks: (name) => /(^|\/)nsh\.(json|lock)$/.test(name),
    isLibrary: (text) => text.includes("exports"),
    inspect: async (root) => {
      const { nsh = null, dependencies = {} } = manifest(root.startsWith("/copies/") ? root : "/repo");
      return { ...world.app, range: nsh, dependencies: Object.keys(dependencies) };
    },
    below: async () => [],
    around: (target) => [target],
    project: async () => ({ files: [], large: [] }),
    read: async (_root, names) => new Map(names.map((name) => [name, null])),
    lock: async (root) => lockOf(root),
    pins: async (root) => JSON.stringify([reader(root)("nsh.json"), reader(root)("nsh.lock")]),
    fingerprint: async () => ({ key: JSON.stringify([...space.files]), whole: true }),
    written: async () => JSON.stringify([...space.files]),
    raise: async (root, range) => change(root, (value) => (value.nsh = range)),
    sourced: async (root) => Object.entries(manifest(root).dependencies ?? {}).filter(([, from]) => from.github).map(([name, from]) => ({ name, repository: from.github })),
    pin: async (root, name, commit) => change(root, (value) => (value.dependencies[name].rev = commit)),
  };
  const checks = {
    steps: () => ["check", "test", "build"],
    async run(path, root, step, { protect } = {}) {
      const isNew = path !== OLD.path;
      world.programs.add(path);
      world.ran.push([step, isNew ? "new" : "old", root === "/repo" || !root.startsWith("/copies/") ? "live" : "copy", protect ?? null]);
      await clock.sleep(500);
      await world.during({ step, isNew, root });
      return world.judge({ step, isNew, root, text: (name) => reader(root)(name) ?? "" });
    },
    relock: async (path, root, options) => world.programs.add(path) && world.relock({ path, root, options, set: (packages) => space.tree(root).set(own("nsh.lock"), { text: JSON.stringify({ packages }), mode: 0o644 }) }),
  };
  world.releases = { ok: true, value: [{ version: "0.12.0", text: "later" }, { version: "0.11.0", text: "pick is openFolder" }, { version: "0.10.0", text: "earlier" }] };
  world.published = ["tool-extra"];

  const base = world.as;
  world.as = (pid) => ({ ...base(pid), apps, checks, space, notes: { releases: async () => world.releases }, host: () => "test", published: world.published, chosen: world.chosen });
  world.deps = world.as(100);
  world.kinds.repair = ({ deps, job, app }) => runRepair(deps, { job, app });
  let jobs = 0;
  world.repair = (extra = {}, pid = 100) => repair(world.as(pid), { target: "/x", action: "work", turn: null, force: false, job: `job-${(jobs += 1)}`, ...extra });
  world.record = () => store.read("app-workappa") ?? {};
  world.edit = (work, name, text) => space.tree(work).set(own(name), { text, mode: space.tree(work).get(own(name))?.mode ?? 0o644 });
  world.OLD = OLD;
  world.NEW = NEW;
  return world;
}
