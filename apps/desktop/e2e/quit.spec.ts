import { expect, test } from "@playwright/test";
import { chmod, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import { launchGlass } from "./launch";

function isRunning(pid: number) {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

test("quitting ends an opencode that ignores the stop signal", async () => {
  test.skip(process.platform === "win32", "Windows ends a program without asking it first");

  const dir = await mkdtemp(path.join(tmpdir(), "glass-stuck-"));
  const pidFile = path.join(dir, "pid");
  const stuckOpencode = path.join(dir, "opencode");
  await writeFile(
    stuckOpencode,
    `#!/usr/bin/env node
if (process.argv.includes("--version")) {
  console.log("0.0.0-stuck");
} else {
  process.on("SIGTERM", () => {});
  setInterval(() => {}, 1000);
  require("node:fs").writeFileSync(${JSON.stringify(pidFile)}, String(process.pid));
}
`
  );
  await chmod(stuckOpencode, 0o755);

  let pid = 0;

  try {
    const { app, removeHome } = await launchGlass({ GLASS_OPENCODE_BIN: stuckOpencode });

    try {
      await expect
        .poll(async () => Number(await readFile(pidFile, "utf8").catch(() => "0")), {
          message: "Glass should start the stuck opencode",
          timeout: 30_000,
        })
        .toBeGreaterThan(0);
      pid = Number(await readFile(pidFile, "utf8"));
      expect(isRunning(pid)).toBe(true);
    } finally {
      await app.close();
      await removeHome();
    }

    await expect.poll(() => isRunning(pid), { timeout: 5_000 }).toBe(false);
  } finally {
    if (pid && isRunning(pid)) process.kill(pid, "SIGKILL");
    await rm(dir, { recursive: true, force: true });
  }
});
