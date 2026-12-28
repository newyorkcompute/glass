import { describe, expect, it } from "vitest";

import {
  canOpenExternally,
  collectTurns,
  fileKind,
  fileUrl,
  mergeTurnFiles,
  pathFromFileUrl,
  visibleMessages,
} from "./work-data.mjs";

const user = (id, diffs) => ({ info: { id, role: "user", summary: { diffs } }, parts: [] });
const reply = (id, parentID, parts, root = "/repo") => ({
  info: { id, parentID, role: "assistant", path: { root } },
  parts,
});
const tool = (name, input, metadata = {}) => ({
  type: "tool",
  tool: name,
  state: { status: "completed", input, metadata },
});

describe("collectTurns", () => {
  it("uses snapshots relative to the git root and groups replies by message", () => {
    const turns = collectTurns(
      [
        user("m1", [
          { file: "docs/a.md", status: "added", additions: 2, deletions: 0, patch: "p" },
          { file: "docs/data.csv", status: "added", additions: 1, deletions: 0, patch: "q" },
        ]),
        reply("m2", "m1", [
          tool("write", { filePath: "/repo/docs/a.md", content: "x" }),
          { type: "patch", files: [] },
        ]),
        reply("m3", "m1", []),
      ],
      "/repo/docs"
    );

    expect(turns).toHaveLength(1);
    expect(turns[0]).toMatchObject({
      messageID: "m1",
      assistantMessageIDs: ["m2", "m3"],
      canUndo: true,
    });
    expect(turns[0].files.map((file) => [file.path, file.relativePath, file.patch])).toEqual([
      ["/repo/docs/a.md", "a.md", "p"],
      ["/repo/docs/data.csv", "data.csv", "q"],
    ]);
  });

  it("falls back to tool calls where there are no snapshots", () => {
    const [turn] = collectTurns(
      [
        user("m1", undefined),
        reply(
          "m2",
          "m1",
          [
            tool("write", { filePath: "/home/me/new.txt", content: "a\nb\n" }, { exists: false }),
            tool("edit", {}, {
              filediff: { file: "/home/me/new.txt", additions: 1, deletions: 1, patch: "e" },
            }),
            tool("apply_patch", {}, {
              files: [{ filePath: "/home/me/old.txt", type: "delete", additions: 0, deletions: 3 }],
            }),
            { type: "tool", tool: "write", state: { status: "error", input: { filePath: "/x" } } },
          ],
          "/"
        ),
      ],
      "/home/me"
    );

    expect(turn.canUndo).toBe(false);
    expect(turn.files.map((file) => [file.name, file.status])).toEqual([
      ["new.txt", "added"],
      ["old.txt", "deleted"],
    ]);
  });
});

describe("mergeTurnFiles", () => {
  it("lists each file once, newest first, and keeps files the chat created as new", () => {
    const file = (path, status) => ({ path, status });
    const files = mergeTurnFiles([
      { files: [file("/a", "added"), file("/b", "modified")] },
      { files: [file("/a", "modified")] },
    ]);

    expect(files).toEqual([file("/a", "added"), file("/b", "modified")]);
  });
});

it("hides undone messages", () => {
  const messages = [user("m1"), user("m2"), user("m3")];
  expect(visibleMessages(messages, { messageID: "m2" })).toEqual([messages[0]]);
  expect(visibleMessages(messages, undefined)).toBe(messages);
});

it("recognizes documents, and never opens scripts or programs directly", () => {
  expect([fileKind("/a/B.CSV"), fileKind("/a/Makefile"), fileKind("/a/x.docx")]).toEqual([
    "table",
    "text",
    "document",
  ]);
  expect(["a.pdf", "a.md", "a.txt"].every(canOpenExternally)).toBe(true);
  expect(["a.sh", "a.command", "a.exe", "a.js", "a.py", "a"].some(canOpenExternally)).toBe(false);
});

it("turns paths into preview addresses and back", () => {
  const unix = "/home/me/Q3 #1?/50%.html";
  expect(pathFromFileUrl(fileUrl(unix, 1), "linux")).toBe(unix);

  const windows = "C:\\Users\\me\\a b.html";
  expect(pathFromFileUrl(fileUrl(windows, 1), "win32")).toBe(windows);
});
