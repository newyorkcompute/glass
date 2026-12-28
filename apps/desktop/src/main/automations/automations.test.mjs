import assert from "node:assert/strict";
import { mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { onTestFinished, test } from "vitest";
import { accessLevels, memoryFilesPattern, permissionRulesForAccess } from "./permissions.mjs";
import { runAutomationSession } from "./run-session.mjs";
import { nextRunAfter, normalizeSchedule } from "./schedule.mjs";
import { createAutomationScheduler } from "./scheduler.mjs";
import { createAutomationStore } from "./store.mjs";

const HOUR = 60 * 60 * 1000;
// Monday 28 December 2026, 08:00 local time.
const MONDAY_8AM = new Date(2026, 11, 28, 8, 0).getTime();

const input = {
  name: "Morning summary",
  prompt: "Summarize my notes",
  schedule: { type: "weekly", days: [1, 2, 3, 4, 5], time: "09:00" },
  access: "read-only",
  workspacePath: null,
  model: { provider: "anthropic", model: "some-model", baseUrl: "", apiKey: "secret" },
};

async function waitFor(check) {
  for (let attempt = 0; attempt < 200; attempt += 1) {
    if (check()) return;
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
  assert.fail("Timed out waiting for the expected state.");
}

async function createHarness(options = {}) {
  const clock = { time: MONDAY_8AM };
  const saved = { automations: options.automations ?? [] };
  const finished = [];
  const scheduler = createAutomationScheduler({
    execute: async () => "All quiet.",
    now: () => clock.time,
    onError: (error) => assert.fail(error),
    onFinished: (result) => finished.push(result),
    store: {
      load: async () => structuredClone(saved.automations),
      save: async (automations) => {
        saved.automations = structuredClone(automations);
      },
    },
    ...options.overrides,
  });
  await scheduler.start();
  onTestFinished(() => scheduler.stop());
  return { clock, finished, saved, scheduler };
}

// An execute() that only ends when the run is aborted.
function untilAborted({ signal }) {
  return new Promise((_resolve, reject) => {
    signal.addEventListener("abort", () => reject(new Error("aborted")));
  });
}

test("weekly schedules pick the next matching local time", () => {
  const at = (...parts) => new Date(...parts).getTime();
  const weekdays = { type: "weekly", days: [1, 2, 3, 4, 5], time: "09:00" };

  assert.equal(nextRunAfter(weekdays, MONDAY_8AM), at(2026, 11, 28, 9, 0));
  assert.equal(nextRunAfter(weekdays, at(2026, 11, 28, 9, 0)), at(2026, 11, 29, 9, 0));
  assert.equal(nextRunAfter(weekdays, at(2027, 0, 1, 12, 0)), at(2027, 0, 4, 9, 0));
  assert.equal(
    nextRunAfter({ ...weekdays, days: [1] }, at(2026, 11, 28, 10, 0)),
    at(2027, 0, 4, 9, 0)
  );
});

test("invalid schedules are refused", () => {
  for (const schedule of [
    undefined,
    { type: "interval", hours: 0 },
    { type: "interval", hours: 1.5 },
    { type: "weekly", days: [], time: "09:00" },
    { type: "weekly", days: [7], time: "09:00" },
    { type: "weekly", days: [1], time: "25:00" },
  ]) {
    assert.throws(() => normalizeSchedule(schedule));
  }
});

test("unattended runs never ask, and only full access allows other tools", () => {
  // opencode uses the last matching rule.
  const decide = (access, permission) =>
    permissionRulesForAccess(access).findLast(
      (rule) => rule.pattern === "*" && ["*", permission].includes(rule.permission)
    ).action;

  for (const access of accessLevels) {
    assert.ok(permissionRulesForAccess(access).every((rule) => rule.action !== "ask"));
    assert.equal(decide(access, "read"), "allow");
    assert.equal(decide(access, "question"), "deny");
    assert.equal(decide(access, "glass-memory_remember"), "deny");
  }

  assert.equal(decide("read-only", "edit"), "deny");
  assert.equal(decide("edit-files", "edit"), "allow");

  for (const permission of ["bash", "task", "external_directory", "gmail_send"]) {
    assert.equal(decide("edit-files", permission), "deny");
    assert.equal(decide("full-access", permission), "allow");
  }
});

test("only the connected level opens connected tools, for reading and without the web", () => {
  const decide = (access, permission) =>
    permissionRulesForAccess(access, { connectedReadTools: ["glass_gmail_search"] }).findLast((rule) =>
      ["*", permission].includes(rule.permission)
    ).action;

  assert.equal(decide("read-connected", "glass_gmail_search"), "allow");
  assert.equal(decide("read-connected", "glass_gmail_send"), "deny");
  assert.equal(decide("read-connected", "webfetch"), "deny");
  assert.equal(decide("read-connected", "edit"), "deny");
  assert.equal(decide("read-only", "glass_gmail_search"), "deny");
  assert.equal(decide("edit-files", "glass_gmail_search"), "deny");
});

test("the memory files can't be edited at any level", () => {
  const protectedFiles = memoryFilesPattern("/Users/sid/Library/Glass/memory", "/Users/sid");
  assert.equal(protectedFiles, "*Library/Glass/memory/*");
  assert.equal(memoryFilesPattern("/data/Glass/memory", "/Users/sid"), "*data/Glass/memory/*");

  for (const access of accessLevels) {
    assert.deepEqual(permissionRulesForAccess(access, { protectedFiles }).at(-1), {
      permission: "edit",
      pattern: protectedFiles,
      action: "deny",
    });
  }
});

test("an automation uses memory only when that was chosen", async () => {
  const { scheduler } = await createHarness();
  await scheduler.save(input);
  await scheduler.save({ ...input, useMemory: true });
  assert.deepEqual(
    scheduler.list().map((automation) => automation.useMemory),
    [false, true]
  );
});

test("a due automation runs, records its result and is rescheduled", async () => {
  const { clock, finished, saved, scheduler } = await createHarness();
  await scheduler.save(input);
  await scheduler.tick();
  assert.equal(scheduler.list()[0].runs.length, 0);

  clock.time += HOUR;
  await scheduler.tick();
  await waitFor(() => finished.length === 1);

  const [automation] = saved.automations;
  assert.equal(automation.runs[0].status, "succeeded");
  assert.equal(automation.runs[0].trigger, "schedule");
  assert.equal(automation.runs[0].summary, "All quiet.");
  assert.equal(automation.nextRunAt, clock.time + 24 * HOUR);
  assert.ok(!JSON.stringify(saved).includes("secret"));
});

test("several missed runs are caught up once", async () => {
  const { clock, finished, scheduler } = await createHarness();
  await scheduler.save(input);

  clock.time += 50 * HOUR;
  await scheduler.tick();
  await waitFor(() => finished.length === 1);
  await scheduler.tick();

  const [automation] = scheduler.list();
  assert.equal(automation.runs.length, 1);
  assert.equal(automation.runs[0].trigger, "catch-up");
});

test("three failures in a row pause the schedule, and resuming starts a new count", async () => {
  const { finished, scheduler } = await createHarness({
    overrides: {
      execute: async () => {
        throw new Error("No API key");
      },
    },
  });
  const [{ id }] = await scheduler.save(input);

  for (let run = 1; run <= 3; run += 1) {
    await scheduler.runNow(id);
    await waitFor(() => finished.length === run);
  }

  assert.deepEqual(finished.map((result) => result.pausedAfterFailures), [false, false, true]);
  assert.equal(scheduler.list()[0].enabled, false);
  assert.equal(scheduler.list()[0].nextRunAt, null);
  assert.equal(scheduler.list()[0].runs[0].error, "No API key");

  await scheduler.setEnabled(id, true);
  await scheduler.runNow(id);
  await waitFor(() => finished.length === 4);
  assert.equal(scheduler.list()[0].enabled, true);
});

test("a run that exceeds the limit is stopped", async () => {
  const { finished, scheduler } = await createHarness({
    overrides: { execute: untilAborted, runLimitMs: 10 },
  });
  const [{ id }] = await scheduler.save(input);
  await scheduler.runNow(id);
  await waitFor(() => finished.length === 1);
  assert.equal(finished[0].run.status, "timed-out");
});

test("runs go one at a time, and a waiting or running one can be stopped", async () => {
  const { finished, scheduler } = await createHarness({
    overrides: { execute: untilAborted },
  });
  await scheduler.save(input);
  const [first, second] = await scheduler.save({ ...input, name: "Second" });
  await scheduler.runNow(first.id);
  await scheduler.runNow(second.id);
  await assert.rejects(scheduler.runNow(first.id), /already running/);

  const statuses = () => scheduler.list().map((automation) => automation.runs[0].status);
  assert.deepEqual(statuses(), ["running", "queued"]);

  await scheduler.stopRun(second.id);
  await scheduler.stopRun(first.id);
  await waitFor(() => finished.length === 1);
  assert.deepEqual(statuses(), ["stopped", "stopped"]);
});

test("a run cut off by closing Glass is marked interrupted", async () => {
  const { scheduler } = await createHarness({
    automations: [
      {
        ...input,
        id: "a",
        enabled: true,
        failuresInARow: 0,
        nextRunAt: MONDAY_8AM + HOUR,
        runs: [{ id: "r", status: "running", trigger: "schedule", sessionID: null }],
      },
    ],
  });
  assert.equal(scheduler.list()[0].runs[0].status, "interrupted");
});

test("the store round-trips and keeps a file it cannot read", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "glass-automations-"));
  onTestFinished(() => rm(directory, { recursive: true }));
  const filePath = path.join(directory, "automations.json");
  const store = createAutomationStore(filePath);

  assert.deepEqual(await store.load(), []);
  await Promise.all([store.save([{ id: "a" }]), store.save([{ id: "b" }])]);
  assert.deepEqual(await store.load(), [{ id: "b" }]);

  await writeFile(filePath, "{ broken");
  assert.deepEqual(await store.load(), []);
  assert.match((await readdir(directory))[0], /^automations\.json\.unreadable-/);
});

function fakeClient(overrides = {}) {
  const calls = { aborted: 0, replies: [] };
  const ok = (data) => async () => ({ data });
  const client = {
    permission: {
      list: ok([]),
      reply: async (reply) => {
        calls.replies.push(reply);
        return { data: true };
      },
    },
    session: {
      abort: async () => {
        calls.aborted += 1;
        return { data: true };
      },
      create: ok({ id: "main" }),
      get: async ({ sessionID }) => ({
        data: { id: sessionID, parentID: sessionID === "child" ? "main" : undefined },
      }),
      messages: ok([
        {
          info: { role: "assistant", time: { created: 1, completed: 2 } },
          parts: [{ type: "text", text: "Done." }],
        },
      ]),
      promptAsync: async () => ({}),
      status: ok({}),
      ...overrides.session,
    },
  };
  Object.assign(client.permission, overrides.permission);
  return { calls, client };
}

function runWith(client, options = {}) {
  return runAutomationSession({
    client,
    directory: "/tmp",
    formatError: (error) => error?.message ?? "Unknown error",
    model: { providerID: "p", modelID: "m" },
    onSession: () => {},
    permission: [],
    pollMs: 1,
    prompt: "Go",
    signal: new AbortController().signal,
    title: "Run",
    ...options,
  });
}

test("a session run waits until opencode is idle and returns the final text", async () => {
  let checks = 0;
  const { client } = fakeClient({
    session: {
      status: async () => {
        checks += 1;
        return { data: checks < 3 ? { main: { type: "busy" } } : {} };
      },
    },
  });
  assert.equal(await runWith(client), "Done.");
  assert.equal(checks, 3);
});

test("a session run sends the skill's instructions with the prompt", async () => {
  let sent;
  const { client } = fakeClient({
    session: {
      promptAsync: async (request) => {
        sent = request;
        return {};
      },
    },
  });
  const skillPart = { type: "text", synthetic: true, text: "Weekly update steps" };
  await runWith(client, { skillPart });
  assert.deepEqual(sent.parts, [{ type: "text", text: "Go" }, skillPart]);
});

test("a session run adds memory to its instructions only when given it", async () => {
  const sent = [];
  const { client } = fakeClient({
    session: {
      promptAsync: async (request) => {
        sent.push(request.system);
        return {};
      },
    },
  });
  await runWith(client);
  await runWith(client, { memoryPrompt: "Likes tea" });
  assert.match(sent[0], /nobody is watching it/);
  assert.equal(sent[1], `${sent[0]}\n\nLikes tea`);
});

test("a session run refuses its subagents' requests but leaves other chats alone", async () => {
  const { calls, client } = fakeClient({
    permission: {
      list: async () => ({
        data: [
          { id: "ours", sessionID: "child" },
          { id: "theirs", sessionID: "someone-else" },
        ],
      }),
    },
  });
  await runWith(client);
  assert.deepEqual(calls.replies.map((reply) => [reply.requestID, reply.reply]), [
    ["ours", "reject"],
  ]);
});

test("a session run reports model errors and stops the session when aborted", async () => {
  const failing = fakeClient({
    session: {
      messages: async () => ({
        data: [{ info: { role: "assistant", time: { created: 1 }, error: { message: "Bad key" } } }],
      }),
    },
  });
  await assert.rejects(runWith(failing.client), /Bad key/);

  const busy = fakeClient({
    session: { status: async () => ({ data: { main: { type: "busy" } } }) },
  });
  const controller = new AbortController();
  const run = runWith(busy.client, { signal: controller.signal });
  setTimeout(() => controller.abort(new Error("Stopped")), 10);
  await assert.rejects(run, /Stopped/);
  assert.equal(busy.calls.aborted, 1);
});
