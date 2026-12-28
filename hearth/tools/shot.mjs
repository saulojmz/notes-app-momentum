// node tools/shot.mjs <url> <out.png> [--w --h --dsf --wait --timeout --eval "js"]  (repeat --eval; between evals waits --wait; "{i}" in out for multiple)
import { createRequire } from 'node:module';
let pw; try { pw = createRequire(import.meta.url)('playwright'); } catch { pw = createRequire('/opt/')('playwright'); }
const [url, out, ...rest] = process.argv.slice(2);
const o = { w: 960, h: 540, dsf: 1, wait: 1500, timeout: 60000 }; const evals = [];
for (let i = 0; i < rest.length; i += 2) { const k = rest[i].slice(2); k === 'eval' ? evals.push(rest[i + 1]) : (o[k] = +rest[i + 1]); }
const b = await pw.chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
try {
  const p = await b.newPage({ viewport: { width: o.w, height: o.h }, deviceScaleFactor: o.dsf });
  p.on('console', m => ['error', 'warning'].includes(m.type()) && console.log(`[${m.type()}]`, m.text().slice(0, 600)));
  p.on('pageerror', e => console.log('[pageerror]', e.stack?.slice(0, 900)));
  await p.goto(url, { waitUntil: 'domcontentloaded' });
  await p.waitForFunction(() => window.__ready === true, null, { timeout: o.timeout }).catch(() => console.log('[shot] __ready timeout'));
  await p.waitForTimeout(o.wait);
  if (!evals.length) await p.screenshot({ path: out, timeout: 60000 });
  for (let i = 0; i < evals.length; i++) {
    const r = await p.evaluate(evals[i]); if (r !== undefined) console.log(`eval ${i}:`, JSON.stringify(r));
    await p.waitForTimeout(o.wait);
    await p.screenshot({ path: evals.length > 1 ? out.replace('{i}', i) : out, timeout: 60000 });
  }
} finally { await b.close(); }
