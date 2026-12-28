/** Single-file builds register every asset as a data URI here; other builds resolve relative to the page. */
const embedded: Record<string, string> | undefined = (globalThis as any).__HEARTH_ASSETS__;

export function assetUrl(path: string): string {
  return embedded?.[path] ?? new URL(`assets/${path}`, document.baseURI).href;
}

/** fetch() is blocked for data:/file: in some hosts, so embedded assets are decoded by hand. */
export async function loadBytes(path: string, onProgress?: (loaded: number, total: number) => void): Promise<ArrayBuffer> {
  const uri = embedded?.[path];
  if (uri) {
    const bin = atob(uri.slice(uri.indexOf(',') + 1));
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    onProgress?.(out.length, out.length);
    return out.buffer;
  }
  const res = await fetch(assetUrl(path));
  if (!res.ok) throw new Error(`Asset ${path}: HTTP ${res.status}`);
  const total = Number(res.headers.get('content-length')) || 0;
  if (!res.body || !onProgress) return res.arrayBuffer();
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let loaded = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    loaded += value.length;
    onProgress(loaded, total);
  }
  const out = new Uint8Array(loaded);
  let o = 0;
  for (const c of chunks) { out.set(c, o); o += c.length; }
  return out.buffer;
}
