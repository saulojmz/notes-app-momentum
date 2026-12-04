import type { ClipboardPayload, IngestInput } from '@shared/types';

const URL_RE = /https?:\/\/[^\s<>"'`)\]]+/gi;

export function parsePayload(text: string): ClipboardPayload | null {
  const trimmed = text.trim();
  if (!trimmed.startsWith('{') || !trimmed.includes('"stash"')) return null;
  try {
    const parsed = JSON.parse(trimmed) as Partial<ClipboardPayload>;
    if (parsed.stash !== 1 || !Array.isArray(parsed.items)) return null;
    const items = parsed.items.filter((i) => i && typeof i.url === 'string');
    return { stash: 1, source: parsed.source ?? '', title: parsed.title ?? '', items };
  } catch {
    return null;
  }
}

export function urlsIn(text: string): string[] {
  const found = text.match(URL_RE) ?? [];
  return [...new Set(found.map((u) => u.replace(/[.,;:!?]+$/, '')))];
}

export function inputsFromPayload(payload: ClipboardPayload): IngestInput[] {
  return payload.items.map((i) => ({ kind: 'url', url: i.url, sourceUrl: i.sourceUrl ?? payload.source, title: i.title }));
}

export function inputsFromText(text: string): IngestInput[] {
  const payload = parsePayload(text);
  if (payload) return inputsFromPayload(payload);
  return urlsIn(text).map((url) => ({ kind: 'url', url }));
}

function imgSrcsIn(html: string): string[] {
  const out: string[] = [];
  const re = /<img\b[^>]*?\bsrc\s*=\s*(?:"([^"]*)"|'([^']*)')/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html))) {
    const src = (m[1] ?? m[2] ?? '').replace(/&amp;/g, '&');
    if (src && !src.startsWith('data:') && !out.includes(src)) out.push(src);
  }
  return out;
}

/** Turn whatever landed in a drop or paste into ingest inputs. Files win over links, links over text. */
export async function inputsFromDataTransfer(dt: DataTransfer): Promise<IngestInput[]> {
  const files = Array.from(dt.files ?? []);
  if (files.length) {
    const uri = dt.getData('text/uri-list').split('\n').map((s) => s.trim()).find((s) => s && !s.startsWith('#'));
    const inputs: IngestInput[] = [];
    for (const file of files) {
      const localPath = (file as File & { path?: string }).path;
      if (localPath) { inputs.push({ kind: 'path', path: localPath }); continue; }
      if (file.type && !file.type.startsWith('image/')) continue;
      const data = new Uint8Array(await file.arrayBuffer());
      inputs.push({ kind: 'bytes', data, mime: file.type || 'application/octet-stream', name: file.name, sourceUrl: uri });
    }
    if (inputs.length) return inputs;
  }
  const html = dt.getData('text/html');
  if (html) {
    const srcs = imgSrcsIn(html);
    if (srcs.length) return srcs.map((url) => ({ kind: 'url', url }));
  }
  const uris = dt.getData('text/uri-list').split('\n').map((s) => s.trim()).filter((s) => s && !s.startsWith('#'));
  if (uris.length) return uris.map((url) => ({ kind: 'url', url }));
  return inputsFromText(dt.getData('text/plain'));
}

/** True when a drag carries something Stash could add, as opposed to pins moving inside the app. */
export function isExternalDrag(dt: DataTransfer | null): boolean {
  if (!dt) return false;
  const types = Array.from(dt.types ?? []);
  if (types.includes('application/x-stash-pins')) return false;
  return types.includes('Files') || types.includes('text/uri-list') || types.includes('text/html') || types.includes('text/plain');
}
