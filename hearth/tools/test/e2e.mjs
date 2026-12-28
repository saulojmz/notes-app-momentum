// npm run test:e2e [-- --url http://…/]   Fast smoke test over the starter books, with real mouse, keyboard and touch input.
// Builds into a temporary folder and serves it unless --url points at a running copy. Drawing is stubbed and app time is stepped,
// so it takes well under a minute even without a GPU. It checks behaviour, not looks: use tools/shot.mjs for pictures.
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { extname, join, normalize, resolve } from 'node:path';

let pw; try { pw = createRequire(import.meta.url)('playwright'); } catch { pw = createRequire('/opt/')('playwright'); }
const root = resolve(import.meta.dirname, '../..'), at = process.argv.indexOf('--url');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.wasm': 'application/wasm', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.png': 'image/png', '.woff2': 'font/woff2' };

let url = at > 0 ? process.argv[at + 1] : '', out = '', server = null;
if (!url) {
  out = await mkdtemp(join(tmpdir(), 'hearth-e2e-'));
  const { build } = await import('vite');
  await build({ root, logLevel: 'error', build: { outDir: out, emptyOutDir: true } });
  server = createServer(async (req, res) => {
    const file = join(out, normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/\/$/, '/index.html'));
    try { const body = await readFile(file); res.writeHead(200, { 'content-type': MIME[extname(file)] ?? 'application/octet-stream' }).end(body); } catch { res.writeHead(404).end(); }
  }).listen(0, '127.0.0.1');
  await new Promise(r => server.once('listening', r));
  url = `http://127.0.0.1:${server.address().port}/`;
}

let failed = 0, passed = 0;
async function run(name, context, test) {
  const browser = await pw.chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const p = await (await browser.newContext(context)).newPage();
  const check = (good, what, got) => { if (good) passed++; else { failed++; console.error(`FAIL ${name}: ${what}`, got === undefined ? '' : JSON.stringify(got)); } };
  const seen = new Set();
  p.on('pageerror', e => check(false, 'uncaught error', e.stack?.slice(0, 500)));
  p.on('console', m => { const t = m.text(); if (/GL_INVALID|THREE\.WebGLProgram|Shader Error/.test(t) && !seen.has(t)) { seen.add(t); check(false, 'graphics error', t.slice(0, 300)); } });
  const h = {
    p, check,
    async ready() {
      await p.waitForFunction(() => window.__ready === true, null, { timeout: 120000 });
      await p.evaluate(() => { __hearth.pipeline.render = () => {}; });
      await p.keyboard.press('Enter'); await h.pass(4.5);
    },
    /** Lets `s` seconds go by in the app, and long enough in the real world for its double-click guard. */
    async pass(s) { await p.evaluate(async s => { for (let i = 0; i < s * 30; i++) { __hearth.step(1 / 30); if (i % 8 === 0) await new Promise(r => setTimeout(r)); } }, s); },
    rest: () => p.waitForTimeout(400),
    view: () => p.evaluate(() => __hearth.view),
    phase: () => p.evaluate(() => __hearth.reader.state.phase),
    async pages(l, r, what) { const s = await p.evaluate(() => [__hearth.reader.state.left, __hearth.reader.state.right]); check(s[0] === l && s[1] === r, what, s); },
    ids: () => p.evaluate(() => __hearth.library.list().map(b => b.id)),
    out: () => p.evaluate(() => __hearth.shelf.inspect().filter(b => b.scale < 0.9).map(b => b.id)),
    world: (x, y, z) => p.evaluate(([x, y, z]) => { const v = __hearth.ctx.camera.position.clone().set(x, y, z).project(__hearth.ctx.camera); return [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight]; }, [x, y, z]),
    async book(id) { return h.world(...await p.evaluate(id => __hearth.shelf.inspect().find(b => b.id === id).position, id)); },
    async reading() { await p.waitForFunction(() => __hearth.view === 'reading', null, { timeout: 20000 }); await h.pass(3); },
    async key(k, s = 1.6) { await p.keyboard.press(k); await h.pass(s); },
  };
  try { await p.goto(url); await h.ready(); await test(h); } catch (e) { check(false, 'stopped', e.stack); } finally { await browser.close(); }
}

const CASE = [1.3, 1.7, 0.35];

async function desktop(h) {
  const { p, check } = h;
  await p.mouse.click(...await h.world(-0.75, 0.4, 0.2)); check(await h.view() === 'home', 'clicking the fire stays at home');
  await p.mouse.dblclick(...await h.world(...CASE)); await h.pass(2.2); await h.rest(); check(await h.view() === 'shelf', 'bookcase opens the shelf, and a double-click opens nothing more');
  const ids = await h.ids(); check(ids.length === 5, 'five starters', ids);
  for (const id of ids) {
    await p.mouse.move(...await h.book(id)); await h.pass(0.5);
    const l = await p.evaluate(() => { const r = document.querySelector('.label.is-on')?.getBoundingClientRect(); return { active: __hearth.shelf.active, inside: !!r && r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight }; });
    check(l.active === id && l.inside, `label for ${id}`, l);
  }
  await p.mouse.click(...await h.book(ids[0])); await h.reading(); await h.pages(null, 1, 'opens on page 1');
  check((await h.out()).join() === ids[0], 'shelf copy is out');
  const { width: w, height: H } = p.viewportSize(), y = H / 2;
  await p.mouse.click(w * 0.68, y); await h.pass(1.6); await h.pages(2, 3, 'click right page');
  await p.mouse.click(w * 0.32, y); await h.pass(1.6); await h.pages(null, 1, 'click left page');
  const drag = async (a, b) => { await p.mouse.move(w * a, y); await p.mouse.down(); for (let i = 1; i <= 10; i++) { await p.mouse.move(w * (a + (b - a) * i / 10), y); await h.pass(0.05); } await p.mouse.up(); await h.pass(1.4); };
  await drag(0.8, 0.3); await h.pages(2, 3, 'drag turns'); await drag(0.8, 0.77); await h.pages(2, 3, 'short drag falls back');
  await drag(0.4, 0.2); await h.pages(4, 5, 'swipe outward on the left page goes on');
  await h.key('ArrowRight'); await h.pages(6, 7, 'arrow right');
  // Scroll zooms at the cursor, the bare cursor moves the enlarged page, scrolling right out gives page turning back.
  const look = () => p.evaluate(() => { const R = __hearth.reader, b = R.debug.stats(); return { zoom: R.state.zoom, y: b.panY, x: b.panX, my: b.limitY, mx: b.limitX }; });
  const near = (a, b) => Math.abs(a - b) < 1e-3;
  await h.rest(); await p.mouse.move(w * 0.4, y); for (let i = 0; i < 3; i++) await p.mouse.wheel(0, -120); await h.pass(1);
  const z = await look(); check(z.zoom > 1.6 && z.zoom < 2.2 && z.x > 0, 'scroll up zooms in on the page under the cursor', z);
  await p.mouse.move(w * 0.45, H * 0.95, { steps: 12 }); await h.pass(0.8); const foot = await look();
  check(foot.y > z.y && near(foot.y, foot.my), 'cursor down reaches the foot of the page', foot);
  await p.mouse.move(w * 0.4, H * 0.05, { steps: 12 }); await h.pass(0.8); const head = await look(); check(near(head.y, -head.my), 'cursor up reaches the head', head);
  check(near(foot.x, z.x) && near(head.x, z.x), 'reading down never slides the lines sideways', [z.x, foot.x, head.x]);
  await p.mouse.move(w * 0.9, y, { steps: 12 }); await h.pass(0.8); const right = await look(); check(near(right.x, -z.x), 'cursor to the far side shows the other page', right);
  await p.mouse.move(w * 0.1, y, { steps: 12 }); await h.pass(0.8); check(near((await look()).x, z.x), 'and back');
  for (let i = 0; i < 3; i++) await p.mouse.wheel(0, -120); await h.pass(1); await p.mouse.move(w * 0.96, y, { steps: 12 }); await h.pass(0.8);
  const close = await look(); check(near(close.x, -close.mx), 'very close, the cursor reaches the outer edge', close);
  await p.mouse.move(w * 0.5, y, { steps: 6 }); await p.waitForTimeout(100);
  await h.pages(6, 7, 'looking around never turns a page');
  for (let i = 0; i < 12; i++) await p.mouse.wheel(0, 120); await h.pass(1.2);
  check((await look()).zoom === 1, 'scroll down zooms right out'); await h.pages(6, 7, 'zooming out never turns a page');
  await p.mouse.click(w * 0.68, y); await h.pass(1.6); await h.pages(8, 9, 'click turns after zooming out');
  await h.key('ArrowLeft'); await h.pages(6, 7, 'back again');
  await h.key('ArrowLeft'); await h.pages(4, 5, 'arrow left'); await h.key('Space'); await h.pages(6, 7, 'space');
  const shown = () => p.evaluate(() => [getComputedStyle(document.querySelector('.reading')).opacity > 0.9, getComputedStyle(document.querySelector('.controls-toggle')).opacity > 0.5]).then(String);
  const eye = p.locator('.controls-toggle');
  await p.mouse.move(w * 0.5, y); await p.mouse.move(w * 0.52, y); await p.waitForTimeout(400); check(await shown() === 'true,true', 'moving the mouse shows the controls', await shown());
  await eye.click(); await p.waitForTimeout(900); check(await shown() === 'false,true', 'one click hides everything but the toggle', await shown());
  await p.mouse.move(w * 0.5, H * 0.96, { steps: 5 }); await p.waitForTimeout(400); check(await shown() === 'false,true', 'moving the mouse no longer brings them back', await shown());
  await h.key('ArrowRight'); await h.pages(8, 9, 'pages still turn with the controls hidden'); await h.key('ArrowLeft'); await h.pages(6, 7, 'both ways');
  await eye.click(); await p.waitForTimeout(400); check(await shown() === 'true,true', 'a second click shows them', await shown());
  await h.key('h'); await p.waitForTimeout(900); check(await shown() === 'false,true', 'H hides'); await h.key('h'); await p.waitForTimeout(400); check(await shown() === 'true,true', 'H shows');
  await h.key('End', 3); await h.pages(136, null, 'End'); await h.key('Home', 3); await h.pages(null, 1, 'Home');
  await h.key('+', 0.6); check(await p.evaluate(() => __hearth.reader.state.zoom) > 1.2, 'zoom in'); await h.key('0', 0.6); check(await p.evaluate(() => __hearth.reader.state.zoom) === 1, 'zoom reset');
  await h.key('t', 0.5); await p.waitForTimeout(300); await p.locator('.toc-line', { hasText: 'Stave Two' }).click(); await h.pass(3); await h.pages(38, 39, 'contents');
  await p.keyboard.press('Control+f'); await p.waitForTimeout(300); await p.keyboard.type('Fezziwig'); await p.waitForSelector('.hit');
  await p.keyboard.press('Enter'); await h.pass(3); await h.pages(52, 53, 'first search result');
  await h.key('Escape', 0.4); check(await h.phase() === 'reading', 'Escape closes only the drawer');
  await h.key('Escape', 0.6); await h.rest(); check(await h.view() === 'shelf' && await h.phase() !== 'closed', 'closing');
  await p.mouse.click(...await h.book(ids[1])); await h.pass(2.5); await h.reading(); check((await h.out()).join() === ids[1], 'a book picked during the flight home opens next', await h.out());
  await h.rest(); await p.mouse.click(8, y); await h.pass(3); await p.waitForTimeout(50); check(await h.phase() === 'closed' && !(await h.out()).length, 'clicking outside puts it back');
  await h.rest(); await p.mouse.click(...await h.book(ids[0])); await p.waitForFunction(() => __hearth.view === 'reading'); await h.pass(0.5); await h.key('Escape', 3); await p.waitForTimeout(50);
  check(await h.phase() === 'closed' && await h.view() === 'shelf' && !(await h.out()).length, 'Escape while it is still flying in');
  await p.setInputFiles('input[type=file]', [{ name: 'nonsense.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 nope') }, { name: 'note.md', mimeType: 'text/markdown', buffer: Buffer.from('# A note\n\nHello.') }]);
  await p.waitForFunction(() => __hearth.library.list().length === 6, null, { timeout: 20000 }); check(await p.locator('.toast-error').count() === 1, 'damaged PDF is reported, the next file still arrives');
  await p.reload(); await h.ready();
  check((await p.locator('.continue').getAttribute('aria-label')).includes('page 53') && await p.locator('.continue').textContent() === 'A Christmas Carol', 'the place survives a reload');
  for (const id of await h.ids()) await p.evaluate(id => __hearth.actions.removeBook(id), id);
  await h.pass(1); await p.reload(); await h.ready(); await h.pass(1); check((await h.ids()).length === 0, 'an emptied shelf stays empty');
}

async function phone(h) {
  const { p, check } = h, cdp = await p.context().newCDPSession(p);
  const touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y], id) => ({ x, y, id })) });
  const swipe = async (a, b) => { await touch('touchStart', [[a, 420]]); for (let i = 1; i <= 10; i++) { await touch('touchMove', [[a + (b - a) * i / 10, 420]]); await h.pass(0.04); } await touch('touchEnd', []); await h.pass(1.5); };
  const tap = async (x, y = 420) => { await p.touchscreen.tap(x, y); await h.pass(1.6); };
  await h.rest(); await tap(375, 420); await h.pass(1); check(await h.view() === 'shelf', 'the bookcase is within reach on a phone');
  const xs = await Promise.all((await h.ids()).map(h.book)); check(xs.every(([x]) => x > 0 && x < 390), 'every book is on screen', xs);
  await h.rest(); await p.touchscreen.tap(...xs[0]); await h.reading(); await h.pages(null, 1, 'one page at a time');
  await tap(365); await h.pages(2, null, 'tap right edge'); await tap(365); await h.pages(null, 3, 'then the facing page'); await tap(25); await h.pages(2, null, 'tap left edge');
  await swipe(340, 60); await h.pages(null, 3, 'swipe slides across'); await swipe(340, 60); await h.pages(4, null, 'swipe turns'); await swipe(60, 340); await h.pages(null, 3, 'swipe back');
  await tap(195); await h.pages(null, 3, 'tapping the middle turns nothing'); await tap(195, 110); check(await h.phase() === 'reading', 'nor does tapping above the page close it');
  await touch('touchStart', [[150, 400]]); await touch('touchStart', [[150, 400], [240, 440]]); for (let i = 1; i <= 8; i++) { await touch('touchMove', [[150 - i * 7, 400 - i * 3], [240 + i * 7, 440 + i * 3]]); await h.pass(0.04); } await touch('touchEnd', []); await h.pass(1);
  check(await p.evaluate(() => __hearth.reader.state.zoom) > 1.4, 'pinch'); await h.pages(null, 3, 'a pinch turns nothing');
  await h.key('0', 0.6); await p.setViewportSize({ width: 844, height: 390 }); await p.waitForTimeout(150); await h.pass(1); await h.pages(2, 3, 'both pages in landscape');
}

const t0 = Date.now();
try {
  await Promise.all([
    run('desktop', { viewport: { width: 960, height: 540 } }, desktop),
    run('phone', { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }, phone),
  ]);
} finally { server?.close(); if (out) await rm(out, { recursive: true, force: true }); }
console.log(`${passed} passed, ${failed} failed in ${((Date.now() - t0) / 1000).toFixed(0)} s`);
process.exit(failed ? 1 : 0);
