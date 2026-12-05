import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld('capture', {
  onImage: (cb: (dataUrl: string) => void) => { ipcRenderer.on('capture:image', (_e, url: string) => cb(url)); },
  done: (rect: { x: number; y: number; w: number; h: number }) => ipcRenderer.send('capture:done', rect),
  cancel: () => ipcRenderer.send('capture:cancel'),
});
