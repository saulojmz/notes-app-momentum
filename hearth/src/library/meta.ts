/** Works out what a book is called from unreliable metadata and an even less reliable file name. */

const SITES = /[([{\-_ ]*(?:www\.)?(?:z-?lib(?:rary)?(?:\.(?:org|sk|io|id|is|gs|se|to))?|1lib(?:\.\w{2,3})?|lib ?gen(?:\.\w{2,3})?|b-ok(?:\.\w{2,3})?|bookfi(?:\.\w+)?|anna[\u2019' _]?s[ _-]archive|pdfdrive(?:\.com)?|dokumen\.pub|vdoc\.pub|epdf(?:\.\w+)?|ebook-?hunter(?:\.\w+)?|scribd(?:\.com)?|it-?ebooks(?:\.info)?|(?:www\.)[\w-]+\.(?:com|net|org|info|ru))[)\]}]*(?=$|[\s_\-.,()[\]])/gi;
const EXT = /\.(pdf|docx?|pptx?|indd|qxd|qxp|pmd|rtf|odt|tex|dvi|ps|xml|html?|txt|md|markdown|epub|pages)$/i;
const JUNK_TITLE = /^(untitled.*|title|book|cover|front ?cover|print|pdf|scan(ned)?( document)?[\s\d]*|document[\s\d]*|slide \d+|powerpoint presentation|presentation[\s\d]*|layout \d+|none|null|unknown|n\/a|new document|blank|main|index|output|final|draft|\d[\d\s\-xX.]{4,})$/i;
const JUNK_AUTHOR = /^(admin(istrator)?|user|owner|unknown|anonymous|author|none|null|n\/a|default|windows user|(microsoft )?office user|microsoft|adobe.*|calibre.*|acrobat.*|scan(ner)?|root|pc|hp|dell|lenovo|.*(indesign|quarkxpress|distiller|word|latex|pdftex).*|\d+)$/i;
const NAME = /^(?:(?:[A-Z\u00c0-\u00de][\p{L}'\u2019-]*\.?|[A-Z]\.(?:[A-Z]\.)*|de|la|le|van|von|der|den|di|da|del|bin|ibn|al|al-\p{L}+)\s*){2,5}$/u;
const NOT_NAME = /\b(the|and|of|guide|introduction|to|for|how|in|on|with|edition|volume|vol|part|chapter|manual|handbook|history|theory|book|press|publishing|publishers|university|inc|ltd|llc)\b/i;

const squash = (s: string) => s.replace(/[\u0000-\u001f\u007f\ufffd]+/g, ' ').replace(/\s+/g, ' ').trim();
const looksName = (s: string) => NAME.test(s) && !NOT_NAME.test(s);
const balance = (s: string) => ((s.match(/\(/g) ?? []).length !== (s.match(/\)/g) ?? []).length ? s.replace(/[()]/g, ' ') : s);

const EDITION = /[\s,:;\u2013-]*\(?\b(?:(?:first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|eleventh|twelfth|thirteenth|fourteenth|fifteenth|\d{1,2}(?:st|nd|rd|th))\s+(?:global |international |revised |student )?(?:edition|ed\.?)|(?:revised|international|global|student) edition)\)?\s*$/i;

function tidyTitle(s: string): string {
  s = balance(squash(s).replace(SITES, ' ')).replace(/\(\s*\)|\[\s*\]/g, ' ');
  const bare = squash(s).replace(EDITION, '');
  s = bare.length >= 3 ? bare : s;
  s = squash(s).replace(/^[\s\-_.,:;]+|[\s\-_,:;]+$/g, '').replace(/\s+([,:;])/g, '$1');
  // SHOUTED or all-lower titles read better in title case on a spine.
  const letters = s.replace(/[^\p{L}]/gu, '');
  if ((letters.length > 5 && letters === letters.toUpperCase()) || letters === letters.toLowerCase()) s = recase(s);
  return s.length > 180 ? s.slice(0, 180).replace(/\s+\S*$/, '') + '\u2026' : s;
}

const SMALL = new Set(['a', 'an', 'the', 'and', 'but', 'or', 'nor', 'of', 'in', 'on', 'at', 'to', 'by', 'for', 'from', 'with', 'as', 'vs', 'via']);
function recase(s: string): string {
  const w = s.toLowerCase().split(' ');
  return w.map((t, i) => (i && i < w.length - 1 && SMALL.has(t) && !/[:.!?]$/.test(w[i - 1]) ? t : /^[ivxlc]{2,5}$/.test(t) ? t.toUpperCase() : t.replace(/(^|[-(\u201c"'])(\p{L})/gu, (_, a, b) => a + b.toUpperCase()))).join(' ');
}

export function tidyAuthor(s: string | null | undefined): string {
  if (s && /^[^;]+,[^;]+(;[^;]+,[^;]+)+$/.test(s)) return s.split(';').map(tidyAuthor).filter(Boolean).join(', ');
  let a = squash(s ?? '').replace(SITES, ' ').replace(/^(by|author|authors?):?\s+/i, '').replace(/[;|]\s*/g, ', ');
  a = squash(a.replace(/\([^)]*\)|\[[^\]]*\]/g, ' ')).replace(/^[\s,.&]+|[\s,&]+$/g, '');
  if (!a || JUNK_AUTHOR.test(a) || /@|https?:|www\.|\\|\//.test(a) || a.length < (/^[\x00-\u024f]*$/.test(a) ? 3 : 2)) return '';
  if (/^[a-z0-9._-]+$/.test(a)) return '';                 // login names
  const flip = /^([\p{L}'\u2019 -]+), ([\p{L}.\u2019' -]+)$/u.exec(a);
  if (flip && flip[1].split(' ').length <= 2 && flip[2].split(' ').length <= 3 && !(looksName(flip[1]) && looksName(flip[2]))) a = `${flip[2]} ${flip[1]}`;
  if (a === a.toUpperCase() && a.length > 4) a = recase(a);
  if (a.length > 90) a = a.split(/,\s*/)[0] + ' and others';
  return a;
}

/** Title and author as far as a file name gives them away. */
export function fromFileName(name: string): { title: string; author: string } {
  let s = name;
  try { s = decodeURIComponent(name); } catch { /* a literal percent sign */ }
  s = s.replace(/^.*[\\/]/, '').replace(EXT, '');
  // "Title -- Author -- Publisher -- hash -- Anna's Archive"
  const dashed = s.split(/\s+--\s+/);
  if (dashed.length >= 3) return { title: tidyTitle(dashed[0].replace(/_/g, ' ')), author: tidyAuthor(dashed[1].replace(/_/g, ' ')) };
  const wasSlug = !/\s/.test(s);
  s = s.replace(/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}[-_ ]*|^[0-9a-f]{8}[-_](?=\D)/i, '').replace(/[-_ ]*\b[0-9a-f]{32,64}\b/gi, '');
  if (wasSlug) s = s.replace(/__+/g, ', ').replace(/[_+]/g, ' ');
  if (!/\s/.test(s)) s = /-/.test(s) ? s.replace(/-+/g, ' ') : s.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/([A-Za-z])(\d{2,})/g, '$1 $2');
  s = squash(s.replace(SITES, ' ')).replace(/\(\s*\)/g, ' ').replace(/\b97[89][\d-]{10,14}\b/g, ' ').replace(/\s*\(\d{1,2}\)$/, '').replace(/[([]\s*(?:19|20)\d\d(?:[,;\s][^)\]]*)?[)\]]/g, ' ').replace(/[\s,]+$/, '');
  let author = '';
  const paren = /^(.{3,}?)\s*\(([^()]{4,80})\)\s*$/.exec(s);
  const by = /^(.{3,}?)\s+by\s+(.{4,60})$/i.exec(s);
  if (paren && paren[2].split(/,|&| and /).every(p => looksName(p.trim()))) { s = paren[1]; author = paren[2]; }
  else if (by && by[2].split(/,|&| and /).every(p => looksName(p.trim()))) { s = by[1]; author = by[2]; }
  else {
    const cut = s.split(/\s+[-\u2013\u2014]\s+/);
    if (cut.length === 2) { const [a, b] = cut; if (looksName(a) && !looksName(b)) { author = a; s = b; } else if (looksName(b)) { s = a; author = b; } }
  }
  return { title: tidyTitle(s), author: tidyAuthor(author) };
}

export interface RawMeta { title?: unknown; author?: unknown; creator?: unknown; producer?: unknown; }

export function bookNames(meta: RawMeta, fileName: string): { title: string; author: string } {
  const str = (v: unknown) => (typeof v === 'string' ? squash(v) : Array.isArray(v) ? v.filter(x => typeof x === 'string').join(', ') : '');
  const file = fromFileName(fileName);
  let t = str(meta.title).replace(/^microsoft (?:word|powerpoint|excel)\s*-\s*/i, '');
  const wasFile = EXT.test(t);
  t = t.replace(EXT, '');
  if (wasFile) t = fromFileName(t).title;
  else t = tidyTitle(t);
  const letters = t.replace(/[^\p{L}]/gu, '').length;
  const bad = !t || JUNK_TITLE.test(t) || (!/^\d{4}$/.test(t) && (letters < 2 || letters / t.length < 0.4)) || /https?:|www\./i.test(t) || t.toLowerCase() === str(meta.creator).toLowerCase() || t.toLowerCase() === str(meta.producer).toLowerCase() || (wasFile && !/\s/.test(t) && /\s/.test(file.title));
  let title = bad ? file.title : t;
  if (!title || (JUNK_TITLE.test(title) && !bad)) title = file.title || 'Untitled';
  let author = tidyAuthor(str(meta.author));
  if (author && [str(meta.creator), str(meta.producer)].some(x => x && x.toLowerCase() === author.toLowerCase())) author = '';
  return { title: title || 'Untitled', author: author || file.author };
}
