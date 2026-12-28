import { createHash, randomUUID } from "node:crypto";
import { mkdirSync, realpathSync, rmSync } from "node:fs";
import path from "node:path";
import { BadArchive, readArchive, writeFiles } from "../../lib/archive.mjs";

const LIMITS = { mostBytes: 60 * 1024 * 1024, mostFiles: 20_000 };

/** Unpacks a repository's archive into a directory of its own, for reading. */
export function createLocalBox({ directory }) {
  return {
    async open(bytes) {
      const root = path.join(directory, `source-${randomUUID()}`);
      const close = () => rmSync(root, { recursive: true, force: true });
      try {
        const files = readArchive(bytes, LIMITS);
        mkdirSync(root, { recursive: true });
        writeFiles(files, root);
        const digest = (name) => createHash("sha256").update(files.get(name)).digest("hex");
        const value = { root: realpathSync(root), names: [...files.keys()], digest, close };
        return { ok: true, value };
      } catch (error) {
        close();
        if (error instanceof BadArchive || error.code === "EEXIST" || error.code === "ENOTDIR") return { ok: false, code: "bad_archive" };
        return { ok: false, code: "no_room" };
      }
    },
  };
}
