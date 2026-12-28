// Rasterises build/*.svg with Chromium and writes icon.icns, icon.ico and icon.png.
// The outputs are committed, so this only needs to run after the artwork changes: node tools/build/icons.mjs
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

let pw;
try { pw = createRequire(import.meta.url)('playwright'); } catch { pw = createRequire('/opt/')('playwright'); }

const dir = resolve(import.meta.dirname, '../../build');
const mac = readFileSync(join(dir, 'icon.svg'), 'utf8');
// macOS keeps a margin around the plate; Windows and Linux icons fill their box.
const full = mac.replace('viewBox="0 0 1024 1024"', 'viewBox="68 76 888 888"');
const small = readFileSync(join(dir, 'icon-small.svg'), 'utf8');
const smallMac = small.replace('viewBox="0 0 64 64"', 'viewBox="-5 -5 74 74"');

const browser = await pw.chromium.launch();
const page = await browser.newPage();
async function raster(svg, size) {
  const r = await page.evaluate(async ([svg, size]) => {
    const img = new Image();
    img.src = 'data:image/svg+xml;base64,' + btoa(unescape(encodeURIComponent(svg.replace('<svg ', `<svg width="${size}" height="${size}" `))));
    await img.decode();
    const c = Object.assign(document.createElement('canvas'), { width: size, height: size });
    const g = c.getContext('2d');
    g.drawImage(img, 0, 0, size, size);
    return { png: c.toDataURL('image/png').split(',')[1], rgba: size <= 48 ? [...g.getImageData(0, 0, size, size).data] : null };
  }, [svg, size]);
  return { size, png: Buffer.from(r.png, 'base64'), rgba: r.rgba };
}

const icns = [];
for (const [type, size] of [['ic11', 32], ['ic12', 64], ['ic07', 128], ['ic13', 256], ['ic08', 256], ['ic14', 512], ['ic09', 512], ['ic10', 1024]]) {
  const { png } = await raster(size <= 32 ? smallMac : mac, size);
  const head = Buffer.alloc(8);
  head.write(type, 0, 'latin1');
  head.writeUInt32BE(png.length + 8, 4);
  icns.push(head, png);
}
const body = Buffer.concat(icns);
const icnsHead = Buffer.alloc(8);
icnsHead.write('icns', 0, 'latin1');
icnsHead.writeUInt32BE(body.length + 8, 4);
writeFileSync(join(dir, 'icon.icns'), Buffer.concat([icnsHead, body]));

/** 32-bit BMP entry: older Windows surfaces only read PNG for the 256px size. */
function bmp({ size, rgba }) {
  const maskStride = Math.ceil(size / 32) * 4;
  const b = Buffer.alloc(40 + size * size * 4 + maskStride * size);
  b.writeUInt32LE(40, 0); b.writeInt32LE(size, 4); b.writeInt32LE(size * 2, 8);
  b.writeUInt16LE(1, 12); b.writeUInt16LE(32, 14); b.writeUInt32LE(size * size * 4, 20);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const s = ((size - 1 - y) * size + x) * 4, d = 40 + (y * size + x) * 4;
    b[d] = rgba[s + 2]; b[d + 1] = rgba[s + 1]; b[d + 2] = rgba[s]; b[d + 3] = rgba[s + 3];
  }
  return b;
}
const entries = [];
for (const size of [16, 20, 24, 32, 40, 48, 64, 128, 256]) {
  const r = await raster(size <= 40 ? small : full, size);
  entries.push({ size, data: size <= 48 ? bmp(r) : r.png });
}
const ico = Buffer.alloc(6 + entries.length * 16);
ico.writeUInt16LE(1, 2); ico.writeUInt16LE(entries.length, 4);
let offset = ico.length;
entries.forEach(({ size, data }, i) => {
  const o = 6 + i * 16;
  ico[o] = ico[o + 1] = size & 255;
  ico.writeUInt16LE(1, o + 4); ico.writeUInt16LE(32, o + 6);
  ico.writeUInt32LE(data.length, o + 8); ico.writeUInt32LE(offset, o + 12);
  offset += data.length;
});
writeFileSync(join(dir, 'icon.ico'), Buffer.concat([ico, ...entries.map(e => e.data)]));
writeFileSync(join(dir, 'icon.png'), (await raster(full, 512)).png);
await browser.close();
console.log('build/icon.icns, icon.ico, icon.png written');
