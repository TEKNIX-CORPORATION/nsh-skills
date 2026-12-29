/** A version of this skill as one file: all of its files by name, compressed. What is in it is looked at by whoever opens it; here it is only kept from growing without end. */
import { gunzipSync, gzipSync } from "node:zlib";

export const MOST_BYTES = 8 * 1024 * 1024;
const MOST_FILES = 1000;

/** The same files make the same bytes, on every day. */
export function pack(files) {
  const listed = [...files].sort(([one], [other]) => (one < other ? -1 : 1)).map(([name, bytes]) => [name, Buffer.from(bytes).toString("base64")]);
  return gzipSync(Buffer.from(JSON.stringify({ v: 1, files: listed })), { level: 9 });
}

export function unpack(bytes) {
  let text;
  try {
    text = gunzipSync(bytes, { maxOutputLength: 2 * MOST_BYTES }).toString("utf8");
  } catch (error) {
    return { ok: false, code: error.code === "ERR_BUFFER_TOO_LARGE" ? "too_large" : "bad_archive" };
  }
  try {
    const { v, files } = JSON.parse(text);
    if (v !== 1 || !Array.isArray(files) || !files.every((entry) => Array.isArray(entry) && entry.length === 2 && entry.every((part) => typeof part === "string"))) return { ok: false, code: "bad_archive" };
    if (files.length > MOST_FILES) return { ok: false, code: "too_large" };
    const found = new Map(files.map(([name, content]) => [name, Buffer.from(content, "base64")]));
    return found.size === files.length ? { ok: true, value: found } : { ok: false, code: "bad_archive" };
  } catch {
    return { ok: false, code: "bad_archive" };
  }
}
