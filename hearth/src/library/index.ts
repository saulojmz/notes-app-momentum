import type { PDFDocumentProxy } from 'pdfjs-dist';
import type { BookRecord, BookSource, ImportProgress, Library } from '../core/contracts';
import { accentFrom, inkFor, toLch, type Pixels } from './color';
import { generatedCover } from './covers/generated';
import { bind } from './covers/materials';
import { STARTER_COVERS } from './covers/starters';
import { bookNames, fromFileName } from './meta';
import { loadPack } from './pack';
import { ImportError, closePdf, openPdf } from './pdf/engine';
import { PdfSource, drawPage, interiorAspect } from './pdf/source';
import { QuotaError, Storage, hashBytes, type Entry } from './storage';
import { loadType } from './text/fonts';
import { parsePlainText, type TextBook } from './text/parse';
import { TextSource } from './text/source';
import { THEMES } from './text/themes';
import { TEXT_ASPECT, Typesetter, type Edition } from './text/typeset';

const COVER_H = 1024;
/** Raise when the starter covers are redrawn, so shelves already in use pick up the new ones. */
const ART = 1;
/** In shelf order. `pages` is what the typesetter makes of them; it is corrected on opening if it ever differs. */
const STARTERS = [
  { asset: 'carol', title: 'A Christmas Carol', author: 'Charles Dickens', pages: 137 },
  { asset: 'holmes', title: 'The Adventures of Sherlock Holmes', author: 'Arthur Conan Doyle', pages: 463 },
  { asset: 'poe', title: 'The Fall of the House of Usher and Other Tales', author: 'Edgar Allan Poe', pages: 125 },
  { asset: 'pooh', title: 'Winnie-the-Pooh', author: 'A. A. Milne', pages: 129 },
  { asset: 'willows', title: 'The Wind in the Willows', author: 'Kenneth Grahame', pages: 265 },
];
const PLAIN = ['plain', 'sea', 'moss'];
const MAX_TEXT = 8 * 1024 * 1024;

interface Book { entry: Entry; rec: BookRecord; }
type DesktopBook = { name: string; bytes: Uint8Array };

const breath = () => new Promise<void>(r => setTimeout(r, 0));

async function encode(cv: HTMLCanvasElement): Promise<Blob> {
  const as = (type: string, q?: number) => new Promise<Blob | null>(r => cv.toBlob(r, type, q));
  let b = await as('image/webp', 0.9);
  if (b?.type !== 'image/webp') b = await as('image/jpeg', 0.92);     // Safari cannot write WebP
  cv.width = cv.height = 0;
  if (!b) throw new ImportError('The cover could not be drawn.');
  return b;
}

function shrink(cv: HTMLCanvasElement, h: number): Pixels {
  const s = document.createElement('canvas');
  s.height = h; s.width = Math.max(1, Math.round((cv.width / cv.height) * h));
  const c = s.getContext('2d', { willReadFrequently: true })!;
  c.imageSmoothingQuality = 'high';
  c.drawImage(cv, 0, 0, s.width, s.height);
  return c.getImageData(0, 0, s.width, s.height);
}

/** A page of type on plain paper is a title page or a chapter, not a cover. */
function looksLikeCover({ data }: Pixels): boolean {
  const bins = new Map<number, number>(), n = data.length / 4;
  for (let i = 0; i < data.length; i += 4) { const k = ((data[i] >> 4) << 8) | ((data[i + 1] >> 4) << 4) | (data[i + 2] >> 4); bins.set(k, (bins.get(k) ?? 0) + 1); }
  const [k] = [...bins].reduce((a, b) => (b[1] > a[1] ? b : a));
  const paper = toLch((k >> 8) * 17, ((k >> 4) & 15) * 17, (k & 15) * 17);
  if (paper[0] < 0.8 || paper[1] > 0.05) return true;
  let ink = 0, colour = 0;
  for (let i = 0; i < data.length; i += 4) {
    const [L, C] = toLch(data[i], data[i + 1], data[i + 2]);
    if (Math.abs(L - paper[0]) > 0.12) ink++;
    if (C > paper[1] + 0.06) colour++;
  }
  return ink / n > 0.22 || colour / n > 0.05;
}

function decodeText(b: Uint8Array, name: string): string {
  if (b[0] === 0xff && b[1] === 0xfe) return new TextDecoder('utf-16le').decode(b);
  if (b[0] === 0xfe && b[1] === 0xff) return new TextDecoder('utf-16be').decode(b);
  if (b.subarray(0, 65536).includes(0)) throw new ImportError(`\u201c${name}\u201d isn\u2019t a text file, whatever its name says.`);
  try { return new TextDecoder('utf-8', { fatal: true }).decode(b); } catch { return new TextDecoder('windows-1252').decode(b); }
}

export function createLibrary(): Library {
  const store = new Storage();
  const books = new Map<string, Book>();
  const listeners = new Set<(b: BookRecord[]) => void>();
  const running = new Map<string, Promise<BookRecord>>();
  const dirty = new Set<string>();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let clock = 0;
  let ready: Promise<void> | null = null;
  let writing: Promise<void> = Promise.resolve();
  let asked = false;

  const list = () => [...books.values()].map(b => b.rec).sort((a, b) => a.addedAt - b.addedAt);
  const changed = () => { const l = list(); for (const f of [...listeners]) try { f(l); } catch (e) { console.error(e); } };
  /** Strictly increasing, so books added together keep their order. */
  const stamp = () => (clock = Math.max(Date.now(), clock + 1));

  const hold = (entry: Entry, cover: Blob): BookRecord => {
    const { offset: _o, seed: _s, asset: _a, art: _r, ...rest } = entry;
    const rec: BookRecord = { ...rest, bookmarks: [...entry.bookmarks], cover };
    books.set(entry.id, { entry, rec });
    clock = Math.max(clock, entry.addedAt);
    return rec;
  };

  /* ---------- writing ---------- */
  function flush(): Promise<void> {
    clearTimeout(timer); timer = undefined;
    const todo = [...dirty].map(id => books.get(id)?.entry).filter((e): e is Entry => !!e);
    dirty.clear();
    if (!todo.length) return writing;
    return (writing = writing.catch(() => {}).then(async () => { for (const e of todo) if (books.has(e.id)) await store.put({ ...e }); if (!dirty.size) store.clearJournal(); }));
  }
  function leaving() {
    if (!dirty.size) return;
    store.journal([...dirty].map(id => books.get(id)?.entry).filter((e): e is Entry => !!e));
    void flush().catch(() => {});
  }
  addEventListener('pagehide', leaving);
  document.addEventListener('visibilitychange', () => { if (document.hidden) leaving(); });

  const madeCover = (e: Entry, h: number) => bind(generatedCover(e.title, e.author, e.seed, e.accent), h, e.seed);

  /* ---------- import ---------- */
  async function save(entry: Entry, cover: Blob, file: Blob | null): Promise<BookRecord> {
    try { await store.add(entry, cover, file); }
    catch (e) {
      if (e instanceof QuotaError) throw new ImportError(`There isn\u2019t enough space on this device to keep \u201c${entry.title}\u201d. Remove a book you\u2019ve finished and try again.`);
      throw new ImportError(`\u201c${entry.title}\u201d couldn\u2019t be saved to your shelf. Reload and try again.`);
    }
    const rec = hold(entry, cover);
    changed();
    return rec;
  }

  async function takePdf(bytes: Uint8Array<ArrayBuffer>, id: string, name: string, tell: (s: ImportProgress['stage'], r: number) => void, starter: boolean): Promise<BookRecord> {
    const file = new Blob([bytes], { type: 'application/pdf' });
    const seed = parseInt(id.slice(0, 8), 16);
    let doc: PDFDocumentProxy | null = null;
    try {
      doc = await openPdf(bytes, name);
      tell('reading', 0.4);
      const m = await doc.getMetadata().catch(() => null), info = (m?.info ?? {}) as Record<string, unknown>;
      const xmp = (k: string) => { try { return (m?.metadata as any)?.get(k) ?? undefined; } catch { return undefined; } };
      const names = bookNames({ title: info.Title || xmp('dc:title'), author: info.Author || xmp('dc:creator'), creator: info.Creator, producer: info.Producer }, name);
      const aspect = await interiorAspect(doc);
      tell('cover', 0.5);
      let canvas: HTMLCanvasElement | null = null, offset: 0 | 1 = 1, accent = '';
      try {
        const page = await doc.getPage(1);
        canvas = await drawPage(page, COVER_H, aspect, { bleed: true });
        page.cleanup();
        const small = shrink(canvas, 96);
        if (looksLikeCover(small)) { offset = 0; accent = accentFrom(small, seed); }
      } catch (e) { console.warn('First page could not be drawn', e); }
      tell('cover', 0.8);
      const entry: Entry = {
        id, kind: 'pdf', ...names, pageCount: doc.numPages + offset, aspect, addedAt: stamp(), lastOpenedAt: null, lastPage: 0,
        accent, ink: '', bookmarks: [], offset, seed, ...(starter ? { starter } : {}),
      };
      if (offset || !canvas) {
        await loadType();
        entry.accent = generatedCover(entry.title, entry.author, seed).cloth;
        canvas = madeCover(entry, COVER_H);
      }
      entry.ink = inkFor(entry.accent);
      const cover = await encode(canvas);
      tell('saving', 0.9);
      return await save(entry, cover, file);
    } finally { if (doc) void closePdf(doc); }
  }

  async function takeText(bytes: Uint8Array<ArrayBuffer>, id: string, name: string, tell: (s: ImportProgress['stage'], r: number) => void): Promise<BookRecord> {
    if (bytes.length > MAX_TEXT) throw new ImportError(`\u201c${name}\u201d is too long to typeset as one book.`);
    const guess = fromFileName(name), text = readText(bytes, name, guess.title);
    if (!text.blocks.length) throw new ImportError(`\u201c${name}\u201d has no text in it.`);
    tell('reading', 0.4);
    await breath();
    const seed = parseInt(id.slice(0, 8), 16);
    const entry: Entry = {
      id, kind: 'text', title: text.title || guess.title || 'Untitled', author: text.author || guess.author, pageCount: 1, aspect: TEXT_ASPECT,
      addedAt: stamp(), lastOpenedAt: null, lastPage: 0, accent: '', ink: '', bookmarks: [], offset: 1, seed,
    };
    entry.pageCount = (await typeset(entry, text)).pageCount;
    tell('cover', 0.7);
    entry.accent = generatedCover(entry.title, entry.author, seed).cloth;
    entry.ink = inkFor(entry.accent);
    const cover = await encode(madeCover(entry, COVER_H));
    tell('saving', 0.9);
    return save(entry, cover, new Blob([bytes], { type: 'text/plain' }));
  }

  const readText = (b: Uint8Array, name: string, title: string) => parsePlainText(decodeText(b, name), title || 'Untitled');
  const typeset = async (e: Entry, text: TextBook & Edition) => new Typesetter({ ...text, title: e.title, author: e.author }, await loadType(), THEMES[e.asset ?? PLAIN[e.seed % PLAIN.length]]);

  async function importBytes(bytes: Uint8Array<ArrayBuffer>, name: string, type: string, onProgress?: (p: ImportProgress) => void, starter = false): Promise<BookRecord> {
    const tell = (stage: ImportProgress['stage'], ratio: number) => onProgress?.({ stage, ratio, fileName: name });
    const id = await hashBytes(bytes);
    const have = books.get(id)?.rec;
    if (have) { tell('done', 1); return have; }
    tell('reading', 0.25);
    let job = running.get(id);
    if (!job) {
      const head = new TextDecoder('latin1').decode(bytes.subarray(0, 1024));
      const texty = /\.(txt|text|md|markdown)$/i.test(name) || /^text\/(plain|markdown)/.test(type);
      if (!head.includes('%PDF-') && !texty && !/\.pdf$/i.test(name) && bytes.length) throw new ImportError(`\u201c${name}\u201d can\u2019t go on the shelf. Hearth reads PDF and plain text files.`);
      job = texty && !head.startsWith('%PDF-') ? takeText(bytes, id, name, tell) : takePdf(bytes, id, name, tell, starter);
      running.set(id, job);
      job.catch(() => {}).finally(() => running.delete(id));
    }
    const rec = await job;
    tell('done', 1);
    return rec;
  }

  /* ---------- starters ---------- */
  async function seedStarters() {
    const seeded = new Set((await store.meta<string[]>('seeded')) ?? []);
    for (const s of STARTERS) {
      const id = `starter-${s.asset}`, art = STARTER_COVERS[s.asset], old = books.get(id);
      if (old ? old.entry.art === ART : seeded.has(id)) continue;
      await loadType();
      await breath();
      const cover = await encode(bind(art, COVER_H, 3));
      const entry: Entry = old
        ? { ...old.entry, accent: art.cloth, ink: art.ink, art: ART }
        : { id, kind: 'text', title: s.title, author: s.author, pageCount: s.pages, aspect: TEXT_ASPECT, addedAt: stamp(), lastOpenedAt: null, lastPage: 0, accent: art.cloth, ink: art.ink, bookmarks: [], starter: true, offset: 1, seed: 3, asset: s.asset, art: ART };
      await store.add(entry, cover, null);
      hold(entry, cover);
      seeded.add(id);
      await store.setMeta('seeded', [...seeded]);
    }
  }

  /** PDFs that ship inside the desktop app join the shelf once; after that they are the reader's to keep or remove. */
  async function seedDesktop() {
    const bridge = (window as any).hearthDesktop as { starterBooks?(): Promise<DesktopBook[]> } | undefined;
    if (!bridge?.starterBooks || (await store.meta('desktop'))) return;
    const seeded = new Set((await store.meta<string[]>('desktopSeeded')) ?? []);
    let ok = true;
    for (const b of await bridge.starterBooks()) {
      const bytes = new Uint8Array(b.bytes), id = await hashBytes(bytes);
      if (seeded.has(id)) continue;
      try { await importBytes(bytes, b.name, 'application/pdf', undefined, true); }
      catch (e) { console.warn('A bundled book could not be added', e); if (!(e instanceof ImportError)) { ok = false; continue; } }
      seeded.add(id);
      await store.setMeta('desktopSeeded', [...seeded]);
    }
    if (ok) await store.setMeta('desktop', true);
  }

  async function start() {
    await store.init();
    lib.persistent = store.persistent;
    const loaded = await store.all().catch(() => []);
    const late = new Map(store.takeJournal().map(e => [e.id, e]));
    for (const { entry, cover } of loaded) { const e = late.get(entry.id); hold(e ? { ...entry, ...e } : entry, cover); if (e) dirty.add(entry.id); }
    await flush().catch(() => {});
    store.clearJournal();
    await seedStarters().catch(e => console.warn('Starter books could not be added', e));
    // Usually about a second. If it takes longer the shelf opens without them and they slide in when ready.
    const desktop = seedDesktop().catch(e => console.warn('Bundled books could not be added', e));
    await Promise.race([desktop, new Promise(r => setTimeout(r, 6000))]);
  }

  const lib: Library = {
    persistent: false,
    init: () => (ready ??= start()),
    list,

    async importFile(file, onProgress) {
      await lib.init();
      onProgress?.({ stage: 'reading', ratio: 0.02, fileName: file.name });
      let bytes: Uint8Array<ArrayBuffer>;
      try { bytes = new Uint8Array(await file.arrayBuffer()); }
      catch { throw new ImportError(`\u201c${file.name}\u201d couldn\u2019t be read. It may have been moved, or be too large for this device.`); }
      if (!bytes.length) throw new ImportError(`\u201c${file.name}\u201d is empty.`);
      const rec = await importBytes(bytes, file.name, file.type, onProgress);
      if (store.persistent && !asked) { asked = true; void navigator.storage?.persist?.().catch(() => false); }
      return rec;
    },

    async open(id): Promise<BookSource> {
      await lib.init();
      const book = books.get(id);
      if (!book) throw new Error('That book is no longer on your shelf.');
      const { entry } = book, live = () => books.get(id)?.rec ?? book.rec, page0 = book.rec.lastPage;
      const cover = async (h: number) => {
        await loadType();
        const cv = entry.asset ? bind(STARTER_COVERS[entry.asset], Math.min(h, 2400), 3) : madeCover(entry, Math.min(h, 2400));
        const b = await createImageBitmap(cv);
        cv.width = cv.height = 0;
        return b;
      };
      const settle = (n: number) => {
        if (n === entry.pageCount) return;
        entry.pageCount = book.rec.pageCount = n;
        entry.lastPage = book.rec.lastPage = Math.min(entry.lastPage, n - 1);
        dirty.add(id); void flush().catch(() => {});
      };
      let source: BookSource;
      if (entry.asset) {
        const text = JSON.parse(await (await loadPack(`book-${entry.asset}.bin`, false)).text('book.json')) as TextBook & Edition;
        source = new TextSource(await typeset(entry, text), live, cover);
      } else {
        const bytes = await store.file(id).catch(() => null);
        if (!bytes) throw new Error(`The file for \u201c${entry.title}\u201d is missing. Remove the book and add it again.`);
        source = entry.kind === 'text'
          ? new TextSource(await typeset(entry, readText(bytes, entry.title, entry.title)), live, cover)
          : new PdfSource(await openPdf(bytes, entry.title), live, entry.offset, cover);
      }
      settle(source.pageCount);
      const dispose = source.dispose.bind(source);
      source.dispose = () => { dispose(); if (live().lastPage !== page0) changed(); };
      return source;
    },

    async update(id, patch) {
      const book = books.get(id);
      if (!book) return;
      const { entry, rec } = book, keys = Object.keys(patch) as (keyof typeof patch)[];
      const clean = Object.fromEntries(keys.filter(k => patch[k] !== undefined).map(k => [k, k === 'bookmarks' ? [...new Set(patch.bookmarks)].sort((a, b) => a - b) : patch[k]])) as typeof patch;
      if (typeof clean.title === 'string') clean.title = clean.title.trim() || entry.title;
      if (typeof clean.author === 'string') clean.author = clean.author.trim();
      const renamed = (clean.title ?? entry.title) !== entry.title || (clean.author ?? entry.author) !== entry.author;
      Object.assign(entry, clean);
      Object.assign(rec, clean, clean.bookmarks ? { bookmarks: [...clean.bookmarks] } : {});
      dirty.add(id);
      if (keys.every(k => k === 'lastPage')) { timer ??= setTimeout(() => { void flush().catch(() => {}); }, 400); return; }
      // The lettering on a made-up cover follows the name.
      if (renamed && entry.offset && !entry.asset) {
        await loadType();
        const cover = await encode(madeCover(entry, COVER_H));
        if (books.get(id) !== book) return;
        rec.cover = cover;
        await store.put({ ...entry }, cover);
      }
      changed();
      await flush();
    },

    async remove(id) {
      if (!books.delete(id)) return;
      dirty.delete(id);
      changed();
      await writing.catch(() => {});
      await store.remove(id);
    },

    onChange(cb) { listeners.add(cb); return () => listeners.delete(cb); },
  };
  return lib;
}
