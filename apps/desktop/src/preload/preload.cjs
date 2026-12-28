const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("glass", {
  getWorkspaceContext: () => ipcRenderer.invoke("workspace:context"),
  chooseWorkspace: () => ipcRenderer.invoke("workspace:choose"),
  selectWorkspace: (workspacePath) =>
    ipcRenderer.invoke("workspace:select", workspacePath),
  clearWorkspace: () => ipcRenderer.invoke("workspace:clear"),
  switchWorkspaceBranch: (branch) =>
    ipcRenderer.invoke("workspace:switchBranch", branch),
  getTheme: () => ipcRenderer.invoke("theme:get"),
  setTheme: (theme) => ipcRenderer.invoke("theme:set", theme),
  getRuntimeStatus: () => ipcRenderer.invoke("runtime:status"),
  startOpencode: () => ipcRenderer.invoke("opencode:start"),
  stopOpencode: () => ipcRenderer.invoke("opencode:stop"),
  listSessions: () => ipcRenderer.invoke("sessions:list"),
  loadSession: (sessionID) => ipcRenderer.invoke("session:load", sessionID),
  abortSession: (sessionID) => ipcRenderer.invoke("session:abort", sessionID),
  deleteSession: (sessionID) =>
    ipcRenderer.invoke("session:delete", sessionID),
  renameSession: (payload) => ipcRenderer.invoke("session:rename", payload),
  replyPermission: (payload) => ipcRenderer.invoke("permission:reply", payload),
  replyQuestion: (payload) => ipcRenderer.invoke("question:reply", payload),
  listModels: (payload) => ipcRenderer.invoke("models:list", payload),
  getSecrets: (payload) => ipcRenderer.invoke("secrets:get", payload),
  setSecrets: (payload) => ipcRenderer.invoke("secrets:set", payload),
  sendChatMessage: (payload) => ipcRenderer.invoke("chat:send", payload),
  runConnectionAction: (action, payload) =>
    ipcRenderer.invoke("connections:run", action, payload),
  onConnectionsChanged: (callback) => {
    const handler = (_event, connections) => callback(connections);
    ipcRenderer.on("connections:changed", handler);
    return () => ipcRenderer.removeListener("connections:changed", handler);
  },
  listAutomations: () => ipcRenderer.invoke("automations:list"),
  saveAutomation: (payload) => ipcRenderer.invoke("automations:save", payload),
  setAutomationEnabled: (payload) =>
    ipcRenderer.invoke("automations:setEnabled", payload),
  deleteAutomation: (id) => ipcRenderer.invoke("automations:delete", id),
  runAutomation: (id) => ipcRenderer.invoke("automations:run", id),
  stopAutomation: (id) => ipcRenderer.invoke("automations:stop", id),
  onAutomationsChanged: (callback) => {
    const handler = (_event, automations) => callback(automations);
    ipcRenderer.on("automations:changed", handler);
    return () => ipcRenderer.removeListener("automations:changed", handler);
  },
  onAutomationOpen: (callback) => {
    const handler = (_event, target) => callback(target);
    ipcRenderer.on("automation:open", handler);
    return () => ipcRenderer.removeListener("automation:open", handler);
  },
  listSkills: () => ipcRenderer.invoke("skills:list"),
  createSkill: (payload) => ipcRenderer.invoke("skills:create", payload),
  draftSkill: (payload) => ipcRenderer.invoke("skills:draft", payload),
  updateSkill: (payload) => ipcRenderer.invoke("skills:update", payload),
  deleteSkill: (skillPath) => ipcRenderer.invoke("skills:delete", skillPath),
  importSkill: (kind) => ipcRenderer.invoke("skills:import", kind),
  showSkill: (skillPath) => ipcRenderer.invoke("skills:show", skillPath),
  getMemory: (workspacePath) => ipcRenderer.invoke("memory:get", workspacePath),
  saveMemory: (payload) => ipcRenderer.invoke("memory:save", payload),
  removeMemory: (payload) => ipcRenderer.invoke("memory:remove", payload),
  setMemoryEnabled: (enabled) => ipcRenderer.invoke("memory:setEnabled", enabled),
  openMemoryFolder: () => ipcRenderer.invoke("memory:openFolder"),
  onMemoryChanged: (callback) => {
    const handler = (_event, change) => callback(change);
    ipcRenderer.on("memory:changed", handler);
    return () => ipcRenderer.removeListener("memory:changed", handler);
  },
  getSpending: () => ipcRenderer.invoke("spending:get"),
  getChatSpending: (sessionID) => ipcRenderer.invoke("spending:chat", sessionID),
  setSpendingLimit: (limit) => ipcRenderer.invoke("spending:setLimit", limit),
  onSpendingChanged: (callback) => {
    const handler = (_event, summary) => callback(summary);
    ipcRenderer.on("spending:changed", handler);
    return () => ipcRenderer.removeListener("spending:changed", handler);
  },
  onSpendingLimitReached: (callback) => {
    const handler = () => callback();
    ipcRenderer.on("spending:limitReached", handler);
    return () => ipcRenderer.removeListener("spending:limitReached", handler);
  },
  getBrowser: () => ipcRenderer.invoke("browser:get"),
  setBrowserBounds: (bounds) => ipcRenderer.invoke("browser:setBounds", bounds),
  browserNavigate: (input) => ipcRenderer.invoke("browser:navigate", input),
  browserBack: () => ipcRenderer.invoke("browser:back"),
  browserForward: () => ipcRenderer.invoke("browser:forward"),
  browserReload: () => ipcRenderer.invoke("browser:reload"),
  clearBrowserData: () => ipcRenderer.invoke("browser:clearData"),
  onBrowserState: (callback) => {
    const handler = (_event, state) => callback(state);
    ipcRenderer.on("browser:state", handler);
    return () => ipcRenderer.removeListener("browser:state", handler);
  },
  onBrowserShow: (callback) => {
    const handler = () => callback();
    ipcRenderer.on("browser:show", handler);
    return () => ipcRenderer.removeListener("browser:show", handler);
  },
  onBrowserNotice: (callback) => {
    const handler = (_event, message) => callback(message);
    ipcRenderer.on("browser:notice", handler);
    return () => ipcRenderer.removeListener("browser:notice", handler);
  },
  getWork: (sessionID) => ipcRenderer.invoke("work:get", sessionID),
  previewFile: (filePath) => ipcRenderer.invoke("work:preview", filePath),
  openFile: (filePath) => ipcRenderer.invoke("work:open", filePath),
  revealFile: (filePath) => ipcRenderer.invoke("work:reveal", filePath),
  undoFrom: (payload) => ipcRenderer.invoke("work:undo", payload),
  redo: (sessionID) => ipcRenderer.invoke("work:redo", sessionID),
  enableUndo: () => ipcRenderer.invoke("work:enableUndo"),
  onOpencodeLog: (callback) => {
    const handler = (_event, log) => callback(log);
    ipcRenderer.on("opencode:log", handler);
    return () => ipcRenderer.removeListener("opencode:log", handler);
  },
  onOpencodeStatus: (callback) => {
    const handler = (_event, status) => callback(status);
    ipcRenderer.on("opencode:status", handler);
    return () => ipcRenderer.removeListener("opencode:status", handler);
  },
  onOpencodeEvent: (callback) => {
    const handler = (_event, payload) => callback(payload);
    ipcRenderer.on("opencode:event", handler);
    return () => ipcRenderer.removeListener("opencode:event", handler);
  },
  onWorkspaceChanged: (callback) => {
    const handler = (_event, payload) => callback(payload);
    ipcRenderer.on("workspace:changed", handler);
    return () => ipcRenderer.removeListener("workspace:changed", handler);
  },
});
