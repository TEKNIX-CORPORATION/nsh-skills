/** Asking the network for something, from machines that were named beforehand and from no other one, wherever an answer sends to. */
const MOST_HOPS = 6;

export class Failure extends Error {
  constructor(code) {
    super(code);
    this.code = code;
  }
}

/** One limit for everything the task asks for. Nothing goes on once it has ended: that would keep the whole command from ending. */
export async function limited(within, task) {
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), within);
  try {
    return { ok: true, value: await task(stop.signal) };
  } catch (error) {
    return { ok: false, code: stop.signal.aborted ? "timeout" : error instanceof Failure ? error.code : "failed" };
  } finally {
    clearTimeout(timer);
    stop.abort();
  }
}

/**
 * Goes where the answers send to and gives the first that does not send on.
 * Each address is looked at before anything is asked of it. With `arrived`
 * that is told by the address alone, and that one is not asked for.
 */
export async function follow(address, { hosts, signal, request, arrived = () => false }) {
  let url = new URL(address);
  for (let hop = 0; hop < MOST_HOPS; hop += 1) {
    if (url.protocol !== "https:" || url.port !== "" || url.username !== "" || !hosts.includes(url.hostname)) throw new Failure("failed");
    if (arrived(url)) return { url, response: null };
    let response;
    try {
      response = await request(url, { headers: { "user-agent": "nsh-skills" }, redirect: "manual", signal });
    } catch {
      throw new Failure("offline");
    }
    const next = response.headers.get("location");
    if (response.status < 300 || response.status >= 400 || !next) return { url, response };
    response.body?.cancel().catch(() => {});
    url = new URL(next, url);
  }
  throw new Failure("failed");
}

export async function bytesOf(response, most) {
  const parts = [];
  let size = 0;
  try {
    for await (const part of response.body ?? []) {
      if ((size += part.length) > most) throw new Failure("too_large");
      parts.push(part);
    }
  } catch (error) {
    throw error instanceof Failure ? error : new Failure("offline");
  }
  return Buffer.concat(parts);
}
