import {
  ArrowUp,
  Bot,
  CalendarDays,
  ChevronDown,
  Cloud,
  Folder,
  GitBranch,
  KeyRound,
  Mail,
  MessageSquare,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Pencil,
  Plug,
  Plus,
  Search,
  Settings,
  Sun,
  Workflow,
  Zap,
} from "lucide-react";
import type { CSSProperties } from "react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import {
  Conversation,
  ConversationContent,
  ConversationScrollButton,
} from "../components/ai-elements/conversation";
import {
  Message,
  MessageContent,
  MessageResponse,
} from "../components/ai-elements/message";
import type { PromptInputMessage } from "../components/ai-elements/prompt-input";
import {
  PromptInput,
  PromptInputButton,
  PromptInputFooter,
  PromptInputSelect,
  PromptInputSelectContent,
  PromptInputSelectItem,
  PromptInputSelectTrigger,
  PromptInputSubmit,
  PromptInputTextarea,
  PromptInputTools,
} from "../components/ai-elements/prompt-input";
import {
  Reasoning,
  ReasoningContent,
  ReasoningTrigger,
} from "../components/ai-elements/reasoning";
import {
  Tool,
  ToolContent,
  ToolHeader,
  ToolInput,
  ToolOutput,
} from "../components/ai-elements/tool";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { TooltipProvider } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import type {
  ChatSettings,
  OpencodeEvent,
  RuntimeLog,
  RuntimeStatus,
  SidebarSession,
  StoredChatMessage,
  ToolCallSummary,
} from "@/types";

type ChatMessage = StoredChatMessage & {
  pending?: boolean;
};

type ModelProvider = "anthropic" | "openai" | "openrouter" | "custom";
type ModelOption = {
  label: string;
  value: string;
};

const windowDragStyle = { WebkitAppRegion: "drag" } as CSSProperties;
const windowNoDragStyle = { WebkitAppRegion: "no-drag" } as CSSProperties;

const primaryNavItems = [
  { icon: Pencil, label: "New chat" },
  { icon: Search, label: "Search" },
  { icon: Plug, label: "Plugins" },
  { icon: Workflow, label: "Automations" },
] as const;

const providerDefaults: Record<
  ModelProvider,
  { label: string; model: string; baseUrl: string; keyPlaceholder: string }
> = {
  anthropic: {
    label: "Anthropic",
    model: "anthropic/claude-sonnet-4-5",
    baseUrl: "",
    keyPlaceholder: "sk-ant-...",
  },
  openai: {
    label: "OpenAI",
    model: "openai/gpt-5.4",
    baseUrl: "",
    keyPlaceholder: "sk-...",
  },
  openrouter: {
    label: "OpenRouter",
    model: "anthropic/claude-sonnet-4.5",
    baseUrl: "https://openrouter.ai/api/v1",
    keyPlaceholder: "sk-or-...",
  },
  custom: {
    label: "Custom endpoint",
    model: "provider/model-name",
    baseUrl: "https://api.example.com/v1",
    keyPlaceholder: "API key",
  },
};

const providerModelOptions: Record<ModelProvider, ModelOption[]> = {
  anthropic: [
    { label: "Claude Sonnet 4.5", value: "anthropic/claude-sonnet-4-5" },
    { label: "Claude Opus 4.1", value: "anthropic/claude-opus-4-1" },
  ],
  openai: [
    { label: "GPT-5.4", value: "openai/gpt-5.4" },
    { label: "GPT-5.4 Mini", value: "openai/gpt-5.4-mini" },
    { label: "GPT-4.1", value: "openai/gpt-4.1" },
  ],
  openrouter: [
    { label: "Claude Sonnet 4.5", value: "anthropic/claude-sonnet-4.5" },
    { label: "GPT-5.4", value: "openai/gpt-5.4" },
    { label: "Gemini 2.5 Pro", value: "google/gemini-2.5-pro" },
  ],
  custom: [],
};

const integrations = [
  {
    icon: MessageSquare,
    title: "Connect messaging",
    description: "Get context from recent team discussions",
  },
  {
    icon: Mail,
    title: "Connect email",
    description: "Summarize stakeholder asks from email",
  },
  {
    icon: Cloud,
    title: "Connect files",
    description: "Review results, research, and plans",
  },
  {
    icon: CalendarDays,
    title: "Connect calendar",
    description: "Prep for upcoming meetings",
  },
];

function getErrorMessage(error: unknown) {
  if (error instanceof Error) {
    return error.message;
  }

  if (typeof error === "string") {
    return error;
  }

  return "Something went wrong while talking to opencode.";
}

function stringifyForDisplay(value: unknown) {
  if (value === undefined || value === null) {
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

function formatRelativeTime(timestamp: number) {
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

function findLastPendingAssistantIndex(messages: ChatMessage[]) {
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    if (messages[index]?.role === "assistant" && messages[index]?.pending) {
      return index;
    }
  }

  return -1;
}

function replacePendingAssistant(
  messages: ChatMessage[],
  messageID: string,
  updater: (content: string) => string
): ChatMessage[] {
  const existingIndex = messages.findIndex((message) => message.id === messageID);

  if (existingIndex !== -1) {
    return messages.map((message, index) =>
      index === existingIndex
        ? {
            ...message,
            pending: false,
            content: updater(message.pending ? "" : message.content),
          }
        : message
    );
  }

  const pendingIndex = findLastPendingAssistantIndex(messages);

  if (pendingIndex !== -1) {
    return messages.map((message, index) =>
      index === pendingIndex
        ? {
            id: messageID,
            role: "assistant" as const,
            pending: false,
            content: updater(""),
          }
        : message
    );
  }

  return [
    ...messages,
    {
      id: messageID,
      role: "assistant" as const,
      content: updater(""),
      pending: false,
    },
  ];
}

function sortSessions(sessions: SidebarSession[]) {
  return [...sessions].sort((a, b) => b.updatedAt - a.updatedAt);
}

function upsertMessage(
  messages: ChatMessage[],
  messageID: string,
  updater: (message: ChatMessage) => ChatMessage
): ChatMessage[] {
  const existingIndex = messages.findIndex((message) => message.id === messageID);

  if (existingIndex === -1) {
    const pendingIndex = findLastPendingAssistantIndex(messages);

    if (pendingIndex === -1) {
      return messages;
    }

    return messages.map((message, index) =>
      index === pendingIndex ? updater({ ...message, id: messageID }) : message
    );
  }

  return messages.map((message, index) =>
    index === existingIndex ? updater(message) : message
  );
}

function upsertTool(tools: ToolCallSummary[] | undefined, nextTool: ToolCallSummary) {
  const currentTools = tools ?? [];
  const existingIndex = currentTools.findIndex((tool) => tool.id === nextTool.id);

  if (existingIndex === -1) {
    return [...currentTools, nextTool];
  }

  return currentTools.map((tool, index) =>
    index === existingIndex ? { ...tool, ...nextTool } : tool
  );
}

function getModelOptions(provider: ModelProvider, currentModel: string): ModelOption[] {
  const options = providerModelOptions[provider];

  if (provider === "custom") {
    return currentModel
      ? [{ label: currentModel, value: currentModel }]
      : [{ label: "Custom model", value: "provider/model-name" }];
  }

  if (!currentModel || options.some((option) => option.value === currentModel)) {
    return options;
  }

  return [{ label: currentModel, value: currentModel }, ...options];
}

function RuntimeBadge({ status }: { status: RuntimeStatus | null }) {
  if (!status?.check?.installed) {
    return <Badge variant="destructive">Missing runtime</Badge>;
  }

  if (status.running) {
    return (
      <Badge className="border border-emerald-500/20 bg-emerald-500/10 text-emerald-300">
        Running
      </Badge>
    );
  }

  return (
    <Badge className="border border-black/8 bg-black/4 text-zinc-600 dark:border-white/8 dark:bg-white/6 dark:text-zinc-300">
      Local
    </Badge>
  );
}

function RuntimeLogs({ logs }: { logs: RuntimeLog[] }) {
  return (
    <ScrollArea className="h-28 rounded-lg border bg-black/10 dark:bg-black/20">
      <div className="space-y-1 p-3 font-mono text-[11px] leading-relaxed text-muted-foreground">
        {logs.length === 0 ? (
          <p>No runtime logs yet.</p>
        ) : (
          logs.map((log, index) => (
            <div key={`${log.at}-${index}`} className="whitespace-pre-wrap">
              <span className="text-muted-foreground/60">[{log.source}]</span>{" "}
              {log.message}
            </div>
          ))
        )}
      </div>
    </ScrollArea>
  );
}

export function App() {
  const [runtimeStatus, setRuntimeStatus] = useState<RuntimeStatus | null>(null);
  const [sessions, setSessions] = useState<SidebarSession[]>([]);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [opencodeSessionId, setOpencodeSessionId] = useState<string | null>(null);
  const [input, setInput] = useState("");
  const [chatStatus, setChatStatus] = useState<"ready" | "submitted">("ready");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [provider, setProvider] = useState<ModelProvider>("anthropic");
  const [apiKey, setApiKey] = useState("");
  const [model, setModel] = useState("anthropic/claude-sonnet-4-5");
  const [baseUrl, setBaseUrl] = useState("");
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [theme, setTheme] = useState<"dark" | "light">("dark");
  const activeAssistantMessageIdRef = useRef<string | null>(null);

  const runtimeCopy = useMemo(() => {
    if (!runtimeStatus) {
      return "Checking opencode...";
    }

    if (!runtimeStatus.check?.installed) {
      return "opencode runtime missing";
    }

    if (runtimeStatus.running) {
      return runtimeStatus.url ?? "Running locally";
    }

    return "Ready to run locally";
  }, [runtimeStatus]);

  const refreshStatus = useCallback(async () => {
    setRuntimeStatus(await window.glass.getRuntimeStatus());
  }, []);

  const refreshSessions = useCallback(async () => {
    try {
      setSessions(sortSessions(await window.glass.listSessions()));
    } catch {
      setSessions([]);
    }
  }, []);

  const loadSession = useCallback(
    async (sessionID: string) => {
      const result = await window.glass.loadSession(sessionID);
      setOpencodeSessionId(result.session.id);
      setMessages(result.messages.map((message) => ({ ...message, pending: false })));
      activeAssistantMessageIdRef.current = null;
      await refreshSessions();
    },
    [refreshSessions]
  );

  const startNewChat = useCallback(() => {
    setMessages([]);
    setOpencodeSessionId(null);
    activeAssistantMessageIdRef.current = null;
  }, []);

  const handleOpencodeEvent = useCallback(
    (event: OpencodeEvent) => {
      switch (event.type) {
        case "session.created":
        case "session.updated":
        case "session.deleted": {
          void refreshSessions();
          return;
        }
        case "message.updated": {
          if (event.sessionID !== opencodeSessionId || event.info.role !== "assistant") {
            return;
          }

          activeAssistantMessageIdRef.current = event.info.id;
          setMessages((current) =>
            replacePendingAssistant(current, event.info.id, (content) => content)
          );
          return;
        }
        case "message.part.delta": {
          if (event.sessionID !== opencodeSessionId) {
            return;
          }

          return;
        }
        case "message.part.updated": {
          if (
            event.sessionID !== opencodeSessionId ||
            event.part.messageID !== activeAssistantMessageIdRef.current
          ) {
            return;
          }

          if (event.part.type === "text" && !event.part.ignored) {
            setMessages((current) =>
              replacePendingAssistant(
                current,
                event.part.messageID,
                () => event.part.text ?? ""
              )
            );
            return;
          }

          if (event.part.type === "reasoning" && !event.part.ignored) {
            setMessages((current) =>
              upsertMessage(current, event.part.messageID, (message) => ({
                ...message,
                pending: true,
                reasoning: event.part.text ?? message.reasoning,
              }))
            );
            return;
          }

          if (event.part.type === "tool" && event.part.tool && event.part.state) {
            setMessages((current) =>
              upsertMessage(current, event.part.messageID, (message) => ({
                ...message,
                pending: true,
                tools: upsertTool(message.tools, {
                  id: event.part.callID ?? event.part.id,
                  name: event.part.tool ?? "tool",
                  title: event.part.state?.title,
                  state: event.part.state?.status ?? "pending",
                  input: stringifyForDisplay(event.part.state?.input),
                  output: stringifyForDisplay(event.part.state?.output),
                  error: event.part.state?.error,
                }),
              }))
            );
          }

          return;
        }
        case "session.error": {
          if (event.sessionID && event.sessionID !== opencodeSessionId) {
            return;
          }

          activeAssistantMessageIdRef.current = null;
          setMessages((current) => {
            const pendingIndex = findLastPendingAssistantIndex(current);

            if (pendingIndex === -1) {
              return current;
            }

            return current.map((message, index) =>
              index === pendingIndex
                ? {
                    ...message,
                    pending: false,
                    content: `I could not get a response from local opencode: ${event.error}`,
                  }
                : message
            );
          });
          void refreshSessions();
          return;
        }
        case "session.idle": {
          if (event.sessionID === opencodeSessionId) {
            activeAssistantMessageIdRef.current = null;
            setMessages((current) => {
              const pendingIndex = findLastPendingAssistantIndex(current);

              if (pendingIndex === -1) {
                return current;
              }

              return current.map((message, index) =>
                index === pendingIndex
                  ? {
                      ...message,
                      pending: false,
                    }
                  : message
              );
            });
          }
          void refreshSessions();
          return;
        }
        default:
          return;
      }
    },
    [loadSession, opencodeSessionId, refreshSessions]
  );

  useEffect(() => {
    void refreshStatus();
    void refreshSessions();

    const offLog = window.glass.onOpencodeLog(() => {
      void refreshStatus();
    });
    const offStatus = window.glass.onOpencodeStatus(setRuntimeStatus);
    const offEvent = window.glass.onOpencodeEvent(handleOpencodeEvent);

    return () => {
      offLog();
      offStatus();
      offEvent();
    };
  }, [handleOpencodeEvent, refreshSessions, refreshStatus]);

  useEffect(() => {
    const storedProvider = localStorage.getItem("glass.modelProvider");
    const nextProvider =
      storedProvider === "openai" ||
      storedProvider === "openrouter" ||
      storedProvider === "custom"
        ? storedProvider
        : "anthropic";

    setProvider(nextProvider);
    setApiKey(localStorage.getItem("glass.demoApiKey") ?? "");
    setModel(
      localStorage.getItem("glass.demoModel") ??
        providerDefaults[nextProvider].model
    );
    setBaseUrl(
      localStorage.getItem("glass.modelBaseUrl") ??
        providerDefaults[nextProvider].baseUrl
    );
    setTheme(
      localStorage.getItem("glass.theme") === "light" ? "light" : "dark"
    );
    setSidebarCollapsed(localStorage.getItem("glass.sidebarCollapsed") === "true");
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle("dark", theme === "dark");
    document.documentElement.style.colorScheme = theme;
  }, [theme]);

  const startRuntime = async () => {
    setRuntimeStatus(await window.glass.startOpencode());
  };

  const chatSettings = useMemo<ChatSettings>(
    () => ({
      provider,
      apiKey,
      model,
      baseUrl,
    }),
    [apiKey, baseUrl, model, provider]
  );

  const modelOptions = useMemo(
    () => getModelOptions(provider, model),
    [model, provider]
  );

  const selectedModelLabel = useMemo(
    () =>
      modelOptions.find((option) => option.value === model)?.label ??
      model.split("/").at(-1) ??
      model,
    [model, modelOptions]
  );

  const submitPrompt = async (message: PromptInputMessage) => {
    const text = message.text.trim();

    if (!text) {
      return;
    }

    setChatStatus("submitted");
    setInput("");
    const assistantId = crypto.randomUUID();
    activeAssistantMessageIdRef.current = null;

    setMessages((current) => [
      ...current,
      { id: crypto.randomUUID(), role: "user", content: text },
      {
        id: assistantId,
        role: "assistant",
        pending: true,
        content: runtimeStatus?.running
          ? "Thinking with local opencode..."
          : "Starting local opencode, then sending your prompt...",
      },
    ]);

    try {
      const result = await window.glass.sendChatMessage({
        text,
        sessionID: opencodeSessionId,
        settings: chatSettings,
      });

      setOpencodeSessionId(result.sessionID);
      void refreshSessions();
      void refreshStatus();
    } catch (error) {
      setMessages((current) =>
        current.map((chatMessage) =>
          chatMessage.id === assistantId
            ? {
                ...chatMessage,
                content: `I could not get a response from local opencode: ${getErrorMessage(
                  error
                )}`,
              }
            : chatMessage
        )
      );
    } finally {
      setChatStatus("ready");
    }
  };

  const saveSettings = () => {
    localStorage.setItem("glass.modelProvider", provider);
    localStorage.setItem("glass.demoApiKey", apiKey);
    localStorage.setItem("glass.demoModel", model);
    localStorage.setItem("glass.modelBaseUrl", baseUrl);
    setSettingsOpen(false);
  };

  const changeProvider = (nextProvider: ModelProvider) => {
    setProvider(nextProvider);
    setModel(providerDefaults[nextProvider].model);
    setBaseUrl(providerDefaults[nextProvider].baseUrl);
  };

  const changeModel = (nextModel: string) => {
    setModel(nextModel);
    localStorage.setItem("glass.demoModel", nextModel);
  };

  const toggleTheme = () => {
    setTheme((current) => {
      const next = current === "dark" ? "light" : "dark";
      localStorage.setItem("glass.theme", next);
      return next;
    });
  };

  const toggleSidebar = () => {
    setSidebarCollapsed((current) => {
      const next = !current;
      localStorage.setItem("glass.sidebarCollapsed", String(next));
      return next;
    });
  };

  return (
    <TooltipProvider>
      <div
        className={cn(
          theme,
          "h-screen overflow-hidden text-foreground",
          theme === "dark" ? "bg-[#0b0b0d]" : "bg-[#f5f5f4]"
        )}
      >
        <div className="flex h-full rounded-[18px] border border-black/8 bg-background shadow-[0_18px_60px_-24px_rgba(15,23,42,0.35)] dark:border-white/7 dark:shadow-[0_18px_60px_-24px_rgba(0,0,0,0.7)]">
          <aside
            className={cn(
              "flex shrink-0 flex-col bg-[#fbfbfa] text-sm transition-[width,border] duration-200 ease-out dark:bg-[#121316]",
              sidebarCollapsed
                ? "w-0 overflow-hidden border-r-0"
                : "w-[280px] border-r border-black/6 dark:border-white/5"
            )}
          >
            <div
              className={cn(
                "flex items-center",
                sidebarCollapsed
                  ? "h-20 justify-start px-7 pt-3"
                  : "h-14 justify-end px-3"
              )}
              style={windowDragStyle}
            >
              <div className="flex items-center gap-1.5" style={windowNoDragStyle}>
                {!sidebarCollapsed && (
                  <>
                    <Button
                      className="text-zinc-500 hover:bg-black/4 hover:text-zinc-900 dark:text-zinc-600 dark:hover:bg-white/5 dark:hover:text-zinc-100"
                      size="icon-sm"
                      variant="ghost"
                    >
                      <ChevronDown className="size-4 rotate-90" />
                    </Button>
                    <Button
                      className="text-zinc-500 hover:bg-black/4 hover:text-zinc-900 dark:text-zinc-600 dark:hover:bg-white/5 dark:hover:text-zinc-100"
                      size="icon-sm"
                      variant="ghost"
                    >
                      <ChevronDown className="size-4 -rotate-90" />
                    </Button>
                  </>
                )}
                <Button
                  aria-label={sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}
                  className="text-zinc-500 hover:bg-black/4 hover:text-zinc-900 dark:text-zinc-300 dark:hover:bg-white/5 dark:hover:text-zinc-100"
                  onClick={toggleSidebar}
                  size="icon-sm"
                  title={sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}
                  variant="ghost"
                >
                  {sidebarCollapsed ? (
                    <PanelLeftOpen className="size-4" />
                  ) : (
                    <PanelLeftClose className="size-4" />
                  )}
                </Button>
              </div>
            </div>

            <nav className={cn("space-y-0 pt-2", sidebarCollapsed ? "px-2.5" : "px-4")}>
              {primaryNavItems.map((item, index) => (
                <div
                  className={cn(
                    "pb-0",
                    index === 3 &&
                      "mb-1.5 border-b border-black/6 pb-2 dark:border-white/4"
                  )}
                  key={item.label}
                >
                  <button
                    aria-label={item.label}
                    className={cn(
                      "flex w-full items-center rounded-xl text-[15px] font-medium text-zinc-700 transition hover:bg-black/4 hover:text-zinc-950 dark:text-zinc-100 dark:hover:bg-white/4",
                      sidebarCollapsed
                        ? "justify-center px-0 py-2.5"
                        : "gap-3 px-3 py-2.5 text-left"
                    )}
                    onClick={() => {
                      if (item.label === "New chat") {
                        startNewChat();
                      }
                    }}
                    title={sidebarCollapsed ? item.label : undefined}
                    type="button"
                  >
                    <item.icon className="size-[18px] text-zinc-500 dark:text-zinc-300/90" />
                    {!sidebarCollapsed && item.label}
                  </button>
                </div>
              ))}
            </nav>

            {!sidebarCollapsed && (
              <>
                <div className="mt-8 px-5 text-sm text-zinc-500 dark:text-zinc-500/90">
                  Projects
                </div>
                <div className="mt-3 space-y-1 px-4">
                  <div className="flex items-center justify-between rounded-xl px-3 py-2 text-zinc-700 dark:text-zinc-200">
                    <span className="flex items-center gap-2">
                      <Folder className="size-4 text-zinc-400 dark:text-zinc-400/90" />
                      glass
                    </span>
                    <Pencil className="size-3.5 text-zinc-400 dark:text-zinc-500/90" />
                  </div>
                </div>

                <div className="mt-8 flex items-center justify-between px-5 text-sm text-zinc-500 dark:text-zinc-500/90">
                  <span>Chats</span>
                  <Pencil className="size-3.5 text-zinc-400 dark:text-zinc-500/90" />
                </div>
                <ScrollArea className="mt-2 min-h-0 flex-1 px-4">
                  <div className="space-y-1.5 pb-4">
                    {sessions.length === 0 ? (
                      <div className="px-3 py-4 text-zinc-500 dark:text-zinc-500/90">
                        No chats yet
                      </div>
                    ) : (
                      sessions.map((session) => (
                        <button
                          className={cn(
                            "flex w-full items-center justify-between gap-3 rounded-2xl px-4 py-3 text-left transition",
                            session.id === opencodeSessionId
                              ? "bg-black/6 text-zinc-900 shadow-[inset_0_1px_0_rgba(255,255,255,0.28)] dark:bg-[#2a2c31] dark:text-zinc-100 dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.03)]"
                              : "text-zinc-700 hover:bg-black/4 dark:text-zinc-200 dark:hover:bg-white/3"
                          )}
                          key={session.id}
                          onClick={() => {
                            void loadSession(session.id);
                          }}
                          type="button"
                        >
                          <span className="min-w-0 truncate font-medium">
                            {session.title || "Untitled chat"}
                          </span>
                          <span className="shrink-0 text-xs text-zinc-400 dark:text-zinc-500/90">
                            {formatRelativeTime(session.updatedAt)}
                          </span>
                        </button>
                      ))
                    )}
                  </div>
                </ScrollArea>
              </>
            )}

            {sidebarCollapsed && <div className="min-h-0 flex-1" />}

            <div
              className={cn(
                "mt-auto border-t border-black/6 p-3 dark:border-white/4",
                sidebarCollapsed && "hidden"
              )}
            >
              <div
                className={cn(
                  "flex gap-1.5",
                  sidebarCollapsed ? "flex-col items-center" : "flex-col"
                )}
              >
                <Button
                  className={cn(
                    "font-medium dark:text-zinc-100 dark:hover:bg-white/4",
                    sidebarCollapsed
                      ? "size-11 justify-center rounded-xl px-0"
                      : "mb-1 h-11 w-full justify-start gap-2 rounded-xl"
                  )}
                  onClick={toggleTheme}
                  title={
                    sidebarCollapsed
                      ? theme === "dark"
                        ? "Light mode"
                        : "Dark mode"
                      : undefined
                  }
                  variant="ghost"
                >
                  {theme === "dark" ? (
                    <Sun className="size-4" />
                  ) : (
                    <Moon className="size-4" />
                  )}
                  {!sidebarCollapsed && (theme === "dark" ? "Light mode" : "Dark mode")}
                </Button>
                <Dialog open={settingsOpen} onOpenChange={setSettingsOpen}>
                  <DialogTrigger asChild>
                    <Button
                      className={cn(
                        "font-medium dark:text-zinc-100 dark:hover:bg-white/4",
                        sidebarCollapsed
                          ? "size-11 justify-center rounded-xl px-0"
                          : "h-11 w-full justify-start gap-2 rounded-xl"
                      )}
                      title={sidebarCollapsed ? "Settings" : undefined}
                      variant="ghost"
                    >
                      <Settings className="size-4" />
                      {!sidebarCollapsed && "Settings"}
                    </Button>
                  </DialogTrigger>
                <DialogContent className="max-h-[82vh] overflow-hidden p-5 sm:max-w-xl">
                  <DialogHeader>
                    <DialogTitle>Local settings</DialogTitle>
                    <DialogDescription>
                      Demo-only BYOK settings. Next step is moving secrets into
                      Electron main/keychain storage.
                    </DialogDescription>
                  </DialogHeader>
                  <div className="space-y-4 py-2">
                    <div className="space-y-2">
                      <Label htmlFor="provider">Model provider</Label>
                      <Select
                        onValueChange={(value) =>
                          changeProvider(value as ModelProvider)
                        }
                        value={provider}
                      >
                        <SelectTrigger className="h-10 w-full">
                          <SelectValue placeholder="Choose provider" />
                        </SelectTrigger>
                        <SelectContent>
                          {Object.entries(providerDefaults).map(
                            ([value, option]) => (
                              <SelectItem key={value} value={value}>
                                {option.label}
                              </SelectItem>
                            )
                          )}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="api-key">
                        {providerDefaults[provider].label} API key
                      </Label>
                      <Input
                        id="api-key"
                        onChange={(event) => setApiKey(event.target.value)}
                        placeholder={providerDefaults[provider].keyPlaceholder}
                        type="password"
                        value={apiKey}
                      />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="model">Default model</Label>
                      <Input
                        id="model"
                        onChange={(event) => setModel(event.target.value)}
                        value={model}
                      />
                    </div>
                    {(provider === "openrouter" || provider === "custom") && (
                      <div className="space-y-2">
                        <Label htmlFor="base-url">Base URL</Label>
                        <Input
                          id="base-url"
                          onChange={(event) => setBaseUrl(event.target.value)}
                          placeholder="https://api.example.com/v1"
                          value={baseUrl}
                        />
                      </div>
                    )}
                    <div className="rounded-lg border bg-muted/30 p-3 text-xs leading-relaxed text-muted-foreground">
                      Glass will use these settings to configure local opencode
                      runs. Secrets are stored locally for the demo and should
                      move into Electron main/keychain storage before release.
                    </div>
                    <div className="rounded-lg border bg-muted/30 p-3 text-xs text-muted-foreground">
                      Runtime binary:{" "}
                      <span className="font-mono">
                        {runtimeStatus?.check?.path ?? "checking"}
                      </span>
                    </div>
                    <RuntimeLogs logs={runtimeStatus?.logs ?? []} />
                  </div>
                  <DialogFooter className="mx-0 mb-0 rounded-none border-0 bg-transparent p-0 sm:justify-end">
                    <Button onClick={saveSettings}>
                      <KeyRound className="size-4" />
                      Save local settings
                    </Button>
                  </DialogFooter>
                </DialogContent>
              </Dialog>
              </div>
            </div>
          </aside>

          <main className="relative flex min-w-0 flex-1 flex-col overflow-hidden bg-[#fcfcfb] dark:bg-[#17181c]">
            <header
              className="absolute left-0 right-0 top-0 z-10 flex h-14 items-center justify-between px-5"
              style={windowDragStyle}
            >
              <div
                className={cn(
                  "flex items-center gap-2",
                  sidebarCollapsed && "ml-[84px]"
                )}
                style={windowNoDragStyle}
              >
                {sidebarCollapsed && (
                  <>
                    <Button
                      aria-label="Expand sidebar"
                      className="text-zinc-500 hover:bg-black/4 hover:text-zinc-900 dark:text-zinc-300 dark:hover:bg-white/5 dark:hover:text-zinc-100"
                      onClick={toggleSidebar}
                      size="icon-sm"
                      title="Expand sidebar"
                      variant="ghost"
                    >
                      <PanelLeftOpen className="size-4" />
                    </Button>
                    <Button
                      className="text-zinc-500 hover:bg-black/4 hover:text-zinc-900 dark:text-zinc-600 dark:hover:bg-white/5 dark:hover:text-zinc-100"
                      size="icon-sm"
                      variant="ghost"
                    >
                      <ChevronDown className="size-4 rotate-90" />
                    </Button>
                    <Button
                      className="text-zinc-500 hover:bg-black/4 hover:text-zinc-900 dark:text-zinc-600 dark:hover:bg-white/5 dark:hover:text-zinc-100"
                      size="icon-sm"
                      variant="ghost"
                    >
                      <ChevronDown className="size-4 -rotate-90" />
                    </Button>
                    <Button
                      className="text-zinc-500 hover:bg-black/4 hover:text-zinc-900 dark:text-zinc-600 dark:hover:bg-white/5 dark:hover:text-zinc-100"
                      onClick={startNewChat}
                      size="icon-sm"
                      title="New chat"
                      variant="ghost"
                    >
                      <Pencil className="size-4" />
                    </Button>
                  </>
                )}
              </div>
              <div className="flex items-center gap-2" style={windowNoDragStyle}>
                <RuntimeBadge status={runtimeStatus} />
                {!runtimeStatus?.running && (
                  <Button
                    className="border border-black/8 bg-black/4 hover:bg-black/8 dark:border-white/8 dark:bg-white/6 dark:hover:bg-white/10"
                    onClick={startRuntime}
                    size="sm"
                    variant="secondary"
                  >
                    <Zap className="size-4" />
                    Start
                  </Button>
                )}
              </div>
            </header>

            {messages.length > 0 ? (
              <Conversation className="min-h-0 flex-1 pt-14">
                <ConversationContent className="mx-auto w-full max-w-3xl gap-5 px-6 py-8">
                  {messages.map((message) => (
                    <Message from={message.role} key={message.id}>
                      <MessageContent
                        className={cn(
                          message.role === "assistant" &&
                            "max-w-none bg-transparent p-0"
                        )}
                      >
                        {message.role === "assistant" ? (
                          <AssistantMessageParts message={message} />
                        ) : (
                          <MessageResponse>{message.content}</MessageResponse>
                        )}
                      </MessageContent>
                    </Message>
                  ))}
                </ConversationContent>
                <ConversationScrollButton />
              </Conversation>
            ) : (
              <div className="flex flex-1 flex-col items-center justify-center px-6 pt-14">
                <div className="w-full max-w-[730px]">
                  <h1 className="mb-10 text-center text-3xl font-medium tracking-tight text-zinc-900 dark:text-zinc-100">
                    What should Glass help with today?
                  </h1>
                  <PromptBox
                    chatStatus={chatStatus}
                    input={input}
                    modelLabel={selectedModelLabel}
                    modelOptions={modelOptions}
                    runtimeCopy={runtimeCopy}
                    setModel={changeModel}
                    setInput={setInput}
                    submitPrompt={submitPrompt}
                    value={model}
                  />
                  <IntegrationCards />
                </div>
              </div>
            )}

            {messages.length > 0 && (
              <div className="mx-auto w-full max-w-3xl px-6 pb-6">
                <PromptBox
                  chatStatus={chatStatus}
                  input={input}
                  modelLabel={selectedModelLabel}
                  modelOptions={modelOptions}
                  runtimeCopy={runtimeCopy}
                  setModel={changeModel}
                  setInput={setInput}
                  submitPrompt={submitPrompt}
                  value={model}
                />
              </div>
            )}
          </main>
        </div>
      </div>
    </TooltipProvider>
  );
}

function PromptBox({
  chatStatus,
  input,
  modelLabel,
  modelOptions,
  runtimeCopy,
  setModel,
  setInput,
  submitPrompt,
  value,
}: {
  chatStatus: "ready" | "submitted";
  input: string;
  modelLabel: string;
  modelOptions: ModelOption[];
  runtimeCopy: string;
  setModel: (value: string) => void;
  setInput: (value: string) => void;
  submitPrompt: (message: PromptInputMessage) => Promise<void>;
  value: string;
}) {
  return (
    <div className="overflow-hidden rounded-[28px] border border-black/7 bg-white shadow-[0_22px_50px_-30px_rgba(15,23,42,0.24)] dark:border-white/6 dark:bg-[#1d1f23] dark:shadow-none">
      <PromptInput
        className="rounded-none border-0 bg-transparent shadow-none"
        onSubmit={submitPrompt}
      >
        <PromptInputTextarea
          className="min-h-24 bg-transparent px-5 py-4 text-base placeholder:text-zinc-500 dark:placeholder:text-zinc-500"
          onChange={(event) => setInput(event.target.value)}
          placeholder="Ask Glass anything. @ to use plugins or mention files"
          value={input}
        />
        <PromptInputFooter className="bg-transparent px-4 py-3">
          <PromptInputTools className="gap-2">
            <PromptInputButton
              className="text-zinc-500 hover:bg-black/4 dark:text-zinc-400 dark:hover:bg-white/6"
              type="button"
              variant="ghost"
            >
              <Plus className="size-4" />
            </PromptInputButton>
            <PromptInputButton
              className="text-zinc-600 hover:bg-black/4 dark:text-zinc-300 dark:hover:bg-white/6"
              type="button"
              variant="ghost"
            >
              <Bot className="size-4" />
              Default permissions
              <ChevronDown className="size-3" />
            </PromptInputButton>
          </PromptInputTools>
          <div className="flex items-center gap-2">
            <PromptInputSelect onValueChange={setModel} value={value}>
              <PromptInputSelectTrigger className="h-9 w-auto min-w-[142px] rounded-xl px-3 text-zinc-600 shadow-none focus:ring-0 dark:text-zinc-300">
                <span className="truncate">{modelLabel}</span>
              </PromptInputSelectTrigger>
              <PromptInputSelectContent align="end">
                {modelOptions.map((option) => (
                  <PromptInputSelectItem key={option.value} value={option.value}>
                    {option.label}
                  </PromptInputSelectItem>
                ))}
              </PromptInputSelectContent>
            </PromptInputSelect>
            <PromptInputSubmit
              className="rounded-full bg-zinc-900 text-zinc-50 hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-zinc-200"
              disabled={!input.trim() || chatStatus !== "ready"}
              status={chatStatus}
            >
              <ArrowUp className="size-4" />
            </PromptInputSubmit>
          </div>
        </PromptInputFooter>
      </PromptInput>
      <div className="flex items-center gap-4 border-t border-black/6 bg-zinc-50 px-5 py-3 text-sm text-zinc-500 dark:border-white/6 dark:bg-[#18191d] dark:text-zinc-500">
        <span className="flex items-center gap-1.5">
          <Folder className="size-4" />
          Work in glass-demo
          <ChevronDown className="size-3" />
        </span>
        <span className="flex items-center gap-1.5">
          <GitBranch className="size-4" />
          main
          <ChevronDown className="size-3" />
        </span>
        <span className="ml-auto flex items-center gap-1.5 text-xs">
          <Bot className="size-3.5" />
          {runtimeCopy}
          <ChevronDown className="size-3" />
        </span>
      </div>
    </div>
  );
}

function AssistantMessageParts({ message }: { message: ChatMessage }) {
  return (
    <div className="grid gap-3">
      {message.reasoning && (
        <Reasoning className="max-w-2xl" isStreaming={message.pending}>
          <ReasoningTrigger />
          <ReasoningContent>
            <MessageResponse>{message.reasoning}</MessageResponse>
          </ReasoningContent>
        </Reasoning>
      )}

      {message.tools?.map((tool) => (
        <Tool
          className="max-w-2xl"
          defaultOpen={tool.state === "running" || tool.state === "error"}
          key={tool.id}
        >
          <ToolHeader label={tool.title ?? tool.name} state={tool.state} />
          <ToolContent>
            <ToolInput input={tool.input} />
            <ToolOutput
              errorText={tool.error}
              output={
                tool.output ? <MessageResponse>{tool.output}</MessageResponse> : null
              }
            />
          </ToolContent>
        </Tool>
      ))}

      {message.content ? <MessageResponse>{message.content}</MessageResponse> : null}
    </div>
  );
}

function IntegrationCards() {
  return (
    <div className="mt-9 grid grid-cols-4 gap-3">
      {integrations.map((item) => (
        <Card
          className="min-h-36 border-black/7 bg-white transition hover:bg-zinc-50 dark:border-white/6 dark:bg-[#1b1c20] dark:hover:bg-[#1f2025]"
          key={item.title}
        >
          <CardHeader>
            <item.icon className="mb-3 size-5 text-zinc-500 dark:text-zinc-300" />
            <CardTitle className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
              {item.title}
            </CardTitle>
            <CardDescription className="text-sm leading-relaxed text-zinc-500 dark:text-zinc-400">
              {item.description}
            </CardDescription>
          </CardHeader>
        </Card>
      ))}
    </div>
  );
}
