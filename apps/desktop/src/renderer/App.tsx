import {
  ArrowUp,
  Bot,
  Blocks,
  BookOpen,
  BookmarkPlus,
  Brain,
  CalendarDays,
  Check,
  ChevronDown,
  Cloud,
  Folder,
  GitBranch,
  Globe,
  Hand,
  ListChecks,
  Loader2,
  Mail,
  MessageSquare,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRight,
  Plug,
  Plus,
  Search,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Square,
  SquarePen,
  Sun,
  Trash2,
  Workflow,
  X,
  FolderOpen,
  FolderPlus,
  Zap,
} from "lucide-react";
import type { CSSProperties, ReactNode } from "react";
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
  PromptInputActionAddAttachments,
  PromptInputActionMenu,
  PromptInputActionMenuContent,
  PromptInputActionMenuItem,
  PromptInputActionMenuTrigger,
  PromptInputButton,
  PromptInputFooter,
  PromptInputSubmit,
  PromptInputTextarea,
  PromptInputTools,
  usePromptInputAttachments,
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
import { DropdownMenuSeparator } from "@/components/ui/dropdown-menu";
import { MemoryDialog } from "@/components/memory-dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { SkillMenu, useSkillMenu } from "@/components/skills/skill-menu";
import { type ChatDraft, SkillsDialog } from "@/components/skills/skills-dialog";
import { TooltipProvider } from "@/components/ui/tooltip";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandShortcut,
} from "@/components/ui/command";
import { AutomationsDialog } from "@/components/automations-dialog";
import { MenuSearch } from "@/components/menu-search";
import { ModelMenu } from "@/components/model-menu";
import { useTheme } from "@/lib/use-theme";
import { useModels } from "@/lib/use-models";
import { RequestDialog } from "@/components/request-dialog";
import { removeRequest, updateRequests, type AgentRequest } from "@/lib/agent-requests";
import {
  appendTextDelta,
  endedReplyText,
  ensureAssistantMessage,
  findLastPendingAssistantIndex,
  formatRelativeTime,
  groupSessionsByWorkspace,
  openMessages,
  sameChatView,
  setTextPart,
  sortSessions,
  upsertTool,
  type ChatMessage,
  type ChatView,
} from "@/lib/chat-state";
import { shortPaths } from "@/lib/short-paths";
import {
  ConnectionsDialog,
  type ConnectionsView,
} from "@/components/connections-dialog";
import { useConnections } from "@/lib/use-connections";
import { ipcErrorMessage } from "@/lib/ipc-error";
import { browserToolTitle } from "@/lib/browser-tools";
import { BrowserPanel } from "@/components/browser/browser-panel";
import { useBrowser } from "@/components/browser/use-browser";
import { SpendingButton } from "@/components/spending/spending-button";
import { TurnFiles, UndoneNotice } from "@/components/work/turn-files";
import { useSessionWork } from "@/components/work/use-session-work";
import { WorkPanel } from "@/components/work/work-panel";
import { cn } from "@/lib/utils";
import { toast, Toaster } from "sonner";
import type {
  AutomationRunTarget,
  ChatAttachment,
  ChatSettings,
  Connection,
  ModelProvider,
  OpencodeEvent,
  RuntimeLog,
  RuntimeStatus,
  SavedKeys,
  SidebarSession,
  Skill,
  Theme,
  ToolCallSummary,
  WorkspaceContext,
} from "@/types";

type PermissionMode = "default" | "auto-review" | "full-access";

const windowDragStyle = { WebkitAppRegion: "drag" } as CSSProperties;
const windowNoDragStyle = { WebkitAppRegion: "no-drag" } as CSSProperties;

const primaryNavItems = [
  { icon: SquarePen, label: "New chat" },
  { icon: Search, label: "Search" },
  { icon: Plug, label: "Plugins" },
  { icon: BookOpen, label: "Skills" },
  { icon: Workflow, label: "Automations" },
  { icon: Brain, label: "Memory" },
] as const;

const providerDefaults: Record<
  ModelProvider,
  { label: string; baseUrl: string; keyPlaceholder: string }
> = {
  anthropic: {
    label: "Anthropic",
    baseUrl: "",
    keyPlaceholder: "sk-ant-...",
  },
  openai: {
    label: "OpenAI",
    baseUrl: "",
    keyPlaceholder: "sk-...",
  },
  openrouter: {
    label: "OpenRouter",
    baseUrl: "",
    keyPlaceholder: "sk-or-...",
  },
  custom: {
    label: "Custom endpoint",
    baseUrl: "http://localhost:11434/v1",
    keyPlaceholder: "Optional for local models",
  },
};

const localServers = [
  { label: "Ollama", baseUrl: "http://localhost:11434/v1" },
  { label: "LM Studio", baseUrl: "http://localhost:1234/v1" },
];

const permissionOptions: Record<
  PermissionMode,
  { icon: typeof Hand; label: string; description: string }
> = {
  default: {
    icon: Hand,
    label: "Default permissions",
    description: "Ask before actions that change files or run commands.",
  },
  "auto-review": {
    icon: ShieldCheck,
    label: "Auto-review",
    description: "Edit files and browse freely, and ask before running commands.",
  },
  "full-access": {
    icon: ShieldAlert,
    label: "Full access",
    description: "Allow local actions for this session. Use with care.",
  },
};

const integrations = [
  {
    connectionId: "slack",
    icon: MessageSquare,
    title: "Connect messaging",
    description: "Get context from recent team discussions",
  },
  {
    connectionId: "gmail",
    icon: Mail,
    title: "Connect email",
    description: "Summarize stakeholder asks from email",
  },
  {
    connectionId: "drive",
    icon: Cloud,
    title: "Connect files",
    description: "Review results, research, and plans",
  },
  {
    connectionId: "calendar",
    icon: CalendarDays,
    title: "Connect calendar",
    description: "Prep for upcoming meetings",
  },
];

function getErrorMessage(error: unknown) {
  if (error instanceof Error) {
    return ipcErrorMessage(error);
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

function getStoredPermissionMode(): PermissionMode {
  const storedPermissionMode = localStorage.getItem("glass.permissionMode");

  if (
    storedPermissionMode === "auto-review" ||
    storedPermissionMode === "full-access"
  ) {
    return storedPermissionMode;
  }

  return "default";
}

function RuntimeLogs({ logs }: { logs: RuntimeLog[] }) {
  return (
    <ScrollArea className="h-28 rounded-lg bg-muted">
      <div className="space-y-1 p-3 font-mono text-xs leading-relaxed text-muted-foreground">
        {logs.length === 0 ? (
          <p>No runtime logs yet.</p>
        ) : (
          logs.map((log, index) => (
            <div key={`${log.at}-${index}`} className="whitespace-pre-wrap">
              <span>[{log.source}]</span>{" "}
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
  const [workspaceContext, setWorkspaceContext] = useState<WorkspaceContext>({
    hasWorkspace: true,
    name: "glass",
    path: "",
    directory: "",
    isGitRepo: true,
    branch: "main",
    branches: [],
    recentWorkspaces: [],
  });
  const [opencodeSessionId, _setOpencodeSessionId] = useState<string | null>(null);
  const opencodeSessionIdRef = useRef<string | null>(null);
  const setOpencodeSessionId = useCallback((id: string | null) => {
    opencodeSessionIdRef.current = id;
    _setOpencodeSessionId(id);
  }, []);
  const [input, setInput] = useState("");
  const [chatStatus, setChatStatus] = useState<"ready" | "submitted">("ready");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);
  const { connections, run: runConnectionAction } = useConnections();
  const [connectionsView, setConnectionsView] = useState<ConnectionsView | null>(null);
  const [automationsOpen, setAutomationsOpen] = useState(false);
  const [memoryOpen, setMemoryOpen] = useState(false);
  const [agentRequests, setAgentRequests] = useState<AgentRequest[]>([]);
  const [skillsOpen, setSkillsOpen] = useState(false);
  const [skills, setSkills] = useState<Skill[]>([]);
  const [chatDraft, setChatDraft] = useState<ChatDraft | null>(null);
  const chatDraftRequestRef = useRef(0);
  const [provider, setProvider] = useState<ModelProvider>("anthropic");
  const [apiKeyDraft, setApiKeyDraft] = useState("");
  const [savedKeys, setSavedKeys] = useState<SavedKeys>({});
  const [model, setModel] = useState("");
  const [baseUrl, setBaseUrl] = useState("");
  const [permissionMode, setPermissionMode] =
    useState<PermissionMode>("default");
  const [planMode, setPlanMode] = useState(false);
  const [navigationState, setNavigationState] = useState<{
    history: ChatView[];
    index: number;
  }>({ history: [null], index: 0 });
  const [collapsedProjects, setCollapsedProjects] = useState<Set<string>>(
    () => new Set()
  );
  const [workspacesCollapsed, setWorkspacesCollapsed] = useState(false);
  const [chatsCollapsed, setChatsCollapsed] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const { theme, setTheme, isDark } = useTheme();
  const activeAssistantMessageIdRef = useRef<string | null>(null);
  const clientRequestIdRef = useRef<string | null>(null);

  const runtimeCopy = useMemo(() => {
    if (!runtimeStatus) {
      return "Checking opencode…";
    }

    if (!runtimeStatus.check?.installed) {
      return "opencode runtime missing";
    }

    if (runtimeStatus.running) {
      return "Running locally";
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

  const refreshSkills = useCallback(async () => {
    try {
      setSkills(await window.glass.listSkills());
    } catch (error) {
      toast.error(`Could not load skills: ${getErrorMessage(error)}`);
    }
  }, []);

  // Skills are plain files, so they can change while Glass is in the background.
  useEffect(() => {
    void refreshSkills();
    const handleFocus = () => void refreshSkills();
    window.addEventListener("focus", handleFocus);
    return () => window.removeEventListener("focus", handleFocus);
  }, [refreshSkills, workspaceContext.path]);

  const pickSkill = useCallback((skill: Skill) => {
    setInput((current) => `/${skill.name} ${current.replace(/^\/\S*\s*/, "")}`);
    setSkillsOpen(false);
  }, []);

  const applyWorkspaceContext = useCallback(
    (context: WorkspaceContext) => {
      setWorkspaceContext(context);
      setMessages([]);
      setOpencodeSessionId(null);
      setNavigationState({ history: [null], index: 0 });
      activeAssistantMessageIdRef.current = null;
      clientRequestIdRef.current = null;
      void refreshSessions();
    },
    [refreshSessions]
  );

  const refreshWorkspaceContext = useCallback(async () => {
    try {
      setWorkspaceContext(await window.glass.getWorkspaceContext());
    } catch {
      // The initial fallback keeps the UI usable if git/path lookup fails.
    }
  }, []);

  const [loadingView, setLoadingView] = useState(false);

  const openView = useCallback(
    async (view: ChatView) => {
      clientRequestIdRef.current = null;

      if (!view) {
        setMessages([]);
        setOpencodeSessionId(null);
        activeAssistantMessageIdRef.current = null;
        setLoadingView(false);
        return;
      }

      setLoadingView(true);
      try {
        const result = await window.glass.loadSession(view);
        if (result.workspaceContext) {
          setWorkspaceContext(result.workspaceContext);
        }
        setOpencodeSessionId(result.session.id);
        const opened = openMessages(result.messages, result.running);
        setMessages(opened);
        activeAssistantMessageIdRef.current = result.running ? (opened.at(-1)?.id ?? null) : null;
        await refreshSessions();
      } catch (error) {
        toast.error(`Failed to load session: ${getErrorMessage(error)}`);
      } finally {
        setLoadingView(false);
      }
    },
    [refreshSessions]
  );

  const pushHistoryEntry = useCallback((view: ChatView) => {
    setNavigationState((current) => {
      const nextHistory = current.history.slice(0, current.index + 1);

      if (sameChatView(nextHistory[nextHistory.length - 1] ?? null, view)) {
        return current;
      }

      nextHistory.push(view);

      return {
        history: nextHistory,
        index: nextHistory.length - 1,
      };
    });
  }, []);

  const replaceCurrentHistoryEntry = useCallback((view: ChatView) => {
    setNavigationState((current) => {
      if (sameChatView(current.history[current.index] ?? null, view)) {
        return current;
      }

      const nextHistory = [...current.history];
      nextHistory[current.index] = view;

      return {
        history: nextHistory,
        index: current.index,
      };
    });
  }, []);

  const loadSession = useCallback(
    async (session: SidebarSession, options?: { pushHistory?: boolean }) => {
      const view = {
        sessionID: session.id,
        workspacePath: session.workspacePath,
      };

      await openView(view);

      if (options?.pushHistory !== false) {
        pushHistoryEntry(view);
      }
    },
    [openView, pushHistoryEntry]
  );

  const openAutomationRun = useCallback(
    async (target: AutomationRunTarget) => {
      setAutomationsOpen(false);
      await openView(target);
      pushHistoryEntry(target);
    },
    [openView, pushHistoryEntry]
  );

  useEffect(
    () => window.glass.onAutomationOpen((target) => void openAutomationRun(target)),
    [openAutomationRun]
  );

  const startNewChat = useCallback(
    (options?: { pushHistory?: boolean }) => {
      void openView(null);

      if (options?.pushHistory !== false) {
        pushHistoryEntry(null);
      }
    },
    [openView, pushHistoryEntry]
  );

  const chooseWorkspace = useCallback(async () => {
    try {
      applyWorkspaceContext(await window.glass.chooseWorkspace());
    } catch (error) {
      toast.error(getErrorMessage(error));
    }
  }, [applyWorkspaceContext]);

  const selectWorkspace = useCallback(
    async (workspacePath: string) => {
      try {
        applyWorkspaceContext(await window.glass.selectWorkspace(workspacePath));
      } catch (error) {
        toast.error(getErrorMessage(error));
      }
    },
    [applyWorkspaceContext]
  );

  const clearWorkspace = useCallback(async () => {
    try {
      applyWorkspaceContext(await window.glass.clearWorkspace());
    } catch (error) {
      toast.error(getErrorMessage(error));
    }
  }, [applyWorkspaceContext]);

  const switchWorkspaceBranch = useCallback(
    async (branch: string) => {
      try {
        applyWorkspaceContext(await window.glass.switchWorkspaceBranch(branch));
      } catch (error) {
        toast.error(getErrorMessage(error));
      }
    },
    [applyWorkspaceContext]
  );

  const toggleProjectCollapsed = useCallback((projectKey: string) => {
    setCollapsedProjects((current) => {
      const next = new Set(current);

      if (next.has(projectKey)) {
        next.delete(projectKey);
      } else {
        next.add(projectKey);
      }

      return next;
    });
  }, []);

  const handleOpencodeEvent = useCallback(
    (event: OpencodeEvent) => {
      const currentSessionId = opencodeSessionIdRef.current;
      const isOurSession = (sessionID: string) => sessionID === currentSessionId;

      setAgentRequests((current) => updateRequests(current, event));

      switch (event.type) {
        case "chat.started": {
          if (event.clientRequestID === clientRequestIdRef.current) {
            setOpencodeSessionId(event.sessionID);
          }
          return;
        }
        case "session.created":
        case "session.updated":
        case "session.deleted": {
          void refreshSessions();
          return;
        }
        case "message.updated": {
          if (!isOurSession(event.sessionID) || event.info.role !== "assistant") {
            return;
          }

          activeAssistantMessageIdRef.current = event.info.id;
          setMessages((current) =>
            ensureAssistantMessage(current, event.info.id)
          );
          return;
        }
        case "message.part.delta": {
          if (isOurSession(event.sessionID) && event.field === "text") {
            setMessages((current) => appendTextDelta(current, event));
          }
          return;
        }
        case "message.part.updated": {
          if (
            !isOurSession(event.sessionID) ||
            event.part.messageID !== activeAssistantMessageIdRef.current
          ) {
            return;
          }

          if (event.part.type === "text" || event.part.type === "reasoning") {
            if (!event.part.ignored) {
              const { id, messageID, text = "", type } = event.part;
              setMessages((current) =>
                ensureAssistantMessage(current, messageID, setTextPart(id, { type, text }))
              );
            }
            return;
          }

          if (event.part.type === "tool" && event.part.tool && event.part.state) {
            setMessages((current) =>
              ensureAssistantMessage(current, event.part.messageID, (message) => ({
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
          if (event.sessionID && !isOurSession(event.sessionID)) {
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
                    content: endedReplyText(message.content, event),
                  }
                : message
            );
          });
          void refreshSessions();
          return;
        }
        case "session.idle": {
          if (isOurSession(event.sessionID)) {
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
    [refreshSessions]
  );

  useEffect(() => {
    void refreshWorkspaceContext();
    void refreshStatus();
    void refreshSessions();

    const offLog = window.glass.onOpencodeLog(() => {
      void refreshStatus();
    });
    const offStatus = window.glass.onOpencodeStatus(setRuntimeStatus);
    const offEvent = window.glass.onOpencodeEvent(handleOpencodeEvent);
    const offWorkspace = window.glass.onWorkspaceChanged(applyWorkspaceContext);

    return () => {
      offLog();
      offStatus();
      offEvent();
      offWorkspace();
    };
  }, [
    applyWorkspaceContext,
    handleOpencodeEvent,
    refreshSessions,
    refreshStatus,
    refreshWorkspaceContext,
  ]);

  useEffect(() => {
    const storedProvider = localStorage.getItem("glass.modelProvider");
    const nextProvider =
      storedProvider === "openai" ||
      storedProvider === "openrouter" ||
      storedProvider === "custom"
        ? storedProvider
        : "anthropic";

    setProvider(nextProvider);
    setModel(
      localStorage.getItem("glass.demoModel")?.trim() ?? ""
    );
    setBaseUrl(
      localStorage.getItem("glass.modelBaseUrl") ??
        providerDefaults[nextProvider].baseUrl
    );
    setSidebarCollapsed(localStorage.getItem("glass.sidebarCollapsed") === "true");
    setWorkspacesCollapsed(localStorage.getItem("glass.workspacesCollapsed") === "true");
    setChatsCollapsed(localStorage.getItem("glass.chatsCollapsed") === "true");
    setPlanMode(localStorage.getItem("glass.planMode") === "true");
    setPermissionMode(getStoredPermissionMode());

    void (async () => {
      try {
        let secrets = await window.glass.getSecrets({ provider: nextProvider });

        const legacyKey = localStorage.getItem("glass.demoApiKey");
        if (legacyKey) {
          if (!secrets.savedKeys[nextProvider]) {
            secrets = await window.glass.setSecrets({
              provider: nextProvider,
              apiKey: legacyKey,
            });
          }
          localStorage.removeItem("glass.demoApiKey");
        }

        setSavedKeys(secrets.savedKeys);
      } catch (error) {
        toast.error(`Could not read your saved API keys: ${getErrorMessage(error)}`);
      }
    })();
  }, []);

  const startRuntime = async () => {
    setRuntimeStatus(await window.glass.startOpencode());
  };

  const models = useModels(provider, baseUrl, savedKeys);
  const effectiveModel = model.trim() || (models.defaultModel ?? "");

  const chatSettings = useMemo<ChatSettings>(
    () => ({
      provider,
      model: effectiveModel,
      baseUrl,
    }),
    [baseUrl, effectiveModel, provider]
  );

  const selectedModelLabel =
    models.options.find((option) => option.value === effectiveModel)?.label ??
    (effectiveModel.split("/").at(-1) || (models.loading ? "Loading models…" : "Choose a model"));

  const sidebarSessionGroups = useMemo(
    () => groupSessionsByWorkspace(sessions, workspaceContext),
    [sessions, workspaceContext]
  );
  const projectSessionGroups = useMemo(
    () => sidebarSessionGroups.filter((group) => group.workspacePath !== null),
    [sidebarSessionGroups]
  );
  const localSessionGroup = useMemo(
    () => sidebarSessionGroups.find((group) => group.workspacePath === null),
    [sidebarSessionGroups]
  );

  const submitPrompt = async (message: PromptInputMessage) => {
    const text = message.text.trim();
    const allAttachments =
      message.files
        ?.map<ChatAttachment | null>((file) => {
          if (!file.url) {
            return null;
          }

          return {
            filename: file.filename,
            mediaType: file.mediaType ?? "application/octet-stream",
            url: file.url,
          };
        })
        .filter((file): file is ChatAttachment => file !== null) ?? [];

    const failedBlobs = allAttachments.filter((a) => a.url.startsWith("blob:"));
    if (failedBlobs.length > 0) {
      toast.error(
        `${failedBlobs.length} attachment(s) could not be processed and were skipped.`
      );
    }
    const attachments = allAttachments.filter((a) => !a.url.startsWith("blob:"));

    if (!text && attachments.length === 0) {
      return;
    }

    const skillName = text.match(/^\/(\S+)/)?.[1];
    const skill = skills.find((item) => item.name === skillName);

    setChatStatus("submitted");
    setInput("");
    const assistantId = crypto.randomUUID();
    activeAssistantMessageIdRef.current = null;
    clientRequestIdRef.current = assistantId;

    setMessages((current) => [
      ...current,
      { id: crypto.randomUUID(), role: "user", content: text, attachments },
      {
        id: assistantId,
        role: "assistant",
        pending: true,
        content: "",
      },
    ]);

    try {
      const result = await window.glass.sendChatMessage({
        clientRequestID: assistantId,
        attachments,
        permissionMode,
        planMode,
        text,
        skillPath: skill?.path,
        sessionID: opencodeSessionId,
        settings: chatSettings,
      });

      // The person may have opened another chat in the meantime.
      if (clientRequestIdRef.current === assistantId) {
        replaceCurrentHistoryEntry({
          sessionID: result.sessionID,
          workspacePath: workspaceContext.hasWorkspace ? workspaceContext.path : null,
        });
      }
      void refreshSessions();
      void refreshStatus();
    } catch (error) {
      setMessages((current) =>
        current.map((chatMessage) =>
          chatMessage.id === assistantId
            ? {
                ...chatMessage,
                pending: false,
                content: endedReplyText("", { error: getErrorMessage(error) }),
              }
            : chatMessage
        )
      );
    } finally {
      setChatStatus("ready");
    }
  };

  const isStreaming = messages.some(
    (message) => message.role === "assistant" && message.pending
  );

  const canSaveAsSkill = Boolean(opencodeSessionId) && messages.length > 0 && !isStreaming;

  const closeChatDraft = useCallback(() => {
    // A draft that arrives after this is ignored.
    chatDraftRequestRef.current += 1;
    setChatDraft(null);
  }, []);

  const saveChatAsSkill = async () => {
    if (!opencodeSessionId) {
      return;
    }

    const request = (chatDraftRequestRef.current += 1);
    setChatDraft({ draft: null });
    setSkillsOpen(true);

    try {
      const draft = await window.glass.draftSkill({
        sessionID: opencodeSessionId,
        settings: chatSettings,
      });

      if (request === chatDraftRequestRef.current) {
        setChatDraft({ draft: { ...draft, scope: "personal" } });
      }
    } catch (error) {
      if (request === chatDraftRequestRef.current) {
        closeChatDraft();
        setSkillsOpen(false);
        toast.error(ipcErrorMessage(error));
      }
    }
  };

  const abortSession = useCallback(async () => {
    const sessionId = opencodeSessionIdRef.current;
    if (!sessionId) return;

    try {
      await window.glass.abortSession(sessionId);
    } catch {
      // best-effort
    }

    activeAssistantMessageIdRef.current = null;
    setMessages((current) => {
      const pendingIndex = findLastPendingAssistantIndex(current);
      if (pendingIndex === -1) return current;
      return current.map((message, index) =>
        index === pendingIndex ? { ...message, pending: false } : message
      );
    });
    setChatStatus("ready");
  }, []);

  const [deletingSessionId, setDeletingSessionId] = useState<string | null>(null);

  const deleteSession = useCallback(
    async (sessionId: string) => {
      try {
        await window.glass.deleteSession(sessionId);
      } catch (error) {
        toast.error(getErrorMessage(error));
        return;
      }

      if (opencodeSessionIdRef.current === sessionId) {
        startNewChat();
      }

      void refreshSessions();
    },
    [refreshSessions, startNewChat]
  );

  const renameSession = useCallback(
    async (sessionId: string, title: string) => {
      try {
        await window.glass.renameSession({ sessionID: sessionId, title });
      } catch (error) {
        toast.error(getErrorMessage(error));
        return;
      }

      void refreshSessions();
    },
    [refreshSessions]
  );

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      const mod = event.metaKey || event.ctrlKey;

      if (mod && event.key === "k") {
        event.preventDefault();
        setCommandOpen((open) => !open);
        return;
      }

      if (mod && event.key === "n") {
        event.preventDefault();
        startNewChat();
        return;
      }

      if (mod && event.key === "l") {
        event.preventDefault();
        document
          .querySelector<HTMLTextAreaElement>("textarea[name=message]")
          ?.focus();
        return;
      }

      if (mod && event.key === ",") {
        event.preventDefault();
        setSettingsOpen(true);
        return;
      }

      if (mod && event.key === "[") {
        event.preventDefault();
        setNavigationState((current) => {
          if (current.index <= 0) return current;
          const nextIndex = current.index - 1;
          void openView(current.history[nextIndex] ?? null);
          return { ...current, index: nextIndex };
        });
        return;
      }

      if (mod && event.key === "]") {
        event.preventDefault();
        setNavigationState((current) => {
          if (current.index >= current.history.length - 1) return current;
          const nextIndex = current.index + 1;
          void openView(current.history[nextIndex] ?? null);
          return { ...current, index: nextIndex };
        });
        return;
      }

      // In a text box these keys delete text.
      const typing =
        event.target instanceof HTMLElement && event.target.matches("input, textarea");

      if (mod && event.key === "Backspace" && !typing) {
        event.preventDefault();
        const sessionId = opencodeSessionIdRef.current;
        if (sessionId) {
          setDeletingSessionId(sessionId);
        }
        return;
      }

      if (event.key === "Escape") {
        void abortSession();
        return;
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [abortSession, openView, startNewChat]);

  const replyToRequest = (requestID: string, reply: () => Promise<void>) => {
    setAgentRequests((current) => removeRequest(current, requestID));
    reply().catch((error: unknown) => {
      toast.error(`Your answer did not reach the assistant: ${getErrorMessage(error)}`);
    });
  };

  const saveApiKey = async (apiKey: string) => {
    try {
      const secrets = await window.glass.setSecrets({ provider, apiKey });
      setSavedKeys(secrets.savedKeys);
      setApiKeyDraft("");
      return true;
    } catch (error) {
      toast.error(`Could not save your API key: ${getErrorMessage(error)}`);
      return false;
    }
  };

  const saveSettings = async () => {
    localStorage.setItem("glass.modelProvider", provider);
    localStorage.setItem("glass.demoModel", model);
    localStorage.setItem("glass.modelBaseUrl", baseUrl);

    if (!apiKeyDraft.trim() || (await saveApiKey(apiKeyDraft))) {
      setSettingsOpen(false);
    }
  };

  const changeProvider = (nextProvider: ModelProvider) => {
    setProvider(nextProvider);
    setApiKeyDraft("");
    setModel("");
    setBaseUrl(providerDefaults[nextProvider].baseUrl);
  };

  const changeModel = (nextModel: string) => {
    setModel(nextModel);
    localStorage.setItem("glass.demoModel", nextModel);
  };

  const modelMenu = (
    <ModelMenu
      error={models.error}
      label={selectedModelLabel}
      loading={models.loading}
      onChange={changeModel}
      options={models.options}
      value={effectiveModel}
    />
  );

  const changePermissionMode = (nextPermissionMode: PermissionMode) => {
    setPermissionMode(nextPermissionMode);
    localStorage.setItem("glass.permissionMode", nextPermissionMode);
  };

  const changePlanMode = (nextPlanMode: boolean) => {
    setPlanMode(nextPlanMode);
    localStorage.setItem("glass.planMode", String(nextPlanMode));
  };

  const toggleSidebar = () => {
    setSidebarCollapsed((current) => {
      const next = !current;
      localStorage.setItem("glass.sidebarCollapsed", String(next));
      return next;
    });
  };

  const toggleWorkspacesCollapsed = () => {
    setWorkspacesCollapsed((current) => {
      const next = !current;
      localStorage.setItem("glass.workspacesCollapsed", String(next));
      return next;
    });
  };

  const toggleChatsCollapsed = () => {
    setChatsCollapsed((current) => {
      const next = !current;
      localStorage.setItem("glass.chatsCollapsed", String(next));
      return next;
    });
  };

  const { work, refresh: refreshWork } = useSessionWork(opencodeSessionId);
  // Files and the browser share the space beside the chat.
  const [sidePanel, setSidePanel] = useState<"files" | "browser" | null>(null);
  const workOpen = sidePanel === "files";
  const showBrowser = useCallback(() => setSidePanel("browser"), []);
  const browser = useBrowser(showBrowser);
  const [selectedFile, setSelectedFile] = useState<string | null>(null);
  // The message undo last put back in the prompt box, so restoring can clear it.
  const undoneText = useRef("");

  const showFile = (filePath: string | null) => {
    setSelectedFile(filePath);
    setSidePanel("files");
  };

  const reloadChat = async () => {
    if (!opencodeSessionId) return;
    await openView({
      sessionID: opencodeSessionId,
      workspacePath: workspaceContext.hasWorkspace ? workspaceContext.path : null,
    });
    await refreshWork();
  };

  const undoFrom = async (messageID: string) => {
    if (!opencodeSessionId) return;
    try {
      const { text } = await window.glass.undoFrom({
        sessionID: opencodeSessionId,
        messageID,
      });
      await reloadChat();
      const previous = undoneText.current;
      undoneText.current = text;
      setInput((current) => (!current || current === previous ? text : current));
    } catch (error) {
      toast.error(getErrorMessage(error));
    }
  };

  const redo = async () => {
    if (!opencodeSessionId) return;
    try {
      await window.glass.redo(opencodeSessionId);
      await reloadChat();
      setInput((current) => (current === undoneText.current ? "" : current));
    } catch (error) {
      toast.error(getErrorMessage(error));
    }
  };

  const enableUndo = async () => {
    try {
      await window.glass.enableUndo();
      await Promise.all([refreshWork(), refreshWorkspaceContext()]);
      toast.success("Undo is on for new changes in this folder.");
    } catch (error) {
      toast.error(getErrorMessage(error));
    }
  };

  const undoneNotice =
    work && work.undoneMessages > 0 && !isStreaming ? (
      <UndoneNotice count={work.undoneMessages} onRedo={() => void redo()} />
    ) : null;

  const canNavigateBack = navigationState.index > 0;
  const canNavigateForward = navigationState.index < navigationState.history.length - 1;

  const navigateBack = useCallback(async () => {
    if (!canNavigateBack) {
      return;
    }

    const nextIndex = navigationState.index - 1;
    const nextView = navigationState.history[nextIndex];
    setNavigationState((current) => ({ ...current, index: nextIndex }));
    await openView(nextView);
  }, [canNavigateBack, navigationState, openView]);

  const navigateForward = useCallback(async () => {
    if (!canNavigateForward) {
      return;
    }

    const nextIndex = navigationState.index + 1;
    const nextView = navigationState.history[nextIndex];
    setNavigationState((current) => ({ ...current, index: nextIndex }));
    await openView(nextView);
  }, [canNavigateForward, navigationState, openView]);

  return (
    <TooltipProvider>
      <div className="flex h-screen overflow-hidden bg-background">
          <aside
            className={cn(
              "flex shrink-0 flex-col bg-sidebar text-sm",
              sidebarCollapsed
                ? "invisible w-0 overflow-hidden"
                : "w-66 border-r"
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
                      className="text-muted-foreground disabled:opacity-35"
                      disabled={!canNavigateBack}
                      onClick={() => void navigateBack()}
                      size="icon-sm"
                      aria-label="Back"
                      title="Back"
                      variant="ghost"
                    >
                      <ChevronDown className="size-4 rotate-90" />
                    </Button>
                    <Button
                      className="text-muted-foreground disabled:opacity-35"
                      disabled={!canNavigateForward}
                      onClick={() => void navigateForward()}
                      size="icon-sm"
                      aria-label="Forward"
                      title="Forward"
                      variant="ghost"
                    >
                      <ChevronDown className="size-4 -rotate-90" />
                    </Button>
                  </>
                )}
                <Button
                  aria-label={sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}
                  className="text-muted-foreground"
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

            <nav className="space-y-px px-2.5 pt-1">
              {primaryNavItems.map((item) => (
                  <button
                    key={item.label}
                    className={cn(
                      "flex w-full cursor-pointer items-center rounded-lg font-medium hover:bg-hover",
                      "gap-2.5 px-2.5 py-2 text-left"
                    )}
                    onClick={() => {
                      if (item.label === "New chat") {
                        startNewChat();
                      } else if (item.label === "Search") {
                        setCommandOpen(true);
                      } else if (item.label === "Plugins") {
                        setConnectionsView("list");
                      } else if (item.label === "Skills") {
                        setSkillsOpen(true);
                      } else if (item.label === "Automations") {
                        setAutomationsOpen(true);
                      } else if (item.label === "Memory") {
                        setMemoryOpen(true);
                      }
                    }}
                    type="button"
                  >
                    <item.icon className="size-4 text-muted-foreground" />
                    {item.label}
                  </button>
              ))}
            </nav>

            {!sidebarCollapsed && (
              <>
                <div className="mt-5 min-h-0 flex-1 overflow-y-auto px-2.5">
                  <div className="space-y-6 pb-4">
                    <section>
                      <div className="mb-1 flex h-6 items-center justify-between pr-1 pl-2.5 text-xs font-medium text-muted-foreground">
                        <button
                          aria-expanded={!workspacesCollapsed}
                          className="flex min-w-0 flex-1 cursor-pointer items-center gap-1 text-left"
                          onClick={toggleWorkspacesCollapsed}
                          type="button"
                        >
                          <span>Workspaces</span>
                          <ChevronDown
                            className={cn(
                              "size-3 shrink-0 transition-transform",
                              workspacesCollapsed && "-rotate-90"
                            )}
                          />
                        </button>
                        <button
                          aria-label="Add workspace folder"
                          className="grid size-6 cursor-pointer place-items-center rounded-md hover:bg-hover hover:text-foreground"
                          title="Add workspace folder"
                          onClick={() => void chooseWorkspace()}
                          type="button"
                        >
                          <FolderPlus className="size-4" />
                        </button>
                      </div>
                      {!workspacesCollapsed && (
                        <div className="space-y-1">
                          {projectSessionGroups.map((group) => (
                            <SidebarProjectGroup
                              activeSessionId={opencodeSessionId}
                              collapsed={collapsedProjects.has(group.key)}
                              deleteSession={setDeletingSessionId}
                              isActiveProject={
                                workspaceContext.path === group.workspacePath
                              }
                              isStreaming={isStreaming}
                              key={group.key}
                              loadSession={loadSession}
                              renameSession={renameSession}
                              sessions={group.sessions}
                              title={group.title}
                              toggleCollapsed={() => toggleProjectCollapsed(group.key)}
                              workspacePath={group.workspacePath}
                            />
                          ))}
                        </div>
                      )}
                    </section>

                    <SidebarSessionGroup
                      activeSessionId={opencodeSessionId}
                      collapsed={chatsCollapsed}
                      deleteSession={setDeletingSessionId}
                      isStreaming={isStreaming}
                      loadSession={loadSession}
                      renameSession={renameSession}
                      sessions={localSessionGroup?.sessions ?? []}
                      title="Chats"
                      toggleCollapsed={toggleChatsCollapsed}
                    />
                  </div>
                </div>
              </>
            )}

            {sidebarCollapsed && <div className="min-h-0 flex-1" />}

            <div
              className={cn(
                "mt-auto border-t p-2.5",
                sidebarCollapsed && "hidden"
              )}
            >
              <div
                className={cn(
                  "flex gap-1.5",
                  sidebarCollapsed ? "flex-col items-center" : "flex-col"
                )}
              >
                <Dialog open={settingsOpen} onOpenChange={setSettingsOpen}>
                  <DialogTrigger asChild>
                    <Button
                      className="h-9 w-full justify-start gap-2.5 px-2.5"
                      variant="ghost"
                    >
                      <Settings className="size-4 text-muted-foreground" />
                      Settings
                    </Button>
                  </DialogTrigger>
                <DialogContent className="max-h-[82vh] overflow-y-auto sm:max-w-xl">
                  <DialogHeader>
                    <DialogTitle>Settings</DialogTitle>
                    <DialogDescription>
                      API keys are encrypted with your system keychain and stay on this computer.
                    </DialogDescription>
                  </DialogHeader>
                  <div className="space-y-6 py-2">
                    <section className="space-y-3">
                      <h3 className="font-semibold">Appearance</h3>
                      <div className="flex items-center justify-between">
                        <Label htmlFor="theme">Theme</Label>
                        <Select
                          onValueChange={(value) => setTheme(value as Theme)}
                          value={theme}
                        >
                          <SelectTrigger className="w-44" id="theme">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="system">Match system</SelectItem>
                            <SelectItem value="light">Light</SelectItem>
                            <SelectItem value="dark">Dark</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                    </section>

                    <div className="border-t" />

                    <section className="space-y-3">
                      <h3 className="font-semibold">AI provider</h3>
                      <div className="space-y-2">
                        <Label htmlFor="provider">Model provider</Label>
                        <Select
                          onValueChange={(value) =>
                            changeProvider(value as ModelProvider)
                          }
                          value={provider}
                        >
                          <SelectTrigger className="w-full" id="provider">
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
                          onChange={(event) => setApiKeyDraft(event.target.value)}
                          placeholder={
                            savedKeys[provider]
                              ? "Saved. Type a new key to replace it."
                              : providerDefaults[provider].keyPlaceholder
                          }
                          type="password"
                          value={apiKeyDraft}
                        />
                        {savedKeys[provider] && (
                          <Button
                            className="-ml-2.5"
                            onClick={() => void saveApiKey("")}
                            size="sm"
                            variant="ghost"
                          >
                            Remove saved key
                          </Button>
                        )}
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="model">Default model</Label>
                        <Input
                          id="model"
                          list="model-options"
                          onChange={(event) => setModel(event.target.value)}
                          placeholder={models.defaultModel ?? "Model name"}
                          value={model}
                        />
                        <datalist id="model-options">
                          {models.options.map((option) => (
                            <option key={option.value} label={option.label} value={option.value} />
                          ))}
                        </datalist>
                        <p className="text-xs text-muted-foreground" role="status">
                          {models.loading
                            ? "Loading models…"
                            : (models.error ?? `${models.options.length} models available.`)}
                        </p>
                      </div>
                      {provider === "custom" && (
                        <div className="space-y-2">
                          <Label htmlFor="base-url">Base URL</Label>
                          <Input
                            id="base-url"
                            onChange={(event) => setBaseUrl(event.target.value)}
                            placeholder="https://api.example.com/v1"
                            value={baseUrl}
                          />
                          <div className="flex gap-2">
                            {localServers.map((server) => (
                              <Button
                                key={server.baseUrl}
                                onClick={() => {
                                  setBaseUrl(server.baseUrl);
                                  setModel("");
                                }}
                                size="sm"
                                variant="outline"
                              >
                                Use {server.label}
                              </Button>
                            ))}
                          </div>
                        </div>
                      )}
                    </section>

                    <div className="border-t" />

                    <section className="space-y-3">
                      <h3 className="font-semibold">Permissions</h3>
                      <div className="flex items-center justify-between">
                        <div>
                          <Label htmlFor="permission-mode">Default permission mode</Label>
                          <p className="mt-1.5 text-xs text-muted-foreground">When Glass asks before it acts</p>
                        </div>
                        <Select
                          onValueChange={(value) => changePermissionMode(value as PermissionMode)}
                          value={permissionMode}
                        >
                          <SelectTrigger className="w-44" id="permission-mode">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {(Object.keys(permissionOptions) as PermissionMode[]).map(
                              (option) => (
                                <SelectItem key={option} value={option}>
                                  {permissionOptions[option].label}
                                </SelectItem>
                              )
                            )}
                          </SelectContent>
                        </Select>
                      </div>
                      <div className="flex items-center justify-between">
                        <div>
                          <Label htmlFor="plan-mode">Plan mode</Label>
                          <p className="mt-1.5 text-xs text-muted-foreground">Glass plans the work and changes nothing</p>
                        </div>
                        <Switch checked={planMode} id="plan-mode" onCheckedChange={changePlanMode} />
                      </div>
                    </section>

                    <div className="border-t" />

                    <section className="space-y-3">
                      <h3 className="font-semibold">Runtime</h3>
                      <div className="rounded-lg bg-muted p-3 text-xs break-words text-muted-foreground">
                        Runs from{" "}
                        <span className="font-mono">
                          {runtimeStatus?.check?.path ?? "…"}
                        </span>
                      </div>
                      <RuntimeLogs logs={runtimeStatus?.logs ?? []} />
                    </section>
                  </div>
                  <DialogFooter>
                    <Button onClick={() => void saveSettings()}>
                      Save settings
                    </Button>
                  </DialogFooter>
                </DialogContent>
              </Dialog>
              </div>
            </div>
          </aside>

          <main className="@container relative flex min-w-0 flex-1 flex-col overflow-hidden bg-background">
            <header
              className="absolute left-0 right-0 top-0 z-10 flex h-14 items-center justify-between bg-background px-3"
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
                      className="text-muted-foreground"
                      onClick={toggleSidebar}
                      size="icon-sm"
                      title="Expand sidebar"
                      variant="ghost"
                    >
                      <PanelLeftOpen className="size-4" />
                    </Button>
                    <Button
                      className="text-muted-foreground disabled:opacity-35"
                      disabled={!canNavigateBack}
                      onClick={() => void navigateBack()}
                      size="icon-sm"
                      aria-label="Back"
                      title="Back"
                      variant="ghost"
                    >
                      <ChevronDown className="size-4 rotate-90" />
                    </Button>
                    <Button
                      className="text-muted-foreground disabled:opacity-35"
                      disabled={!canNavigateForward}
                      onClick={() => void navigateForward()}
                      size="icon-sm"
                      aria-label="Forward"
                      title="Forward"
                      variant="ghost"
                    >
                      <ChevronDown className="size-4 -rotate-90" />
                    </Button>
                    <Button
                      className="text-muted-foreground"
                      onClick={() => startNewChat()}
                      size="icon-sm"
                      aria-label="New chat"
                      title="New chat"
                      variant="ghost"
                    >
                      <SquarePen className="size-4" />
                    </Button>
                  </>
                )}
              </div>
              <div className="flex items-center gap-1" style={windowNoDragStyle}>
                {canSaveAsSkill && (
                  <Button
                    className="text-muted-foreground"
                    onClick={() => void saveChatAsSkill()}
                    size="sm"
                    title="Turn this chat into steps you can reuse"
                    variant="ghost"
                  >
                    <BookmarkPlus className="size-4" />
                    <span className="@max-lg:sr-only">Save as skill</span>
                  </Button>
                )}
                {runtimeStatus && !runtimeStatus.check?.installed && (
                  <Badge variant="destructive">Missing runtime</Badge>
                )}
                <SpendingButton sessionID={opencodeSessionId} />
                <Button
                  aria-label="Browser"
                  aria-pressed={sidePanel === "browser"}
                  className="text-muted-foreground"
                  onClick={() => setSidePanel(sidePanel === "browser" ? null : "browser")}
                  size="icon-sm"
                  title="Browser"
                  variant="ghost"
                >
                  <Globe className="size-4" />
                </Button>
                {opencodeSessionId && (
                  <Button
                    aria-label="Files"
                    aria-pressed={workOpen}
                    className="text-muted-foreground"
                    onClick={() => setSidePanel(workOpen ? null : "files")}
                    size="sm"
                    title="Files from this chat"
                    variant="ghost"
                  >
                    <PanelRight className="size-4" />
                    {work && work.files.length > 0 ? work.files.length : null}
                  </Button>
                )}
                {!runtimeStatus?.running && (
                  <Button
                    onClick={startRuntime}
                    size="sm"
                    variant="outline"
                  >
                    <Zap className="size-4" />
                    Start
                  </Button>
                )}
              </div>
            </header>

            {messages.length > 0 || loadingView ? (
              <Conversation key={opencodeSessionId ?? "new"} className="min-h-0 flex-1 pt-14">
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
                          <AssistantMessageParts directory={workspaceContext.directory} message={message} />
                        ) : (
                          <UserMessageParts message={message} />
                        )}
                      </MessageContent>
                      {work?.turns.map((turn) =>
                        turn.assistantMessageIDs.at(-1) === message.id &&
                        !(isStreaming && message.id === messages.at(-1)?.id) ? (
                          <TurnFiles
                            disabled={isStreaming}
                            isLatest={message.id === messages.at(-1)?.id}
                            key={turn.messageID}
                            onOpen={showFile}
                            onShowAll={() => showFile(null)}
                            onUndo={() => void undoFrom(turn.messageID)}
                            turn={turn}
                          />
                        ) : null
                      )}
                    </Message>
                  ))}
                </ConversationContent>
                <ConversationScrollButton />
              </Conversation>
            ) : (
              <div className="flex flex-1 flex-col items-center justify-center px-6 pt-14">
                <div className="w-full max-w-[730px]">
                  <h1 className="mb-8 text-center text-3xl leading-tight font-semibold tracking-[-0.02em]">
                    What should Glass help with today?
                  </h1>
                  {undoneNotice && <div className="mb-3">{undoneNotice}</div>}
                  <PromptBox
                    chatStatus={chatStatus}
                    chooseWorkspace={chooseWorkspace}
                    clearWorkspace={clearWorkspace}
                    input={input}
                    isStreaming={isStreaming}
                    modelMenu={modelMenu}
                    onStop={abortSession}
                    openPlugins={() => setConnectionsView("list")}
                    permissionMode={permissionMode}
                    planMode={planMode}
                    runtimeCopy={runtimeCopy}
                    setPermissionMode={changePermissionMode}
                    setPlanMode={changePlanMode}
                    setInput={setInput}
                    selectWorkspace={selectWorkspace}
                    skills={skills}
                    submitPrompt={submitPrompt}
                    switchWorkspaceBranch={switchWorkspaceBranch}
                    workspaceContext={workspaceContext}
                  />
                  <IntegrationCards connections={connections} onOpen={setConnectionsView} />
                </div>
              </div>
            )}

            {(messages.length > 0 || loadingView) && (
              <div className="mx-auto grid w-full max-w-3xl gap-2 px-6 pb-5">
                {undoneNotice}
                <PromptBox
                  chatStatus={chatStatus}
                  chooseWorkspace={chooseWorkspace}
                  clearWorkspace={clearWorkspace}
                  input={input}
                  isStreaming={isStreaming}
                  modelMenu={modelMenu}
                  onStop={abortSession}
                  openPlugins={() => setConnectionsView("list")}
                  permissionMode={permissionMode}
                  planMode={planMode}
                  runtimeCopy={runtimeCopy}
                  setPermissionMode={changePermissionMode}
                  setPlanMode={changePlanMode}
                  setInput={setInput}
                  selectWorkspace={selectWorkspace}
                  skills={skills}
                  submitPrompt={submitPrompt}
                  switchWorkspaceBranch={switchWorkspaceBranch}
                  workspaceContext={workspaceContext}
                />
              </div>
            )}
          </main>
          {sidePanel === "browser" && (
            <BrowserPanel onClose={() => setSidePanel(null)} state={browser} />
          )}
          {workOpen && opencodeSessionId && (
            <WorkPanel
              onClose={() => setSidePanel(null)}
              onEnableUndo={() => void enableUndo()}
              onSelect={setSelectedFile}
              selectedPath={selectedFile}
              work={work}
            />
          )}
      </div>
      <CommandPalette
        abortSession={abortSession}
        canNavigateBack={canNavigateBack}
        canNavigateForward={canNavigateForward}
        deleteSession={setDeletingSessionId}
        isStreaming={isStreaming}
        loadSession={loadSession}
        navigateBack={navigateBack}
        navigateForward={navigateForward}
        onOpenChange={setCommandOpen}
        open={commandOpen}
        opencodeSessionId={opencodeSessionId}
        sessions={sessions}
        sidebarCollapsed={sidebarCollapsed}
        startNewChat={startNewChat}
        isDark={isDark}
        setTheme={setTheme}
        toggleSidebar={toggleSidebar}
        setMemoryOpen={setMemoryOpen}
        setSettingsOpen={setSettingsOpen}
        saveChatAsSkill={canSaveAsSkill ? saveChatAsSkill : undefined}
        setSkillsOpen={setSkillsOpen}
      />
      <DeleteChatDialog
        onClose={() => setDeletingSessionId(null)}
        onDelete={deleteSession}
        session={sessions.find((session) => session.id === deletingSessionId)}
      />
      <RequestDialog
        browserUrl={browser.url}
        directory={workspaceContext.directory}
        chatTitle={
          sessions.find((session) => session.id === agentRequests[0]?.sessionID)?.title
        }
        onAnswer={(requestID, answers) =>
          replyToRequest(requestID, () => window.glass.replyQuestion({ requestID, answers }))
        }
        onPermission={(requestID, reply) =>
          replyToRequest(requestID, () => window.glass.replyPermission({ requestID, reply }))
        }
        connections={connections}
        request={agentRequests[0]}
      />
      <ConnectionsDialog
        connections={connections}
        onViewChange={setConnectionsView}
        run={runConnectionAction}
        view={connectionsView}
      />
      <AutomationsDialog
        modelSettings={chatSettings}
        onOpenChange={setAutomationsOpen}
        onOpenRun={openAutomationRun}
        open={automationsOpen}
        workspaceContext={workspaceContext}
      />
      <SkillsDialog
        chatDraft={chatDraft}
        hasWorkspace={workspaceContext.hasWorkspace}
        onOpenChange={setSkillsOpen}
        onChatDraftClose={closeChatDraft}
        onUse={pickSkill}
        open={skillsOpen}
        refresh={refreshSkills}
        skills={skills}
      />
      <MemoryDialog
        onOpenChange={setMemoryOpen}
        open={memoryOpen}
        workspace={workspaceContext}
      />
      <Toaster
        // The browser page is drawn over the window, so it would hide messages on its side.
        position={sidePanel === "browser" ? "bottom-left" : "bottom-right"}
        theme={theme}
        toastOptions={{
          className:
            "rounded-xl! border-transparent! bg-popover! font-sans text-sm! text-popover-foreground! shadow-floating!",
        }}
      />
    </TooltipProvider>
  );
}

function DeleteChatDialog({
  onClose,
  onDelete,
  session,
}: {
  onClose: () => void;
  onDelete: (sessionId: string) => Promise<void>;
  session: SidebarSession | undefined;
}) {
  return (
    <Dialog onOpenChange={(open) => !open && onClose()} open={Boolean(session)}>
      <DialogContent onEscapeKeyDown={(event) => event.stopPropagation()} showCloseButton={false}>
        <DialogHeader>
          <DialogTitle>Delete this chat?</DialogTitle>
          <DialogDescription>
            “{session?.title || "Untitled chat"}” will be gone for good. Files it made stay where
            they are.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button onClick={onClose} variant="outline">
            Cancel
          </Button>
          <Button
            onClick={() => {
              if (session) void onDelete(session.id);
              onClose();
            }}
            variant="destructive"
          >
            Delete chat
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function SidebarSessionRow({
  active,
  deleteSession,
  isStreaming,
  loadSession,
  renameSession,
  session,
}: {
  active: boolean;
  deleteSession: (sessionId: string) => void;
  isStreaming: boolean;
  loadSession: (session: SidebarSession) => Promise<void>;
  renameSession: (sessionId: string, title: string) => Promise<void>;
  session: SidebarSession;
}) {
  const [editing, setEditing] = useState(false);
  const [editValue, setEditValue] = useState(session.title);
  const inputRef = useRef<HTMLInputElement>(null);

  const commitRename = () => {
    const trimmed = editValue.trim();
    setEditing(false);
    if (trimmed && trimmed !== session.title) {
      void renameSession(session.id, trimmed);
    }
  };

  useEffect(() => {
    if (editing) {
      inputRef.current?.focus();
      inputRef.current?.select();
    }
  }, [editing]);

  if (editing) {
    return (
      <div
        className={cn(
          "flex w-full items-center rounded-lg px-2.5 py-1.5 ring-2 ring-ring",
          active
            ? "bg-selected"
            : "bg-muted"
        )}
      >
        <input
          aria-label="Chat name"
          className="min-w-0 flex-1 bg-transparent text-foreground outline-none"
          onBlur={commitRename}
          onChange={(event) => setEditValue(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") commitRename();
            if (event.key === "Escape") setEditing(false);
          }}
          ref={inputRef}
          value={editValue}
        />
      </div>
    );
  }

  const title = session.title || "Untitled chat";
  const working = active && isStreaming;

  return (
    <div
      className={cn(
        "group relative flex w-full items-center rounded-lg",
        active ? "bg-selected" : "hover:bg-hover"
      )}
    >
      <button
        aria-current={active || undefined}
        className="flex min-w-0 flex-1 cursor-pointer items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left"
        onClick={() => void loadSession(session)}
        onDoubleClick={() => {
          setEditValue(session.title);
          setEditing(true);
        }}
        title={title}
        type="button"
      >
        <span className="min-w-0 truncate">{title}</span>
        {working ? (
          <Loader2
            aria-label="Working"
            className="size-3.5 shrink-0 animate-spin text-muted-foreground"
          />
        ) : (
          <span className="shrink-0 text-xs text-muted-foreground tabular-nums group-focus-within:opacity-0 group-hover:opacity-0">
            {formatRelativeTime(session.updatedAt)}
          </span>
        )}
      </button>
      {!working && (
        <button
          aria-label={`Delete ${title}`}
          className="absolute right-1 grid size-6 cursor-pointer place-items-center rounded-md text-muted-foreground opacity-0 group-focus-within:opacity-100 group-hover:opacity-100 hover:text-destructive"
          onClick={() => deleteSession(session.id)}
          title="Delete chat"
          type="button"
        >
          <Trash2 className="size-3.5" />
        </button>
      )}
    </div>
  );
}

function SidebarSessionGroup({
  activeSessionId,
  collapsed,
  deleteSession,
  isStreaming,
  loadSession,
  renameSession,
  sessions,
  title,
  toggleCollapsed,
}: {
  activeSessionId: string | null;
  collapsed: boolean;
  deleteSession: (sessionId: string) => void;
  isStreaming: boolean;
  loadSession: (session: SidebarSession) => Promise<void>;
  renameSession: (sessionId: string, title: string) => Promise<void>;
  sessions: SidebarSession[];
  title: string;
  toggleCollapsed: () => void;
}) {
  return (
    <section>
      <div className="mb-1 flex h-6 items-center justify-between pr-1 pl-2.5 text-xs font-medium text-muted-foreground">
        <button
          aria-expanded={!collapsed}
          className="flex min-w-0 flex-1 cursor-pointer items-center gap-1 text-left"
          onClick={toggleCollapsed}
          type="button"
        >
          <span className="min-w-0 truncate">{title}</span>
          <ChevronDown
            className={cn(
              "size-3 shrink-0 transition-transform",
              collapsed && "-rotate-90"
            )}
          />
        </button>
      </div>
      {!collapsed && (
        <div className="space-y-px">
          {sessions.length === 0 ? (
            <div className="px-2.5 py-1.5 text-muted-foreground">
              No chats yet
            </div>
          ) : (
            sessions.map((session) => (
              <SidebarSessionRow
                active={session.id === activeSessionId}
                deleteSession={deleteSession}
                isStreaming={session.id === activeSessionId && isStreaming}
                key={`${session.workspacePath ?? "local"}-${session.id}`}
                loadSession={loadSession}
                renameSession={renameSession}
                session={session}
              />
            ))
          )}
        </div>
      )}
    </section>
  );
}

function SidebarProjectGroup({
  activeSessionId,
  collapsed,
  deleteSession,
  isActiveProject,
  isStreaming,
  loadSession,
  renameSession,
  sessions,
  title,
  toggleCollapsed,
  workspacePath,
}: {
  activeSessionId: string | null;
  collapsed: boolean;
  deleteSession: (sessionId: string) => void;
  isActiveProject: boolean;
  isStreaming: boolean;
  loadSession: (session: SidebarSession) => Promise<void>;
  renameSession: (sessionId: string, title: string) => Promise<void>;
  sessions: SidebarSession[];
  title: string;
  toggleCollapsed: () => void;
  workspacePath: string | null;
}) {
  if (!workspacePath) {
    return null;
  }

  return (
    <section className="space-y-0.5">
      <button
        className={cn(
          "flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left hover:bg-hover",
          isActiveProject
            ? "text-foreground"
            : "text-muted-foreground"
        )}
        aria-expanded={!collapsed}
        onClick={toggleCollapsed}
        title={workspacePath}
        type="button"
      >
        {collapsed
          ? <Folder className="size-4 shrink-0 text-muted-foreground" />
          : <FolderOpen className="size-4 shrink-0 text-muted-foreground" />
        }
        <span className="min-w-0 flex-1 truncate font-medium">{title}</span>
        <ChevronDown
          className={cn(
            "size-3.5 shrink-0 text-muted-foreground transition-transform",
            collapsed && "-rotate-90"
          )}
        />
      </button>
      {!collapsed && (
        <div className="space-y-px pl-6.5">
          {sessions.map((session) => (
            <SidebarSessionRow
              active={session.id === activeSessionId}
              deleteSession={deleteSession}
              isStreaming={session.id === activeSessionId && isStreaming}
              key={`${session.workspacePath ?? "local"}-${session.id}`}
              loadSession={loadSession}
              renameSession={renameSession}
              session={session}
            />
          ))}
        </div>
      )}
    </section>
  );
}

function CommandPalette({
  abortSession,
  canNavigateBack,
  canNavigateForward,
  deleteSession,
  isStreaming,
  loadSession,
  navigateBack,
  navigateForward,
  onOpenChange,
  open,
  opencodeSessionId,
  sessions,
  sidebarCollapsed,
  startNewChat,
  isDark,
  setTheme,
  toggleSidebar,
  saveChatAsSkill,
  setMemoryOpen,
  setSettingsOpen,
  setSkillsOpen,
}: {
  abortSession: () => Promise<void>;
  canNavigateBack: boolean;
  canNavigateForward: boolean;
  deleteSession: (sessionId: string) => void;
  isStreaming: boolean;
  loadSession: (session: SidebarSession) => Promise<void>;
  navigateBack: () => Promise<void>;
  navigateForward: () => Promise<void>;
  onOpenChange: (open: boolean) => void;
  open: boolean;
  opencodeSessionId: string | null;
  sessions: SidebarSession[];
  sidebarCollapsed: boolean;
  startNewChat: () => void;
  isDark: boolean;
  setTheme: (theme: Theme) => void;
  toggleSidebar: () => void;
  saveChatAsSkill?: () => Promise<void>;
  setMemoryOpen: (open: boolean) => void;
  setSettingsOpen: (open: boolean) => void;
  setSkillsOpen: (open: boolean) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="top-[18%] translate-y-0 overflow-hidden p-0 sm:max-w-lg"
        showCloseButton={false}
      >
        <DialogHeader className="sr-only">
          <DialogTitle>Search</DialogTitle>
          <DialogDescription>Search chats and commands</DialogDescription>
        </DialogHeader>
        <Command>
          <CommandInput placeholder="Search chats and commands" />
          <CommandList>
            <CommandEmpty>Nothing matches your search.</CommandEmpty>
            <CommandGroup heading="Chat">
              <CommandItem
                onSelect={() => {
                  onOpenChange(false);
                  startNewChat();
                }}
              >
                <Plus className="size-4" />
                New chat
                <CommandShortcut>⌘N</CommandShortcut>
              </CommandItem>
              <CommandItem
                onSelect={() => {
                  onOpenChange(false);
                  document
                    .querySelector<HTMLTextAreaElement>("textarea[name=message]")
                    ?.focus();
                }}
              >
                <MessageSquare className="size-4" />
                Focus prompt
                <CommandShortcut>⌘L</CommandShortcut>
              </CommandItem>
              {isStreaming && (
                <CommandItem
                  onSelect={() => {
                    onOpenChange(false);
                    void abortSession();
                  }}
                >
                  <Square className="size-4" />
                  Stop generating
                  <CommandShortcut>Esc</CommandShortcut>
                </CommandItem>
              )}
            </CommandGroup>
            <CommandGroup heading="Navigation">
              <CommandItem
                disabled={!canNavigateBack}
                onSelect={() => {
                  onOpenChange(false);
                  void navigateBack();
                }}
              >
                <ChevronDown className="size-4 rotate-90" />
                Go back
                <CommandShortcut>⌘[</CommandShortcut>
              </CommandItem>
              <CommandItem
                disabled={!canNavigateForward}
                onSelect={() => {
                  onOpenChange(false);
                  void navigateForward();
                }}
              >
                <ChevronDown className="size-4 -rotate-90" />
                Go forward
                <CommandShortcut>⌘]</CommandShortcut>
              </CommandItem>
              <CommandItem
                onSelect={() => {
                  onOpenChange(false);
                  toggleSidebar();
                }}
              >
                {sidebarCollapsed ? (
                  <PanelLeftOpen className="size-4" />
                ) : (
                  <PanelLeftClose className="size-4" />
                )}
                {sidebarCollapsed ? "Show sidebar" : "Hide sidebar"}
              </CommandItem>
            </CommandGroup>
            <CommandGroup heading="Settings">
              <CommandItem
                onSelect={() => {
                  onOpenChange(false);
                  setSkillsOpen(true);
                }}
              >
                <BookOpen className="size-4" />
                Open skills
              </CommandItem>
              <CommandItem
                onSelect={() => {
                  onOpenChange(false);
                  setSettingsOpen(true);
                }}
              >
                <Settings className="size-4" />
                Open settings
                <CommandShortcut>⌘,</CommandShortcut>
              </CommandItem>
              <CommandItem
                onSelect={() => {
                  onOpenChange(false);
                  setMemoryOpen(true);
                }}
              >
                <Brain className="size-4" />
                Open memory
              </CommandItem>
              <CommandItem
                onSelect={() => {
                  onOpenChange(false);
                  setTheme(isDark ? "light" : "dark");
                }}
              >
                {isDark ? (
                  <Sun className="size-4" />
                ) : (
                  <Moon className="size-4" />
                )}
                {isDark ? "Switch to light mode" : "Switch to dark mode"}
              </CommandItem>
            </CommandGroup>
            {opencodeSessionId && (
              <CommandGroup heading="Session">
                {saveChatAsSkill && (
                  <CommandItem
                    onSelect={() => {
                      onOpenChange(false);
                      void saveChatAsSkill();
                    }}
                  >
                    <BookmarkPlus className="size-4" />
                    Save this chat as a skill
                  </CommandItem>
                )}
                <CommandItem
                  onSelect={() => {
                    onOpenChange(false);
                    deleteSession(opencodeSessionId);
                  }}
                >
                  <Trash2 className="size-4" />
                  Delete current chat
                  <CommandShortcut>⌘⌫</CommandShortcut>
                </CommandItem>
              </CommandGroup>
            )}
            {sessions.length > 0 && (
              <CommandGroup heading="Recent chats">
                {sessions.map((session) => (
                  <CommandItem
                    key={session.id}
                    onSelect={() => {
                      onOpenChange(false);
                      void loadSession(session);
                    }}
                  >
                    <MessageSquare className="size-4" />
                    <span className="truncate">{session.title || "Untitled chat"}</span>
                  </CommandItem>
                ))}
              </CommandGroup>
            )}
          </CommandList>
        </Command>
      </DialogContent>
    </Dialog>
  );
}

function PromptBox({
  openPlugins,
  chatStatus,
  chooseWorkspace,
  clearWorkspace,
  input,
  isStreaming,
  modelMenu,
  onStop,
  permissionMode,
  planMode,
  runtimeCopy,
  setPermissionMode,
  setPlanMode,
  setInput,
  selectWorkspace,
  skills,
  submitPrompt,
  switchWorkspaceBranch,
  workspaceContext,
}: {
  openPlugins: () => void;
  chatStatus: "ready" | "submitted";
  chooseWorkspace: () => Promise<void>;
  clearWorkspace: () => Promise<void>;
  input: string;
  isStreaming: boolean;
  modelMenu: ReactNode;
  onStop: () => void;
  permissionMode: PermissionMode;
  planMode: boolean;
  runtimeCopy: string;
  setPermissionMode: (value: PermissionMode) => void;
  setPlanMode: (value: boolean) => void;
  setInput: (value: string) => void;
  selectWorkspace: (workspacePath: string) => Promise<void>;
  skills: Skill[];
  submitPrompt: (message: PromptInputMessage) => Promise<void>;
  switchWorkspaceBranch: (branch: string) => Promise<void>;
  workspaceContext: WorkspaceContext;
}) {
  const permissionLabel = permissionOptions[permissionMode].label;
  const PermissionIcon = permissionOptions[permissionMode].icon;
  const skillMenu = useSkillMenu({ input, setInput, skills });

  return (
    <div className="@container overflow-hidden rounded-2xl border border-transparent bg-card shadow-raised transition-shadow duration-150 ease-out focus-within:shadow-raised-hover">
      <PromptInput
        accept="image/*,.csv,.json,.md,.pdf,.txt"
        className="[&_[data-slot=input-group]]:rounded-none [&_[data-slot=input-group]]:border-0 [&_[data-slot=input-group]]:ring-0!"
        multiple
        onSubmit={submitPrompt}
      >
        <SkillMenu menu={skillMenu} />
        <PromptInputTextarea
          className="min-h-18 px-4 pt-3.5 pb-1 text-[0.9375rem] leading-normal"
          onChange={(event) => setInput(event.target.value)}
          onKeyDown={skillMenu.onKeyDown}
          placeholder="Ask Glass anything. Type / to use a skill"
          value={input}
        />
        <PromptAttachments />
        <PromptInputFooter className="px-2.5 pt-1 pb-2.5">
          <PromptInputTools className="gap-0.5">
            <PromptInputActionMenu>
              <PromptInputActionMenuTrigger
                aria-label="Add files and options"
                className="text-muted-foreground"
                type="button"
                variant="ghost"
              >
                <Plus className="size-4" />
              </PromptInputActionMenuTrigger>
              <PromptInputActionMenuContent className="w-64">
                <PromptInputActionAddAttachments
                  label="Add photos & files"
                />
                <DropdownMenuSeparator />
                <PromptInputActionMenuItem
                  onSelect={(event) => {
                    event.preventDefault();
                    setPlanMode(!planMode);
                  }}
                >
                  <ListChecks className="size-4" />
                  <span className="flex-1">Plan mode</span>
                  <Switch aria-hidden checked={planMode} className="pointer-events-none" tabIndex={-1} />
                </PromptInputActionMenuItem>
                <PromptInputActionMenuItem
                  onSelect={openPlugins}
                >
                  <Blocks className="size-4" />
                  <span className="flex-1">Plugins</span>
                  <ChevronDown className="size-4 -rotate-90 opacity-60" />
                </PromptInputActionMenuItem>
              </PromptInputActionMenuContent>
            </PromptInputActionMenu>
            {planMode && (
              <PromptInputButton
                aria-label="Turn plan mode off"
                className="bg-selected"
                onClick={() => setPlanMode(false)}
                title="Turn plan mode off"
                type="button"
                variant="ghost"
              >
                <ListChecks className="size-4" />
                Plan
              </PromptInputButton>
            )}
            <PromptInputActionMenu>
              <PromptInputActionMenuTrigger
                className="text-muted-foreground"
                type="button"
                variant="ghost"
              >
                <PermissionIcon className="size-4" />
                <span className="@max-md:sr-only">{permissionLabel}</span>
                <ChevronDown className="size-3 @max-xs:hidden" />
              </PromptInputActionMenuTrigger>
              <PromptInputActionMenuContent className="w-72">
                {(Object.keys(permissionOptions) as PermissionMode[]).map(
                  (option) => {
                    const OptionIcon = permissionOptions[option].icon;

                    return (
                    <PromptInputActionMenuItem
                      className="items-start"
                      key={option}
                      onSelect={() => setPermissionMode(option)}
                    >
                      <OptionIcon className="mt-0.5 size-4" />
                      <span className="min-w-0 flex-1">
                        <span className="block font-medium">
                          {permissionOptions[option].label}
                        </span>
                        <span className="block text-xs text-muted-foreground">
                          {permissionOptions[option].description}
                        </span>
                      </span>
                      {permissionMode === option && (
                        <Check className="mt-0.5 size-4 text-foreground" />
                      )}
                    </PromptInputActionMenuItem>
                    );
                  }
                )}
              </PromptInputActionMenuContent>
            </PromptInputActionMenu>
          </PromptInputTools>
          <div className="flex min-w-0 items-center gap-1.5">
            {modelMenu}
            <PromptSubmitButton chatStatus={chatStatus} input={input} isStreaming={isStreaming} onStop={onStop} />
          </div>
        </PromptInputFooter>
      </PromptInput>
      <div className="flex items-center gap-0.5 border-t bg-muted/60 px-2.5 py-1.5 text-muted-foreground">
        <WorkspaceMenu
          chooseWorkspace={chooseWorkspace}
          clearWorkspace={clearWorkspace}
          selectWorkspace={selectWorkspace}
          workspaceContext={workspaceContext}
        />
        {workspaceContext.hasWorkspace && workspaceContext.branches.length > 0 && (
          <PromptInputActionMenu>
            <PromptInputActionMenuTrigger
              className="min-w-0"
              type="button"
              variant="ghost"
            >
              <GitBranch className="size-4" />
              <span className="truncate">{workspaceContext.branch ?? "detached"}</span>
              <ChevronDown className="size-3" />
            </PromptInputActionMenuTrigger>
            <PromptInputActionMenuContent className="max-h-72 w-56 overflow-y-auto">
              {workspaceContext.branches.map((branch) => (
                <PromptInputActionMenuItem
                  key={branch}
                  onSelect={() => void switchWorkspaceBranch(branch)}
                >
                  <GitBranch className="size-4" />
                  <span className="min-w-0 flex-1 truncate">{branch}</span>
                  {workspaceContext.branch === branch && <Check className="size-4" />}
                </PromptInputActionMenuItem>
              ))}
            </PromptInputActionMenuContent>
          </PromptInputActionMenu>
        )}
        <span className="ml-auto flex shrink-0 items-center gap-1.5 pr-2 text-xs @max-md:hidden">
          <Bot className="size-3.5" />
          {runtimeCopy}
        </span>
      </div>
    </div>
  );
}

function WorkspaceMenu({
  chooseWorkspace,
  clearWorkspace,
  selectWorkspace,
  workspaceContext,
}: {
  chooseWorkspace: () => Promise<void>;
  clearWorkspace: () => Promise<void>;
  selectWorkspace: (workspacePath: string) => Promise<void>;
  workspaceContext: WorkspaceContext;
}) {
  const [search, setSearch] = useState("");
  const filteredWorkspaces = workspaceContext.recentWorkspaces.filter((workspace) =>
    `${workspace.name} ${workspace.path}`
      .toLowerCase()
      .includes(search.trim().toLowerCase())
  );

  return (
    <PromptInputActionMenu>
      <PromptInputActionMenuTrigger
        className="min-w-0 shrink"
        title={workspaceContext.path ?? undefined}
        type="button"
        variant="ghost"
      >
        <Folder className="size-4" />
        <span className="truncate">
          {workspaceContext.hasWorkspace
            ? `Work in ${workspaceContext.name}`
            : "Work locally"}
        </span>
        <ChevronDown className="size-3" />
      </PromptInputActionMenuTrigger>
      <PromptInputActionMenuContent className="w-80">
        <MenuSearch
          label="Search workspaces"
          onChange={setSearch}
          value={search}
        />
        {filteredWorkspaces.length > 0 && (
          <div className="mt-1">
            {filteredWorkspaces.map((workspace) => (
              <PromptInputActionMenuItem
                key={workspace.path}
                onSelect={() => void selectWorkspace(workspace.path)}
              >
                <Folder className="size-4" />
                <span className="min-w-0 flex-1 truncate">{workspace.name}</span>
                {workspaceContext.path === workspace.path && (
                  <Check className="size-4" />
                )}
              </PromptInputActionMenuItem>
            ))}
          </div>
        )}
        <DropdownMenuSeparator />
        <PromptInputActionMenuItem
          onSelect={() => void chooseWorkspace()}
        >
          <Plus className="size-4" />
          Add workspace folder
        </PromptInputActionMenuItem>
        <PromptInputActionMenuItem
          onSelect={() => void clearWorkspace()}
        >
          <X className="size-4" />
          Don&apos;t work in a workspace
        </PromptInputActionMenuItem>
      </PromptInputActionMenuContent>
    </PromptInputActionMenu>
  );
}

function PromptAttachments() {
  const attachments = usePromptInputAttachments();

  if (attachments.files.length === 0) {
    return null;
  }

  return (
    <div className="flex w-full flex-wrap gap-1.5 px-3 pb-2">
      {attachments.files.map((file) => (
        <span
          className="inline-flex max-w-52 items-center gap-2 rounded-lg bg-muted py-1 pr-1 pl-2.5 text-xs"
          key={file.id}
        >
          <span className="truncate">
            {file.filename ?? file.mediaType ?? "Attached file"}
          </span>
          <button
            aria-label="Remove attachment"
            className="grid size-6 shrink-0 cursor-pointer place-items-center rounded-md text-muted-foreground hover:bg-hover hover:text-foreground"
            onClick={() => attachments.remove(file.id)}
            type="button"
          >
            <X className="size-3" />
          </button>
        </span>
      ))}
    </div>
  );
}

function PromptSubmitButton({
  chatStatus,
  input,
  isStreaming,
  onStop,
}: {
  chatStatus: "ready" | "submitted";
  input: string;
  isStreaming: boolean;
  onStop: () => void;
}) {
  const attachments = usePromptInputAttachments();

  if (isStreaming) {
    return (
      <button
        className="flex size-8 cursor-pointer items-center justify-center rounded-full bg-primary text-primary-foreground transition-[background-color,scale] duration-150 ease-out hover:bg-primary-hover active:scale-[0.96]"
        aria-label="Stop generating"
        onClick={onStop}
        title="Stop generating (Esc)"
        type="button"
      >
        <Square className="size-3.5 fill-current" />
      </button>
    );
  }

  return (
    <PromptInputSubmit
      aria-label="Send"
      className="rounded-full"
      disabled={
        (!input.trim() && attachments.files.length === 0) || chatStatus !== "ready"
      }
      status={chatStatus}
    >
      <ArrowUp className="size-4" />
    </PromptInputSubmit>
  );
}

function AttachmentChips({ attachments }: { attachments?: ChatAttachment[] }) {
  if (!attachments?.length) {
    return null;
  }

  return (
    <div className="flex flex-wrap gap-2">
      {attachments.map((file) => (
        <span
          className="inline-flex max-w-52 items-center gap-2 rounded-lg bg-selected px-2.5 py-1 text-xs"
          key={`${file.filename ?? "file"}-${file.url.slice(0, 32)}`}
        >
          <span className="truncate">
            {file.filename ?? file.mediaType ?? "Attached file"}
          </span>
        </span>
      ))}
    </div>
  );
}

function UserMessageParts({ message }: { message: ChatMessage }) {
  return (
    <div className="grid gap-2">
      <AttachmentChips attachments={message.attachments} />
      {message.content ? <MessageResponse>{message.content}</MessageResponse> : null}
    </div>
  );
}

function ThinkingIndicator() {
  return (
    <div aria-label="Glass is thinking" className="flex items-center gap-1.5 py-1" role="status">
      <span className="size-1.5 animate-pulse rounded-full bg-muted-foreground" style={{ animationDelay: "0ms" }} />
      <span className="size-1.5 animate-pulse rounded-full bg-muted-foreground" style={{ animationDelay: "150ms" }} />
      <span className="size-1.5 animate-pulse rounded-full bg-muted-foreground" style={{ animationDelay: "300ms" }} />
    </div>
  );
}

function AssistantMessageParts({
  directory,
  message,
}: {
  directory: string;
  message: ChatMessage;
}) {
  const hasContent = Boolean(message.content);
  const hasReasoning = Boolean(message.reasoning);
  const hasTools = (message.tools?.length ?? 0) > 0;
  const isEmpty = !hasContent && !hasReasoning && !hasTools;

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-3">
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
          <ToolHeader
            label={
              tool.title
                ? shortPaths(tool.title, directory)
                : (browserToolTitle(tool.name) ?? tool.name)
            }
            state={tool.state}
          />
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

      {message.pending && isEmpty && <ThinkingIndicator />}
    </div>
  );
}

function IntegrationCards({
  connections,
  onOpen,
}: {
  connections: Connection[];
  onOpen: (connectionId: string) => void;
}) {
  return (
    <div className="mt-5 grid gap-3 @sm:grid-cols-2 @3xl:grid-cols-4">
      {integrations.map((item) => {
        const connection = connections.find(({ id }) => id === item.connectionId);
        const connected = connection?.status === "connected";
        return (
        <Card
          className="relative py-3.5 transition-shadow duration-150 ease-out hover:shadow-raised-hover"
          key={item.title}
        >
          <CardHeader className="px-3.5">
            <item.icon className="mb-2 size-4 text-muted-foreground" />
            <CardTitle className="text-sm">
              <button
                className="cursor-pointer text-left outline-none! after:absolute after:inset-0 after:rounded-xl focus-visible:after:ring-2 focus-visible:after:ring-ring"
                onClick={() => onOpen(item.connectionId)}
                type="button"
              >
                {connected ? `${connection.name} connected` : item.title}
              </button>
            </CardTitle>
            <CardDescription className="text-xs leading-normal">
              {item.description}
            </CardDescription>
          </CardHeader>
        </Card>
        );
      })}
    </div>
  );
}
