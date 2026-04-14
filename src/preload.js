const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('recorderAPI', {
  listSources: () => ipcRenderer.invoke('sources:list'),
  chooseSavePath: (defaultName) => ipcRenderer.invoke('file:save-dialog', defaultName),
  writeBytes: (filePath, bytes) => ipcRenderer.invoke('file:write-bytes', filePath, bytes),
  convertWebmToMp4: (inputPath, outputPath) => ipcRenderer.invoke('video:convert-webm-to-mp4', inputPath, outputPath)
});
