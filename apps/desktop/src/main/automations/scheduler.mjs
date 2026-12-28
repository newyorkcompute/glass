import { randomUUID } from "node:crypto";
import { accessLevels } from "./permissions.mjs";
import { nextRunAfter, normalizeSchedule } from "./schedule.mjs";

const MAX_HISTORY = 20;
const MAX_CONSECUTIVE_FAILURES = 3;
const RUN_LIMIT_MS = 30 * 60 * 1000;
const TICK_MS = 15_000;
const LATE_AFTER_MS = 2 * 60 * 1000;
const SUMMARY_LENGTH = 400;

class RunEnded extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function requiredText(value, message) {
  const text = typeof value === "string" ? value.trim() : "";

  if (!text) {
    throw new Error(message);
  }

  return text;
}

function normalizeInput(input = {}) {
  if (!accessLevels.includes(input.access)) {
    throw new Error("Choose what this automation may do.");
  }

  return {
    name: requiredText(input.name, "Give the automation a name."),
    prompt: requiredText(input.prompt, "Write what the automation should do."),
    schedule: normalizeSchedule(input.schedule),
    access: input.access,
    workspacePath: input.workspacePath || null,
    skillPath: input.skillPath || null,
    // Off for automations saved before this choice existed, until the person turns it on.
    useMemory: input.useMemory === true,
    // Never keep an API key here. It is read from the keychain at run time.
    model: {
      provider: requiredText(input.model?.provider, "Choose a model."),
      model: requiredText(input.model?.model, "Choose a model."),
      baseUrl: String(input.model?.baseUrl ?? ""),
    },
  };
}

/**
 * Owns the automations: decides when each is due, runs them one at a time, and
 * records what happened. `execute({ automation, run, signal, onSession })`
 * does the work and resolves with the final text.
 */
export function createAutomationScheduler({
  execute,
  now = Date.now,
  onChange = () => {},
  onError = () => {},
  onFinished = () => {},
  runLimitMs = RUN_LIMIT_MS,
  store,
}) {
  let automations = [];
  let timer;
  let active = null;
  const queue = [];

  function list() {
    return structuredClone(automations);
  }

  async function commit() {
    onChange(list());
    await store.save(automations);
  }

  function find(id) {
    const automation = automations.find((candidate) => candidate.id === id);

    if (!automation) {
      throw new Error("That automation no longer exists.");
    }

    return automation;
  }

  async function start() {
    automations = await store.load();

    for (const automation of automations) {
      for (const run of automation.runs) {
        if (run.status === "queued" || run.status === "running") {
          run.status = "interrupted";
          run.error = "Glass closed before this run finished.";
          run.finishedAt = now();
        }
      }
    }

    await commit();
    timer = setInterval(() => {
      tick().catch(onError);
    }, TICK_MS);
    await tick();
  }

  function stop() {
    clearInterval(timer);
    queue.length = 0;
    active?.controller.abort(new RunEnded("interrupted", "Glass closed before this run finished."));
  }

  // Compares clock times rather than using one long timer, so runs missed while
  // the computer slept or Glass was closed are noticed. Each automation catches
  // up once, however many runs it missed.
  async function tick() {
    const time = now();
    const due = automations.filter(
      (automation) => automation.enabled && automation.nextRunAt <= time
    );

    if (due.length === 0) {
      return;
    }

    for (const automation of due) {
      const trigger = time - automation.nextRunAt > LATE_AFTER_MS ? "catch-up" : "schedule";
      automation.nextRunAt = nextRunAfter(automation.schedule, time);
      enqueue(automation, trigger);
    }

    // Saved before anything starts, so a crash cannot repeat the same run.
    await commit();
    void drain();
  }

  function isBusy(automation) {
    return automation.runs.some((run) => run.status === "queued" || run.status === "running");
  }

  function enqueue(automation, trigger) {
    if (isBusy(automation)) {
      return false;
    }

    const run = {
      id: randomUUID(),
      trigger,
      status: "queued",
      queuedAt: now(),
      startedAt: null,
      finishedAt: null,
      sessionID: null,
      summary: null,
      error: null,
    };
    automation.runs = [run, ...automation.runs].slice(0, MAX_HISTORY);
    queue.push({ automationID: automation.id, runID: run.id });
    return true;
  }

  async function drain() {
    if (active) {
      return;
    }

    const next = queue.shift();

    if (!next) {
      return;
    }

    const automation = automations.find((candidate) => candidate.id === next.automationID);
    const run = automation?.runs.find((candidate) => candidate.id === next.runID);

    if (run?.status === "queued") {
      const controller = new AbortController();
      active = { automationID: automation.id, controller, run };

      try {
        await perform(automation, run, controller);
      } catch (error) {
        onError(error);
      } finally {
        active = null;
      }
    }

    void drain();
  }

  async function perform(automation, run, controller) {
    const limit = setTimeout(() => {
      controller.abort(
        new RunEnded("timed-out", `Stopped after ${Math.round(runLimitMs / 60_000)} minutes.`)
      );
    }, runLimitMs);

    run.status = "running";
    run.startedAt = now();

    try {
      await commit();
      const text = await execute({
        automation: structuredClone(automation),
        run: structuredClone(run),
        signal: controller.signal,
        onSession: (sessionID) => {
          run.sessionID = sessionID;
          commit().catch(onError);
        },
      });
      run.status = "succeeded";
      run.summary = text.slice(0, SUMMARY_LENGTH) || null;
    } catch (error) {
      // A stop or time limit wins over whatever error it caused on the way out.
      const reason = controller.signal.aborted ? controller.signal.reason : error;
      run.status = reason instanceof RunEnded ? reason.status : "failed";
      run.error = reason.message;
    } finally {
      clearTimeout(limit);
      run.finishedAt = now();
    }

    if (run.status === "succeeded") {
      automation.failuresInARow = 0;
    } else if (run.status === "failed" || run.status === "timed-out") {
      automation.failuresInARow += 1;
    }

    const pausedAfterFailures =
      automation.enabled && automation.failuresInARow >= MAX_CONSECUTIVE_FAILURES;

    if (pausedAfterFailures) {
      automation.enabled = false;
      automation.nextRunAt = null;
    }

    await commit();

    if (automations.includes(automation) && run.status !== "interrupted") {
      onFinished({
        automation: structuredClone(automation),
        run: structuredClone(run),
        pausedAfterFailures,
      });
    }
  }

  async function save(input) {
    const values = normalizeInput(input);

    if (input.id) {
      const automation = find(input.id);
      Object.assign(automation, values, { failuresInARow: 0 });
      automation.nextRunAt = automation.enabled ? nextRunAfter(values.schedule, now()) : null;
    } else {
      automations.push({
        id: randomUUID(),
        ...values,
        enabled: true,
        failuresInARow: 0,
        createdAt: now(),
        nextRunAt: nextRunAfter(values.schedule, now()),
        runs: [],
      });
    }

    await commit();
    return list();
  }

  async function setEnabled(id, enabled) {
    const automation = find(id);
    automation.enabled = Boolean(enabled);
    automation.failuresInARow = 0;
    automation.nextRunAt = automation.enabled ? nextRunAfter(automation.schedule, now()) : null;
    await commit();
    return list();
  }

  async function remove(id) {
    find(id);
    endRun(id);
    automations = automations.filter((automation) => automation.id !== id);
    await commit();
    return list();
  }

  async function runNow(id) {
    if (!enqueue(find(id), "manual")) {
      throw new Error("This automation is already running.");
    }

    await commit();
    void drain();
    return list();
  }

  function endRun(id) {
    if (active?.automationID === id) {
      active.controller.abort(new RunEnded("stopped", "You stopped this run."));
      return;
    }

    const run = find(id).runs.find((candidate) => candidate.status === "queued");

    if (run) {
      run.status = "stopped";
      run.error = "You stopped this run.";
      run.finishedAt = now();
    }
  }

  async function stopRun(id) {
    endRun(id);
    await commit();
    return list();
  }

  return {
    list,
    remove,
    runNow,
    save,
    setEnabled,
    start,
    stop,
    stopRun,
    tick,
  };
}
