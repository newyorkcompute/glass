import { describe, expect, it } from "vitest";

import { describeToolStep, replacementLines } from "./tool-steps";
import type { ToolCallSummary } from "@/types";

const tool = (
  name: string,
  input: unknown,
  extra: Partial<ToolCallSummary> = {}
): ToolCallSummary => ({
  id: "t1",
  name,
  state: "completed",
  input: JSON.stringify(input),
  ...extra,
});

describe("describeToolStep", () => {
  it("says what happened to a file, following the state", () => {
    const input = { filePath: "/Users/sam/Trip/notes.md" };
    const title = (state: ToolCallSummary["state"]) =>
      describeToolStep(tool("read", input, { state, title: "notes.md" }), "/Users/sam/Trip").title;

    expect(title("running")).toBe("Reading notes.md");
    expect(title("completed")).toBe("Read notes.md");
    expect(title("error")).toBe("Could not read notes.md");
  });

  it("names a command by its description and shows the command", () => {
    const input = { command: "ls -la", description: "List files" };
    expect(describeToolStep(tool("bash", input, { state: "running" }), "")).toEqual({
      title: "List files",
      body: { kind: "command", command: "ls -la" },
    });
  });

  it("shows an edit as a diff and a new file as its text", () => {
    const edit = { filePath: "a.txt", oldString: "one", newString: "two" };
    expect(describeToolStep(tool("edit", edit), "").body).toEqual({
      kind: "diff",
      lines: [
        { type: "removed", text: "one" },
        { type: "added", text: "two" },
      ],
    });
    expect(describeToolStep(tool("write", { filePath: "a.txt", content: "hi" }), "").body).toEqual({
      kind: "file",
      text: "hi",
    });
  });

  it("falls back to the tool's own title or name, and its raw input", () => {
    expect(describeToolStep(tool("gmail_send", { to: "a@b.c" }), "")).toEqual({
      title: "gmail_send",
      body: { kind: "other", input: '{"to":"a@b.c"}' },
    });
    expect(describeToolStep(tool("glass-browser_open", {}), "").title).toBe("Open a web page");
    expect(describeToolStep(tool("todowrite", {}, { title: "3 todos" }), "").title).toBe("3 todos");
  });

  it("copes with input that has not arrived or is not JSON", () => {
    for (const input of [undefined, "{", "null", "[1]"]) {
      expect(describeToolStep({ id: "t", name: "edit", state: "pending", input }, "")).toEqual({
        title: "edit",
        body: { kind: "other", input: undefined },
      });
    }
  });
});

describe("replacementLines", () => {
  const show = (before: string, after: string) =>
    replacementLines(before, after).map(
      ({ type, text }) => `${type === "added" ? "+" : type === "removed" ? "-" : " "}${text}`
    );

  it("keeps the unchanged lines around a change", () => {
    expect(show("a\nb\nc", "a\nx\ny\nc")).toEqual([" a", "-b", "+x", "+y", " c"]);
  });

  it("leaves a line alone when only its neighbors change", () => {
    expect(show("Starter\nPlus\nTeam", "Starter\nTeam\nBusiness")).toEqual([
      " Starter",
      "-Plus",
      " Team",
      "+Business",
    ]);
  });

  it("handles repeated, added and removed lines", () => {
    expect(show("a", "a\na")).toEqual([" a", "+a"]);
    expect(show("a\na", "a")).toEqual([" a", "-a"]);
    expect(show("", "new\n")).toEqual(["+new"]);
    expect(show("old", "")).toEqual(["-old"]);
  });
});
