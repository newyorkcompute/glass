/// <reference types="vite/client" />

import type { GlassBridge } from "./types";

declare global {
  interface Window {
    glass: GlassBridge;
  }
}
