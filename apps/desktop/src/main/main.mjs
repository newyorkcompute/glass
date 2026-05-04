import { execFile, spawn } from "node:child_process";
import { access, readFile, writeFile, mkdir } from "node:fs/promises";
import { app, BrowserWindow, dialog, ipcMain, safeStorage } from "electron";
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
let activeWorkspacePath = workspaceRoot;
let recentWorkspacePaths = [workspaceRoot];
const sessionPermissionModes = new Map();

// ---------------------------------------------------------------------------
// Secrets store — encrypts values via OS keychain (safeStorage)
// ---------------------------------------------------------------------------

function getSecretsPath() {
  return path.join(app.getPath("userData"), "secrets.json");
}

async function readSecrets() {
  try {
    const raw = await readFile(getSecretsPath(), "utf-8");
    const stored = JSON.parse(raw);
    const secrets = {};

    for (const [key, value] of Object.entries(stored)) {
      if (typeof value !== "string") continue;
      try {
        if (safeStorage.isEncryptionAvailable()) {
          secrets[key] = safeStorage.decryptString(Buffer.from(value, "base64"));
        } else {
          secrets[key] = value;
        }
      } catch {
        secrets[key] = value;
      }
    }

    return secrets;
  } catch {
    return {};
  }
}

async function writeSecrets(secrets) {
  const stored = {};

  for (const [key, value] of Object.entries(secrets)) {
    if (typeof value !== "string" || !value) continue;
    if (safeStorage.isEncryptionAvailable()) {
      stored[key] = safeStorage.encryptString(value).toString("base64");
    } else {
      appendLog("glass", "WARNING: safeStorage unavailable — storing secret in plaintext.");
      stored[key] = value;
    }
  }

  const dir = path.dirname(getSecretsPath());
  await mkdir(dir, { recursive: true });

  const existing = await readSecretsRaw();
  const merged = { ...existing, ...stored };
  await writeFile(getSecretsPath(), JSON.stringify(merged, null, 2), "utf-8");
}

async function readSecretsRaw() {
  try {
    return JSON.parse(await readFile(getSecretsPath(), "utf-8"));
  } catch {
    return {};
  }
}

async function getSecrets() {
  const secrets = await readSecrets();
  return { apiKey: secrets.apiKey ?? "" };
}

async function setSecrets(_event, payload = {}) {
  const toStore = {};
  if (typeof payload.apiKey === "string") {
    toStore.apiKey = payload.apiKey;
  }
  await writeSecrets(toStore);
}

const knownPermissions = [
  "read",
  "list",
  "glob",
  "grep",
  "lsp",
  "edit",
  "bash",
  "task",
  "external_directory",
  "todowrite",
  "question",
  "webfetch",
  "websearch",
  "doom_loop",
  "skill",
];

const readOnlyPermissions = ["read", "list", "glob", "grep", "lsp"];
const autoReviewAllowedPermissions = [
  ...readOnlyPermissions,
  "edit",
  "todowrite",
  "webfetch",
  "websearch",
];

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

function getWorkspaceDirectory() {
  return activeWorkspacePath ?? getLocalDirectory();
}

function getLocalDirectory() {
  return app.getPath("home");
}

function rememberWorkspace(workspacePath) {
  recentWorkspacePaths = [
    workspacePath,
    ...recentWorkspacePaths.filter((recentPath) => recentPath !== workspacePath),
  ].slice(0, 8);
}

async function setActiveWorkspace(workspacePath) {
  activeWorkspacePath = workspacePath;

  if (activeWorkspacePath) {
    rememberWorkspace(activeWorkspacePath);
  }

  sessionPermissionModes.clear();
  const context = await getWorkspaceContext();
  mainWindow?.webContents.send("workspace:changed", context);
  return context;
}

function gitOutput(args, cwd = getWorkspaceDirectory()) {
  return new Promise((resolve, reject) => {
    execFile("git", args, { cwd, timeout: 3000 }, (error, stdout) => {
      if (error) {
        reject(error);
        return;
      }

      resolve(stdout.trim());
    });
  });
}

async function isGitRepo(directory = getWorkspaceDirectory()) {
  try {
    return (await gitOutput(["rev-parse", "--is-inside-work-tree"], directory)) === "true";
  } catch {
    return false;
  }
}

async function getCurrentBranch(directory = getWorkspaceDirectory()) {
  if (!(await isGitRepo(directory))) {
    return null;
  }

  try {
    const branch = await gitOutput(["rev-parse", "--abbrev-ref", "HEAD"], directory);

    if (branch && branch !== "HEAD") {
      return branch;
    }

    return await gitOutput(["rev-parse", "--short", "HEAD"], directory);
  } catch {
    return null;
  }
}

async function listBranches(directory = getWorkspaceDirectory()) {
  if (!(await isGitRepo(directory))) {
    return [];
  }

  try {
    const output = await gitOutput(["branch", "--format=%(refname:short)"], directory);
    return output
      .split("\n")
      .map((branch) => branch.trim())
      .filter(Boolean);
  } catch {
    return [];
  }
}

async function getWorkspaceContext() {
  const workspacePath = activeWorkspacePath;
  const directory = getWorkspaceDirectory();
  const gitRepo = Boolean(workspacePath) && (await isGitRepo(directory));

  return {
    hasWorkspace: Boolean(workspacePath),
    name: workspacePath ? path.basename(workspacePath) : "Local",
    path: workspacePath,
    isGitRepo: gitRepo,
    branch: gitRepo ? await getCurrentBranch(directory) : null,
    branches: gitRepo ? await listBranches(directory) : [],
    recentWorkspaces: recentWorkspacePaths.map((recentPath) => ({
      name: path.basename(recentPath),
      path: recentPath,
    })),
  };
}

async function chooseWorkspace() {
  const result = await dialog.showOpenDialog(mainWindow, {
    defaultPath: getWorkspaceDirectory(),
    properties: ["openDirectory"],
    title: "Choose workspace folder",
  });

  if (result.canceled || !result.filePaths[0]) {
    return getWorkspaceContext();
  }

  return setActiveWorkspace(result.filePaths[0]);
}

async function selectWorkspace(_event, workspacePath) {
  const selectedPath = String(workspacePath ?? "").trim();

  if (!selectedPath || !(await pathExists(selectedPath))) {
    throw new Error("That workspace folder could not be found.");
  }

  return setActiveWorkspace(selectedPath);
}

async function clearWorkspace() {
  return setActiveWorkspace(null);
}

async function hasUncommittedChanges(directory = getWorkspaceDirectory()) {
  if (!(await isGitRepo(directory))) {
    return false;
  }

  return Boolean(await gitOutput(["status", "--porcelain"], directory));
}

async function switchWorkspaceBranch(_event, branch) {
  const directory = getWorkspaceDirectory();
  const branchName = String(branch ?? "").trim();

  if (!branchName) {
    throw new Error("Choose a branch first.");
  }

  if (!(await isGitRepo(directory))) {
    throw new Error("The selected workspace is not a git repository.");
  }

  const branches = await listBranches(directory);

  if (!branches.includes(branchName)) {
    throw new Error(`Branch '${branchName}' was not found in this workspace.`);
  }

  if (await hasUncommittedChanges(directory)) {
    throw new Error("Commit or stash local changes before switching branches.");
  }

  await gitOutput(["checkout", branchName], directory);
  mainWindow?.webContents.send("workspace:changed", await getWorkspaceContext());
  return getWorkspaceContext();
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

        if (event.directory !== getWorkspaceDirectory()) {
          continue;
        }

        const normalized = normalizeEventPayload(event.payload);

        if (normalized) {
          if (normalized.type === "permission.asked") {
            void handlePermissionRequest(client, normalized.request);
          }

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

function attachmentsFromParts(parts = []) {
  return parts
    .filter((part) => part.type === "file" && typeof part.url === "string")
    .map((part) => ({
      filename: part.filename,
      mediaType: part.mime ?? "application/octet-stream",
      url: part.url,
    }));
}

function permissionRule(permission, action) {
  return {
    permission,
    pattern: "*",
    action,
  };
}

function normalizePermissionMode(mode) {
  if (mode === "auto-review" || mode === "full-access") {
    return mode;
  }

  return "default";
}

function permissionRulesForMode(mode) {
  const normalizedMode = normalizePermissionMode(mode);

  if (normalizedMode === "full-access") {
    return knownPermissions.map((permission) => permissionRule(permission, "allow"));
  }

  if (normalizedMode === "auto-review") {
    return knownPermissions.map((permission) =>
      permissionRule(
        permission,
        autoReviewAllowedPermissions.includes(permission) ? "allow" : "ask"
      )
    );
  }

  return knownPermissions.map((permission) =>
    permissionRule(
      permission,
      readOnlyPermissions.includes(permission) ? "allow" : "ask"
    )
  );
}

function permissionReplyForMode(mode, request) {
  const normalizedMode = normalizePermissionMode(mode);
  const permission = request?.permission;

  if (normalizedMode === "full-access") {
    return "always";
  }

  if (normalizedMode === "auto-review") {
    return autoReviewAllowedPermissions.includes(permission) ? "once" : "reject";
  }

  return readOnlyPermissions.includes(permission) ? "always" : "reject";
}

async function handlePermissionRequest(client, request) {
  if (!request?.id) {
    return;
  }

  const mode = sessionPermissionModes.get(request.sessionID) ?? "default";

  if (mode === "default" && !readOnlyPermissions.includes(request.permission)) {
    appendLog("glass", `Forwarding ${request.permission} permission to renderer for user approval.`);
    return;
  }

  const reply = permissionReplyForMode(mode, request);
  const message =
    reply === "reject"
      ? `Glass ${mode} mode denied ${request.permission}. Choose Full access to allow it.`
      : undefined;

  const result = await client.permission.reply({
    requestID: request.id,
    directory: getWorkspaceDirectory(),
    reply,
    message,
  });

  if (result.error) {
    appendLog(
      "glass",
      `Failed to reply to ${request.permission} permission: ${formatError(result.error)}`
    );
    return;
  }

  appendLog("glass", `${mode} permissions replied ${reply} to ${request.permission}.`);
}

async function replyPermission(_event, payload = {}) {
  const requestID = String(payload.requestID ?? "").trim();
  const reply = payload.reply;

  if (!requestID || !reply) {
    throw new Error("requestID and reply are required.");
  }

  const client = await getReadyClient();
  unwrap(
    await client.permission.reply({
      requestID,
      directory: getWorkspaceDirectory(),
      reply,
      message: payload.message,
    }),
    "Replying to permission"
  );
}

function safePromptAttachments(attachments = []) {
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

function promptParts(text, attachments = []) {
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

function sessionSummary(session, workspacePath = activeWorkspacePath) {
  const isLocal = workspacePath === null;

  return {
    id: session.id,
    title: session.title,
    updatedAt: session.time?.updated ?? session.time?.created ?? Date.now(),
    workspaceName: isLocal ? "Chats" : path.basename(workspacePath),
    workspacePath,
  };
}

function messageSummary(message) {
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
        directory: getWorkspaceDirectory(),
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

async function listSessionsForDirectory(client, directory, workspacePath) {
  try {
    const sessions = unwrap(
      await client.session.list({
        directory,
        limit: 40,
        roots: true,
      }),
      "Listing sessions"
    );

    return sessions
      .map((session) => sessionSummary(session, workspacePath))
      .sort((a, b) => b.updatedAt - a.updatedAt);
  } catch (error) {
    appendLog("glass", `Could not list sessions for ${directory}: ${formatError(error)}`);
    return [];
  }
}

async function listSessions() {
  const client = await getReadyClient();
  const sessionGroups = [];
  const workspacePaths = [
    activeWorkspacePath,
    ...recentWorkspacePaths,
  ].filter(Boolean);
  const uniqueWorkspacePaths = [...new Set(workspacePaths)];

  for (const workspacePath of uniqueWorkspacePaths) {
    sessionGroups.push(
      ...(await listSessionsForDirectory(
        client,
        workspacePath,
        workspacePath
      ))
    );
  }

  sessionGroups.push(
    ...(await listSessionsForDirectory(client, getLocalDirectory(), null))
  );

  return sessionGroups.sort((a, b) => b.updatedAt - a.updatedAt);
}

async function loadSession(_event, payload) {
  const sessionID =
    typeof payload === "string" ? payload : String(payload?.sessionID ?? "");
  const workspacePath =
    typeof payload === "object" && "workspacePath" in payload
      ? payload.workspacePath
      : activeWorkspacePath;

  if (!sessionID) {
    throw new Error("Choose a chat session first.");
  }

  await setActiveWorkspace(workspacePath ?? null);
  const client = await getReadyClient();
  const session = unwrap(
    await client.session.get({
      sessionID,
      directory: getWorkspaceDirectory(),
    }),
    "Loading session"
  );
  const messages = unwrap(
    await client.session.messages({
      sessionID,
      directory: getWorkspaceDirectory(),
      limit: 200,
    }),
    "Loading session messages"
  )
    .slice()
    .sort((a, b) => a.info.time.created - b.info.time.created)
    .map(messageSummary)
    .filter(Boolean);

  return {
    session: sessionSummary(session, activeWorkspacePath),
    messages,
    workspaceContext: await getWorkspaceContext(),
  };
}

async function sendPrompt(_event, payload = {}) {
  const text = String(payload.text ?? "").trim();
  const attachments = safePromptAttachments(payload.attachments);
  const permissionMode = normalizePermissionMode(payload.permissionMode);
  const permission = permissionRulesForMode(permissionMode);

  if (!text && attachments.length === 0) {
    throw new Error("Prompt cannot be empty.");
  }

  const client = await getReadyClient();
  const model = await configureModel(client, payload.settings);
  const sessionID =
    payload.sessionID ??
    unwrap(
      await client.session.create({
        directory: getWorkspaceDirectory(),
        permission,
        title: titleFromPrompt(text || attachments[0]?.filename || "Attached file"),
      }),
      "Creating opencode session"
    ).id;

  sessionPermissionModes.set(sessionID, permissionMode);

  if (payload.sessionID) {
    unwrap(
      await client.session.update({
        sessionID,
        directory: getWorkspaceDirectory(),
        permission,
      }),
      "Updating session permissions"
    );
  }

  const promptResult = await client.session.promptAsync({
      sessionID,
      directory: getWorkspaceDirectory(),
      agent: payload.planMode ? "plan" : "build",
      model,
      parts: promptParts(text, attachments),
    });

  if (promptResult.error) {
    throw new Error(`Sending prompt to opencode failed: ${formatError(promptResult.error)}`);
  }

  return {
    sessionID,
  };
}

async function abortSession(_event, sessionID) {
  if (!sessionID) {
    throw new Error("No session ID provided.");
  }

  const client = await getReadyClient();
  unwrap(
    await client.session.abort({
      sessionID,
      directory: getWorkspaceDirectory(),
    }),
    "Aborting session"
  );
}

async function deleteSession(_event, sessionID) {
  if (!sessionID) {
    throw new Error("No session ID provided.");
  }

  const client = await getReadyClient();
  unwrap(
    await client.session.delete({
      sessionID,
      directory: getWorkspaceDirectory(),
    }),
    "Deleting session"
  );
}

async function renameSession(_event, payload = {}) {
  const sessionID = String(payload.sessionID ?? "").trim();
  const title = String(payload.title ?? "").trim();

  if (!sessionID) {
    throw new Error("No session ID provided.");
  }

  if (!title) {
    throw new Error("Title cannot be empty.");
  }

  const client = await getReadyClient();
  unwrap(
    await client.session.update({
      sessionID,
      directory: getWorkspaceDirectory(),
      title,
    }),
    "Renaming session"
  );
}

ipcMain.handle("runtime:status", async () => {
  const check = await checkOpencodeInstalled();
  return getRuntimeStatus({ check });
});

ipcMain.handle("workspace:context", getWorkspaceContext);
ipcMain.handle("workspace:choose", chooseWorkspace);
ipcMain.handle("workspace:select", selectWorkspace);
ipcMain.handle("workspace:clear", clearWorkspace);
ipcMain.handle("workspace:switchBranch", switchWorkspaceBranch);
ipcMain.handle("opencode:start", startOpencode);
ipcMain.handle("opencode:stop", stopOpencode);
ipcMain.handle("sessions:list", listSessions);
ipcMain.handle("session:load", loadSession);
ipcMain.handle("session:abort", abortSession);
ipcMain.handle("session:delete", deleteSession);
ipcMain.handle("session:rename", renameSession);
ipcMain.handle("permission:reply", replyPermission);
ipcMain.handle("secrets:get", getSecrets);
ipcMain.handle("secrets:set", setSecrets);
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
