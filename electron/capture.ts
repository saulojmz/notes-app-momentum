import { app, BrowserWindow, desktopCapturer, globalShortcut, ipcMain, nativeImage, Notification, screen } from 'electron';
import * as path from 'path';
import { fileURLToPath } from 'url';
import type { CaptureSettings, LibraryEvent } from '../shared/types';
import type { Ingest } from './ingest';
import type { Library } from './library';

/**
 * Global screenshot hotkey.
 *
 * Press the shortcut anywhere, every display freezes under a dark veil, drag a
 * rectangle, and the clip lands in the board that was open in Stash (or the
 * last one a clip went to, or a "Screenshots" board made on the spot). The
 * frozen frame is taken first, so the veil itself never ends up in the shot.
 */

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const CAPTURE_ACCELERATOR = 'CommandOrControl+Alt+S';

interface Deps {
  library: Library;
  ingest: Ingest;
  broadcast: (e: LibraryEvent) => void;
  mainWindow: () => BrowserWindow | null;
}

interface Shot { win: BrowserWindow; image: Electron.NativeImage; scaleX: number; scaleY: number }

let registered = false;
let activeBoardId: string | null = null;
let shots: Shot[] = [];

function stamp(): string {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}.${p(d.getMinutes())}.${p(d.getSeconds())}`;
}

function overlayUrl(): { url?: string; file?: string } {
  if (process.env.VITE_DEV_SERVER_URL) return { url: new URL('capture.html', process.env.VITE_DEV_SERVER_URL).toString() };
  return { file: path.join(__dirname, '../dist/capture.html') };
}

export function setupCapture(deps: Deps): void {
  const { library, ingest, broadcast } = deps;

  const status = (): CaptureSettings => ({ enabled: library.settings.captureHotkey !== false, accelerator: CAPTURE_ACCELERATOR, registered });

  const closeAll = () => {
    for (const s of shots) { if (!s.win.isDestroyed()) s.win.close(); }
    shots = [];
  };

  const targetBoard = async () => {
    const boards = library.boards;
    const by = (id: string | null | undefined) => (id ? boards.find((b) => b.id === id) ?? null : null);
    const found = by(activeBoardId) ?? by(library.settings.captureBoardId) ?? [...boards].sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1))[0] ?? null;
    return found ?? library.createBoard('Screenshots');
  };

  const begin = async () => {
    if (shots.length) return;
    const displays = screen.getAllDisplays();
    const maxW = Math.max(...displays.map((d) => Math.round(d.size.width * d.scaleFactor)));
    const maxH = Math.max(...displays.map((d) => Math.round(d.size.height * d.scaleFactor)));
    let sources: Electron.DesktopCapturerSource[];
    try {
      sources = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: maxW, height: maxH } });
    } catch {
      broadcast({ type: 'notice', text: 'Could not take a screenshot' });
      return;
    }
    if (!sources.length) { broadcast({ type: 'notice', text: 'Could not take a screenshot' }); return; }

    displays.forEach((display, i) => {
      const source = sources.find((s) => s.display_id === String(display.id)) ?? sources[i] ?? sources[0];
      const image = source.thumbnail;
      if (image.isEmpty()) return;
      const size = image.getSize();
      const win = new BrowserWindow({
        x: display.bounds.x,
        y: display.bounds.y,
        width: display.bounds.width,
        height: display.bounds.height,
        frame: false,
        transparent: false,
        backgroundColor: '#000000',
        alwaysOnTop: true,
        skipTaskbar: true,
        resizable: false,
        movable: false,
        minimizable: false,
        maximizable: false,
        fullscreenable: false,
        hasShadow: false,
        enableLargerThanScreen: true,
        show: false,
        webPreferences: { preload: path.join(__dirname, 'capture-preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: false },
      });
      win.setAlwaysOnTop(true, 'screen-saver');
      win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
      win.setMenuBarVisibility(false);
      win.webContents.once('did-finish-load', () => {
        win.webContents.send('capture:image', image.toDataURL());
        win.setBounds(display.bounds);
        win.show();
        if (i === 0) win.focus();
      });
      win.on('blur', () => {
        // Clicking another display's overlay blurs this one; only a blur to nothing cancels.
        setTimeout(() => { if (shots.length && !shots.some((s) => !s.win.isDestroyed() && s.win.isFocused())) closeAll(); }, 150);
      });
      const target = overlayUrl();
      if (target.url) void win.loadURL(target.url); else void win.loadFile(target.file!);
      shots.push({ win, image, scaleX: size.width / display.bounds.width, scaleY: size.height / display.bounds.height });
    });
  };

  ipcMain.on('capture:cancel', () => closeAll());
  ipcMain.on('capture:done', async (e, rect: { x: number; y: number; w: number; h: number }) => {
    const shot = shots.find((s) => s.win.webContents.id === e.sender.id);
    if (!shot) return closeAll();
    const crop = {
      x: Math.max(0, Math.round(rect.x * shot.scaleX)),
      y: Math.max(0, Math.round(rect.y * shot.scaleY)),
      width: Math.max(1, Math.round(rect.w * shot.scaleX)),
      height: Math.max(1, Math.round(rect.h * shot.scaleY)),
    };
    const png = shot.image.crop(crop).toPNG();
    closeAll();
    const board = await targetBoard();
    if (library.settings.captureBoardId !== board.id) await library.updateSettings({ captureBoardId: board.id });
    const name = `Screenshot ${stamp()}`;
    await ingest.enqueue({ boardId: board.id, items: [{ kind: 'bytes', data: new Uint8Array(png), mime: 'image/png', name: `${name}.png`, title: name }] });
    broadcast({ type: 'notice', text: `Screenshot saved to ${board.name}` });
    const main = deps.mainWindow();
    if ((!main || !main.isFocused()) && Notification.isSupported()) {
      const n = new Notification({ title: 'Saved to Stash', body: `Screenshot added to ${board.name}`, silent: true, icon: nativeImage.createFromBuffer(png) });
      n.on('click', () => { main?.show(); main?.focus(); broadcast({ type: 'open-board', id: board.id }); });
      n.show();
    }
  });

  ipcMain.on('stash:setActiveBoard', (_e, id: string | null) => { activeBoardId = id; });
  ipcMain.handle('stash:captureSettings', () => status());
  ipcMain.handle('stash:setCaptureEnabled', async (_e, enabled: boolean) => {
    await library.updateSettings({ captureHotkey: enabled });
    apply();
    return status();
  });
  ipcMain.handle('stash:captureNow', () => { setTimeout(() => void begin(), 250); });

  const apply = () => {
    if (registered) { globalShortcut.unregister(CAPTURE_ACCELERATOR); registered = false; }
    if (library.settings.captureHotkey === false) return;
    try { registered = globalShortcut.register(CAPTURE_ACCELERATOR, () => void begin()); } catch { registered = false; }
  };
  apply();
  app.on('will-quit', () => globalShortcut.unregisterAll());
}
