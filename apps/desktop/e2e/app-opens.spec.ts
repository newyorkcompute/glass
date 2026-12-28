import { expect, test } from "@playwright/test";

import { launchGlass } from "./launch";

test("the built app opens and starts opencode", async ({}, testInfo) => {
  const { app, removeHome } = await launchGlass();
  let serverUrl = "";

  try {
    const errors: string[] = [];
    const page = await app.firstWindow();
    page.on("pageerror", (error) => errors.push(error.message));

    await expect(page).toHaveTitle("Glass");
    // Names the settings folder and the keychain entry on the person's computer.
    expect(await app.evaluate(({ app }) => app.getName())).toBe("Glass");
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
    await removeHome();
  }

  // Quitting Glass must not leave its server behind.
  expect(serverUrl).not.toBe("");
  await expect(fetch(serverUrl)).rejects.toThrow();
});
