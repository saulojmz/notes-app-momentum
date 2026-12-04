import { useEffect, useRef, useState, type ReactNode } from 'react';
import clsx from 'clsx';

export interface MenuItem { label: string; onSelect: () => void; danger?: boolean; disabled?: boolean }

interface Props { items: (MenuItem | 'separator')[]; children: ReactNode; align?: 'left' | 'right'; className?: string; label: string }

/** A small popover menu that rises from its trigger. */
export function Menu({ items, children, align = 'right', className, label }: Props) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => { window.removeEventListener('mousedown', onDown); window.removeEventListener('keydown', onKey); };
  }, [open]);
  return (
    <div ref={ref} className={clsx('relative', className)}>
      <button aria-label={label} aria-haspopup="menu" aria-expanded={open} className={clsx('btn btn-ghost btn-icon', open && 'bg-hover text-fg')} onClick={(e) => { e.stopPropagation(); setOpen((o) => !o); }}>{children}</button>
      {open && (
        <div role="menu" className={clsx('rise absolute top-9 z-30 min-w-[180px] rounded-lg border border-line bg-card p-1 shadow-[0_8px_24px_rgba(0,0,0,0.45)]', align === 'right' ? 'right-0' : 'left-0')}>
          {items.map((item, i) => item === 'separator'
            ? <div key={i} className="my-1 h-px bg-line" />
            : <button key={item.label} role="menuitem" disabled={item.disabled} className={clsx('row h-7', item.danger && 'text-danger hover:text-danger', item.disabled && 'opacity-50')} onClick={() => { setOpen(false); item.onSelect(); }}>{item.label}</button>)}
        </div>
      )}
    </div>
  );
}
