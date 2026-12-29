import { browserToolTitle } from "@/lib/browser-tools";
import { shortPaths } from "@/lib/short-paths";
import type { DiffLine } from "@/lib/files";
import type { ToolCallSummary } from "@/types";

type ToolInput = Record<string, unknown>;

export type ToolStep = {
  title: string;
  /** What the step shows when it is opened. */
  body:
    | { kind: "command"; command: string }
    | { kind: "diff"; lines: DiffLine[] }
    | { kind: "file"; text: string }
    | { kind: "read" }
    | { kind: "other"; input?: string };
};

// How to say each of opencode's own tools: while it runs, once done, and when it failed.
const wording: Record<string, { doing: string; done: string; failed: string; target: string }> = {
  read: { doing: "Reading", done: "Read", failed: "Could not read", target: "filePath" },
  edit: { doing: "Editing", done: "Edited", failed: "Could not edit", target: "filePath" },
  write: { doing: "Writing", done: "Wrote", failed: "Could not write", target: "filePath" },
  list: { doing: "Listing", done: "Listed", failed: "Could not list", target: "path" },
  glob: {
    doing: "Looking for files named",
    done: "Looked for files named",
    failed: "Could not look for files named",
    target: "pattern",
  },
  grep: {
    doing: "Searching files for",
    done: "Searched files for",
    failed: "Could not search files for",
    target: "pattern",
  },
  webfetch: { doing: "Reading", done: "Read", failed: "Could not read", target: "url" },
  websearch: {
    doing: "Searching the web for",
    done: "Searched the web for",
    failed: "Could not search the web for",
    target: "query",
  },
};

function parseInput(input: string | undefined): ToolInput {
  try {
    const parsed: unknown = JSON.parse(input ?? "");
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as ToolInput)
      : {};
  } catch {
    return {};
  }
}

const text = (value: unknown) => (typeof value === "string" ? value : "");

const as = (type: DiffLine["type"]) => (line: string) => ({ type, text: line });

// Comparing every pair of lines gets slow for a very large edit, so those skip it.
const maxComparisons = 250_000;

/** Matches up the lines that two texts share, so only real changes are marked. */
function changedLines(removed: string[], added: string[]): DiffLine[] {
  if (removed.length * added.length > maxComparisons) {
    return [...removed.map(as("removed")), ...added.map(as("added"))];
  }

  // shared[i][j] is how many lines the texts share from line i and line j onwards.
  const shared = Array.from({ length: removed.length + 1 }, () =>
    new Array<number>(added.length + 1).fill(0)
  );
  for (let i = removed.length - 1; i >= 0; i -= 1) {
    for (let j = added.length - 1; j >= 0; j -= 1) {
      shared[i][j] =
        removed[i] === added[j]
          ? shared[i + 1][j + 1] + 1
          : Math.max(shared[i + 1][j], shared[i][j + 1]);
    }
  }

  const lines: DiffLine[] = [];
  let i = 0;
  let j = 0;
  while (i < removed.length && j < added.length) {
    if (removed[i] === added[j]) {
      lines.push({ type: "context", text: removed[i] });
      i += 1;
      j += 1;
    } else if (shared[i + 1][j] >= shared[i][j + 1]) {
      lines.push({ type: "removed", text: removed[i] });
      i += 1;
    } else {
      lines.push({ type: "added", text: added[j] });
      j += 1;
    }
  }
  return [...lines, ...removed.slice(i).map(as("removed")), ...added.slice(j).map(as("added"))];
}

/** The lines a replacement takes out and puts in, with the unchanged ones around them. */
export function replacementLines(before: string, after: string): DiffLine[] {
  const removed = before === "" ? [] : before.replace(/\n$/, "").split("\n");
  const added = after === "" ? [] : after.replace(/\n$/, "").split("\n");
  const shortest = Math.min(removed.length, added.length);

  let start = 0;
  while (start < shortest && removed[start] === added[start]) start += 1;
  let end = 0;
  while (end < shortest - start && removed.at(-1 - end) === added.at(-1 - end)) end += 1;

  return [
    ...removed.slice(0, start).map(as("context")),
    ...changedLines(
      removed.slice(start, removed.length - end),
      added.slice(start, added.length - end)
    ),
    ...removed.slice(removed.length - end).map(as("context")),
  ];
}

function stepBody(tool: ToolCallSummary, input: ToolInput): ToolStep["body"] {
  if (tool.name === "bash" && text(input.command)) {
    return { kind: "command", command: text(input.command) };
  }
  if (tool.name === "edit" && typeof input.newString === "string") {
    return { kind: "diff", lines: replacementLines(text(input.oldString), input.newString) };
  }
  if (tool.name === "write" && typeof input.content === "string") {
    return { kind: "file", text: input.content };
  }
  if (tool.name === "read" && text(input.filePath)) return { kind: "read" };
  return { kind: "other", input: Object.keys(input).length > 0 ? tool.input : undefined };
}

/** Says what one of the assistant's tool calls did, in words and in what it shows when opened. */
export function describeToolStep(tool: ToolCallSummary, directory: string): ToolStep {
  const input = parseInput(tool.input);
  const body = stepBody(tool, input);
  const words = wording[tool.name];
  const target = words && text(input[words.target]);

  if (words && target) {
    const verb =
      tool.state === "completed" ? words.done : tool.state === "error" ? words.failed : words.doing;
    return { title: `${verb} ${shortPaths(target, directory)}`, body };
  }

  const title =
    tool.title ||
    (tool.name === "bash" && (text(input.description) || text(input.command))) ||
    browserToolTitle(tool.name) ||
    tool.name;
  return { title: shortPaths(title, directory), body };
}
