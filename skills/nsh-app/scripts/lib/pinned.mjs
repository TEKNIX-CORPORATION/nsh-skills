import { createHash, randomUUID } from "node:crypto";
import { chmodSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { readArchive } from "./archive.mjs";

/** Which of the published builds fits this machine: "linux-x64-musl" where the C library is musl. */
export function hostName() {
  const base = `${process.platform}-${process.arch}`;
  if (process.platform !== "linux") return base;
  const glibc = process.report?.getReport?.().header?.glibcVersionRuntime;
  return `${base}-${glibc ? "gnu" : "musl"}`;
}

/** An agent's sandbox may keep this command from there. It often keeps it from the network as well, and that is not what is to be told. */
function mayWrite(directory) {
  const probe = path.join(directory, `.${randomUUID()}`);
  try {
    mkdirSync(directory, { recursive: true });
    writeFileSync(probe, "", { flag: "wx" });
    rmSync(probe);
    return true;
  } catch {
    return false;
  }
}

/**
 * One program out of an npm package, of one version, checked against the
 * checksum this skill was released with. Nothing of the package is run to
 * install it.
 *
 * `pin` is `{ version, builds: { host: { package, file, integrity } } }`.
 */
export function pinnedProgram({ directory, name, pin, request = fetch }) {
  const build = pin.builds[hostName()];
  const program = path.join(directory, `${name}-${pin.version}${process.platform === "win32" ? ".exe" : ""}`);

  async function provide() {
    if (!build) return { ok: false, code: "unsupported" };
    if (existsSync(program)) return { ok: true, program };
    if (!mayWrite(directory)) return { ok: false, code: "denied" };
    const archive = `${build.package.split("/").pop()}-${pin.version}.tgz`;
    let bytes;
    try {
      const response = await request(`https://registry.npmjs.org/${build.package}/-/${archive}`, { signal: AbortSignal.timeout(120_000) });
      if (!response.ok) return { ok: false, code: "failed" };
      bytes = Buffer.from(await response.arrayBuffer());
    } catch {
      return { ok: false, code: "offline" };
    }
    if (`sha512-${createHash("sha512").update(bytes).digest("base64")}` !== build.integrity) return { ok: false, code: "bad_checksum" };
    const content = readArchive(bytes, { mostBytes: 200 * 1024 * 1024, mostFiles: 40 }).get(build.file);
    if (!content) return { ok: false, code: "failed" };
    try {
      const draft = `${program}.${randomUUID()}`;
      writeFileSync(draft, content, { flag: "wx" });
      chmodSync(draft, 0o755);
      renameSync(draft, program);
    } catch {
      // Another session put it there first, and on Windows a program in use cannot be replaced.
      if (!existsSync(program) || !readFileSync(program).equals(content)) return { ok: false, code: "failed" };
    }
    return { ok: true, program };
  }

  return { supported: build !== undefined, provide };
}
