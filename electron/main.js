/* Casca desktop (Windows) da Forja de Personagens: abre o HTML local do app numa janela do Electron. */
"use strict";
const { app, BrowserWindow, Menu, shell, dialog, ipcMain } = require("electron");
const path = require("path");
const fs = require("fs");
const { saveFile } = require("./save");

function createWindow() {
  const win = new BrowserWindow({
    width: 1360, height: 860, minWidth: 760, minHeight: 520, backgroundColor: "#1b1d22", title: "Forja de Personagens",
    webPreferences: { preload: path.join(__dirname, "preload.js"), contextIsolation: true, nodeIntegration: false, sandbox: true, backgroundThrottling: false }
  });
  Menu.setApplicationMenu(null);
  win.loadFile(path.join(__dirname, "..", "www", "index.html"));
  // links externos abrem no navegador, nunca dentro do app
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:/i.test(url)) shell.openExternal(url); return { action: "deny" }; });
  win.webContents.on("will-navigate", (e, url) => { if (!url.startsWith("file:")) { e.preventDefault(); if (/^https?:/i.test(url)) shell.openExternal(url); } });
  win.webContents.on("before-input-event", (e, input) => {
    if (input.type === "keyDown" && (input.key === "F11")) win.setFullScreen(!win.isFullScreen());
    if (input.type === "keyDown" && input.key === "F12" && !app.isPackaged) win.webContents.toggleDevTools();
  });
}

const lock = app.requestSingleInstanceLock();
if (!lock) app.quit();
else {
  app.on("second-instance", () => { const w = BrowserWindow.getAllWindows()[0]; if (w) { if (w.isMinimized()) w.restore(); w.focus(); } });
  ipcMain.handle("forja:save", (e, req) => saveFile({ dialog, fs, win: BrowserWindow.fromWebContents(e.sender), defaultDir: app.getPath("downloads") }, req));
  app.whenReady().then(createWindow);
  app.on("window-all-closed", () => app.quit());
}
