const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("glass", {
  getRuntimeStatus: () => ipcRenderer.invoke("runtime:status"),
  startOpencode: () => ipcRenderer.invoke("opencode:start"),
  stopOpencode: () => ipcRenderer.invoke("opencode:stop"),
  listSessions: () => ipcRenderer.invoke("sessions:list"),
  loadSession: (sessionID) => ipcRenderer.invoke("session:load", sessionID),
  sendChatMessage: (payload) => ipcRenderer.invoke("chat:send", payload),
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
});
