import { describe, expect, it } from "vitest";

import {
  createToolInputTracker,
  formatError,
  messageSummary,
  normalizeEventPayload,
  promptParts,
  runningMessageSummary,
  safePromptAttachments,
  splitModelSelection,
  titleFromPrompt,
  unwrap,
} from "./opencode-data.mjs";

describe("splitModelSelection", () => {
  it.each([
    ["anthropic", "anthropic/claude-x", "anthropic", "claude-x"],
    ["anthropic", "claude-x", "anthropic", "claude-x"],
    ["openrouter", "anthropic/claude-x", "openrouter", "anthropic/claude-x"],
    ["openrouter", "openrouter/google/gemini", "openrouter", "google/gemini"],
    ["custom", "local/llama/8b", "custom", "local/llama/8b"],
    ["custom", "llama", "custom", "llama"],
  ])("splits %s model %s", (provider, model, providerID, modelID) => {
    expect(splitModelSelection({ provider, model })).toEqual({ providerID, modelID });
  });

  it("asks for a model when none is chosen", () => {
    expect(() => splitModelSelection({ provider: "openai", model: "  " })).toThrow(
      /Choose a model/
    );
  });
});

describe("normalizeEventPayload", () => {
  it("gives the same event for the sync and direct forms", () => {
    const part = { id: "p1", type: "text", text: "hi" };
    const expected = { type: "message.part.updated", sessionID: "s1", part };

    expect(
      normalizeEventPayload({
        type: "sync",
        name: "message.part.updated.1",
        data: { sessionID: "s1", part },
      })
    ).toEqual(expected);
    expect(
      normalizeEventPayload({
        type: "message.part.updated",
        properties: { sessionID: "s1", part },
      })
    ).toEqual(expected);
  });

  it("turns a session error into readable text", () => {
    expect(
      normalizeEventPayload({
        type: "session.error",
        properties: { error: { name: "APIError", data: { message: "Bad key" } } },
      })
    ).toEqual({ type: "session.error", sessionID: null, error: "Bad key", stopped: false });
  });

  it("tells a stopped reply from a failed one", () => {
    const error = { name: "MessageAbortedError", data: { message: "Aborted" } };

    expect(
      normalizeEventPayload({ type: "session.error", properties: { sessionID: "s1", error } })
    ).toMatchObject({ sessionID: "s1", stopped: true });
  });

  it("passes on the agent's questions", () => {
    const request = { id: "q1", sessionID: "s1", questions: [] };
    const expected = { type: "question.asked", sessionID: "s1", request };

    expect(normalizeEventPayload({ type: "question.asked", properties: request })).toEqual(
      expected
    );
    expect(
      normalizeEventPayload({ type: "sync", name: "question.asked.1", data: request })
    ).toEqual(expected);
  });

  it("ignores events it does not know", () => {
    expect(normalizeEventPayload(undefined)).toBeNull();
    expect(normalizeEventPayload({ type: "new.event", properties: {} })).toBeNull();
    expect(normalizeEventPayload({ type: "sync", name: "new.1", data: {} })).toBeNull();
  });
});

describe("messageSummary", () => {
  const info = { id: "m1", role: "assistant" };

  it("collects text, reasoning, tools and files", () => {
    expect(
      messageSummary({
        info,
        parts: [
          { type: "reasoning", text: "thinking" },
          { type: "text", text: "Hello" },
          { type: "text", text: "hidden", ignored: true },
          { type: "tool", callID: "c1", tool: "bash", state: { status: "running" } },
          {
            type: "tool",
            callID: "c1",
            tool: "bash",
            state: { status: "completed", input: { command: "ls" }, output: "a.txt" },
          },
          { type: "file", url: "file:///a.png", filename: "a.png", mime: "image/png" },
        ],
      })
    ).toEqual({
      id: "m1",
      role: "assistant",
      content: "Hello",
      reasoning: "thinking",
      attachments: [{ filename: "a.png", mediaType: "image/png", url: "file:///a.png" }],
      tools: [
        {
          id: "c1",
          name: "bash",
          title: undefined,
          state: "completed",
          input: '{\n  "command": "ls"\n}',
          output: "a.txt",
          error: undefined,
        },
      ],
    });
  });

  it("skips empty messages and compaction summaries", () => {
    expect(messageSummary({ info, parts: [] })).toBeNull();
    expect(
      messageSummary({
        info: { ...info, summary: true },
        parts: [{ type: "text", text: "summary" }],
      })
    ).toBeNull();
  });
});

describe("prompt input", () => {
  it("drops malformed attachments and trims the rest", () => {
    expect(
      safePromptAttachments([
        null,
        { url: "", mediaType: "image/png" },
        { url: "data:x" },
        { url: " data:y ", mediaType: " text/plain ", filename: " " },
      ])
    ).toEqual([{ url: "data:y", mediaType: "text/plain", filename: undefined }]);
  });

  it("puts text before files and leaves out empty text", () => {
    const file = { url: "data:y", mediaType: "text/plain", filename: "y.txt" };

    expect(promptParts("hi", [file]).map((part) => part.type)).toEqual(["text", "file"]);
    expect(promptParts("", [file])).toEqual([
      { type: "file", mime: "text/plain", filename: "y.txt", url: "data:y" },
    ]);
  });

  it("makes a short one-line title", () => {
    expect(titleFromPrompt("  fix\n\nthe   bug ")).toBe("fix the bug");
    expect(titleFromPrompt("x".repeat(200))).toHaveLength(80);
    expect(titleFromPrompt("  ")).toBe("Glass chat");
  });
});

describe("errors", () => {
  it.each([
    [undefined, "Unknown error"],
    ["plain", "plain"],
    [new Error("boom"), "boom"],
    [{ data: { message: "inner" }, message: "outer" }, "inner"],
    [{ name: "NotFound" }, "NotFound"],
    [{ code: 1 }, '{"code":1}'],
  ])("formats %o", (error, text) => {
    expect(formatError(error)).toBe(text);
  });

  it("unwraps data and names the step that failed", () => {
    expect(unwrap({ data: { id: "s1" } }, "Loading")).toEqual({ id: "s1" });
    expect(() => unwrap({ error: "nope" }, "Loading")).toThrow("Loading failed: nope");
    expect(() => unwrap({}, "Loading")).toThrow(/empty response/);
  });
});

describe("runningMessageSummary", () => {
  it("shows text that has streamed in but is not saved yet", () => {
    const message = {
      info: { id: "m1", role: "assistant" },
      parts: [
        { id: "a", type: "text", text: "Saved" },
        { id: "b", type: "text", text: "" },
      ],
    };

    expect(runningMessageSummary(message, new Map([["b", "Live"]]))).toMatchObject({
      id: "m1",
      content: "Saved\nLive",
      textParts: { a: { type: "text", text: "Saved" }, b: { type: "text", text: "Live" } },
    });
  });

  it("keeps a reply that has no text yet", () => {
    expect(
      runningMessageSummary({ info: { id: "m1", role: "assistant" }, parts: [] })
    ).toEqual({ id: "m1", role: "assistant", content: "", textParts: {} });
  });
});

describe("createToolInputTracker", () => {
  const part = (status, input) => ({
    type: "message.part.updated",
    sessionID: "s1",
    part: { type: "tool", callID: "c1", state: { status, input } },
  });
  const asked = {
    type: "permission.asked",
    sessionID: "s1",
    request: { id: "p1", permission: "glass_gmail_send_message", tool: { callID: "c1" } },
  };

  it("shows what the tool would send", () => {
    const track = createToolInputTracker();
    track(part("running", { to: "a@b.c" }));
    expect(JSON.parse(track(asked).request.toolInput)).toEqual({ to: "a@b.c" });
  });

  it("leaves a request alone when the input is unknown or finished", () => {
    const track = createToolInputTracker();
    expect(track(asked)).toBe(asked);
    track(part("running", { to: "a@b.c" }));
    track(part("completed", { to: "a@b.c" }));
    expect(track(asked)).toBe(asked);
  });
});
