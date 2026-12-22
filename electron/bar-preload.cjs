const { ipcRenderer, contextBridge } = require('electron');
contextBridge.exposeInMainWorld('bar', { send: (cmd, arg) => ipcRenderer.send('bar', cmd, arg), on: (f) => ipcRenderer.on('nav', (_e, s) => f(s)) });
