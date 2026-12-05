import { useLayoutEffect, useRef, useState } from 'react';
import clsx from 'clsx';
import type { MenuItem } from './Menu';

interface Props { x: number; y: number; items: (MenuItem | 'separator')[]; onClose: () => void }

/** A menu at the pointer. Same vocabulary as the popover menu, placed where you clicked and kept on screen. */
export function ContextMenu({ x, y, items, onClose }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ left: x, top: y });

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    setPos({ left: Math.max(8, Math.min(x, window.innerWidth - r.width - 8)), top: Math.max(8, Math.min(y, window.innerHeight - r.height - 8)) });
  }, [x, y]);

  useLayoutEffect(() => {
    const onDown = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) onClose(); };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } };
    const onAway = () => onClose();
    window.addEventListener('mousedown', onDown, true);
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('blur', onAway);
    window.addEventListener('wheel', onAway, { passive: true });
    window.addEventListener('resize', onAway);
    return () => {
      window.removeEventListener('mousedown', onDown, true);
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('blur', onAway);
      window.removeEventListener('wheel', onAway);
      window.removeEventListener('resize', onAway);
    };
  }, [onClose]);

  return (
    <div ref={ref} role="menu" style={pos} onContextMenu={(e) => e.preventDefault()}
      className="rise fixed z-40 min-w-[200px] rounded-lg border border-line bg-card p-1 shadow-[0_8px_24px_rgba(0,0,0,0.45)]">
      {items.map((item, i) => item === 'separator'
        ? <div key={i} className="my-1 h-px bg-line" />
        : <button key={item.label} role="menuitem" disabled={item.disabled}
            className={clsx('row h-7', item.danger && 'text-danger hover:text-danger', item.disabled && 'opacity-50')}
            onClick={() => { onClose(); item.onSelect(); }}>{item.label}</button>)}
    </div>
  );
}
