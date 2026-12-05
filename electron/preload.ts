import { contextBridge, ipcRenderer } from 'electron';
import type { IngestRequest, LibraryEvent, MenuAction, Pin, StashApi, UpdateStatus } from '../shared/types';

const api: StashApi = {
  platform: process.platform,
  getState: () => ipcRenderer.invoke('stash:getState'),
  onEvent: (cb: (e: LibraryEvent) => void) => {
    const listener = (_e: Electron.IpcRendererEvent, event: LibraryEvent) => cb(event);
    ipcRenderer.on('stash:event', listener);
    return () => ipcRenderer.removeListener('stash:event', listener);
  },
  onMenu: (cb: (action: MenuAction) => void) => {
    const listener = (_e: Electron.IpcRendererEvent, action: MenuAction) => cb(action);
    ipcRenderer.on('stash:menu', listener);
    return () => ipcRenderer.removeListener('stash:menu', listener);
  },
  onUpdate: (cb: (status: UpdateStatus) => void) => {
    const listener = (_e: Electron.IpcRendererEvent, status: UpdateStatus) => cb(status);
    ipcRenderer.on('stash:update', listener);
    return () => ipcRenderer.removeListener('stash:update', listener);
  },
  updateStatus: () => ipcRenderer.invoke('stash:updateStatus'),
  checkForUpdates: () => ipcRenderer.invoke('stash:checkForUpdates'),
  installUpdate: () => ipcRenderer.invoke('stash:installUpdate'),
  createBoard: (name: string) => ipcRenderer.invoke('stash:createBoard', name),
  renameBoard: (id: string, name: string) => ipcRenderer.invoke('stash:renameBoard', id, name),
  deleteBoard: (id: string) => ipcRenderer.invoke('stash:deleteBoard', id),
  ingest: (req: IngestRequest) => ipcRenderer.invoke('stash:ingest', req),
  retryPins: (ids: string[]) => ipcRenderer.invoke('stash:retryPins', ids),
  deletePins: (ids: string[]) => ipcRenderer.invoke('stash:deletePins', ids),
  restorePins: (ids: string[]) => ipcRenderer.invoke('stash:restorePins', ids),
  movePins: (ids: string[], boardId: string) => ipcRenderer.invoke('stash:movePins', ids, boardId),
  updatePin: (id: string, patch: Partial<Pick<Pin, 'title' | 'width' | 'height'>>) => ipcRenderer.invoke('stash:updatePin', id, patch),
  pickFolder: () => ipcRenderer.invoke('stash:pickFolder'),
  pickImages: () => ipcRenderer.invoke('stash:pickImages'),
  revealPath: (rel: string) => ipcRenderer.invoke('stash:revealPath', rel),
  revealLibrary: () => ipcRenderer.invoke('stash:revealLibrary'),
  openExternal: (url: string) => ipcRenderer.invoke('stash:openExternal', url),
  readClipboardText: () => ipcRenderer.invoke('stash:readClipboardText'),
  copyImage: (id: string) => ipcRenderer.invoke('stash:copyImage', id),
  copyText: (text: string) => ipcRenderer.invoke('stash:copyText', text),
  chooseLibrary: () => ipcRenderer.invoke('stash:chooseLibrary'),
  setActiveBoard: (id: string | null) => ipcRenderer.send('stash:setActiveBoard', id),
  captureSettings: () => ipcRenderer.invoke('stash:captureSettings'),
  setCaptureEnabled: (enabled: boolean) => ipcRenderer.invoke('stash:setCaptureEnabled', enabled),
  captureNow: () => ipcRenderer.invoke('stash:captureNow'),
};

contextBridge.exposeInMainWorld('stash', api);
