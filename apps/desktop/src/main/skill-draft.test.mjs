import assert from "node:assert/strict";

import { test } from "vitest";

import { chatTranscript, draftSkillFromChat, isDraftSession, parseSkillDraft } from "./skill-draft.mjs";

const file = '---\nname: Client Notes\ndescription: "Tidy notes. Use when asked"\n---\n\n1. Read them.';
const expected = {
  name: "client-notes",
  description: "Tidy notes. Use when asked",
  instructions: "1. Read them.",
};

test("reads a skill from the forms models reply in", () => {
  assert.deepEqual(parseSkillDraft(file), expected);
  assert.deepEqual(parseSkillDraft("```markdown\n" + file + "\n```"), expected);
  assert.deepEqual(parseSkillDraft("Here is the skill:\n\n```\n" + file + "\n```\n"), expected);
  assert.deepEqual(parseSkillDraft("Here is the skill:\n\n" + file), expected);
});

test("keeps code blocks inside the instructions", () => {
  const reply = `${file}\n\n\`\`\`sh\nls\n\`\`\``;
  assert.equal(parseSkillDraft(reply).instructions, "1. Read them.\n\n```sh\nls\n```");
});

test("recovers a description that is not valid YAML", () => {
  const draft = parseSkillDraft("---\nname: a\ndescription: Notes: use when asked: now\n---\nGo");
  assert.deepEqual(draft, { name: "a", description: "Notes: use when asked: now", instructions: "Go" });
});

test("keeps a reply that has no frontmatter as instructions", () => {
  assert.deepEqual(parseSkillDraft("Just steps"), {
    name: "",
    description: "",
    instructions: "Just steps",
  });
});

test("a long chat keeps its first request and latest messages", () => {
  const messages = Array.from({ length: 40 }, (_, index) => ({
    role: index % 2 ? "assistant" : "user",
    content: `message-${index} ${"x".repeat(5000)}`,
  }));
  const text = chatTranscript(messages);
  assert.ok(text.length < 65_000);
  assert.ok(text.includes("message-0 ") && text.includes("message-39 "));
  assert.ok(text.includes("[Earlier messages left out]") && !text.includes("message-5 "));
});

function fakeClient(reply) {
  const calls = [];
  return {
    calls,
    session: {
      messages: async () => ({
        data: [
          { info: { id: "1", role: "user", time: { created: 1 } }, parts: [{ type: "text", text: "Tidy these" }] },
        ],
      }),
      create: async (payload) => (calls.push(["create", payload]), { data: { id: "draft" } }),
      prompt: async (payload) => {
        calls.push(["prompt", payload]);
        assert.ok(isDraftSession("draft"));
        return reply();
      },
      delete: async (payload) => (calls.push(["delete", payload]), { data: true }),
    },
  };
}

const request = { directory: "/w", model: { providerID: "p", modelID: "m" }, sessionID: "chat" };

test("drafts in a hidden chat without tools and removes it", async () => {
  const client = fakeClient(() => ({
    data: { info: { id: "2", role: "assistant" }, parts: [{ type: "text", text: file }] },
  }));
  assert.deepEqual(await draftSkillFromChat({ client, ...request }), expected);
  assert.deepEqual(client.calls.map(([name]) => name), ["create", "prompt", "delete"]);
  assert.equal(client.calls[0][1].parentID, "chat");
  assert.ok(client.calls[0][1].permission.every((rule) => rule.action === "deny"));
  assert.match(client.calls[1][1].parts[0].text, /Tidy these/);
  assert.equal(isDraftSession("draft"), false);
});

test("removes the hidden chat when the model fails", async () => {
  const client = fakeClient(() => ({
    data: { info: { id: "2", role: "assistant", error: { data: { message: "No credit" } } }, parts: [] },
  }));
  await assert.rejects(draftSkillFromChat({ client, ...request }), /No credit/);
  assert.equal(client.calls.at(-1)[0], "delete");
});
