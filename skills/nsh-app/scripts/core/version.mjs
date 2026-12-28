/** Version requirements as the toolchain reads them: comma-separated comparators, where a bare version means "compatible with". */

const NUMBER = /^(0|[1-9]\d{0,8})$/;

/** `0.11.1`, `v0.11.1` or `0.11.1-nightly`: a prerelease counts as its release. */
export function parseVersion(text) {
  const match = /^v?(\d{1,9})\.(\d{1,9})\.(\d{1,9})(?:[-+].*)?$/.exec(String(text).trim());
  return match ? [Number(match[1]), Number(match[2]), Number(match[3])] : null;
}

export function compareVersions(a, b) {
  for (let i = 0; i < 3; i += 1) {
    if (a[i] !== b[i]) return a[i] < b[i] ? -1 : 1;
  }
  return 0;
}

/** The version after every version that starts with these parts. */
function after(parts) {
  if (parts.length === 1) return [parts[0] + 1, 0, 0];
  if (parts.length === 2) return [parts[0], parts[1] + 1, 0];
  return [parts[0], parts[1], parts[2] + 1];
}

function floor(parts) {
  return [parts[0], parts[1] ?? 0, parts[2] ?? 0];
}

function caretEnd(parts) {
  const [major, minor, patch] = parts;
  if (major > 0 || minor === undefined) return [major + 1, 0, 0];
  if (minor > 0 || patch === undefined) return [0, minor + 1, 0];
  return [0, 0, patch + 1];
}

/** One comparator as a half-open interval, or null when it is not valid. */
function interval(text) {
  const match = /^(>=|<=|>|<|=|~|\^)?\s*([^\s].*)$/.exec(text.trim());
  if (!match) return null;
  const raw = match[2].trim().replace(/[-+].*$/, "").split(".");
  const wild = raw.findIndex((part) => part === "*" || part === "x" || part === "X");
  if (raw.length > 3) return null;
  if (wild >= 0 && raw.slice(wild).some((part) => !/^[*xX]$/.test(part))) return null;
  const known = wild >= 0 ? raw.slice(0, wild) : raw;
  if (known.some((part) => !NUMBER.test(part))) return null;
  const parts = known.map(Number);
  if (parts.length === 0) return match[1] ? null : [null, null];
  const operator = match[1] ?? (wild >= 0 ? "=" : "^");
  switch (operator) {
    case ">=":
      return [floor(parts), null];
    case ">":
      return [after(parts), null];
    case "<":
      return [null, floor(parts)];
    case "<=":
      return [null, after(parts)];
    case "=":
      return [floor(parts), after(parts)];
    case "~":
      return [floor(parts), after(parts.slice(0, 2))];
    default:
      return [floor(parts), caretEnd(parts)];
  }
}

/** Whether the text is a requirement at all. */
export function isRange(range) {
  return satisfies(range, "0.0.0") !== null;
}

/** One name for one exact build of the toolchain, safe as a file name. */
export function buildId({ version, build }) {
  return `${version}-${build}`.replace(/[^A-Za-z0-9.-]/g, "_");
}

/** The beginning of the commit a build was made from; null when what it says of itself is too little to tell one from another. */
export function commitOf(build) {
  return /^([0-9a-f]{7,40})(?:-|$)/.exec(build)?.[1] ?? null;
}

/** Whether `version` meets `range`; null when either cannot be read. */
export function satisfies(range, version) {
  const parsed = parseVersion(version);
  if (!parsed || typeof range !== "string" || range.trim() === "") return null;
  const intervals = range.split(",").map(interval);
  if (intervals.some((item) => item === null)) return null;
  return intervals.every(([from, to]) => {
    if (from && compareVersions(parsed, from) < 0) return false;
    return !(to && compareVersions(parsed, to) >= 0);
  });
}
