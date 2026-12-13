/* Ponte segura entre a página e o Electron: só expõe "salvar como". */
"use strict";
const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("forjaDesktop", {
  saveFile: (req) => ipcRenderer.invoke("forja:save", req)
});
