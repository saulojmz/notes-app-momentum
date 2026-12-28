import { named } from '../text/fonts';
import * as art from './art';
import type { CoverArt } from './materials';
import { circle, line, swelled, type C2, type Press } from './press';

export function lettering(c: C2, text: string, family: string, size: number, x: number, y: number, track = 0, align: 'center' | 'left' = 'center') {
  c.font = named(family, size);
  c.textAlign = 'left'; c.textBaseline = 'alphabetic';
  const ch = [...text], adv = ch.map((a, i) => (i < ch.length - 1 ? c.measureText(a + ch[i + 1]).width - c.measureText(ch[i + 1]).width + track : c.measureText(a).width));
  const w = adv.reduce((a, b) => a + b, 0);
  let px = align === 'center' ? x - w / 2 : x;
  ch.forEach((a, i) => { c.fillText(a, px, y); px += adv[i]; });
  return w;
}

/** Letters set along a circle of radius r whose top is at (x, y). */
export function arched(c: C2, text: string, family: string, size: number, x: number, y: number, r: number, track = 0) {
  c.font = named(family, size); c.textAlign = 'center'; c.textBaseline = 'alphabetic';
  const ch = [...text], adv = ch.map((a, i) => (i < ch.length - 1 ? c.measureText(a + ch[i + 1]).width - c.measureText(ch[i + 1]).width + track : c.measureText(a).width));
  let a = -adv.reduce((p, q) => p + q, 0) / 2 / r;
  ch.forEach((g, i) => { const m = a + adv[i] / 2 / r; c.save(); c.translate(x + Math.sin(m) * r, y + r - Math.cos(m) * r); c.rotate(m); c.fillText(g, 0, 0); c.restore(); a += adv[i] / r; });
}

function frame(p: Press, ink: string, inset: number, w: number, r = 0) {
  p.put(ink, c => { c.lineWidth = w; c.beginPath(); r ? c.roundRect(inset, inset, 660 - inset * 2, 1000 - inset * 2, r) : c.rect(inset, inset, 660 - inset * 2, 1000 - inset * 2); c.lineJoin = 'miter'; c.stroke(); });
}
const corners = (p: Press, inset: number, f: () => void) => { for (const [x, y, a] of [[inset, inset, 0], [660 - inset, inset, 1], [660 - inset, 1000 - inset, 2], [inset, 1000 - inset, 3]]) p.at(x, y, 1, (a * Math.PI) / 2, f); };

export const STARTER_COVERS: Record<string, CoverArt & { ink: string }> = {
  carol: {
    cloth: '#701522', ink: '#e3bf74',
    inks: { main: { foil: 'gold' }, berry: { color: '#d63a2a' } },
    draw(p) {
      const F = 'Hearth Carol';
      frame(p, 'main', 32, 5); frame(p, 'main', 43, 1.5); frame(p, 'main', 58, 1.5);
      corners(p, 86, () => { p.at(0, 0, 1.2, Math.PI * 0.75, () => { art.holly(p, 0, 0, -Math.PI / 2 + 0.72, 46); art.holly(p, 0, 0, -Math.PI / 2 - 0.72, 46); art.berries(p, 0, 2, 6); }); });
      p.at(330, 436, 1, 0, () => {
        art.wreath(p, 213, 74);
        p.at(0, 218, 1.45, 0, () => art.bow(p, 1));
      });
      p.put('main', c => {
        lettering(c, 'A', F, 47, 330, 358);
        lettering(c, 'Christmas', F, 46, 330, 426, 0.5);
        lettering(c, 'Carol', F, 69, 330, 500, 1);
        swelled(c, 250, 410, 531, 2.4);
        lettering(c, 'Charles Dickens', F, 33, 330, 872, 3);
        swelled(c, 236, 316, 822, 2.2); swelled(c, 344, 424, 822, 2.2); c.save(); c.translate(330, 822); c.rotate(Math.PI / 4); c.fillRect(-4.4, -4.4, 8.8, 8.8); c.restore();
      });
    },
  },
  holmes: {
    cloth: '#16323f', ink: '#dcbb78',
    inks: { mist: { color: '#5f8690' }, main: { foil: 'gold' }, lit: { color: '#f0c768' } },
    draw(p) {
      const F = 'Hearth Holmes';
      frame(p, 'main', 30, 2); frame(p, 'main', 40, 6);
      // stepped inner rule in the manner of 1900s trade bindings
      p.put('main', c => { c.lineWidth = 2; c.lineJoin = 'miter'; c.beginPath(); const a = 56, s = 22; const X = 660 - a, Y = 1000 - a; c.moveTo(a + s, a); c.lineTo(X - s, a); c.lineTo(X - s, a + s); c.lineTo(X, a + s); c.lineTo(X, Y - s); c.lineTo(X - s, Y - s); c.lineTo(X - s, Y); c.lineTo(a + s, Y); c.lineTo(a + s, Y - s); c.lineTo(a, Y - s); c.lineTo(a, a + s); c.lineTo(a + s, a + s); c.closePath(); c.stroke();
        for (const [x, y] of [[a + 9, a + 9], [X - 9, a + 9], [X - 9, Y - 9], [a + 9, Y - 9]]) { circle(c, x, y, 4); c.fill(); } });
      p.put('main', c => {
        lettering(c, 'The Adventures of', F, 37, 330, 146, 3.4);
        lettering(c, 'Sherlock', F, 100, 330, 240, 5);
        lettering(c, 'Holmes', F, 100, 330, 336, 9);
        lettering(c, 'Arthur Conan Doyle', F, 35, 330, 902, 4.5);
      });
      p.at(288, 566, 1, 0, () => art.lens(p, 172, () => {
        p.put('mist', c => c.fillRect(-180, -180, 360, 360));
        p.put('main', c => { circle(c, 74, -86, 33); c.fill(); });
        p.cut(c => { for (const [y, a, b] of [[-104, 30, 128], [-92, 84, 170], [-66, 20, 96]]) swelled(c, a, b, y, 4.2); });
        p.at(0, 104, 1.22, 0, () => nightStreet(p));
      }));
    },
  },
  poe: {
    cloth: '#241a26', ink: '#d5ccba',
    inks: { main: { foil: 'silver' }, accent: { color: '#c2331f' } },
    draw(p) {
      const F = 'Hearth Poe';
      frame(p, 'main', 32, 1.6); frame(p, 'main', 40, 4.5);
      corners(p, 40, () => { p.cut(c => { circle(c, 0, 0, 25); c.fill(); }); p.put('main', c => { c.lineWidth = 1.6; c.beginPath(); c.arc(0, 0, 25, 0, Math.PI / 2); c.stroke(); for (const [x, y] of [[9, 3.4], [3.4, 9]]) { circle(c, x + 2, y + 2, 5); c.fill(); } }); });
      p.put('main', c => {
        lettering(c, 'The Fall of the', F, 60, 330, 148, 1);
        lettering(c, 'House of Usher', F, 88, 330, 236, 0.5);
        lettering(c, 'and Other Tales', F, 45, 330, 296, 1.5);
        lettering(c, 'Edgar Allan Poe', F, 47, 330, 912, 2.4);
      });
      const box = new Path2D(); box.rect(46, 40, 568, 920);
      p.clip(box, () => p.at(330, 652, 1.2, 0, () => art.usher(p)));
    },
  },
  pooh: {
    cloth: '#c18a2c', ink: '#33200f',
    inks: { cream: { color: '#f3e6c4' }, honey: { color: '#e8b13c' }, main: { color: '#38210f' } },
    draw(p) {
      const F = 'Hearth Pooh';
      frame(p, 'main', 32, 7, 16); frame(p, 'main', 45, 1.8, 9);
      p.put('main', c => {
        arched(c, 'Winnie-the-Pooh', F, 64, 330, 180, 980, 0);
        lettering(c, 'A. A. Milne', F, 42, 330, 924, 2);
      });
      p.at(330, 852, 1.32, 0, () => {
        art.honeyPot(p);
        p.at(1, -58, 1, -0.045, () => p.put('main', c => { lettering(c, 'HUNNY', F, 26, 0, -3, 1.5); }));
      });
      art.trail(p, 'main', [92, 420, 150, 250, 262, 330, 232, 392, 206, 446, 150, 388, 214, 336, 268, 292, 330, 300, 356, 318]);
      art.bee(p, 382, 330, 2, 0.32);
      art.trail(p, 'main', [586, 610, 604, 500, 520, 470, 512, 520, 508, 566, 580, 540, 566, 456]);
      art.bee(p, 560, 432, 1.55, -1.3);
      art.bee(p, 118, 452, 1.35, 2.2);
      art.bee(p, 128, 700, 1.2, -0.35);
    },
  },
  willows: {
    cloth: '#1e4531', ink: '#e2c680',
    inks: { moon: { color: '#dfe3c4' }, main: { foil: 'gold' } },
    draw(p) {
      const F = 'Hearth Willows';
      const box = new Path2D(); box.rect(56, 56, 548, 888);
      p.clip(box, () => {
        p.put('moon', c => { circle(c, 196, 418, 62); c.fill(); });
        p.at(398, 742, 1.12, 0, () => art.willow(p));
        p.at(330, 772, 1, 0, () => art.river(p, 560, 100));
        p.cut(c => { c.beginPath(); c.ellipse(196, 779, 62, 4, 0, 0, 7); c.fill(); });
        p.put('moon', c => { for (let i = 0; i < 6; i++) swelled(c, 196 - 44 + i * 5 + (i % 2) * 7, 196 + 44 - i * 5 + (i % 2) * 7, 773 + i * 11, 2.4); });
        p.at(212, 806, 1.02, 0, () => art.skiff(p, 1));
        p.at(552, 872, 1, 0, () => art.reeds(p, 20, 110, 170, 8));
        p.at(76, 872, 1, 0, () => art.reeds(p, 9, 46, 110, 3));
      });
      p.cut(c => c.fillRect(50, 872, 560, 80));
      p.put('main', c => { c.fillRect(56, 871, 548, 1.8); });
      frame(p, 'main', 32, 1.8); frame(p, 'main', 42, 5); frame(p, 'main', 55, 1.8);
      p.put('main', c => {
        lettering(c, 'The Wind in', F, 78, 330, 148, 1);
        lettering(c, 'the Willows', F, 78, 330, 234, 1);
        lettering(c, 'Kenneth Grahame', F, 36, 330, 921, 3);
      });
          },
  },
};

/** Terrace and gas lamp by night, as seen through the lens. */
function nightStreet(p: Press) {
  art.skyline(p, 300, 0, 11, 'lit');
  p.cut(c => c.fillRect(-160, 0, 320, 90));
  p.put('mist', c => { for (let i = 0; i < 4; i++) swelled(c, -110 + i * 12, 118 - i * 14, 8 + i * 9, 1.6); });
  p.at(-50, 12, 1, 0, () => {
    p.put('lit', c => { circle(c, 0, -150, 25); c.fill(); });
    p.put('lit', c => { c.lineWidth = 1.5; for (let i = 0; i < 18; i++) { const a = (i / 18) * Math.PI * 2, r1 = i % 2 ? 38 : 46; line(c, Math.cos(a) * 31, -150 + Math.sin(a) * 31, Math.cos(a) * r1, -150 + Math.sin(a) * r1); c.stroke(); } });
    p.cut(c => { c.beginPath(); c.moveTo(-10, -128); c.lineTo(10, -128); c.lineTo(19, -170); c.lineTo(-19, -170); c.fill(); c.fillRect(-4, -128, 8, 128); });
    art.lamp(p, 205);
  });
}
