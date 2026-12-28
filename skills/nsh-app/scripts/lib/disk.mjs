/** Files that must neither be lost with the power nor take the place of somebody else's. */
import { chmodSync, closeSync, constants, copyFileSync, fsyncSync, linkSync, mkdirSync, openSync, rmSync, statSync } from "node:fs";
import path from "node:path";

function sync(at, { flags = "r", open = openSync, flush = fsyncSync } = {}) {
  const handle = open(at, flags);
  try {
    flush(handle);
  } finally {
    closeSync(handle);
  }
}

/** There is no such thing on this disk, which is no reason to stop. */
const NO_SUCH_THING = ["EINVAL", "ENOTSUP", "ENOSYS"];
/** The same for a directory: Windows opens none, and one may be writable without being readable. */
const NOT_FOR_DIRECTORIES = [...NO_SUCH_THING, "EISDIR", "EPERM", "EACCES", "EBADF"];

/** On the disk, not only on its way there. What cannot be brought there is an error. */
export function flushFile(at, { platform = process.platform, ...given } = {}) {
  // Windows does this only for a file that is open for writing, and one that is read-only cannot be opened so.
  const windows = platform === "win32";
  try {
    sync(at, { ...given, flags: windows ? "r+" : "r" });
  } catch (error) {
    if (!NO_SUCH_THING.includes(error.code) && !(windows && ["EPERM", "EACCES"].includes(error.code))) throw error;
  }
}

/** The names in a directory, which are lost apart from what the files say. That one is gone stands in the one above it. */
export function flushDirectory(at, given = {}) {
  try {
    sync(at, given);
  } catch (error) {
    if (error.code === "ENOENT" && path.dirname(at) !== at) flushDirectory(path.dirname(at), given);
    else if (error.code !== "ENOENT" && !NOT_FOR_DIRECTORIES.includes(error.code)) throw error;
  }
}

/** Makes a directory and those above it that are missing, none of which is lost with the power afterwards. */
export function makeDirectory(at, { mode, flush = flushDirectory } = {}) {
  const missing = [];
  for (let up = path.resolve(at); !statSync(up, { throwIfNoEntry: false }) && path.dirname(up) !== up; up = path.dirname(up)) missing.push(up);
  if (missing.length === 0) return;
  mkdirSync(at, { recursive: true, ...(mode !== undefined && { mode }) });
  for (const made of missing.reverse()) flush(path.dirname(made));
}

/** Puts a finished file where there is none, and never over one: false when there was one. */
export function placeNew(draft, file, { link = linkSync, copy = copyFileSync, flush = flushFile } = {}) {
  try {
    link(draft, file);
  } catch (error) {
    if (error.code === "EEXIST") return false;
    try {
      copy(draft, file, constants.COPYFILE_EXCL);
      chmodSync(file, statSync(draft).mode & 0o777);
      // This is another file than the one that was brought to the disk before.
      flush(file);
    } catch (second) {
      if (second.code === "EEXIST") return false;
      throw second;
    }
  }
  rmSync(draft, { force: true });
  return true;
}
