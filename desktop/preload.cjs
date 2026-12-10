// Gives the start page the one call it makes, `invoke`, to ask the app for something.
// Only for the app's own page: the board and the project's pages get nothing.
const { contextBridge, ipcRenderer } = require('electron');

if (location.protocol === 'file:') {
  contextBridge.exposeInMainWorld('canvasApp', {
    invoke: (name, args) => ipcRenderer.invoke('invoke', name, args),
  });
}
