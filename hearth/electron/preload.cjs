'use strict';
const { contextBridge, ipcRenderer } = require('electron');

const mac = process.platform === 'darwin';

/** The root element doesn't exist yet when a preload runs, and the page's scripts read these classes on start. */
function onRoot(fn) {
  if (document.documentElement) { fn(document.documentElement); return; }
  new MutationObserver((_, o) => { if (document.documentElement) { o.disconnect(); fn(document.documentElement); } }).observe(document, { childList: true });
}
onRoot(root => root.classList.add('is-desktop', ...(mac ? ['is-mac'] : [])));

if (mac) {
  ipcRenderer.on('hearth:fullscreen', (_, on) => document.documentElement.classList.toggle('is-fullscreen', on));
  // hiddenInset leaves no title bar to grab, so the top strip moves the window; controls inside it stay clickable.
  document.addEventListener('DOMContentLoaded', () => {
    const strip = document.createElement('div');
    strip.id = 'hearth-drag';
    strip.setAttribute('aria-hidden', 'true');
    strip.style.cssText = 'position:fixed;inset:0 0 auto 0;height:44px;pointer-events:none;-webkit-app-region:drag';
    const css = document.createElement('style');
    css.textContent = 'button,a,input,select,textarea,label,[role=button],[role=dialog],dialog{-webkit-app-region:no-drag}.is-fullscreen #hearth-drag{display:none}';
    document.head.append(css);
    document.body.prepend(strip);
  });
}

let onFiles = null;
const early = [];
ipcRenderer.on('hearth:files', (_, files) => { if (onFiles) onFiles(files); else early.push(files); });

contextBridge.exposeInMainWorld('hearthDesktop', {
  platform: process.platform,
  /** PDFs packaged with this build. */
  starterBooks: () => ipcRenderer.invoke('hearth:starter'),
  /** PDFs opened with the app or picked from File > Add Book…; anything that arrived earlier is delivered now. */
  onOpenFiles(cb) {
    onFiles = cb;
    early.splice(0).forEach(cb);
    ipcRenderer.send('hearth:listening');
  },
  /** Menu command names: see docs/BUILD.md. */
  onMenu(cb) { ipcRenderer.on('hearth:menu', (_, command) => cb(command)); },
});
