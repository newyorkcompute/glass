import { chmod, mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";

import { findOpencode, opencodeCandidates, opencodeProblem } from "./opencode-binary.mjs";

describe("opencodeCandidates", () => {
  it("prefers the override, then the bundled program, then PATH", () => {
    const list = opencodeCandidates({
      modulesDir: "/m",
      platform: "win32",
      arch: "x64",
      override: "/mine",
    });

    expect(list[0]).toBe("/mine");
    expect(list[1]).toBe(path.join("/m", "opencode-windows-x64", "bin", "opencode.exe"));
    expect(list.at(-1)).toBe("opencode");
  });

  it("uses the copy that comes with the installed app", () => {
    expect(
      opencodeCandidates({ bundledDir: "/app", platform: "linux", arch: "x64", override: "" })
    ).toEqual([path.join("/app", "opencode"), "opencode"]);
  });
});

describe("opencodeProblem", () => {
  it("tells a program that is missing from one that would not start", () => {
    const file = path.resolve("bin/opencode");

    expect(opencodeProblem({ path: "opencode", error: "spawn opencode ENOENT" })).toContain(
      "Could not find opencode"
    );
    expect(opencodeProblem({ path: file, error: "Command failed\n" })).toBe(
      `opencode is installed at ${file}, but it would not start: Command failed`
    );
  });
});

describe.skipIf(process.platform === "win32")("findOpencode", () => {
  it("skips missing and broken programs", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "glass-bin-"));
    const broken = path.join(dir, "broken");
    const good = path.join(dir, "good");
    await writeFile(broken, "#!/bin/sh\nexit 1\n");
    await writeFile(good, "#!/bin/sh\necho 1.2.3\n");
    await Promise.all([chmod(broken, 0o755), chmod(good, 0o755)]);

    expect(await findOpencode([path.join(dir, "missing"), broken, good])).toMatchObject({
      installed: true,
      path: good,
      version: "1.2.3",
    });
    expect(await findOpencode([broken])).toMatchObject({ installed: false, path: broken });
    await rm(dir, { recursive: true });
  });
});
