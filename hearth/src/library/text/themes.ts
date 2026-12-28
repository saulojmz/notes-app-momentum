import * as art from '../covers/art';
import { circle, Press, rng, swelled, type C2 } from '../covers/press';

/** Everything that gives a typeset book its own voice in print. */
export interface Theme {
  accent: string;
  /** Cap height of the initial's face, in ems. */
  initialCap: number;
  initial?(c: C2, letter: string, height: number): void;
  initialWidth?(height: number): number;
  frontispiece?(c: C2): void;
  headpiece(c: C2, width: number, ink: string, accent: string): void;
  tailpiece(c: C2, width: number, ink: string, accent: string): void;
  device(c: C2, size: number, ink: string, accent: string): void;
  fleuron(c: C2, size: number, accent: string): void;
  rule(c: C2, width: number, color: string): void;
}

const INK = '#1b1411';

function make(accent: string, motif: (p: Press, s: number) => void, o: { inks?: Record<string, string>; span?: number; front?: (p: Press) => void; night?: boolean }): Theme {
  const press = (c: C2, ink: string, acc: string) => Press.print(c, { main: ink, accent: acc, berry: acc, cream: '#ffffff', honey: '#ffffff', ...o.inks });
  const span = o.span ?? 40;
  return {
    accent, initialCap: 0.68,
    headpiece(c, w, ink, acc) {
      const p = press(c, ink, acc);
      motif(p, 1);
      p.put('main', g => { for (const d of [-1, 1]) { g.save(); g.scale(d, 1); swelled(g, span + 10, w / 2 - 12, 0, 2); g.restore(); } });
      p.put('accent', g => { for (const d of [-1, 1]) { circle(g, d * (w / 2 - 4), 0, 2.3); g.fill(); } });
    },
    tailpiece(c, w, ink, acc) { const p = press(c, ink, acc); motif(p, 0.92); p.put('main', g => { swelled(g, -w / 2, w / 2, 44, 1.6); swelled(g, -w / 3.4, w / 3.4, 50, 1.2); }); },
    device(c, s, ink, acc) { motif(press(c, ink, acc), s / 74); },
    fleuron(c, s, acc) { art.aldine(Press.print(c, { main: acc, accent: acc }), s / 22); },
    rule(c, w, col) { art.ruleWith(Press.print(c, { main: col }), w); },
    frontispiece: o.front && (c => {
      let p = press(c, INK, accent);
      p.put('main', g => { g.lineWidth = 2.2; g.strokeRect(96, 170, 478, 640); g.lineWidth = 0.9; g.strokeRect(104, 178, 462, 624); });
      const box = new Path2D(); box.rect(105, 179, 460, 622);
      if (o.night) { c.fillStyle = '#211a1d'; c.fill(box); p = Press.print(c, { main: '#ffffff', accent: '#d2563f' }, '#211a1d'); }
      p.clip(box, () => o.front!(p));
    }),
  };
}

export const THEMES: Record<string, Theme> = {
  carol: make('#8f1d22', art.sprig, {
    span: 38,
    front: p => { p.at(335, 470, 1, 0, () => { art.wreath(p, 172, 62); p.at(0, 176, 1.15, 0, () => art.bow(p, 1, 'accent')); p.at(0, 42, 1.72, 0, () => art.candle(p, 1)); }); },
  }),
  holmes: make('#1f4b60', art.gasMotif, {
    span: 34, inks: { mist: '#a9bcc4' },
    front: p => {
      p.put('mist', c => c.fillRect(105, 179, 460, 622));
      p.cut(c => { circle(c, 430, 320, 54); c.fill(); });
      p.at(335, 690, 1.7, 0, () => street(p));
    },
  }),
  poe: make('#7a1420', art.pendulum, { span: 32, night: true, front: p => { stars(p); p.at(335, 575, 1.28, 0, () => art.usher(p)); } }),
  pooh: make('#a3601a', art.beeMotif, {
    span: 30, inks: { honey: '#e3b25a', cream: '#ffffff' },
    front: p => { p.at(335, 660, 1.35, 0, () => art.honeyPot(p)); bees(p); },
  }),
  willows: make('#2f5b3d', art.willowSprig, {
    span: 52,
    front: p => {
      p.put('accent', c => { circle(c, 250, 330, 46); c.fill(); });
      p.at(385, 640, 1.02, 0, () => art.willow(p)); p.at(335, 668, 1, 0, () => art.river(p, 460, 132)); p.at(228, 700, 0.95, 0, () => art.skiff(p, 1));
      p.at(520, 800, 1, 0, () => art.reeds(p, 18, 90, 120, 8));
    },
  }),
  plain: make('#7c2a1c', (p, s) => art.arabesque(p, s), { span: 72 }),
  sea: make('#23495c', (p, s) => art.arabesque(p, s), { span: 72 }),
  moss: make('#3f5a2e', (p, s) => art.arabesque(p, s), { span: 72 }),
};

function stars(p: Press) {
  const r = rng(4);
  p.put('main', c => { for (let i = 0; i < 46; i++) { circle(c, 112 + r() * 446, 186 + r() * 330, 0.7 + r() * 1.1); c.fill(); } });
}

function bees(p: Press) {
  art.trail(p, 'main', [130, 300, 210, 210, 260, 330, 330, 280, 390, 240, 350, 190, 300, 236]);
  art.bee(p, 296, 240, 1.7, 2.6 + Math.PI);
  art.trail(p, 'main', [545, 420, 470, 330, 440, 400, 470, 340]);
  art.bee(p, 474, 334, 1.35, -0.9);
  art.bee(p, 160, 460, 1.1, 0.4);
}

/** Terrace, pavement and gas lamp, in a frame about 270 wide around the origin; pavement at y=0. */
export function street(p: Press) {
  art.skyline(p, 300, 0, 11, 'accent');
  p.cut(c => c.fillRect(-160, 0, 320, 90));
  p.put('main', c => { for (let i = 0; i < 6; i++) swelled(c, -150 + i * 9, 150 - i * 14, 8 + i * 10, 1.2); });
  p.at(-62, 14, 1, 0, () => {
    p.put('main', c => { c.lineWidth = 1; for (let i = 0; i < 20; i++) { const a = (i / 20) * Math.PI * 2, r0 = 34, r1 = i % 2 ? 46 : 58; c.beginPath(); c.moveTo(Math.cos(a) * r0, -152 + Math.sin(a) * r0); c.lineTo(Math.cos(a) * r1, -152 + Math.sin(a) * r1); c.stroke(); } });
    art.lamp(p, 205);
  });
}
