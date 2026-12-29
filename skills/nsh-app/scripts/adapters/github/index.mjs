import { createHash } from "node:crypto";
import { repositoryAt } from "../../lib/repository.mjs";

const API = "https://api.github.com";
const HOSTS = new Set(["api.github.com", "codeload.github.com", "raw.githubusercontent.com"]);
const NAME = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})\/[A-Za-z0-9._-]{1,100}$/;
const COMMIT = /^[0-9a-f]{40}$/;
const MOST_JSON = 8 * 1024 * 1024;
const MOST_ARCHIVE = 40 * 1024 * 1024;
const LONG_MS = 60_000;
/** A tag or one folder: a name that means the same in an address and on every disk. */
const PLAIN = /^[A-Za-z0-9_][A-Za-z0-9._-]{0,99}$/;
const FOLDER = { mostFiles: 200, mostBytes: 8 * 1024 * 1024, atOnce: 12 };

class Failure extends Error {
  /** `until` is when the other side says it may be asked again. */
  constructor(code, until = null) {
    super(code);
    this.code = code;
    this.until = until;
  }
}

/** Everybody behind one address shares an allowance, so it may be back in a minute as well as in an hour. */
function openAgain({ headers }) {
  const [wait, reset] = ["retry-after", "x-ratelimit-reset"].map((name) => Number(headers.get(name) ?? NaN));
  const at = wait > 0 ? Date.now() + wait * 1000 : reset * 1000;
  return Number.isSafeInteger(at) && at > 0 ? at : null;
}

async function body(response, most) {
  const parts = [];
  let total = 0;
  for await (const part of response.body) {
    total += part.length;
    if (total > most) throw new Failure("too_large");
    parts.push(part);
  }
  return Buffer.concat(parts);
}

/** The facts used about one repository; null when they are not what they should be. */
function rowOf(item) {
  const row = {
    id: Number(item?.id),
    name: String(item?.full_name),
    fork: item?.fork !== false,
    archived: item?.archived !== false || item?.disabled === true,
    stars: Number(item?.stargazers_count) || 0,
    createdAt: Date.parse(item?.created_at),
    pushedAt: Date.parse(item?.pushed_at),
  };
  return Number.isSafeInteger(row.id) && row.id > 0 && NAME.test(row.name) && row.pushedAt > 0 && row.createdAt > 0 ? row : null;
}

const isPlain = (part) => PLAIN.test(part) && !part.endsWith(".");

/** The name git gives a file by its content. */
const blobOf = (bytes) => createHash("sha1").update(`blob ${bytes.length}\0`).update(bytes).digest("hex");

/** The regular files a commit's listing names, by path. Links and other repositories are left out rather than followed. */
function filesIn(tree) {
  if (!Array.isArray(tree?.tree) || tree.truncated !== false) throw new Failure("too_large");
  const files = tree.tree.filter((entry) => entry?.type === "blob" && entry.mode !== "120000");
  /** Every file and every folder on the way to it, by the name a disk that knows no capitals would give it. */
  const written = new Map();
  let total = 0;
  for (const { path, size, sha } of files) {
    if (typeof path !== "string" || !path.split("/").every(isPlain) || !Number.isSafeInteger(size) || size < 0 || !COMMIT.test(sha)) throw new Failure("unreadable");
    path.split("/").forEach((_, at, parts) => {
      const place = parts.slice(0, at + 1).join("/");
      if ((written.get(place.toLowerCase()) ?? place) !== place) throw new Failure("unreadable");
      written.set(place.toLowerCase(), place);
    });
    total += size;
  }
  if (files.length > FOLDER.mostFiles || total > FOLDER.mostBytes) throw new Failure("too_large");
  return files;
}

/** Public repositories, asked for without an account and without saying who asks. */
export function createGithub({ request = fetch } = {}) {
  async function get(address, most, signal = AbortSignal.timeout(LONG_MS)) {
    let url = new URL(address);
    for (let hop = 0; hop < 4; hop += 1) {
      if (url.protocol !== "https:" || url.port !== "" || !HOSTS.has(url.hostname)) throw new Failure("bad_address");
      let response;
      try {
        const headers = { "user-agent": "nsh-skills", accept: "application/vnd.github+json" };
        response = await request(url, { headers, redirect: "manual", signal });
      } catch {
        throw new Failure("offline");
      }
      const next = response.headers.get("location");
      if (response.status >= 300 && response.status < 400 && next) {
        url = new URL(next, url);
        continue;
      }
      if (response.status === 404 || response.status === 409 || response.status === 451) throw new Failure("gone");
      if (response.status === 429 || (response.status === 403 && url.hostname === "api.github.com")) throw new Failure("rate_limited", openAgain(response));
      if (response.status !== 200) throw new Failure("failed");
      try {
        return await body(response, most);
      } catch (error) {
        throw error instanceof Failure ? error : new Failure("offline");
      }
    }
    throw new Failure("bad_address");
  }

  const json = async (address, signal) => {
    const bytes = await get(address, MOST_JSON, signal);
    try {
      return JSON.parse(bytes.toString("utf8"));
    } catch {
      throw new Failure("unreadable");
    }
  };
  /** Runs a task and turns what went wrong into a code. */
  const settle = async (task) => {
    try {
      return { ok: true, value: await task() };
    } catch (error) {
      if (!(error instanceof Failure)) return { ok: false, code: "failed" };
      return { ok: false, code: error.code, ...(error.until ? { until: error.until } : {}) };
    }
  };
  /** The same with one limit for everything the task asks for. Nothing goes on once it has ended: that would keep the whole command from ending. */
  const limited = (ms, task) =>
    settle(async () => {
      const stop = new AbortController();
      const timer = setTimeout(() => stop.abort(), ms);
      try {
        return await task(stop.signal);
      } finally {
        clearTimeout(timer);
        stop.abort();
      }
    });
  const named = (name) => {
    if (!NAME.test(name) || name.includes("..")) throw new Failure("bad_address");
    return name;
  };
  const pinned = (commit) => {
    if (!COMMIT.test(commit)) throw new Failure("bad_address");
    return commit;
  };

  return {
    id: "github",
    search: (query) =>
      settle(async () => {
        const found = await json(`${API}/search/repositories?per_page=100&sort=updated&q=${encodeURIComponent(query)}`);
        if (!Array.isArray(found?.items)) throw new Failure("failed");
        return found.items.map(rowOf).filter(Boolean);
      }),
    repository: (name, { within = LONG_MS } = {}) =>
      limited(within, async (signal) => {
        const row = rowOf(await json(`${API}/repos/${named(name)}`, signal));
        if (!row) throw new Failure("failed");
        return row;
      }),
    address: (name) => `https://github.com/${named(name)}.git`,
    origin: (name) => repositoryAt(`https://github.com/${named(name)}`),
    head: (name) =>
      settle(async () => pinned(String((await json(`${API}/repos/${named(name)}/commits/HEAD`))?.sha))),
    tagged: (name, tag, { within = LONG_MS } = {}) =>
      limited(within, async (signal) => {
        if (!isPlain(tag)) throw new Failure("bad_address");
        const { object } = await json(`${API}/repos/${named(name)}/git/ref/tags/${tag}`, signal);
        // A tag with a message of its own is a thing that points to the commit.
        const end = object?.type === "tag" ? (await json(`${API}/repos/${name}/git/tags/${pinned(String(object.sha))}`, signal)).object : object;
        if (end?.type !== "commit") throw new Failure("unreadable");
        return pinned(String(end.sha));
      }),
    folder: (name, commit, folder, { within = LONG_MS } = {}) =>
      limited(within, async (signal) => {
        if (!isPlain(folder)) throw new Failure("bad_address");
        const trees = `${API}/repos/${named(name)}/git/trees`;
        const top = await json(`${trees}/${pinned(commit)}`, signal);
        const at = Array.isArray(top?.tree) && top.tree.find((entry) => entry?.type === "tree" && entry.path === folder);
        if (!at) throw new Failure("gone");
        const files = filesIn(await json(`${trees}/${pinned(String(at.sha))}?recursive=1`, signal));
        const found = new Map(files.map(({ path }) => [path, null]));
        const waiting = [...files];
        const fetchNext = async () => {
          for (let file = waiting.shift(); file; file = waiting.shift()) {
            const bytes = await get(`https://raw.githubusercontent.com/${name}/${commit}/${folder}/${file.path}`, file.size, signal);
            if (bytes.length !== file.size || blobOf(bytes) !== file.sha) throw new Failure("bad_checksum");
            found.set(file.path, bytes);
          }
        };
        await Promise.all(Array.from({ length: FOLDER.atOnce }, fetchNext));
        return found;
      }),
    manifest: (name, commit) =>
      settle(() => json(`https://raw.githubusercontent.com/${named(name)}/${commit === null ? "HEAD" : pinned(commit)}/nsh.json`)),
    snapshot: (name, commit) =>
      settle(() => get(`https://codeload.github.com/${named(name)}/tar.gz/${pinned(commit)}`, MOST_ARCHIVE)),
  };
}
