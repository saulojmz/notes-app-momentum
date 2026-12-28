// Folds the whole build into one Hearth.html that opens from file://.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { extname, join, relative } from 'node:path';
import { transformSync } from 'esbuild';

const MIME = {
  '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2', '.json': 'application/json', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css',
  '.wasm': 'application/wasm', '.glb': 'model/gltf-binary', '.ktx2': 'image/ktx2', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.wav': 'audio/wav',
};
const PDF_WORKER = /pdf\.worker(\.min)?\.mjs\?(?:.*&)?url$/;

const walk = dir => existsSync(dir)
  ? readdirSync(dir).flatMap(n => { const p = join(dir, n); return statSync(p).isDirectory() ? walk(p) : [p]; })
  : [];
const dataUri = (file, bytes = readFileSync(file)) =>
  `data:${MIME[extname(file).toLowerCase()] ?? 'application/octet-stream'};base64,${Buffer.from(bytes).toString('base64')}`;

/** An HTML parser ends the script at the first "</script" and changes state at "<!--", wherever they appear in the JS. */
const safeScript = js => js.replace(/<\/(script)/gi, '\\x3C/$1').replace(/<!--/g, '\\x3C!--');
const escapeRe = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** @returns {import('vite').Plugin} */
export function singleFile({ fileName = 'Hearth.html' } = {}) {
  let publicDir = '';
  return {
    name: 'hearth-single-file',
    enforce: 'pre',
    apply: 'build',
    configResolved(c) { publicDir = c.publicDir; },

    // Chromium refuses module workers on file://, but runs classic ones from a blob: URL. So the pdf.js worker is
    // repacked as a classic script, and pdf.js is patched to start it that way.
    async resolveId(id, importer) {
      if (!PDF_WORKER.test(id)) return null;
      const r = await this.resolve(id.replace(/\?.*$/, ''), importer, { skipSelf: true });
      return r && `\0hearth-worker:${r.id.replace(/\?.*$/, '')}`;
    },
    load(id) {
      if (!id.startsWith('\0hearth-worker:')) return null;
      const src = readFileSync(id.slice('\0hearth-worker:'.length), 'utf8');
      const patched = src.replace(/export\s*\{\s*WorkerMessageHandler\s*\};?/, 'globalThis.pdfjsWorker={WorkerMessageHandler};');
      if (patched === src) this.error('pdf.js worker: its export was not found; the single-file patch needs updating');
      const { code } = transformSync(patched, { format: 'iife', minify: true, target: 'es2022', legalComments: 'none', define: { 'import.meta.url': 'self.location.href' } });
      return `export default URL.createObjectURL(new Blob([${JSON.stringify(code)}], { type: 'text/javascript' }));`;
    },
    transform(code, id) {
      // The other common way to point at the worker; turn it into the ?url import handled above.
      const viaUrl = /new URL\(\s*(["'`])(pdfjs-dist\/[\w./-]*pdf\.worker(?:\.min)?\.mjs)\1\s*,\s*import\.meta\.url\s*\)(?:\.href|\.toString\(\))?/;
      const m = !id.includes('node_modules') && viaUrl.exec(code);
      if (m) return { code: `import __hearthPdfWorker from '${m[2]}?url';\n${code.replace(viaUrl, '__hearthPdfWorker')}`, map: null };
      if (!/pdfjs-dist\/(legacy\/)?build\/pdf(\.min)?\.mjs/.test(id)) return null;
      const swap = (re, to) => {
        const next = code.replace(re, to);
        if (next === code) this.error(`pdf.js: ${re} no longer matches; the single-file patch needs updating`);
        code = next;
      };
      swap(/PDFWorker\._isSameOrigin\(window\.location,\s*\w+\)/, 'true');
      swap(/(new Worker\(\w+),\s*\{\s*type:\s*"module"\s*\}\)/, '$1)');
      swap(/await import\((?:\s*\/\*.*?\*\/)*\s*this\.workerSrc\)/, '(await import(/* @vite-ignore */ this.workerSrc), globalThis.pdfjsWorker)');
      return { code, map: null };
    },

    generateBundle: {
      order: 'post',
      handler(_, bundle) {
        const pages = Object.values(bundle).filter(f => f.fileName.endsWith('.html'));
        if (pages.length !== 1) this.error(`expected one HTML page, found ${pages.length}`);
        const page = pages[0];
        const entry = Object.values(bundle).find(f => f.type === 'chunk' && f.isEntry);
        if (!entry) this.error('no entry chunk');
        const css = Object.values(bundle).filter(f => f.fileName.endsWith('.css'));

        const publicUrl = /(?:\.{0,2}\/)*(assets\/[^"')?#\s]+)/;
        const inlinePublic = (text, re) => text.replace(re, (whole, open, url, close) => {
          const m = publicUrl.exec(url);
          const file = m && join(publicDir, m[1]);
          return file && existsSync(file) ? open + dataUri(file) + close : whole;
        });

        let js = entry.code;
        const done = new Set([page.fileName, entry.fileName, ...css.map(f => f.fileName)]);
        // Workers written as new Worker(new URL('./x.ts', import.meta.url)) come out as separate files.
        for (const f of Object.values(bundle)) {
          if (done.has(f.fileName) || f.fileName.endsWith('.map')) continue;
          const base = escapeRe(f.fileName.split('/').pop());
          const re = new RegExp(`new URL\\(\\s*(?:/\\*.*?\\*/\\s*)?(["'\`])[^"'\`]*${base}\\1\\s*,\\s*[^)]*?\\)(?:\\.href)?`, 'g');
          const src = f.type === 'chunk' ? f.code : f.source;
          const isScript = /\.m?js$/.test(f.fileName);
          const make = isScript
            ? `URL.createObjectURL(new Blob([${JSON.stringify(src.toString())}],{type:"text/javascript"}))`
            : JSON.stringify(dataUri(f.fileName, src));
          if (!re.test(js)) this.error(`${f.fileName} is a separate file that nothing could be inlined into`);
          js = js.replace(re, '@@HEARTH@@');
          if (isScript) js = js.replace(/(new Worker\([^;]{0,200}?@@HEARTH@@[^;]{0,80}?),\s*\{\s*type:\s*["'`]module["'`]\s*\}/g, '$1');
          js = js.replaceAll('@@HEARTH@@', () => make);
        }

        let html = String(page.source)
          .replace(/<link\b[^>]*rel="(?:modulepreload|stylesheet)"[^>]*>\s*/g, tag => /https?:/.test(tag) ? tag : '')
          .replace(/<script\b[^>]*type="module"[^>]*src="[^"]*"[^>]*><\/script>\s*/g, '');
        html = inlinePublic(html, /((?:src|href)=")([^"]+)(")/g);
        const styles = css.map(f => inlinePublic(String(f.source), /(url\(["']?)([^"')]+)(["']?\))/g)).join('\n').replace(/<\/style/gi, '<\\/style');
        if (styles) html = html.replace('</head>', () => `<style>${styles}</style>\n</head>`);

        // One tag per asset: the browser can paint between them instead of parsing 30 MB in a single script.
        const root = join(publicDir, 'assets');
        const assets = walk(root).filter(f => !/\.(txt|md)$/i.test(f) && !/(^|\/)\./.test(relative(root, f)));
        const tags = assets.map(f => `<script>__HEARTH_ASSETS__[${JSON.stringify(relative(root, f).replaceAll('\\', '/'))}]="${dataUri(f)}"</script>`);
        const tail = ['<script>globalThis.__HEARTH_ASSETS__=Object.create(null)</script>', ...tags, `<script type="module">${safeScript(js)}</script>`].join('\n');
        html = html.replace(/<\/body>/i, () => `${tail}\n</body>`);

        const loose = [...html.replace(/<script[\s\S]*?<\/script>/g, '').matchAll(/(?:src|href)="(?!data:|#)([^"]+)"/g)].map(m => m[1]);
        if (loose.length) this.error(`Hearth.html would still load: ${loose.join(', ')}`);

        for (const k of Object.keys(bundle)) delete bundle[k];
        this.emitFile({ type: 'asset', fileName, source: html });
        console.log(`\n${fileName}: ${(html.length / 2 ** 20).toFixed(1)} MB (${assets.length} assets, ${(js.length / 2 ** 20).toFixed(1)} MB script)`);
      },
    },
  };
}
