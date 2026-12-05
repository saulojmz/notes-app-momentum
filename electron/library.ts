import { app, nativeImage, shell } from 'electron';
import * as fs from 'fs/promises';
import * as path from 'path';
import { createHash } from 'crypto';
import { v4 as uuidv4 } from 'uuid';
import type { Board, LibraryIndex, LibraryState, Pin, Settings } from '../shared/types';

const INDEX_DIR = '.stash';
const THUMB_DIR = path.join(INDEX_DIR, 'thumbs');
const HOLD_DIR = path.join(INDEX_DIR, 'trash');
const THUMB_WIDTH = 640;

export const IMAGE_EXTENSIONS = new Set(['.jpg', '.jpeg', '.png', '.gif', '.webp', '.avif', '.bmp', '.svg', '.heic', '.tif', '.tiff']);

const MIME_BY_EXT: Record<string, string> = {
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.gif': 'image/gif', '.webp': 'image/webp',
  '.avif': 'image/avif', '.bmp': 'image/bmp', '.svg': 'image/svg+xml', '.heic': 'image/heic', '.tif': 'image/tiff', '.tiff': 'image/tiff',
};
const EXT_BY_MIME: Record<string, string> = {
  'image/jpeg': '.jpg', 'image/png': '.png', 'image/gif': '.gif', 'image/webp': '.webp', 'image/avif': '.avif',
  'image/bmp': '.bmp', 'image/svg+xml': '.svg', 'image/heic': '.heic', 'image/tiff': '.tif',
};

export function mimeForExt(ext: string): string | null {
  return MIME_BY_EXT[ext.toLowerCase()] ?? null;
}
export function extForMime(mime: string): string {
  return EXT_BY_MIME[mime.split(';')[0].trim().toLowerCase()] ?? '.img';
}

/** Sniff the image type from the first bytes; a content-type header lies often enough. */
export function sniffImage(buf: Uint8Array): string | null {
  if (buf.length < 12) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8) return 'image/jpeg';
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return 'image/png';
  if (buf[0] === 0x47 && buf[1] === 0x49 && buf[2] === 0x46) return 'image/gif';
  if (buf[0] === 0x52 && buf[1] === 0x49 && buf[2] === 0x46 && buf[3] === 0x46 && buf[8] === 0x57 && buf[9] === 0x45) return 'image/webp';
  if (buf[0] === 0x42 && buf[1] === 0x4d) return 'image/bmp';
  if (buf[4] === 0x66 && buf[5] === 0x74 && buf[6] === 0x79 && buf[7] === 0x70) {
    const brand = String.fromCharCode(buf[8], buf[9], buf[10], buf[11]);
    if (brand.startsWith('avi')) return 'image/avif';
    if (brand.startsWith('hei') || brand.startsWith('mif')) return 'image/heic';
  }
  const head = Buffer.from(buf.subarray(0, 512)).toString('utf8').trimStart().toLowerCase();
  if (head.startsWith('<svg') || (head.startsWith('<?xml') && head.includes('<svg'))) return 'image/svg+xml';
  return null;
}

function settingsFile(): string {
  return path.join(app.getPath('userData'), 'settings.json');
}

function defaultLibraryPath(): string {
  return path.join(app.getPath('pictures'), 'Stash');
}

function safeFolderName(name: string): string {
  const cleaned = name.replace(/[\\/:*?"<>|\u0000-\u001f]/g, '-').replace(/\s+/g, ' ').trim().replace(/\.+$/, '');
  return cleaned || 'Untitled';
}

function safeFileName(name: string): string {
  return name.replace(/[\\/:*?"<>|\u0000-\u001f]/g, '-').replace(/\s+/g, ' ').trim().slice(0, 120) || 'image';
}

async function exists(p: string): Promise<boolean> {
  try { await fs.access(p); return true; } catch { return false; }
}

let tmpSeq = 0;
async function writeJsonAtomic(file: string, data: unknown): Promise<void> {
  const tmp = `${file}.${process.pid}-${++tmpSeq}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(data, null, 2), 'utf8');
  await fs.rename(tmp, file);
}

export class Library {
  settings: Settings = { libraryPath: defaultLibraryPath() };
  private index: LibraryIndex = { version: 1, boards: [], pins: [] };
  private saveTimer: NodeJS.Timeout | null = null;
  private saving: Promise<void> = Promise.resolve();
  /** Pins deleted this session, parked under .stash/trash so Undo can bring them back. */
  private held = new Map<string, { pin: Pin; parked: string | null }>();
  onChange: ((e: { type: 'boards' } | { type: 'reload' }) => void) | null = null;

  get root(): string { return this.settings.libraryPath; }
  get boards(): Board[] { return this.index.boards; }
  get pins(): Pin[] { return this.index.pins; }

  async open(): Promise<void> {
    try {
      const raw = await fs.readFile(settingsFile(), 'utf8');
      const parsed = JSON.parse(raw) as Partial<Settings>;
      if (parsed.libraryPath) this.settings.libraryPath = parsed.libraryPath;
      if (typeof parsed.captureHotkey === 'boolean') this.settings.captureHotkey = parsed.captureHotkey;
      if (typeof parsed.captureBoardId === 'string') this.settings.captureBoardId = parsed.captureBoardId;
    } catch { /* first run */ }
    await this.loadIndex();
  }

  private async loadIndex(): Promise<void> {
    await fs.mkdir(path.join(this.root, THUMB_DIR), { recursive: true });
    await this.purgeHeld();
    for (const name of await fs.readdir(path.join(this.root, INDEX_DIR)).catch(() => [] as string[])) {
      if (name.endsWith('.tmp')) await fs.rm(path.join(this.root, INDEX_DIR, name), { force: true }).catch(() => undefined);
    }
    try {
      const raw = await fs.readFile(path.join(this.root, INDEX_DIR, 'index.json'), 'utf8');
      const parsed = JSON.parse(raw) as LibraryIndex;
      this.index = { version: 1, boards: parsed.boards ?? [], pins: parsed.pins ?? [] };
    } catch {
      this.index = { version: 1, boards: [], pins: [] };
    }
    // A pin that was mid-download when the app quit is a failure, not a forever spinner.
    for (const pin of this.index.pins) {
      if (pin.status === 'pending') { pin.status = 'failed'; pin.error = 'Interrupted. Retry to fetch again'; }
    }
  }

  state(): LibraryState {
    return { settings: { ...this.settings }, boards: [...this.index.boards], pins: [...this.index.pins] };
  }

  scheduleSave(): void {
    if (this.saveTimer) clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => { void this.flush(); }, 300);
  }

  async flush(): Promise<void> {
    if (this.saveTimer) { clearTimeout(this.saveTimer); this.saveTimer = null; }
    const snapshot = JSON.parse(JSON.stringify(this.index)) as LibraryIndex;
    const dir = path.join(this.root, INDEX_DIR);
    this.saving = this.saving.then(async () => {
      await fs.mkdir(dir, { recursive: true });
      await writeJsonAtomic(path.join(dir, 'index.json'), snapshot);
    }).catch((err) => console.error('Failed to save index', err));
    await this.saving;
  }

  // Boards ------------------------------------------------------------------

  private uniqueFolder(base: string, ignoreId?: string): string {
    let folder = base;
    let n = 2;
    while (this.index.boards.some((b) => b.folder.toLowerCase() === folder.toLowerCase() && b.id !== ignoreId)) {
      folder = `${base} ${n++}`;
    }
    return folder;
  }

  async createBoard(name: string): Promise<Board> {
    const clean = name.trim() || 'Untitled';
    const now = new Date().toISOString();
    const board: Board = { id: uuidv4(), name: clean, folder: this.uniqueFolder(safeFolderName(clean)), createdAt: now, updatedAt: now };
    await fs.mkdir(path.join(this.root, board.folder), { recursive: true });
    this.index.boards.push(board);
    this.scheduleSave();
    this.onChange?.({ type: 'boards' });
    return board;
  }

  board(id: string): Board {
    const board = this.index.boards.find((b) => b.id === id);
    if (!board) throw new Error('Board not found');
    return board;
  }

  async renameBoard(id: string, name: string): Promise<Board> {
    const board = this.board(id);
    const clean = name.trim();
    if (!clean || clean === board.name) return board;
    const newFolder = this.uniqueFolder(safeFolderName(clean), id);
    if (newFolder !== board.folder) {
      const from = path.join(this.root, board.folder);
      const to = path.join(this.root, newFolder);
      if (await exists(from)) await fs.rename(from, to);
      else await fs.mkdir(to, { recursive: true });
      for (const pin of this.index.pins) {
        if (pin.boardId === id && pin.file) pin.file = path.posix.join(newFolder, path.posix.basename(pin.file));
      }
      board.folder = newFolder;
    }
    board.name = clean;
    board.updatedAt = new Date().toISOString();
    this.scheduleSave();
    this.onChange?.({ type: 'boards' });
    return board;
  }

  async deleteBoard(id: string): Promise<void> {
    const board = this.board(id);
    const pins = this.index.pins.filter((p) => p.boardId === id);
    for (const pin of pins) await this.removeThumb(pin);
    this.index.pins = this.index.pins.filter((p) => p.boardId !== id);
    this.index.boards = this.index.boards.filter((b) => b.id !== id);
    const dir = path.join(this.root, board.folder);
    if (await exists(dir)) {
      try { await shell.trashItem(dir); } catch { await fs.rm(dir, { recursive: true, force: true }); }
    }
    this.scheduleSave();
    this.onChange?.({ type: 'boards' });
  }

  // Pins --------------------------------------------------------------------

  pin(id: string): Pin | undefined {
    return this.index.pins.find((p) => p.id === id);
  }

  /** Register a placeholder immediately so the grid shows the item while it downloads. */
  addPending(boardId: string, meta: { title?: string; sourceUrl?: string | null }): Pin {
    const pin: Pin = {
      id: uuidv4(), boardId, file: null, thumb: null, width: 0, height: 0,
      title: (meta.title ?? '').trim(), sourceUrl: meta.sourceUrl ?? null,
      sourceDomain: domainOf(meta.sourceUrl ?? null), addedAt: new Date().toISOString(), status: 'pending',
    };
    this.index.pins.unshift(pin);
    this.scheduleSave();
    return pin;
  }

  findDuplicate(boardId: string, hash: string): Pin | undefined {
    return this.index.pins.find((p) => p.boardId === boardId && p.hash === hash && p.status === 'ready');
  }

  /** Write bytes into the board folder, make a thumbnail, and mark the pin ready. */
  async completePin(pin: Pin, data: Uint8Array, mime: string, suggestedName: string | null): Promise<Pin> {
    const board = this.board(pin.boardId);
    const ext = extForMime(mime);
    const base = safeFileName(stripExt(suggestedName ?? '') || pin.title || datedName());
    const dir = path.join(this.root, board.folder);
    await fs.mkdir(dir, { recursive: true });
    let fileName = `${base}${ext}`;
    let n = 2;
    while (await exists(path.join(dir, fileName))) fileName = `${base} ${n++}${ext}`;
    await fs.writeFile(path.join(dir, fileName), data);

    pin.file = path.posix.join(board.folder, fileName);
    pin.mime = mime;
    pin.bytes = data.byteLength;
    pin.hash = createHash('sha1').update(data).digest('hex');
    pin.status = 'ready';
    delete pin.error;

    const img = nativeImage.createFromBuffer(Buffer.from(data));
    if (!img.isEmpty()) {
      const size = img.getSize();
      pin.width = size.width;
      pin.height = size.height;
      if (size.width > THUMB_WIDTH) {
        const thumbRel = path.posix.join(THUMB_DIR.replace(/\\/g, '/'), `${pin.id}.jpg`);
        await fs.writeFile(path.join(this.root, thumbRel), img.resize({ width: THUMB_WIDTH, quality: 'good' }).toJPEG(84));
        pin.thumb = thumbRel;
      }
    }
    this.scheduleSave();
    return pin;
  }

  failPin(pin: Pin, reason: string): Pin {
    pin.status = 'failed';
    pin.error = reason;
    this.scheduleSave();
    return pin;
  }

  resetPin(pin: Pin): Pin {
    pin.status = 'pending';
    delete pin.error;
    this.scheduleSave();
    return pin;
  }

  async updatePin(id: string, patch: Partial<Pick<Pin, 'title' | 'width' | 'height'>>): Promise<Pin | undefined> {
    const pin = this.pin(id);
    if (!pin) return undefined;
    if (patch.title !== undefined) pin.title = patch.title.trim();
    if (patch.width && patch.height) { pin.width = patch.width; pin.height = patch.height; }
    this.scheduleSave();
    return pin;
  }

  /**
   * Deleting parks the file under .stash/trash and remembers the pin, so Undo
   * is a rename back. Parked files go to the system Trash when the app quits.
   */
  async deletePins(ids: string[]): Promise<void> {
    const set = new Set(ids);
    const doomed = this.index.pins.filter((p) => set.has(p.id));
    const hold = path.join(this.root, HOLD_DIR);
    await fs.mkdir(hold, { recursive: true });
    for (const pin of doomed) {
      let parked: string | null = null;
      if (pin.file) {
        const abs = path.join(this.root, pin.file);
        if (await exists(abs)) {
          parked = path.posix.join(HOLD_DIR, `${pin.id}${path.extname(pin.file)}`);
          try { await fs.rename(abs, path.join(this.root, parked)); } catch {
            parked = null;
            try { await shell.trashItem(abs); } catch { await fs.rm(abs, { force: true }); }
          }
        }
      }
      this.held.set(pin.id, { pin: { ...pin }, parked });
    }
    this.index.pins = this.index.pins.filter((p) => !set.has(p.id));
    this.scheduleSave();
  }

  /** Bring deleted pins back. Pins whose board is gone, or whose file was lost, stay deleted. */
  async restorePins(ids: string[]): Promise<Pin[]> {
    const restored: Pin[] = [];
    for (const id of ids) {
      const entry = this.held.get(id);
      if (!entry) continue;
      const { pin, parked } = entry;
      const board = this.index.boards.find((b) => b.id === pin.boardId);
      if (!board) continue;
      if (parked) {
        const from = path.join(this.root, parked);
        if (!(await exists(from))) continue;
        const name = path.posix.basename(pin.file ?? parked);
        const dir = path.join(this.root, board.folder);
        await fs.mkdir(dir, { recursive: true });
        let dest = name;
        let n = 2;
        while (await exists(path.join(dir, dest))) dest = `${stripExt(name)} ${n++}${path.extname(name)}`;
        await fs.rename(from, path.join(dir, dest));
        pin.file = path.posix.join(board.folder, dest);
      } else if (pin.file) {
        continue;
      }
      this.held.delete(id);
      this.index.pins.push(pin);
      restored.push(pin);
    }
    if (restored.length) this.scheduleSave();
    return restored;
  }

  /** Send everything parked by deletePins to the system Trash. Runs at launch and quit. */
  async purgeHeld(): Promise<void> {
    for (const { pin } of this.held.values()) await this.removeThumb(pin);
    this.held.clear();
    const hold = path.join(this.root, HOLD_DIR);
    const names = await fs.readdir(hold).catch(() => [] as string[]);
    for (const name of names) {
      const abs = path.join(hold, name);
      try { await shell.trashItem(abs); } catch { await fs.rm(abs, { force: true }).catch(() => undefined); }
    }
  }

  async movePins(ids: string[], boardId: string): Promise<Pin[]> {
    const target = this.board(boardId);
    const moved: Pin[] = [];
    for (const id of ids) {
      const pin = this.pin(id);
      if (!pin || pin.boardId === boardId) continue;
      if (pin.file) {
        const from = path.join(this.root, pin.file);
        const name = path.posix.basename(pin.file);
        let dest = name;
        let n = 2;
        const dir = path.join(this.root, target.folder);
        await fs.mkdir(dir, { recursive: true });
        while (await exists(path.join(dir, dest))) dest = `${stripExt(name)} ${n++}${path.extname(name)}`;
        if (await exists(from)) await fs.rename(from, path.join(dir, dest));
        pin.file = path.posix.join(target.folder, dest);
      }
      pin.boardId = boardId;
      moved.push(pin);
    }
    this.scheduleSave();
    return moved;
  }

  private async removeThumb(pin: Pin): Promise<void> {
    if (pin.thumb) await fs.rm(path.join(this.root, pin.thumb), { force: true }).catch(() => undefined);
  }

  /** Resolve a library-relative path and refuse anything that escapes the root. */
  absolute(relative: string): string | null {
    const abs = path.resolve(this.root, relative);
    const rootResolved = path.resolve(this.root);
    if (abs !== rootResolved && !abs.startsWith(rootResolved + path.sep)) return null;
    return abs;
  }

  async updateSettings(patch: Partial<Omit<Settings, 'libraryPath'>>): Promise<Settings> {
    Object.assign(this.settings, patch);
    await fs.mkdir(app.getPath('userData'), { recursive: true });
    await writeJsonAtomic(settingsFile(), this.settings);
    return { ...this.settings };
  }

  // Library location --------------------------------------------------------

  async setLibraryPath(newPath: string, moveFiles: boolean): Promise<Settings> {
    await this.flush();
    const oldRoot = this.root;
    if (path.resolve(newPath) === path.resolve(oldRoot)) return { ...this.settings };
    if (moveFiles) {
      await fs.mkdir(newPath, { recursive: true });
      await fs.cp(oldRoot, newPath, { recursive: true, force: false, errorOnExist: false });
      await fs.rm(oldRoot, { recursive: true, force: true }).catch(() => undefined);
    }
    this.settings.libraryPath = newPath;
    await fs.mkdir(app.getPath('userData'), { recursive: true });
    await writeJsonAtomic(settingsFile(), this.settings);
    await this.loadIndex();
    this.onChange?.({ type: 'reload' });
    return { ...this.settings };
  }

  async isEmptyDir(dir: string): Promise<boolean> {
    try { return (await fs.readdir(dir)).filter((n) => !n.startsWith('.')).length === 0; } catch { return true; }
  }
}

export function domainOf(url: string | null): string | null {
  if (!url) return null;
  try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return null; }
}

function stripExt(name: string): string {
  const ext = path.extname(name);
  return ext && IMAGE_EXTENSIONS.has(ext.toLowerCase()) ? name.slice(0, -ext.length) : name;
}

function datedName(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}.${pad(d.getMinutes())}.${pad(d.getSeconds())}`;
}
