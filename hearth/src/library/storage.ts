import type { BookRecord } from '../core/contracts';

/** What is stored per book besides its cover and its file. */
export interface Entry extends Omit<BookRecord, 'cover'> {
  /** 1 when a made-up cover was placed in front of the file's first page. */
  offset: 0 | 1;
  /** Seeds the made-up cover and the theme of a typeset text. */
  seed: number;
  /** Bundled starter text; such books have no file of their own. */
  asset?: string;
  /** Version of the starter artwork the stored cover was drawn with. */
  art?: number;
}

export interface Loaded { entry: Entry; cover: Blob; }

const DB = 'hearth-library', VERSION = 1, JOURNAL = 'hearth-library-journal';
type Store = 'books' | 'covers' | 'files' | 'meta';

const isQuota = (e: any) => e?.name === 'QuotaExceededError' || e?.inner?.name === 'QuotaExceededError';
export class QuotaError extends Error { override name = 'QuotaError'; }

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    // Some browsers neither open nor fail when storage is switched off.
    const t = setTimeout(() => reject(new Error('Storage did not answer')), 4000);
    let late = false;
    const fail = (e: unknown) => { late = true; clearTimeout(t); reject(e); };
    let req: IDBOpenDBRequest;
    try { req = indexedDB.open(DB, VERSION); } catch (e) { fail(e); return; }
    req.onupgradeneeded = e => {
      const db = req.result;
      if (e.oldVersion < 1) for (const s of ['books', 'covers', 'files', 'meta']) db.createObjectStore(s);
    };
    req.onerror = () => fail(req.error);
    req.onsuccess = () => {
      clearTimeout(t);
      if (late) { req.result.close(); return; }
      resolve(req.result);
    };
  });
}

/** IndexedDB when it works, otherwise plain memory with the same interface. */
export class Storage {
  persistent = false;
  private db: IDBDatabase | null = null;
  private mem: Record<Store, Map<string, unknown>> = { books: new Map(), covers: new Map(), files: new Map(), meta: new Map() };

  async init(): Promise<void> {
    try {
      await this.connect();
      // Opening can succeed where writing cannot (full disk, locked-down profiles).
      await this.run(['meta'], 'readwrite', s => { s('meta').put(Date.now(), 'opened'); });
      this.persistent = true;
    } catch { this.db?.close(); this.db = null; this.persistent = false; }
  }

  private async connect() {
    const db = await openDb();
    db.onversionchange = () => { db.close(); if (this.db === db) this.db = null; };
    db.onclose = () => { if (this.db === db) this.db = null; };
    this.db = db;
  }

  private async run<T>(stores: Store[], mode: IDBTransactionMode, work: (s: (n: Store) => IDBObjectStore) => IDBRequest<T> | void, retry = true): Promise<T> {
    try {
      if (!this.db) await this.connect();
      return await new Promise<T>((resolve, reject) => {
        const tx = this.db!.transaction(stores, mode);
        const req = work(n => tx.objectStore(n));
        tx.oncomplete = () => resolve((req ? req.result : undefined) as T);
        tx.onabort = tx.onerror = () => reject(tx.error ?? req?.error ?? new Error('Storage failed'));
      });
    } catch (e: any) {
      if (isQuota(e)) throw new QuotaError('Storage is full');
      // The browser may drop the connection while the tab sleeps.
      if (retry && (e?.name === 'InvalidStateError' || e?.name === 'UnknownError')) { this.db = null; return this.run(stores, mode, work, false); }
      throw e;
    }
  }

  async all(): Promise<Loaded[]> {
    let books: Entry[], covers: Map<string, Blob>;
    if (this.persistent) {
      books = await this.run<Entry[]>(['books'], 'readonly', s => s('books').getAll());
      const keys = await this.run<IDBValidKey[]>(['covers'], 'readonly', s => s('covers').getAllKeys());
      const vals = await this.run<Blob[]>(['covers'], 'readonly', s => s('covers').getAll());
      covers = new Map(keys.map((k, i) => [String(k), vals[i]]));
    } else { books = [...this.mem.books.values()] as Entry[]; covers = this.mem.covers as Map<string, Blob>; }
    return books.filter(b => covers.has(b.id)).map(entry => ({ entry, cover: covers.get(entry.id)! }));
  }

  /** All or nothing: a book is never listed without its cover or file. */
  async add(entry: Entry, cover: Blob, file: Blob | null): Promise<void> {
    if (!this.persistent) { this.mem.books.set(entry.id, entry); this.mem.covers.set(entry.id, cover); if (file) this.mem.files.set(entry.id, file); return; }
    const put = (f: Blob | ArrayBuffer | null) => this.run<void>(['books', 'covers', 'files'], 'readwrite', s => {
      s('covers').put(cover, entry.id);
      if (f) s('files').put(f, entry.id);
      s('books').put(entry, entry.id);
    });
    try { await put(file); }
    catch (e) { if (e instanceof QuotaError || !file) throw e; await put(await file.arrayBuffer()); }
  }

  async put(entry: Entry, cover?: Blob): Promise<void> {
    if (!this.persistent) { this.mem.books.set(entry.id, entry); if (cover) this.mem.covers.set(entry.id, cover); return; }
    await this.run<void>(['books', 'covers'], 'readwrite', s => { s('books').put(entry, entry.id); if (cover) s('covers').put(cover, entry.id); });
  }

  async file(id: string): Promise<Uint8Array<ArrayBuffer> | null> {
    const f = (this.persistent ? await this.run<unknown>(['files'], 'readonly', s => s('files').get(id)) : this.mem.files.get(id)) as Blob | ArrayBuffer | undefined;
    if (!f) return null;
    return new Uint8Array(f instanceof Blob ? await f.arrayBuffer() : f);
  }

  async remove(id: string): Promise<void> {
    for (const s of ['books', 'covers', 'files'] as const) this.mem[s].delete(id);
    if (this.persistent) await this.run<void>(['books', 'covers', 'files'], 'readwrite', s => { s('books').delete(id); s('covers').delete(id); s('files').delete(id); });
  }

  async meta<T>(key: string): Promise<T | undefined> {
    return (this.persistent ? await this.run<unknown>(['meta'], 'readonly', s => s('meta').get(key)) : this.mem.meta.get(key)) as T | undefined;
  }
  async setMeta(key: string, value: unknown): Promise<void> {
    if (!this.persistent) { this.mem.meta.set(key, value); return; }
    await this.run<void>(['meta'], 'readwrite', s => { s('meta').put(value, key); });
  }

  /** A closing page may not live to see a transaction finish; localStorage is synchronous. */
  journal(entries: Entry[]) {
    if (!this.persistent || !entries.length) return;
    try { localStorage.setItem(JOURNAL, JSON.stringify(entries)); } catch { /* the transaction is still on its way */ }
  }
  clearJournal() { if (this.persistent) try { localStorage.removeItem(JOURNAL); } catch { /* nothing was written then */ } }
  takeJournal(): Entry[] {
    if (!this.persistent) return [];
    try {
      const v = JSON.parse(localStorage.getItem(JOURNAL) ?? '[]');
      return Array.isArray(v) ? v.filter(e => e && typeof e.id === 'string') : [];
    } catch { return []; }
  }
}

export async function hashBytes(b: Uint8Array<ArrayBuffer>): Promise<string> {
  try {
    const d = new Uint8Array(await crypto.subtle.digest('SHA-256', b));
    return Array.from(d.subarray(0, 16), x => x.toString(16).padStart(2, '0')).join('');
  } catch {
    // Plain-http pages have no crypto.subtle. Four seeded multiply-xor lanes are ample for telling books apart.
    const h = new Uint32Array([0x9e3779b1, 0x85ebca77, 0xc2b2ae3d, 0x27d4eb2f]);
    for (let i = 0; i < b.length; i++) { const k = i & 3; h[k] = Math.imul(h[k] ^ b[i], 0x01000193 + k * 2); h[(k + 1) & 3] ^= h[k] >>> 15; }
    h[0] ^= b.length;
    return Array.from(h, x => x.toString(16).padStart(8, '0')).join('');
  }
}
