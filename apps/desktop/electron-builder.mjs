// Packages Glass for the computer this runs on. The opencode program differs per
// system, and npm only installs the one for this computer.
import { createRequire } from "node:module";
import path from "node:path";

const require = createRequire(import.meta.url);
const system = { darwin: "darwin", linux: "linux", win32: "windows" }[process.platform];
const opencodeDir = path.join(
  path.dirname(require.resolve("opencode-ai/package.json")),
  "..",
  // "baseline" also runs on processors without AVX2.
  `opencode-${system}-${process.arch}${process.arch === "x64" ? "-baseline" : ""}`,
  "bin"
);

/** @type {import("electron-builder").Configuration} */
export default {
  appId: "com.newyorkcompute.glass",
  productName: "Glass",
  copyright: "Copyright © 2026 New York Compute",
  directories: { output: "dist/release", buildResources: "resources" },
  artifactName: "Glass-${version}-${os}-${arch}.${ext}",
  electronVersion: require("electron/package.json").version,
  files: [
    "dist/renderer/**",
    "skills/**",
    "src/main/**",
    "src/preload/**",
    "!**/*.test.*",
    // Shipped once, below, outside the archive so it can run.
    "!**/node_modules/opencode-*/**",
  ],
  // opencode reads the starter skills itself and can't look inside the archive.
  asarUnpack: ["skills/**"],
  extraResources: [
    { from: opencodeDir, to: "opencode" },
    { from: "dist/opencode-plugin", to: "opencode-plugin" },
    // electron-builder leaves out a node_modules folder unless it is named.
    { from: "dist/opencode-plugin/node_modules", to: "opencode-plugin/node_modules" },
    { from: "../../LICENSE", to: "LICENSE.txt" },
  ],
  npmRebuild: false,
  // The release workflow uploads the files. See .github/workflows/installers.yml.
  publish: null,
  mac: {
    target: ["dmg", "zip"],
    category: "public.app-category.productivity",
    // Without an Apple certificate the app is signed only for the computer that
    // opens it, and macOS asks the person to confirm the first launch.
    ...(process.env.CSC_LINK ? { hardenedRuntime: true } : { identity: "-", hardenedRuntime: false }),
    notarize: Boolean(process.env.APPLE_API_KEY || process.env.APPLE_ID),
  },
  win: { target: ["nsis"] },
  nsis: { oneClick: false, allowToChangeInstallationDirectory: true },
  linux: {
    target: ["AppImage", "deb"],
    category: "Utility",
    executableName: "glass",
    maintainer: "New York Compute",
  },
};
