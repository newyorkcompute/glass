import { describe, expect, it } from "vitest";

import { formatFileSize, parsePatch, parseTable } from "./files";

describe("parseTable", () => {
  it("handles quotes, embedded separators, line breaks and Windows line endings", () => {
    const { rows, truncated } = parseTable(
      '\uFEFFname,note\r\n"Lee, Ana","said ""hi""\nthen left"\r\nBo,\r\n',
      ","
    );

    expect(rows).toEqual([
      ["name", "note"],
      ["Lee, Ana", 'said "hi"\nthen left'],
      ["Bo", ""],
    ]);
    expect(truncated).toBe(false);
  });

  it("stops at the row limit and says so", () => {
    expect(parseTable("a\nb\nc", ",", 2)).toEqual({ rows: [["a"], ["b"]], truncated: true });
    expect(parseTable("a\nb\n", ",", 2).truncated).toBe(false);
  });
});

describe("parsePatch", () => {
  it("drops headers, keeps changed lines that look like headers, and separates hunks", () => {
    const patch = [
      "Index: a.md",
      "--- a.md",
      "+++ a.md",
      "@@ -1,2 +1,2 @@",
      " same",
      "--- rule",
      "+++ rule",
      "@@ -9,1 +9,1 @@",
      "-old",
      "+new",
      "\\ No newline at end of file",
      "",
    ].join("\n");

    expect(parsePatch(patch)).toEqual([
      { type: "context", text: "same" },
      { type: "removed", text: "-- rule" },
      { type: "added", text: "++ rule" },
      { type: "gap", text: "" },
      { type: "removed", text: "old" },
      { type: "added", text: "new" },
    ]);
  });
});

describe("formatFileSize", () => {
  it("picks a readable unit", () => {
    expect([12, 2048, 3 * 1024 * 1024].map(formatFileSize)).toEqual(["12 B", "2 KB", "3.0 MB"]);
  });
});
