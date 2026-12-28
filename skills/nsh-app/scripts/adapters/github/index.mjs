import { repositoryAt } from "../../lib/repository.mjs";

const API = "https://api.github.com";
const HOSTS = new Set(["api.github.com", "codeload.github.com", "raw.githubusercontent.com"]);
const NAME = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})\/[A-Za-z0-9._-]{1,100}$/;
const COMMIT = /^[0-9a-f]{40}$/;
const MOST_JSON = 8 * 1024 * 1024;
const MOST_ARCHIVE = 40 * 1024 * 1024;

class Failure extends Error {
  constructor(code) {
    super(code);
    this.code = code;
  }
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

/** Public repositories, asked for without an account and without saying who asks. */
export function createGithub({ request = fetch } = {}) {
  async function get(address, most) {
    let url = new URL(address);
    for (let hop = 0; hop < 4; hop += 1) {
      if (url.protocol !== "https:" || url.port !== "" || !HOSTS.has(url.hostname)) throw new Failure("bad_address");
      let response;
      try {
        const headers = { "user-agent": "nsh-skills", accept: "application/vnd.github+json" };
        response = await request(url, { headers, redirect: "manual", signal: AbortSignal.timeout(60_000) });
      } catch {
        throw new Failure("offline");
      }
      const next = response.headers.get("location");
      if (response.status >= 300 && response.status < 400 && next) {
        url = new URL(next, url);
        continue;
      }
      if (response.status === 404 || response.status === 409 || response.status === 451) throw new Failure("gone");
      if (response.status === 429 || (response.status === 403 && url.hostname === "api.github.com")) throw new Failure("rate_limited");
      if (response.status !== 200) throw new Failure("failed");
      try {
        return await body(response, most);
      } catch (error) {
        throw error instanceof Failure ? error : new Failure("offline");
      }
    }
    throw new Failure("bad_address");
  }

  const json = async (address) => {
    const bytes = await get(address, MOST_JSON);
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
      return { ok: false, code: error instanceof Failure ? error.code : "failed" };
    }
  };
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
    repository: (name) =>
      settle(async () => {
        const row = rowOf(await json(`${API}/repos/${named(name)}`));
        if (!row) throw new Failure("failed");
        return row;
      }),
    address: (name) => `https://github.com/${named(name)}.git`,
    origin: (name) => repositoryAt(`https://github.com/${named(name)}`),
    head: (name) =>
      settle(async () => pinned(String((await json(`${API}/repos/${named(name)}/commits/HEAD`))?.sha))),
    manifest: (name, commit) =>
      settle(() => json(`https://raw.githubusercontent.com/${named(name)}/${commit === null ? "HEAD" : pinned(commit)}/nsh.json`)),
    snapshot: (name, commit) =>
      settle(() => get(`https://codeload.github.com/${named(name)}/tar.gz/${pinned(commit)}`, MOST_ARCHIVE)),
  };
}
