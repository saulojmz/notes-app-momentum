import type { PDFDocumentProxy } from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import jpxFallbackUrl from 'pdfjs-dist/wasm/openjpeg_nowasm_fallback.js?url';
import jbig2FallbackUrl from 'pdfjs-dist/wasm/jbig2_nowasm_fallback.js?url';
import { loadPack } from '../pack';

type PdfJs = typeof import('pdfjs-dist');

const PACKS = { cMapUrl: 'pdf-cmaps.bin', standardFontDataUrl: 'pdf-fonts.bin', wasmUrl: 'pdf-wasm.bin' } as const;

/** UCS-2 and JIS2004 CMaps are left out of the pack: their UTF-16 siblings cover the same codes. */
const alias = (n: string) => n.replace(/^(Uni(?:CNS|GB|KS|JIS))-UCS2-H/, '$1-UTF16-H').replace(/^UniJIS2004-UTF16-H/, 'UniJIS-UTF16-H');

/** Answers the worker's requests for data files out of the packed assets, so nothing needs a URL of its own. */
class PackedData {
  async fetch({ kind, filename }: { kind: keyof typeof PACKS; filename: string }): Promise<Uint8Array> {
    const pack = await loadPack(PACKS[kind]);
    return pack.get(pack.has(filename) ? filename : alias(filename));
  }
}

let wasm: boolean | null = null;
/** A CSP without 'wasm-unsafe-eval' makes even an empty module throw. */
function wasmAllowed(): boolean {
  if (wasm === null) try { new WebAssembly.Module(new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0])); wasm = true; } catch { wasm = false; }
  return wasm;
}

function contains(hay: Uint8Array, needle: string): boolean {
  const n = [...needle].map(c => c.charCodeAt(0));
  for (let i = hay.indexOf(n[0]); i >= 0; i = hay.indexOf(n[0], i + 1)) {
    let k = 1;
    while (k < n.length && hay[i + k] === n[k]) k++;
    if (k === n.length) return true;
  }
  return false;
}

/**
 * Without WebAssembly pdf.js imports `${wasmUrl}<decoder>_nowasm_fallback.js`. Ending the base in `#/` turns that suffix
 * into a fragment, so the import lands on the one bundled decoder the file needs (image dictionaries are never compressed).
 */
const decoderBase = (bytes: Uint8Array) => new URL(contains(bytes, 'JPXDecode') ? jpxFallbackUrl : jbig2FallbackUrl, document.baseURI).href + '#/';

let lib: Promise<PdfJs> | null = null;
let port: Promise<Worker | null> | null = null;

function pdfjs(): Promise<PdfJs> {
  return (lib ??= import('pdfjs-dist').then(m => { m.GlobalWorkerOptions.workerSrc = workerUrl; return m; }).catch(e => { lib = null; throw e; }));
}

/**
 * In a frame with an opaque origin a worker cannot be started from the site's own URL, but a classic one can from a blob of the same source.
 * Everywhere else, and if this fails, pdf.js starts the worker itself and drops to the main thread when it cannot.
 */
function opaqueOriginWorker(): Promise<Worker | null> {
  return (port ??= (async () => {
    if (self.origin !== 'null' || !/^https?:/.test(new URL(workerUrl, document.baseURI).href)) return null;
    try {
      const res = await fetch(workerUrl);
      if (!res.ok) return null;
      // Chromium also refuses module workers there, so the module syntax comes off. It ends in one export, already mirrored on globalThis.
      const code = (await res.text()).replace(/export\s*\{[^{}]*\};?/, '').replaceAll('import.meta.url', 'self.location.href');
      const url = URL.createObjectURL(new Blob([code], { type: 'text/javascript' }));
      const w = new Worker(url);
      const alive = await new Promise<boolean>(done => {
        const t = setTimeout(() => done(false), 8000);
        const end = (ok: boolean) => { clearTimeout(t); done(ok); };
        w.addEventListener('message', () => end(true), { once: true });
        w.addEventListener('error', () => end(false), { once: true });
      });
      URL.revokeObjectURL(url);
      if (alive) return w;
      w.terminate();
    } catch { /* blob workers are blocked too */ }
    return null;
  })());
}

export class ImportError extends Error { override name = 'ImportError'; }

export const abortError = () => new DOMException('Aborted', 'AbortError');

/** Takes ownership of `bytes`. */
export async function openPdf(bytes: Uint8Array<ArrayBuffer>, fileName = 'This file'): Promise<PDFDocumentProxy> {
  // Real files sometimes carry a few bytes of junk before the header; the format allows for that within the first kilobyte.
  if (!contains(bytes.subarray(0, 1024), '%PDF-')) throw new ImportError(bytes.length ? `\u201c${fileName}\u201d isn\u2019t a PDF, so it can\u2019t go on the shelf.` : `\u201c${fileName}\u201d is empty.`);
  const js = await pdfjs().catch(() => { throw new ImportError('The PDF reader could not be loaded. Reload and try again.'); });
  const w = await opaqueOriginWorker();
  const useWasm = wasmAllowed();
  const task = js.getDocument({
    data: bytes,
    ...(w ? { worker: js.PDFWorker.create({ port: w } as any) } : {}),
    BinaryDataFactory: PackedData,
    useWorkerFetch: false,
    useWasm,
    cMapUrl: 'pack:/', cMapPacked: true, standardFontDataUrl: 'pack:/', wasmUrl: useWasm ? 'pack:/' : decoderBase(bytes),
    isEvalSupported: false,
    enableXfa: false,
    verbosity: 0,
  } as Parameters<PdfJs['getDocument']>[0]);
  try {
    const doc = await task.promise;
    if (!doc.numPages) { void task.destroy(); throw new ImportError(`\u201c${fileName}\u201d has no pages.`); }
    return doc;
  } catch (e: any) {
    if (e instanceof ImportError) throw e;
    void task.destroy().catch(() => {});
    if (e?.name === 'PasswordException') throw new ImportError(`\u201c${fileName}\u201d is locked with a password. Save an unlocked copy and add that instead.`);
    if (e?.name === 'InvalidPDFException' || e?.name === 'FormatError') throw new ImportError(`\u201c${fileName}\u201d is damaged and can\u2019t be opened.`);
    throw new ImportError(`\u201c${fileName}\u201d couldn\u2019t be opened. ${e?.message ?? ''}`.trim());
  }
}

export const closePdf = (doc: PDFDocumentProxy) => doc.loadingTask.destroy().catch(() => {});
