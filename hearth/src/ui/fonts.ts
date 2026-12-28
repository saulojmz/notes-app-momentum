import { assetUrl, loadBytes } from '../core/assets';

const faces = [
  ['Goudy Bookletter 1911', '400', 'ui/goudy-bookletter-1911.woff2'],
  ['Alegreya Sans', '400', 'ui/alegreya-sans-400.woff2'],
  ['Alegreya Sans', '500', 'ui/alegreya-sans-500.woff2'],
] as const;

/** Loaded from bytes, not @font-face, so single-file builds and strict `font-src` policies still get them. */
export async function loadFonts(): Promise<void> {
  await Promise.all(faces.map(async ([family, weight, path]) => {
    let source: ArrayBuffer | string;
    try { source = await loadBytes(path); } catch { source = `url("${assetUrl(path)}")`; }
    try {
      const face = new FontFace(family, source, { weight, display: 'swap' });
      document.fonts.add(await face.load());
    } catch { /* the serif/sans fallbacks in app.css take over */ }
  }));
}
