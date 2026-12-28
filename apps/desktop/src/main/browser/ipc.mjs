import { ipcMain } from "electron";

export function registerBrowserHandlers(browser) {
  ipcMain.handle("browser:get", () => browser.state());
  ipcMain.handle("browser:setBounds", (_event, bounds) => browser.setBounds(bounds));
  ipcMain.handle("browser:navigate", (_event, input) => browser.navigate(input));
  ipcMain.handle("browser:back", () => browser.back());
  ipcMain.handle("browser:forward", () => browser.forward());
  ipcMain.handle("browser:reload", () => browser.reload());
  ipcMain.handle("browser:clearData", () => browser.clearData());
}
