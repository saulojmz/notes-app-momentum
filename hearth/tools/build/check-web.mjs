// Holds dist/ to what static hosts and sandboxed frames accept: file types, sizes, relative URLs, no inline script, no eval.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { extname, join, relative, resolve } from 'node:path';

const dist = resolve(import.meta.dirname, '../../dist');
const OK = new Set(['.js', '.css', '.html', '.json', '.webp', '.png', '.jpg', '.svg', '.woff2', '.glb', '.bin', '.wasm', '.txt']);
const MB = 2 ** 20;
const problems = [], notes = [], odd = {};
const walk = d => readdirSync(d).flatMap(n => { const p = join(d, n); return statSync(p).isDirectory() ? walk(p) : [p]; });
const files = walk(dist);
let total = 0;
const byType = {};
for (const f of files) {
  const name = relative(dist, f), size = statSync(f).size, ext = extname(f).toLowerCase();
  total += size;
  byType[ext] = (byType[ext] ?? 0) + size;
  if (!OK.has(ext)) (odd[ext || '(none)'] ??= []).push(name);
  if (size > 32 * MB) problems.push(`${name}: ${(size / MB).toFixed(1)} MB is over the 32 MB per-file limit`);
  if (ext === '.pdf') problems.push(`${name}: PDFs must not ship in the web build`);
  if (ext === '.js') {
    const js = readFileSync(f, 'utf8');
    if (/\bnew Function\(|[^.\w]eval\(/.test(js)) notes.push(`${name}: contains eval/new Function; check it is never reached under a strict CSP`);
  }
}
const html = readFileSync(join(dist, 'index.html'), 'utf8');
for (const m of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)) if (m[2].trim()) problems.push('index.html: inline <script> is blocked by script-src \'self\'');
if (/\son\w+="/.test(html)) problems.push('index.html: inline event handler');
for (const m of html.matchAll(/(?:src|href)="([^"]+)"/g)) if (/^(\/|https?:)/.test(m[1])) problems.push(`index.html: ${m[1]} is not relative`);
if (total > 64 * MB) problems.push(`total ${(total / MB).toFixed(1)} MB is over 64 MB`);
if (files.length > 256) notes.push(`${files.length} files: more than one upload batch (256)`);

console.log(`dist/: ${files.length} files, ${(total / MB).toFixed(1)} MB  ` + Object.entries(byType).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${(v / MB).toFixed(1)}`).join('  '));
for (const [ext, names] of Object.entries(odd)) notes.push(`${names.length} ${ext} file(s), e.g. ${names[0]}: some hosts refuse or mislabel this type`);
notes.forEach(n => console.log(`note: ${n}`));
if (problems.length) { console.error(problems.map(p => `error: ${p}`).join('\n')); process.exit(1); }
