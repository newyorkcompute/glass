import { _electron as electron } from "@playwright/test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

const appDir = path.resolve(import.meta.dirname, "..");
// Set to a packaged Glass program to test that instead of the build in dist/.
const executablePath = process.env.GLASS_APP;

/** Opens Glass with a throwaway home, which keeps tests away from real chats, keys and settings. */
export async function launchGlass(extraEnv: Record<string, string> = {}) {
  const home = await mkdtemp(path.join(tmpdir(), "glass-e2e-"));
  const env: Record<string, string> = {};
  for (const [name, value] of Object.entries(process.env)) {
    if (value !== undefined && name !== "ELECTRON_RENDERER_URL") env[name] = value;
  }

  const app = await electron.launch({
    executablePath,
    args: [
      ...(executablePath ? [] : [appDir]),
      `--user-data-dir=${path.join(home, "user-data")}`,
      // Chromium refuses to run its sandbox as root, as in a container.
      ...(process.getuid?.() === 0 ? ["--no-sandbox"] : []),
    ],
    cwd: executablePath ? home : appDir,
    // Playwright shows pages in light mode by default, whatever theme Glass is set to.
    colorScheme: null,
    env: {
      ...env,
      HOME: home,
      USERPROFILE: home,
      XDG_CACHE_HOME: path.join(home, "cache"),
      XDG_CONFIG_HOME: path.join(home, "config"),
      XDG_DATA_HOME: path.join(home, "data"),
      XDG_STATE_HOME: path.join(home, "state"),
      ...extraEnv,
    },
  });

  return {
    app,
    removeHome: () => rm(home, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }),
  };
}
