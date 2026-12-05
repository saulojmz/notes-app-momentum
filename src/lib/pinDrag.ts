import type { DropTarget } from '@/store';
import { Genie } from './genie';

/**
 * Pointer-driven drag for pins inside the app.
 *
 * Native HTML drag hands the OS a frozen snapshot, so the picture can't shrink
 * or bend on the way into the trash. This drives a live ghost element instead:
 * the card lifts under the pointer, follows it, warps when it hovers the trash
 * and is sucked in on release. Boards in the sidebar are drop targets too.
 */

export interface PinDragOptions {
  ids: string[];
  /** The card the pointer went down on. */
  card: HTMLElement;
  /** Other selected cards; up to two are stacked behind the ghost. */
  extras?: HTMLElement[];
  onOver: (target: DropTarget | null) => void;
  onDrop: (target: DropTarget | null) => void;
}

const THRESHOLD = 6;
const LIFT_W = 176;
/** Distance from the can's centre, in px, at which the picture starts bending toward it. */
const TRASH_REACH = 128;
const MOUTH_W = 22;
const easeIn = (u: number) => u * u * u;
const easeOut = (u: number) => 1 - Math.pow(1 - u, 3);
let lastDragEnd = 0;

/** True for a short window after a drag ends, so the click that follows is swallowed. */
export function justDragged(): boolean {
  return performance.now() - lastDragEnd < 250;
}

function reduceMotion(): boolean {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function trashCenter(): { x: number; y: number; w: number; h: number } | null {
  const el = document.querySelector<HTMLElement>('[data-drop-trash]');
  if (!el) return null;
  const r = el.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height };
}

function targetAt(x: number, y: number): DropTarget | null {
  const can = trashCenter();
  if (can && Math.hypot(x - can.x, y - can.y) <= TRASH_REACH) return { kind: 'trash' };
  const el = document.elementFromPoint(x, y) as HTMLElement | null;
  if (!el) return null;
  if (el.closest('[data-drop-trash]')) return { kind: 'trash' };
  const board = el.closest<HTMLElement>('[data-drop-board]');
  if (board?.dataset.dropBoard) return { kind: 'board', id: board.dataset.dropBoard };
  return null;
}

function sameTarget(a: DropTarget | null, b: DropTarget | null): boolean {
  if (a === b) return true;
  if (!a || !b || a.kind !== b.kind) return false;
  return a.kind === 'board' && b.kind === 'board' && a.id === b.id;
}

function targetEl(t: DropTarget): HTMLElement | null {
  return t.kind === 'trash'
    ? document.querySelector<HTMLElement>('[data-drop-trash]')
    : document.querySelector<HTMLElement>(`[data-drop-board="${t.id}"]`);
}

function cloneCard(card: HTMLElement): HTMLElement {
  const c = card.cloneNode(true) as HTMLElement;
  c.removeAttribute('role');
  c.removeAttribute('tabindex');
  c.removeAttribute('data-pin-id');
  c.className = 'pin-ghost-card';
  c.style.width = `${card.offsetWidth}px`;
  c.style.height = `${card.offsetHeight}px`;
  return c;
}

/** Call from a card's onPointerDown. Returns true when a drag was armed. */
export function beginPinDrag(e: PointerEvent | React.PointerEvent, opts: PinDragOptions): boolean {
  if (e.button !== 0) return false;
  const t = e.target as HTMLElement;
  if (t.closest('button, a, input, textarea')) return false;

  const { card, ids } = opts;
  const startX = e.clientX;
  const startY = e.clientY;
  const rect = card.getBoundingClientRect();
  const grabX = startX - rect.left;
  const grabY = startY - rect.top;
  const motion = !reduceMotion();

  let armed = true;
  let active = false;
  let ghost: HTMLElement | null = null;
  let inner: HTMLElement | null = null;
  let over: DropTarget | null = null;
  let lift = 1;
  let genie: Genie | null = null;
  let px = startX, py = startY;

  /** Where the lifted card sits on screen for the current pointer position. */
  const liftedRect = () => ({
    x: px - grabX + grabX * (1 - lift),
    y: py - grabY + grabY * (1 - lift),
    w: rect.width * lift,
    h: rect.height * lift,
  });
  const mouth = () => { const c = trashCenter(); return c ? { x: c.x, y: c.y - c.h * 0.15, w: MOUTH_W } : { x: px, y: py + 200, w: MOUTH_W }; };

  const openGenie = () => {
    if (genie || !inner) return;
    const img = card.querySelector('img');
    const corner = parseFloat(getComputedStyle(card).borderTopLeftRadius) || 8;
    genie = new Genie(img, getComputedStyle(card).backgroundColor || '#19191b', corner * lift);
    genie.update(liftedRect(), mouth());
    inner.style.visibility = 'hidden';
    genie.animateTo(0.5, motion ? 300 : 0, easeOut);
  };
  const closeGenie = () => {
    const g = genie;
    if (!g) return;
    genie = null;
    g.animateTo(0, motion ? 220 : 0, easeOut, () => { g.destroy(); if (inner && !genie) inner.style.visibility = ''; });
  };

  const start = () => {
    active = true;
    document.body.classList.add('pin-dragging');
    lift = Math.min(1, LIFT_W / rect.width);

    ghost = document.createElement('div');
    ghost.className = 'pin-ghost';
    ghost.style.width = `${rect.width}px`;
    ghost.style.height = `${rect.height}px`;
    ghost.style.transform = `translate(${rect.left}px, ${rect.top}px)`;

    inner = document.createElement('div');
    inner.className = 'pin-ghost-inner';
    inner.style.transformOrigin = `${grabX}px ${grabY}px`;
    if (!motion) inner.style.transition = 'none';

    const extras = (opts.extras ?? []).filter((el) => el !== card).slice(0, 2);
    extras.forEach((el, i) => {
      const c = cloneCard(el);
      c.classList.add('pin-ghost-extra');
      c.style.width = `${rect.width}px`;
      c.style.height = `${rect.height}px`;
      c.style.transform = `rotate(${i === 0 ? -5 : 5}deg) translate(${i === 0 ? -8 : 8}px, ${6 + i * 4}px)`;
      c.style.zIndex = String(-1 - i);
      inner!.appendChild(c);
    });
    inner.appendChild(cloneCard(card));
    if (ids.length > 1) {
      const badge = document.createElement('div');
      badge.className = 'pin-ghost-badge tnum';
      badge.textContent = String(ids.length);
      inner.appendChild(badge);
    }
    ghost.appendChild(inner);
    document.body.appendChild(ghost);
    card.style.opacity = '0.35';

    // Lift on the next frame so the transition runs.
    requestAnimationFrame(() => { if (inner) inner.style.transform = `scale(${lift})`; });
  };

  const setOver = (next: DropTarget | null) => {
    if (sameTarget(over, next)) return;
    over = next;
    opts.onOver(next);
    if (!inner) return;
    if (next?.kind === 'trash') openGenie(); else closeGenie();
    if (next?.kind === 'board') inner.style.transform = `scale(${lift * 0.7})`;
    else inner.style.transform = `scale(${lift})`;
  };

  const cleanup = () => {
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', onUp);
    window.removeEventListener('pointercancel', onCancel);
    window.removeEventListener('keydown', onKey, true);
    document.body.classList.remove('pin-dragging');
    card.style.opacity = '';
  };

  const removeGhost = () => { ghost?.remove(); ghost = null; inner = null; };

  const finish = (target: DropTarget | null) => {
    lastDragEnd = performance.now();
    cleanup();
    if (!ghost || !inner) { removeGhost(); opts.onDrop(target); return; }
    const g = ghost, inr = inner;
    const dest = target ? targetEl(target) : null;
    const dur = motion ? (target?.kind === 'trash' ? 460 : target ? 380 : 320) : 0;

    if (target?.kind === 'trash' && genie) {
      const g = genie;
      genie = null;
      let dropped = false;
      const drop = () => { if (!dropped) { dropped = true; opts.onDrop(target); } };
      g.onAlmostIn = drop;
      g.update(liftedRect(), mouth());
      g.animateTo(1, dur, easeIn, () => { drop(); g.destroy(); removeGhost(); });
      return;
    }
    if (genie) { const g = genie; genie = null; g.destroy(); if (inr) inr.style.visibility = ''; }
    if (target && dest) {
      const r = dest.getBoundingClientRect();
      const cx = r.left + r.width / 2;
      const cy = r.top + r.height / 2;
      g.style.transition = `transform ${dur}ms cubic-bezier(0.4, 0, 1, 1)`;
      inr.style.transition = `transform ${dur}ms cubic-bezier(0.4, 0, 1, 1), opacity ${dur}ms ease-in, filter ${dur}ms linear`;
      g.style.transform = `translate(${cx - grabX}px, ${cy - grabY}px)`;
      inr.style.transform = target.kind === 'trash'
        ? 'scale(0.02) rotate(-24deg) skew(-14deg, 6deg)'
        : 'scale(0.04)';
      inr.style.opacity = '0';
      if (target.kind === 'trash') inr.style.filter = 'saturate(0.6) brightness(0.8)';
      // Fire the action just before the ghost fully vanishes so the trash can gulps as it lands.
      window.setTimeout(() => opts.onDrop(target), Math.max(0, dur - 60));
      window.setTimeout(removeGhost, dur + 20);
    } else {
      g.style.transition = `transform ${dur}ms var(--ease)`;
      inr.style.transition = `transform ${dur}ms var(--ease), opacity ${dur}ms var(--ease)`;
      g.style.transform = `translate(${rect.left}px, ${rect.top}px)`;
      inr.style.transform = 'scale(1)';
      inr.style.filter = '';
      window.setTimeout(() => { removeGhost(); opts.onDrop(null); }, dur + 20);
      if (!dur) { removeGhost(); opts.onDrop(null); }
    }
  };

  const onMove = (ev: PointerEvent) => {
    if (!armed) return;
    const dx = ev.clientX - startX;
    const dy = ev.clientY - startY;
    if (!active) {
      if (Math.hypot(dx, dy) < THRESHOLD) return;
      start();
    }
    px = ev.clientX; py = ev.clientY;
    if (ghost) ghost.style.transform = `translate(${px - grabX}px, ${py - grabY}px)`;
    setOver(targetAt(px, py));
    genie?.update(liftedRect(), mouth());
  };

  const onUp = () => {
    armed = false;
    if (!active) { cleanup(); return; }
    finish(over);
  };

  const onCancel = () => {
    armed = false;
    if (!active) { cleanup(); return; }
    setOver(null);
    finish(null);
  };

  const onKey = (ev: KeyboardEvent) => {
    if (ev.key !== 'Escape' || !active) return;
    ev.stopPropagation();
    ev.preventDefault();
    onCancel();
  };

  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', onUp);
  window.addEventListener('pointercancel', onCancel);
  window.addEventListener('keydown', onKey, true);
  return true;
}
