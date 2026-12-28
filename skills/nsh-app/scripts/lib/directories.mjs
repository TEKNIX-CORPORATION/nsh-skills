/** Libraries that are taken from a directory: where the manifests of apps and of crates name them, and how. */
import path from "node:path";

/** The directories one manifest names, as they are written there; for a crate of the app's own, its manifest. */
export function directoriesIn(name, text) {
  if (path.basename(name) === "Cargo.toml") return [...text.matchAll(/\bpath\s*=\s*(?:"([^"\n]*)"|'([^'\n]*)')/g)].map((match) => match[1] ?? match[2]);
  if (path.basename(name) !== "nsh.json") return [];
  try {
    const { dependencies, rust } = JSON.parse(text);
    // The app's own crates are named without a word around them, one or several.
    return [...Object.values(dependencies ?? {}).map((from) => from?.path), ...(Array.isArray(rust) ? rust : [rust]).map((place) => (typeof place === "string" ? `${place.replace(/\/+$/, "")}/Cargo.toml` : null))].filter((place) => typeof place === "string");
  } catch {
    return [];
  }
}

/**
 * Whether a place is written so that it means the same in every copy of the
 * repository: seen from the file, and upwards only at its beginning. After a
 * name, ".." leads wherever that name does, which a link can make anywhere.
 */
export function isPlain(place) {
  if (/^(\/|[a-z]:)/i.test(place) || place.includes("\\")) return false;
  const parts = place.split("/").filter((part) => part !== "" && part !== ".");
  const down = parts.findIndex((part) => part !== "..");
  return down < 0 || !parts.slice(down).includes("..");
}
