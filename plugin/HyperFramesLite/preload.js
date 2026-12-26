/**
 * HyperFrames Lite - Preload Context Bridge
 * Safely exposes Resolve WorkflowIntegration IPC calls to `renderer.js`
 * inside DaVinci Resolve 21's context-isolated Electron renderer.
 */

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('resolveBridge', {
    getContext: () => ipcRenderer.invoke('resolve:getContext'),
    ensureVideoTrack2: () => ipcRenderer.invoke('resolve:ensureVideoTrack2'),
    insertFusionTitleAndInject: (payload) =>
        ipcRenderer.invoke('resolve:insertFusionTitleAndInject', payload)
});
