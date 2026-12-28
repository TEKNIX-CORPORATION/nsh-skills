import { chmodSync, mkdirSync, symlinkSync, writeFileSync } from "node:fs";
import path from "node:path";

/**
 * A distribution on disk whose executable is a shell script: it answers
 * --version, records every call with its directory and environment, and
 * replaces itself on "upgrade" as told by the files beside it.
 */
export function layDistribution(root, { version = "0.10.1", build = "aaa1111", nightly = null, components = [], runtime = true } = {}) {
  mkdirSync(path.join(root, "bin"), { recursive: true });
  if (runtime) mkdirSync(path.join(root, "runtime", "macos"), { recursive: true });
  if (runtime) writeFileSync(path.join(root, "runtime", "macos", "host"), "host");
  mkdirSync(path.join(root, "components"), { recursive: true });
  for (const name of components) writeFileSync(path.join(root, "components", `${name}.json`), "{}");
  const text = nightly ? `${version} (${build} nightly ${nightly})` : `${version} (${build})`;
  writeFileSync(path.join(root, "version.txt"), `nsh ${text}\n`);
  const executable = path.join(root, "bin", "nsh");
  writeFileSync(
    executable,
    `#!/bin/sh
self="$0"; while [ -L "$self" ]; do self="$(readlink "$self")"; done
root="$(cd "$(dirname "$self")/.." && pwd)"
if [ "$1" = "--version" ]; then cat "$root/version.txt"; exit 0; fi
printf '%s|%s|prebuild=%s|target=%s\\n' "$*" "$(pwd)" "$NSH_PREBUILD" "$CARGO_TARGET_DIR" >> "$root/calls.txt"
if [ -f "$root/hostile.txt" ]; then cat "$root/hostile.txt"; cat "$root/hostile.txt" >&2; fi
if [ -f "$root/sleep.txt" ]; then sleep "$(cat "$root/sleep.txt")"; fi
if [ -f "$root/die.txt" ]; then kill -9 $$; fi
if [ "$1" = "upgrade" ] && [ -f "$root/next.txt" ]; then cp "$root/next.txt" "$root/version.txt"; fi
if [ "$1" = "check" ]; then cat "$root/check.json" 2>/dev/null || printf '{"version":1,"ok":true,"diagnostics":[]}'; fi
if [ "$1" = "test" ]; then echo "error no test files in .: tests are *.test.tsx" >&2; exit 1; fi
if [ "$1" = "component" ]; then shift 2; for name in "$@"; do echo '{}' > "$root/components/$name.json"; done; fi
if [ -f "$root/exit.txt" ]; then exit "$(cat "$root/exit.txt")"; fi
exit 0
`,
  );
  chmodSync(executable, 0o755);
  return executable;
}

export function linkInto(bin, executable) {
  mkdirSync(bin, { recursive: true });
  symlinkSync(executable, path.join(bin, "nsh"));
}
