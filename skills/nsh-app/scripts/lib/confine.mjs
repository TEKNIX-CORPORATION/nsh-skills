import { spawnSync } from "node:child_process";
import { realpathSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";

const SANDBOX = "/usr/bin/sandbox-exec";

let confines = null;

/** Whether a command can be run here with no network and no writes outside given places. It cannot where this process is held that way itself. */
export function canConfine() {
  confines ??= process.platform === "darwin" && spawnSync(SANDBOX, ["-p", "(version 1)\n(allow default)", "/usr/bin/true"], { stdio: "ignore" }).status === 0;
  return confines;
}

const quoted = (file) => `"${file.replaceAll("\\", "\\\\").replaceAll('"', '\\"')}"`;

/**
 * The command wrapped so that it has no network, writes only below `write`,
 * and reads nothing of the user's home except `read` and `write`.
 */
export function confined(command, args, { read = [], write = [] }) {
  if (!canConfine()) throw new Error("this machine cannot confine a command");
  const real = (file) => realpathSync(file);
  const writes = write.map(real);
  const profile = [
    "(version 1)",
    "(allow default)",
    "(deny network*)",
    "(deny file-write*)",
    `(allow file-write* (literal "/dev/null") ${writes.map((file) => `(subpath ${quoted(file)})`).join(" ")})`,
    `(deny file-read-data (subpath ${quoted(real(homedir()))}))`,
    `(allow file-read* ${[...read.map(real), ...writes].map((file) => `(subpath ${quoted(file)})`).join(" ")})`,
  ].join("\n");
  return [SANDBOX, ["-p", profile, command, ...args]];
}

/** The command wrapped so that it cannot write below `protect`; as it is where the machine cannot do that. */
export function shielded(command, args, protect) {
  if (!canConfine()) return [command, args];
  return [SANDBOX, ["-p", `(version 1)\n(allow default)\n(deny file-write* (subpath ${quoted(realpathSync(protect))}))`, command, ...args]];
}

/** Where a file is, or would be: what leads to it may be a link, and it may not be there yet. */
function placeOf(file) {
  try {
    return realpathSync(file);
  } catch {
    const above = path.dirname(file);
    return above === file ? file : path.join(placeOf(above), path.basename(file));
  }
}

/** The command wrapped so that it writes only below `write`, or anywhere where that is not given, and never to the files in `keep`. */
export function writing(command, args, { write = null, keep = [] }) {
  if (!canConfine()) throw new Error("this machine cannot confine a command");
  const of = (kind, files) => files.map((file) => `(${kind} ${quoted(placeOf(file))})`).join(" ");
  const profile = ["(version 1)", "(allow default)"];
  if (write) profile.push("(deny file-write*)", `(allow file-write* (literal "/dev/null") ${of("subpath", write)})`);
  if (keep.length > 0) profile.push(`(deny file-write* ${of("literal", keep)})`);
  return [SANDBOX, ["-p", profile.join("\n"), command, ...args]];
}
