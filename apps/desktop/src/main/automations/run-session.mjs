import { permissionRulesForAccess } from "./permissions.mjs";

const UNATTENDED_NOTE = [
  "This is a scheduled run started by Glass, and nobody is watching it.",
  "Do not ask questions or wait for approval. If something you need is blocked or missing, finish what you can and say what was blocked.",
  "End with a short summary that opens with the most important result.",
].join(" ");

function textOf(parts = []) {
  return parts
    .filter((part) => part.type === "text" && !part.ignored && typeof part.text === "string")
    .map((part) => part.text)
    .join("\n")
    .trim();
}

function sleep(ms, signal) {
  return new Promise((resolve) => {
    if (signal.aborted) {
      resolve();
      return;
    }

    const finish = () => {
      clearTimeout(timer);
      signal.removeEventListener("abort", finish);
      resolve();
    };
    const timer = setTimeout(finish, ms);
    signal.addEventListener("abort", finish);
  });
}

/**
 * Runs one automation in a new opencode session and resolves with its final
 * text. Polls instead of using the event stream, which can drop and reconnect
 * during a long run.
 */
export async function runAutomationSession({
  access,
  client,
  directory,
  formatError,
  model,
  onSession,
  pollMs = 2000,
  prompt,
  signal,
  skillPart = null,
  startTimeoutMs = 60_000,
  title,
}) {
  const unwrap = (result, label) => {
    if (result.error || result.data === undefined) {
      throw new Error(`${label} failed: ${formatError(result.error)}`);
    }
    return result.data;
  };

  signal.throwIfAborted();

  const session = unwrap(
    await client.session.create({
      directory,
      permission: permissionRulesForAccess(access),
      title,
    }),
    "Creating the chat"
  );
  onSession(session.id);

  const stopSession = () =>
    client.session.abort({ sessionID: session.id, directory }).catch(() => {});

  try {
    signal.throwIfAborted();

    const sent = await client.session.promptAsync({
      sessionID: session.id,
      directory,
      agent: "build",
      model,
      system: UNATTENDED_NOTE,
      parts: [{ type: "text", text: prompt }, ...(skillPart ? [skillPart] : [])],
    });

    if (sent.error) {
      throw new Error(`Sending the prompt failed: ${formatError(sent.error)}`);
    }

    const sentAt = Date.now();

    while (true) {
      await sleep(pollMs, signal);
      signal.throwIfAborted();

      await rejectPendingPermissions(client, directory, session.id);

      const statuses = unwrap(
        await client.session.status({ directory }),
        "Checking the run"
      );
      const status = statuses[session.id]?.type ?? "idle";

      if (status !== "idle") {
        continue;
      }

      const messages = unwrap(
        await client.session.messages({ sessionID: session.id, directory, limit: 20 }),
        "Reading the result"
      );
      const last = messages
        .filter((message) => message.info.role === "assistant")
        .sort((a, b) => a.info.time.created - b.info.time.created)
        .at(-1);

      if (last?.info.error) {
        throw new Error(formatError(last.info.error));
      }

      if (last?.info.time.completed) {
        return textOf(last.parts);
      }

      if (Date.now() - sentAt > startTimeoutMs) {
        throw new Error("The model never answered. Check the model and API key in Settings.");
      }
    }
  } catch (error) {
    await stopSession();
    throw error;
  }
}

/**
 * Subagents get their own session, whose built-in rules can still ask. Refuse
 * those requests, since an unanswered one would hold the run until it times out.
 */
async function rejectPendingPermissions(client, directory, sessionID) {
  const pending = (await client.permission.list({ directory })).data ?? [];

  for (const request of pending) {
    if (await isWithinSession(client, directory, request.sessionID, sessionID)) {
      await client.permission.reply({
        requestID: request.id,
        directory,
        reply: "reject",
        message: "Scheduled runs cannot ask for approval.",
      });
    }
  }
}

async function isWithinSession(client, directory, candidateID, sessionID) {
  let currentID = candidateID;

  while (currentID) {
    if (currentID === sessionID) {
      return true;
    }
    currentID = (await client.session.get({ sessionID: currentID, directory })).data?.parentID;
  }

  return false;
}
