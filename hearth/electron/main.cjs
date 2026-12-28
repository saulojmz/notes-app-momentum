'use strict';
const { app, BrowserWindow, Menu, dialog, ipcMain, nativeTheme, net, protocol, screen, session, shell } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const mac = process.platform === 'darwin';
const DIST = path.join(__dirname, '..', 'dist');
const STARTER = app.isPackaged ? path.join(process.resourcesPath, 'starter') : path.join(__dirname, '..', 'starter');
const ICON = path.join(__dirname, app.isPackaged ? 'icon.png' : '../build/icon.png');
const ORIGIN = 'app://hearth';
const PAGE = `${ORIGIN}/index.html`;
const MAX_PDF = 1024 * 1024 * 1024;

const CSP = [
  "default-src 'none'",
  // 'wasm-unsafe-eval' lets pdf.js decode JPEG 2000 / JBIG2 scans; it does not allow JS eval.
  "script-src 'self' 'wasm-unsafe-eval' blob:",
  "worker-src 'self' blob:",
  "connect-src 'self' data: blob:",
  "img-src 'self' data: blob:",
  "media-src 'self' data: blob:",
  "font-src 'self' data: blob:",
  "style-src 'self' 'unsafe-inline'",
  "base-uri 'none'", "form-action 'none'", "object-src 'none'", "frame-src 'none'", "frame-ancestors 'none'",
].join('; ');

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json', '.wasm': 'application/wasm', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2', '.glb': 'model/gltf-binary', '.txt': 'text/plain; charset=utf-8',
};

app.setName('Hearth');
const APP_ID = 'app.hearth.reader';
if (process.platform === 'win32') app.setAppUserModelId(APP_ID);
app.commandLine.appendSwitch('force_high_performance_gpu');
app.commandLine.appendSwitch('disable-background-networking');
app.commandLine.appendSwitch('disable-component-update');
nativeTheme.themeSource = 'dark';
protocol.registerSchemesAsPrivileged([
  { scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, codeCache: true } },
]);

let win = null;
let rendererListening = false;
/** Paths handed to us before the page asked for them. */
let waiting = [];

/* ---------- app:// ---------- */
async function serve(request) {
  const refuse = status => new Response(null, { status });
  let url, name;
  try { url = new URL(request.url); name = decodeURIComponent(url.pathname); } catch { return refuse(400); }
  if (url.host !== 'hearth') return refuse(404);
  if (request.method !== 'GET' && request.method !== 'HEAD') return refuse(405);
  if (name.includes('\0') || name.includes('\\')) return refuse(400);
  const file = path.join(DIST, path.normalize(name === '/' ? '/index.html' : name));
  if (!file.startsWith(DIST + path.sep)) return refuse(403);
  let stat;
  try { stat = await fs.promises.stat(file); } catch { return refuse(404); }
  if (!stat.isFile()) return refuse(404);
  const headers = {
    'content-type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream',
    'content-length': String(stat.size),
    'content-security-policy': CSP,
    'x-content-type-options': 'nosniff',
    'referrer-policy': 'no-referrer',
    'cache-control': 'no-cache',
  };
  if (request.method === 'HEAD') return new Response(null, { headers });
  const res = await net.fetch(pathToFileURL(file).href, { bypassCustomProtocolHandlers: true });
  return new Response(res.body, { headers });
}

/* ---------- PDFs ---------- */
const isPdf = p => /\.pdf$/i.test(p);
const pdfArgs = (argv, cwd) => argv.slice(1).filter(a => !a.startsWith('-') && isPdf(a)).map(a => path.resolve(cwd, a));

async function readPdf(file) {
  const stat = await fs.promises.stat(file);
  if (!stat.isFile() || stat.size > MAX_PDF) throw new Error('not a readable PDF');
  return { name: path.basename(file), bytes: new Uint8Array(await fs.promises.readFile(file)) };
}

async function openPaths(paths) {
  if (!paths.length) return;
  if (!win && app.isReady()) createWindow();
  if (!rendererListening) { waiting.push(...paths); return; }
  for (const p of paths) {
    try {
      const file = await readPdf(p);
      win?.webContents.send('hearth:files', [file]);
    } catch {
      dialog.showErrorBox('Hearth couldn’t open that book', `${path.basename(p)} could not be read. It may have been moved, or Hearth may not have permission to open it.`);
    }
  }
}

async function chooseBooks() {
  if (!win) createWindow();
  const { canceled, filePaths } = await dialog.showOpenDialog(win, {
    title: 'Add Book', buttonLabel: 'Add to Shelf', properties: ['openFile', 'multiSelections'],
    filters: [{ name: 'PDF books', extensions: ['pdf'] }],
  });
  if (!canceled) await openPaths(filePaths);
}

/* ---------- window ---------- */
const boundsFile = () => path.join(app.getPath('userData'), 'window.json');
function savedWindow() {
  try {
    const s = JSON.parse(fs.readFileSync(boundsFile(), 'utf8'));
    const { x, y, width, height } = s.bounds;
    if (![x, y, width, height].every(Number.isFinite)) return {};
    // The monitor it was on may be gone: keep the position only if a good part of the title bar is reachable.
    const visible = screen.getAllDisplays().some(({ workArea: a }) => x + width - 120 > a.x && x + 120 < a.x + a.width && y >= a.y - 8 && y + 40 < a.y + a.height);
    return { bounds: visible ? { x, y, width, height } : { width, height }, maximized: !!s.maximized, fullscreen: !!s.fullscreen };
  } catch { return {}; }
}

function createWindow() {
  const saved = savedWindow();
  const area = screen.getPrimaryDisplay().workAreaSize;
  win = new BrowserWindow({
    width: Math.min(1440, area.width), height: Math.min(900, area.height), ...saved.bounds,
    minWidth: 900, minHeight: 600,
    show: false,
    title: 'Hearth',
    backgroundColor: '#0b0706',
    fullscreen: saved.fullscreen,
    autoHideMenuBar: true,
    ...(mac ? { titleBarStyle: 'hiddenInset', trafficLightPosition: { x: 18, y: 18 } } : {}),
    ...(process.platform === 'linux' ? { icon: ICON } : {}),
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true, sandbox: true, nodeIntegration: false, webSecurity: true, webviewTag: false,
      spellcheck: false, navigateOnDragDrop: false,
    },
  });
  if (saved.maximized) win.maximize();

  let shown = false;
  const show = () => { if (!shown && win) { shown = true; win.show(); } };
  win.once('ready-to-show', show);
  setTimeout(show, 4000);

  let timer = null;
  const save = () => {
    if (!win) return;
    try { fs.writeFileSync(boundsFile(), JSON.stringify({ bounds: win.getNormalBounds(), maximized: win.isMaximized(), fullscreen: win.isFullScreen() })); } catch { /* a read-only profile just forgets the size */ }
  };
  const saveSoon = () => { clearTimeout(timer); timer = setTimeout(save, 500); };
  for (const e of ['resize', 'move', 'maximize', 'unmaximize']) win.on(e, saveSoon);
  win.on('enter-full-screen', () => { saveSoon(); win.webContents.send('hearth:fullscreen', true); });
  win.on('leave-full-screen', () => { saveSoon(); win.webContents.send('hearth:fullscreen', false); });
  win.on('close', () => { clearTimeout(timer); save(); });
  win.on('closed', () => { win = null; rendererListening = false; });

  const wc = win.webContents;
  wc.on('did-start-navigation', d => { if (d.isMainFrame && !d.isSameDocument) rendererListening = false; });
  wc.setVisualZoomLevelLimits(1, 1).catch(() => {});
  wc.on('render-process-gone', async (_, { reason }) => {
    if (reason === 'clean-exit' || !win) return;
    const { response } = await dialog.showMessageBox(win, { type: 'error', message: 'Hearth stopped unexpectedly', detail: 'Your shelf is saved. Reopen the room to carry on reading.', buttons: ['Reopen', 'Quit'], defaultId: 0 });
    if (response === 0) win?.reload(); else app.quit();
  });
  win.loadURL(PAGE);
}

/* ---------- lock down every page we could ever create ---------- */
function openOutside(url) {
  try { if (new URL(url).protocol === 'https:') shell.openExternal(url); } catch { /* not a URL */ }
}
app.on('web-contents-created', (_, wc) => {
  wc.setWindowOpenHandler(({ url }) => { openOutside(url); return { action: 'deny' }; });
  const stay = (e, url) => { if (url !== PAGE) { e.preventDefault(); openOutside(url); } };
  wc.on('will-navigate', e => stay(e, e.url));
  wc.on('will-redirect', e => stay(e, e.url));
  wc.on('will-frame-navigate', e => stay(e, e.url));
  wc.on('will-attach-webview', e => e.preventDefault());
});

/* ---------- menu ---------- */
function buildMenu() {
  const send = command => () => win?.webContents.send('hearth:menu', command);
  // Keys marked `shown` are handled by the page itself; the menu only displays them.
  const item = (label, command, accelerator, shown = false) => ({ label, accelerator, registerAccelerator: !shown, click: send(command) });
  const sep = { type: 'separator' };
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    ...(mac ? [{ label: 'Hearth', submenu: [{ role: 'about' }, sep, { role: 'hide' }, { role: 'hideOthers' }, { role: 'unhide' }, sep, { role: 'quit' }] }] : []),
    {
      label: '&File', submenu: [
        { label: 'Add Book…', accelerator: 'CmdOrCtrl+O', click: () => void chooseBooks() },
        item('Put Book Back', 'close-book', 'Esc', true),
        sep, mac ? { role: 'close' } : { role: 'quit', label: 'Quit' },
      ],
    },
    { label: '&Edit', submenu: [{ role: 'undo' }, { role: 'redo' }, sep, { role: 'cut' }, { role: 'copy' }, { role: 'paste' }, { role: 'selectAll' }] },
    {
      label: '&View', submenu: [
        item('Fireside', 'home', 'CmdOrCtrl+1'), item('Bookshelf', 'shelf', 'CmdOrCtrl+2'), sep,
        item('Zoom In', 'zoom-in', 'CmdOrCtrl+='), item('Zoom Out', 'zoom-out', 'CmdOrCtrl+-'), item('Actual Size', 'zoom-reset', 'CmdOrCtrl+0'), sep,
        { role: 'togglefullscreen' },
        ...(app.isPackaged ? [] : [sep, { role: 'reload' }, { role: 'toggleDevTools' }]),
      ],
    },
    {
      label: '&Go', submenu: [
        item('Next Page', 'next-page', 'Right', true), item('Previous Page', 'prev-page', 'Left', true), sep,
        item('Contents', 'contents', 'CmdOrCtrl+T'), item('Find in Book…', 'find', 'CmdOrCtrl+F'), item('Bookmark This Page', 'toggle-bookmark', 'CmdOrCtrl+D'),
      ],
    },
    ...(mac ? [{ role: 'windowMenu' }] : [{ label: '&Help', submenu: [{ role: 'about' }] }]),
  ]));
}

/** A pinned taskbar button only stays one button when the shortcuts carry the same id as the window. */
function tagShortcuts() {
  if (process.platform !== 'win32' || !app.isPackaged) return;
  for (const dir of [path.join(app.getPath('appData'), 'Microsoft/Windows/Start Menu/Programs'), app.getPath('desktop')]) {
    const link = path.join(dir, 'Hearth.lnk');
    try {
      const now = shell.readShortcutLink(link);
      if (now.appUserModelId === APP_ID || path.resolve(now.target).toLowerCase() !== process.execPath.toLowerCase()) continue;
      shell.writeShortcutLink(link, 'update', { ...now, appUserModelId: APP_ID });
    } catch { /* no such shortcut */ }
  }
}

/* ---------- lifecycle ---------- */
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', (_, argv, cwd) => {
    if (win) { if (win.isMinimized()) win.restore(); win.focus(); }
    void openPaths(pdfArgs(argv, cwd));
  });
  // macOS sends this before `ready` when a double-clicked PDF launches the app.
  app.on('open-file', (e, file) => { e.preventDefault(); if (isPdf(file)) void openPaths([file]); });

  const fromPage = e => e.senderFrame?.url === PAGE;
  ipcMain.handle('hearth:starter', async e => {
    if (!fromPage(e)) return [];
    let names = [];
    try { names = (await fs.promises.readdir(STARTER)).filter(n => isPdf(n) && !n.startsWith('.')).sort(); } catch { return []; }
    const books = await Promise.all(names.map(n => readPdf(path.join(STARTER, n)).catch(() => null)));
    return books.filter(Boolean);
  });
  ipcMain.on('hearth:listening', e => {
    if (!fromPage(e)) return;
    rendererListening = true;
    if (win?.isFullScreen()) win.webContents.send('hearth:fullscreen', true);
    const paths = waiting;
    waiting = [];
    void openPaths(paths);
  });

  app.whenReady().then(() => {
    app.setAboutPanelOptions({ applicationName: 'Hearth', applicationVersion: app.getVersion(), copyright: 'A fireside reading room for your PDFs', iconPath: ICON });
    protocol.handle('app', serve);
    // Hearth never needs the network. The spell checker would otherwise fetch a dictionary from Google at every first launch.
    session.defaultSession.setSpellCheckerEnabled(false);
    session.defaultSession.setSpellCheckerLanguages([]);
    session.defaultSession.webRequest.onBeforeRequest({ urls: ['http://*/*', 'https://*/*', 'ws://*/*', 'wss://*/*'] }, (_, done) => done({ cancel: true }));
    const allowed = new Set(['fullscreen', 'persistent-storage', 'clipboard-sanitized-write', 'pointerLock']);
    session.defaultSession.setPermissionRequestHandler((_, name, done) => done(allowed.has(name)));
    session.defaultSession.setPermissionCheckHandler((_, name) => allowed.has(name));
    buildMenu();
    waiting.push(...pdfArgs(process.argv, process.cwd()));
    createWindow();
    tagShortcuts();
    app.on('activate', () => { if (!win) createWindow(); });
  });
  app.on('window-all-closed', () => { if (!mac) app.quit(); });
}
