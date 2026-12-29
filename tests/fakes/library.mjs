/** Facts as a scanner would give them, and repositories that hold them. */

export const SURFACE = { platform: "kit", modules: { kit: ["View", "Text"] }, themeCalls: ["setTheme"], quietCalls: [], harmlessUrls: [] };

const part = (name, extra = {}) => ({ names: name ? [name] : [], words: name ? [name] : [], globals: [], calls: [], acts: false, urls: [], ...extra });

/** A file with these components. `extra` goes into every one of them. */
export function fileOf(names, extra = {}) {
  return {
    complete: true,
    odd: false,
    links: [{ from: "kit", names: ["View"], types: [], whole: false, typeOnly: false, exportsAll: false }],
    loads: [],
    exports: names.map((name) => ({ name, original: name })),
    imported: { View: { from: "kit", original: "View" }, setTheme: { from: "kit", original: "setTheme" } },
    parts: names.map((name) => part(name, extra)),
  };
}

export const COMPONENTS = ["Accordion", "Alert", "Avatar", "Badge", "Button", "Card", "Checkbox", "Dialog", "Input", "Select", "Table", "Tabs"];

/** One commit's content: twelve plain components, one file and one import path each, unless told otherwise. */
export function release({ module = "lib", names = COMPONENTS, manifest = {}, extra = {} } = {}) {
  const files = Object.fromEntries(names.map((name) => [`src/${name}.tsx`, fileOf([name], extra)]));
  const exported = Object.fromEntries(names.map((name) => [`${module}/${name}`, `src/${name}.tsx`]));
  return { manifest: { name: module, exports: exported, ...manifest }, files };
}

const DAY = 24 * 60 * 60 * 1000;

export function createFakeIndex(clock) {
  const index = {
    repos: [],
    calls: [],
    /** Set to answer the n-th call of a kind with trouble: `{ search: { 1: "offline" } }`. */
    trouble: {},
    add({ id, name, head = `head-${id}`, commits, ...rest }) {
      const repo = { id, name, fork: false, archived: false, stars: 10, createdAt: clock.now() - 90 * DAY, pushedAt: clock.now() - DAY, head, commits: commits ?? { [head]: release({ module: `lib-${id}` }) }, ...rest };
      index.repos.push(repo);
      return repo;
    },
    count: (kind) => index.calls.filter((call) => call.startsWith(`${kind} `)).length,
  };
  const asked = (kind, what) => {
    index.calls.push(`${kind} ${what}`);
    const code = index.trouble[kind]?.[index.count(kind)] ?? index.trouble[kind]?.all;
    return code ? { ok: false, code } : null;
  };
  const find = (name) => index.repos.find((repo) => repo.name === name || repo.formerly === name);
  const at = (name, commit) => find(name)?.commits[commit ?? find(name).head];
  const rowOf = ({ id, name, fork, archived, stars, createdAt, pushedAt }) => ({ id, name, fork, archived, stars, createdAt, pushedAt });
  Object.assign(index, {
    search: async (words) => asked("search", words) ?? { ok: true, value: index.repos.filter((repo) => !repo.unlisted).map(rowOf) },
    repository: async (name) => asked("repository", name) ?? (find(name) ? { ok: true, value: rowOf(find(name)) } : { ok: false, code: "gone" }),
    head: async (name) => asked("head", name) ?? (find(name) ? { ok: true, value: find(name).head } : { ok: false, code: "gone" }),
    manifest: async (name, commit) => {
      const trouble = asked("manifest", `${name} ${commit}`);
      const held = at(name, commit)?.manifest;
      return trouble ?? (held ? { ok: true, value: held } : { ok: false, code: "gone" });
    },
    tagged: async (name, tag) => {
      const trouble = asked("tagged", `${name} ${tag}`);
      const commit = find(name)?.tags?.[tag];
      return trouble ?? (commit ? { ok: true, value: commit } : { ok: false, code: "gone" });
    },
    folder: async (name, commit, folder) => {
      const trouble = asked("folder", `${name} ${commit} ${folder}`);
      await index.during?.();
      const held = find(name)?.folders?.[commit]?.[folder];
      return trouble ?? (held ? { ok: true, value: new Map(Object.entries(held).map(([file, text]) => [file, Buffer.from(text)])) } : { ok: false, code: "gone" });
    },
    snapshot: async (name, commit) => asked("snapshot", `${name} ${commit}`) ?? (at(name, commit) ? { ok: true, value: at(name, commit) } : { ok: false, code: "gone" }),
    address: (name) => `https://index.example/${name}`,
    origin: (name) => `https://index.example/${name}`.toLowerCase(),
  });
  return index;
}

/** Sets of files. `spoil` does to one what happens to files on a disk. */
export function createFakeShelf(clock) {
  const shelf = {
    sets: new Map(),
    putCode: null,
    spoil: (id) => void (shelf.sets.get(id).spoiled = true),
    async look(id) {
      const set = shelf.sets.get(id);
      return set && !set.spoiled ? { names: [...set.files.keys()].sort(), place: (name) => `/state/guides/${id}/${name}` } : null;
    },
    async put(id, files, { proof } = {}) {
      if (shelf.putCode) return { ok: false, code: shelf.putCode };
      if (proof && !(await proof((name) => `/state/guides/.new-${id}/${name}`))) return { ok: false, code: "does_not_run" };
      if (!(await shelf.look(id))) shelf.sets.set(id, { files, at: clock.now() });
      return { ok: true };
    },
    async read(id) {
      return (await shelf.look(id)) && new Map(shelf.sets.get(id).files);
    },
    list: async () => [...shelf.sets.keys()],
    drop: async (id) => void shelf.sets.delete(id),
    async used(id, at) {
      if (await shelf.look(id)) shelf.sets.get(id).at = at;
    },
    async clear(before) {
      for (const [id, { at }] of shelf.sets) if (at < before) shelf.sets.delete(id);
    },
  };
  return shelf;
}

/** A box holds what `snapshot` gave; a scanner reads the facts straight out of it. */
export function createFakeWorkshop() {
  const shop = { open: 0, boxes: new Map(), scanCode: null, probeCode: null, probed: [], can: { scan: true, probe: true }, /** What each file of the app imports. */ imports: {}, tried: () => ({}), beforeProbe: async () => {} };
  shop.boxesPort = {
    async open(value) {
      if (value.bad) return { ok: false, code: "bad_archive" };
      const root = `box-${shop.boxes.size}`;
      shop.boxes.set(root, value);
      shop.open += 1;
      const close = () => {
        shop.open -= 1;
      };
      return { ok: true, value: { root, names: Object.keys(value.files), digest: (name) => `hash of ${name}`, close } };
    },
  };
  shop.scanner = {
    capabilities: () => ({ scan: shop.can.scan, look: shop.can.look === true }),
    look: async (_root, names) => (shop.lookCode ? { ok: false, code: shop.lookCode } : { ok: true, value: new Map(names.map((name) => [name, { complete: shop.half !== true, links: (shop.imports[name] ?? []).map((from) => ({ from })) }])) }),
    scan: async (root, names) => (shop.scanCode ? { ok: false, code: shop.scanCode } : { ok: true, value: new Map(names.map((name) => [name, shop.boxes.get(root).files[name]])) }),
  };
  shop.probe = {
    capabilities: () => ({ probe: shop.can.probe }),
    host: () => "test-host",
    async probe(request) {
      shop.probed.push(request);
      await shop.beforeProbe(request);
      if (shop.probeCode) return { ok: false, code: shop.probeCode };
      return { ok: true, value: { checks: true, builds: true, failing: [], tokenFailing: [], unstyled: [], ...shop.tried(request) } };
    },
  };
  return shop;
}
