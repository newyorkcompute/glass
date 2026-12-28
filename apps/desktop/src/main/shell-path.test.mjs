import { describe, expect, it } from "vitest";

import { parseShellPath, readShellPath } from "./shell-path.mjs";

describe("shell path", () => {
  it("ignores what the shell prints around it", () => {
    expect(parseShellPath("Welcome!\n__GLASS_PATH__/a:/b\n__GLASS_PATH__bye")).toBe("/a:/b");
    expect(parseShellPath("nothing here")).toBeNull();
  });

  it.skipIf(process.platform === "win32")("asks a real shell", async () => {
    expect(await readShellPath({ shell: "/bin/sh" })).toContain("/bin");
    expect(await readShellPath({ shell: "/does/not/exist" })).toBeNull();
  });
});
