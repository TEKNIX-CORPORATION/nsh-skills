/** Hosts that take no notice of upper and lower case, nor of ".git" at the end. */
const LENIENT = new Set(["github.com"]);

/**
 * One way to write where a repository is, however a manifest, a lock or a
 * site writes it. Two addresses are taken for the same only where that is
 * known of the host; every other one stays as it was written.
 */
export function repositoryAt(address) {
  let url;
  try {
    url = new URL(address);
  } catch {
    return address;
  }
  // The usual port is gone by now; any other is another server.
  if (url.protocol !== "https:" || !LENIENT.has(url.hostname) || url.port || url.username || url.password || url.search || url.hash) return address;
  const [, owner, name] = /^\/([^/]+)\/([^/]+)\/?$/.exec(url.pathname.toLowerCase()) ?? [];
  return owner ? `https://${url.hostname}/${owner}/${name.replace(/\.git$/, "")}` : address;
}
