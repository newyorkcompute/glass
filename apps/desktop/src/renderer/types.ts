export type RuntimeLog = {
  at: string;
  source: string;
  message: string;
};

export type RuntimeStatus = {
  running: boolean;
  pid: number | null;
  port: number | null;
  url: string | null;
  logs: RuntimeLog[];
  message?: string;
  error?: string;
  check?: {
    installed: boolean;
    path?: string;
    version: string | null;
    error: string | null;
  };
};

export type Theme = "system" | "light" | "dark";

export type WorkspaceContext = {
  hasWorkspace: boolean;
  name: string;
  path: string | null;
  /** The folder chats run in, also when no workspace is chosen. */
  directory: string;
  isGitRepo: boolean;
  branch: string | null;
  branches: string[];
  recentWorkspaces: Array<{
    name: string;
    path: string;
  }>;
};

export type ModelProvider = "anthropic" | "openai" | "openrouter" | "custom";

export type ModelOption = { label: string; value: string };

export type ModelList = { options: ModelOption[]; defaultModel: string | null };

export type SavedKeys = Partial<Record<ModelProvider, boolean>>;

export type ChatSettings = {
  provider: ModelProvider;
  model: string;
  baseUrl: string;
};

export type ChatAttachment = {
  filename?: string;
  mediaType: string;
  url: string;
};

export type ToolCallSummary = {
  id: string;
  name: string;
  title?: string;
  state: "pending" | "running" | "completed" | "error";
  input?: string;
  output?: string;
  error?: string;
};

export type TextPart = { type: "text" | "reasoning"; text: string };

export type StoredChatMessage = {
  id: string;
  role: "user" | "assistant";
  content: string;
  attachments?: ChatAttachment[];
  reasoning?: string;
  tools?: ToolCallSummary[];
  /** Text received so far, by part, while the reply is being written. */
  textParts?: Record<string, TextPart>;
};

export type SidebarSession = {
  id: string;
  title: string;
  updatedAt: number;
  workspaceName: string;
  workspacePath: string | null;
};

export type PermissionReply = "once" | "always" | "reject";

export type AgentQuestion = {
  question: string;
  header: string;
  options: Array<{ label: string; description: string }>;
  multiple?: boolean;
  custom?: boolean;
};

export type LoadedSession = {
  session: SidebarSession;
  running: boolean;
  messages: StoredChatMessage[];
  workspaceContext?: WorkspaceContext;
};

export type SkillScope = "personal" | "workspace" | "builtin";

export type Skill = {
  path: string;
  name: string;
  description: string;
  instructions: string;
  scope: SkillScope;
  editable: boolean;
  error?: string;
};

export type NewSkill = {
  name: string;
  description: string;
  instructions: string;
  scope: "personal" | "workspace";
};

export type SendChatMessagePayload = {
  clientRequestID: string;
  text: string;
  skillPath?: string;
  attachments?: ChatAttachment[];
  permissionMode?: "default" | "auto-review" | "full-access";
  planMode?: boolean;
  sessionID?: string | null;
  settings: ChatSettings;
};

export type SendChatMessageResult = {
  sessionID: string;
};

export type AutomationAccess =
  | "read-only"
  | "read-connected"
  | "edit-files"
  | "full-access";

export type AutomationSchedule =
  | { type: "interval"; hours: number }
  | { type: "weekly"; days: number[]; time: string };

export type AutomationRun = {
  id: string;
  trigger: "schedule" | "catch-up" | "manual";
  status:
    | "queued"
    | "running"
    | "succeeded"
    | "failed"
    | "timed-out"
    | "stopped"
    | "interrupted";
  queuedAt: number;
  startedAt: number | null;
  finishedAt: number | null;
  sessionID: string | null;
  summary: string | null;
  error: string | null;
};

export type AutomationInput = {
  id?: string;
  name: string;
  prompt: string;
  schedule: AutomationSchedule;
  access: AutomationAccess;
  workspacePath: string | null;
  skillPath: string | null;
  /** Missing on automations saved before it existed, which don't use memory. */
  useMemory?: boolean;
  model: ChatSettings;
};

export type Automation = Omit<AutomationInput, "id"> & {
  id: string;
  enabled: boolean;
  createdAt: number;
  nextRunAt: number | null;
  runs: AutomationRun[];
};

export type AutomationRunTarget = {
  sessionID: string;
  workspacePath: string | null;
};

export type BrowserState = {
  url: string;
  title: string;
  loading: boolean;
  canGoBack: boolean;
  canGoForward: boolean;
  agentActive: boolean;
  error: string | null;
};

export type SpendingTotals = {
  cost: number;
  tokens: number;
  /** Tokens from models with no known price. They are not part of the cost. */
  unpricedTokens: number;
};

export type SpendingGroup = SpendingTotals & { name: string };

export type SpendingSummary = {
  limit: number | null;
  since: number;
  month: SpendingTotals & { folders: Array<SpendingGroup & { label: string }>; models: SpendingGroup[] };
};

export type FileKind =
  | "markdown"
  | "table"
  | "image"
  | "pdf"
  | "html"
  | "audio"
  | "video"
  | "spreadsheet"
  | "document"
  | "slides"
  | "text";

export type FileChange = {
  path: string;
  name: string;
  relativePath: string;
  kind: FileKind;
  status: "added" | "modified" | "deleted";
  additions?: number;
  deletions?: number;
  patch?: string;
};

export type WorkFile = FileChange & { size: number | null };

export type WorkTurn = {
  messageID: string;
  assistantMessageIDs: string[];
  canUndo: boolean;
  files: FileChange[];
};

export type SessionWork = {
  sessionID: string;
  files: WorkFile[];
  turns: WorkTurn[];
  undoneMessages: number;
  /** "off" can be turned on for this folder. "unavailable" cannot. */
  undo: "ready" | "off" | "unavailable";
};

export type FilePreview = {
  path: string;
  name: string;
  kind: FileKind;
  size: number;
  text?: string;
  truncated?: boolean;
  url?: string;
  /** Contents of Office files, which the window reads itself. */
  bytes?: Uint8Array;
  unavailable?: string;
};

export type OpencodeEvent =
  | { type: "chat.started"; sessionID: string; clientRequestID: string }
  | {
      type: "session.created" | "session.updated" | "session.deleted";
      sessionID: string;
      info?: {
        id?: string;
        title?: string;
        time?: {
          created?: number | null;
          updated?: number | null;
        };
      };
    }
  | {
      type: "message.updated";
      sessionID: string;
      info: {
        id: string;
        role: "user" | "assistant";
      };
    }
  | {
      type: "message.part.updated";
      sessionID: string;
      part: {
        id: string;
        messageID: string;
        type: string;
        text?: string;
        ignored?: boolean;
        callID?: string;
        tool?: string;
        state?: {
          status: "pending" | "running" | "completed" | "error";
          input?: Record<string, unknown>;
          title?: string;
          output?: string;
          error?: string;
        };
      };
    }
  | {
      type: "message.part.delta";
      sessionID: string;
      messageID: string;
      partID: string;
      field: string;
      delta: string;
    }
  | {
      type: "session.idle";
      sessionID: string;
    }
  | {
      type: "session.error";
      sessionID: string | null;
      error: string;
      stopped?: boolean;
    }
  | {
      type: "permission.asked";
      sessionID: string;
      request: {
        id: string;
        permission: string;
        patterns: string[];
        tool?: { callID: string };
        /** What a tool would be called with, as text. */
        toolInput?: string;
      };
    }
  | {
      type: "permission.replied";
      sessionID: string;
      requestID: string;
      reply: PermissionReply;
    }
  | {
      type: "question.asked";
      sessionID: string;
      request: { id: string; questions: AgentQuestion[] };
    }
  | {
      type: "question.replied" | "question.rejected";
      sessionID: string;
      requestID: string;
    };

export type MemoryEntry = {
  text: string;
  savedAt: string | null;
};

export type MemoryOverview = {
  enabled: boolean;
  personal: MemoryEntry[];
  project: MemoryEntry[] | null;
};

export type MemoryChange = {
  action: "saved" | "updated" | "forgotten";
  text: string;
  workspacePath: string | null;
};

export type ConnectionTool = {
  name: string;
  title: string;
  exposedName: string;
  readOnly: boolean;
};

export type Connection = {
  id: string;
  name: string;
  description: string;
  category: "email" | "calendar" | "files" | "messaging" | "other" | "custom";
  custom: boolean;
  added: boolean;
  enabled: boolean;
  status:
    | "off"
    | "connecting"
    | "signing-in"
    | "needs-sign-in"
    | "connected"
    | "failed";
  error: string | null;
  canSignIn: boolean;
  tools: ConnectionTool[];
  app: {
    id: string;
    name: string;
    needsSecret: boolean;
    ready: boolean;
    steps: Array<{ text: string; label: string }>;
  } | null;
};

export type ConnectionActions = {
  list: undefined;
  addFromCatalog: { id: string };
  addCustom:
    | { type: "url"; name: string; url: string; token: string }
    | { type: "command"; name: string; command: string; environment: string };
  saveApp: { appId: string; clientId: string; clientSecret: string };
  openSetupLink: { appId: string; step: number };
  signIn: { id: string };
  cancelSignIn: { id: string };
  test: { id: string };
  setEnabled: { id: string; enabled: boolean };
  remove: { id: string };
};

export type GlassBridge = {
  runConnectionAction: <Action extends keyof ConnectionActions>(
    action: Action,
    payload?: ConnectionActions[Action]
  ) => Promise<Connection[]>;
  onConnectionsChanged: (
    callback: (connections: Connection[]) => void
  ) => () => void;
  getWorkspaceContext: () => Promise<WorkspaceContext>;
  chooseWorkspace: () => Promise<WorkspaceContext>;
  selectWorkspace: (workspacePath: string) => Promise<WorkspaceContext>;
  clearWorkspace: () => Promise<WorkspaceContext>;
  switchWorkspaceBranch: (branch: string) => Promise<WorkspaceContext>;
  getTheme: () => Promise<Theme>;
  setTheme: (theme: Theme) => Promise<void>;
  getRuntimeStatus: () => Promise<RuntimeStatus>;
  startOpencode: () => Promise<RuntimeStatus>;
  stopOpencode: () => Promise<RuntimeStatus>;
  listSessions: () => Promise<SidebarSession[]>;
  loadSession: (payload: {
    sessionID: string;
    workspacePath: string | null;
  }) => Promise<LoadedSession>;
  abortSession: (sessionID: string) => Promise<void>;
  deleteSession: (sessionID: string) => Promise<void>;
  renameSession: (payload: {
    sessionID: string;
    title: string;
  }) => Promise<void>;
  replyPermission: (payload: {
    requestID: string;
    reply: PermissionReply;
    message?: string;
  }) => Promise<void>;
  replyQuestion: (payload: {
    requestID: string;
    answers: string[][] | null;
  }) => Promise<void>;
  listModels: (payload: {
    provider: ModelProvider;
    baseUrl: string;
  }) => Promise<ModelList>;
  getSecrets: (payload: {
    provider: ModelProvider;
  }) => Promise<{ savedKeys: SavedKeys }>;
  setSecrets: (payload: {
    provider: ModelProvider;
    apiKey: string;
  }) => Promise<{ savedKeys: SavedKeys }>;
  sendChatMessage: (
    payload: SendChatMessagePayload
  ) => Promise<SendChatMessageResult>;
  listAutomations: () => Promise<Automation[]>;
  saveAutomation: (payload: AutomationInput) => Promise<Automation[]>;
  setAutomationEnabled: (payload: {
    id: string;
    enabled: boolean;
  }) => Promise<Automation[]>;
  deleteAutomation: (id: string) => Promise<Automation[]>;
  runAutomation: (id: string) => Promise<Automation[]>;
  stopAutomation: (id: string) => Promise<Automation[]>;
  onAutomationsChanged: (callback: (automations: Automation[]) => void) => () => void;
  onAutomationOpen: (callback: (target: AutomationRunTarget) => void) => () => void;
  listSkills: () => Promise<Skill[]>;
  createSkill: (payload: NewSkill) => Promise<Skill>;
  draftSkill: (payload: {
    sessionID: string;
    settings: ChatSettings;
  }) => Promise<Omit<NewSkill, "scope">>;
  updateSkill: (payload: {
    path: string;
    description: string;
    instructions: string;
  }) => Promise<Skill>;
  deleteSkill: (skillPath: string) => Promise<void>;
  importSkill: (kind: "folder" | "file") => Promise<Skill | null>;
  showSkill: (skillPath: string) => Promise<void>;
  getMemory: (workspacePath: string | null) => Promise<MemoryOverview>;
  saveMemory: (payload: {
    text: string;
    replaces?: string;
    workspacePath: string | null;
  }) => Promise<void>;
  removeMemory: (payload: {
    text: string;
    workspacePath: string | null;
  }) => Promise<void>;
  setMemoryEnabled: (enabled: boolean) => Promise<void>;
  openMemoryFolder: () => Promise<void>;
  onMemoryChanged: (callback: (change: MemoryChange) => void) => () => void;
  getSpending: () => Promise<SpendingSummary>;
  getChatSpending: (sessionID: string) => Promise<SpendingTotals>;
  setSpendingLimit: (limit: string | null) => Promise<SpendingSummary>;
  onSpendingChanged: (callback: (summary: SpendingSummary) => void) => () => void;
  onSpendingLimitReached: (callback: () => void) => () => void;
  getBrowser: () => Promise<BrowserState>;
  setBrowserBounds: (
    bounds: { x: number; y: number; width: number; height: number } | null
  ) => Promise<void>;
  browserNavigate: (input: string) => Promise<void>;
  browserBack: () => Promise<void>;
  browserForward: () => Promise<void>;
  browserReload: () => Promise<void>;
  clearBrowserData: () => Promise<void>;
  onBrowserState: (callback: (state: BrowserState) => void) => () => void;
  onBrowserShow: (callback: () => void) => () => void;
  onBrowserNotice: (callback: (message: string) => void) => () => void;
  getWork: (sessionID: string) => Promise<SessionWork>;
  previewFile: (filePath: string) => Promise<FilePreview>;
  openFile: (filePath: string) => Promise<void>;
  revealFile: (filePath: string) => Promise<void>;
  undoFrom: (payload: {
    sessionID: string;
    messageID: string;
  }) => Promise<{ text: string }>;
  redo: (sessionID: string) => Promise<void>;
  enableUndo: () => Promise<void>;
  onOpencodeLog: (callback: (log: RuntimeLog) => void) => () => void;
  onOpencodeStatus: (callback: (status: RuntimeStatus) => void) => () => void;
  onOpencodeEvent: (callback: (event: OpencodeEvent) => void) => () => void;
  onWorkspaceChanged: (
    callback: (context: WorkspaceContext) => void
  ) => () => void;
};
