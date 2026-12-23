// The one thing Oohki's page may do in this window that no page may elsewhere: have the Mac open Oohki when the person logs in.
const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("atLogin", { get: () => ipcRenderer.invoke("at-login"), set: (yes) => ipcRenderer.invoke("at-login", yes === true) });
