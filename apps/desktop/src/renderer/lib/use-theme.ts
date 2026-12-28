import { useCallback, useEffect, useState, useSyncExternalStore } from "react";

import type { Theme } from "@/types";

const darkQuery = window.matchMedia("(prefers-color-scheme: dark)");

function subscribe(onChange: () => void) {
  darkQuery.addEventListener("change", onChange);
  return () => darkQuery.removeEventListener("change", onChange);
}

// Without this, every color fades at its own speed when the theme changes.
darkQuery.addEventListener("change", () => {
  const style = document.createElement("style");
  style.textContent = "*,*::before,*::after{transition:none!important}";
  document.head.append(style);
  void document.body.offsetHeight;
  requestAnimationFrame(() => requestAnimationFrame(() => style.remove()));
});

/** The main process keeps the choice and applies it, so this only reads and changes it. */
export function useTheme() {
  const isDark = useSyncExternalStore(subscribe, () => darkQuery.matches);
  const [theme, setThemeState] = useState<Theme>("system");

  const setTheme = useCallback((next: Theme) => {
    setThemeState(next);
    void window.glass.setTheme(next);
  }, []);

  useEffect(() => {
    // Glass used to keep the choice here.
    const previous = localStorage.getItem("glass.theme");
    if (previous === "light" || previous === "dark") {
      localStorage.removeItem("glass.theme");
      setTheme(previous);
      return;
    }
    void window.glass.getTheme().then(setThemeState);
  }, [setTheme]);

  return { theme, setTheme, isDark };
}
