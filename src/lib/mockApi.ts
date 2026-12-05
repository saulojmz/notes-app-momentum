import type { Board, IngestRequest, LibraryEvent, Pin, StashApi } from '@shared/types';

/**
 * Dev-only stand-in so the renderer can run in a plain browser (vite dev without Electron).
 * Pins are flat SVG swatches; nothing here ships in the packaged app.
 */
export function createMockApi(): StashApi {
  const listeners = new Set<(e: LibraryEvent) => void>();
  const emit = (e: LibraryEvent) => listeners.forEach((l) => l(e));
  const now = Date.now();
  const iso = (minsAgo: number) => new Date(now - minsAgo * 60_000).toISOString();
  let seq = 0;
  const board = (name: string, days: number): Board => ({ id: `b${++seq}`, name, folder: name, createdAt: iso(days * 1440), updatedAt: iso(days * 1440) });
  const boards: Board[] = [
    board('Graphic design', 7), board('Interaction design', 7), board('Fashion', 150), board('Font inspo', 365),
    board('Body art', 240), board('Indie web', 30), board('Photography', 21),
  ];
  const swatch = (w: number, h: number, c: string) =>
    `data:image/svg+xml;utf8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="100%" height="100%" fill="${c}"/></svg>`)}`;
  const hues = ['#4a4f5a', '#5a5450', '#3d4a44', '#55505c', '#4f4a44', '#444c55', '#5a4a4a', '#4a5550'];
  const shapes: [number, number][] = [[800, 1000], [1200, 800], [900, 900], [700, 1100], [1400, 900], [800, 1200], [1000, 750], [600, 900]];
  const domains = ['pinterest.com', 'are.na', 'x.com', 'fontsinuse.com', 'behance.net', null];
  const pins: Pin[] = [];
  let p = 0;
  for (const b of boards) {
    const count = { 'Graphic design': 22, 'Interaction design': 11, Fashion: 14, 'Font inspo': 8, 'Body art': 9, 'Indie web': 4, Photography: 6 }[b.name] ?? 5;
    for (let i = 0; i < count; i++) {
      const [w, h] = shapes[(p + i) % shapes.length];
      const domain = domains[(p * 3 + i) % domains.length];
      pins.push({
        id: `p${++p}`, boardId: b.id, file: swatch(w, h, hues[(p + i) % hues.length]), thumb: null, width: w, height: h,
        title: i % 3 === 0 ? ['Poster grid study', 'Type specimen', 'Lookbook spread', 'Contact sheet', 'Site nav'][i % 5] : '',
        sourceUrl: domain ? `https://${domain}/x/${p}` : null, sourceDomain: domain, addedAt: iso(p * 37), status: 'ready', bytes: 240_000 + p * 1000, mime: 'image/png',
      });
    }
  }
  pins[1] = { ...pins[1], status: 'pending', file: null, width: 0, height: 0 };
  pins[4] = { ...pins[4], status: 'failed', file: null, error: 'Link is dead (404)', sourceUrl: 'https://pinterest.com/pin/4', sourceDomain: 'pinterest.com' };
  const settings = { libraryPath: '/Users/you/Pictures/Stash' };
  const held = new Map<string, Pin>();

  return {
    platform: 'darwin',
    getState: async () => ({ settings, boards: [...boards], pins: [...pins] }),
    onEvent: (cb) => { listeners.add(cb); return () => listeners.delete(cb); },
    onMenu: () => () => undefined,
    onUpdate: () => () => undefined,
    updateStatus: async () => ({ state: 'unavailable', current: '0.0.0-dev', reason: 'Updates are only checked in the installed app' }),
    checkForUpdates: async () => ({ state: 'unavailable', current: '0.0.0-dev', reason: 'Updates are only checked in the installed app' }),
    installUpdate: async () => undefined,
    createBoard: async (name) => { const b = board(name, 0); boards.push(b); emit({ type: 'boards', boards: [...boards] }); return b; },
    renameBoard: async (id, name) => { const b = boards.find((x) => x.id === id)!; b.name = name; emit({ type: 'boards', boards: [...boards] }); return b; },
    deleteBoard: async (id) => { boards.splice(boards.findIndex((b) => b.id === id), 1); emit({ type: 'boards', boards: [...boards] }); },
    ingest: async (req: IngestRequest) => {
      for (const item of req.items) {
        const [w, h] = shapes[++p % shapes.length];
        const pin: Pin = {
          id: `p${p}`, boardId: req.boardId, file: null, thumb: null, width: 0, height: 0, title: 'title' in item ? item.title ?? '' : '',
          sourceUrl: item.kind === 'url' ? item.url : null, sourceDomain: item.kind === 'url' ? new URL(item.url).hostname : null,
          addedAt: new Date().toISOString(), status: 'pending',
        };
        pins.unshift(pin);
        emit({ type: 'pin', pin: { ...pin } });
        setTimeout(() => { Object.assign(pin, { status: 'ready', file: swatch(w, h, hues[p % hues.length]), width: w, height: h }); emit({ type: 'pin', pin: { ...pin } }); }, 900 + Math.random() * 1500);
      }
      return { queued: req.items.length, duplicates: 0 };
    },
    retryPins: async (ids) => { for (const id of ids) { const pin = pins.find((x) => x.id === id); if (pin) { pin.status = 'pending'; emit({ type: 'pin', pin: { ...pin } }); } } },
    deletePins: async (ids) => { for (const id of ids) { const i = pins.findIndex((x) => x.id === id); if (i >= 0) { held.set(id, pins[i]); pins.splice(i, 1); } emit({ type: 'pin-removed', id }); } },
    restorePins: async (ids) => { const out: Pin[] = []; for (const id of ids) { const pin = held.get(id); if (pin) { held.delete(id); pins.unshift(pin); emit({ type: 'pin', pin: { ...pin } }); out.push({ ...pin }); } } return out; },
    movePins: async (ids, boardId) => { for (const id of ids) { const pin = pins.find((x) => x.id === id); if (pin) { pin.boardId = boardId; emit({ type: 'pin', pin: { ...pin } }); } } },
    updatePin: async (id, patch) => { const pin = pins.find((x) => x.id === id); if (pin) { Object.assign(pin, patch); emit({ type: 'pin', pin: { ...pin } }); } },
    pickFolder: async () => null,
    pickImages: async () => [],
    revealPath: async () => undefined,
    revealLibrary: async () => undefined,
    openExternal: async (url) => { window.open(url, '_blank'); },
    readClipboardText: async () => '',
    copyImage: async () => true,
    copyText: async (text) => { await navigator.clipboard.writeText(text).catch(() => undefined); },
    setActiveBoard: () => undefined,
    captureSettings: async () => ({ enabled: true, accelerator: 'CommandOrControl+Alt+S', registered: false }),
    setCaptureEnabled: async (enabled) => ({ enabled, accelerator: 'CommandOrControl+Alt+S', registered: false }),
    captureNow: async () => undefined,
    chooseLibrary: async () => null,
  };
}
