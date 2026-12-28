// Clipboard bridge for the app pages: SVG in and out of the system clipboard, nothing else.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('studioClipboard', {
  readSvg: () => ipcRenderer.invoke('clipboard:read-svg'),
  writeSvg: (svg) => ipcRenderer.invoke('clipboard:write-svg', String(svg))
});
