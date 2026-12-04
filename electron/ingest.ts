import * as fs from 'fs/promises';
import * as path from 'path';
import { createHash } from 'crypto';
import type { IngestInput, IngestRequest, IngestSummary, Pin } from '../shared/types';
import { IMAGE_EXTENSIONS, Library, domainOf, mimeForExt, sniffImage } from './library';

const CONCURRENCY = 4;
const TIMEOUT_MS = 25_000;
const MAX_BYTES = 60 * 1024 * 1024;
const BROWSER_UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36';
const BOT_UA = 'Mozilla/5.0 (compatible; Twitterbot/1.0)';

interface Resolved { data: Uint8Array; mime: string; name: string | null; title?: string; sourceUrl?: string | null }

type Job = { pin: Pin; input: IngestInput };

export class Ingest {
  private queue: Job[] = [];
  private active = 0;
  constructor(private library: Library, private emit: (pin: Pin) => void) {}

  async enqueue(req: IngestRequest): Promise<IngestSummary> {
    const inputs = await expandInputs(req.items);
    let duplicates = 0;
    for (const input of inputs) {
      // Local files are cheap to hash up front, so a duplicate never even shows a placeholder.
      if (input.kind === 'bytes' || input.kind === 'path') {
        const data = input.kind === 'bytes' ? input.data : await fs.readFile(input.path).catch(() => null);
        if (data && this.library.findDuplicate(req.boardId, sha1(data))) { duplicates++; continue; }
      }
      const pin = this.library.addPending(req.boardId, describe(input));
      this.emit(pin);
      this.queue.push({ pin, input });
    }
    this.pump();
    return { queued: inputs.length - duplicates, duplicates };
  }

  retry(ids: string[]): void {
    for (const id of ids) {
      const pin = this.library.pin(id);
      if (!pin || pin.status !== 'failed') continue;
      const url = pin.sourceUrl;
      if (!url) { this.emit(this.library.failPin(pin, 'Nothing to retry: no source link')); continue; }
      this.emit(this.library.resetPin(pin));
      this.queue.push({ pin, input: { kind: 'url', url, sourceUrl: url, title: pin.title } });
    }
    this.pump();
  }

  private pump(): void {
    while (this.active < CONCURRENCY && this.queue.length) {
      const job = this.queue.shift()!;
      this.active++;
      this.run(job).finally(() => { this.active--; this.pump(); });
    }
  }

  private async run({ pin, input }: Job): Promise<void> {
    try {
      const resolved = await resolve(input);
      if (!this.library.pin(pin.id)) return; // deleted while downloading
      if (resolved.title && !pin.title) pin.title = resolved.title;
      if (resolved.sourceUrl !== undefined && resolved.sourceUrl !== pin.sourceUrl) {
        pin.sourceUrl = resolved.sourceUrl;
        pin.sourceDomain = domainOf(resolved.sourceUrl);
      }
      const dup = this.library.findDuplicate(pin.boardId, sha1(resolved.data));
      if (dup) {
        await this.library.deletePins([pin.id]);
        this.emitRemoved(pin.id);
        return;
      }
      this.emit(await this.library.completePin(pin, resolved.data, resolved.mime, resolved.name));
    } catch (err) {
      if (!this.library.pin(pin.id)) return;
      this.emit(this.library.failPin(pin, reasonOf(err)));
    }
  }

  onRemoved: ((id: string) => void) | null = null;
  private emitRemoved(id: string) { this.onRemoved?.(id); }
}

// Inputs ----------------------------------------------------------------------

/** Folders become their image files; everything else passes through. */
async function expandInputs(items: IngestInput[]): Promise<IngestInput[]> {
  const out: IngestInput[] = [];
  for (const item of items) {
    if (item.kind !== 'path') { out.push(item); continue; }
    const stat = await fs.stat(item.path).catch(() => null);
    if (!stat) continue;
    if (stat.isDirectory()) {
      for (const file of await listImages(item.path, 2)) out.push({ kind: 'path', path: file });
    } else if (IMAGE_EXTENSIONS.has(path.extname(item.path).toLowerCase())) {
      out.push(item);
    }
  }
  return out;
}

export async function listImages(dir: string, depth: number): Promise<string[]> {
  const entries = await fs.readdir(dir, { withFileTypes: true }).catch(() => []);
  const files: string[] = [];
  for (const entry of entries) {
    if (entry.name.startsWith('.')) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) { if (depth > 0) files.push(...(await listImages(full, depth - 1))); }
    else if (IMAGE_EXTENSIONS.has(path.extname(entry.name).toLowerCase())) files.push(full);
  }
  return files.sort();
}

function describe(input: IngestInput): { title?: string; sourceUrl?: string | null } {
  if (input.kind === 'path') return { title: path.basename(input.path, path.extname(input.path)), sourceUrl: null };
  if (input.kind === 'bytes') return { title: input.title ?? (input.name ? path.basename(input.name, path.extname(input.name)) : ''), sourceUrl: input.sourceUrl ?? null };
  return { title: input.title ?? '', sourceUrl: input.sourceUrl ?? input.url };
}

// Resolution --------------------------------------------------------------------

async function resolve(input: IngestInput): Promise<Resolved> {
  if (input.kind === 'bytes') {
    const mime = sniffImage(input.data) ?? (input.mime.startsWith('image/') ? input.mime : null);
    if (!mime) throw new Error('Not an image');
    return { data: input.data, mime, name: input.name ?? null };
  }
  if (input.kind === 'path') {
    const data = await fs.readFile(input.path);
    const mime = sniffImage(data) ?? mimeForExt(path.extname(input.path));
    if (!mime) throw new Error('Not an image');
    return { data, mime, name: path.basename(input.path) };
  }
  return resolveUrl(input.url);
}

/** A URL is either an image or a page with a main image. Try the image reading first. */
async function resolveUrl(rawUrl: string): Promise<Resolved> {
  const url = normalizeUrl(rawUrl);
  for (const candidate of imageCandidates(url)) {
    const res = await fetchWithTimeout(candidate, { 'User-Agent': BROWSER_UA, Accept: 'image/*,text/html;q=0.8,*/*;q=0.5' });
    if (!res.ok) { if (candidate === url) break; else continue; }
    const type = (res.headers.get('content-type') ?? '').toLowerCase();
    if (type.startsWith('text/html') || type.includes('xml')) {
      const html = await res.text();
      return resolvePage(url, html);
    }
    const data = await readBody(res);
    const mime = sniffImage(data);
    if (!mime) throw new Error('Link did not return an image');
    return { data, mime, name: fileNameFromUrl(candidate), sourceUrl: url };
  }
  // Non-OK on the page itself: try once more as a crawler, X and a few others only serve tags to bots.
  const res = await fetchWithTimeout(url, { 'User-Agent': BOT_UA, Accept: 'text/html,*/*;q=0.5' });
  if (!res.ok) throw new Error(httpReason(res.status));
  const type = (res.headers.get('content-type') ?? '').toLowerCase();
  if (!type.startsWith('text/html')) {
    const data = await readBody(res);
    const mime = sniffImage(data);
    if (!mime) throw new Error('Link did not return an image');
    return { data, mime, name: fileNameFromUrl(url), sourceUrl: url };
  }
  return resolvePage(url, await res.text());
}

async function resolvePage(pageUrl: string, html: string): Promise<Resolved> {
  let meta = extractMeta(html, pageUrl);
  if (!meta.images.length && isSocialHost(pageUrl)) {
    // Logged-out HTML from X and Instagram is a shell; the crawler view carries the tags.
    const res = await fetchWithTimeout(pageUrl, { 'User-Agent': BOT_UA, Accept: 'text/html' });
    if (res.ok) meta = extractMeta(await res.text(), pageUrl);
  }
  if (!meta.images.length) throw new Error('No main image on that page');
  let lastErr: unknown = null;
  for (const img of meta.images.slice(0, 4)) {
    for (const candidate of imageCandidates(img)) {
      try {
        const res = await fetchWithTimeout(candidate, { 'User-Agent': BROWSER_UA, Accept: 'image/*', Referer: pageUrl });
        if (!res.ok) continue;
        const data = await readBody(res);
        const mime = sniffImage(data);
        if (!mime) continue;
        return { data, mime, name: fileNameFromUrl(candidate), title: meta.title ?? undefined, sourceUrl: pageUrl };
      } catch (err) { lastErr = err; }
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error('Image on that page could not be downloaded');
}

function isSocialHost(url: string): boolean {
  const host = domainOf(url) ?? '';
  return /(^|\.)(x\.com|twitter\.com|instagram\.com|threads\.net)$/.test(host);
}

/** Pinterest and X serve resized copies; try the original first, then fall back. */
export function imageCandidates(url: string): string[] {
  const out = [url];
  if (/i\.pinimg\.com\/\d+x(\d+)?\//.test(url)) {
    out.unshift(url.replace(/\/\d+x(\d+)?\//, '/originals/'));
    out.splice(1, 0, url.replace(/\/\d+x(\d+)?\//, '/736x/'));
  }
  if (/pbs\.twimg\.com\/media\//.test(url)) {
    const large = url.includes('name=') ? url.replace(/name=\w+/, 'name=large') : `${url}${url.includes('?') ? '&' : '?'}name=large`;
    out.unshift(large);
  }
  return [...new Set(out)];
}

function normalizeUrl(raw: string): string {
  const trimmed = raw.trim();
  const url = new URL(/^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`);
  if (!/^https?:$/.test(url.protocol)) throw new Error('Only http and https links');
  return url.toString();
}

interface Meta { title: string | null; images: string[] }

export function extractMeta(html: string, pageUrl: string): Meta {
  const images: string[] = [];
  const push = (raw: string | undefined) => {
    if (!raw) return;
    try {
      const abs = new URL(decodeEntities(raw), pageUrl).toString();
      if (!images.includes(abs)) images.push(abs);
    } catch { /* ignore malformed */ }
  };
  let title: string | null = null;
  for (const tag of html.match(/<meta\b[^>]*>/gi) ?? []) {
    const attrs = attributesOf(tag);
    const key = (attrs.property ?? attrs.name ?? '').toLowerCase();
    if (key === 'og:image' || key === 'og:image:secure_url' || key === 'og:image:url' || key === 'twitter:image' || key === 'twitter:image:src') push(attrs.content);
    if ((key === 'og:title' || key === 'twitter:title') && !title && attrs.content) title = decodeEntities(attrs.content).trim();
  }
  for (const tag of html.match(/<link\b[^>]*>/gi) ?? []) {
    const attrs = attributesOf(tag);
    if ((attrs.rel ?? '').toLowerCase() === 'image_src') push(attrs.href);
  }
  if (!images.length) {
    // Last resort: the first few sizeable <img> tags.
    for (const tag of (html.match(/<img\b[^>]*>/gi) ?? []).slice(0, 40)) {
      const attrs = attributesOf(tag);
      const w = parseInt(attrs.width ?? '0', 10);
      const h = parseInt(attrs.height ?? '0', 10);
      if ((w && w < 200) || (h && h < 200)) continue;
      const src = attrs.src ?? attrs['data-src'];
      if (src && !src.startsWith('data:')) push(src);
      if (images.length >= 4) break;
    }
  }
  if (!title) {
    const m = html.match(/<title[^>]*>([^<]*)<\/title>/i);
    if (m) title = decodeEntities(m[1]).trim();
  }
  return { title: title ? title.slice(0, 200) : null, images };
}

function attributesOf(tag: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  const re = /([a-zA-Z_:][-a-zA-Z0-9_:.]*)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(tag))) attrs[m[1].toLowerCase()] = m[2] ?? m[3] ?? m[4] ?? '';
  return attrs;
}

function decodeEntities(s: string): string {
  return s.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(parseInt(n, 10)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)));
}

async function fetchWithTimeout(url: string, headers: Record<string, string>): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    return await fetch(url, { headers, redirect: 'follow', signal: controller.signal });
  } catch (err) {
    if ((err as Error).name === 'AbortError') throw new Error('Timed out after 25 seconds');
    throw new Error('Could not reach that site');
  } finally {
    clearTimeout(timer);
  }
}

async function readBody(res: Response): Promise<Uint8Array> {
  const len = parseInt(res.headers.get('content-length') ?? '0', 10);
  if (len > MAX_BYTES) throw new Error('Image is larger than 60 MB');
  const buf = new Uint8Array(await res.arrayBuffer());
  if (buf.byteLength > MAX_BYTES) throw new Error('Image is larger than 60 MB');
  return buf;
}

function fileNameFromUrl(url: string): string | null {
  try {
    const name = decodeURIComponent(path.posix.basename(new URL(url).pathname));
    return name && name !== '/' ? name : null;
  } catch { return null; }
}

function httpReason(status: number): string {
  if (status === 401 || status === 403) return `Site refused the request (${status})`;
  if (status === 404) return 'Link is dead (404)';
  if (status === 429) return 'Site is rate limiting (429). Retry later';
  if (status >= 500) return `Site error (${status}). Retry later`;
  return `Site answered ${status}`;
}

function reasonOf(err: unknown): string {
  if (err instanceof Error && err.message) return err.message;
  return 'Could not save this one';
}

function sha1(data: Uint8Array): string {
  return createHash('sha1').update(data).digest('hex');
}
