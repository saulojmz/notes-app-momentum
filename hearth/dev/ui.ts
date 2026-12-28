/**
 * ui.html?state=loading|ready|home|home-new|hint|shelf|shelf-empty|label|label-edge|list|list-rename|list-remove|list-search|
 *   import|error|drop|read|read-still|scrub|jump|contents|search|search-none|settings  [&mac=1]
 */
import type { BookRecord, ReaderState, TocEntry, UIActions, ViewName } from '../src/core/contracts';
import { createUI } from '../src/ui';

const q = new URLSearchParams(location.search);
const state = q.get('state') ?? 'home';
if (q.has('mac')) document.documentElement.classList.add('is-desktop', 'is-mac');
try { localStorage.clear(); } catch { /* sandbox */ }

/* ----- stand-in room: right composition, no detail ----- */
const canvas = document.getElementById('room') as HTMLCanvasElement;
const reading = /^(read$|read-|scrub|jump|contents|search|settings-read)/.test(state);
const onShelf = /^(shelf|label|list)/.test(state);
function paint() {
  const w = canvas.width = innerWidth, h = canvas.height = innerHeight, g = canvas.getContext('2d')!;
  g.fillStyle = '#120b07'; g.fillRect(0, 0, w, h);
  const blob = (x: number, y: number, r: number, c: string) => { const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, c); gr.addColorStop(1, 'transparent'); g.fillStyle = gr; g.fillRect(0, 0, w, h); };
  g.filter = `blur(${reading ? 16 : 3}px)`;
  if (onShelf) {
    g.fillStyle = '#4a2c17'; g.fillRect(0, 0, w, h);
    const cols = ['#5c2119', '#2d4035', '#6b4a22', '#23303f', '#7a5a35', '#3b1f1a'];
    for (let r = 0; r < 3; r++) {
      const y = h * (0.06 + r * 0.32); g.fillStyle = '#170d07'; g.fillRect(w * 0.08, y, w * 0.84, h * 0.28);
      if (state !== 'shelf-empty') for (let i = 0, x = w * 0.1; i < 14 - r * 3; i++) { const bw = w * (0.018 + (i * 7 % 5) * 0.004); g.fillStyle = cols[(i + r) % 6]; g.fillRect(x, y + h * (0.06 + (i * 3 % 4) * 0.012), bw, h); x += bw + 3; }
      g.fillStyle = '#6b4424'; g.fillRect(w * 0.08, y + h * 0.28, w * 0.84, h * 0.02);
    }
    blob(w * 0.2, h * 0.9, w * 0.5, 'rgba(255,140,50,.18)');
  } else {
    g.fillStyle = '#2a1a10'; g.fillRect(0, 0, w, h * 0.72);
    g.fillStyle = '#3c2616'; g.fillRect(w * 0.18, 0, w * 0.34, h * 0.72);
    g.fillStyle = '#5b3a1f'; g.fillRect(w * 0.16, h * 0.33, w * 0.38, h * 0.04);
    g.fillStyle = '#0c0604'; g.fillRect(w * 0.26, h * 0.42, w * 0.18, h * 0.28);
    g.fillStyle = '#3a2413'; g.fillRect(w * 0.6, h * 0.05, w * 0.3, h * 0.68);
    blob(w * 0.35, h * 0.62, w * 0.09, 'rgba(255,214,130,.95)'); blob(w * 0.35, h * 0.6, w * 0.34, 'rgba(255,120,36,.5)'); blob(w * 0.4, h * 0.95, w * 0.4, 'rgba(190,80,30,.32)');
    blob(w * 0.05, h * 0.35, w * 0.16, 'rgba(90,130,190,.4)');
  }
  g.filter = 'none';
  if (reading) {
    g.fillStyle = 'rgba(8,4,2,.35)'; g.fillRect(0, 0, w, h);
    const bh = Math.min(h * 0.92, w * 0.62), bw = bh * 0.68, y = (h - bh) / 2, pages = w > 720 ? [w / 2 - bw, w / 2] : [w / 2 - Math.min(w * 0.46, bw / 2)];
    const pw = w > 720 ? bw : Math.min(w * 0.92, bw), ph = w > 720 ? bh : pw / 0.68, py = w > 720 ? y : (h - ph) / 2;
    for (const x of pages) {
      g.fillStyle = '#e9dcc0'; g.fillRect(x, py, pw, ph); g.fillStyle = '#4b3b2c';
      for (let i = 0; i < 32; i++) g.fillRect(x + pw * 0.12, py + ph * (0.1 + i * 0.025), pw * (i % 7 === 6 ? 0.4 : 0.76), Math.max(1, ph * 0.004));
    }
  }
}
paint(); addEventListener('resize', paint);

/* ----- mock library ----- */
const spec: [string, string, number, number, string, string][] = [
  ['Asking the Right Questions: A Guide to Critical Thinking', 'M. Neil Browne, Stuart M. Keeley', 191, 57, '#7a2a20', '#e8cf9a'],
  ['The Wind in the Willows', 'Kenneth Grahame', 247, 246, '#2f4a3a', '#dcc489'],
  ['Walden', 'Henry David Thoreau', 353, 0, '#6a4a26', '#f0dcae'],
  ['Meditations', 'Marcus Aurelius', 177, 32, '#26364a', '#cfd6dc'],
  ['The Voyage of the Beagle', 'Charles Darwin', 519, 120, '#3b2f28', '#d9b877'],
  ['Notes on the kiln, winter 2024', '', 13, 0, '#8a6a3c', '#241508'],
  ['Moby-Dick; or, The Whale', 'Herman Melville', 655, 0, '#1e2c36', '#d7c08a'],
];
const cover = (t: string, bg: string, ink: string) => new Promise<Blob>((ok) => {
  const c = document.createElement('canvas'); c.width = 340; c.height = 500; const g = c.getContext('2d')!;
  g.fillStyle = bg; g.fillRect(0, 0, 340, 500); g.strokeStyle = ink; g.lineWidth = 4; g.strokeRect(22, 22, 296, 456);
  g.fillStyle = ink; g.font = '38px Georgia'; g.textAlign = 'center';
  let line = '', y = 130; for (const w of t.split(' ')) { if (g.measureText(`${line} ${w}`).width > 260) { g.fillText(line, 170, y); y += 46; line = w; } else line = line ? `${line} ${w}` : w; } g.fillText(line, 170, y);
  c.toBlob((b) => ok(b!));
});
const books: BookRecord[] = await Promise.all(spec.map(async ([title, author, pageCount, lastPage, accent, ink], i) => ({
  id: `b${i}`, kind: 'pdf' as const, title, author, pageCount, aspect: 0.68, addedAt: 1000 - i, lastOpenedAt: lastPage ? 5000 - i : null, lastPage, cover: await cover(title, accent, ink), accent, ink, bookmarks: i === 0 ? [21, 57, 140] : [],
})));
const toc: TocEntry[] = [
  ['Preface', 5, 0], ['The benefit of asking the right questions', 11, 0], ['Critical thinking to the rescue', 12, 1], ['The sponge and panning for gold', 14, 1], ['The myth of the “right answer”', 17, 1],
  ['What are the issue and the conclusion?', 25, 0], ['What are the reasons?', 37, 0], ['What words or phrases are ambiguous?', 48, 0], ['Locating key terms and phrases', 49, 1], ['Checking for ambiguity', 52, 1],
  ['What are the value and descriptive assumptions?', 61, 0], ['Are there any fallacies in the reasoning?', 83, 0], ['How good is the evidence?', 101, 0], ['Are there rival causes?', 139, 0], ['What reasonable conclusions are possible?', 172, 0], ['Index', 186, 0],
].map(([title, page, depth]) => ({ title, page, depth }) as TocEntry);

/* ----- mock app ----- */
const log = (...a: unknown[]) => { (window as any).__log.push(a.map(String).join(' ')); };
(window as any).__log = [];
let view: ViewName = 'home';
const rs: ReaderState = { phase: 'closed', left: 56, right: 57, pageCount: 191, zoom: 1, focus: 1 };
const push = () => ui.setReader({ ...rs }, books[0]);
const goto = (v: ViewName) => { view = v; ui.setView(v); };
const actions: UIActions = {
  enter: () => log('enter'), goto: (v) => { log('goto', v); goto(v); },
  importFiles: (f) => { log('import', f.map((x) => x.name)); let p = 0; const t = setInterval(() => { p += 0.04; ui.setImport({ stage: p < 0.6 ? 'reading' : p < 0.8 ? 'cover' : p < 1 ? 'saving' : 'done', ratio: (p * 3) % 1, fileName: f[0].name }); if (p >= 1) clearInterval(t); }, 80); },
  openBook: (id) => { log('open', id); goto('reading'); rs.phase = 'reading'; push(); ui.setToc(toc); },
  closeBook: () => { log('close'); rs.phase = 'closed'; push(); goto('shelf'); },
  removeBook: (id) => { log('remove', id); books.splice(books.findIndex((b) => b.id === id), 1); ui.setBooks([...books], true); },
  renameBook: (id, t, a) => { log('rename', id, t, a); Object.assign(books.find((b) => b.id === id)!, { title: t, author: a }); ui.setBooks([...books], true); },
  next: () => { log('next'); rs.left! += 2; rs.right! += 2; push(); }, prev: () => { log('prev'); rs.left! -= 2; rs.right! -= 2; push(); },
  goToPage: (p) => { log('goto-page', p); rs.left = p % 2 ? p - 1 : p; rs.right = rs.left + 1; if (p >= 190) rs.right = null; if (p === 0) rs.left = rs.right = null; push(); },
  setZoom: (z) => { log('zoom', z); rs.zoom = z; push(); },
  toggleBookmark: (p) => { log('bookmark', p); const b = books[0]; b.bookmarks = b.bookmarks.includes(p) ? b.bookmarks.filter((x) => x !== p) : [...b.bookmarks, p]; push(); },
  search: async (s) => { await new Promise((r) => setTimeout(r, 60)); return s.startsWith('zz') ? [] : [
    { page: 14, snippet: 'One approach to reading is similar to the way a sponge reacts to water: by absorbing. The assumption is that more is better.' },
    { page: 49, snippet: 'An author rarely says which assumption is doing the work, so go back to the reasons and look for the word that carries them.' },
    { page: 63, snippet: 'A value assumption is an implicit preference for one value over another in a particular context.' },
    { page: 64, snippet: '…will differ on which assumption to rank first. That is the beginning of the conversation, not the end of it.' }]; },
  hoverBook: (id) => { log('hover', id); ui.setHover(books.find((b) => b.id === id) ?? null, { x: innerWidth * (0.2 + 0.1 * books.findIndex((b) => b.id === id)), y: innerHeight * 0.42 }); },
  setting: (k, v) => { log('setting', k, v); },
};
const ui = createUI(actions);
Object.assign(window, { ui, books });

const press = (sel: string) => (document.querySelector(sel) as HTMLElement).click();
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
ui.setSettings({ muted: false, volume: 0.8, fire: 0.7, wind: 0.35, music: 0, stoke: 1, paperWarmth: 0.6, quality: 'auto', reducedMotion: false });
if (state === 'loading') ui.setLoading(0.58, 'Laying the logs');
else {
  ui.setLoading(1); ui.setReady();
  if (state !== 'ready') {
    ui.setBooks(state === 'home-new' || state === 'shelf-empty' ? [] : [...books], !q.has('temp'));
    press('.sit');
    if (state !== 'hint') setTimeout(() => document.querySelector('.hint')!.classList.remove('is-on'), 2650);
    await wait(1600);
  }
  if (onShelf) goto('shelf');
  if (state === 'label') ui.setHover(books[0], { x: innerWidth * 0.4, y: innerHeight * 0.45 });
  if (state === 'label-edge') ui.setHover(books[1], { x: innerWidth - 20, y: 60 });
  if (state.startsWith('list')) { press('.shelf .foot .btn'); await wait(300); }
  if (state === 'list-rename') press('.book-actions .btn');
  if (state === 'list-remove') press('.book-actions .btn:last-child');
  if (state === 'list-search') { const f = document.querySelector<HTMLInputElement>('.drawer-library .field')!; f.value = 'wal'; f.dispatchEvent(new Event('input')); }
  if (state === 'import') ui.setImport({ stage: 'cover', ratio: 0.4, fileName: 'The Voyage of the Beagle.pdf' });
  if (state === 'error') { ui.toast('“tax-return.pdf” is locked with a password. Unlock it, then add it again.', 'error'); ui.toast('Walden is back on the shelf'); }
  if (state === 'drop') { const e = new Event('dragenter', { cancelable: true }); Object.assign(e, { dataTransfer: { types: ['Files'] } }); dispatchEvent(e); }
  if (state === 'settings') press('.home [aria-label="Settings"]');
  if (reading) {
    actions.openBook('b0');
    document.querySelector('.hint')!.classList.remove('is-on');
    if (state !== 'read-still') setInterval(() => (document.querySelector('.reading') as HTMLElement).classList.contains('is-awake') || dispatchEvent(new PointerEvent('pointermove', { clientX: Math.random() * 900, clientY: 300, pointerType: 'mouse' })), 200);
    if (state === 'read-still') await wait(3600);
    if (state === 'scrub') { const r = document.querySelector<HTMLInputElement>('.scrub')!; r.dispatchEvent(new Event('pointerdown')); r.value = q.get('p') ?? '104'; r.dispatchEvent(new Event('input')); }
    if (state === 'jump') press('.where');
    if (state === 'contents') press('.reading [aria-label="Contents"]');
    if (state.startsWith('search')) { press('.reading [aria-label="Search"]'); const f = document.querySelector<HTMLInputElement>('.drawer-search .field')!; f.value = state === 'search' ? 'assumption' : 'zzyzx'; f.dispatchEvent(new Event('input')); await wait(700); }
  }
}
await document.fonts.ready;
(window as any).__ready = true;
