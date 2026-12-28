import { loadBytes } from '../core/assets';

/** Reader for the small container written by tools/library/build-packs.mjs. */
export class Pack {
  private index = new Map<string, [offset: number, length: number, deflated: number]>();
  private base: number;
  constructor(private bytes: Uint8Array<ArrayBuffer>) {
    if (bytes[0] !== 72 || bytes[1] !== 80 || bytes[2] !== 75) throw new Error('Not a pack file');
    const n = new DataView(bytes.buffer, bytes.byteOffset).getUint32(4, true);
    for (const [name, o, l, z] of JSON.parse(new TextDecoder().decode(bytes.subarray(8, 8 + n)))) this.index.set(name, [o, l, z]);
    this.base = 8 + n;
  }
  has(name: string) { return this.index.has(name); }
  async get(name: string): Promise<Uint8Array<ArrayBuffer>> {
    const e = this.index.get(name);
    if (!e) throw new Error(`Missing in pack: ${name}`);
    const raw = this.bytes.slice(this.base + e[0], this.base + e[0] + e[1]);
    if (!e[2]) return raw;
    const out = new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw')));
    return new Uint8Array(await out.arrayBuffer());
  }
  async text(name: string) { return new TextDecoder().decode(await this.get(name)); }
}

const packs = new Map<string, Promise<Pack>>();

/** Loads `assets/library/<file>` once. A failed load is forgotten so it can be retried. */
export function loadPack(file: string, keep = true): Promise<Pack> {
  let p = packs.get(file);
  if (!p) {
    p = loadBytes(`library/${file}`).then(b => new Pack(new Uint8Array(b)));
    if (keep) packs.set(file, p);
    p.catch(() => packs.delete(file));
  }
  return p;
}
