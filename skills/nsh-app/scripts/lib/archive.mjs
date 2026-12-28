import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { gunzipSync } from "node:zlib";

const BLOCK = 512;

export class BadArchive extends Error {}

function text(bytes) {
  const end = bytes.indexOf(0);
  return bytes.subarray(0, end < 0 ? bytes.length : end).toString("utf8");
}

function size(bytes) {
  if (bytes[0] & 0x80) throw new BadArchive("oversized entry");
  const digits = text(bytes).trim();
  if (!/^[0-7]*$/.test(digits)) throw new BadArchive("bad size");
  return digits === "" ? 0 : Number.parseInt(digits, 8);
}

/** The path a pax header gives the next entry. */
function paxPath(bytes) {
  let found = null;
  for (let at = 0; at < bytes.length; ) {
    const space = bytes.indexOf(0x20, at);
    const length = Number(bytes.subarray(at, space).toString("latin1"));
    if (space < 0 || !Number.isSafeInteger(length) || length <= space - at + 1 || at + length > bytes.length) {
      throw new BadArchive("bad header");
    }
    const [key, ...rest] = bytes.subarray(space + 1, at + length - 1).toString("utf8").split("=");
    if (key === "path") found = rest.join("=");
    if (key === "size") throw new BadArchive("oversized entry");
    at += length;
  }
  return found;
}

/** A relative path below the archive's single top directory, or an error: nothing may name a place outside. */
function safePath(name) {
  const parts = name.split("/").filter((part) => part !== "" && part !== ".");
  // A part that ends in a dot is ".." or a name that Windows would shorten.
  const bad = name.startsWith("/") || /[\\\0:]/.test(name) || parts.some((part) => /[. ]$/.test(part));
  if (bad) throw new BadArchive("path leaves the archive");
  return parts.slice(1).join("/");
}

/**
 * The regular files of a .tar.gz. Links are left out rather than followed, and
 * two names that one file system would merge are an error: what is read here
 * must be what a checkout would hold.
 */
export function readArchive(bytes, { mostBytes, mostFiles }) {
  let tar;
  try {
    tar = gunzipSync(bytes, { maxOutputLength: mostBytes });
  } catch {
    throw new BadArchive("not an archive, or too large when unpacked");
  }
  const files = new Map();
  const taken = new Set();
  let longName = null;
  for (let at = 0; at + BLOCK <= tar.length; ) {
    const header = tar.subarray(at, at + BLOCK);
    at += BLOCK;
    if (header.every((byte) => byte === 0)) break;
    const length = size(header.subarray(124, 136));
    if (at + length > tar.length) throw new BadArchive("cut short");
    const body = tar.subarray(at, at + length);
    at += Math.ceil(length / BLOCK) * BLOCK;
    const type = String.fromCharCode(header[156] || 0x30);
    if (type === "x") {
      longName = paxPath(body) ?? longName;
      continue;
    }
    if (type === "L") {
      longName = text(body);
      continue;
    }
    const prefix = text(header.subarray(345, 500));
    const name = longName ?? (prefix ? `${prefix}/${text(header.subarray(0, 100))}` : text(header.subarray(0, 100)));
    longName = null;
    if (type !== "0") continue;
    const relative = safePath(name);
    if (relative === "") continue;
    const key = relative.normalize("NFC").toLowerCase();
    if (taken.has(key)) throw new BadArchive("two files with one name");
    taken.add(key);
    files.set(relative, body);
    if (files.size > mostFiles) throw new BadArchive("too many files");
  }
  return files;
}

export function writeFiles(files, directory) {
  for (const [name, body] of files) {
    const file = path.join(directory, ...name.split("/"));
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, body, { flag: "wx" });
  }
}
