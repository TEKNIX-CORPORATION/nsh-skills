import { execFile } from "node:child_process";
import { pathToFileURL } from "node:url";

const TRY_MS = 5_000;
/** Runs one command of the version in question and prints what came of it, and nothing that it prints itself. */
const TRIAL = `const [, at] = process.argv; const say = process.stdout.write.bind(process.stdout); process.stdout.write = () => true;
import(at).then((it) => it.run({ v: 1, words: ["selftest"], home: null, until: null, skill: null, open: async () => null })).then(({ answer }) => say(JSON.stringify(answer)), () => {}).finally(() => process.exit(0));`;

/** Versions of this skill as modules of this very program. */
export function createNodeEditions({ log, tryMs = TRY_MS }) {
  return {
    id: "node-editions",
    async load(file) {
      try {
        const { run } = await import(pathToFileURL(file).href);
        return typeof run === "function" ? run : null;
      } catch (error) {
        log.write("editions", `${file}\n${String(error?.stack ?? error)}`);
        return null;
      }
    },
    works: (file) =>
      new Promise((resolve) => {
        const options = { timeout: tryMs, killSignal: "SIGKILL", encoding: "utf8", windowsHide: true, maxBuffer: 1024 * 1024 };
        execFile(process.execPath, ["--input-type=module", "-e", TRIAL, pathToFileURL(file).href], options, (error, stdout, stderr) => {
          let said = null;
          try {
            said = JSON.parse(stdout);
          } catch {
            // It has not come that far.
          }
          if (said?.code !== "works") log.write("editions", `${file} was tried\n${String(error ?? "")}\n${stdout}\n${stderr}`);
          resolve(!error && said?.code === "works");
        });
      }),
  };
}
