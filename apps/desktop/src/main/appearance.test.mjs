import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, expect, test } from "vitest";

import { createAppearance } from "./appearance.mjs";

let directory;
let file;

beforeEach(async () => {
  directory = await mkdtemp(path.join(tmpdir(), "glass-appearance-"));
  file = path.join(directory, "appearance.json");
});

afterEach(() => rm(directory, { recursive: true, force: true }));

function open(nativeTheme = { themeSource: "system" }) {
  const warnings = [];
  const appearance = createAppearance({
    getPath: () => file,
    nativeTheme,
    warn: (message) => warnings.push(message),
  });
  appearance.restore();
  return { appearance, nativeTheme, warnings };
}

test("follows the computer until a theme is chosen", () => {
  expect(open().appearance.getTheme()).toBe("system");
});

test("remembers the chosen theme the next time Glass opens", async () => {
  await open().appearance.setTheme("dark");
  expect(open().nativeTheme.themeSource).toBe("dark");
});

test("ignores a damaged file or a theme it does not know", async () => {
  await writeFile(file, "{");
  expect(open().appearance.getTheme()).toBe("system");
  await writeFile(file, JSON.stringify({ theme: "sepia" }));
  expect(open().appearance.getTheme()).toBe("system");
  await expect(open().appearance.setTheme("sepia")).rejects.toThrow("Choose system, light or dark.");
});

test("still changes the theme when it can't be saved", async () => {
  file = path.join(directory, "missing", "appearance.json");
  const { appearance, nativeTheme, warnings } = open();
  await appearance.setTheme("light");
  expect(nativeTheme.themeSource).toBe("light");
  expect(warnings).toHaveLength(1);
});
