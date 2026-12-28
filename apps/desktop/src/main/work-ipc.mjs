import { ipcMain, net, protocol, shell } from "electron";

import { createWork } from "./work.mjs";

// Electron only accepts this before the app is ready, so it runs on import.
protocol.registerSchemesAsPrivileged([
  { scheme: "glass-file", privileges: { standard: true, secure: true, stream: true } },
]);

/** Connects the Files panel. Returns a function to call once the app is ready. */
export function registerWorkHandlers(options) {
  const work = createWork({
    ...options,
    shell,
    fetchFile: (url, init) => net.fetch(url, init),
  });

  ipcMain.handle("work:get", (_event, sessionID) => work.get(sessionID));
  ipcMain.handle("work:preview", (_event, filePath) => work.preview(filePath));
  ipcMain.handle("work:open", (_event, filePath) => work.openFile(filePath));
  ipcMain.handle("work:reveal", (_event, filePath) => work.revealFile(filePath));
  ipcMain.handle("work:undo", (_event, payload) => work.undo(payload));
  ipcMain.handle("work:redo", (_event, sessionID) => work.redo(sessionID));
  ipcMain.handle("work:enableUndo", () => work.enableUndo());

  return () => protocol.handle("glass-file", work.serve);
}
