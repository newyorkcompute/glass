import { describe, expect, it } from "vitest";

import { readAnswers, removeRequest, updateRequests, type AgentRequest } from "./agent-requests";
import type { OpencodeEvent } from "@/types";

const permission = (id: string, sessionID = "s1"): OpencodeEvent => ({
  type: "permission.asked",
  sessionID,
  request: { id, permission: "bash", patterns: ["ls"] },
});
const question = (id: string, sessionID = "s1"): OpencodeEvent => ({
  type: "question.asked",
  sessionID,
  request: { id, questions: [{ question: "Which?", header: "Pick", options: [] }] },
});
const apply = (...events: OpencodeEvent[]) =>
  events.reduce<AgentRequest[]>(updateRequests, []).map((request) => request.id);

describe("updateRequests", () => {
  it("queues requests in order and ignores repeats", () => {
    expect(apply(permission("p1"), question("q1", "s2"), permission("p1"))).toEqual(["p1", "q1"]);
  });

  it("drops a request once it is answered anywhere", () => {
    expect(
      apply(
        permission("p1"),
        question("q1"),
        question("q2"),
        { type: "permission.replied", sessionID: "s1", requestID: "p1", reply: "once" },
        { type: "question.replied", sessionID: "s1", requestID: "q1" },
        { type: "question.rejected", sessionID: "s1", requestID: "q2" }
      )
    ).toEqual([]);
  });

  it("clears only the chat that stopped", () => {
    expect(
      apply(permission("p1"), permission("p2", "s2"), { type: "session.idle", sessionID: "s1" })
    ).toEqual(["p2"]);
  });
});

it("removes one request by id", () => {
  const requests = [question("q1"), question("q2")].reduce<AgentRequest[]>(updateRequests, []);
  expect(removeRequest(requests, "q1").map((request) => request.id)).toEqual(["q2"]);
});

describe("readAnswers", () => {
  const form = (...fields: [string, string][]) => {
    const data = new FormData();
    for (const [name, value] of fields) data.append(name, value);
    return data;
  };

  it("combines choices with a typed answer", () => {
    expect(
      readAnswers(
        form(
          ["question-0", "A"],
          ["question-0", "B"],
          ["question-0", " more "],
          ["question-1", "mine"]
        ),
        2
      )
    ).toEqual([["A", "B", "more"], ["mine"]]);
  });

  it("waits until every question has an answer", () => {
    expect(readAnswers(form(["question-0", "A"], ["question-1", "  "]), 2)).toBeNull();
    expect(readAnswers(form(["question-0", "A"]), 2)).toBeNull();
  });
});

it("adds what a tool would send when opencode reports it after asking", () => {
  const asked: OpencodeEvent = {
    type: "permission.asked",
    sessionID: "s1",
    request: { id: "p1", permission: "glass_gmail_send", patterns: ["*"], tool: { callID: "c1" } },
  };
  const running = (callID: string): OpencodeEvent => ({
    type: "message.part.updated",
    sessionID: "s1",
    part: {
      id: "part",
      messageID: "m1",
      type: "tool",
      callID,
      state: { status: "running", input: { to: "a@b.c" } },
    },
  });

  const [other] = [asked, running("c2")].reduce<AgentRequest[]>(updateRequests, []);
  expect(other).toMatchObject({ toolInput: undefined });
  const [request] = [asked, running("c1")].reduce<AgentRequest[]>(updateRequests, []);
  expect(request).toMatchObject({ toolInput: expect.stringContaining("a@b.c") });
});
