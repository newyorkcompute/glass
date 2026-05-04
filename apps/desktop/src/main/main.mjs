import { execFile, spawn } from "node:child_process";
import { access } from "node:fs/promises";
import { app, BrowserWindow, ipcMain } from "electron";
import { createOpencodeClient } from "@opencode-ai/sdk/v2/client";
import { fileURLToPath } from "node:url";
import net from "node:net";
import path from "node:path";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const workspaceRoot = path.resolve(__dirname, "../../../..");

let mainWindow;
let opencodeProcess;
let opencodePort;
let opencodeLogs = [];
let opencodeEventAbortController;
let opencodeEventLoop;

function getOpencodeUrl() {
  return opencodePort ? `http://127.0.0.1:${opencodePort}` : null;
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1120,
    height: 760,
    minWidth: 900,
    minHeight: 620,
    backgroundColor: "#0a0a0a",
    title: "Glass",
    ...(process.platform === "darwin"
      ? {
          titleBarStyle: "hiddenInset",
          trafficLightPosition: { x: 18, y: 22 },
        }
      : {}),
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      preload: path.join(__dirname, "../preload/preload.cjs"),
    },
  });

  if (process.env.ELECTRON_RENDERER_URL) {
    void mainWindow.loadURL(process.env.ELECTRON_RENDERER_URL);
    return;
  }

  void mainWindow.loadFile(path.join(__dirname, "../../dist/renderer/index.html"));
}

function appendLog(source, message) {
  const line = {
    at: new Date().toISOString(),
    source,
    message: String(message).trim(),
  };

  if (!line.message) {
    return;
  }

  opencodeLogs = [...opencodeLogs, line].slice(-100);
  mainWindow?.webContents.send("opencode:log", line);
}

async function pathExists(filePath) {
  try {
    await access(filePath);
    return true;
  } catch {
    return false;
  }
}

async function resolveOpencodeBinary() {
  const binaryName = process.platform === "win32" ? "opencode.cmd" : "opencode";
  const candidates = [
    process.env.GLASS_OPENCODE_BIN,
    path.join(workspaceRoot, "node_modules", ".bin", binaryName),
    "opencode",
  ].filter(Boolean);

  for (const candidate of candidates) {
    if (candidate === "opencode" || (await pathExists(candidate))) {
      return candidate;
    }
  }

  return "opencode";
}

async function checkOpencodeInstalled() {
  const opencodeBin = await resolveOpencodeBinary();

  return new Promise((resolve) => {
    execFile(opencodeBin, ["--version"], { timeout: 3000 }, (error, stdout, stderr) => {
      if (error) {
        resolve({
          installed: false,
          path: opencodeBin,
          version: null,
          error: stderr || error.message,
        });
        return;
      }

      resolve({
        installed: true,
        path: opencodeBin,
        version: stdout.trim() || "installed",
        error: null,
      });
    });
  });
}

function getFreePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();

    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      server.close(() => {
        if (typeof address === "object" && address?.port) {
          resolve(address.port);
          return;
        }

        reject(new Error("Unable to allocate a local port"));
      });
    });
  });
}

function getRuntimeStatus(extra = {}) {
  return {
    running: Boolean(opencodeProcess && !opencodeProcess.killed),
    pid: opencodeProcess?.pid ?? null,
    port: opencodePort ?? null,
    url: getOpencodeUrl(),
    logs: opencodeLogs,
    ...extra,
  };
}

function createClient() {
  const baseUrl = getOpencodeUrl();

  if (!baseUrl) {
    throw new Error("The local opencode server has not started yet.");
  }

  return createOpencodeClient({ baseUrl });
}

function sendOpencodeEvent(event) {
  mainWindow?.webContents.send("opencode:event", event);
}

async function waitForOpencodeReady(timeoutMs = 20_000) {
  const startedAt = Date.now();
  let lastError;

  while (Date.now() - startedAt < timeoutMs) {
    try {
      const client = createClient();
      const result = await client.global.health();

      if (result.data) {
        return client;
      }

      lastError = result.error;
    } catch (error) {
      lastError = error;
    }

    await new Promise((resolve) => setTimeout(resolve, 300));
  }

  throw new Error(
    `Timed out waiting for opencode to become ready.${lastError ? ` ${formatError(lastError)}` : ""}`
  );
}

function stopEventSubscription() {
  opencodeEventAbortController?.abort();
  opencodeEventAbortController = undefined;
  opencodeEventLoop = undefined;
}

function normalizeEventPayload(payload) {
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
      };
    case "session.idle":
      return {
        type: "session.idle",
        sessionID: payload.properties.sessionID,
      };
    default:
      return null;
  }
}

async function ensureEventSubscription() {
  if (opencodeEventLoop) {
    return opencodeEventLoop;
  }

  const client = await waitForOpencodeReady();
  const abortController = new AbortController();
  opencodeEventAbortController = abortController;

  opencodeEventLoop = (async () => {
    try {
      const { stream } = await client.global.event({
        signal: abortController.signal,
      });

      for await (const event of stream) {
        if (abortController.signal.aborted) {
          break;
        }

        if (event.directory !== workspaceRoot) {
          continue;
        }

        const normalized = normalizeEventPayload(event.payload);

        if (normalized) {
          sendOpencodeEvent(normalized);
        }
      }
    } catch (error) {
      if (!abortController.signal.aborted) {
        appendLog("glass", `opencode event stream error: ${formatError(error)}`);
      }
    } finally {
      if (opencodeEventAbortController === abortController) {
        opencodeEventAbortController = undefined;
      }

      if (opencodeEventLoop) {
        opencodeEventLoop = undefined;
      }

      if (!abortController.signal.aborted && opencodeProcess && !opencodeProcess.killed) {
        setTimeout(() => {
          void ensureEventSubscription();
        }, 1000);
      }
    }
  })();

  return opencodeEventLoop;
}

async function startOpencode() {
  if (opencodeProcess && !opencodeProcess.killed) {
    return getRuntimeStatus({ message: "opencode is already running." });
  }

  const check = await checkOpencodeInstalled();

  if (!check.installed) {
    return getRuntimeStatus({
      error:
        "Could not find opencode on PATH. Install opencode first, then restart Glass.",
      check,
    });
  }

  opencodePort = await getFreePort();
  opencodeLogs = [];
  appendLog("glass", `Starting opencode ${check.version} on 127.0.0.1:${opencodePort}`);

  opencodeProcess = spawn(
    check.path,
    [
      "serve",
      "--hostname",
      "127.0.0.1",
      "--port",
      String(opencodePort),
    ],
    { cwd: workspaceRoot }
  );

  opencodeProcess.stdout?.on("data", (chunk) => appendLog("stdout", chunk));
  opencodeProcess.stderr?.on("data", (chunk) => appendLog("stderr", chunk));

  opencodeProcess.once("error", (error) => {
    appendLog("glass", error.message);
  });

  opencodeProcess.once("exit", (code, signal) => {
    appendLog("glass", `opencode exited with code ${code ?? "null"} signal ${signal ?? "null"}`);
    stopEventSubscription();
    opencodeProcess = undefined;
    opencodePort = undefined;
    mainWindow?.webContents.send("opencode:status", getRuntimeStatus());
  });

  void waitForOpencodeReady()
    .then(() => ensureEventSubscription())
    .catch((error) => {
      appendLog("glass", `opencode failed to become ready: ${formatError(error)}`);
    });

  return getRuntimeStatus({
    check,
    message: "opencode start requested.",
  });
}

function stopOpencode() {
  if (!opencodeProcess || opencodeProcess.killed) {
    opencodeProcess = undefined;
    opencodePort = undefined;
    return getRuntimeStatus({ message: "opencode is not running." });
  }

  appendLog("glass", "Stopping opencode.");
  stopEventSubscription();
  opencodeProcess.kill("SIGTERM");
  opencodeProcess = undefined;
  opencodePort = undefined;

  return getRuntimeStatus({ message: "opencode stopped." });
}

function unwrap(result, label) {
  if (result.error) {
    throw new Error(`${label} failed: ${formatError(result.error)}`);
  }

  if (!result.data) {
    throw new Error(`${label} failed: opencode returned an empty response.`);
  }

  return result.data;
}

function formatError(error) {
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

function splitModelSelection(settings = {}) {
  const provider = settings.provider ?? "anthropic";
  const rawModel = String(settings.model ?? "").trim();

  if (!rawModel) {
    throw new Error("Choose a model in Settings before sending a prompt.");
  }

  if (provider === "custom") {
    const [maybeProvider, ...modelParts] = rawModel.split("/");

    return {
      providerID: modelParts.length > 0 ? maybeProvider : "custom",
      modelID: modelParts.length > 0 ? modelParts.join("/") : rawModel,
    };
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

function titleFromPrompt(text) {
  return text.replace(/\s+/g, " ").trim().slice(0, 80) || "Glass chat";
}

function assistantTextFromParts(parts = []) {
  const text = parts
    .filter(
      (part) =>
        part.type === "text" &&
        typeof part.text === "string" &&
        !part.ignored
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

function sessionSummary(session) {
  return {
    id: session.id,
    title: session.title,
    updatedAt: session.time?.updated ?? session.time?.created ?? Date.now(),
  };
}

function messageSummary(message) {
  const content = assistantTextFromParts(message.parts);
  const reasoning = reasoningTextFromParts(message.parts);
  const tools = toolSummariesFromParts(message.parts);

  if (!content && !reasoning && tools.length === 0) {
    return null;
  }

  if (message.info.role === "assistant" && message.info.summary) {
    return null;
  }

  return {
    id: message.info.id,
    role: message.info.role,
    content,
    reasoning: reasoning || undefined,
    tools,
  };
}

async function getReadyClient() {
  if (!opencodeProcess || opencodeProcess.killed) {
    const status = await startOpencode();

    if (status.error) {
      throw new Error(status.error);
    }
  }

  const client = await waitForOpencodeReady();
  void ensureEventSubscription();
  return client;
}

async function configureModel(client, settings = {}) {
  const { providerID, modelID } = splitModelSelection(settings);
  const apiKey = String(settings.apiKey ?? "").trim();
  const baseUrl = String(settings.baseUrl ?? "").trim();

  if (apiKey) {
    unwrap(
      await client.auth.set({
        providerID,
        auth: { type: "api", key: apiKey },
      }),
      "Saving provider auth"
    );
  }

  if (settings.provider === "custom") {
    if (!baseUrl) {
      throw new Error("Custom providers need a Base URL in Settings.");
    }

    unwrap(
      await client.config.update({
        directory: workspaceRoot,
        config: {
          provider: {
            [providerID]: {
              name: providerID,
              api: "openai",
              options: {
                apiKey,
                baseURL: baseUrl,
              },
              models: {
                [modelID]: {
                  name: modelID,
                },
              },
            },
          },
        },
      }),
      "Saving custom provider config"
    );
  }

  return { providerID, modelID };
}

async function listSessions() {
  const client = await getReadyClient();
  const sessions = unwrap(
    await client.session.list({
      directory: workspaceRoot,
      limit: 40,
      roots: true,
    }),
    "Listing sessions"
  );

  return sessions
    .map(sessionSummary)
    .sort((a, b) => b.updatedAt - a.updatedAt);
}

async function loadSession(_event, sessionID) {
  const client = await getReadyClient();
  const session = unwrap(
    await client.session.get({
      sessionID,
      directory: workspaceRoot,
    }),
    "Loading session"
  );
  const messages = unwrap(
    await client.session.messages({
      sessionID,
      directory: workspaceRoot,
      limit: 200,
    }),
    "Loading session messages"
  )
    .slice()
    .sort((a, b) => a.info.time.created - b.info.time.created)
    .map(messageSummary)
    .filter(Boolean);

  return {
    session: sessionSummary(session),
    messages,
  };
}

async function sendPrompt(_event, payload = {}) {
  const text = String(payload.text ?? "").trim();

  if (!text) {
    throw new Error("Prompt cannot be empty.");
  }

  const client = await getReadyClient();
  const model = await configureModel(client, payload.settings);
  const sessionID =
    payload.sessionID ??
    unwrap(
      await client.session.create({
        directory: workspaceRoot,
        title: titleFromPrompt(text),
      }),
      "Creating opencode session"
    ).id;

  const promptResult = await client.session.promptAsync({
      sessionID,
      directory: workspaceRoot,
      agent: "build",
      model,
      parts: [
        {
          type: "text",
          text,
        },
      ],
    });

  if (promptResult.error) {
    throw new Error(`Sending prompt to opencode failed: ${formatError(promptResult.error)}`);
  }

  return {
    sessionID,
  };
}

ipcMain.handle("runtime:status", async () => {
  const check = await checkOpencodeInstalled();
  return getRuntimeStatus({ check });
});

ipcMain.handle("opencode:start", startOpencode);
ipcMain.handle("opencode:stop", stopOpencode);
ipcMain.handle("sessions:list", listSessions);
ipcMain.handle("session:load", loadSession);
ipcMain.handle("chat:send", sendPrompt);

app.whenReady().then(() => {
  createWindow();
  mainWindow.webContents.once("did-finish-load", () => {
    void startOpencode().then((status) => {
      mainWindow?.webContents.send("opencode:status", status);
    });
  });

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
      mainWindow.webContents.once("did-finish-load", () => {
        void startOpencode().then((status) => {
          mainWindow?.webContents.send("opencode:status", status);
        });
      });
    }
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    app.quit();
  }
});

app.on("before-quit", () => {
  stopEventSubscription();
  if (opencodeProcess && !opencodeProcess.killed) {
    opencodeProcess.kill("SIGTERM");
  }
});
