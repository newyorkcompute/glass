import { expect, test } from "@playwright/test";

import { launchGlass } from "./launch";

test("the chosen theme colors the page and the window", async () => {
  const { app, removeHome } = await launchGlass();

  try {
    const page = await app.firstWindow();
    await page.getByRole("button", { name: "Settings" }).click();

    const look = async () => ({
      page: await page.evaluate(() => {
        // Reads the painted color, since the theme's own values are in oklch.
        const canvas = document.createElement("canvas").getContext("2d")!;
        canvas.fillStyle = getComputedStyle(document.body).backgroundColor;
        canvas.fillRect(0, 0, 1, 1);
        const [red, green, blue] = canvas.getImageData(0, 0, 1, 1).data;
        return `#${[red, green, blue].map((part) => part.toString(16).padStart(2, "0")).join("")}`;
      }),
      window: await app.evaluate(({ BrowserWindow }) =>
        BrowserWindow.getAllWindows()[0].getBackgroundColor().toLowerCase()
      ),
    });

    const choose = async (name: string) => {
      await page.getByRole("combobox", { name: "Theme" }).click();
      await page.getByRole("option", { name }).click();
    };

    await choose("Dark");
    await expect.poll(look).toEqual({ page: "#181716", window: "#181716" });

    await choose("Light");
    await expect.poll(look).toEqual({ page: "#fefdfc", window: "#fefdfc" });

    await page.reload();
    expect(await page.evaluate(() => window.glass.getTheme())).toBe("light");
  } finally {
    await app.close();
    await removeHome();
  }
});
