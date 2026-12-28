import { closeSync, fsyncSync, linkSync, openSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { flushDirectory, makeDirectory } from "../../lib/disk.mjs";

let counter = 0;

/** One JSON file per name. A reader sees the old file or the new one, never half of one. */
export function createStateFiles(directory) {
  const fileOf = (name) => {
    if (!/^[a-z0-9][a-z0-9-]*$/.test(name)) throw new Error(`bad state name: ${name}`);
    return path.join(directory, `${name}.json`);
  };
  const draftOf = (value) => {
    const text = JSON.stringify(value);
    makeDirectory(directory, { mode: 0o700 });
    counter += 1;
    const draft = path.join(directory, `.${process.pid}-${counter}.tmp`);
    const handle = openSync(draft, "w", 0o600);
    try {
      writeFileSync(handle, text);
      // What stands here decides how an interrupted repair goes on, so it must not be lost with the power.
      fsyncSync(handle);
    } finally {
      closeSync(handle);
    }
    return draft;
  };

  return {
    writable() {
      try {
        rmSync(draftOf(null));
        return true;
      } catch {
        return false;
      }
    },
    read(name) {
      try {
        return JSON.parse(readFileSync(fileOf(name), "utf8"));
      } catch {
        return null;
      }
    },
    write(name, value) {
      const file = fileOf(name);
      const draft = draftOf(value);
      try {
        renameSync(draft, file);
        // A repair begins to write into the app right after it has written here what it is about to do.
        flushDirectory(directory);
      } finally {
        rmSync(draft, { force: true });
      }
    },
    create(name, value) {
      const file = fileOf(name);
      const draft = draftOf(value);
      try {
        linkSync(draft, file);
        return true;
      } catch (error) {
        if (error.code === "EEXIST") return false;
        return createWithoutLinks(file, value);
      } finally {
        rmSync(draft, { force: true });
      }
    },
    list(prefix) {
      try {
        const names = readdirSync(directory).filter((name) => name.endsWith(".json") && name.startsWith(prefix));
        return names.map((name) => name.slice(0, -5));
      } catch {
        return [];
      }
    },
    remove(name) {
      rmSync(fileOf(name), { force: true });
    },
  };
}

/** For file systems without hard links. */
function createWithoutLinks(file, value) {
  try {
    writeFileSync(file, JSON.stringify(value), { flag: "wx", mode: 0o600 });
    return true;
  } catch (error) {
    if (error.code === "EEXIST") return false;
    throw error;
  }
}
