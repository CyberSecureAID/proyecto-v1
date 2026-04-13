/**
 * Preload — Bridge seguro entre renderer y main process v2.0
 */
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
  openExternal:         (url)            => ipcRenderer.invoke('open-external', url),
  getVersion:           ()               => ipcRenderer.invoke('get-version'),
  configRead:           ()               => ipcRenderer.invoke('config-read'),
  configSaveContract:   (address, abi)   => ipcRenderer.invoke('config-save-contract', { address, abi }),
  configDeleteContract: ()               => ipcRenderer.invoke('config-delete-contract'),
  configSet:            (key, value)     => ipcRenderer.invoke('config-set', { key, value }),
  platform: process.platform,
});
