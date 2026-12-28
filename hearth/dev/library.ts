import { createLibrary } from '../src/library';
import { bind } from '../src/library/covers/materials';
import { generatedCover } from '../src/library/covers/generated';
import { STARTER_COVERS } from '../src/library/covers/starters';
import { loadPack } from '../src/library/pack';
import { loadType } from '../src/library/text/fonts';
import { THEMES } from '../src/library/text/themes';
import { Typesetter } from '../src/library/text/typeset';

const q = new URLSearchParams(location.search);
const out = document.getElementById('out')!;
const w = window as any;

function show(cv: HTMLCanvasElement | HTMLImageElement, label: string) {
  const f = document.createElement('figure');
  const c = document.createElement('figcaption');
  c.textContent = label;
  f.append(cv, c);
  out.append(f);
}

async function pages(id: string) {
  const kit = await loadType();
  const book = JSON.parse(await (await loadPack(`book-${id}.bin`)).text('book.json'));
  const t0 = performance.now();
  const ts = new Typesetter(book, kit, THEMES[id]);
  w.info = { ms: Math.round(performance.now() - t0), pages: ts.pageCount, toc: ts.toc };
  const h = +(q.get('h') ?? 780);
  for (const n of (q.get('pages') ?? '1,2,3,4,5,7,8,9').split(',').map(Number)) {
    const c = document.createElement('canvas');
    c.height = h; c.width = Math.round(h * 0.66);
    const g = c.getContext('2d')!;
    g.fillStyle = '#f3e8d2'; g.fillRect(0, 0, c.width, c.height);
    g.globalCompositeOperation = 'multiply';
    const l = document.createElement('canvas'); l.width = c.width; l.height = c.height;
    const lg = l.getContext('2d')!; lg.fillStyle = '#fff'; lg.fillRect(0, 0, l.width, l.height); lg.scale(h / 1000, h / 1000);
    ts.draw(lg, n);
    g.drawImage(l, 0, 0);
    show(c, `${id} p.${n}`);
  }
}

async function covers() {
  await loadType();
  const h = +(q.get('h') ?? 760);
  if (q.get('only') === 'gen') {
    const t = [['Meditations', 'Marcus Aurelius'], ['Thinking in Systems: A Primer for the Perplexed and the Hurried', 'Donella Example'], ['Invoice 2024', ''], ['The Structure of Scientific Revolutions', 'Thomas Example'], ['On Liberty', 'John Stuart Mill'], ['Annual Report on the Condition of the Municipal Waterworks and Associated Reservoirs of the County', 'Department of Works, Office of the Chief Engineer']];
    for (let i = 0; i < 9; i++) show(bind(generatedCover(t[i % 6][0], t[i % 6][1], i * 7 + 1), h, i), `gen ${i}`);
    return;
  }
  for (const id of (q.get('only') ?? 'carol,holmes,poe,pooh,willows').split(',')) { const t = performance.now(); const c = bind(STARTER_COVERS[id], h, 3); show(c, `${id} ${Math.round(performance.now() - t)}ms`); }
}

/** Hooks for tools/library/test.mjs. */
async function hooks() {
  const lib = createLibrary();
  const changes: number[] = [];
  lib.onChange(b => changes.push(b.length));
  const t0 = performance.now();
  await lib.init();
  const hash = async (b: ImageBitmap) => {
    const c = document.createElement('canvas'); c.width = 64; c.height = 96;
    const g = c.getContext('2d', { willReadFrequently: true })!; g.drawImage(b, 0, 0, 64, 96);
    return Array.from(g.getImageData(0, 0, 64, 96).data);
  };
  const picked: File[] = [];
  const pick = document.createElement('input'); pick.type = 'file'; pick.multiple = true; pick.id = 'pick';
  pick.onchange = () => { picked.push(...pick.files!); pick.value = ''; };
  document.body.append(pick);
  w.T = {
    lib, changes, picked, hash, initMs: performance.now() - t0,
    file: (name: string, data: string | number[], type = '') => new File([typeof data === 'string' ? data : new Uint8Array(data)], name, { type }),
    err: (p: Promise<unknown>) => p.then(() => null, (e: any) => ({ name: e.name, message: e.message })),
    show: async (id: string, pages: number[], h: number) => {
      out.replaceChildren();
      const src = await lib.open(id), ms: number[] = [];
      for (const n of pages) { const t = performance.now(); const b = await src.renderPage(n, h); ms.push(Math.round(performance.now() - t)); const c = document.createElement('canvas'); c.width = b.width; c.height = b.height; c.getContext('2d')!.drawImage(b, 0, 0); b.close(); show(c, `p.${n}`); }
      src.dispose();
      return ms;
    },
    shelf: () => { out.replaceChildren(); for (const b of lib.list()) { const i = new Image(); i.src = URL.createObjectURL(b.cover); i.height = 420; i.style.borderLeft = `26px solid ${b.accent}`; i.style.boxShadow = `inset 0 0 0 9px ${b.ink}`; show(i, `${b.title} / ${b.author || 'no author'} / ${b.pageCount}`); } },
  };
}

(async () => {
  if (q.get('view') === 'test') await hooks();
  if (q.get('view') === 'covers') await covers();
  if (q.get('view') === 'pages') await pages(q.get('book') ?? 'carol');
  w.__ready = true;
})().catch(e => { console.error(e); w.__ready = true; });
