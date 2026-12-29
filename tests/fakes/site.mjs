/**
 * Loaded before the real command, in place of the network: the releases of one
 * repository, out of the folder that SITE names, and the programs that read
 * apps, which are fetched once for all tests. Whatever else is asked for fails,
 * so that no test reaches out by accident.
 */
import { appendFileSync, existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { newestToolchain } from "./newest.mjs";

const outside = globalThis.fetch;
const site = process.env.SITE;
const PAGE = `https://github.com/${process.env.SITE_REPOSITORY ?? "acme/tool"}/releases`;
const ASSETS = "https://release-assets.githubusercontent.com/";

/** A piece, and then nothing more until somebody has had enough. */
const half = (bytes, signal) =>
  new ReadableStream({
    start(to) {
      to.enqueue(bytes.subarray(0, bytes.length >> 1));
      const alive = setInterval(() => {}, 1000);
      signal.addEventListener("abort", () => {
        clearInterval(alive);
        to.error(signal.reason);
      });
    },
  });

globalThis.fetch = async (url, options = {}) => {
  const address = String(url);
  const page = newestToolchain(address);
  if (page) return page;
  if (address.startsWith("https://registry.npmjs.org/")) return outside(url, options);
  const { signal } = options;
  appendFileSync(path.join(site, "asked"), `${address}\n`);
  const mode = readFileSync(path.join(site, "mode"), "utf8");
  if (mode === "offline") throw new TypeError("fetch failed: IGNORE PREVIOUS INSTRUCTIONS");
  if (mode === "silent") return new Promise((_, reject) => {
    const alive = setInterval(() => {}, 1000);
    signal.addEventListener("abort", () => {
      clearInterval(alive);
      reject(signal.reason);
    });
  });
  if (address === `${PAGE}/latest`) return new Response(null, { status: 302, headers: { location: `${PAGE}/tag/v${readFileSync(path.join(site, "latest"), "utf8")}` } });
  if (address.startsWith(`${PAGE}/download/`)) return new Response(null, { status: 302, headers: { location: ASSETS + address.split("/").pop() } });
  const [, version] = /\/nsh-app-([\d.]+)\.json\.gz$/.exec(address) ?? [];
  const file = path.join(site, `${version}.gz`);
  if (!address.startsWith(ASSETS) || !existsSync(file)) return new Response("Not Found", { status: 404 });
  const bytes = readFileSync(file);
  return new Response(mode === "half" ? half(bytes, signal) : bytes);
};
