/** The key that signs versions, in the keychain of whoever brings them out. It is handed over by the standard input and never by a word of a command, which every program on the machine can read. */
import { spawnSync } from "node:child_process";

const ACCOUNT = "release";
export const SERVICE = process.env.NSH_SKILLS_KEY ?? "nsh-skills-release";

export function createKeychain({ service = SERVICE, command = "/usr/bin/security" } = {}) {
  if (!/^[a-z0-9-]{1,60}$/.test(service)) throw new Error("bad name for a key");
  return {
    read() {
      const { status, stdout } = spawnSync(command, ["find-generic-password", "-a", ACCOUNT, "-s", service, "-w"], { encoding: "utf8" });
      return status === 0 ? stdout.trim() : null;
    },
    write(secret) {
      if (!/^[A-Za-z0-9+/]{43}=$/.test(secret)) throw new Error("that is no key");
      const { status } = spawnSync(command, ["-i"], { encoding: "utf8", input: `add-generic-password -U -a ${ACCOUNT} -s ${service} -l "nsh-skills: signs new versions" -w ${secret}\n` });
      if (status !== 0 || this.read() !== secret) throw new Error("the keychain did not take the key");
    },
  };
}
