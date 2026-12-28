import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { SidebarSession, ToolCallSummary, WorkspaceContext } from "@/types";

import {
  appendTextDelta,
  endedReplyText,
  openMessages,
  setTextPart,
  ensureAssistantMessage,
  formatRelativeTime,
  groupSessionsByWorkspace,
  sameChatView,
  upsertTool,
  type ChatMessage,
} from "./chat-state";

const user: ChatMessage = { id: "u1", role: "user", content: "hi" };

describe("endedReplyText", () => {
  it("keeps what was already written", () => {
    expect(endedReplyText("Once upon", { error: "Aborted", stopped: true })).toBe("Once upon");
    expect(endedReplyText("Once upon", { error: "Bad key" })).toBe(
      "Once upon\n\nI could not get a response: Bad key"
    );
  });

  it("says why there is no text", () => {
    expect(endedReplyText("", { error: "Aborted", stopped: true })).toBe("Stopped.");
    expect(endedReplyText("", { error: "Bad key" })).toBe("I could not get a response: Bad key");
  });
});

describe("ensureAssistantMessage", () => {
  it("fills the empty placeholder instead of adding a second bubble", () => {
    const placeholder: ChatMessage = {
      id: "temp",
      role: "assistant",
      content: "",
      pending: true,
    };

    expect(
      ensureAssistantMessage([user, placeholder], "a1", () => ({ content: "Hello" }))
    ).toEqual([user, { ...placeholder, id: "a1", content: "Hello" }]);
  });

  it("updates a message that is already there", () => {
    const messages: ChatMessage[] = [user, { id: "a1", role: "assistant", content: "He" }];
    const next = ensureAssistantMessage(messages, "a1", (message) => ({
      content: `${message.content}llo`,
    }));

    expect(next).toHaveLength(2);
    expect(next[1]?.content).toBe("Hello");
    expect(messages[1]?.content).toBe("He");
  });

  it("finishes the previous message when a new one starts", () => {
    const next = ensureAssistantMessage(
      [user, { id: "a1", role: "assistant", content: "First", pending: true }],
      "a2"
    );

    expect(next.map(({ id, pending }) => [id, pending])).toEqual([
      ["u1", undefined],
      ["a1", false],
      ["a2", true],
    ]);
  });
});

describe("upsertTool", () => {
  const running = { id: "t1", name: "bash", state: "running" } as ToolCallSummary;

  it("adds a new tool call and updates a known one in place", () => {
    const tools = upsertTool(undefined, running);
    expect(tools).toEqual([running]);
    expect(upsertTool(tools, { ...running, state: "completed" })).toEqual([
      { ...running, state: "completed" },
    ]);
  });
});

describe("groupSessionsByWorkspace", () => {
  const session = (id: string, workspacePath: string | null, updatedAt: number) =>
    ({
      id,
      title: id,
      updatedAt,
      workspacePath,
      workspaceName: workspacePath?.split("/").pop() ?? "Chats",
    }) as SidebarSession;
  const context: WorkspaceContext = {
    hasWorkspace: true,
    name: "zeta",
    path: "/w/zeta",
    directory: "/w/zeta",
    isGitRepo: false,
    branch: null,
    branches: [],
    recentWorkspaces: [{ name: "empty", path: "/w/empty" }],
  };

  it("puts the open workspace first, loose chats last, and newest sessions on top", () => {
    const groups = groupSessionsByWorkspace(
      [
        session("chat", null, 9),
        session("alpha", "/w/alpha", 5),
        session("old", "/w/zeta", 1),
        session("new", "/w/zeta", 2),
      ],
      context
    );

    expect(groups.map((group) => group.title)).toEqual(["zeta", "alpha", "empty", "Chats"]);
    expect(groups[0]?.sessions.map(({ id }) => id)).toEqual(["new", "old"]);
  });
});

describe("sameChatView", () => {
  it("compares both the session and its workspace", () => {
    const view = { sessionID: "s1", workspacePath: "/w" };
    expect(sameChatView(view, { ...view })).toBe(true);
    expect(sameChatView(view, { ...view, workspacePath: null })).toBe(false);
    expect(sameChatView(null, null)).toBe(true);
    expect(sameChatView(view, null)).toBe(false);
  });
});

describe("formatRelativeTime", () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: new Date("2026-01-10T12:00:00Z") });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it.each([
    [10_000, "now"],
    [5 * 60_000, "5m"],
    [3 * 3_600_000, "3h"],
    [2 * 86_400_000, "2d"],
  ])("shows %i ms ago as %s", (ago, text) => {
    expect(formatRelativeTime(Date.now() - ago)).toBe(text);
  });
});

describe("streamed text", () => {
  const start = ensureAssistantMessage([], "m1", setTextPart("t1", { type: "text", text: "" }));

  it("adds deltas to their own part", () => {
    let messages = ensureAssistantMessage(
      start,
      "m1",
      setTextPart("r1", { type: "reasoning", text: "" })
    );
    messages = appendTextDelta(messages, { messageID: "m1", partID: "r1", delta: "Hmm" });
    messages = appendTextDelta(messages, { messageID: "m1", partID: "t1", delta: "Hel" });
    messages = appendTextDelta(messages, { messageID: "m1", partID: "t1", delta: "lo" });

    expect(messages[0]).toMatchObject({ content: "Hello", reasoning: "Hmm" });
  });

  it("keeps every text part and lets the final text replace the deltas", () => {
    let messages = appendTextDelta(start, { messageID: "m1", partID: "t1", delta: "draft" });
    messages = ensureAssistantMessage(
      messages,
      "m1",
      setTextPart("t1", { type: "text", text: "One" })
    );
    messages = ensureAssistantMessage(
      messages,
      "m1",
      setTextPart("t2", { type: "text", text: "Two" })
    );

    expect(messages[0].content).toBe("One\nTwo");
  });

  it("ignores deltas for unknown parts and messages", () => {
    expect(appendTextDelta(start, { messageID: "m1", partID: "x", delta: "a" })).toEqual(start);
    expect(appendTextDelta(start, { messageID: "x", partID: "t1", delta: "a" })).toEqual(start);
  });
});

describe("openMessages", () => {
  const user = { id: "u1", role: "user" as const, content: "Hi" };
  const reply = { id: "a1", role: "assistant" as const, content: "Work" };

  it("closes every message of a finished chat", () => {
    expect(openMessages([user, reply], false).some((message) => message.pending)).toBe(false);
  });

  it("keeps a running chat open", () => {
    expect(openMessages([user, reply], true).at(-1)).toMatchObject({ id: "a1", pending: true });
    expect(openMessages([user], true).at(-1)).toMatchObject({ role: "assistant", pending: true });
  });
});
