import { execFile, spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { access, mkdir, readFile, writeFile } from "node:fs/promises";
import {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  nativeTheme,
  net as electronNet,
  Notification,
  safeStorage,
  shell,
} from "electron";
import { createOpencodeClient } from "@opencode-ai/sdk/v2/client";
import { fileURLToPath } from "node:url";
import net from "node:net";
import path from "node:path";

import { createAppearance } from "./appearance.mjs";
import { memoryFilesPattern, permissionRulesForAccess } from "./automations/permissions.mjs";
import { runAutomationSession } from "./automations/run-session.mjs";
import { createAutomationScheduler } from "./automations/scheduler.mjs";
import { createAutomationStore } from "./automations/store.mjs";
import { createConnections } from "./connections/index.mjs";
import { createEventSubscription } from "./event-subscription.mjs";
import { catalogOptions, fetchEndpointModels } from "./models.mjs";
import {
  createToolInputTracker,
  formatError,
  messageSummary,
  normalizeEventPayload,
  promptParts,
  runningMessageSummary,
  safePromptAttachments,
  splitModelSelection,
  titleFromPrompt,
  unwrap,
} from "./opencode-data.mjs";
import { createMemory } from "./memory/index.mjs";
import {
  findModulesDir,
  findOpencode,
  opencodeCandidates,
  opencodeProblem,
} from "./opencode-binary.mjs";
import {
  normalizePermissionMode,
  permissionReplyForMode,
  permissionRulesForMode,
} from "./permissions.mjs";
import { createPluginPackages } from "./plugin-packages.mjs";
import { createProviderGateway } from "./provider-gateway.mjs";
import {
  apiKeyName,
  buildRuntimeConfig,
  customProviderID,
  normalizeBaseUrl,
  resolveUpstream,
  savedKeys,
} from "./runtime-config.mjs";
import { createSecretStore } from "./secrets.mjs";
import { draftSkillFromChat, isDraftSession } from "./skill-draft.mjs";
import { readShellPath } from "./shell-path.mjs";
import { addRecent, parseWorkspaces } from "./workspaces.mjs";
import {
  builtinSkillsConfig,
  registerSkillHandlers,
  reloadSkillsIfChanged,
  skillPromptPart,
} from "./skills-ipc.mjs";
import { createBrowser } from "./browser/index.mjs";
import { registerBrowserHandlers } from "./browser/ipc.mjs";
import { BROWSER_SERVER_NAME } from "./browser/server.mjs";
import { createSpending } from "./spending.mjs";
import { registerWorkHandlers } from "./work-ipc.mjs";
import { visibleMessages } from "./work-data.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
// Running from source starts in this repository. The installed app starts with no folder.
const sourceRoot = app.isPackaged ? null : path.resolve(__dirname, "../../../..");

const addToolInput = createToolInputTracker();

let mainWindow;
let opencodeProcess;
let opencodePort;
let opencodeCheck;
let opencodeStarting;
let opencodeConfig;
let customProvider;
let gatewayUrl;
const pluginPackages = createPluginPackages({
  source: app.isPackaged
    ? path.join(process.resourcesPath, "opencode-plugin")
    : path.join(__dirname, "../../dist/opencode-plugin"),
  log: (message) => appendLog("glass", message),
});
// What each custom endpoint last said it can run.
const endpointModels = new Map();
let opencodeLogs = [];
let activeWorkspacePath = sourceRoot;
let recentWorkspacePaths = sourceRoot ? [sourceRoot] : [];
let shellPath;
const sessionPermissionModes = new Map();
const memory = createMemory({
  directory: path.join(app.getPath("userData"), "memory"),
  log: (message) => appendLog("glass", message),
  onChange: (change) => mainWindow?.webContents.send("memory:changed", change),
});
// Which folder each waiting request came from. opencode needs it with the answer.
const requestDirectories = new Map();
// Chats started by an automation, and their subagents.
const automationSessionIDs = new Set();
// Text of replies still being written, by session and part.
const liveText = new Map();
// Keeps other programs and web pages on this computer from controlling the agent.
const opencodePassword = randomBytes(32).toString("hex");
const gateway = createProviderGateway({
  // Electron's fetch uses the system proxy settings.
  fetch: (url, options) => electronNet.fetch(url, options),
  getUpstream: async (providerID) =>
    resolveUpstream(providerID, {
      secrets: await readSecrets(),
      custom: await readCustomProvider(),
    }),
});

const appearance = createAppearance({
  getPath: () => path.join(app.getPath("userData"), "appearance.json"),
  nativeTheme,
  warn: (message) => appendLog("glass", message),
});

const secretStore = createSecretStore({
  getPath: () => path.join(app.getPath("userData"), "secrets.json"),
  safeStorage,
  warn: (message) => appendLog("glass", message),
});
const readSecrets = secretStore.read;
const writeSecrets = secretStore.write;

/** Tells the renderer which providers have a key. The keys themselves stay here. */
async function getSecrets(_event, payload = {}) {
  let secrets = await readSecrets();

  // Glass used to keep one key for every provider. It belongs to the one in use.
  if (secrets.apiKey) {
    const name = apiKeyName(payload.provider);
    await writeSecrets({ [name]: secrets[name] || secrets.apiKey, apiKey: "" });
    secrets = await readSecrets();
  }

  return { savedKeys: savedKeys(secrets) };
}

async function setSecrets(_event, payload = {}) {
  await writeSecrets({ [apiKeyName(payload.provider)]: String(payload.apiKey ?? "").trim() });
  return { savedKeys: savedKeys(await readSecrets()) };
}

// ---------------------------------------------------------------------------
// Model providers
// ---------------------------------------------------------------------------

function getProvidersPath() {
  return path.join(app.getPath("userData"), "providers.json");
}

async function readCustomProvider() {
  if (customProvider === undefined) {
    try {
      customProvider = JSON.parse(await readFile(getProvidersPath(), "utf-8")).custom ?? null;
    } catch {
      customProvider = null;
    }
  }

  return customProvider;
}

async function saveCustomProvider(next) {
  customProvider = next;
  await writeFile(getProvidersPath(), JSON.stringify({ custom: next }, null, 2), "utf-8");
}

function startGateway() {
  gatewayUrl ??= gateway.listen();
  return gatewayUrl;
}

async function readRuntimeConfig() {
  return JSON.stringify({
    ...buildRuntimeConfig({
      secrets: await readSecrets(),
      custom: await readCustomProvider(),
      gatewayUrl: await startGateway(),
      gatewayToken: gateway.token,
      mcp: {
        ...(await connections.start()),
        [BROWSER_SERVER_NAME]: await browser.startServer(),
      },
    }),
    ...(await builtinSkillsConfig()),
  });
}

// ---------------------------------------------------------------------------
// Connections — email, calendar, Slack and other tools
// ---------------------------------------------------------------------------

function openInBrowser(target) {
  const url = new URL(target);
  const local =
    url.protocol === "http:" && ["localhost", "127.0.0.1"].includes(url.hostname);
  if (url.protocol !== "https:" && !local) {
    throw new Error("Glass only opens secure web addresses.");
  }
  return shell.openExternal(url.toString());
}

// The page that the person and the agent share.
const browser = createBrowser({
  getWindow: () => mainWindow,
  // opencode's own server has no password, so web pages must not reach it.
  isBlockedAddress: (url) => {
    const { hostname, port } = new URL(url);
    return Boolean(opencodePort) && port === String(opencodePort) && isLoopback(hostname);
  },
  log: (message) => appendLog("browser", message),
});
registerBrowserHandlers(browser);

function isLoopback(hostname) {
  return (
    hostname === "localhost" ||
    hostname.endsWith(".localhost") ||
    hostname.startsWith("127.") ||
    ["0.0.0.0", "[::]", "[::1]"].includes(hostname) ||
    hostname.startsWith("[::ffff:7f")
  );
}

const connections = createConnections({
  load: async () => (await readSecrets()).connections,
  save: (value) => writeSecrets({ connections: value }),
  openUrl: openInBrowser,
  log: (message) => appendLog("connections", message),
  onChange: (list) => mainWindow?.webContents.send("connections:changed", list),
});

function getOpencodeUrl() {
  return opencodePort ? `http://127.0.0.1:${opencodePort}` : null;
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1120,
    height: 760,
    minWidth: 900,
    minHeight: 620,
    backgroundColor: appearance.windowColor(),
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
      // Lets Chromium's own viewer show PDF previews.
      plugins: true,
      preload: path.join(__dirname, "../preload/preload.cjs"),
    },
  });

  const createdWindow = mainWindow;
  createdWindow.on("closed", () => {
    // On macOS Glass, and its automations, keep running without a window.
    if (mainWindow === createdWindow) {
      mainWindow = undefined;
    }
  });

  // Links open in the person's browser. A page opened in a Glass window would
  // get Glass's own access to chats and files.
  const { webContents } = mainWindow;
  webContents.setWindowOpenHandler(({ url }) => {
    try {
      void openInBrowser(url);
    } catch {
      appendLog("glass", "Blocked a link that isn't a secure web address.");
    }
    return { action: "deny" };
  });
  webContents.on("will-navigate", (event) => {
    if (event.url !== webContents.getURL()) event.preventDefault();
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

async function checkOpencodeInstalled() {
  if (!opencodeCheck?.installed) {
    opencodeCheck = await findOpencode(
      app.isPackaged
        ? opencodeCandidates({ bundledDir: path.join(process.resourcesPath, "opencode") })
        : opencodeCandidates({ modulesDir: findModulesDir() })
    );
  }

  return opencodeCheck;
}

function getWorkspaceDirectory() {
  return activeWorkspacePath ?? getLocalDirectory();
}

function getLocalDirectory() {
  return app.getPath("home");
}

function getWorkspacesPath() {
  return path.join(app.getPath("userData"), "workspaces.json");
}

async function restoreWorkspaces() {
  const saved = await readFile(getWorkspacesPath(), "utf-8").then(parseWorkspaces, () => null);

  if (saved) {
    recentWorkspacePaths = saved.recent;
    activeWorkspacePath = saved.active;
  }
}

async function saveWorkspaces() {
  try {
    await writeFile(
      getWorkspacesPath(),
      JSON.stringify({ recent: recentWorkspacePaths, active: activeWorkspacePath }, null, 2),
      "utf-8"
    );
  } catch (error) {
    appendLog("glass", `Could not save your folders: ${formatError(error)}`);
  }
}

async function setActiveWorkspace(workspacePath) {
  activeWorkspacePath = workspacePath;

  if (activeWorkspacePath) {
    recentWorkspacePaths = addRecent(recentWorkspacePaths, activeWorkspacePath);
  }

  await saveWorkspaces();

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
    directory,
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

  const credentials = Buffer.from(`opencode:${opencodePassword}`).toString("base64");
  return createOpencodeClient({
    baseUrl,
    headers: { Authorization: `Basic ${credentials}` },
  });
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

function trackEvent(client, event, directory) {
  switch (event.type) {
    case "session.created": {
      // A subagent's session works under the permissions of the chat that started it.
      const parentMode = sessionPermissionModes.get(event.info?.parentID);

      if (parentMode) {
        sessionPermissionModes.set(event.sessionID, parentMode);
      }

      if (automationSessionIDs.has(event.info?.parentID)) {
        automationSessionIDs.add(event.sessionID);
      }
      return;
    }
    case "message.part.delta": {
      if (event.field !== "text") return;

      const parts = liveText.get(event.sessionID) ?? new Map();
      parts.set(event.partID, (parts.get(event.partID) ?? "") + event.delta);
      liveText.set(event.sessionID, parts);
      return;
    }
    case "session.idle":
    case "session.deleted":
      liveText.delete(event.sessionID);
      return;
    case "permission.asked":
      requestDirectories.set(event.request.id, directory);
      void handlePermissionRequest(client, event.request, directory);
      return;
    case "question.asked":
      requestDirectories.set(event.request.id, directory);
      return;
    case "permission.replied":
    case "question.replied":
    case "question.rejected":
      requestDirectories.delete(event.requestID);
      return;
  }
}

let eventClient;
const eventSubscription = createEventSubscription({
  openStream: async (signal) => {
    eventClient = await waitForOpencodeReady();
    return (await eventClient.global.event({ signal })).stream;
  },
  onEvent: (event) => {
    const normalized = normalizeEventPayload(event.payload);

    if (normalized?.type === "message.updated") {
      spending.record(normalized.info, event.directory).catch((error) => {
        appendLog("glass", `Could not save spending: ${formatError(error)}`);
      });
    }

    if (normalized && !isDraftSession(normalized.sessionID)) {
      const complete = addToolInput(normalized);
      trackEvent(eventClient, complete, event.directory);

      // Automation runs refuse these themselves, so the window never asks.
      if (complete.type === "permission.asked" && automationSessionIDs.has(complete.sessionID)) {
        return;
      }

      sendOpencodeEvent(complete);
    }
  },
  onError: (error) => appendLog("glass", `opencode event stream error: ${formatError(error)}`),
  shouldReconnect: () => Boolean(opencodeProcess && !opencodeProcess.killed),
});

function startOpencode() {
  opencodeStarting ??= launchOpencode().finally(() => {
    opencodeStarting = undefined;
  });
  return opencodeStarting;
}

async function launchOpencode() {
  if (opencodeProcess && !opencodeProcess.killed) {
    return getRuntimeStatus({ message: "opencode is already running." });
  }

  const check = await checkOpencodeInstalled();

  if (!check.installed) {
    return getRuntimeStatus({
      error: opencodeProblem(check),
      check,
    });
  }

  const config = await readRuntimeConfig();
  await prepareFolders();
  shellPath ??= app.isPackaged ? readShellPath() : Promise.resolve(null);
  const terminalPath = await shellPath;
  opencodePort = await getFreePort();
  opencodeLogs = [];
  appendLog("glass", `Starting opencode ${check.version} on 127.0.0.1:${opencodePort}`);

  opencodeConfig = config;
  const child = spawn(
    check.path,
    [
      "serve",
      "--hostname",
      "127.0.0.1",
      "--port",
      String(opencodePort),
    ],
    {
      cwd: sourceRoot ?? getLocalDirectory(),
      env: {
        ...process.env,
        ...(terminalPath ? { PATH: terminalPath } : {}),
        OPENCODE_CONFIG_CONTENT: config,
        OPENCODE_SERVER_USERNAME: "opencode",
        OPENCODE_SERVER_PASSWORD: opencodePassword,
      },
    }
  );
  opencodeProcess = child;

  child.stdout?.on("data", (chunk) => appendLog("stdout", chunk));
  child.stderr?.on("data", (chunk) => appendLog("stderr", chunk));

  child.once("error", (error) => {
    appendLog("glass", error.message);
  });

  child.once("exit", (code, signal) => {
    appendLog("glass", `opencode exited with code ${code ?? "null"} signal ${signal ?? "null"}`);

    // A replacement may already be running.
    if (opencodeProcess !== child) {
      return;
    }

    eventSubscription.stop();
    opencodeProcess = undefined;
    opencodePort = undefined;
    mainWindow?.webContents.send("opencode:status", getRuntimeStatus());
  });

  void waitForOpencodeReady()
    .then(() => eventSubscription.start())
    .catch((error) => {
      appendLog("glass", `opencode failed to become ready: ${formatError(error)}`);
    });

  return getRuntimeStatus({
    check,
    message: "opencode start requested.",
  });
}

/** Asks opencode to stop, and makes it stop when it is too stuck to listen. */
function endProcess(child) {
  return new Promise((resolve) => {
    if (child.exitCode !== null || child.signalCode !== null) {
      resolve();
      return;
    }

    const timer = setTimeout(() => child.kill("SIGKILL"), 2000);
    child.once("exit", () => {
      clearTimeout(timer);
      resolve();
    });
    child.kill("SIGTERM");
  });
}

function stopOpencode() {
  if (!opencodeProcess || opencodeProcess.killed) {
    opencodeProcess = undefined;
    opencodePort = undefined;
    return getRuntimeStatus({ message: "opencode is not running." });
  }

  appendLog("glass", "Stopping opencode.");
  eventSubscription.stop();
  void endProcess(opencodeProcess);
  opencodeProcess = undefined;
  opencodePort = undefined;

  return getRuntimeStatus({ message: "opencode stopped." });
}

async function hasRunningSession(client) {
  const directories = new Set([
    getWorkspaceDirectory(),
    getLocalDirectory(),
    ...recentWorkspacePaths,
    ...automations.list().map(automationDirectory),
  ]);

  for (const directory of directories) {
    const { data } = await client.session.status({ directory });

    if (Object.values(data ?? {}).some((status) => status.type !== "idle")) {
      return true;
    }
  }

  return false;
}

/** opencode reads its settings only when it starts, so changed settings need a restart. */
async function applyRuntimeConfig() {
  await opencodeStarting;

  if (!opencodeProcess || opencodeProcess.killed) {
    return;
  }

  if ((await readRuntimeConfig()) === opencodeConfig) {
    return;
  }

  if (await hasRunningSession(await waitForOpencodeReady())) {
    throw new Error(
      "Your model settings changed while another chat is running. Stop that chat or let it finish, then send this again."
    );
  }

  appendLog("glass", "Restarting opencode to apply new settings.");
  stopOpencode();
}

async function handlePermissionRequest(client, request, directory) {
  const mode = sessionPermissionModes.get(request.sessionID) ?? "default";
  const reply = permissionReplyForMode(mode, request);

  if (!reply) {
    appendLog("glass", `Asking you about ${request.permission}.`);
    return;
  }

  const result = await client.permission.reply({ requestID: request.id, directory, reply });

  if (result.error) {
    appendLog(
      "glass",
      `Failed to reply to ${request.permission} permission: ${formatError(result.error)}`
    );
    return;
  }

  appendLog("glass", `${mode} permissions replied ${reply} to ${request.permission}.`);
}

function requestTarget(payload) {
  const requestID = String(payload?.requestID ?? "").trim();

  if (!requestID) {
    throw new Error("requestID is required.");
  }

  return {
    requestID,
    directory: requestDirectories.get(requestID) ?? getWorkspaceDirectory(),
  };
}

async function replyPermission(_event, payload = {}) {
  const target = requestTarget(payload);

  if (!payload.reply) {
    throw new Error("reply is required.");
  }

  const client = await getReadyClient();
  unwrap(
    await client.permission.reply({ ...target, reply: payload.reply, message: payload.message }),
    "Replying to permission"
  );
}

/** Answers the agent's question, or declines it when `answers` is null. */
async function replyQuestion(_event, payload = {}) {
  const target = requestTarget(payload);
  const client = await getReadyClient();

  unwrap(
    payload.answers
      ? await client.question.reply({ ...target, answers: payload.answers })
      : await client.question.reject(target),
    "Answering the question"
  );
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

function prepareFolders() {
  return pluginPackages.prepare([
    getWorkspaceDirectory(),
    getLocalDirectory(),
    ...recentWorkspacePaths,
  ]);
}

async function getReadyClient() {
  await prepareFolders();

  if (!opencodeProcess || opencodeProcess.killed) {
    const status = await startOpencode();

    if (status.error) {
      throw new Error(status.error);
    }
  }

  const client = await waitForOpencodeReady();
  await eventSubscription.start();
  return client;
}

async function configureModel(settings = {}) {
  const selection = splitModelSelection(settings);
  // Every chat, skill draft and automation passes through here before it runs.
  await spending.requireWithinLimit({ free: settings.provider === "custom" });

  if (settings.provider === "custom") {
    const baseUrl = normalizeBaseUrl(settings.baseUrl);
    const current = await readCustomProvider();
    const saved = current?.baseUrl === baseUrl ? current.models : [];
    const models = [
      ...new Set([...saved, ...(endpointModels.get(baseUrl) ?? []), selection.modelID]),
    ];

    if (current?.baseUrl !== baseUrl || models.length !== saved.length) {
      await saveCustomProvider({ baseUrl, models });
    }
  }

  await applyRuntimeConfig();
  return selection;
}

async function listModels(_event, payload = {}) {
  if (payload.provider === customProviderID) {
    const baseUrl = normalizeBaseUrl(payload.baseUrl);
    const upstream = resolveUpstream(customProviderID, {
      secrets: await readSecrets(),
      custom: { baseUrl },
    });
    const models = await fetchEndpointModels({
      ...upstream,
      fetch: (url, options) => electronNet.fetch(url, options),
    });

    endpointModels.set(baseUrl, models);
    return {
      options: models.map((model) => ({ label: model, value: model })),
      defaultModel: models[0],
    };
  }

  const client = await getReadyClient();
  const catalog = unwrap(
    await client.provider.list({ directory: getWorkspaceDirectory() }),
    "Loading models"
  );
  const options = catalogOptions(
    catalog.all.find((provider) => provider.id === payload.provider),
    payload.provider
  );
  const recommended = catalog.default[payload.provider];

  return {
    options,
    defaultModel:
      options.find((option) => option.value.endsWith(`/${recommended}`))?.value ??
      options.find((option) => option.value === recommended)?.value ??
      options[0]?.value ??
      null,
  };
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
  const statuses = await client.session.status({ directory: getWorkspaceDirectory() });
  const running = (statuses.data?.[sessionID]?.type ?? "idle") !== "idle";
  const messages = unwrap(
    await client.session.messages({
      sessionID,
      directory: getWorkspaceDirectory(),
      limit: 200,
    }),
    "Loading session messages"
  );
  const visible = visibleMessages(messages, session.revert).sort((a, b) => a.info.time.created - b.info.time.created);

  return {
    session: sessionSummary(session, activeWorkspacePath),
    running,
    messages: visible
      .map((message, index) =>
        running && index === visible.length - 1 && message.info.role === "assistant"
          ? runningMessageSummary(message, liveText.get(sessionID))
          : messageSummary(message)
      )
      .filter(Boolean),
    workspaceContext: await getWorkspaceContext(),
  };
}

async function sendPrompt(_event, payload = {}) {
  const text = String(payload.text ?? "").trim();
  const attachments = safePromptAttachments(payload.attachments);
  const permissionMode = normalizePermissionMode(payload.permissionMode);

  if (!text && attachments.length === 0) {
    throw new Error("Prompt cannot be empty.");
  }

  const skillPart = payload.skillPath
    ? await skillPromptPart(payload.skillPath, activeWorkspacePath)
    : null;
  const model = await configureModel(payload.settings);
  const client = await getReadyClient();
  await connections.settled();
  const permission = permissionRulesForMode(
    permissionMode,
    connections.readOnlyPermissions()
  );
  await reloadSkillsIfChanged(client, getWorkspaceDirectory());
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
  // Sent before the first event of this chat, so the window knows which chat is its own.
  sendOpencodeEvent({ type: "chat.started", sessionID, clientRequestID: payload.clientRequestID });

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

  const system = await memory.prepare(client, {
    directory: getWorkspaceDirectory(),
    workspacePath: activeWorkspacePath,
  });

  const promptResult = await client.session.promptAsync({
      sessionID,
      directory: getWorkspaceDirectory(),
      agent: payload.planMode ? "plan" : "build",
      model,
      parts: [...promptParts(text, attachments), ...(skillPart ? [skillPart] : [])],
      system,
    });

  if (promptResult.error) {
    throw new Error(`Sending prompt to opencode failed: ${formatError(promptResult.error)}`);
  }

  return {
    sessionID,
  };
}

async function draftSkill(_event, payload = {}) {
  const directory = getWorkspaceDirectory();
  const model = await configureModel(payload.settings);

  return draftSkillFromChat({
    client: await getReadyClient(),
    directory,
    model,
    sessionID: payload.sessionID,
  });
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

// ---------------------------------------------------------------------------
// Spending: what model replies cost, and the monthly limit
// ---------------------------------------------------------------------------

const spending = createSpending({
  folder: path.join(app.getPath("userData"), "spending"),
  homeFolder: getLocalDirectory(),
  onChange: (summary) => mainWindow?.webContents.send("spending:changed", summary),
  onLimitReached: (reply) => {
    mainWindow?.webContents.send("spending:limitReached");
    stopAtLimit(reply).catch((error) => {
      appendLog("glass", `Could not stop at the spending limit: ${formatError(error)}`);
    });
  },
});

/** Stops the whole chat a reply belongs to, also when a helper it started sent the reply. */
async function stopAtLimit({ sessionID, directory }) {
  const client = await getReadyClient();
  let session = unwrap(await client.session.get({ sessionID, directory }), "Loading session");

  while (session.parentID) {
    session = unwrap(
      await client.session.get({ sessionID: session.parentID, directory }),
      "Loading session"
    );
  }

  unwrap(await client.session.abort({ sessionID: session.id, directory }), "Stopping the chat");
}

ipcMain.handle("spending:get", () => spending.summary());
ipcMain.handle("spending:chat", async (_event, sessionID) =>
  spending.chat(await getReadyClient(), sessionID, getWorkspaceDirectory())
);
ipcMain.handle("spending:setLimit", (_event, limit) => spending.setLimit(limit));

// ---------------------------------------------------------------------------
// Automations: prompts that run on a schedule while Glass is open
// ---------------------------------------------------------------------------

const automations = createAutomationScheduler({
  store: createAutomationStore(path.join(app.getPath("userData"), "automations.json")),
  execute: executeAutomation,
  onChange: (list) => mainWindow?.webContents.send("automations:changed", list),
  onError: (error) => appendLog("glass", `Automation error: ${formatError(error)}`),
  onFinished: notifyAutomationFinished,
});

function automationDirectory(automation) {
  return automation.workspacePath ?? getLocalDirectory();
}

async function executeAutomation({ automation, run, signal, onSession }) {
  const directory = automationDirectory(automation);

  if (!(await pathExists(directory))) {
    throw new Error(`The folder ${directory} could not be found.`);
  }

  // Fails the run if the skill was deleted or renamed since.
  const skillPart = automation.skillPath
    ? await skillPromptPart(automation.skillPath, automation.workspacePath)
    : null;
  const model = await configureModel(automation.model);
  const client = await getReadyClient();
  await reloadSkillsIfChanged(client, directory);

  await connections.settled();

  return runAutomationSession({
    client,
    directory,
    formatError,
    model,
    onSession: (sessionID) => {
      automationSessionIDs.add(sessionID);
      onSession(sessionID);
    },
    memoryPrompt: automation.useMemory
      ? await memory.prepareRun(automation.workspacePath)
      : undefined,
    permission: permissionRulesForAccess(automation.access, {
      connectedReadTools: connections.readOnlyPermissions(),
      protectedFiles: memoryFilesPattern(memory.directory, app.getPath("home")),
    }),
    prompt: automation.prompt,
    signal,
    skillPart,
    title: `${automation.name} · ${new Date(run.startedAt).toLocaleString([], {
      dateStyle: "medium",
      timeStyle: "short",
    })}`,
  });
}

function notifyAutomationFinished({ automation, run, pausedAfterFailures }) {
  if (run.status === "stopped" || !Notification.isSupported()) {
    return;
  }

  const succeeded = run.status === "succeeded";
  const detail = (succeeded ? run.summary : run.error) ?? "";
  const notification = new Notification({
    title: succeeded ? automation.name : `${automation.name} did not finish`,
    body: pausedAfterFailures
      ? `Paused after repeated failures. ${detail}`
      : detail.slice(0, 200) || "Finished.",
  });

  notification.on("click", () => {
    openAutomationRun({ sessionID: run.sessionID, workspacePath: automation.workspacePath });
  });
  notification.show();
}

function openAutomationRun(target) {
  const send = () => {
    if (target.sessionID) {
      mainWindow?.webContents.send("automation:open", target);
    }
  };

  if (mainWindow) {
    focusMainWindow();
    send();
    return;
  }

  createWindow();
  mainWindow.webContents.once("did-finish-load", send);
}

function focusMainWindow() {
  if (mainWindow?.isMinimized()) {
    mainWindow.restore();
  }
  mainWindow?.show();
  mainWindow?.focus();
}

ipcMain.handle("automations:list", () => automations.list());
ipcMain.handle("automations:save", (_event, input) => automations.save(input));
ipcMain.handle("automations:setEnabled", (_event, { id, enabled }) =>
  automations.setEnabled(id, enabled)
);
ipcMain.handle("automations:delete", (_event, id) => automations.remove(id));
ipcMain.handle("automations:run", (_event, id) => automations.runNow(id));
ipcMain.handle("automations:stop", (_event, id) => automations.stopRun(id));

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
ipcMain.handle("question:reply", replyQuestion);
ipcMain.handle("secrets:get", getSecrets);
ipcMain.handle("secrets:set", setSecrets);
ipcMain.handle("models:list", listModels);
ipcMain.handle("chat:send", sendPrompt);
ipcMain.handle("theme:get", () => appearance.getTheme());
ipcMain.handle("theme:set", (_event, theme) => appearance.setTheme(theme));
ipcMain.handle("connections:run", (_event, action, payload) =>
  connections.run(action, payload)
);
ipcMain.handle("skills:draft", draftSkill);
registerSkillHandlers({
  getWindow: () => mainWindow,
  getWorkspace: () => activeWorkspacePath,
});
ipcMain.handle("memory:get", (_event, workspacePath) => memory.overview(workspacePath));
ipcMain.handle("memory:save", async (_event, { text, replaces, workspacePath }) => {
  await memory.save(text, { replaces, workspacePath });
});
ipcMain.handle("memory:remove", async (_event, { text, workspacePath }) => {
  await memory.remove(text, { workspacePath });
});
ipcMain.handle("memory:setEnabled", (_event, enabled) => memory.setEnabled(enabled));
ipcMain.handle("memory:openFolder", async () => {
  await mkdir(memory.directory, { recursive: true });
  const error = await shell.openPath(memory.directory);
  if (error) throw new Error(error);
});

// A second copy of Glass would run every automation twice.
const isOnlyInstance = app.requestSingleInstanceLock();

if (!isOnlyInstance) {
  app.quit();
}

app.on("second-instance", focusMainWindow);

const servePreviews = registerWorkHandlers({
  getClient: getReadyClient,
  getDirectory: getWorkspaceDirectory,
  hasWorkspace: () => Boolean(activeWorkspacePath),
  isGitRepo,
});

app.whenReady().then(async () => {
  if (!isOnlyInstance) {
    return;
  }

  appearance.restore();
  nativeTheme.on("updated", () => mainWindow?.setBackgroundColor(appearance.windowColor()));
  await restoreWorkspaces();
  servePreviews();
  createWindow();
  automations.start().catch((error) => {
    appendLog("glass", `Could not start automations: ${formatError(error)}`);
  });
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

let readyToQuit = false;

app.on("before-quit", (event) => {
  if (readyToQuit) {
    return;
  }

  void connections.stop();
  browser.close();
  automations.stop();
  eventSubscription.stop();
  void memory.close();

  if (opencodeProcess) {
    event.preventDefault();
    void endProcess(opencodeProcess).then(() => {
      readyToQuit = true;
      app.quit();
    });
  }
});
