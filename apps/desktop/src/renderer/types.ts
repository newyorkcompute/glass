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

export type ChatSettings = {
  provider: "anthropic" | "openai" | "openrouter" | "custom";
  apiKey: string;
  model: string;
  baseUrl: string;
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

export type StoredChatMessage = {
  id: string;
  role: "user" | "assistant";
  content: string;
  reasoning?: string;
  tools?: ToolCallSummary[];
};

export type SidebarSession = {
  id: string;
  title: string;
  updatedAt: number;
};

export type LoadedSession = {
  session: SidebarSession;
  messages: StoredChatMessage[];
};

export type SendChatMessagePayload = {
  text: string;
  sessionID?: string | null;
  settings: ChatSettings;
};

export type SendChatMessageResult = {
  sessionID: string;
};

export type OpencodeEvent =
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
    };

export type GlassBridge = {
  getRuntimeStatus: () => Promise<RuntimeStatus>;
  startOpencode: () => Promise<RuntimeStatus>;
  stopOpencode: () => Promise<RuntimeStatus>;
  listSessions: () => Promise<SidebarSession[]>;
  loadSession: (sessionID: string) => Promise<LoadedSession>;
  sendChatMessage: (
    payload: SendChatMessagePayload
  ) => Promise<SendChatMessageResult>;
  onOpencodeLog: (callback: (log: RuntimeLog) => void) => () => void;
  onOpencodeStatus: (callback: (status: RuntimeStatus) => void) => () => void;
  onOpencodeEvent: (callback: (event: OpencodeEvent) => void) => () => void;
};
