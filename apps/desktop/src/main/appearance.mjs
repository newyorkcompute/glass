import { readFileSync } from "node:fs";
import { writeFile } from "node:fs/promises";

const THEMES = ["system", "light", "dark"];

// Each matches --background in the renderer's styles.css. The window shows it until the page draws.
const WINDOW_COLORS = { light: "#fefdfc", dark: "#181716" };

/**
 * Keeps the person's choice of light, dark or following the computer. Electron
 * passes it on to every page as `prefers-color-scheme`, so CSS needs nothing else.
 */
export function createAppearance({ getPath, nativeTheme, warn }) {
  return {
    /** Runs before the first window, so it never opens in the wrong colors. */
    restore() {
      try {
        const { theme } = JSON.parse(readFileSync(getPath(), "utf-8"));
        if (THEMES.includes(theme)) nativeTheme.themeSource = theme;
      } catch {
        // Nothing is saved yet, so follow the computer.
      }
    },
    getTheme: () => nativeTheme.themeSource,
    async setTheme(theme) {
      if (!THEMES.includes(theme)) throw new Error("Choose system, light or dark.");
      nativeTheme.themeSource = theme;
      try {
        await writeFile(getPath(), JSON.stringify({ theme }, null, 2), "utf-8");
      } catch (error) {
        warn(`Could not save the theme: ${error.message}`);
      }
    },
    windowColor: () => WINDOW_COLORS[nativeTheme.shouldUseDarkColors ? "dark" : "light"],
  };
}
