import { contextBridge, ipcRenderer } from "electron";

const appBridge = Object.freeze({
  getAppInfo: (): Promise<{ name: string; version: string; platform: string }> =>
    ipcRenderer.invoke("app:info"),
});

contextBridge.exposeInMainWorld("sevenaseb", appBridge);
