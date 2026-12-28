// Starts the packaged Linux app under Xvfb with software GL and checks the desktop bridge from inside the page.
// node tools/build/smoke-linux.mjs <unpacked-app-dir> <out.png> [some.pdf] [--page-tests]
import { createRequire } from 'node:module';
import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

let pw;
try { pw = createRequire(import.meta.url)('playwright'); } catch { pw = createRequire('/opt/')('playwright'); }
const [dir, out, pdf] = process.argv.slice(2).filter(a => !a.startsWith('--'));
const exe = resolve(dir, 'hearth');
const profile = mkdtempSync(join(tmpdir(), 'hearth-smoke-'));
const port = 9300 + Math.floor(Math.random() * 500);
const flags = [`--user-data-dir=${profile}`, ...(process.getuid() === 0 ? ['--no-sandbox'] : [])];
const args = [...flags, `--remote-debugging-port=${port}`, '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', ...(pdf ? [resolve(pdf)] : [])];
const app = spawn('xvfb-run', ['-a', '-s', '-screen 0 1440x900x24', exe, ...args], { stdio: ['ignore', 'pipe', 'pipe'], detached: true });
let log = '';
app.stdout.on('data', d => { log += d; });
app.stderr.on('data', d => { log += d; });
let failed = 0;
const check = (name, ok, detail = '') => { if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? `: ${detail}` : ''}`); };

try {
  let browser;
  for (let i = 0; i < 60 && !browser; i++) { await new Promise(r => setTimeout(r, 500)); browser = await pw.chromium.connectOverCDP(`http://127.0.0.1:${port}`).catch(() => null); }
  if (!browser) throw new Error(`the app did not start\n${log}`);
  const page = browser.contexts()[0].pages()[0] ?? await browser.contexts()[0].waitForEvent('page');
  page.on('pageerror', e => { failed++; console.log('FAIL page error:', String(e).slice(0, 400)); });
  page.on('console', m => m.type() === 'error' && console.log('[console]', m.text().slice(0, 300)));
  await page.waitForFunction(() => window.__ready === true, null, { timeout: 180000 }).catch(() => check('page became ready', false));
  const r = await page.evaluate(async () => {
    const status = async u => { try { return (await fetch(u)).status; } catch (e) { return String(e); } };
    // DevTools lifts the eval ban for code it runs itself, so ask from a timer.
    const evalBlocked = await new Promise(ok => setTimeout(() => { try { (0, eval)('1'); ok(false); } catch { ok(true); } }, 50));
    const idb = await new Promise(ok => { const q = indexedDB.open('smoke'); q.onsuccess = () => { q.result.close(); indexedDB.deleteDatabase('smoke'); ok(true); }; q.onerror = () => ok(false); });
    return {
      url: location.href, secure: isSecureContext, classes: document.documentElement.className, node: typeof window.require + typeof window.process,
      bridge: Object.keys(window.hearthDesktop ?? {}), starters: (await window.hearthDesktop.starterBooks()).map(b => `${b.name} ${b.bytes.byteLength} ${new TextDecoder().decode(b.bytes.subarray(0, 5))}`),
      up: await status('app://hearth/..%2f..%2fpackage.json'), up2: await status('app://hearth/%2e%2e/%2e%2e/package.json'), up3: await status('app://hearth/..%5cpackage.json'), missing: await status('app://hearth/nope.js'), other: await status('app://other/index.html'),
      evalBlocked, idb, remote: await status('https://example.com/'), popup: window.open('http://example.com') === null, result: window.__result,
    };
  });
  check('loads from app://', r.url === 'app://hearth/index.html' && r.secure, r.url);
  check('desktop classes', /is-desktop/.test(r.classes), r.classes);
  check('no Node in the page', r.node === 'undefinedundefined');
  check('bridge', r.bridge.length === 4, r.bridge.join(', '));
  check('starter books', true, r.starters.join('; ') || 'none packaged');
  check('path traversal refused', [r.up, r.up2, r.up3].every(s => s === 403 || s === 404 || s === 400), [r.up, r.up2, r.up3].join(' '));
  check('missing file is 404', r.missing === 404); check('other hosts refused', r.other !== 200, String(r.other));
  check('eval blocked', r.evalBlocked); check('IndexedDB', r.idb);
  check('remote fetch blocked', typeof r.remote === 'string'); check('popups blocked', r.popup);
  if (r.result) console.log(JSON.stringify(r.result, null, 1));
  await page.evaluate(() => { location.href = 'http://example.com/'; });
  await page.waitForTimeout(1500);
  check('navigation blocked', page.url() === 'app://hearth/index.html', page.url());
  if (pdf) {
    const second = spawnSync('xvfb-run', ['-a', exe, ...flags, resolve(pdf)], { timeout: 30000 });
    check('second launch hands over and exits', second.status === 0, `exit ${second.status}`);
    await page.waitForTimeout(2500);
  }
  await page.screenshot({ path: out, timeout: 120000 });
  if (r.result) console.log('after opening:', JSON.stringify(await page.evaluate(() => window.__result.opened)));
  await browser.close();
} catch (e) { failed++; console.log(String(e.stack ?? e)); } finally {
  try { process.kill(-app.pid, 'SIGTERM'); } catch { /* already gone */ }
  await new Promise(r => setTimeout(r, 800));
  rmSync(profile, { recursive: true, force: true });
}
const noise = log.split('\n').filter(l => /ERROR|Error/.test(l) && !/dbus|vaapi|gcm|DevTools/i.test(l));
if (noise.length) console.log('app log:\n' + noise.slice(0, 12).join('\n'));
process.exit(failed ? 1 : 0);
