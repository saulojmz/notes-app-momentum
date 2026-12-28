// usage: node build-packs.mjs <dir made by build-fonts.py + build-texts.mjs> <hyph-en-us.tex> <pdfjs-dist dir> <out dir>
// Pack = 'HPK1' u32 headerLength, JSON [name, offset, storedLength, deflated?1:0][], bodies.
import { readFileSync, writeFileSync, readdirSync, mkdirSync } from 'node:fs';
import { deflateRawSync } from 'node:zlib';
const [build, hyph, pdfjs, out] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
function pack(file, entries) {
  const head = [], bodies = []; let o = 0;
  for (const [name, data] of entries) {
    const z = deflateRawSync(data, { level: 9 }); const use = z.length < data.length * 0.97;
    const b = use ? z : data; head.push([name, o, b.length, use ? 1 : 0]); bodies.push(b); o += b.length;
  }
  const h = Buffer.from(JSON.stringify(head)), pre = Buffer.alloc(8); pre.write('HPK1'); pre.writeUInt32LE(h.length, 4);
  const all = Buffer.concat([pre, h, ...bodies]); writeFileSync(`${out}/${file}`, all); console.log(file, all.length); return all.length;
}
const dir = (d, f = () => true) => readdirSync(d).filter(f).sort().map(n => [n, readFileSync(`${d}/${n}`)]);
const tex = readFileSync(hyph, 'utf8');
const pats = /\\patterns\{([^}]*)\}/.exec(tex)[1].replace(/%.*/g, '').split(/\s+/).filter(Boolean).join(' ');
const exc = /\\hyphenation\{([^}]*)\}/.exec(tex)[1].split(/\s+/).filter(Boolean).join(' ');
const hyphen = 'Copyright (C) 1990, 2004, 2005 Gerard D.C. Kuiken. Copying and distribution of this file, with or without modification, are permitted in any medium without royalty provided the copyright notice and this notice are preserved.\n' + pats + '\n' + exc;
let t = pack('type.bin', [...dir(`${build}/fonts`), ['hyphen.txt', Buffer.from(hyphen)]]);
t += pack('pdf-fonts.bin', dir(`${build}/std`));
t += pack('pdf-wasm.bin', dir(`${pdfjs}/wasm`, n => n === 'openjpeg.wasm' || n === 'jbig2.wasm'));
// UTF-8/UTF-32 CMaps never occur in practice; UCS2 and JIS2004 ones are served by their UTF-16 supersets (see pdf/data.ts).
t += pack('pdf-cmaps.bin', dir(`${pdfjs}/cmaps`, n => n.endsWith('.bcmap') && !/UTF(8|32)-/.test(n) && !/^Uni(CNS|GB|KS|JIS)-UCS2-H|^UniJIS2004-UTF16-H/.test(n)));
for (const [n, d] of dir(`${build}/books`)) t += pack(`book-${n.replace('.json', '.bin')}`, [['book.json', d]]);
console.log('total', t);
