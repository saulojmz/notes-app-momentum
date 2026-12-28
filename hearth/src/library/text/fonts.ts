import { loadPack } from '../pack';
import { Hyphenator } from './hyphenate';

export const ROMAN = 0, ITALIC = 1, CAPS = 2, DISPLAY = 3;
export type Face = 0 | 1 | 2 | 3;
const FALLBACK = 'Georgia, "Times New Roman", serif';
const STACK = [`"Hearth Text", ${FALLBACK}`, `"Hearth Text Italic", ${FALLBACK}`, `"Hearth Small Caps", ${FALLBACK}`, `"Hearth Display", ${FALLBACK}`];
const FILES: Record<string, string> = {
  'Hearth Text': 'text', 'Hearth Text Italic': 'italic', 'Hearth Small Caps': 'smallcaps', 'Hearth Display': 'display',
  'Hearth Carol': 'carol', 'Hearth Holmes': 'holmes', 'Hearth Poe': 'poe', 'Hearth Pooh': 'pooh', 'Hearth Willows': 'willows',
};

export const font = (face: Face, px: number) => `${px}px ${STACK[face]}`;
export const named = (family: string, px: number) => `${px}px "${family}", "Hearth Display", ${FALLBACK}`;

export interface TypeKit { hyphenator: Hyphenator | null; }
let kit: Promise<TypeKit> | null = null;

/** Registers the bundled book faces from bytes (no @font-face URL, so no font-src needed). Never rejects: falls back to system serifs. */
export function loadType(): Promise<TypeKit> {
  return (kit ??= (async () => {
    try {
      const pack = await loadPack('type.bin');
      await Promise.all(Object.entries(FILES).map(async ([family, file]) => {
        const face = new FontFace(family, await pack.get(`${file}.woff2`));
        await face.load();
        document.fonts.add(face);
      }));
      return { hyphenator: new Hyphenator(await pack.text('hyphen.txt')) };
    } catch (e) {
      console.warn('[library] bundled type unavailable, using system serif', e);
      kit = null;
      return { hyphenator: null };
    }
  })());
}
