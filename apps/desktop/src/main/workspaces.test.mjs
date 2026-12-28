import os from "node:os";
import { describe, expect, it } from "vitest";

import { addRecent, parseWorkspaces } from "./workspaces.mjs";

describe("workspaces", () => {
  it("moves a folder to the front and keeps eight", () => {
    expect(addRecent(["a", "b"], "b")).toEqual(["b", "a"]);
    expect(addRecent(["1", "2", "3", "4", "5", "6", "7", "8"], "9")).toHaveLength(8);
  });

  it("drops folders that are gone", async () => {
    const home = os.tmpdir();
    const parse = (value) => parseWorkspaces(JSON.stringify(value));

    expect(await parse({ recent: [home, "/gone/folder", 3], active: home })).toEqual({
      recent: [home],
      active: home,
    });
    expect(await parse({ recent: [home], active: "/gone/folder" })).toEqual({
      recent: [home],
      active: null,
    });
    expect(await parse(null)).toEqual({ recent: [], active: null });
    expect(await parseWorkspaces("not json")).toBeNull();
  });
});
