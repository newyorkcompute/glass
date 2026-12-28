import { appendFile, mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

import { unwrap } from "./opencode-data.mjs";
import { monthStart, parseLimit, summarizeMonth, totals, usageRecord } from "./spending-data.mjs";

async function readOrNull(filePath) {
  try {
    return await readFile(filePath, "utf-8");
  } catch (error) {
    if (error.code === "ENOENT") return null;
    throw error;
  }
}

/**
 * Counts what model replies cost and holds the monthly limit.
 *
 * Usage is kept here, not read back from opencode, so deleting a chat does not
 * erase what it cost. Only amounts are stored, never what a chat said.
 */
export function createSpending({ folder, homeFolder, now = Date.now, onChange, onLimitReached }) {
  const usagePath = path.join(folder, "usage.jsonl");
  const settingsPath = path.join(folder, "settings.json");
  const records = new Map();
  let limit = null;
  let since = null;
  let queue = Promise.resolve();

  const ready = (async () => {
    await mkdir(folder, { recursive: true });

    for (const line of (await readOrNull(usagePath))?.split("\n") ?? []) {
      if (!line) continue;
      try {
        const record = JSON.parse(line);
        records.set(record.id, record);
      } catch {
        // A line cut short by a crash. The rest of the file is still good.
      }
    }

    const settings = JSON.parse((await readOrNull(settingsPath)) ?? "{}");
    limit = settings.limit ?? null;
    since = settings.since ?? now();
    if (!settings.since) await saveSettings();
  })();
  // Reported by the first call that needs it.
  ready.catch(() => {});

  function saveSettings() {
    return writeFile(settingsPath, JSON.stringify({ limit, since }, null, 2), { mode: 0o600 });
  }

  function overLimit() {
    return limit !== null && summarizeMonth([...records.values()], now()).cost >= limit;
  }

  async function summary() {
    await ready;
    const month = summarizeMonth([...records.values()], now());
    const label = ({ name }) => (name === homeFolder ? "Chats" : path.basename(name));

    return {
      limit,
      since,
      month: { ...month, folders: month.folders.map((group) => ({ ...group, label: label(group) })) },
    };
  }

  /** Called with every message update. Replies are counted once they finish. */
  function record(info, directory) {
    const next = usageRecord(info, directory);
    if (!next) return queue;

    queue = queue
      .then(async () => {
        await ready;
        const previous = records.get(next.id);
        if (previous?.cost === next.cost && previous.tokens === next.tokens) return;

        records.set(next.id, next);
        // A line break first, so a line cut short by a crash can't swallow this one.
        await appendFile(usagePath, `\n${JSON.stringify(next)}`, { mode: 0o600 });
        onChange(await summary());
        if (next.cost > 0 && next.at >= monthStart(now()) && overLimit()) {
          onLimitReached({ sessionID: next.sessionID, directory });
        }
      });
    const result = queue;
    queue = queue.catch(() => {});
    return result;
  }

  async function setLimit(value) {
    await ready;
    limit = parseLimit(value);
    await saveSettings();
    const next = await summary();
    onChange(next);
    return next;
  }

  /** Throws when the month's limit is used up. Free models are always allowed. */
  async function requireWithinLimit({ free = false } = {}) {
    await ready;
    await queue;
    if (!free && overLimit()) {
      throw new Error(
        `You've reached your monthly limit of $${limit.toFixed(2)}. Raise it in Spending to keep going.`
      );
    }
  }

  /** What one chat cost, including the helpers it started and chats from before counting began. */
  async function chat(client, sessionID, directory) {
    await ready;
    const found = new Map();
    const pending = [sessionID];

    while (pending.length > 0) {
      const id = pending.pop();
      const [messages, children] = await Promise.all([
        client.session.messages({ sessionID: id, directory }),
        client.session.children({ sessionID: id, directory }),
      ]);

      for (const usage of records.values()) {
        if (usage.sessionID === id) found.set(usage.id, usage);
      }
      for (const message of unwrap(messages, "Loading messages")) {
        const usage = usageRecord(message.info, directory);
        if (usage) found.set(usage.id, usage);
      }
      pending.push(...unwrap(children, "Loading helpers").map((child) => child.id));
    }

    return totals(found.values());
  }

  return { chat, record, requireWithinLimit, setLimit, summary };
}
