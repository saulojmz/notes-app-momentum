// usage: node build-texts.mjs <dir with pg46.txt pg1661.txt pg2148.txt pg289.txt pg67098.txt> <out dir>
// Turns the plain-text editions into compact block JSON (see src/library/text/parse.ts). No Gutenberg boilerplate survives.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { parsePlainText } from '../../src/library/text/parse.ts';
const [src, out] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const read = id => readFileSync(`${src}/pg${id}.txt`, 'utf8').replace(/^\ufeff/, '').replace(/\r\n?/g, '\n');
const cut = (s, a, b) => {
  const i = typeof a === 'number' ? a : s.lastIndexOf(a), j = b ? s.indexOf(b, i + 1) : s.length;
  if (i < 0 || j < 0) throw new Error(`marker missing: ${i < 0 ? a : b}`);
  return s.slice(i, j);
};
const body = t => parsePlainText('\n\n\n\n' + t, 'x', true);
const heads = (blocks, titles) => {
  const h = blocks.filter(b => b.t === 'h' && b.depth === 0);
  if (h.length !== titles.length) throw new Error(`expected ${titles.length} chapters, got ${h.length}: ${h.map(x => x.title).join(' | ')}`);
  h.forEach((b, i) => { const [label, title] = titles[i]; b.label = label ?? undefined; b.title = title; });
  return blocks;
};
const V = (...l) => ({ t: 'v', l: l.map(x => (Array.isArray(x) ? x : [0, x])) });
/** Hand corrections: [start of the block's text, replacement blocks | mapping function]. Each must match exactly once or the build fails. */
const fix = (blocks, list) => {
  for (const [start, to] of list) {
    const hit = blocks.flatMap((b, i) => ((b.x ?? b.l?.[0][1] ?? '').startsWith(start) ? [i] : []));
    if (hit.length !== 1) throw new Error(`fix "${start}" matched ${hit.length}`);
    const r = typeof to === 'function' ? to(blocks[hit[0]]) : to;
    blocks.splice(hit[0], 1, ...[r].flat());
  }
  // No ornament break right beside set-off matter: the setting already separates it.
  return blocks.filter((b, i) => b.t !== 'b' || !['c', 'q', 'v', 'r', 'h'].some(t => t === blocks[i - 1]?.t || t === blocks[i + 1]?.t));
};
const as = t => b => ({ ...b, t });
const END = '*** END OF THE PROJECT';
const books = {};

{
  const s = read(46);
  const carol = cut(s, 'STAVE I:  MARLEY', END).replace(/\n\s*THE END\s*\n/i, '\n');
  const p = body(carol);
  const pre = body(cut(s, 'I HAVE endeavoured', '\nCONTENTS'));
  const blocks = heads(p.blocks, [['Stave One', 'Marley’s Ghost'], ['Stave Two', 'The First of the Three Spirits'], ['Stave Three', 'The Second of the Three Spirits'], ['Stave Four', 'The Last of the Spirits'], ['Stave Five', 'The End of It']]);
  const text = pre.blocks.find(b => b.t === 'p').x;
  books.carol = { title: 'A Christmas Carol', author: 'Charles Dickens', year: '1843', note: 'In prose, being a ghost story of Christmas. The complete text, with the author’s preface.',
    blocks: [{ t: 'h', title: 'Preface', depth: 0 }, { t: 'p', x: text }, { t: 'r', x: 'Their faithful Friend and Servant,' }, { t: 'r', x: 'C. D.' }, { t: 'q', x: '_December, 1843._' }, ...blocks] };
}
{
  const s = read(1661);
  const names = ['A Scandal in Bohemia', 'The Red-Headed League', 'A Case of Identity', 'The Boscombe Valley Mystery', 'The Five Orange Pips', 'The Man with the Twisted Lip', 'The Adventure of the Blue Carbuncle', 'The Adventure of the Speckled Band', 'The Adventure of the Engineer’s Thumb', 'The Adventure of the Noble Bachelor', 'The Adventure of the Beryl Coronet', 'The Adventure of the Copper Beeches'];
  const roman = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'];
  const p = body(cut(s, 'I. A SCANDAL IN BOHEMIA', END));
  books.holmes = { title: 'The Adventures of Sherlock Holmes', author: 'Arthur Conan Doyle', year: '1892', note: 'The complete collection of twelve stories.',
    blocks: fix(heads(p.blocks, names.map((n, i) => [roman[i], n])), [
      ['“Very truly yours,', as('r')], ['“IRENE NORTON', as('r')], ['“‘ROBERT ST', as('r')], ['“‘MARY.', as('r')], ['“VIOLET HUNTER', as('r')], ['“‘JEPHRO', as('r')],
      ['“TO THE RED-HEADED', as('q')], ['“THE RED-HEADED LEAGUE IS DISSOLVED', [{ t: 'c', x: '“THE RED-HEADED LEAGUE' }, { t: 'c', x: 'IS DISSOLVED.' }, { t: 'c', x: 'October 9, 1890.”' }]],
      ['“HUNTER.”', as('r')],
    ]) };
}
{
  const s = read(2148);
  const tales = [['THE FALL OF THE HOUSE OF USHER', 'SILENCE—A FABLE', 'The Fall of the House of Usher'], ['THE MASQUE OF THE RED DEATH.', 'THE CASK OF AMONTILLADO.', 'The Masque of the Red Death'], ['THE CASK OF AMONTILLADO.', 'THE IMP OF THE PERVERSE', 'The Cask of Amontillado'], ['THE TELL-TALE HEART.', 'BERENICE', 'The Tell-Tale Heart'], ['THE BLACK CAT.', 'THE FALL OF THE HOUSE OF USHER', 'The Black Cat'], ['THE PIT AND THE PENDULUM', 'THE PREMATURE BURIAL', 'The Pit and the Pendulum'], ['ELEONORA', 'NOTES TO THE SECOND VOLUME', 'Eleonora']];
  const blocks = [];
  for (const [a, b, title] of tales) {
    let t = cut(s, '\n' + a + '\n', '\n' + b + '\n').slice(a.length + 1);
    const p = body(t);
    blocks.push({ t: 'h', title, depth: 0 }, ...p.blocks);
  }
  books.poe = { title: 'The Fall of the House of Usher and Other Tales', author: 'Edgar Allan Poe', short: 'Usher and Other Tales', year: '1839–1843', note: 'A selection of seven tales, each printed complete.', blocks: fix(blocks, [
    ['Son cœur', V('_Son cœur est un luth suspendu;_', '_Sitôt qu’on le touche il résonne._')], ['—_De Béranger_', { t: 'r', x: 'De Béranger' }],
    ['I well remember that suggestions', b => ({ ...b, x: b.x.replace('other men * have', 'other men have') })], ['* Watson', []],
    ['[_Quatrain', { t: 'c', x: '_Quatrain composed for the gates of a market to be erected upon the site of the Jacobin Club House at Paris._' }],
  ]) };
}
{
  const s = read(289);
  const names = ['The River Bank', 'The Open Road', 'The Wild Wood', 'Mr. Badger', 'Dulce Domum', 'Mr. Toad', 'The Piper at the Gates of Dawn', 'Toad’s Adventures', 'Wayfarers All', 'The Further Adventures of Toad', '“Like Summer Tempests Came His Tears”', 'The Return of Ulysses'];
  const roman = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'];
  const p = body(cut(s, '\nI.\nTHE RIVER BANK', END));
  books.willows = { title: 'The Wind in the Willows', author: 'Kenneth Grahame', year: '1908', note: 'The complete text.', blocks: fix(heads(p.blocks, names.map((n, i) => [roman[i], n])), [
    ['MR. BADGER.', as('c')], ['CAROL', as('c')], ['“Toad he went a-pleasuring Gaily', V('“Toad he went a-pleasuring', [1, 'Gaily down the street—”'])],
    ['SPEECH', [{ t: 'c', x: 'SPEECH … BY TOAD.' }, { t: 'c', x: '_(There will be other speeches by Toad during the evening.)_' }]],
    ['ADDRESS', [{ t: 'c', x: 'ADDRESS … BY TOAD.' }, { t: 'q', x: 'SYNOPSIS—Our Prison System—the Waterways of Old England—Horse-dealing, and how to deal—Property, its rights and its duties—Back to the Land—A Typical English Squire.' }]],
    ['SONG', [{ t: 'c', x: 'SONG … BY TOAD.' }, { t: 'c', x: '_(Composed by himself.)_' }]],
    ['OTHER COMP', [{ t: 'c', x: 'OTHER COMPOSITIONS … BY TOAD' }, { t: 'c', x: 'will be sung in the course of the evening by the … COMPOSER.' }]],
    ['TOAD’S LAST', as('c')],
    ['The Toad—came—home!', V('The Toad—came—home!', 'There was panic in the parlours and howling in the halls,', 'There was crying in the cow-sheds and shrieking in the stalls,', 'When the Toad—came—home!', '',
      'When the Toad—came—home!', 'There was smashing in of window and crashing in of door,', 'There was chivvying of weasels that fainted on the floor,', 'When the Toad—came—home!', '',
      'Bang! go the drums!', 'The trumpeters are tooting and the soldiers are saluting,', 'And the cannon they are shooting and the motor-cars are hooting,', 'As the—Hero—comes!', '',
      'Shout—Hoo-ray!', 'And let each one of the crowd try and shout it very loud,', 'In honour of an animal of whom you’re justly proud,', 'For it’s Toad’s—great—day!')],
    ['When the Toad—came—home! There', []], ['Bang! go the drums!', []], ['Shout—Hoo-ray!', []],
  ]) };
}
{
  const s = read(67098);
  const names = ['In Which We Are Introduced to Winnie-the-Pooh and Some Bees, and the Stories Begin', 'In Which Pooh Goes Visiting and Gets into a Tight Place', 'In Which Pooh and Piglet Go Hunting and Nearly Catch a Woozle', 'In Which Eeyore Loses a Tail and Pooh Finds One', 'In Which Piglet Meets a Heffalump', 'In Which Eeyore Has a Birthday and Gets Two Presents', 'In Which Kanga and Baby Roo Come to the Forest, and Piglet Has a Bath', 'In Which Christopher Robin Leads an Expotition to the North Pole', 'In Which Piglet Is Entirely Surrounded by Water', 'In Which Christopher Robin Gives a Pooh Party, and We Say Good-bye'];
  const num = ['One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten'];
  let t = cut(s, '                               CHAPTER I\n', '                           Printed in Canada\n                   by Warwick').replace(/\n\s*(THE END|_?The End_?)\.?\s*\n/i, '\n');
  const p = body(t);
  const intro = body(cut(s, 'If you happen to have read another', '\n                                CONTENTS'));
  books.pooh = { title: 'Winnie-the-Pooh', author: 'A. A. Milne', year: '1926', note: 'The complete text, without the original illustrations.',
    blocks: [{ t: 'h', title: 'Introduction', depth: 0 }, ...intro.blocks, ...fix(heads(p.blocks, names.map((n, i) => [`Chapter ${num[i]}`, n])), [
      ['On Friday——', V('On Friday——')], ['“_Sing Ho! for the life of a Bear._”', V('“_Sing Ho! for the life of a Bear._”')], ['HELP!', [{ t: 'c', x: 'HELP!' }, { t: 'c', x: 'PIGLET (ME)' }]],
      ['this take', { t: 'w', w: [[0, '“If'], [1, 'this'], [0, 'is'], [-1, 'flying'], [-1, 'I'], [0, 'shall'], [-1, 'never'], [0, 'really'], [1, 'take'], [0, 'to'], [-1, 'it.”']] }],
      ...['1. _Gen', '2. _More', '3. _There', '4. _A Th', '5. Like', '6. But K', '7. See 2', '8. _An', '9. And th', '10. Quick', '11. _And'].map(k => [k, as('q')]),
    ])] };
}

for (const [k, b] of Object.entries(books)) {
  const s = JSON.stringify(b);
  if (/gutenberg|ebook/i.test(s)) throw new Error(`${k}: boilerplate left: ${/.{60}(gutenberg|ebook).{40}/i.exec(s)?.[0]}`);
  if (/["`]/.test(b.blocks.map(x => x.x ?? '').join(''))) console.log(k, 'straight quotes left');
  const count = {}; for (const x of b.blocks) count[x.t] = (count[x.t] ?? 0) + 1;
  const words = b.blocks.reduce((n, x) => n + (x.x ?? x.l?.map(l => l[1]).join(' ') ?? '').split(/\s+/).filter(Boolean).length, 0);
  console.log(k, s.length, words, 'words', JSON.stringify(count));
  writeFileSync(`${out}/${k}.json`, s);
}
