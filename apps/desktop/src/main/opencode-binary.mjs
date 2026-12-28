import { execFile } from "node:child_process";
import { access } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";

const platforms = { darwin: "darwin", linux: "linux", win32: "windows" };

/**
 * Lists the opencode programs to try, best first. The npm `opencode` command is
 * only a script that starts the real program and does not pass on a stop signal,
 * so running it would leave the agent running after Glass quits.
 * The installed app brings its own copy in `bundledDir`.
 */
export function opencodeCandidates({
  bundledDir,
  modulesDir,
  platform = process.platform,
  arch = process.arch,
  override = process.env.GLASS_OPENCODE_BIN,
}) {
  const name = `opencode-${platforms[platform] ?? platform}-${arch}`;
  const file = platform === "win32" ? "opencode.exe" : "opencode";
  const bundled = bundledDir
    ? [path.join(bundledDir, file)]
    : [name, `${name}-baseline`, `${name}-musl`, `${name}-baseline-musl`].map((packageName) =>
        path.join(modulesDir, packageName, "bin", file)
      );

  return [override, ...bundled, "opencode"].filter(Boolean);
}

export function findModulesDir(from = import.meta.url) {
  const manifest = createRequire(from).resolve("opencode-ai/package.json");

  return path.resolve(path.dirname(manifest), "..");
}

function readVersion(binary) {
  return new Promise((resolve) => {
    execFile(binary, ["--version"], { timeout: 15_000 }, (error, stdout, stderr) => {
      resolve(
        error
          ? { installed: false, path: binary, version: null, error: stderr || error.message }
          : {
              installed: true,
              path: binary,
              version: stdout.trim() || "installed",
              error: null,
            }
      );
    });
  });
}

async function isMissing(binary) {
  if (!path.isAbsolute(binary)) {
    return false;
  }

  return access(binary).then(
    () => false,
    () => true
  );
}

/** Returns the first candidate that runs, or the first failure when none do. */
export async function findOpencode(candidates) {
  let failure;

  for (const candidate of candidates) {
    if (await isMissing(candidate)) continue;

    const check = await readVersion(candidate);
    if (check.installed) {
      return check;
    }

    failure ??= check;
  }

  return failure ?? { installed: false, path: "opencode", version: null, error: "Not found" };
}

/** Tells the person why no opencode program could be used. */
export function opencodeProblem(check) {
  return path.isAbsolute(check.path)
    ? `opencode is installed at ${check.path}, but it would not start: ${check.error.trim()}`
    : "Could not find opencode on PATH. Install opencode first, then restart Glass.";
}
