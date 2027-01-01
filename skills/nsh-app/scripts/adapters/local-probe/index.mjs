import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { canConfine, confined } from "../../lib/confine.mjs";
import { run } from "../../lib/run.mjs";

const TOKEN_ERROR = /'(?:[^']*\| )?(?:ColorToken|keyof Tokens)(?: \|[^']*)?'/;

function writeApp(directory, { module, components, range }) {
  mkdirSync(directory, { recursive: true });
  const dependencies = module ? { [module.name]: { path: module.directory } } : {};
  const manifest = { name: "probe", id: "dev.example.probe", version: "0.0.1", build: 1, capabilities: {}, dependencies };
  if (range) manifest.nsh = range;
  writeFileSync(path.join(directory, "nsh.json"), JSON.stringify(manifest));
  writeFileSync(path.join(directory, "tsconfig.json"), '{"extends":"./.nsh/tsconfig.json","include":["*.tsx"]}');
  const bySpecifier = new Map();
  for (const { name, specifier } of components) bySpecifier.set(specifier, [...(bySpecifier.get(specifier) ?? []), name]);
  const imports = [...bySpecifier].map(([specifier, names]) => `import { ${names.join(", ")} } from ${JSON.stringify(specifier)};`);
  const used = components.map(({ name }) => name).join(", ");
  const text = `import { mount, Text } from "nsh";\n${imports.join("\n")}\nexport const used: unknown[] = [${used}];\nmount(() => <Text>{String(used.length)}</Text>);\n`;
  writeFileSync(path.join(directory, "App.tsx"), text);
}

/** Checks and bundles an unknown library in a home of its own, without network. Its code is compiled, never run. */
export function createLocalProbe({ directory, log }) {
  const environment = (box, cache) => ({
    PATH: "/usr/bin:/bin",
    HOME: path.join(box, "home"),
    NSH_HOME: path.join(box, "modules"),
    NSH_CACHE: cache,
    TMPDIR: path.join(box, "tmp"),
    NSH_PREBUILD: "0",
    NO_COLOR: "1",
    LC_ALL: "C",
  });

  function makeBox() {
    const box = path.join(directory, `box-${randomUUID()}`);
    for (const name of ["home", "modules", "tmp"]) mkdirSync(path.join(box, name), { recursive: true });
    return realpathSync(box);
  }

  /** The toolchains that have been seen to have what they need. One that is replaced has another build. */
  const warmed = new Set();

  /**
   * The type checker is fetched by a run that has network but nothing unknown
   * in it. Each toolchain wants one of its own, and only it can tell which: what
   * lies in the cache may be from the one before. Where it is there, this takes
   * no network.
   */
  async function warm(toolchain) {
    const cache = path.join(directory, "cache");
    mkdirSync(cache, { recursive: true });
    const which = JSON.stringify([toolchain.path, toolchain.version, toolchain.build]);
    if (warmed.has(which)) return cache;
    const box = makeBox();
    try {
      const app = path.join(box, "app");
      writeApp(app, { components: [] });
      const result = await run(toolchain.path, ["check"], { cwd: app, env: environment(box, cache), timeoutMs: 120_000 });
      if (result.exit !== 0) {
        log.write("probe", `the empty app failed\n${result.stdout}\n${result.stderr}`);
        return null;
      }
      warmed.add(which);
      return cache;
    } finally {
      rmSync(box, { recursive: true, force: true });
    }
  }

  return {
    id: "local-probe",
    capabilities: () => ({ probe: canConfine() }),
    host: () => `${process.platform}-${process.arch}`,

    async probe({ root, name, components, toolchain }) {
      const cache = await warm(toolchain);
      if (!cache) return { ok: false, code: "no_type_checker" };
      const module = { name, directory: realpathSync(root) };
      const box = makeBox();
      try {
        const app = path.join(box, "app");
        writeApp(app, { module, components });
        const closedIn = (command, cwd) => {
          // The program alone: what lies around it may be a folder of the person's with everything they work on.
          const program = realpathSync(toolchain.path);
          const [sandbox, words] = confined(program, [command], { read: [program, cache, module.directory], write: [box] });
          return run(sandbox, words, { cwd, env: environment(box, cache), timeoutMs: 60_000, sink: path.join(box, `${command}.txt`), most: 16 * 1024 * 1024 });
        };
        const results = [];
        for (const command of ["check", "build"]) {
          const result = await closedIn(command, app);
          results.push(result);
          if (result.exit !== 0 || result.timedOut) log.write(`probe ${command}`, result.stdout.slice(0, 20_000));
        }
        const fileIn = (line) => {
          const found = line.match(/^(?:warn )?(.+?\.tsx?)[(:]\d+/)?.[1];
          if (!found) return null;
          const file = path.relative(module.directory, path.resolve(app, found)).split(path.sep).join("/");
          return file.startsWith("..") ? null : file;
        };
        const [check, build] = results;
        const errors = check.stdout.split("\n").filter((line) => /: error TS\d+:/.test(line));
        // Not a word on any file: whether the toolchain runs closed in at all, an app with nothing in it tells.
        if (check.exit !== 0 && errors.length === 0) {
          const empty = path.join(box, "empty");
          writeApp(empty, { components: [] });
          const plain = await closedIn("check", empty);
          if (plain.exit !== 0) return { ok: false, code: "toolchain_closed" };
        }
        const unstyled = build.stdout.split("\n").filter((line) => /: unknown class /.test(line));
        const files = (lines) => [...new Set(lines.map(fileIn).filter(Boolean))];
        return {
          ok: true,
          value: {
            checks: check.exit === 0,
            builds: build.exit === 0 && existsSync(path.join(app, ".nsh", "out")),
            failing: files(errors),
            tokenFailing: files(errors.filter((line) => TOKEN_ERROR.test(line))),
            unstyled: files(unstyled),
          },
        };
      } finally {
        rmSync(box, { recursive: true, force: true });
      }
    },
  };
}
