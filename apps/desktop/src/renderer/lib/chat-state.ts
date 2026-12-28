import type {
  SidebarSession,
  StoredChatMessage,
  TextPart,
  ToolCallSummary,
  WorkspaceContext,
} from "@/types";

export type ChatMessage = StoredChatMessage & {
  pending?: boolean;
};

export type ChatView = {
  sessionID: string;
  workspacePath: string | null;
} | null;

export function formatRelativeTime(timestamp: number) {
  const diffMs = timestamp - Date.now();
  const diffMinutes = Math.round(diffMs / 60_000);

  if (Math.abs(diffMinutes) < 1) {
    return "now";
  }

  if (Math.abs(diffMinutes) < 60) {
    return `${Math.abs(diffMinutes)}m`;
  }

  const diffHours = Math.round(diffMinutes / 60);

  if (Math.abs(diffHours) < 24) {
    return `${Math.abs(diffHours)}h`;
  }

  const diffDays = Math.round(diffHours / 24);
  return `${Math.abs(diffDays)}d`;
}

export function findLastPendingAssistantIndex(messages: ChatMessage[]) {
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    if (messages[index]?.role === "assistant" && messages[index]?.pending) {
      return index;
    }
  }

  return -1;
}

function isEmptyAssistant(message: ChatMessage) {
  return !message.content && !message.reasoning && (!message.tools || message.tools.length === 0);
}

export function ensureAssistantMessage(
  messages: ChatMessage[],
  messageID: string,
  updater?: (message: ChatMessage) => Partial<ChatMessage>
): ChatMessage[] {
  const existingIndex = messages.findIndex((message) => message.id === messageID);

  if (existingIndex !== -1) {
    if (!updater) return messages;
    return messages.map((message, index) =>
      index === existingIndex
        ? { ...message, ...updater(message) }
        : message
    );
  }

  const pendingIndex = findLastPendingAssistantIndex(messages);

  if (pendingIndex !== -1 && isEmptyAssistant(messages[pendingIndex])) {
    return messages.map((message, index) =>
      index === pendingIndex
        ? {
            ...message,
            id: messageID,
            ...(updater ? updater(message) : {}),
          }
        : message
    );
  }

  const base: ChatMessage = { id: messageID, role: "assistant", content: "", pending: true };

  if (pendingIndex !== -1) {
    return [
      ...messages.map((message, index) =>
        index === pendingIndex ? { ...message, pending: false } : message
      ),
      { ...base, ...(updater ? updater(base) : {}) },
    ];
  }

  return [
    ...messages,
    { ...base, ...(updater ? updater(base) : {}) },
  ];
}

export function sortSessions(sessions: SidebarSession[]) {
  return [...sessions].sort((a, b) => b.updatedAt - a.updatedAt);
}

export function groupSessionsByWorkspace(
  sessions: SidebarSession[],
  workspaceContext: WorkspaceContext
) {
  const groups = new Map<
    string,
    {
      key: string;
      title: string;
      workspacePath: string | null;
      sessions: SidebarSession[];
    }
  >();

  for (const session of sessions) {
    const key = session.workspacePath ?? "local";

    if (!groups.has(key)) {
      groups.set(key, {
        key,
        title: session.workspacePath ? session.workspaceName : "Chats",
        workspacePath: session.workspacePath,
        sessions: [],
      });
    }

    groups.get(key)?.sessions.push(session);
  }

  for (const workspace of workspaceContext.recentWorkspaces) {
    if (!groups.has(workspace.path)) {
      groups.set(workspace.path, {
        key: workspace.path,
        title: workspace.name,
        workspacePath: workspace.path,
        sessions: [],
      });
    }
  }

  if (workspaceContext.hasWorkspace && workspaceContext.path) {
    const key = workspaceContext.path;

    if (!groups.has(key)) {
      groups.set(key, {
        key,
        title: workspaceContext.name,
        workspacePath: workspaceContext.path,
        sessions: [],
      });
    }
  }

  if (!workspaceContext.hasWorkspace && !groups.has("local")) {
    groups.set("local", {
      key: "local",
      title: "Chats",
      workspacePath: null,
      sessions: [],
    });
  }

  return [...groups.values()]
    .map((group) => ({
      ...group,
      sessions: sortSessions(group.sessions),
    }))
    .sort((a, b) => {
      if (workspaceContext.path && a.workspacePath === workspaceContext.path) {
        return -1;
      }

      if (workspaceContext.path && b.workspacePath === workspaceContext.path) {
        return 1;
      }

      if (a.workspacePath === null) {
        return 1;
      }

      if (b.workspacePath === null) {
        return -1;
      }

      return a.title.localeCompare(b.title);
    });
}

export function sameChatView(left: ChatView, right: ChatView) {
  return (
    left?.sessionID === right?.sessionID &&
    left?.workspacePath === right?.workspacePath
  );
}

export function upsertTool(tools: ToolCallSummary[] | undefined, nextTool: ToolCallSummary) {
  const currentTools = tools ?? [];
  const existingIndex = currentTools.findIndex((tool) => tool.id === nextTool.id);

  if (existingIndex === -1) {
    return [...currentTools, nextTool];
  }

  return currentTools.map((tool, index) =>
    index === existingIndex ? { ...tool, ...nextTool } : tool
  );
}

function withTextPart(message: ChatMessage, partID: string, part: TextPart): Partial<ChatMessage> {
  const textParts = { ...message.textParts, [partID]: part };
  const join = (type: TextPart["type"], separator: string) =>
    Object.values(textParts)
      .filter((entry) => entry.type === type && entry.text)
      .map((entry) => entry.text)
      .join(separator);

  return part.type === "text"
    ? { textParts, content: join("text", "\n") }
    : { textParts, reasoning: join("reasoning", "\n\n") || undefined };
}

/** Applies the full text of one part. */
export function setTextPart(partID: string, part: TextPart) {
  return (message: ChatMessage) => withTextPart(message, partID, part);
}

/** Adds newly streamed text to a part that has already been announced. */
export function appendTextDelta(
  messages: ChatMessage[],
  { messageID, partID, delta }: { messageID: string; partID: string; delta: string }
): ChatMessage[] {
  return messages.map((message) => {
    const part = message.id === messageID ? message.textParts?.[partID] : undefined;

    return part
      ? { ...message, ...withTextPart(message, partID, { ...part, text: part.text + delta }) }
      : message;
  });
}

/** What to show when a reply ends early. Text that was already written stays. */
export function endedReplyText(
  written: string,
  { error, stopped }: { error: string; stopped?: boolean }
) {
  if (stopped) return written || "Stopped.";
  return [written, `I could not get a response: ${error}`].filter(Boolean).join("\n\n");
}

/** Prepares saved messages for display. A chat that is still running keeps its last reply open. */
export function openMessages(messages: StoredChatMessage[], running: boolean): ChatMessage[] {
  const opened: ChatMessage[] = messages.map((message) => ({ ...message, pending: false }));

  if (!running) {
    return opened;
  }

  const last = opened.at(-1);
  return last?.role === "assistant"
    ? [...opened.slice(0, -1), { ...last, pending: true }]
    : [...opened, { id: "pending", role: "assistant", content: "", pending: true }];
}
