import { existsSync, realpathSync } from "node:fs";
import { homedir } from "node:os";

const SANDBOX = "/usr/bin/sandbox-exec";

/** Whether this machine can run a command with no network and no writes outside given places. */
export function canConfine() {
  return process.platform === "darwin" && existsSync(SANDBOX);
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
  const profile = `(version 1)\n(allow default)\n(deny file-write* (subpath ${quoted(realpathSync(protect))}))`;
  return [SANDBOX, ["-p", profile, command, ...args]];
}
