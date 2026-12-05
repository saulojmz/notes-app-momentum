import { app, BrowserWindow, ipcMain } from 'electron';
import { autoUpdater } from 'electron-updater';
import type { UpdateStatus } from '../shared/types';

/**
 * In-app updates from GitHub Releases.
 *
 * On launch, and every few hours, the packaged app asks GitHub for a newer
 * release, downloads the installer quietly, and tells the window it is ready.
 * The user restarts when they feel like it; the installer runs silently and
 * the app comes back on the new version. Nothing is ever installed without
 * that restart, and quitting normally leaves the pending update to install
 * on the way out.
 */

const CHECK_EVERY = 4 * 60 * 60 * 1000;
let status: UpdateStatus = { state: 'idle', current: app.getVersion() };

function publish(next: Partial<UpdateStatus>): void {
  status = { ...status, ...next, current: app.getVersion() };
  for (const win of BrowserWindow.getAllWindows()) win.webContents.send('stash:update', status);
}

function reason(err: unknown): string {
  const msg = err instanceof Error ? err.message : String(err);
  if (/ENOTFOUND|ECONNREFUSED|ETIMEDOUT|net::ERR|network/i.test(msg)) return 'Could not reach GitHub';
  if (/404|No published versions|Cannot find latest/i.test(msg)) return 'No releases found';
  return msg.length > 120 ? `${msg.slice(0, 117)}…` : msg;
}

export function setupUpdater(): void {
  ipcMain.handle('stash:updateStatus', () => status);

  if (!app.isPackaged) {
    status = { state: 'unavailable', current: app.getVersion(), reason: 'Updates are only checked in the installed app' };
    ipcMain.handle('stash:checkForUpdates', () => status);
    ipcMain.handle('stash:installUpdate', () => undefined);
    return;
  }

  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.allowPrerelease = false;
  autoUpdater.logger = null;

  autoUpdater.on('checking-for-update', () => publish({ state: 'checking', reason: undefined }));
  autoUpdater.on('update-not-available', () => publish({ state: 'up-to-date', checkedAt: Date.now() }));
  autoUpdater.on('update-available', (info) => publish({ state: 'downloading', version: info.version, percent: 0 }));
  autoUpdater.on('download-progress', (p) => publish({ state: 'downloading', percent: Math.round(p.percent) }));
  autoUpdater.on('update-downloaded', (info) => publish({ state: 'ready', version: info.version, percent: 100 }));
  autoUpdater.on('error', (err) => publish({ state: 'error', reason: reason(err), checkedAt: Date.now() }));

  const check = async (): Promise<UpdateStatus> => {
    if (status.state === 'checking' || status.state === 'downloading' || status.state === 'ready') return status;
    try { await autoUpdater.checkForUpdates(); } catch (err) { publish({ state: 'error', reason: reason(err), checkedAt: Date.now() }); }
    return status;
  };

  ipcMain.handle('stash:checkForUpdates', () => check());
  ipcMain.handle('stash:installUpdate', () => {
    if (status.state !== 'ready') return;
    // isSilent, isForceRunAfter: install without the wizard and relaunch.
    setImmediate(() => autoUpdater.quitAndInstall(true, true));
  });

  setTimeout(() => void check(), 8_000);
  setInterval(() => void check(), CHECK_EVERY);
}
