// node build-licenses.mjs <hyph-en-us.tex> <pdfjs-dist> <out.txt>
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
const [hyph, pdfjs, out] = process.argv.slice(2);
const read = (...p) => readFileSync(join(...p), 'utf8').replace(/\r/g, '').trim();
const ofl = read(pdfjs, 'standard_fonts/LICENSE_LIBERATION');
const part = (t, b) => `${'='.repeat(78)}\n${t}\n${'='.repeat(78)}\n\n${b}\n`;
writeFileSync(out, [
  part('Typefaces, SIL Open Font License 1.1 (subset and renamed "Hearth ...")', `EB Garamond: Copyright 2017 The EB Garamond Project Authors (https://github.com/octaviopardo/EBGaramond12)
IM FELL Double Pica: (c) 2007 Igino Marini (www.iginomarini.com), with Reserved Font Name IM FELL Double Pica Roman
Cinzel Decorative: Copyright (c) 2012 Natanael Gama, with Reserved Font Name 'Cinzel'
Federo: Copyright (c) 2011 Olexa M. Volochay, Cyreal.org
Grenze Gotisch: Copyright 2020 The Grenze Gotisch Project Authors (https://github.com/Omnibus-Type/Grenze-Gotisch)
Fondamento: Copyright (c) 2011 Brian J. Bonislawsky DBA Astigmatic (AOETI), with Reserved Font Name "Fondamento"
Elsie Swash Caps: Copyright (c) 2010-2012 Alejandro Inler, with Reserved Font Name 'Elsie'

Liberation Sans, and the licence text that applies to all of the above:

${ofl}`),
  part('Substitute fonts for PDFs (Foxit)', read(pdfjs, 'standard_fonts/LICENSE_FOXIT')),
  part('Character maps for PDFs (Adobe)', read(pdfjs, 'cmaps/LICENSE')),
  part('OpenJPEG', `${read(pdfjs, 'wasm/LICENSE_OPENJPEG')}\n\n${read(pdfjs, 'wasm/LICENSE_PDFJS_OPENJPEG')}`),
  part('JBIG2 decoder', `${read(pdfjs, 'wasm/LICENSE_PDFJS_JBIG2')}\n\n${read(pdfjs, 'wasm/LICENSE_JBIG2')}`),
  part('PDF.js (Mozilla), Apache License 2.0', read(pdfjs, 'LICENSE')),
  part('Hyphenation patterns for American English', readFileSync(hyph, 'utf8').split('\n').slice(0, 17).join('\n')),
].join('\n'));
