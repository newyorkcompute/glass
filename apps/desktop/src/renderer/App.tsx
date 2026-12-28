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
  KeyRound,
  ListChecks,
  Loader2,
  Mail,
  MessageSquare,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRight,
  Pencil,
  Plug,
  Plus,
  Search,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Square,
  Sun,
  Trash2,
  Workflow,
  X,
  FolderOpen,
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
import { MemoryDialog } from "@/components/memory-dialog";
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
import { RequestDialog } from "@/components/request-dialog";
import { removeRequest, updateRequests, type AgentRequest } from "@/lib/agent-requests";
import {
  appendTextDelta,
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
  ToolCallSummary,
  WorkspaceContext,
} from "@/types";

type ModelOption = {
  label: string;
  value: string;
};
type PermissionMode = "default" | "auto-review" | "full-access";

const windowDragStyle = { WebkitAppRegion: "drag" } as CSSProperties;
const windowNoDragStyle = { WebkitAppRegion: "no-drag" } as CSSProperties;

const primaryNavItems = [
  { icon: Pencil, label: "New chat" },
  { icon: Search, label: "Search" },
  { icon: Plug, label: "Plugins" },
  { icon: BookOpen, label: "Skills" },
  { icon: Workflow, label: "Automations" },
  { icon: Brain, label: "Memory" },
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
    baseUrl: "",
    keyPlaceholder: "sk-or-...",
  },
  custom: {
    label: "Custom endpoint",
    model: "",
    baseUrl: "http://localhost:11434/v1",
    keyPlaceholder: "Optional for local models",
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

function RuntimeBadge({ status }: { status: RuntimeStatus | null }) {
  if (!status?.check?.installed) {
    return <Badge variant="destructive">Missing runtime</Badge>;
  }

  if (status.running) {
    return (
      <Badge className="border border-emerald-700/15 bg-emerald-500/8 text-emerald-700 dark:border-emerald-500/20 dark:bg-emerald-500/10 dark:text-emerald-300">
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
  const [workspaceContext, setWorkspaceContext] = useState<WorkspaceContext>({
    hasWorkspace: true,
    name: "glass",
    path: "",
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
  const [model, setModel] = useState("anthropic/claude-sonnet-4-5");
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
  const [theme, setTheme] = useState<"dark" | "light">("dark");
  const activeAssistantMessageIdRef = useRef<string | null>(null);
  const clientRequestIdRef = useRef<string | null>(null);

  const runtimeCopy = useMemo(() => {
    if (!runtimeStatus) {
      return "Checking opencode...";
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
                    content: `I could not get a response from local opencode: ${event.error}`,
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
      localStorage.getItem("glass.demoModel")?.trim() ||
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

  useEffect(() => {
    document.documentElement.classList.toggle("dark", theme === "dark");
    document.documentElement.style.colorScheme = theme;
  }, [theme]);

  const startRuntime = async () => {
    setRuntimeStatus(await window.glass.startOpencode());
  };

  const effectiveModel = useMemo(
    () => model.trim() || providerDefaults[provider].model,
    [model, provider]
  );

  const chatSettings = useMemo<ChatSettings>(
    () => ({
      provider,
      model: effectiveModel,
      baseUrl,
    }),
    [baseUrl, effectiveModel, provider]
  );

  const modelOptions = useMemo(
    () => getModelOptions(provider, effectiveModel),
    [effectiveModel, provider]
  );

  const selectedModelLabel = useMemo(
    () => {
      const fallbackLabel =
        effectiveModel.split("/").at(-1) || providerDefaults[provider].model;

      return (
        modelOptions.find((option) => option.value === model)?.label ??
        modelOptions.find((option) => option.value === effectiveModel)?.label ??
        fallbackLabel
      );
    },
    [effectiveModel, model, modelOptions, provider]
  );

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

      if (mod && event.key === "Backspace") {
        event.preventDefault();
        const sessionId = opencodeSessionIdRef.current;
        if (sessionId) {
          void deleteSession(sessionId);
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
  }, [abortSession, deleteSession, openView, startNewChat]);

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
    setModel(providerDefaults[nextProvider].model);
    setBaseUrl(providerDefaults[nextProvider].baseUrl);
  };

  const changeModel = (nextModel: string) => {
    setModel(nextModel);
    localStorage.setItem("glass.demoModel", nextModel);
  };

  const changePermissionMode = (nextPermissionMode: PermissionMode) => {
    setPermissionMode(nextPermissionMode);
    localStorage.setItem("glass.permissionMode", nextPermissionMode);
  };

  const changePlanMode = (nextPlanMode: boolean) => {
    setPlanMode(nextPlanMode);
    localStorage.setItem("glass.planMode", String(nextPlanMode));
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
      <div
        className={cn(
          theme,
          "h-screen overflow-hidden text-foreground",
          theme === "dark" ? "bg-[#0b0b0d]" : "bg-[#f1eee8]"
        )}
      >
        <div className="flex h-full rounded-[18px] border border-black/8 bg-background shadow-[0_18px_60px_-24px_rgba(15,23,42,0.35)] dark:border-white/7 dark:shadow-[0_18px_60px_-24px_rgba(0,0,0,0.7)]">
          <aside
            className={cn(
              "flex shrink-0 flex-col bg-[#f3eee6] text-sm transition-[width,border] duration-200 ease-out dark:bg-[#121316]",
              sidebarCollapsed
                ? "w-0 overflow-hidden border-r-0"
                : "w-[280px] border-r border-black/5 dark:border-white/5"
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
                      className="text-zinc-500 hover:bg-black/4 hover:text-zinc-900 disabled:opacity-35 disabled:hover:bg-transparent dark:text-zinc-600 dark:hover:bg-white/5 dark:hover:text-zinc-100 dark:disabled:hover:bg-transparent"
                      disabled={!canNavigateBack}
                      onClick={() => void navigateBack()}
                      size="icon-sm"
                      title="Back"
                      variant="ghost"
                    >
                      <ChevronDown className="size-4 rotate-90" />
                    </Button>
                    <Button
                      className="text-zinc-500 hover:bg-black/4 hover:text-zinc-900 disabled:opacity-35 disabled:hover:bg-transparent dark:text-zinc-600 dark:hover:bg-white/5 dark:hover:text-zinc-100 dark:disabled:hover:bg-transparent"
                      disabled={!canNavigateForward}
                      onClick={() => void navigateForward()}
                      size="icon-sm"
                      title="Forward"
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
                    index === primaryNavItems.length - 1 &&
                      "mb-1.5 border-b border-black/6 pb-2 dark:border-white/4"
                  )}
                  key={item.label}
                >
                  <button
                    aria-label={item.label}
                    className={cn(
                      "flex w-full cursor-pointer items-center rounded-xl text-[15px] font-medium text-zinc-700 transition hover:bg-black/4 hover:text-zinc-950 dark:text-zinc-100 dark:hover:bg-white/4",
                      sidebarCollapsed
                        ? "justify-center px-0 py-2.5"
                        : "gap-3 px-3 py-2.5 text-left"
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
                <div className="mt-6 min-h-0 flex-1 overflow-y-auto px-4">
                  <div className="space-y-6 pb-4">
                    <section>
                      <div className="mb-2 flex items-center justify-between px-1 text-[13px] font-medium tracking-[0.01em] text-zinc-500/90 dark:text-zinc-500/80">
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
                          className="cursor-pointer rounded-md p-1 text-zinc-400 transition hover:bg-black/4 hover:text-zinc-700 dark:text-zinc-500/90 dark:hover:bg-white/4 dark:hover:text-zinc-200"
                          onClick={() => void chooseWorkspace()}
                          type="button"
                        >
                          <Pencil className="size-3.5" />
                        </button>
                      </div>
                      {!workspacesCollapsed && (
                        <div className="space-y-1.5">
                          {projectSessionGroups.map((group) => (
                            <SidebarProjectGroup
                              activeSessionId={opencodeSessionId}
                              collapsed={collapsedProjects.has(group.key)}
                              deleteSession={deleteSession}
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
                      deleteSession={deleteSession}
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
                <DialogContent className="max-h-[82vh] overflow-y-auto p-5 sm:max-w-xl">
                  <DialogHeader>
                    <DialogTitle>Settings</DialogTitle>
                    <DialogDescription>
                      Configure Glass appearance, AI provider, and permissions. API keys are encrypted via your system keychain.
                    </DialogDescription>
                  </DialogHeader>
                  <div className="space-y-6 py-2">
                    <section className="space-y-3">
                      <h3 className="text-sm font-medium text-zinc-900 dark:text-zinc-100">Appearance</h3>
                      <div className="flex items-center justify-between">
                        <Label>Theme</Label>
                        <Select
                          onValueChange={(value) => {
                            setTheme(value as "dark" | "light");
                            localStorage.setItem("glass.theme", value);
                          }}
                          value={theme}
                        >
                          <SelectTrigger className="h-9 w-32">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="dark">Dark</SelectItem>
                            <SelectItem value="light">Light</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                    </section>

                    <div className="border-t border-black/6 dark:border-white/6" />

                    <section className="space-y-3">
                      <h3 className="text-sm font-medium text-zinc-900 dark:text-zinc-100">AI Provider</h3>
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
                          onChange={(event) => setModel(event.target.value)}
                          value={model}
                        />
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
                        </div>
                      )}
                    </section>

                    <div className="border-t border-black/6 dark:border-white/6" />

                    <section className="space-y-3">
                      <h3 className="text-sm font-medium text-zinc-900 dark:text-zinc-100">Permissions</h3>
                      <div className="flex items-center justify-between">
                        <div>
                          <Label>Default permission mode</Label>
                          <p className="text-xs text-muted-foreground">Controls how tool calls are approved</p>
                        </div>
                        <Select
                          onValueChange={(value) => changePermissionMode(value as PermissionMode)}
                          value={permissionMode}
                        >
                          <SelectTrigger className="h-9 w-40">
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
                          <Label>Plan mode</Label>
                          <p className="text-xs text-muted-foreground">Use planning agent instead of build agent</p>
                        </div>
                        <button
                          className={cn(
                            "flex h-6 w-10 items-center rounded-full border p-0.5 transition-colors",
                            planMode
                              ? "border-zinc-900 bg-zinc-900 dark:border-zinc-100 dark:bg-zinc-100"
                              : "border-zinc-300 bg-zinc-200 dark:border-white/10 dark:bg-white/10"
                          )}
                          onClick={() => changePlanMode(!planMode)}
                          type="button"
                        >
                          <span
                            className={cn(
                              "size-5 rounded-full bg-white transition-transform dark:bg-zinc-950",
                              planMode && "translate-x-4"
                            )}
                          />
                        </button>
                      </div>
                    </section>

                    <div className="border-t border-black/6 dark:border-white/6" />

                    <section className="space-y-3">
                      <h3 className="text-sm font-medium text-zinc-900 dark:text-zinc-100">Runtime</h3>
                      <div className="rounded-lg border bg-muted/30 p-3 text-xs text-muted-foreground">
                        Binary:{" "}
                        <span className="font-mono">
                          {runtimeStatus?.check?.path ?? "checking"}
                        </span>
                      </div>
                      <RuntimeLogs logs={runtimeStatus?.logs ?? []} />
                    </section>
                  </div>
                  <DialogFooter className="mx-0 mb-0 rounded-none border-0 bg-transparent p-0 sm:justify-end">
                    <Button onClick={() => void saveSettings()}>
                      <KeyRound className="size-4" />
                      Save settings
                    </Button>
                  </DialogFooter>
                </DialogContent>
              </Dialog>
              </div>
            </div>
          </aside>

          <main className="relative flex min-w-0 flex-1 flex-col overflow-hidden bg-[#f5f0e8] dark:bg-[#17181c]">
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
                      className="text-zinc-500 hover:bg-black/4 hover:text-zinc-900 disabled:opacity-35 disabled:hover:bg-transparent dark:text-zinc-600 dark:hover:bg-white/5 dark:hover:text-zinc-100 dark:disabled:hover:bg-transparent"
                      disabled={!canNavigateBack}
                      onClick={() => void navigateBack()}
                      size="icon-sm"
                      title="Back"
                      variant="ghost"
                    >
                      <ChevronDown className="size-4 rotate-90" />
                    </Button>
                    <Button
                      className="text-zinc-500 hover:bg-black/4 hover:text-zinc-900 disabled:opacity-35 disabled:hover:bg-transparent dark:text-zinc-600 dark:hover:bg-white/5 dark:hover:text-zinc-100 dark:disabled:hover:bg-transparent"
                      disabled={!canNavigateForward}
                      onClick={() => void navigateForward()}
                      size="icon-sm"
                      title="Forward"
                      variant="ghost"
                    >
                      <ChevronDown className="size-4 -rotate-90" />
                    </Button>
                    <Button
                      className="text-zinc-500 hover:bg-black/4 hover:text-zinc-900 dark:text-zinc-600 dark:hover:bg-white/5 dark:hover:text-zinc-100"
                      onClick={() => startNewChat()}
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
                {canSaveAsSkill && (
                  <Button
                    className="text-zinc-600 dark:text-zinc-300"
                    onClick={() => void saveChatAsSkill()}
                    size="sm"
                    title="Turn this chat into steps you can reuse"
                    variant="ghost"
                  >
                    <BookmarkPlus className="size-4" />
                    Save as skill
                  </Button>
                )}
                <RuntimeBadge status={runtimeStatus} />
                <SpendingButton sessionID={opencodeSessionId} />
                <Button
                  aria-label="Browser"
                  aria-pressed={sidePanel === "browser"}
                  className="text-zinc-600 dark:text-zinc-300"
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
                    className="text-zinc-600 dark:text-zinc-300"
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
                    className="border border-black/6 bg-[#ebe5da] text-zinc-700 hover:bg-[#e4ddcf] dark:border-white/8 dark:bg-white/6 dark:text-zinc-100 dark:hover:bg-white/10"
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
                          <AssistantMessageParts message={message} />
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
                  <h1 className="mb-10 text-center text-3xl font-medium tracking-tight text-zinc-900 dark:text-zinc-100">
                    What should Glass help with today?
                  </h1>
                  {undoneNotice && <div className="mb-3">{undoneNotice}</div>}
                  <PromptBox
                    chatStatus={chatStatus}
                    chooseWorkspace={chooseWorkspace}
                    clearWorkspace={clearWorkspace}
                    input={input}
                    isStreaming={isStreaming}
                    modelLabel={selectedModelLabel}
                    modelOptions={modelOptions}
                    onStop={abortSession}
                    openPlugins={() => setConnectionsView("list")}
                    permissionMode={permissionMode}
                    planMode={planMode}
                    runtimeCopy={runtimeCopy}
                    setPermissionMode={changePermissionMode}
                    setPlanMode={changePlanMode}
                    setModel={changeModel}
                    setInput={setInput}
                    selectWorkspace={selectWorkspace}
                    skills={skills}
                    submitPrompt={submitPrompt}
                    switchWorkspaceBranch={switchWorkspaceBranch}
                    value={effectiveModel}
                    workspaceContext={workspaceContext}
                  />
                  <IntegrationCards connections={connections} onOpen={setConnectionsView} />
                </div>
              </div>
            )}

            {(messages.length > 0 || loadingView) && (
              <div className="mx-auto grid w-full max-w-3xl gap-2 px-6 pb-6">
                {undoneNotice}
                <PromptBox
                  chatStatus={chatStatus}
                  chooseWorkspace={chooseWorkspace}
                  clearWorkspace={clearWorkspace}
                  input={input}
                  isStreaming={isStreaming}
                  modelLabel={selectedModelLabel}
                  modelOptions={modelOptions}
                  onStop={abortSession}
                  openPlugins={() => setConnectionsView("list")}
                  permissionMode={permissionMode}
                  planMode={planMode}
                  runtimeCopy={runtimeCopy}
                  setPermissionMode={changePermissionMode}
                  setPlanMode={changePlanMode}
                  setModel={changeModel}
                  setInput={setInput}
                  selectWorkspace={selectWorkspace}
                  skills={skills}
                  submitPrompt={submitPrompt}
                  switchWorkspaceBranch={switchWorkspaceBranch}
                  value={effectiveModel}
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
      </div>
      <CommandPalette
        abortSession={abortSession}
        canNavigateBack={canNavigateBack}
        canNavigateForward={canNavigateForward}
        deleteSession={deleteSession}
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
        theme={theme}
        toggleSidebar={toggleSidebar}
        toggleTheme={toggleTheme}
        setMemoryOpen={setMemoryOpen}
        setSettingsOpen={setSettingsOpen}
        saveChatAsSkill={canSaveAsSkill ? saveChatAsSkill : undefined}
        setSkillsOpen={setSkillsOpen}
      />
      <RequestDialog
        browserUrl={browser.url}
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
          className: "rounded-xl text-sm",
        }}
      />
    </TooltipProvider>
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
  deleteSession: (sessionId: string) => Promise<void>;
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
          "flex w-full items-center rounded-2xl px-4 py-2",
          active
            ? "bg-black/6 dark:bg-[#2a2c31]"
            : "bg-black/4 dark:bg-white/3"
        )}
      >
        <input
          className="min-w-0 flex-1 bg-transparent font-medium text-zinc-900 outline-none dark:text-zinc-100"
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

  return (
    <div
      className={cn(
        "group flex w-full cursor-pointer items-center justify-between gap-2 rounded-2xl px-4 py-2 text-left transition",
        active
          ? "bg-black/6 text-zinc-900 shadow-[inset_0_1px_0_rgba(255,255,255,0.28)] dark:bg-[#2a2c31] dark:text-zinc-100 dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.03)]"
          : "text-zinc-700 hover:bg-black/4 dark:text-zinc-200 dark:hover:bg-white/3"
      )}
      onClick={() => void loadSession(session)}
      onDoubleClick={() => {
        setEditValue(session.title);
        setEditing(true);
      }}
      role="button"
      tabIndex={0}
    >
      <span className="min-w-0 truncate font-medium">
        {session.title || "Untitled chat"}
      </span>
      <span className="relative shrink-0">
        {active && isStreaming ? (
          <Loader2 className="size-3.5 animate-spin text-zinc-400 dark:text-zinc-500" />
        ) : (
          <>
            <span className="text-xs text-zinc-400 transition-opacity group-hover:opacity-0 dark:text-zinc-500/90">
              {formatRelativeTime(session.updatedAt)}
            </span>
            <button
              className="absolute inset-0 flex items-center justify-end rounded-md text-zinc-400 opacity-0 transition-opacity hover:text-red-600 group-hover:opacity-100 dark:text-zinc-500/90 dark:hover:text-red-400"
              onClick={(event) => {
                event.stopPropagation();
                void deleteSession(session.id);
              }}
              title="Delete chat"
              type="button"
            >
              <Trash2 className="size-3.5" />
            </button>
          </>
        )}
      </span>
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
  deleteSession: (sessionId: string) => Promise<void>;
  isStreaming: boolean;
  loadSession: (session: SidebarSession) => Promise<void>;
  renameSession: (sessionId: string, title: string) => Promise<void>;
  sessions: SidebarSession[];
  title: string;
  toggleCollapsed: () => void;
}) {
  return (
    <section>
      <div className="mb-1.5 flex items-center justify-between px-1 text-[13px] font-medium tracking-[0.01em] text-zinc-500/90 dark:text-zinc-500/80">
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
        <div className="space-y-1">
          {sessions.length === 0 ? (
            <div className="px-3 py-3 text-zinc-500 dark:text-zinc-500/90">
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
  deleteSession: (sessionId: string) => Promise<void>;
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
          "flex w-full cursor-pointer items-center gap-2 rounded-xl px-3 py-1.5 text-left transition hover:bg-black/4 dark:hover:bg-white/4",
          isActiveProject
            ? "text-zinc-800 dark:text-zinc-100"
            : "text-zinc-600 dark:text-zinc-300"
        )}
        onClick={toggleCollapsed}
        title={workspacePath}
        type="button"
      >
        {collapsed
          ? <Folder className="size-4 shrink-0 text-zinc-400 dark:text-zinc-400/90" />
          : <FolderOpen className="size-4 shrink-0 text-zinc-400 dark:text-zinc-400/90" />
        }
        <span className="min-w-0 flex-1 truncate text-[14px] font-medium">{title}</span>
        <ChevronDown
          className={cn(
            "size-3.5 shrink-0 text-zinc-400 transition-transform dark:text-zinc-500/90",
            collapsed && "-rotate-90"
          )}
        />
      </button>
      {!collapsed && (
        <div className="space-y-0.5 pl-7">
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
  theme,
  toggleSidebar,
  toggleTheme,
  saveChatAsSkill,
  setMemoryOpen,
  setSettingsOpen,
  setSkillsOpen,
}: {
  abortSession: () => Promise<void>;
  canNavigateBack: boolean;
  canNavigateForward: boolean;
  deleteSession: (sessionId: string) => Promise<void>;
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
  theme: "dark" | "light";
  toggleSidebar: () => void;
  toggleTheme: () => void;
  saveChatAsSkill?: () => Promise<void>;
  setMemoryOpen: (open: boolean) => void;
  setSettingsOpen: (open: boolean) => void;
  setSkillsOpen: (open: boolean) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="top-[28%] max-w-lg translate-y-0 overflow-hidden rounded-2xl p-0 sm:max-w-lg"
        showCloseButton={false}
      >
        <DialogHeader className="sr-only">
          <DialogTitle>Command Palette</DialogTitle>
          <DialogDescription>Search for a command to run...</DialogDescription>
        </DialogHeader>
        <Command className="rounded-2xl">
          <CommandInput placeholder="Type a command or search..." />
          <CommandList>
            <CommandEmpty>No results found.</CommandEmpty>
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
                  toggleTheme();
                }}
              >
                {theme === "dark" ? (
                  <Sun className="size-4" />
                ) : (
                  <Moon className="size-4" />
                )}
                {theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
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
                    void deleteSession(opencodeSessionId);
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
  modelLabel,
  modelOptions,
  onStop,
  permissionMode,
  planMode,
  runtimeCopy,
  setPermissionMode,
  setPlanMode,
  setModel,
  setInput,
  selectWorkspace,
  skills,
  submitPrompt,
  switchWorkspaceBranch,
  value,
  workspaceContext,
}: {
  openPlugins: () => void;
  chatStatus: "ready" | "submitted";
  chooseWorkspace: () => Promise<void>;
  clearWorkspace: () => Promise<void>;
  input: string;
  isStreaming: boolean;
  modelLabel: string;
  modelOptions: ModelOption[];
  onStop: () => void;
  permissionMode: PermissionMode;
  planMode: boolean;
  runtimeCopy: string;
  setPermissionMode: (value: PermissionMode) => void;
  setPlanMode: (value: boolean) => void;
  setModel: (value: string) => void;
  setInput: (value: string) => void;
  selectWorkspace: (workspacePath: string) => Promise<void>;
  skills: Skill[];
  submitPrompt: (message: PromptInputMessage) => Promise<void>;
  switchWorkspaceBranch: (branch: string) => Promise<void>;
  value: string;
  workspaceContext: WorkspaceContext;
}) {
  const permissionLabel = permissionOptions[permissionMode].label;
  const PermissionIcon = permissionOptions[permissionMode].icon;
  const skillMenu = useSkillMenu({ input, setInput, skills });

  return (
    <div className="overflow-hidden rounded-[28px] border border-black/6 bg-[#fffdf9] shadow-[0_16px_40px_-28px_rgba(15,23,42,0.16)] dark:border-white/5 dark:bg-[#1d1f23] dark:shadow-none">
      <PromptInput
        accept="image/*,.csv,.json,.md,.pdf,.txt"
        className="rounded-none border-0 bg-transparent shadow-none"
        multiple
        onSubmit={submitPrompt}
      >
        <SkillMenu menu={skillMenu} />
        <PromptInputTextarea
          className="min-h-16 bg-transparent px-5 py-3 text-base placeholder:text-zinc-400 dark:placeholder:text-zinc-500"
          onChange={(event) => setInput(event.target.value)}
          onKeyDown={skillMenu.onKeyDown}
          placeholder="Ask Glass anything. Type / to use a skill"
          value={input}
        />
        <PromptAttachments />
        <PromptInputFooter className="bg-transparent px-4 py-2.5">
          <PromptInputTools className="gap-2">
            <PromptInputActionMenu>
              <PromptInputActionMenuTrigger
                className="text-zinc-500 hover:bg-black/5 dark:text-zinc-400 dark:hover:bg-white/6"
                type="button"
                variant="ghost"
              >
                <Plus className="size-4" />
              </PromptInputActionMenuTrigger>
              <PromptInputActionMenuContent className="w-64 rounded-2xl border-black/8 bg-[#fffdf9] p-2 shadow-xl dark:border-white/8 dark:bg-[#2a2b2f]">
                <PromptInputActionAddAttachments
                  className="gap-3 rounded-xl px-3 py-2.5 text-sm"
                  label="Add photos & files"
                />
                <div className="my-1 border-t border-black/6 dark:border-white/8" />
                <PromptInputActionMenuItem
                  className="gap-3 rounded-xl px-3 py-2.5 text-sm"
                  onSelect={(event) => {
                    event.preventDefault();
                    setPlanMode(!planMode);
                  }}
                >
                  <ListChecks className="size-4" />
                  <span className="flex-1">Plan mode</span>
                  <span
                    className={cn(
                      "flex h-5 w-9 items-center rounded-full border p-0.5 transition-colors",
                      planMode
                        ? "border-zinc-900 bg-zinc-900 dark:border-zinc-100 dark:bg-zinc-100"
                        : "border-zinc-300 bg-zinc-200 dark:border-white/10 dark:bg-white/10"
                    )}
                  >
                    <span
                      className={cn(
                        "size-4 rounded-full bg-white transition-transform dark:bg-zinc-950",
                        planMode && "translate-x-4"
                      )}
                    />
                  </span>
                </PromptInputActionMenuItem>
                <PromptInputActionMenuItem
                  className="gap-3 rounded-xl px-3 py-2.5 text-sm"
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
                className="bg-[#ece5d8] text-zinc-900 hover:bg-[#e5dccb] dark:bg-white/8 dark:text-zinc-100 dark:hover:bg-white/10"
                onClick={() => setPlanMode(false)}
                type="button"
                variant="ghost"
              >
                <ListChecks className="size-4" />
                Plan
              </PromptInputButton>
            )}
            <PromptInputActionMenu>
              <PromptInputActionMenuTrigger
                className="text-zinc-700 hover:bg-black/5 dark:text-zinc-300 dark:hover:bg-white/6"
                type="button"
                variant="ghost"
              >
                <PermissionIcon className="size-4" />
                {permissionLabel}
                <ChevronDown className="size-3" />
              </PromptInputActionMenuTrigger>
              <PromptInputActionMenuContent className="w-72 rounded-2xl border-black/8 bg-[#fffdf9] p-2 shadow-xl dark:border-white/8 dark:bg-[#2a2b2f]">
                {(Object.keys(permissionOptions) as PermissionMode[]).map(
                  (option) => {
                    const OptionIcon = permissionOptions[option].icon;

                    return (
                    <PromptInputActionMenuItem
                      className="items-start gap-3 rounded-xl px-3 py-2.5 text-sm"
                      key={option}
                      onSelect={() => setPermissionMode(option)}
                    >
                      <OptionIcon className="mt-0.5 size-4" />
                      <span className="min-w-0 flex-1">
                        <span className="block font-medium">
                          {permissionOptions[option].label}
                        </span>
                        <span className="block text-xs text-zinc-500 dark:text-zinc-400">
                          {permissionOptions[option].description}
                        </span>
                      </span>
                      {permissionMode === option && (
                        <Check className="mt-0.5 size-4 text-zinc-900 dark:text-zinc-100" />
                      )}
                    </PromptInputActionMenuItem>
                    );
                  }
                )}
              </PromptInputActionMenuContent>
            </PromptInputActionMenu>
          </PromptInputTools>
          <div className="flex items-center gap-2">
            <PromptInputActionMenu>
              <PromptInputActionMenuTrigger
                className="h-9 w-auto max-w-48 rounded-xl bg-[#f7f2e8] px-3 text-zinc-700 shadow-none hover:bg-[#efe7da] dark:bg-transparent dark:text-zinc-300 dark:hover:bg-white/6"
                type="button"
                variant="ghost"
              >
                <span className="truncate text-left">{modelLabel}</span>
                <ChevronDown className="size-3" />
              </PromptInputActionMenuTrigger>
              <PromptInputActionMenuContent className="w-56 rounded-2xl border-black/8 bg-[#fffdf9] p-2 shadow-xl dark:border-white/8 dark:bg-[#2a2b2f]">
                {modelOptions.map((option) => (
                  <PromptInputActionMenuItem
                    className="gap-2 rounded-xl px-3 py-2 text-sm"
                    key={option.value}
                    onSelect={() => setModel(option.value)}
                  >
                    <span className="min-w-0 flex-1 truncate">{option.label}</span>
                    {value === option.value && <Check className="size-4" />}
                  </PromptInputActionMenuItem>
                ))}
              </PromptInputActionMenuContent>
            </PromptInputActionMenu>
            <PromptSubmitButton chatStatus={chatStatus} input={input} isStreaming={isStreaming} onStop={onStop} />
          </div>
        </PromptInputFooter>
      </PromptInput>
      <div className="flex items-center gap-4 border-t border-black/6 bg-[#f0e9dd] px-5 py-3 text-sm text-zinc-600 dark:border-white/5 dark:bg-[#1a1b1f] dark:text-zinc-500">
        <WorkspaceMenu
          chooseWorkspace={chooseWorkspace}
          clearWorkspace={clearWorkspace}
          selectWorkspace={selectWorkspace}
          workspaceContext={workspaceContext}
        />
        {workspaceContext.hasWorkspace && workspaceContext.isGitRepo && (
          <PromptInputActionMenu>
            <PromptInputActionMenuTrigger
              className="h-auto rounded-lg px-1 py-0.5 text-zinc-600 hover:bg-black/5 dark:text-zinc-500 dark:hover:bg-white/6"
              type="button"
              variant="ghost"
            >
              <GitBranch className="size-4" />
              <span>{workspaceContext.branch ?? "detached"}</span>
              <ChevronDown className="size-3" />
            </PromptInputActionMenuTrigger>
            <PromptInputActionMenuContent className="max-h-72 w-56 overflow-y-auto rounded-2xl border-black/8 bg-[#fbfaf7] p-2 shadow-xl dark:border-white/8 dark:bg-[#2a2b2f]">
              {workspaceContext.branches.map((branch) => (
                <PromptInputActionMenuItem
                  className="gap-2 rounded-xl px-3 py-2 text-sm"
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
        <span className="ml-auto flex items-center gap-1.5 text-xs">
          <Bot className="size-3.5" />
          {runtimeCopy}
          <ChevronDown className="size-3" />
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
        className="h-auto min-w-0 rounded-xl px-0 py-1.5 text-zinc-600 hover:bg-transparent dark:text-zinc-500 dark:hover:bg-transparent"
        title={workspaceContext.path ?? undefined}
        type="button"
        variant="ghost"
      >
        <Folder
          className={cn(
            "size-4",
            workspaceContext.hasWorkspace && "text-zinc-700 dark:text-zinc-300"
          )}
        />
        <span className="truncate">
          {workspaceContext.hasWorkspace
            ? `Work in ${workspaceContext.name}`
            : "Work locally"}
        </span>
        <ChevronDown className="size-3" />
      </PromptInputActionMenuTrigger>
      <PromptInputActionMenuContent className="w-80 rounded-2xl border-black/8 bg-[#fffdf9] p-2 shadow-xl dark:border-white/8 dark:bg-[#2a2b2f]">
        <div className="mb-2 flex items-center gap-2 rounded-xl bg-black/4 px-3 py-2 text-zinc-500 dark:bg-white/6 dark:text-zinc-400">
          <Search className="size-4 shrink-0" />
          <Input
            className="h-6 border-0 bg-transparent! px-0 py-0 text-sm text-zinc-700 shadow-none outline-none ring-0 placeholder:text-zinc-500 focus-visible:ring-0 dark:bg-transparent! dark:text-zinc-100 dark:placeholder:text-zinc-400"
            onChange={(event) => setSearch(event.target.value)}
            onKeyDown={(event) => event.stopPropagation()}
            placeholder="Search workspaces"
            value={search}
          />
        </div>
        {filteredWorkspaces.length > 0 && (
          <div className="mt-1">
            {filteredWorkspaces.map((workspace) => (
              <PromptInputActionMenuItem
                className="gap-3 rounded-xl px-3 py-2.5 text-sm"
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
        <div className="my-1 border-t border-black/6 dark:border-white/8" />
        <PromptInputActionMenuItem
          className="gap-3 rounded-xl px-3 py-2.5 text-sm"
          onSelect={() => void chooseWorkspace()}
        >
          <Plus className="size-4" />
          Add workspace folder
        </PromptInputActionMenuItem>
        <PromptInputActionMenuItem
          className="gap-3 rounded-xl px-3 py-2.5 text-sm"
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
    <div className="flex flex-wrap gap-2 px-4 pb-3">
      {attachments.files.map((file) => (
        <span
          className="inline-flex max-w-52 items-center gap-2 rounded-full border border-black/8 bg-black/4 px-3 py-1.5 text-xs text-zinc-600 dark:border-white/8 dark:bg-white/6 dark:text-zinc-300"
          key={file.id}
        >
          <span className="truncate">
            {file.filename ?? file.mediaType ?? "Attached file"}
          </span>
          <button
            aria-label="Remove attachment"
            className="rounded-full p-0.5 text-zinc-500 hover:bg-black/8 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-white/10 dark:hover:text-zinc-100"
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
        className="flex size-9 items-center justify-center rounded-full bg-zinc-900 text-zinc-50 transition hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-zinc-200"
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
      className="rounded-full bg-zinc-900 text-zinc-50 hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-zinc-200"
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
          className="inline-flex max-w-52 items-center gap-2 rounded-full border border-black/8 bg-black/4 px-3 py-1.5 text-xs text-zinc-600 dark:border-white/8 dark:bg-white/6 dark:text-zinc-300"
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
    <div className="flex items-center gap-1.5 py-1">
      <span className="size-2 animate-pulse rounded-full bg-zinc-400 dark:bg-zinc-500" style={{ animationDelay: "0ms" }} />
      <span className="size-2 animate-pulse rounded-full bg-zinc-400 dark:bg-zinc-500" style={{ animationDelay: "150ms" }} />
      <span className="size-2 animate-pulse rounded-full bg-zinc-400 dark:bg-zinc-500" style={{ animationDelay: "300ms" }} />
    </div>
  );
}

function AssistantMessageParts({ message }: { message: ChatMessage }) {
  const hasContent = Boolean(message.content);
  const hasReasoning = Boolean(message.reasoning);
  const hasTools = (message.tools?.length ?? 0) > 0;
  const isEmpty = !hasContent && !hasReasoning && !hasTools;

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
          <ToolHeader label={tool.title || browserToolTitle(tool.name) || tool.name} state={tool.state} />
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
    <div className="mt-9 grid grid-cols-[repeat(auto-fit,minmax(9rem,1fr))] gap-3">
      {integrations.map((item) => {
        const connection = connections.find(({ id }) => id === item.connectionId);
        const connected = connection?.status === "connected";
        return (
        <Card
          className="relative min-h-36 border-black/6 bg-[#fffdf9] shadow-[0_10px_24px_-22px_rgba(15,23,42,0.12)] transition hover:bg-[#faf6ef] dark:border-white/6 dark:bg-[#1b1c20] dark:hover:bg-[#1f2025] dark:shadow-none"
          key={item.title}
        >
          <CardHeader>
            <item.icon className="mb-3 size-5 text-zinc-600 dark:text-zinc-300" />
            <CardTitle className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
              <button
                className="cursor-pointer text-left outline-none after:absolute after:inset-0 after:rounded-xl focus-visible:after:ring-2 focus-visible:after:ring-ring"
                onClick={() => onOpen(item.connectionId)}
                type="button"
              >
                {connected ? `${connection.name} connected` : item.title}
              </button>
            </CardTitle>
            <CardDescription className="text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
              {item.description}
            </CardDescription>
          </CardHeader>
        </Card>
        );
      })}
    </div>
  );
}
