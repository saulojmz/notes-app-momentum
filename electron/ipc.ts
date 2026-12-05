import { BrowserWindow, clipboard, dialog, ipcMain, nativeImage, shell } from 'electron';
import * as path from 'path';
import type { IngestRequest, LibraryEvent, Pin, Settings } from '../shared/types';
import { Ingest } from './ingest';
import { Library } from './library';

export const library = new Library();

export function broadcast(event: LibraryEvent): void {
  for (const win of BrowserWindow.getAllWindows()) win.webContents.send('stash:event', event);
}

export const ingest = new Ingest(library, (pin: Pin) => broadcast({ type: 'pin', pin: { ...pin } }));
ingest.onRemoved = (id) => broadcast({ type: 'pin-removed', id });
library.onChange = (e) => broadcast(e.type === 'boards' ? { type: 'boards', boards: [...library.boards] } : { type: 'reload' });

export function setupIPC(): void {
  ipcMain.handle('stash:getState', () => library.state());

  ipcMain.handle('stash:createBoard', (_e, name: string) => library.createBoard(name));
  ipcMain.handle('stash:renameBoard', (_e, id: string, name: string) => library.renameBoard(id, name));
  ipcMain.handle('stash:deleteBoard', (_e, id: string) => library.deleteBoard(id));

  ipcMain.handle('stash:ingest', (_e, req: IngestRequest) => ingest.enqueue(req));
  ipcMain.handle('stash:retryPins', (_e, ids: string[]) => ingest.retry(ids));
  ipcMain.handle('stash:deletePins', async (_e, ids: string[]) => {
    await library.deletePins(ids);
    for (const id of ids) broadcast({ type: 'pin-removed', id });
  });
  ipcMain.handle('stash:restorePins', async (_e, ids: string[]) => {
    const pins = await library.restorePins(ids);
    for (const pin of pins) broadcast({ type: 'pin', pin: { ...pin } });
    return pins.map((p) => ({ ...p }));
  });
  ipcMain.handle('stash:movePins', async (_e, ids: string[], boardId: string) => {
    for (const pin of await library.movePins(ids, boardId)) broadcast({ type: 'pin', pin: { ...pin } });
  });
  ipcMain.handle('stash:updatePin', async (_e, id: string, patch: Partial<Pick<Pin, 'title' | 'width' | 'height'>>) => {
    const pin = await library.updatePin(id, patch);
    if (pin) broadcast({ type: 'pin', pin: { ...pin } });
  });

  ipcMain.handle('stash:pickFolder', async (e) => {
    const win = BrowserWindow.fromWebContents(e.sender) ?? undefined;
    const res = await dialog.showOpenDialog(win!, { properties: ['openDirectory'], title: 'Choose a folder of images' });
    return res.canceled ? null : res.filePaths[0];
  });
  ipcMain.handle('stash:pickImages', async (e) => {
    const win = BrowserWindow.fromWebContents(e.sender) ?? undefined;
    const res = await dialog.showOpenDialog(win!, {
      properties: ['openFile', 'multiSelections'],
      filters: [{ name: 'Images', extensions: ['jpg', 'jpeg', 'png', 'gif', 'webp', 'avif', 'bmp', 'svg', 'heic', 'tif', 'tiff'] }],
    });
    return res.canceled ? [] : res.filePaths;
  });

  ipcMain.handle('stash:revealPath', (_e, relative: string) => {
    const abs = library.absolute(relative);
    if (abs) shell.showItemInFolder(abs);
  });
  ipcMain.handle('stash:revealLibrary', () => shell.openPath(library.root));
  ipcMain.handle('stash:openExternal', (_e, url: string) => {
    if (/^https?:\/\//i.test(url)) return shell.openExternal(url);
  });
  ipcMain.handle('stash:readClipboardText', () => clipboard.readText());
  ipcMain.handle('stash:copyText', (_e, text: string) => clipboard.writeText(String(text)));
  ipcMain.handle('stash:copyImage', (_e, id: string) => {
    const pin = library.pins.find((p) => p.id === id);
    const abs = pin?.file ? library.absolute(pin.file) : null;
    if (!abs) return false;
    const img = nativeImage.createFromPath(abs);
    if (img.isEmpty()) return false;
    clipboard.writeImage(img);
    return true;
  });

  ipcMain.handle('stash:chooseLibrary', async (e): Promise<Settings | null> => {
    const win = BrowserWindow.fromWebContents(e.sender)!;
    const res = await dialog.showOpenDialog(win, {
      properties: ['openDirectory', 'createDirectory'],
      title: 'Choose where Stash keeps your images',
      defaultPath: path.dirname(library.root),
    });
    if (res.canceled || !res.filePaths[0]) return null;
    const target = res.filePaths[0];
    if (path.resolve(target) === path.resolve(library.root)) return null;
    const hasContent = library.pins.length > 0 || library.boards.length > 0;
    let move = false;
    if (hasContent && (await library.isEmptyDir(target))) {
      const { response } = await dialog.showMessageBox(win, {
        type: 'question',
        message: 'Move your library to the new folder?',
        detail: `Your boards and images are in ${library.root}. Moving copies them into ${target}. Switching leaves them where they are and starts the new folder empty.`,
        buttons: ['Move', 'Just switch', 'Cancel'],
        defaultId: 0,
        cancelId: 2,
      });
      if (response === 2) return null;
      move = response === 0;
    }
    return library.setLibraryPath(target, move);
  });
}
