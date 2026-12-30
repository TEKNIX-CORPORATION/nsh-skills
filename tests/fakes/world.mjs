import { createHash } from "node:crypto";
import { createLeases } from "../../skills/nsh-app/scripts/core/leases.mjs";
import { createLock } from "../../skills/nsh-app/scripts/core/lock.mjs";
import { runDiscovery } from "../../skills/nsh-app/scripts/core/discovery.mjs";
import { runUpdate } from "../../skills/nsh-app/scripts/core/update.mjs";
import { runSearch } from "../../skills/nsh-app/scripts/core/search.mjs";
import { runVerify } from "../../skills/nsh-app/scripts/core/verify.mjs";

import { createFakeSite, createFakeVisitor } from "./published.mjs";
import { createFakeIndex, createFakeShelf, createFakeWorkshop, SURFACE } from "./library.mjs";

/** Time that only moves when everyone is asleep, so races play out the same way every run. */
export function createFakeClock(start = "2026-03-10T09:00:00") {
  let now = new Date(start).getTime();
  let day = null;
  const sleepers = [];
  let pumping = false;
  const pump = () => {
    pumping = false;
    if (sleepers.length === 0) return;
    sleepers.sort((a, b) => a.at - b.at);
    const next = sleepers.shift();
    now = Math.max(now, next.at);
    next.wake();
    schedule();
  };
  const schedule = () => {
    if (pumping || sleepers.length === 0) return;
    pumping = true;
    // Two turns of the event loop: whoever just woke runs before time moves again.
    setImmediate(() => setImmediate(pump));
  };
  return {
    now: () => now,
    day(moment = now) {
      if (day && moment === now) return day;
      const at = new Date(moment);
      const part = (value) => String(value).padStart(2, "0");
      return `${at.getFullYear()}-${part(at.getMonth() + 1)}-${part(at.getDate())}`;
    },
    sleep(ms) {
      return new Promise((wake) => {
        sleepers.push({ at: now + ms, wake });
        schedule();
      });
    },
    set: (text) => {
      now = new Date(text).getTime();
    },
    pretendDay: (value) => {
      day = value;
    },
  };
}

export function createFakeStore() {
  const files = new Map();
  const store = {
    files,
    broken: false,
    writable: () => !store.broken,
    read(name) {
      try {
        return JSON.parse(files.get(name) ?? "");
      } catch {
        return null;
      }
    },
    write(name, value) {
      if (store.broken) throw new Error("read-only");
      files.set(name, JSON.stringify(value));
    },
    create(name, value) {
      if (store.broken) throw new Error("read-only");
      if (files.has(name)) return false;
      files.set(name, JSON.stringify(value));
      return true;
    },
    list: (prefix) => [...files.keys()].filter((name) => name.startsWith(prefix)),
    remove: (name) => void files.delete(name),
  };
  return store;
}

/** A process table. `launch` runs the real job in the same process, under its own number. */
export function createFakeProcesses(world) {
  const table = new Map([[100, "start-100"]]);
  let next = 1000;
  const forSelf = (pid) => ({
    self: () => ({ pid, started: table.get(pid) }),
    look: (other) => ({ running: table.has(other), started: table.get(other) ?? null }),
  });
  return {
    table,
    forSelf,
    ...forSelf(100),
    launches: 0,
    /** Whether this machine says when a process began. */
    dated: true,
    /** How many of the next jobs end before they do anything. */
    dies: 0,
    /** How long a job takes to come up. */
    boots: 0,
    kinds: [],
    launch(kind, { job, force, app }) {
      this.kinds.push(kind);
      if (kind === "update") this.launches += 1;
      const pid = (next += 1);
      table.set(pid, this.dated ? `start-${pid}` : null);
      const deps = world.as(pid);
      const kinds = {
        update: () => runUpdate(deps, { job, force, app }),
        discovery: () => runDiscovery({ ...deps, ...deps.discovery }, { job, force }),
        verify: () => runVerify(deps, { job, app }),
        search: () => runSearch(deps, { job, app }),
        repair: () => world.kinds.repair({ deps, job, app }),
      };
      const work = this.dies > 0 ? Promise.resolve((this.dies -= 1)) : this.boots > 0 ? world.clock.sleep(this.boots).then(() => kinds[kind]()) : kinds[kind]();
      const worker = work.finally(() => table.delete(pid));
      world.jobs.push(worker);
      return { running: () => table.has(pid) };
    },
  };
}

export function createFakeToolchain(clock, options = {}) {
  const installed = { path: "/opt/tool/bin/tool", root: "/opt/tool", version: "0.10.1", build: "aaa", channel: "stable", manager: "official", components: [] };
  const fake = {
    id: "fake",
    calls: [],
    /** The programs that were asked whether they run. */
    tried: [],
    current: options.missing ? null : { ...installed, ...options.current },
    /** What an upgrade brings; null where it brings nothing. */
    published: { version: "0.11.1", build: "bbb" },
    /** How often it was asked which is the newest, and what goes wrong with that. */
    asked: 0,
    askCode: null,
    upgradeMs: 1000,
    upgradeResult: { ok: true },
    dropsComponents: false,
    restores: true,
    keepResult: { ok: true },
    can: { install: true, upgrade: true, components: true, keep: true, ...options.can },
    capabilities: () => fake.can,
    async locate() {
      return fake.current ? { ...fake.current } : null;
    },
    async newest() {
      fake.asked += 1;
      return fake.askCode ? { ok: false, code: fake.askCode } : { ok: true, value: (fake.published ?? fake.current ?? installed).version };
    },
    async install({ version = fake.published.version, onChild } = {}) {
      fake.calls.push(`install ${version}`);
      onChild?.(4242);
      fake.current = { ...installed, ...fake.published, version };
      return { ok: true };
    },
    async upgrade({ channel, onChild }) {
      fake.calls.push(`upgrade ${channel}`);
      onChild(4242);
      await clock.sleep(fake.upgradeMs);
      if (fake.published) {
        const components = fake.dropsComponents ? [] : fake.current.components;
        fake.current = { ...fake.current, ...fake.published, components };
      }
      return fake.upgradeResult;
    },
    async restoreComponents(names, { onChild } = {}) {
      onChild?.(4242);
      fake.calls.push(`restore ${names.join(",")}`);
      if (!fake.restores) return { ok: false, code: "offline" };
      fake.current.components = [...new Set([...fake.current.components, ...names])];
      return { ok: true };
    },
    async keep(info, name) {
      fake.calls.push(`keep ${name}`);
      return fake.keepResult.ok ? { ok: true, path: `/state/toolchains/${name}/bin/tool` } : fake.keepResult;
    },
    async discard(name) {
      fake.calls.push(`discard ${name}`);
    },
    /** Where copies of earlier builds lie, and nothing else does. */
    keeps: (path) => ["/state/toolchains/", "/kept/"].some((place) => String(path).startsWith(place)),
    async runs(path) {
      fake.tried.push(path);
      return true;
    },
  };
  return fake;
}

/** An app's checks: each step takes a second and says what it was told to say. */
export function createFakeChecks(clock, files = new Map()) {
  const fine = { ran: true, code: null, findings: [] };
  const fake = {
    calls: [],
    ms: 1000,
    results: { check: fine, test: fine, build: fine },
    /** What the reader finds, as the audit's own input: files and stretches found twice. */
    facts: new Map(),
    plain: { complete: true, odd: false, links: [], loads: [], exports: [], imported: {}, parts: [], look: { tags: [], frames: [], cases: [], pressed: [], texts: [], joined: [], pairs: [], notes: [], codeFrom: 1 } },
    repeats: { ok: true, value: [] },
    /** What the app's tests bring to the screen: `screens` for each size, by its place in the request. */
    screens: () => [],
    fit: { ran: true, code: null },
    fits: [],
    canShield: true,
    during: () => {},
    /** Right after the reader has read. */
    read: () => {},
  };
  fake.ports = {
    checks: {
      steps: () => ["check", "test", "build"],
      async run(path, root, step, { onChild } = {}) {
        fake.calls.push(`${step} ${path}`);
        onChild?.(4343);
        await clock.sleep(fake.ms);
        await fake.during(step);
        const result = fake.results[step];
        if (result instanceof Error) throw result;
        return result;
      },
    },
    scanner: { capabilities: () => ({ scan: true, look: true }), look: async (_root, names) => {
        const value = new Map(names.map((name) => [name, { ...(fake.facts.get(name) ?? fake.plain), text: files.get(name) ?? "" }]));
        await fake.read();
        return { ok: true, value };
      } },
    repeats: { capabilities: () => ({ repeats: true }), repeats: async () => fake.repeats },
    fit: {
      capabilities: () => ({ measure: true, untouched: fake.canShield }),
      async measure(request) {
        fake.fits.push(request);
        request.onChild?.(4444);
        await clock.sleep(fake.ms);
        await fake.during("fit");
        const screens = request.sizes.flatMap((size, at) => fake.screens(size).map((screen) => ({ size: at, test: 0, step: "open", texts: [], ...screen })));
        const files = request.sizes.flatMap((_, size) => request.tests.map((__, test) => ({ size, test, failed: false, tests: 1, stopped: 0, ends: [] })));
        return { screens, files, other: 0, ...fake.fit };
      },
    },
    sizing: { families: { desk: { names: ["desk"], window: true, sizes: [{ size: "default", width: 1000, height: 800, text: 1 }, { size: "smallest", width: 400, height: 300, text: 1 }, { size: "default", width: 1000, height: 800, text: 1.5 }] }, phone: { names: ["phone"], sizes: [{ width: 390, height: 800, text: 1 }, { width: 320, height: 600, text: 2 }] } }, fixes: { text_cut: "Let it wrap.", out_of_window: "Let it scroll.", out_of_box: "Let it grow.", arrives_still: "Let it come in." } },
    auditRules: { ui: ["src/ui"], screens: ["src/screens"], platform: "tool", basics: {}, surfaces: [], drawing: { through: ["View", "If", "Each"], decor: ["Media"] }, leading: { controls: ["Button"], variants: ["primary"], areas: ["Section", "Card"] }, fonts: ["system-ui"], fixes: { theme_too_early: "Colours come later.", layout_moved: "Put it back.", own_font: "Take the system's.", two_leading: "One leads.", catalog_has_it: "Take that one.", not_reusable: "Pass it in.", unread_file: "Write it plainly.", exception_without_reason: "Say why." } },
  };
  return fake;
}

/** Where the toolchain's maker keeps its guides: a tag for every release, and the folder at each. */
function createFakeMaker(clock) {
  const maker = createFakeIndex(clock);
  const source = { id: 1, name: "maker/tool", folder: "guides", tags: { stable: "v{version}", nightly: "nightly" }, needs: ["tool"] };
  const repo = maker.add({ id: 1, name: "maker/tool" });
  Object.assign(repo, { tags: {}, folders: {} });
  return Object.assign(maker, {
    source,
    repo,
    release(tag, build, files = { "tool/SKILL.md": `guide of ${tag}`, "tool/references/a.md": "a", "design/SKILL.md": "d" }) {
      const commit = build.padEnd(40, "0");
      repo.tags[tag] = commit;
      repo.folders[commit] = { guides: files };
    },
  });
}

/** An agent that says in ONE_SESSION which conversation a command belongs to; `named` and `traces` are for those that say less. */
export function createFakeAgent(id, { named = true, traces = true } = {}) {
  const name = `${id.toUpperCase()}_SESSION`;
  return {
    id,
    sessionIn: (environment) => (!traces ? undefined : !environment[name] ? null : { session: named ? environment[name] : null }),
    heard: (input) => (input?.event === "stop" && !input.busy ? { session: typeof input.session === "string" ? input.session : null, held: input.held === true } : null),
    said: (text) => JSON.stringify({ goOn: text }),
    wiring: {
      file: `.${id}/settings`,
      add: (text) => (text?.startsWith("broken") ? null : text?.includes(`hook ${id}\n`) ? text : `${text ?? ""}hook ${id}\n`),
      take: (text) => (text.startsWith("broken") ? null : text.replace(`hook ${id}\n`, "")),
      trust: id === "one" ? "trust it" : null,
    },
  };
}

/** The app's files, as text by name. */
const filesOf = (world) => ({
  read: async (_root, names) => new Map(names.map((name) => [name, world.files.get(name) ?? null])),
  add: async (_root, files, { within = "." } = {}) => {
    const made = [];
    if (files.some(([name]) => within !== "." && !name.startsWith(`${within}/`))) return { ok: false, code: "outside", made };
    for (const [name, text] of files) {
      const code = world.files.has(name) ? "exists" : made.length === (world.addsOnly ?? 0) ? world.addCode : null;
      if (code) return { ok: false, code, made };
      world.files.set(name, text);
      made.push(name);
    }
    return { ok: true };
  },
  revise: async (_root, name, { from, to }) => {
    await world.onRevise?.(name);
    if (world.refuses?.[name]) return { ok: false, code: world.refuses[name] };
    if ((world.files.get(name) ?? null) !== from) return { ok: false, code: "changed_meanwhile" };
    if (to === null) world.files.delete(name);
    else world.files.set(name, to);
    return { ok: true };
  },
});

export function createWorld(options = {}) {
  const world = { jobs: [], logged: [], kinds: {} };
  world.clock = createFakeClock(options.now);
  world.store = createFakeStore();
  // The person was asked about this app before, so that a first step says nothing else than what it is asked.
  if (!options.unasked) world.store.write("offered-workappa", { at: 0 });
  world.toolchain = createFakeToolchain(world.clock, options.toolchain);
  world.index = createFakeIndex(world.clock);
  world.shop = createFakeWorkshop();
  world.maker = createFakeMaker(world.clock);
  world.shelf = createFakeShelf(world.clock);
  /** What the person's apps have written themselves. */
  world.kept = { store: createFakeStore(), shelf: createFakeShelf(world.clock) };
  /** Without a base library there is no kit to be had. */
  world.kit = { mark: "// From the kit;", names: [], files: ["text.tsx", "index.ts"], controls: "primitives.tsx", bases: [], text: (name) => `// From the kit; ${name}\n` };
  world.chosen = [];
  world.site = createFakeSite();
  world.visitor = createFakeVisitor(world.clock);
  world.shipped = [];
  world.app = { kind: "app", root: "/work/app-a", range: ">=0.10", rangeInvalid: false, dependencies: [], native: false, id: null, name: "app-a" };
  world.fingerprint = "f1";
  world.whole = true;
  /** The programs that read this skill, and the environment a command of theirs has. */
  world.agents = [createFakeAgent("one"), createFakeAgent("two"), createFakeAgent("unnamed", { named: false }), createFakeAgent("traceless", { traces: false })];
  world.environment = {};
  let jobs = 0;
  world.edition = "e1";
  /** The newest toolchain this skill was tried with. */
  world.tried = "0.99.0";
  /** Other versions of this skill that may be run here, by name: what each does with the words it is given. */
  world.others = new Map();
  world.pins = "p1";
  world.lock = { state: "none", packages: [] };
  world.project = { files: ["App.tsx"], tests: [], large: [], outside: [], entry: "App.tsx", aliases: [], design: { platforms: [], window: null, appearance: null, theme: { file: "app.json", both: {}, light: {}, dark: {} } } };
  world.files = new Map();
  world.checks = createFakeChecks(world.clock, world.files);
  world.as = (pid) => {
    const processes = { ...world.processes.forSelf(pid), launch: (...args) => world.processes.launch(...args) };
    const { store, clock, index, shop } = world;
    const updates = createLock({ store, processes, clock }, "update");
    const offered = { probe: shop.probe, shipped: world.shipped, groups: [["Dialog", "Modal"], ["Toast", "Snackbar"], ["DataTable", "Table"]], kinds: ["Button", "Card", "DatePicker", "Dialog", "Input", "Table"], foundations: { Input: ["Textarea"] } };
    const discovery = {
      index,
      boxes: shop.boxesPort,
      scanner: shop.scanner,
      lock: createLock({ store, processes, clock }, "discovery"),
      searches: ["one", "two"],
      surface: SURFACE,
      ...offered,
    };
    return {
      discovery,
      guides: { index: world.maker, shelf: world.shelf, source: () => world.maker.source },
      store,
      clock,
      processes,
      toolchains: [world.toolchain],
      apps: { inspect: async (target) => ({ ...(world.at?.[target] ?? world.app) }), below: async () => world.below ?? [], around: (target) => [target], fingerprint: async () => ({ key: world.fingerprint, whole: world.whole }), written: async (root) => world.writtenAt?.[root] ?? world.fingerprint, source: async (root, besides = []) => ({ says: world.saysBesides?.(besides) ?? world.fingerprint, at: Math.max(0, ...Object.entries(world.changed ?? {}).filter(([name]) => !besides.includes(name.split("/")[0])).map(([, at]) => at)), names: [...(world.names ?? ["App.tsx"])] }), pins: async () => world.pins, lock: async () => world.lock, project: async () => world.project, ...filesOf(world) },
      lock: updates,
      updating: () => updates.holder() !== null,
      tried: world.tried,
      lockFor: (name, given) => createLock({ store, processes, clock }, name, given),
      chosen: world.chosen,
      published: [],
      originOf: (name) => `https://example.com/${name}`.toLowerCase(),
      ...offered,
      kit: world.kit,
      site: world.site,
      visitor: world.visitor,
      searching: { training: ["TrainerOne", "TrainerTwo"], readers: ["FinderOne", "FinderTwo"], fixes: new Proxy({}, { get: (_, rule) => `mend ${String(rule)}` }) },
      places: world.checks.ports.auditRules,
      components: { ...world.kept, lock: createLock({ store: world.kept.store, processes, clock }, "components", { expires: "never" }) },
      ...world.checks.ports,
      edition: world.edition,
      open: async (name) => world.others.get(name) ?? null,
      pageOf: (name) => `/skill/references/${name}.md`,
      leases: createLeases({ store, clock }),
      keyOf: (text) => (text.startsWith("/") ? text.replace(/[^a-z]/g, "") : createHash("sha256").update(text).digest("hex")),
      whenTold: (work) => work(),
      agents: world.agents,
      environment: world.environment,
      entry: "/skill/scripts/hook.mjs",
      reminding: { shim: ".agents/hooks/ask.mjs", shimText: "// Ours. 2\n", shimMark: "// Ours.", note: "Use the skill `the-skill`.", noteMark: "<!-- the-skill -->", skill: "the-skill", made: "AGENTS.md", others: ["ONE.md", "TWO.md"], runs: () => true },
      newJob: () => `job-${(jobs += 1)}`,
      log: { write: (topic, text) => world.logged.push([topic, text]), path: () => null },
    };
  };
  world.processes = createFakeProcesses(world);
  world.processes.table.set(200, "start-200");
  world.deps = world.as(100);
  world.settle = () => Promise.all(world.jobs);
  return world;
}
