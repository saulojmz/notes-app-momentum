import { app, BrowserWindow, Menu, net, protocol, shell } from 'electron';
import * as path from 'path';
import { fileURLToPath, pathToFileURL } from 'url';
import { broadcast, ingest, library, setupIPC } from './ipc';
import { setupCapture } from './capture';
import { setupUpdater } from './updater';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const isMac = process.platform === 'darwin';

// stash://library/<relative path> serves files from the chosen library folder and nothing else.
protocol.registerSchemesAsPrivileged([
  { scheme: 'stash', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, bypassCSP: false } },
]);

let mainWindow: BrowserWindow | null = null;

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 760,
    minHeight: 520,
    title: 'Stash',
    backgroundColor: '#141415',
    titleBarStyle: isMac ? 'hiddenInset' : 'default',
    trafficLightPosition: { x: 16, y: 18 },
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      spellcheck: false,
    },
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) void shell.openExternal(url);
    return { action: 'deny' };
  });
  mainWindow.webContents.on('will-navigate', (event) => event.preventDefault());

  if (process.env.VITE_DEV_SERVER_URL) {
    void mainWindow.loadURL(process.env.VITE_DEV_SERVER_URL);
  } else {
    void mainWindow.loadFile(path.join(__dirname, '../dist/index.html'));
  }

  mainWindow.on('closed', () => { mainWindow = null; });
}

function send(action: 'new-board' | 'import' | 'search'): void {
  BrowserWindow.getFocusedWindow()?.webContents.send('stash:menu', action);
}

function buildMenu(): void {
  const template: Electron.MenuItemConstructorOptions[] = [
    ...(isMac ? [{ role: 'appMenu' as const }] : []),
    {
      label: 'File',
      submenu: [
        { label: 'New Board', accelerator: 'CmdOrCtrl+N', click: () => send('new-board') },
        { label: 'Import…', accelerator: 'CmdOrCtrl+I', click: () => send('import') },
        { type: 'separator' },
        { label: isMac ? 'Show Library in Finder' : 'Show Library Folder', click: () => { void shell.openPath(library.root); } },
        { type: 'separator' },
        isMac ? { role: 'close' } : { role: 'quit' },
      ],
    },
    { role: 'editMenu' },
    {
      label: 'View',
      submenu: [
        { label: 'Search', accelerator: 'CmdOrCtrl+F', click: () => send('search') },
        { type: 'separator' },
        { role: 'reload' }, { role: 'toggleDevTools' }, { type: 'separator' },
        { role: 'resetZoom' }, { role: 'zoomIn' }, { role: 'zoomOut' }, { type: 'separator' }, { role: 'togglefullscreen' },
      ],
    },
    { role: 'windowMenu' },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

app.whenReady().then(async () => {
  await library.open();
  protocol.handle('stash', (request) => {
    const url = new URL(request.url);
    if (url.hostname !== 'library') return new Response('Not found', { status: 404 });
    const relative = decodeURIComponent(url.pathname.replace(/^\/+/, ''));
    const abs = library.absolute(relative);
    if (!abs) return new Response('Forbidden', { status: 403 });
    return net.fetch(pathToFileURL(abs).toString());
  });
  setupIPC();
  setupUpdater();
  setupCapture({ library, ingest, broadcast, mainWindow: () => mainWindow });
  buildMenu();
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

let flushed = false;
app.on('before-quit', (event) => {
  if (flushed) return;
  event.preventDefault();
  library.purgeHeld().catch(() => undefined).then(() => library.flush()).finally(() => { flushed = true; app.quit(); });
});

app.on('window-all-closed', () => {
  if (!isMac) app.quit();
});
