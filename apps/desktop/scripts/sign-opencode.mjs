// The opencode program that npm installs for Macs can have a broken signature,
// and newer versions of macOS then end it as soon as it starts. This signs it
// again for this computer only. The installers sign their own copy.
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";

import { findModulesDir, opencodeCandidates } from "../src/main/opencode-binary.mjs";

function hasValidSignature(file) {
  try {
    execFileSync("codesign", ["--verify", file], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
}

if (process.platform === "darwin") {
  const installed = opencodeCandidates({ modulesDir: findModulesDir(), override: "" })
    .filter((candidate) => candidate !== "opencode" && existsSync(candidate));

  for (const file of installed) {
    if (!hasValidSignature(file)) {
      console.log(`Signing ${file} for this Mac.`);
      execFileSync("codesign", ["--force", "--sign", "-", file], { stdio: "inherit" });
    }
  }
}
