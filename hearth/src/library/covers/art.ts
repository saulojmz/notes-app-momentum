import { circle, limb, line, rng, swelled, type C2, type Press } from './press';

const TAU = Math.PI * 2;

/* ---------- holly ---------- */

function hollyPath(c: C2, L: number, w: number) {
  const n = 4;
  c.beginPath(); c.moveTo(0, 0);
  const side = (s: number) => {
    const pts: [number, number][] = [];
    for (let i = 1; i <= n; i++) { const t = i / (n + 0.6); pts.push([t * L, s * w * Math.sin(Math.PI * Math.min(1, t * 0.98)) ** 0.7]); }
    return pts;
  };
  const up = side(-1), dn = side(1).reverse();
  let px = 0, py = 0;
  for (const [x, y] of [...up, [L * 1.04, 0] as [number, number]]) { c.quadraticCurveTo((px + x) / 2 + L * 0.02, ((py + y) / 2) * 0.52, x, y); px = x; py = y; }
  for (const [x, y] of [...dn, [0, 0] as [number, number]]) { c.quadraticCurveTo((px + x) / 2 + L * 0.02, ((py + y) / 2) * 0.52, x, y); px = x; py = y; }
  c.closePath();
}

export function holly(p: Press, x: number, y: number, ang: number, L: number, ink = 'main') {
  p.at(x, y, 1, ang, () => {
    p.put(ink, c => { hollyPath(c, L, L * 0.3); c.fill(); });
    p.cut(c => {
      c.lineWidth = L * 0.026; line(c, L * 0.06, 0, L * 0.9, 0); c.stroke();
      c.lineWidth = L * 0.016;
      for (let i = 1; i < 5; i++) { const t = i * 0.18; for (const s of [-1, 1]) { line(c, L * t, 0, L * (t + 0.11), s * L * 0.15); c.stroke(); } }
    });
  });
}

export function berries(p: Press, x: number, y: number, r: number, ink = 'berry') {
  for (const [a, b] of [[-1, 0.35], [1, 0.45], [0, -0.85]]) {
    p.cut(c => { circle(c, x + a * r, y + b * r, r * 1.16); c.fill(); });
    p.put(ink, c => { circle(c, x + a * r, y + b * r, r * 0.98); c.fill(); });
    p.cut(c => { circle(c, x + a * r - r * 0.32, y + b * r - r * 0.34, r * 0.2); c.fill(); });
  }
}

export function wreath(p: Press, R: number, L: number, seed = 7) {
  const r = rng(seed), n = Math.round((TAU * R) / (L * 0.44));
  p.put('main', c => { c.lineWidth = L * 0.07; circle(c, 0, 0, R); c.stroke(); c.lineWidth = L * 0.035; circle(c, 0, 0, R * 1.035); c.stroke(); });
  for (let pass = 0; pass < 2; pass++)
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU + (pass ? Math.PI / n : 0) + (r() - 0.5) * 0.04;
      const dir = a < Math.PI / 2 || a > Math.PI * 1.5 ? -1 : 1;              // leaves run from the bow at the foot up to the crown
      const out = pass ? 1 : -1;
      const rot = a + (dir * Math.PI) / 2 + out * -dir * (0.62 + r() * 0.16);
      holly(p, Math.cos(a) * R, Math.sin(a) * R, rot, L * (0.86 + r() * 0.2));
    }
  for (let i = 0; i < 9; i++) {
    const a = Math.PI / 2 + ((i + 1) / 10) * TAU;
    berries(p, Math.cos(a) * (R + (i % 2 ? 3 : -3)), Math.sin(a) * (R + (i % 2 ? 3 : -3)), L * 0.12);
  }
}

export function bow(p: Press, s: number, ink = 'main') {
  p.at(0, 0, s, 0, () => {
    const loops = (c: C2) => {
      for (const d of [-1, 1]) {
        c.beginPath(); c.moveTo(0, 0); c.bezierCurveTo(d * 14, -26, d * 52, -30, d * 50, -4); c.bezierCurveTo(d * 48, 18, d * 16, 14, 0, 0); c.closePath(); c.fill();
        c.beginPath(); c.moveTo(d * 2, 4); c.bezierCurveTo(d * 12, 22, d * 16, 44, d * 34, 60); c.lineTo(d * 25, 61); c.lineTo(d * 19, 70); c.bezierCurveTo(d * 4, 48, d * 2, 26, d * -3, 6); c.closePath(); c.fill();
      }
    };
    p.cut(c => { c.lineWidth = 7; loops(c); for (const d of [-1, 1]) { c.beginPath(); c.moveTo(0, 0); c.bezierCurveTo(d * 14, -26, d * 52, -30, d * 50, -4); c.bezierCurveTo(d * 48, 18, d * 16, 14, 0, 0); c.stroke(); } });
    p.put(ink, loops);
    p.cut(c => { for (const d of [-1, 1]) { c.beginPath(); c.moveTo(d * 11, -4); c.bezierCurveTo(d * 20, -18, d * 41, -20, d * 40, -4); c.bezierCurveTo(d * 38, 8, d * 20, 6, d * 11, -4); c.fill(); } c.beginPath(); c.arc(0, 1, 9.5, 0, TAU); c.fill(); });
    p.put(ink, c => { c.beginPath(); c.arc(0, 1, 7.5, 0, TAU); c.fill(); });
  });
}

export function sprig(p: Press, s: number) {
  p.at(0, 0, s, 0, () => {
    holly(p, 0, 2, Math.PI + 0.3, 34); holly(p, 0, 2, -0.3, 34); holly(p, 0, 0, -Math.PI / 2, 27);
    berries(p, 0, 3, 5);
  });
}

export function candle(p: Press, s: number) {
  p.at(0, 0, s, 0, () => {
    p.put('main', c => {
      c.fillRect(-9, -46, 18, 62);
      c.beginPath(); c.moveTo(-13, 16); c.lineTo(13, 16); c.lineTo(11, 23); c.lineTo(-11, 23); c.closePath(); c.fill();
      c.beginPath(); c.ellipse(0, 29, 38, 7, 0, 0, TAU); c.fill();
      c.lineWidth = 4; c.beginPath(); c.arc(40, 22, 9, 0, TAU); c.stroke();
      c.beginPath(); c.moveTo(0, -80); c.bezierCurveTo(11, -66, 8, -54, 0, -53); c.bezierCurveTo(-8, -54, -9, -65, 0, -80); c.fill();
      c.lineWidth = 1.7;
      for (let i = 0; i < 15; i++) { const a = -Math.PI * (0.06 + (0.88 * i) / 14), r0 = 25 + (i % 2) * 5, r1 = i % 2 ? 40 : 52; line(c, Math.cos(a) * r0, -63 + Math.sin(a) * r0, Math.cos(a) * r1, -63 + Math.sin(a) * r1); c.stroke(); }
    });
    p.cut(c => { c.lineWidth = 1.6; line(c, -4, -42, -4, 12); c.stroke(); c.beginPath(); c.ellipse(0, 26.6, 26, 3, 0, 0, TAU); c.lineWidth = 1.4; c.stroke(); });
  });
}

/* ---------- Baker Street ---------- */

export function lamp(p: Press, h: number) {
  // Origin at the foot, drawn upward to height h.
  p.at(0, 0, h / 200, 0, () => {
    p.put('main', c => {
      c.beginPath(); c.moveTo(-11, 0); c.lineTo(11, 0); c.lineTo(8, -8); c.lineTo(6, -22); c.lineTo(3.4, -30); c.lineTo(2.4, -128); c.lineTo(-2.4, -128); c.lineTo(-3.4, -30); c.lineTo(-6, -22); c.lineTo(-8, -8); c.closePath(); c.fill();
      c.fillRect(-15, -118, 30, 2.6); circle(c, -16, -116.8, 2.7); c.fill(); circle(c, 16, -116.8, 2.7); c.fill();
      c.beginPath(); c.moveTo(-7, -130); c.lineTo(7, -130); c.lineTo(16, -166); c.lineTo(-16, -166); c.closePath(); c.fill();
      c.beginPath(); c.moveTo(-19, -168); c.lineTo(19, -168); c.lineTo(8, -183); c.lineTo(-8, -183); c.closePath(); c.fill();
      c.fillRect(-2, -192, 4, 10); circle(c, 0, -194, 3.4); c.fill();
    });
    p.cut(c => { c.lineWidth = 1.6; line(c, 0, -131, 0, -165); c.stroke(); line(c, -4, -131, -9.5, -165); c.stroke(); line(c, 4, -131, 9.5, -165); c.stroke(); });
  });
}

export function skyline(p: Press, w: number, base: number, seed: number, lit: string) {
  const r = rng(seed);
  let x = -w / 2;
  while (x < w / 2) {
    const bw = 34 + r() * 26, bh = 74 + r() * 46, roof = 14 + r() * 12;
    const x0 = x, top = base - bh;
    p.cut(c => {
      c.beginPath(); c.moveTo(x0, base + 4); c.lineTo(x0, top); c.lineTo(x0 + bw * 0.22, top - roof); c.lineTo(x0 + bw * 0.78, top - roof); c.lineTo(x0 + bw, top); c.lineTo(x0 + bw, base + 4); c.closePath(); c.fill();
      const cx = x0 + bw * (r() > 0.5 ? 0.16 : 0.66);
      c.fillRect(cx, top - roof - 13, 11, 22);
      for (let k = 0; k < 3; k++) c.fillRect(cx + 0.8 + k * 3.6, top - roof - 18, 2.3, 6);
    });
    const cols = 3, rows = Math.floor(bh / 24);
    for (let i = 0; i < cols; i++)
      for (let j = 0; j < rows; j++) {
        if (r() > 0.34) continue;
        const wx = x0 + 6 + (i * (bw - 12)) / cols, wy = top + 10 + j * 23;
        p.put(lit, c => { c.fillRect(wx, wy, 6.6, 11); });
        p.cut(c => { c.fillRect(wx + 2.9, wy, 0.9, 11); c.fillRect(wx, wy + 4.8, 6.6, 0.9); });
      }
    x += bw + 0.6;
  }
}

/** Magnifying glass; whatever `inside` draws is seen through the lens (radius R, centred on the origin). */
export function lens(p: Press, R: number, inside: () => void) {
  const a = Math.PI * 0.27;
  p.at(0, 0, 1, a, () => {
    p.put('main', c => {
      c.fillRect(R + 6, -7, 20, 14);
      c.beginPath(); c.moveTo(R + 24, -10); c.bezierCurveTo(R + 60, -19, R + 130, -17, R + 150, -10); c.quadraticCurveTo(R + 162, 0, R + 150, 10); c.bezierCurveTo(R + 130, 17, R + 60, 19, R + 24, 10); c.closePath(); c.fill();
    });
    p.cut(c => { c.lineWidth = 2; line(c, R + 31, -13, R + 31, 13); c.stroke(); line(c, R + 37, -13, R + 37, 13); c.stroke(); c.lineWidth = 1.8; c.beginPath(); c.moveTo(R + 52, -7); c.quadraticCurveTo(R + 100, -10, R + 140, -5); c.stroke(); line(c, R + 14, -8, R + 14, 8); c.stroke(); });
  });
  const disc = new Path2D(); disc.arc(0, 0, R, 0, TAU);
  p.clip(disc, inside);
  p.put('main', c => { c.lineWidth = 11; circle(c, 0, 0, R + 3); c.stroke(); });
  p.cut(c => { c.lineWidth = 1.6; circle(c, 0, 0, R + 4.5); c.stroke(); });
}

export function gasMotif(p: Press, s: number) {
  p.at(0, 0, s, 0, () => {
    p.put('main', c => {
      c.lineWidth = 1.3;
      for (let i = 0; i < 16; i++) { const a = (i / 16) * TAU; if (Math.sin(a) > 0.75) continue; const r0 = 19, r1 = i % 2 ? 26 : 33; line(c, Math.cos(a) * r0, -4 + Math.sin(a) * r0, Math.cos(a) * r1, -4 + Math.sin(a) * r1); c.stroke(); }
    });
    p.at(0, 34, 1, 0, () => {
      p.put('main', c => { c.fillRect(-1.6, -24, 3.2, 24); c.fillRect(-8, -20, 16, 1.6); c.beginPath(); c.moveTo(-5, 0); c.lineTo(5, 0); c.lineTo(2, -6); c.lineTo(-2, -6); c.fill(); });
    });
    p.put('accent', c => { c.beginPath(); c.moveTo(-5, 10); c.lineTo(5, 10); c.lineTo(11.5, -13); c.lineTo(-11.5, -13); c.closePath(); c.fill(); });
    p.put('main', c => { c.beginPath(); c.moveTo(-14, -14); c.lineTo(14, -14); c.lineTo(5, -23); c.lineTo(-5, -23); c.closePath(); c.fill(); circle(c, 0, -26, 2.3); c.fill(); });
    p.cut(c => { c.lineWidth = 1.2; line(c, 0, 10, 0, -13); c.stroke(); line(c, -2.6, 10, -6.2, -13); c.stroke(); line(c, 2.6, 10, 6.2, -13); c.stroke(); });
  });
}

/* ---------- Usher ---------- */

const HOUSE: number[][] = [
  [-150, 0, -150, -62, -138, -62, -138, -72, -126, -72, -126, -62, -112, -62, -112, -84, -120, -84, -106, -128, -92, -84, -100, -84, -100, -70, -76, -70, -76, -92, -64, -108, -52, -92, -52, -84, -44, -84, -44, -130, -52, -130, -52, -138, -46, -138, -46, -134, -40, -134, -40, -138, -34, -138, -34, -134, -28, -134, -28, -138, -22, -138, -22, -130, -26, -130, -26, -112,
    0, -158, 26, -112, 26, -100, 38, -100, 38, -152, 32, -152, 52, -214, 72, -152, 66, -152, 66, -92, 82, -92, 82, -108, 92, -108, 92, -92, 100, -92, 100, -66, 118, -66, 118, -78, 124, -88, 130, -78, 130, -66, 148, -66, 148, 0],
];

const HS = 0.82;
function houseShape(c: C2) { c.save(); c.scale(HS, HS); c.beginPath(); for (const h of HOUSE) { c.moveTo(h[0], h[1]); for (let i = 2; i < h.length; i += 2) c.lineTo(h[i], h[i + 1]); c.closePath(); } c.fill(); c.restore(); }

const lancet = (c: C2, x: number, y: number, w: number, h: number) => { c.beginPath(); c.moveTo(x - w / 2, y); c.lineTo(x - w / 2, y - h * 0.6); c.quadraticCurveTo(x - w / 2, y - h * 0.86, x, y - h); c.quadraticCurveTo(x + w / 2, y - h * 0.86, x + w / 2, y - h * 0.6); c.lineTo(x + w / 2, y); c.closePath(); };

const WINDOWS: [number, number, number, number][] = [[52, -118, 8, 24], [52, -168, 6, 16], [0, -96, 13, 34], [-34, -98, 6, 18], [-106, -46, 7, 18], [84, -40, 7, 18], [112, -28, 7, 18], [-64, -58, 7, 18], [-130, -28, 6, 15], [0, -2, 15, 32], [-30, -34, 7, 18], [30, -34, 7, 18]];

export function bareTree(c: C2, x: number, y: number, h: number, seed: number, lean = 0) {
  const r = rng(seed);
  const grow = (x0: number, y0: number, a: number, l: number, w: number, d: number) => {
    const b = a + (r() - 0.5) * 0.5, x1 = x0 + Math.cos(a) * l, y1 = y0 + Math.sin(a) * l;
    limb(c, x0, y0, x0 + Math.cos(b) * l * 0.55, y0 + Math.sin(b) * l * 0.55, x1, y1, w, w * 0.62);
    if (d <= 0) return;
    const n = d > 3 ? 2 : r() > 0.35 ? 3 : 2;
    for (let i = 0; i < n; i++) grow(x1, y1, a + (i - (n - 1) / 2) * (0.62 + r() * 0.3) + (r() - 0.5) * 0.3, l * (0.62 + r() * 0.2), w * 0.6, d - 1);
  };
  grow(x, y, -Math.PI / 2 + lean, h * 0.3, h * 0.055, 5);
}

/** Moon, house, bank and its image in the tarn. Waterline at y=0; about 440 wide. */
export function usher(p: Press, lit = 'accent') {
  const water = 6, MR = 156, MY = -104, mx = 6;
  const windows = WINDOWS.map(w => w.map(v => v * HS) as typeof w);
  p.put('main', c => { circle(c, mx, MY, MR); c.fill(); });
  p.cut(c => {
    houseShape(c);
    c.beginPath(); c.moveTo(-230, 3); c.quadraticCurveTo(-150, -30, -60, -5); c.quadraticCurveTo(70, 4, 130, -16); c.quadraticCurveTo(190, -16, 232, 3); c.lineTo(232, water); c.lineTo(-230, water); c.closePath(); c.fill();
    bareTree(c, -128, -4, 210, 21, 0.16); bareTree(c, 126, -8, 190, 12, -0.16);
    // drifting cloud across the disc
    for (const [y, a, b, t] of [[-196, -120, 40, 5], [-184, -60, 118, 4.4], [-150, 66, 190, 4.6]]) swelled(c, a, b, y, t);
  });
  p.put(lit, c => { for (const [x, y, w, h] of windows) { lancet(c, x, y, w, h); c.fill(); } });
  p.cut(c => { c.lineWidth = 1; for (const [x, y, w, h] of windows) { line(c, x, y, x, y - h); c.stroke(); line(c, x - w / 2, y - h * 0.45, x + w / 2, y - h * 0.45); c.stroke(); } });
  // The fissure, zigzagging from the roof to the tarn.
  p.put('main', c => { c.save(); c.scale(HS, HS); c.lineWidth = 2; line(c, 16, -134, 11, -122, 19, -108, 12, -90, 21, -72, 14, -52, 22, -36, 15, -18, 20, 2); c.stroke(); c.restore(); });
  // Reflection: the disc again, broken into ripples, with the house standing on its head in it.
  p.put('main', c => {
    for (let y = water + 5, k = 0; y < 140; k++) {
      const t = (y - water) / 134, gap = 3 + t * 5.6, th = gap * (0.62 - t * 0.14);
      const ry = -MY - (y - water) * 1.05, half = Math.abs(ry) < MR ? Math.sqrt(MR * MR - ry * ry) : 0;
      const j = Math.sin(k * 2.3) * (4 + t * 10);
      if (half > 8) { const h = th / 2; c.beginPath(); c.moveTo(mx + j - half, y); c.quadraticCurveTo(mx + j, y - h * 1.8, mx + j + half, y); c.quadraticCurveTo(mx + j, y + h * 1.8, mx + j - half, y); c.fill(); }
      y += gap;
    }
  });
  p.cut(c => { c.save(); c.translate(0, water * 2); c.scale(1, -0.62); houseShape(c); c.restore(); });
  p.put('main', c => { for (let y = water + 9, k = 0; y < 116; y += 7 + k * 0.5, k++) for (let i = -2; i <= 2; i++) { const x = i * 50 + Math.sin(k * 3.1 + i) * 20; if (Math.abs(x) < 128 - k * 4) swelled(c, x - 15 + k, x + 15 - k, y, 1.4); } });
  p.put('main', c => { swelled(c, -236, 236, water, 2.8); swelled(c, -222, -132, water + 12, 1.7); swelled(c, 146, 226, water + 15, 1.7); swelled(c, -196, -140, water + 24, 1.4); });
}

export function pendulum(p: Press, s: number) {
  p.at(0, 0, s, 0, () => {
    p.put('main', c => {
      c.lineWidth = 1.6; line(c, 0, -34, 0, 6); c.stroke(); circle(c, 0, -34, 3.2); c.fill(); circle(c, 0, 4, 3.6); c.fill();
      c.beginPath(); c.moveTo(-26, 8); c.quadraticCurveTo(0, 46, 26, 8); c.quadraticCurveTo(0, 26, -26, 8); c.fill();
      c.lineWidth = 0.9;
      for (const a of [0.42, 0.62]) for (const d of [-1, 1]) { c.beginPath(); c.arc(0, -34, 50, Math.PI / 2 + d * a, Math.PI / 2 + d * (a + 0.1), d < 0); c.stroke(); }
    });
    p.put('accent', c => { c.beginPath(); c.moveTo(0, 33); c.bezierCurveTo(4, 39, 3.6, 43, 0, 43); c.bezierCurveTo(-3.6, 43, -4, 39, 0, 33); c.fill(); });
  });
}

/* ---------- the Forest ---------- */

export function bee(p: Press, x: number, y: number, s: number, rot: number) {
  p.at(x, y, s, rot, () => {
    p.put('cream', c => { c.beginPath(); c.ellipse(-1, -10, 5.6, 10.5, -0.45, 0, TAU); c.fill(); c.beginPath(); c.ellipse(7, -9, 4.4, 8.6, 0.3, 0, TAU); c.fill(); });
    p.put('main', c => { c.lineWidth = 1.1; c.beginPath(); c.ellipse(-1, -10, 5.6, 10.5, -0.45, 0, TAU); c.stroke(); c.beginPath(); c.ellipse(7, -9, 4.4, 8.6, 0.3, 0, TAU); c.stroke(); });
    p.cut(c => { c.beginPath(); c.ellipse(0, 2, 14.5, 9.2, 0, 0, TAU); c.fill(); });
    p.put('main', c => {
      c.beginPath(); c.ellipse(0, 2, 13.4, 8.2, 0, 0, TAU); c.fill();
      circle(c, 14.5, 0.6, 5.2); c.fill();
      c.lineWidth = 1.2; c.beginPath(); c.moveTo(17, -3); c.quadraticCurveTo(20, -9, 24, -9); c.stroke(); c.beginPath(); c.moveTo(15, -4); c.quadraticCurveTo(16, -10, 20, -12); c.stroke();
      line(c, -13, 2.4, -18, 3); c.stroke();
    });
    const body = new Path2D(); body.ellipse(0, 2, 13.4, 8.2, 0, 0, TAU);
    p.clip(body, () => p.put('honey', c => { for (const bx of [-9, -2, 5]) { c.beginPath(); c.ellipse(bx, 2, 1.9, 8.8, 0, 0, TAU); c.fill(); } }));
  });
}

export function trail(p: Press, ink: string, pts: number[]) {
  p.put(ink, c => {
    c.lineWidth = 2.3; c.setLineDash([0.1, 8]);
    c.beginPath(); c.moveTo(pts[0], pts[1]);
    for (let i = 2; i < pts.length; i += 6) c.bezierCurveTo(pts[i], pts[i + 1], pts[i + 2], pts[i + 3], pts[i + 4], pts[i + 5]);
    c.stroke(); c.setLineDash([]);
  });
}

/** Stoneware honey jar, about 230 wide and 250 tall, standing on y=0. */
export function honeyPot(p: Press) {
  const pot = (c: C2) => { c.beginPath(); c.moveTo(-66, 0); c.bezierCurveTo(-112, -22, -124, -120, -92, -168); c.quadraticCurveTo(-84, -182, -84, -192); c.lineTo(84, -192); c.quadraticCurveTo(84, -182, 92, -168); c.bezierCurveTo(124, -120, 112, -22, 66, 0); c.closePath(); };
  p.put('main', c => { pot(c); c.fill(); });
  const inside = new Path2D('M-66 0C-112 -22 -124 -120 -92 -168Q-84 -182 -84 -192L84 -192Q84 -182 92 -168C124 -120 112 -22 66 0Z');
  p.clip(inside, () => {
    p.cut(c => { c.lineWidth = 2.2; for (let i = 0; i < 7; i++) { c.beginPath(); c.moveTo(-96 + i * 4.2, -28 - i * 3); c.bezierCurveTo(-106 + i * 5, -70, -106 + i * 5.6, -118, -88 + i * 4.6, -156 + i * 2); c.stroke(); } });
    // glaze running over the shoulder
    p.put('honey', c => { c.beginPath(); c.moveTo(-100, -200); c.lineTo(100, -200); c.lineTo(100, -150); c.quadraticCurveTo(92, -132, 82, -150); c.quadraticCurveTo(72, -170, 62, -148); c.lineTo(61, -112); c.quadraticCurveTo(52, -96, 43, -112); c.lineTo(42, -146); c.quadraticCurveTo(28, -168, 14, -150); c.quadraticCurveTo(2, -138, -10, -152); c.quadraticCurveTo(-22, -166, -32, -146); c.lineTo(-33, -128); c.quadraticCurveTo(-42, -112, -51, -128); c.lineTo(-52, -150); c.quadraticCurveTo(-64, -170, -76, -150); c.quadraticCurveTo(-88, -136, -100, -152); c.closePath(); c.fill(); });
  });
  p.cut(c => { c.beginPath(); c.roundRect(-97, -212, 194, 26, 13); c.fill(); });
  p.put('main', c => { c.beginPath(); c.roundRect(-93, -208, 186, 19, 9.5); c.fill(); });
  p.put('cream', c => { c.beginPath(); c.moveTo(-68, -92); c.lineTo(66, -98); c.lineTo(69, -50); c.lineTo(-65, -43); c.closePath(); c.fill(); });
  p.put('main', c => { c.lineWidth = 1.6; c.beginPath(); c.moveTo(-63, -88); c.lineTo(62, -93.5); c.lineTo(64.5, -54); c.lineTo(-60.5, -47.5); c.closePath(); c.stroke(); });
}

export function beeMotif(p: Press, s: number) { bee(p, 0, 0, s, -0.18); }

/* ---------- the River ---------- */

function leafPath(c: C2, L: number, w: number) { c.beginPath(); c.moveTo(0, 0); c.quadraticCurveTo(L * 0.4, -w, L, 0); c.quadraticCurveTo(L * 0.4, w * 0.8, 0, 0); c.fill(); }

/** Weeping willow. Trunk foot at the origin; crown spreads to about ±230 and 420 high. */
export function willow(p: Press, seed = 5, ink = 'main') {
  const r = rng(seed);
  const tips: [number, number, number][] = [];
  p.put(ink, c => {
    limb(c, 0, 0, -16, -110, 14, -205, 40, 24);
    c.beginPath(); c.moveTo(-20, 0); c.quadraticCurveTo(-34, 2, -58, 12); c.lineTo(52, 12); c.quadraticCurveTo(32, 2, 19, 0); c.closePath(); c.fill();
    const limbs: number[][] = [[8, -190, -14, -330, -118, -352, 18, 3], [12, -200, 16, -350, -46, -384, 15, 3], [14, -200, 44, -360, 88, -384, 15, 3], [14, -190, 60, -326, 158, -346, 17, 3], [4, -150, -50, -268, -176, -286, 14, 2.5], [14, -165, 76, -258, 204, -282, 13, 2.5], [0, -130, -70, -196, -196, -206, 10, 2], [14, -140, 90, -196, 222, -208, 10, 2]];
    for (const [a, b, d, e, f, g, w0, w1] of limbs) {
      limb(c, a, b, d, e, f, g, w0, w1);
      for (let i = 2; i <= 13; i++) { const t = i / 13, u = 1 - t; tips.push([u * u * a + 2 * u * t * d + t * t * f, u * u * b + 2 * u * t * e + t * t * g, t]); }
    }
  });
  p.cut(c => { c.lineWidth = 1.5; for (let i = 0; i < 6; i++) { c.beginPath(); c.moveTo(-13 + i * 5, -4); c.bezierCurveTo(-22 + i * 5, -70, -12 + i * 4.4, -130, -1 + i * 3.4, -186); c.stroke(); } });
  // An even curtain: a strand only hangs where none already does, so the crown never fills in solid.
  const hung: [number, number, number][] = [];
  p.put(ink, c => {
    for (const [x, y, t] of tips.sort((m, n) => n[2] - m[2])) {
      if (t < 0.22) continue;
      for (let k = 0; k < 3; k++) {
        const side = (x - 12) / 210, dir = side + (r() - 0.5) * 0.5, len = (120 + r() * 130) * (0.55 + t * 0.55), spread = (10 + r() * 46) * dir;
        const x0 = x + (r() - 0.5) * 16, y0 = y - r() * 8;
        const x1 = x0 + spread, y1 = Math.min(-26 - r() * 34, y0 + len);
        const my = (y0 + y1) / 2;
        if (hung.some(([a, b, e]) => Math.abs(a - x1) < 11 && Math.min(e, y1) - Math.max(b, y0) > (my - y0) * 0.7)) continue;
        hung.push([x1, y0, y1]);
        const cx = x0 + spread * 0.95, cy = y0 - 20 * Math.abs(dir) + (y1 - y0) * 0.12;
        c.lineWidth = 1.05; c.beginPath(); c.moveTo(x0, y0); c.quadraticCurveTo(cx, cy, x1, y1); c.stroke();
        const n = Math.max(4, Math.round((y1 - y0) / 11));
        for (let i = 1; i <= n; i++) {
          const q = i / n, u = 1 - q;
          const lx = u * u * x0 + 2 * u * q * cx + q * q * x1, ly = u * u * y0 + 2 * u * q * cy + q * q * y1;
          for (const s of [-1, 1]) { c.save(); c.translate(lx, ly); c.rotate(Math.PI / 2 + s * (0.5 + r() * 0.3)); leafPath(c, 10 + r() * 5, 2.3); c.restore(); }
        }
      }
    }
  });
}

export function river(p: Press, w: number, h: number, ink = 'main', seed = 3) {
  const r = rng(seed);
  p.put(ink, c => {
    for (let i = 0, y = 0; y < h; i++) {
      const t = y / h; const n = 3 + Math.round(t * 2);
      for (let k = 0; k < n; k++) { const x = -w / 2 + ((k + 0.5 + (r() - 0.5) * 0.7) / n) * w, l = (w / n) * (0.24 + r() * 0.24); swelled(c, Math.max(-w / 2, x - l), Math.min(w / 2, x + l), y + (r() - 0.5) * 3, 1.3 + t * 1.6); }
      y += 7 + t * 9;
    }
  });
}

/** Skiff with two small passengers; about 150 wide, waterline at y=0. */
export function skiff(p: Press, s: number, ink = 'main') {
  p.at(0, 0, s, 0, () => {
    p.cut(c => { c.beginPath(); c.ellipse(0, -2, 84, 13, 0, 0, TAU); c.fill(); });
    p.put(ink, c => {
      c.beginPath(); c.moveTo(-76, -20); c.quadraticCurveTo(-54, -11, 0, -11); c.quadraticCurveTo(54, -11, 72, -22); c.quadraticCurveTo(64, 2, 38, 5); c.lineTo(-44, 5); c.quadraticCurveTo(-66, 2, -76, -20); c.fill();
      // Mole: round, in the stern
      c.beginPath(); c.ellipse(-34, -21, 11, 13, 0.1, 0, TAU); c.fill(); circle(c, -31, -37, 7.8); c.fill(); c.beginPath(); c.moveTo(-27, -40); c.quadraticCurveTo(-17, -37, -16.5, -34); c.quadraticCurveTo(-22, -32, -27, -33); c.fill();
      // Rat: leaning on the oars
      c.beginPath(); c.moveTo(12, -10); c.quadraticCurveTo(12, -36, 24, -38); c.quadraticCurveTo(34, -34, 33, -10); c.fill(); circle(c, 22, -45, 7); c.fill(); c.beginPath(); c.moveTo(18, -49); c.lineTo(6, -43.5); c.lineTo(18, -40); c.fill(); circle(c, 25.5, -52, 3.1); c.fill();
      c.lineWidth = 2.4; line(c, 20, -26, 4, -18); c.stroke(); c.lineWidth = 2; line(c, 0, -22, 40, 13); c.stroke(); c.beginPath(); c.ellipse(45, 17, 9, 2.6, 0.7, 0, TAU); c.fill();
      // hamper
      c.fillRect(-12, -20, 17, 11);
    });
    p.cut(c => { c.lineWidth = 1.5; c.beginPath(); c.moveTo(-68, -11); c.quadraticCurveTo(0, 0, 65, -13); c.stroke(); line(c, -12, -16, 5, -16); c.stroke(); line(c, -3.5, -20, -3.5, -10); c.stroke(); });
  });
}

export function reeds(p: Press, n: number, w: number, h: number, seed: number, ink = 'main') {
  const r = rng(seed);
  p.put(ink, c => {
    for (let i = 0; i < n; i++) {
      const x = (r() - 0.5) * w, hh = h * (0.55 + r() * 0.45), lean = (r() - 0.5) * 0.5 * hh;
      limb(c, x, 0, x + lean * 0.2, -hh * 0.6, x + lean, -hh, 3.4, 0.7);
      if (r() > 0.55) { const cx = x + lean * 0.86, cy = -hh * 0.93; c.save(); c.translate(cx, cy); c.rotate(lean / hh); c.beginPath(); c.roundRect(-3, -13, 6, 24, 3); c.fill(); c.restore(); }
    }
  });
}

export function willowSprig(p: Press, s: number) {
  p.at(0, 0, s, 0, () => {
    for (const d of [-1, 1]) p.put('main', c => {
      c.scale(d, 1); c.lineWidth = 1.3; c.beginPath(); c.moveTo(0, 6); c.quadraticCurveTo(18, -10, 46, 0); c.stroke();
      for (let i = 1; i <= 7; i++) { const t = i / 7, u = 1 - t, x = 2 * u * t * 18 + t * t * 46, y = u * u * 6 - 2 * u * t * 10; for (const k of [-1, 1]) { c.save(); c.translate(x, y); c.rotate(0.15 + k * 0.62); leafPath(c, 13 - i * 0.6, 3); c.restore(); } }
    });
    p.put('accent', c => { circle(c, 0, 6, 3.4); c.fill(); });
  });
}

/* ---------- general printers' stock ---------- */

/** Aldine leaf. */
export function aldine(p: Press, s: number, ink = 'accent') {
  p.at(0, 0, s, 0, () => {
    p.put(ink, c => {
      c.beginPath(); c.moveTo(17, 0); c.bezierCurveTo(6, -4, 4, -15, -7, -15); c.bezierCurveTo(-20, -15, -21, -2, -12, 0); c.bezierCurveTo(-21, 2, -20, 15, -7, 15); c.bezierCurveTo(4, 15, 6, 4, 17, 0); c.fill();
      c.lineWidth = 1.8; c.beginPath(); c.moveTo(-12, 0); c.bezierCurveTo(-22, 2, -26, 8, -34, 3); c.stroke(); circle(c, -35, 2, 2); c.fill();
    });
    p.cut(c => { c.lineWidth = 1.1; c.beginPath(); c.moveTo(11, 0); c.quadraticCurveTo(0, 0, -9, 0); c.stroke(); for (const d of [-1, 1]) { c.beginPath(); c.moveTo(3, 0); c.quadraticCurveTo(-1, d * 6, -7, d * 9.5); c.stroke(); } });
  });
}

/** Symmetrical arabesque of scrolls and leaves. */
export function arabesque(p: Press, s: number) {
  p.at(0, 0, s, 0, () => {
    for (const d of [-1, 1]) p.put('main', c => {
      c.scale(d, 1); c.lineWidth = 1.6;
      c.beginPath(); c.moveTo(3, 6); c.bezierCurveTo(14, -16, 34, -14, 34, 0); c.bezierCurveTo(34, 10, 20, 10, 20, 1); c.bezierCurveTo(20, -4, 26, -5, 27, -1); c.stroke();
      c.beginPath(); c.moveTo(30, -8); c.bezierCurveTo(44, -16, 52, 4, 68, 0); c.stroke(); circle(c, 69, 0, 2); c.fill();
      for (const [x, y, a, l] of [[12, -7, -1.2, 13], [38, -9, -0.9, 14], [46, -2, 0.7, 13], [54, 0, -0.7, 10], [8, 4, 0.9, 12]]) { c.save(); c.translate(x, y); c.rotate(a); leafPath(c, l, l * 0.32); c.restore(); }
    });
    p.put('accent', c => { c.beginPath(); c.moveTo(0, -17); c.quadraticCurveTo(7, -5, 0, 7); c.quadraticCurveTo(-7, -5, 0, -17); c.fill(); circle(c, 0, 12, 2.4); c.fill(); });
  });
}

export function ruleWith(p: Press, w: number, ink = 'main') {
  p.put(ink, c => { swelled(c, -w / 2, -10, 0, 1.7); swelled(c, 10, w / 2, 0, 1.7); c.save(); c.rotate(Math.PI / 4); c.fillRect(-3.1, -3.1, 6.2, 6.2); c.restore(); });
}
