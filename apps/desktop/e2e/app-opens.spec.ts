import { _electron as electron, expect, test } from "@playwright/test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

const appDir = path.resolve(import.meta.dirname, "..");
// Set to a packaged Glass program to test that instead of the build in dist/.
const executablePath = process.env.GLASS_APP;

test("the built app opens and starts opencode", async ({}, testInfo) => {
  // A throwaway home keeps the test away from real chats, keys and settings.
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
    env: {
      ...env,
      HOME: home,
      USERPROFILE: home,
      XDG_CACHE_HOME: path.join(home, "cache"),
      XDG_CONFIG_HOME: path.join(home, "config"),
      XDG_DATA_HOME: path.join(home, "data"),
      XDG_STATE_HOME: path.join(home, "state"),
    },
  });

  let serverUrl = "";

  try {
    const errors: string[] = [];
    const page = await app.firstWindow();
    page.on("pageerror", (error) => errors.push(error.message));

    await expect(page).toHaveTitle("Glass");
    await expect(page.getByRole("button", { name: "New chat" }).first()).toBeVisible();
    await expect(page.getByRole("textbox").first()).toBeVisible();

    await expect
      .poll(
        async () => {
          const status = await page.evaluate(() => window.glass.getRuntimeStatus());
          if (!status.running || !status.url) return status.error ?? "not running";
          const response = await fetch(status.url).catch(() => null);
          // 401 means it is up and protected by its password.
          return response?.ok || response?.status === 401 ? "answering" : "no answer";
        },
        { message: "opencode should start and answer", timeout: 45_000 }
      )
      .toBe("answering");

    const status = await page.evaluate(() => window.glass.getRuntimeStatus());
    const logs = status.logs.map((log) => log.message).join("\n");
    expect(
      logs.match(/server listening on/g),
      "only one opencode server should start"
    ).toHaveLength(1);
    serverUrl = status.url ?? "";

    // Chromium has reported a 0 width here on a CI runner just after launch, so give
    // the window time to get its size. One that never gets it still fails.
    await expect(async () => {
      await page.screenshot({ path: testInfo.outputPath("app.png"), timeout: 5_000 });
    }).toPass({ timeout: 15_000 });
    expect(errors).toEqual([]);
  } finally {
    await app.close();
    await rm(home, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }

  // Quitting Glass must not leave its server behind.
  expect(serverUrl).not.toBe("");
  await expect(fetch(serverUrl)).rejects.toThrow();
});
