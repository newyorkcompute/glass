// Fetches the packages opencode otherwise installs the first time it opens a
// folder. Glass puts them in place beforehand. See src/main/plugin-packages.mjs.
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const { version } = createRequire(import.meta.url)("opencode-ai/package.json");
const target = fileURLToPath(new URL("../dist/opencode-plugin", import.meta.url));
const manifest = JSON.stringify({ dependencies: { "@opencode-ai/plugin": version } }, null, 2);

function preparedVersion() {
  try {
    const lock = JSON.parse(readFileSync(path.join(target, "package-lock.json"), "utf-8"));
    return lock.packages["node_modules/@opencode-ai/plugin"].version;
  } catch {
    return null;
  }
}

if (preparedVersion() !== version) {
  const temporary = `${target}.tmp`;
  rmSync(temporary, { recursive: true, force: true });
  mkdirSync(temporary, { recursive: true });
  writeFileSync(path.join(temporary, "package.json"), manifest);
  execFileSync(
    "npm",
    ["install", "--ignore-scripts", "--omit=dev", "--no-audit", "--no-fund"],
    // npm is a script on Windows, which needs a shell. The arguments are fixed.
    { cwd: temporary, stdio: "inherit", shell: process.platform === "win32" }
  );
  rmSync(target, { recursive: true, force: true });
  renameSync(temporary, target);
}
