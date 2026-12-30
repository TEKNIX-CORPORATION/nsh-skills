import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync } from "node:fs";
import http from "node:http";
import { cpus } from "node:os";
import path from "node:path";
import { endTree, run } from "../../lib/run.mjs";

const SCRIPT = new URL("./page.js", import.meta.url);
const KINDS = { ".css": "text/css", ".js": "text/javascript", ".mjs": "text/javascript", ".json": "application/json", ".webmanifest": "application/manifest+json", ".wasm": "application/wasm", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp", ".avif": "image/avif", ".gif": "image/gif", ".ico": "image/x-icon", ".woff2": "font/woff2", ".ttf": "font/ttf", ".mp4": "video/mp4", ".webm": "video/webm" };
const LARGEST_TOLD = 16 * 1024 * 1024;
/** So long a page may take to come to rest. What it shows then is taken as it is. */
const LONGEST_MS = 12_000;
/** The page gives up by itself before this. */
const SILENT_MS = 25_000;
const ALL_MS = 15 * 60 * 1000;
const MOST_LANES = 3;
/** So many addresses waiting are worth another browser. */
const WORTH_ONE = 8;
const POLL_MS = 100;
/** With the number of the process it belongs to. */
const PROFILE = /^visit-(\d+)-[0-9a-f-]{36}$/;
const OLD_MS = 2 * ALL_MS;
const BARE = ["--headless=new", "--no-first-run", "--no-default-browser-check", "--disable-extensions", "--disable-default-apps", "--disable-background-networking", "--disable-component-update", "--disable-sync", "--no-pings", "--mute-audio", "--hide-scrollbars", "--use-mock-keychain", "--password-store=basic", "--window-size=1280,16000"];

/** Every process of this machine with its number and how it was started, a line for each. */
const LISTED = {
  win32: ["powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", 'Get-CimInstance Win32_Process | ForEach-Object { "$($_.ProcessId) $($_.CommandLine)" }']],
  other: ["ps", ["-A", "-ww", "-o", "pid=,command="]],
};

/** The browsers among them that were started here for one of these profiles. Whoever only speaks of a profile is none. */
export function startedFor(profiles, lines) {
  const own = lines.split(/\r?\n/).map((line) => line.replaceAll('"', "")).filter((line) => line.includes(` ${BARE.join(" ")} `) && !line.includes(" --type="));
  return own.filter((line) => profiles.some((at) => `${line} `.includes(` --user-data-dir=${at} `))).map((line) => Number(/^\s*(\d+)/.exec(line)?.[1])).filter((pid) => pid > 1);
}

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Where the browsers that can do this are put. */
function places({ env, platform }) {
  if (platform === "darwin") {
    const names = ["Google Chrome", "Microsoft Edge", "Chromium", "Brave Browser"];
    return ["/Applications", path.join(env.HOME ?? "/", "Applications")].flatMap((at) => names.map((name) => path.join(at, `${name}.app`, "Contents", "MacOS", name)));
  }
  if (platform === "win32") {
    const programs = [env.ProgramFiles, env["ProgramFiles(x86)"], env.LOCALAPPDATA].filter(Boolean);
    return [["Google", "Chrome", "Application", "chrome.exe"], ["Microsoft", "Edge", "Application", "msedge.exe"], ["Chromium", "Application", "chrome.exe"]].flatMap((parts) => programs.map((at) => path.join(at, ...parts)));
  }
  const names = ["google-chrome", "google-chrome-stable", "chromium", "chromium-browser", "microsoft-edge", "microsoft-edge-stable", "brave-browser"];
  const folders = [...(env.PATH ?? "").split(":").filter((at) => at.startsWith("/")), "/usr/bin", "/snap/bin"];
  return names.flatMap((name) => folders.map((at) => path.join(at, name)));
}

const isProgram = (file) => {
  try {
    return statSync(file).isFile();
  } catch {
    return false;
  }
};

function isRunning(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error.code === "EPERM";
  }
}

/** A browser of this machine, unseen and with nobody signed in, on a server of its own that only this machine can reach. */
export function createLocalBrowser({ workDir, log, env = process.env, platform = process.platform, longestMs = LONGEST_MS, silentMs = SILENT_MS, allMs = ALL_MS }) {
  const find = () => [env.CHROME_PATH, ...places({ env, platform })].filter(Boolean).find(isProgram) ?? null;

  /** Ends the browsers that nobody has told to, because whoever had started them was gone first, and takes away what they left. */
  function sweep(now) {
    if (!existsSync(workDir)) return;
    const left = readdirSync(workDir).filter((name) => {
      const pid = PROFILE.exec(name)?.[1];
      return pid && (!isRunning(Number(pid)) || now - (statSync(path.join(workDir, name), { throwIfNoEntry: false })?.mtimeMs ?? now) > OLD_MS);
    });
    if (left.length === 0) return;
    const profiles = left.map((name) => path.join(workDir, name));
    const { status, error, stdout } = spawnSync(...(LISTED[platform] ?? LISTED.other), { encoding: "utf8", maxBuffer: 16 * 1024 * 1024, timeout: 20_000, windowsHide: true });
    // Their profiles are all that is known of these browsers. They stay for a run that can see who is there.
    if (error || status !== 0) return log.write("search", `nobody can say what runs here: ${error?.message ?? `exit ${status}`}`);
    for (const pid of startedFor(profiles, stdout)) endTree(pid)();
    for (const at of profiles) remove(at);
  }

  function remove(profile) {
    try {
      rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    } catch (error) {
      log.write("search", `${profile} stays: ${error.message}`);
    }
  }

  return {
    ready: async () => find() !== null,

    async visit({ site, first, page, asset, found }) {
      const program = find();
      if (!program) return { ok: false, code: "no_browser" };
      const waiting = [...first];
      const known = new Set(first);
      const tries = new Map();
      const lanes = [];
      const until = performance.now() + allMs;
      let stopped = null;
      let served = false;
      const over = () => stopped !== null || (waiting.length === 0 && lanes.every((lane) => lane.at === null));

      function settle(at, told) {
        const count = (tries.get(at) ?? 0) + 1;
        tries.set(at, count);
        // A server that did not answer, or a machine that was busy: once more, and what comes then is what there is.
        if (["failed", "not_started", "lost"].includes(told.state) && count < 2) return void waiting.push(at);
        const more = found(at, told);
        if (more === null) stopped = "stopped";
        for (const item of more ?? []) if (!known.has(item) && known.add(item)) waiting.push(item);
        if (waiting.length > WORTH_ONE * lanes.length && lanes.length < Math.min(MOST_LANES, Math.max(1, Math.floor(cpus().length / 3)))) open();
      }

      function open() {
        const lane = { at: null, visit: null, heard: 0 };
        lanes.push(lane);
        lane.work = work(lane).catch((error) => {
          log.write("search", String(error?.stack ?? error));
          stopped ??= "browser_failed";
        });
      }

      function take(lane) {
        [lane.at, lane.visit, lane.heard] = [waiting.shift() ?? null, randomUUID(), performance.now()];
        return lane.at;
      }

      async function work(lane) {
        const secret = randomUUID();
        let origin = "";
        const server = http.createServer((request, response) => {
          const send = (status, kind, body) => {
            // What a page has put into a cookie is not there on the next one.
            response.writeHead(status, { ...(kind.startsWith("text/html") && { "clear-site-data": '"cookies"' }), "content-type": kind, "cache-control": status !== 200 || kind.startsWith("text/html") ? "no-store" : "max-age=600", "x-content-type-options": "nosniff" });
            response.end(request.method === "HEAD" ? undefined : body);
          };
          // A site that some other browser on this machine has open is no business of this server.
          if (`http://${request.headers.host}` !== origin) return send(403, "text/plain", "");
          const { pathname } = new URL(request.url, origin);
          if (pathname === `/${secret}/page.js`) return send(200, "text/javascript", readFileSync(SCRIPT));
          if (pathname === `/${secret}/told` && request.method === "POST") return hear(request, (answer) => send(200, "application/json", JSON.stringify(answer)));
          // A worker of the app would answer for this server on all pages after it.
          if (!["GET", "HEAD"].includes(request.method) || request.headers["service-worker"]) return send(404, "text/plain", "");
          const isPage = request.headers["sec-fetch-dest"] === "document";
          const text = isPage ? page(pathname) : null;
          if (text) {
            served = true;
            const visit = JSON.stringify({ back: `/${secret}/told`, visit: lane.visit, longest: longestMs }).replaceAll('"', "&quot;");
            return send(200, "text/html; charset=utf-8", text.replace(/<head>/, (tag) => `${tag}<script src="/${secret}/page.js" data-visit="${visit}"></script>`));
          }
          const bytes = asset(pathname);
          return bytes ? send(200, KINDS[path.extname(pathname).toLowerCase()] ?? "application/octet-stream", bytes) : send(404, "text/plain", "");
        });

        function hear(request, answer) {
          const parts = [];
          let size = 0;
          request.on("data", (part) => {
            size += part.length;
            if (size > LARGEST_TOLD) request.destroy();
            else parts.push(part);
          });
          request.on("end", () => {
            let said;
            try {
              // The app has seen this server where the site will be.
              said = JSON.parse(Buffer.concat(parts).toString("utf8").replaceAll(origin, site).replaceAll(encodeURIComponent(origin), encodeURIComponent(site)));
            } catch {
              said = {};
            }
            if (said.visit !== lane.visit) return answer({});
            if (said.told && lane.at !== null) {
              const at = lane.at;
              lane.at = null;
              settle(at, said.told);
            }
            const next = stopped === null ? take(lane) : null;
            // It is the same visit until there is another address to go to.
            if (next === null) lane.visit = said.visit;
            return answer(next !== null ? { go: next } : over() ? {} : { wait: POLL_MS });
          });
        }

        await new Promise((resolve, reject) => server.on("error", reject).listen(0, "127.0.0.1", resolve));
        origin = `http://127.0.0.1:${server.address().port}`;
        try {
          while (!over()) {
            if (performance.now() > until) stopped = "too_slow";
            else if (lane.at === null && take(lane) === null) await wait(POLL_MS);
            else await browse(lane, origin);
          }
        } finally {
          server.close();
          server.closeAllConnections?.();
        }
      }

      /** One browser, for as long as it goes from page to page. */
      async function browse(lane, origin) {
        const profile = path.join(workDir, `visit-${process.pid}-${randomUUID()}`);
        mkdirSync(profile, { recursive: true, mode: 0o700 });
        // Whoever is allowed everything has to say that the pages need not be kept from it.
        const asRoot = process.getuid?.() === 0 ? ["--no-sandbox"] : [];
        let pid = null;
        let ended = false;
        const running = run(program, [...BARE, ...asRoot, `--user-data-dir=${profile}`, origin + lane.at], { cwd: profile, timeoutMs: allMs, onChild: (id) => (pid = id) }).then((result) => {
          ended = true;
          return result;
        });
        try {
          while (!ended && !over() && performance.now() < until && performance.now() - lane.heard < silentMs) await wait(POLL_MS / 2);
        } finally {
          if (!ended && pid !== null) {
            const kill = endTree(pid);
            const hard = setTimeout(kill, 2_000);
            await running;
            clearTimeout(hard);
          }
          remove(profile);
        }
        const { exit, stderr } = await running;
        if (lane.at === null || over() || performance.now() >= until) return;
        const at = lane.at;
        log.write("search", `the browser left ${at} without a word (${exit}): ${stderr.slice(-2000)}`);
        // One that has not asked for a single page will not do so the next time either.
        if (!served) return void (stopped = "browser_failed");
        lane.at = null;
        settle(at, { state: "lost", error: ended ? "the browser ended" : "the page said nothing" });
      }

      sweep(Date.now());
      open();
      for (let i = 0; i < lanes.length; i += 1) await lanes[i].work;
      return stopped === null ? { ok: true } : { ok: false, code: stopped };
    },
  };
}
