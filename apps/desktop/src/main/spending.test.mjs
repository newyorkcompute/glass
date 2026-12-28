import { appendFile, mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createSpending } from "./spending.mjs";

const december = new Date(2026, 11, 28).getTime();
const november = new Date(2026, 10, 30, 23, 59).getTime();
let folder;

beforeEach(async () => {
  folder = await mkdtemp(path.join(os.tmpdir(), "glass-spending-"));
});
afterEach(() => rm(folder, { recursive: true, force: true }));

function reply(id, cost, overrides = {}) {
  return {
    id,
    role: "assistant",
    sessionID: "chat",
    providerID: "anthropic",
    modelID: "claude",
    cost,
    tokens: { input: 90, output: 10, reasoning: 0, cache: { read: 100, write: 0 } },
    time: { created: december, completed: december + 1 },
    ...overrides,
  };
}

function open(overrides = {}) {
  const options = { folder, homeFolder: "/home", now: () => december, onChange: vi.fn(), onLimitReached: vi.fn(), ...overrides };
  return { ...options, spending: createSpending(options) };
}

describe("spending", () => {
  it("counts each finished reply once, by folder and model, and keeps it across restarts", async () => {
    const { spending } = open();
    await spending.record(reply("a", 0.5, { time: { created: december } }), "/work");
    await spending.record(reply("a", 0.5), "/work");
    await spending.record(reply("a", 0.5), "/work");
    await spending.record(reply("b", 0.25), "/home");
    await spending.record(reply("c", 0, { providerID: "local" }), "/home");
    await spending.record(reply("old", 9, { time: { created: november, completed: november } }), "/work");
    await spending.record({ id: "u", role: "user", time: { created: december } }, "/work");

    const { month } = await open().spending.summary();
    expect(month).toMatchObject({ cost: 0.75, tokens: 600, unpricedTokens: 200 });
    expect(month.folders.map(({ label, cost }) => [label, cost])).toEqual([
      ["work", 0.5],
      ["Chats", 0.25],
    ]);
    expect(month.models.map(({ name }) => name)).toEqual(["anthropic/claude", "local/claude"]);
    expect((await readFile(path.join(folder, "usage.jsonl"), "utf-8")).trim().split("\n")).toHaveLength(4);
  });

  it("survives a line that a crash cut short", async () => {
    await open().spending.record(reply("a", 1), "/work");
    await appendFile(path.join(folder, "usage.jsonl"), '\n{"id":"b","co');
    await open().spending.record(reply("c", 2), "/work");

    expect((await open().spending.summary()).month.cost).toBe(3);
  });

  it("stops paid work at the limit, and lets free models carry on", async () => {
    const { spending, onLimitReached } = open();
    await spending.setLimit("1");
    await spending.record(reply("a", 0.9), "/work");
    await expect(spending.requireWithinLimit()).resolves.toBeUndefined();
    expect(onLimitReached).not.toHaveBeenCalled();

    await spending.record(reply("b", 0.2), "/work");
    expect(onLimitReached).toHaveBeenCalledWith({ sessionID: "chat", directory: "/work" });
    await expect(spending.requireWithinLimit()).rejects.toThrow("monthly limit of $1.00");
    await expect(spending.requireWithinLimit({ free: true })).resolves.toBeUndefined();

    await spending.setLimit(null);
    await expect(spending.requireWithinLimit()).resolves.toBeUndefined();
  });

  it("starts each month from zero", async () => {
    const { spending } = open();
    await spending.setLimit(1);
    await spending.record(reply("a", 5), "/work");

    const january = open({ now: () => new Date(2027, 0, 1).getTime() }).spending;
    await expect(january.requireWithinLimit()).resolves.toBeUndefined();
  });

  it("rejects limits that make no sense", async () => {
    const { spending } = open();
    for (const value of [0, -5, "abc", Infinity]) {
      await expect(spending.setLimit(value)).rejects.toThrow("above $0");
    }
  });

  it("adds helpers and undone replies to a chat's cost without counting anything twice", async () => {
    const { spending } = open();
    await spending.record(reply("a", 1), "/work");
    await spending.record(reply("undone", 2), "/work");
    const messages = {
      chat: [{ info: reply("a", 1) }, { info: reply("before", 4) }],
      helper: [{ info: reply("h", 8, { sessionID: "helper" }) }],
    };
    const client = {
      session: {
        messages: async ({ sessionID }) => ({ data: messages[sessionID] }),
        children: async ({ sessionID }) => ({ data: sessionID === "chat" ? [{ id: "helper" }] : [] }),
      },
    };

    expect((await spending.chat(client, "chat", "/work")).cost).toBe(15);
  });
});
