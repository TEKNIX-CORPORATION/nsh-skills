/** The repository on this machine and the one it is pushed to. */
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { Stop } from "./core.mjs";

/** Which repository is meant is said by the folder alone, here and in all that is started from here. A hook of git, for one, says it otherwise. How it is reached stays as it was asked for. */
export function byFolderOnly(env = process.env) {
  for (const name of spawnSync("git", ["rev-parse", "--local-env-vars"], { encoding: "utf8" }).stdout.split("\n").filter((one) => one && !one.startsWith("GIT_CONFIG"))) delete env[name];
}

export function createRepository({ directory }) {
  const git = (...args) => {
    const { status, stdout, stderr } = spawnSync("git", args, { cwd: directory, encoding: "utf8" });
    if (status !== 0) throw new Stop(`git ${args.find((one) => /^[a-z][a-z-]+$/.test(one))}: ${stderr.trim()}`);
    return stdout.trim();
  };
  const quietly = (...args) => {
    const { status, stdout } = spawnSync("git", args, { cwd: directory, encoding: "utf8" });
    return status === 0 ? stdout.trim() : null;
  };
  return {
    branch: () => git("branch", "--show-current"),
    clean: () => git("status", "--porcelain") === "",
    fetch: () => void git("fetch", "-q", "origin", "main"),
    /** The files of a folder as this commit has them, whatever lies there now or is ignored there. */
    filesAt(commit, folder) {
      const files = new Map();
      for (const line of git("ls-tree", "-r", "-z", `${commit}:${folder}`).split("\0").filter(Boolean)) {
        const [, mode, kind, id, name] = /^(\d+) (\w+) ([0-9a-f]+)\t(.+)$/s.exec(line) ?? [];
        if (name.split("/").some((part) => part.startsWith("."))) continue;
        if (kind !== "blob" || mode === "120000") throw new Stop(`${name} is no file`);
        const { status, stdout } = spawnSync("git", ["cat-file", "blob", id], { cwd: directory, maxBuffer: 64 * 1024 * 1024 });
        if (status !== 0) throw new Stop(`git cannot read ${name}`);
        files.set(name, stdout);
      }
      return new Map([...files].sort(([one], [other]) => (one < other ? -1 : 1)));
    },
    /** A file of our own that is no part of what is kept here, for every folder this repository is worked on in. */
    aside: (name) => path.join(path.resolve(directory, git("rev-parse", "--git-common-dir")), name),
    /** Gives a folder with all of this commit and nothing else to `work`, and takes it away again. */
    async apart(commit, work) {
      const box = mkdtempSync(path.join(tmpdir(), "nsh commit "));
      try {
        const copy = path.join(box, "all");
        // No hook of this machine has a hand in what is looked at.
        const plain = ["-c", `core.hooksPath=${path.join(box, "none")}`];
        git(...plain, "clone", "-q", "--shared", "--no-checkout", directory, copy);
        git(...plain, "-C", copy, "checkout", "-q", "--detach", commit);
        return await work(copy);
      } finally {
        rmSync(box, { recursive: true, force: true, maxRetries: 5 });
      }
    },
    head: () => git("rev-parse", "HEAD"),
    upstream: () => git("rev-parse", "origin/main"),
    /** The commit a tag is on, here or on the server; null where it is on none. */
    tagged(tag) {
      const here = quietly("rev-parse", "-q", "--verify", `refs/tags/${tag}^{commit}`) || null;
      const there = Object.fromEntries(git("ls-remote", "origin", `refs/tags/${tag}`, `refs/tags/${tag}^{}`).split("\n").filter(Boolean).map((line) => line.split("\t").reverse()));
      const outside = there[`refs/tags/${tag}^{}`] ?? there[`refs/tags/${tag}`] ?? null;
      if (here && outside && here !== outside) throw new Stop(`${tag} is on one commit here and on another on the server`);
      return outside ?? here;
    },
    tag: (tag, commit) => void git("tag", tag, commit),
    /** Nothing happens where it is there already. */
    push: (tag) => void (quietly("rev-parse", "-q", "--verify", `refs/tags/${tag}`) && git("push", "-q", "origin", `refs/tags/${tag}`)),
  };
}
