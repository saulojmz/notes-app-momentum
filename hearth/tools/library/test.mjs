// node tools/library/test.mjs [--real <some.pdf>] [--shots <dir>] [--only app,desktop,blocked,sandbox,nowasm,single]
// Builds the harness page both ways and drives it in Chromium: normal site, storage blocked, opaque-origin frame, no WebAssembly, file://.
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { extname, join, resolve } from 'node:path';
import { build } from 'vite';
import { singleFile } from '../build/single-plugin.mjs';
import { fill, pdf, text } from './pdfs.mjs';

let pw; try { pw = createRequire(import.meta.url)('playwright'); } catch { pw = createRequire('/opt/')('playwright'); }
const argv = process.argv.slice(2), opt = k => (argv.includes(k) ? argv[argv.indexOf(k) + 1] : null);
const real = opt('--real'), shots = opt('--shots'), only = opt('--only')?.split(',');
const root = resolve(import.meta.dirname, '../..');
const work = mkdtempSync(join(tmpdir(), 'hearth-lib-'));
if (shots) mkdirSync(shots, { recursive: true });

const JP2 = Buffer.from('AAAADGpQICANCocKAAAAFGZ0eXBqcDIgAAAAAGpwMiAAAAAtanAyaAAAABZpaGRyAAAAYAAAAEAAAwcHAAAAAAAPY29scgEAAAAAABAAAAGOanAyY/9P/1EALwAAAAAAQAAAAGAAAAAAAAAAAAAAAEAAAABgAAAAAAAAAAAAAwcBAQcBAQcBAf9SAAwAAAABAAUEBAAB/1wAE0BASEhQSEhQSEhQSEhQSEhQ/2QAJQABQ3JlYXRlZCBieSBPcGVuSlBFRyB2ZXJzaW9uIDIuNS40/5AACgAAAAABBwAB/5PPsBgClBMK+AnPsBwHQ0Cr30q3z7AcCntzokQQv8fYDAAB/laJEFKg+YGADL0voPmCgAxX9wq1x9gYABfYVd2ag1dljNQi36B8AgAsBOO/o+wIAAnGtW668cfMx9goACIaEKbHpC9BQFgSyT91+lbvm/9/oDhAZq40eaPsDgA6gxLpbd4TqonPif9issfYLgA2nkHbNVTzt55SL1UWjBeESYYtbspxP6AcIL+8KT+j7BMAjKQpXYfMLeI3AGD72gXZDwj/f8fYMgBfpsc//3WXhsAADCQe7z4SD77nCQfClYSDoAkA6d1ip6PsDADVRkqeoXTaDgDCQl//2Q==', 'base64');
const line = 'It was a quiet evening and the fire had burned low in the grate.';
const page = (n, o = {}) => ({ ops: text([`Page ${n}`, line, line], 11), ...o });
const F = {
  plain: pdf({ info: { Title: 'Microsoft Word - essay_final.docx', Author: 'Administrator' }, pages: [{ ops: text(['An Essay on Tea'], 20) }, ...[2, 3, 4, 5].map(n => page(n))], outline: [{ title: 'Opening', page: 0, kids: [{ title: 'A deeper part', page: 2 }] }, { title: 'Broken', page: null, kids: [{ title: 'Child of broken', page: 3 }] }, { title: 'By name', page: 'here' }], named: { here: 4 } }),
  colour: pdf({ info: { Title: 'THE BLUE BOOK', Author: 'Doe, Jane' }, pages: [{ ops: `${fill(0.1, 0.25, 0.6, 0, 0, 420, 630)} ${fill(0.95, 0.85, 0.3, 60, 400, 300, 40)}` }, page(2), page(3, { w: 630, h: 420 }), page(4, { w: 630, h: 420, rotate: 90, ops: text(['sideways', line], 14, 60, 300) }), page(5, { ops: fill(1, 0, 0, 0, 0, 420, 315) + ' ' + text(['rotated'], 11), rotate: 180 }), page(6), page(7)] }),
  jpx: pdf({ info: { Title: 'Scanned' }, jpx: JP2, pages: [{ ops: 'q 420 0 0 630 0 0 cm /I Do Q' }, { ops: 'q 420 0 0 630 0 0 cm /I Do Q' }] }),
  long: pdf({ info: { Title: 'Long' }, pages: Array.from({ length: 1000 }, (_, i) => page(i + 1)) }),
  locked: pdf({ pages: [page(1)], encrypt: true }),
  empty: pdf({ pages: [] }),
  corrupt: Buffer.from('%PDF-1.7\n' + 'garbage '.repeat(400)),
};
F.cut = F.plain.subarray(0, Math.floor(F.plain.length * 0.7));

let failed = 0, passed = 0;
const ok = (c, what, extra = '') => { c ? passed++ : failed++; console.log(`${c ? '  ok  ' : ' FAIL '} ${what}${extra !== '' ? `  (${extra})` : ''}`); };
const want = n => !only || only.includes(n);

// The page is built as if it sat next to index.html, so that assets/ resolves the way it does for the app.
const PAGE = join(root, 'library-test.html');
const testPage = { name: 'test-page', enforce: 'pre', resolveId: id => (id === PAGE ? id : null), load: id => (id === PAGE ? readFileSync(join(root, 'dev/library.html'), 'utf8').replace(/<base[^>]*>/, '').replace('src="dev/', 'src="./dev/') : null) };

async function make(single) {
  const outDir = join(work, single ? 'single' : 'site');
  await build({
    root, base: './', configFile: false, logLevel: 'error', cacheDir: join(work, 'cache'), mode: single ? 'single' : 'production',
    build: { target: 'es2022', outDir, emptyOutDir: true, assetsDir: 'app', assetsInlineLimit: single ? 1e9 : 0, copyPublicDir: !single, modulePreload: { polyfill: false }, chunkSizeWarningLimit: 9000, rollupOptions: { input: PAGE, output: { assetFileNames: a => `app/[name]-[hash]${a.names[0]?.endsWith('.mjs') ? '.js' : '[extname]'}`, ...(single ? { inlineDynamicImports: true } : {}) } } },
    worker: { format: single ? 'iife' : 'es' }, plugins: [testPage, ...(single ? [singleFile()] : [])],
  });
  return outDir;
}

const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json' };
function serve(dir, headers) {
  const s = createServer((q, r) => {
    const p = decodeURIComponent(new URL(q.url, 'http://x').pathname);
    if (p === '/frame.html') { r.writeHead(200, { 'content-type': 'text/html' }); r.end('<iframe sandbox="allow-scripts" style="width:1200px;height:800px" src="library-test.html?view=test"></iframe>'); return; }
    const f = join(dir, p);
    if (!existsSync(f)) { r.writeHead(404); r.end(); return; }
    r.writeHead(200, { 'content-type': MIME[extname(f)] ?? 'application/octet-stream', 'access-control-allow-origin': '*', ...headers }); r.end(readFileSync(f));
  });
  return new Promise(done => s.listen(0, '127.0.0.1', () => done({ url: `http://127.0.0.1:${s.address().port}`, close: () => s.close() })));
}
const CSP = wasm => ({ 'content-security-policy': `default-src 'none'; script-src 'self' ${wasm ? "'wasm-unsafe-eval'" : ''} http://127.0.0.1:*; worker-src 'self' blob:; connect-src 'self' data: blob: http://127.0.0.1:*; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; font-src 'self' data: blob:; base-uri *` });

const browser = await pw.chromium.launch();
async function open(url, { init, frame } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1500, height: 900 } });
  if (init) await ctx.addInitScript(init);
  const p = await ctx.newPage(), log = [];
  p.on('console', m => { if (['error', 'warning'].includes(m.type())) log.push(m.text().slice(0, 300)); });
  p.on('pageerror', e => log.push(`pageerror ${e.message}`));
  await p.goto(url);
  const f = frame ? p.frames().find(x => x !== p.mainFrame()) : p.mainFrame();
  await f.waitForFunction(() => window.__ready === true && window.T, null, { timeout: 90000 });
  return { ctx, p, f, log, close: () => ctx.close() };
}
const put = (f, name, buf) => f.evaluate(async ([n, b]) => {
  const bytes = Uint8Array.from(atob(b), c => c.charCodeAt(0)), stages = [];
  try { const r = await T.lib.importFile(new File([bytes], n), p => stages.push(p.stage)); const { cover, ...rest } = r; return { ...rest, coverBytes: cover.size, coverType: cover.type, stages: [...new Set(stages)] }; }
  catch (e) { return { error: e.message, name: e.name }; }
}, [name, buf.toString('base64')]);
const px = (f, id, n, h = 600) => f.evaluate(async ([id, n, h]) => {
  const s = await T.lib.open(id), b = await s.renderPage(n, h), d = await T.hash(b), r = { w: b.width, h: b.height, d };
  b.close(); s.dispose(); return r;
}, [id, n, h]);
const at = (r, x, y) => { const i = (Math.floor(y * 96) * 64 + Math.floor(x * 64)) * 4; return r.d.slice(i, i + 3); };
const near = (a, b, t = 14) => a.every((v, i) => Math.abs(v - b[i]) <= t);
const shot = async (s, name) => { if (shots) await s.p.screenshot({ path: join(shots, name + '.png'), fullPage: true }); };

const workers = async s => { await s.f.evaluate(async () => { window.held = await T.lib.open(T.lib.list().find(b => b.kind === 'pdf').id); }); const n = s.p.workers().length; ok(n > 0, 'PDF work runs in a worker', s.p.workers().map(x => x.url().slice(0, 24)).join()); await s.f.evaluate(() => window.held.dispose()); };

/** The part every environment has to manage. */
async function basics(s, persistent) {
  const { f } = s;
  ok((await f.evaluate(() => T.lib.persistent)) === persistent, `persistent is ${persistent}`);
  ok((await f.evaluate(() => T.lib.list().length)) === 5, 'five starter books');
  const c = await put(f, 'blue.pdf', F.colour);
  ok(!c.error && c.pageCount === 7, 'imports a PDF', c.error ?? '');
  if (c.error) return;
  ok(near(at(await px(f, c.id, 0), 0.5, 0.8), [26, 64, 153]), 'draws its cover');
  const j = await put(f, 'scan.pdf', F.jpx);
  const jp = await px(f, j.id, 1);
  ok(near(at(jp, 0.25, 0.25), [200, 64, 180], 24) && near(at(jp, 0.75, 0.75), [30, 112, 20], 24), 'decodes a JPEG 2000 page', at(jp, 0.25, 0.25).join());
  const t = await px(f, 'starter-carol', 9);
  ok(t.d.some((v, i) => i % 4 === 0 && v < 200), 'typesets a starter page');
}

async function app(site) {
  console.log('\nsite');
  const s = await open(`${site.url}/library-test.html?view=test`), { f } = s;
  await basics(s, true);
  await workers(s);
  console.log(`       first start ${Math.round(await f.evaluate(() => T.initMs))} ms`);
  const pages = await f.evaluate(async () => { const o = {}; for (const b of T.lib.list().filter(b => b.starter)) { const n = b.pageCount, x = await T.lib.open(b.id); o[b.id] = [n, x.pageCount, (await x.toc()).length]; x.dispose(); } return o; });
  ok(Object.values(pages).every(([a, b, t]) => a === b && t > 3), 'starter page counts match the table', JSON.stringify(pages));

  const e = await put(f, 'essay_final_v2.pdf', F.plain);
  ok(e.pageCount === 6 && e.title === 'Essay Final', 'text-only first page gets a made-up cover', `${e.title} / ${e.author} / ${e.accent}`);
  ok(e.author === '' && e.stages.join() === 'reading,cover,saving,done', 'junk author dropped, progress in order', e.stages.join());
  const e0 = await px(f, e.id, 0), e1 = await px(f, e.id, 1);
  ok(!near(at(e0, 0.02, 0.5), [255, 255, 255], 60) && near(at(e1, 0.5, 0.6), [255, 255, 255]), 'cover is page 0, file starts at page 1');
  const tx = await f.evaluate(async id => { const x = await T.lib.open(id); const r = { toc: await x.toc(), t: [await x.pageText(0), await x.pageText(1), await x.pageText(3)] }; x.dispose(); return r; }, e.id);
  ok(JSON.stringify(tx.toc) === JSON.stringify([{ title: 'Opening', page: 1, depth: 0 }, { title: 'A deeper part', page: 3, depth: 1 }, { title: 'Child of broken', page: 4, depth: 0 }, { title: 'By name', page: 5, depth: 0 }]), 'outline maps past the made-up cover', JSON.stringify(tx.toc.map(t => t.page)));
  ok(tx.t[0] === '' && tx.t[1] === 'An Essay on Tea' && tx.t[2].startsWith('Page 3'), 'page text lines up');
  const again = await put(f, 'copy of it.pdf', F.plain);
  ok(again.id === e.id && (await f.evaluate(() => T.lib.list().length)) === 8, 'same file twice is one book');

  const c = await f.evaluate(() => { const { cover, ...r } = T.lib.list().find(b => b.title === 'The Blue Book'); return r; });
  ok(c.author === 'Jane Doe', 'names recased and unflipped', `${c.title} / ${c.author} / ${c.accent} / ${c.ink}`);
  const land = await px(f, c.id, 2), rot = await px(f, c.id, 3), up = await px(f, c.id, 4);
  ok(land.w === 400 && land.h === 600, 'odd-sized page keeps the book format', `${land.w}x${land.h}`);
  ok(rot.w === 400 && rot.d.some((v, i) => i % 4 === 0 && v < 200), 'rotated page');
  ok(near(at(up, 0.5, 0.2), [255, 0, 0]) && near(at(up, 0.5, 0.8), [255, 255, 255]), 'upside-down page is turned');
  const big = await f.evaluate(async id => { const x = await T.lib.open(id), b = await x.renderPage(1, 9000); const r = [b.width, b.height]; b.close(); x.dispose(); return r; }, c.id);
  ok(big[1] === 4096, 'height is capped at 4096', big.join('x'));

  const ab = await f.evaluate(async id => {
    const x = await T.lib.open(id), done = [], cs = Array.from({ length: 12 }, () => new AbortController());
    const ps = cs.map((a, i) => x.renderPage(i + 1, 1400, a.signal).then(b => { b.close(); done.push(i); return 'done'; }, e => e.name));
    cs.slice(1, 11).forEach(a => a.abort());
    const first = await Promise.all(ps);
    const pre = new AbortController(); pre.abort();
    const already = await T.err(x.renderPage(1, 500, pre.signal));
    const order = [], old = Array.from({ length: 40 }, (_, i) => 100 + i).map(n => x.renderPage(n, 900).then(b => { b.close(); order.push(n); }));
    await new Promise(r => setTimeout(r, 30));
    await Promise.all([...old, ...[40, 41].map(n => x.renderPage(n, 900).then(b => { b.close(); order.push(n); }))]);
    const late = x.renderPage(50, 2000).then(() => 'done', e => e.name); x.dispose();
    return { first, already, order, late: await late };
  }, (await put(f, 'long.pdf', F.long)).id);
  ok(ab.first[0] === 'done' && ab.first[11] === 'done' && ab.first.slice(1, 11).every(x => x === 'AbortError'), 'aborted pages reject with AbortError', ab.first.join());
  ok(ab.already?.name === 'AbortError' && ab.late === 'AbortError', 'aborted before start, disposed mid-render');
  ok(Math.max(ab.order.indexOf(40), ab.order.indexOf(41)) < 38, 'newer request overtakes older ones', ab.order.indexOf(40));

  const errs = {};
  for (const [n, b] of [['locked', F.locked], ['empty', F.empty], ['corrupt', F.corrupt], ['zero', Buffer.alloc(0)]]) errs[n] = await put(f, n + '.pdf', b);
  errs.png = await put(f, 'photo.png', Buffer.from('\x89PNG....', 'latin1')); errs.fake = await put(f, 'fake.pdf', Buffer.from('<html>login</html>')); errs.bin = await put(f, 'x.txt', Buffer.from([1, 0, 2, 0, 3]));
  for (const [k, v] of Object.entries(errs)) ok(v.name === 'ImportError', `${k}: friendly error`, v.error ?? 'imported!');
  const cut = await put(f, 'cut.pdf', F.cut);
  ok(cut.error ? cut.name === 'ImportError' : cut.pageCount > 0, 'truncated file is repaired or refused', cut.error ?? `${cut.pageCount} pages`);

  const md = await put(f, 'My_Notes.md', Buffer.from(`# Evening Notes\n\n## One\n\n${(line + ' ').repeat(30)}\n\n## Two\n\n${(line + ' \u201cHello,\u201d they said. ').repeat(40)}`));
  ok(md.kind === 'text' && md.title === 'Evening Notes' && md.pageCount > 5, 'markdown becomes a typeset book', `${md.title}, ${md.pageCount} pages`);
  const latin = await put(f, 'Caf\u00e9 by Ann Example.txt', Buffer.from('Un caf\xe9 au lait.\n\n' + line, 'latin1'));
  ok(latin.author === 'Ann Example' && /caf\u00e9/.test(await f.evaluate(async id => { const x = await T.lib.open(id); let s = ''; for (let i = 0; i < x.pageCount; i++) s += await x.pageText(i); x.dispose(); return s; }, latin.id)), 'Latin-1 text file', `${latin.title} / ${latin.author}`);

  await f.evaluate(() => T.shelf()); await s.p.waitForTimeout(400); await shot(s, 'shelf');
  await f.evaluate(async ids => {
    await T.lib.update(ids[0], { bookmarks: [4, 2, 2], lastOpenedAt: 5 });
    await T.lib.update(ids[1], { title: 'Renamed' });
    await T.lib.remove('starter-poe');
    void T.lib.update(ids[0], { lastPage: 3 });
  }, [e.id, md.id]);
  await s.p.reload();                                  // no pause: the last page turn must still be there
  await f.waitForFunction(() => window.__ready && window.T);
  const back = await f.evaluate(() => T.lib.list().map(({ cover, ...r }) => ({ ...r, size: cover.size })));
  const e2 = back.find(b => b.id === e.id);
  ok(e2?.lastPage === 3 && e2.bookmarks.join() === '2,4' && e2.lastOpenedAt === 5, 'last page and bookmarks survive a sudden reload', JSON.stringify([e2?.lastPage, e2?.bookmarks]));
  ok(back.find(b => b.id === md.id)?.title === 'Renamed' && back.every(b => b.size > 1000), 'renamed book and covers survive');
  ok(!back.some(b => b.id === 'starter-poe') && back.filter(b => b.starter).length === 4, 'removed starter stays away');
  ok(near(at(await px(f, e.id, 0), 0.02, 0.5), at(e0, 0.02, 0.5)), 'reopens from storage');

  const leak = await f.evaluate(async id => { const x = await T.lib.open(id), t = performance.now(); for (let i = 1; i < 1000; i += 4) (await x.renderPage(i, 500)).close(); const ms = performance.now() - t; const n = (await Promise.all(Array.from({ length: 1000 }, (_, i) => x.pageText(i)))).filter(Boolean).length; x.dispose(); return [Math.round(ms / 250), n, Math.round(performance.memory.usedJSHeapSize / 1e6)]; }, back.find(b => b.title === 'Long').id);
  ok(leak[1] >= 999 && leak[2] < 200, '250 pages of a 1000-page book', `${leak[0]} ms a page, heap ${leak[2]} MB`);
  if (s.log.length) console.log('       console:', [...new Set(s.log)].slice(0, 8));

  if (real) {
    await s.p.setInputFiles('#pick', real);
    await f.waitForFunction(() => T.picked.length);
    const r = await f.evaluate(async () => { const t = performance.now(), { cover, ...x } = await T.lib.importFile(T.picked[0]); const ms = Math.round(performance.now() - t); const o = await T.lib.open(x.id); const toc = await o.toc(); let words = 0; const t2 = performance.now(); for (let i = 0; i < o.pageCount; i++) words += (await o.pageText(i)).split(' ').length; o.dispose(); return { ...x, ms, toc: toc.length, tocOk: toc.every((e, i) => e.page < x.pageCount), words, textMs: Math.round(performance.now() - t2) }; });
    ok(r.pageCount > 0 && r.words > 100, 'real book', JSON.stringify(r));
    await f.evaluate(() => T.shelf()); await s.p.waitForTimeout(500); await shot(s, 'shelf-real');
    const n = r.pageCount, picks = [0, 1, 2, 5, 9, Math.floor(n / 4), Math.floor(n / 2), Math.floor(n * 0.7), n - 2, n - 1];
    console.log('       ms a page at 800 px:', (await f.evaluate(([id, p]) => T.show(id, p, 800), [r.id, picks])).join(' ')); await shot(s, 'pages-real');
    console.log('       ms a page at 2048 px:', (await f.evaluate(([id, p]) => T.show(id, p, 2048), [r.id, picks])).join(' '));
    const jank = await f.evaluate(async id => { const o = await T.lib.open(id); let worst = 0, last = performance.now(), on = true; const c = new MessageChannel(); c.port1.onmessage = () => { const t = performance.now(); worst = Math.max(worst, t - last); last = t; if (on) c.port2.postMessage(0); }; c.port2.postMessage(0); const long = []; new PerformanceObserver(l => l.getEntries().forEach(e => long.push(Math.round(e.duration)))).observe({ type: 'longtask' }); for (let i = 60; i < 80; i++) (await o.renderPage(i, 1600)).close(); on = false; o.dispose(); return [Math.round(worst), long.length, long.sort((a, b) => b - a).slice(0, 5)]; }, r.id);
    console.log('       longest main-thread block over 20 pages at 1600 px:', jank[0], 'ms; long tasks', jank[1], jank[2].join());
  }
  await s.close();
}

try {
  let site = null;
  if (!only || only.some(o => o !== 'single')) { const dir = await make(false); site = { dir }; }
  if (want('app')) { const w = await serve(site.dir, CSP(true)); await app(w); w.close(); }
  if (want('blocked')) {
    console.log('\nstorage blocked');
    const w = await serve(site.dir, CSP(true));
    const s = await open(`${w.url}/library-test.html?view=test`, { init: () => { for (const k of ['indexedDB', 'localStorage']) Object.defineProperty(window, k, { get() { throw new DOMException('denied', 'SecurityError'); } }); Object.defineProperty(crypto, 'subtle', { value: undefined }); } });
    await basics(s, false); await s.close(); w.close();
  }
  if (want('desktop')) {
    console.log('\nbooks bundled with the desktop app');
    const w = await serve(site.dir, CSP(true));
    const s = await open(`${w.url}/library-test.html?view=test`, { init: `(() => { const b = k => Uint8Array.from(atob(k), c => c.charCodeAt(0)); let n = +(sessionStorage.n ?? 0); window.hearthDesktop = { starterBooks: async () => { sessionStorage.n = ++n; return [{ name: 'blue.pdf', bytes: b('${F.colour.toString('base64')}') }, { name: 'bad.pdf', bytes: b('${F.corrupt.toString('base64')}') }, { name: 'essay.pdf', bytes: b('${F.plain.toString('base64')}') }]; } }; })()` });
    const state = () => s.f.evaluate(() => [T.lib.list().filter(b => b.kind === 'pdf').map(b => `${b.title}:${b.starter}`).join(), T.lib.list().length, sessionStorage.n].join('|'));
    const first = await state(); ok(first === 'The Blue Book:true,Essay Final:true|7|1', 'join the shelf on first start; a bad one is skipped', first);
    await s.f.evaluate(() => T.lib.remove(T.lib.list().find(b => b.title === 'The Blue Book').id)); await s.p.reload(); await s.f.waitForFunction(() => window.__ready && window.T);
    const second = await state(); ok(second === 'Essay Final:true|6|1', 'are not asked for again, and stay removed', second);
    const twin = await s.f.evaluate(async b => { const f = () => new File([Uint8Array.from(atob(b), c => c.charCodeAt(0))], 'x.pdf'); const [p, q] = await Promise.all([T.lib.importFile(f()), T.lib.importFile(f())]); return [p.id === q.id, T.lib.list().length].join(); }, F.jpx.toString('base64'));
    ok(twin === 'true,7', 'the same file dropped twice at once is one book', twin);
    await s.close(); w.close();
  }
  if (want('sandbox')) {
    console.log('\nopaque-origin frame');
    const w = await serve(site.dir, CSP(true)); const s = await open(`${w.url}/frame.html`, { frame: true });
    await basics(s, false); await workers(s); if (s.log.length) console.log('       console:', [...new Set(s.log)].slice(0, 6)); await s.close(); w.close();
  }
  if (want('nowasm')) {
    console.log('\nno WebAssembly');
    const w = await serve(site.dir, CSP(false)); const s = await open(`${w.url}/library-test.html?view=test`);
    await basics(s, true); if (s.log.length) console.log('       console:', [...new Set(s.log)].slice(0, 6)); await s.close(); w.close();
  }
  if (want('single')) {
    console.log('\nsingle file on file://');
    const file = join(await make(true), 'Hearth.html'); const s = await open(`file://${file}?view=test`);
    await basics(s, true); await workers(s); if (s.log.length) console.log('       console:', [...new Set(s.log)].slice(0, 6)); await s.close();
  }
} finally { await browser.close(); rmSync(work, { recursive: true, force: true }); }
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
