export function normalizeEventPayload(payload) {
  if (!payload) {
    return null;
  }

  if (payload.type === "sync") {
    switch (payload.name) {
      case "session.created.1":
      case "session.updated.1":
      case "session.deleted.1":
        return {
          type: payload.name.replace(".1", ""),
          sessionID: payload.data.sessionID,
          info: payload.data.info,
        };
      case "message.updated.1":
        return {
          type: "message.updated",
          sessionID: payload.data.sessionID,
          info: payload.data.info,
        };
      case "message.part.updated.1":
        return {
          type: "message.part.updated",
          sessionID: payload.data.sessionID,
          part: payload.data.part,
        };
      case "message.removed.1":
        return {
          type: "message.removed",
          sessionID: payload.data.sessionID,
          messageID: payload.data.messageID,
        };
      case "message.part.removed.1":
        return {
          type: "message.part.removed",
          sessionID: payload.data.sessionID,
          messageID: payload.data.messageID,
          partID: payload.data.partID,
        };
      case "permission.asked.1":
        return {
          type: "permission.asked",
          sessionID: payload.data.sessionID,
          request: payload.data,
        };
      case "permission.replied.1":
        return {
          type: "permission.replied",
          sessionID: payload.data.sessionID,
          requestID: payload.data.requestID,
          reply: payload.data.reply,
        };
      case "question.asked.1":
        return {
          type: "question.asked",
          sessionID: payload.data.sessionID,
          request: payload.data,
        };
      case "question.replied.1":
      case "question.rejected.1":
        return {
          type: payload.name.replace(".1", ""),
          sessionID: payload.data.sessionID,
          requestID: payload.data.requestID,
        };
      default:
        return null;
    }
  }

  switch (payload.type) {
    case "session.created":
    case "session.updated":
    case "session.deleted":
      return {
        type: payload.type,
        sessionID: payload.properties.sessionID,
        info: payload.properties.info,
      };
    case "message.updated":
      return {
        type: "message.updated",
        sessionID: payload.properties.sessionID,
        info: payload.properties.info,
      };
    case "message.part.updated":
      return {
        type: "message.part.updated",
        sessionID: payload.properties.sessionID,
        part: payload.properties.part,
      };
    case "message.part.delta":
      return {
        type: "message.part.delta",
        sessionID: payload.properties.sessionID,
        messageID: payload.properties.messageID,
        partID: payload.properties.partID,
        field: payload.properties.field,
        delta: payload.properties.delta,
      };
    case "session.error":
      return {
        type: "session.error",
        sessionID: payload.properties.sessionID ?? null,
        error: formatError(payload.properties.error),
        // The person, or the spending limit, ended this reply on purpose.
        stopped: payload.properties.error?.name === "MessageAbortedError",
      };
    case "session.idle":
      return {
        type: "session.idle",
        sessionID: payload.properties.sessionID,
      };
    case "permission.asked":
      return {
        type: "permission.asked",
        sessionID: payload.properties.sessionID,
        request: payload.properties,
      };
    case "permission.replied":
      return {
        type: "permission.replied",
        sessionID: payload.properties.sessionID,
        requestID: payload.properties.requestID,
        reply: payload.properties.reply,
      };
    case "question.asked":
      return {
        type: "question.asked",
        sessionID: payload.properties.sessionID,
        request: payload.properties,
      };
    case "question.replied":
    case "question.rejected":
      return {
        type: payload.type,
        sessionID: payload.properties.sessionID,
        requestID: payload.properties.requestID,
      };
    default:
      return null;
  }
}

export function unwrap(result, label) {
  if (result.error) {
    throw new Error(`${label} failed: ${formatError(result.error)}`);
  }

  if (!result.data) {
    throw new Error(`${label} failed: opencode returned an empty response.`);
  }

  return result.data;
}

export function formatError(error) {
  if (!error) {
    return "Unknown error";
  }

  if (error instanceof Error) {
    return error.message;
  }

  if (typeof error === "string") {
    return error;
  }

  if (typeof error === "object") {
    return String(
      error.data?.message ??
        error.message ??
        error.name ??
        error.data?.error ??
        JSON.stringify(error)
    );
  }

  return String(error);
}

export function splitModelSelection(settings = {}) {
  const provider = settings.provider ?? "anthropic";
  const rawModel = String(settings.model ?? "").trim();

  if (!rawModel) {
    throw new Error("Choose a model in Settings before sending a prompt.");
  }

  if (provider === "openrouter") {
    return {
      providerID: "openrouter",
      modelID: rawModel.startsWith("openrouter/")
        ? rawModel.slice("openrouter/".length)
        : rawModel,
    };
  }

  return {
    providerID: provider,
    modelID: rawModel.startsWith(`${provider}/`)
      ? rawModel.slice(provider.length + 1)
      : rawModel,
  };
}

export function titleFromPrompt(text) {
  return text.replace(/\s+/g, " ").trim().slice(0, 80) || "Glass chat";
}

function assistantTextFromParts(parts = []) {
  const text = parts
    .filter(
      (part) =>
        part.type === "text" &&
        typeof part.text === "string" &&
        !part.ignored &&
        !part.synthetic
    )
    .map((part) => part.text)
    .join("\n")
    .trim();

  return text;
}

function reasoningTextFromParts(parts = []) {
  return parts
    .filter(
      (part) =>
        part.type === "reasoning" &&
        typeof part.text === "string" &&
        !part.ignored
    )
    .map((part) => part.text)
    .join("\n\n")
    .trim();
}

function safeStringify(value) {
  if (value === undefined) {
    return undefined;
  }

  if (typeof value === "string") {
    return value;
  }

  try {
    return JSON.stringify(value, null, 2);
  } catch {
    return String(value);
  }
}

function toolSummariesFromParts(parts = []) {
  const toolParts = parts.filter((part) => part.type === "tool");
  const latestById = new Map();

  for (const part of toolParts) {
    const key = part.callID || part.id;

    latestById.set(key, {
      id: key,
      name: part.tool,
      title: part.state?.title,
      state: part.state?.status ?? "pending",
      input: safeStringify(part.state?.input),
      output: safeStringify(part.state?.output),
      error: part.state?.error,
    });
  }

  return [...latestById.values()];
}

function attachmentsFromParts(parts = []) {
  return parts
    .filter((part) => part.type === "file" && typeof part.url === "string")
    .map((part) => ({
      filename: part.filename,
      mediaType: part.mime ?? "application/octet-stream",
      url: part.url,
    }));
}

export function safePromptAttachments(attachments = []) {
  return attachments
    .filter(
      (attachment) =>
        attachment &&
        typeof attachment.url === "string" &&
        attachment.url.trim() &&
        typeof attachment.mediaType === "string" &&
        attachment.mediaType.trim()
    )
    .map((attachment) => ({
      filename:
        typeof attachment.filename === "string" && attachment.filename.trim()
          ? attachment.filename.trim()
          : undefined,
      mediaType: attachment.mediaType.trim(),
      url: attachment.url.trim(),
    }));
}

export function promptParts(text, attachments = []) {
  const parts = [];

  if (text) {
    parts.push({
      type: "text",
      text,
    });
  }

  for (const attachment of attachments) {
    parts.push({
      type: "file",
      mime: attachment.mediaType,
      filename: attachment.filename,
      url: attachment.url,
    });
  }

  return parts;
}

export function messageSummary(message) {
  const content = assistantTextFromParts(message.parts);
  const reasoning = reasoningTextFromParts(message.parts);
  const tools = toolSummariesFromParts(message.parts);
  const attachments = attachmentsFromParts(message.parts);

  if (!content && !reasoning && tools.length === 0 && attachments.length === 0) {
    return null;
  }

  if (message.info.role === "assistant" && message.info.summary) {
    return null;
  }

  return {
    id: message.info.id,
    role: message.info.role,
    content,
    attachments,
    reasoning: reasoning || undefined,
    tools,
  };
}

/**
 * Summarizes a reply that is still being written. opencode saves a part's text only
 * when the part is finished, so `liveText` holds what has streamed in so far.
 */
export function runningMessageSummary(message, liveText = new Map()) {
  const parts = message.parts.map((part) =>
    liveText.has(part.id) && !part.text ? { ...part, text: liveText.get(part.id) } : part
  );
  const summary = messageSummary({ ...message, parts });

  return {
    ...(summary ?? { id: message.info.id, role: message.info.role, content: "" }),
    textParts: Object.fromEntries(
      parts
        .filter((part) => (part.type === "text" || part.type === "reasoning") && !part.ignored)
        .map((part) => [part.id, { type: part.type, text: part.text ?? "" }])
    ),
  };
}

/**
 * Adds what a tool would be called with to each permission request, because
 * opencode's request only names the tool. Works for chats that aren't open too.
 */
export function createToolInputTracker() {
  const inputs = new Map();

  return (event) => {
    if (event.type === "message.part.updated" && event.part?.type === "tool") {
      const { callID, state } = event.part;
      if (!inputs.has(event.sessionID)) inputs.set(event.sessionID, new Map());
      const session = inputs.get(event.sessionID);
      if (state?.status === "completed" || state?.status === "error") session.delete(callID);
      else session.set(callID, state?.input);
      return event;
    }

    if (event.type === "session.idle" || event.type === "session.deleted") {
      inputs.delete(event.sessionID);
      return event;
    }

    if (event.type !== "permission.asked") return event;
    const input = inputs.get(event.sessionID)?.get(event.request?.tool?.callID);
    if (!input || Object.keys(input).length === 0) return event;
    return { ...event, request: { ...event.request, toolInput: safeStringify(input) } };
  };
}
