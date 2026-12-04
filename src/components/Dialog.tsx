import { useEffect, useRef, useState, type ReactNode } from 'react';
import clsx from 'clsx';

interface DialogProps { open: boolean; onClose: () => void; title?: string; children: ReactNode; width?: number }

/** One quiet overlay for every interruption. Esc closes, click outside closes. */
export function Dialog({ open, onClose, title, children, width = 380 }: DialogProps) {
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } };
    window.addEventListener('keydown', onKey, true);
    const first = panel.current?.querySelector<HTMLElement>('input, textarea, button');
    first?.focus();
    return () => window.removeEventListener('keydown', onKey, true);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fade fixed inset-0 z-40 flex items-start justify-center bg-black/50 pt-[18vh]" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div ref={panel} role="dialog" aria-modal="true" aria-label={title} style={{ width }} className="rise rounded-xl border border-line bg-card p-4 shadow-[0_16px_48px_rgba(0,0,0,0.5)]">
        {title && <h2 className="mb-3 text-[15px] font-medium text-fg">{title}</h2>}
        {children}
      </div>
    </div>
  );
}

interface PromptProps { open: boolean; title: string; placeholder?: string; initial?: string; confirm: string; onClose: () => void; onSubmit: (value: string) => void }

export function PromptDialog({ open, title, placeholder, initial = '', confirm, onClose, onSubmit }: PromptProps) {
  const [value, setValue] = useState(initial);
  useEffect(() => { if (open) setValue(initial); }, [open, initial]);
  return (
    <Dialog open={open} onClose={onClose} title={title}>
      <form onSubmit={(e) => { e.preventDefault(); if (value.trim()) onSubmit(value.trim()); }}>
        <input className="field" value={value} placeholder={placeholder} onChange={(e) => setValue(e.target.value)} onFocus={(e) => e.target.select()} />
        <div className="mt-4 flex justify-end gap-2">
          <button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button>
          <button type="submit" className="btn btn-primary" disabled={!value.trim()}>{confirm}</button>
        </div>
      </form>
    </Dialog>
  );
}

interface ConfirmProps { open: boolean; title: string; detail?: string; confirm: string; danger?: boolean; onClose: () => void; onConfirm: () => void }

export function ConfirmDialog({ open, title, detail, confirm, danger, onClose, onConfirm }: ConfirmProps) {
  return (
    <Dialog open={open} onClose={onClose} title={title}>
      {detail && <p className="text-fg-2">{detail}</p>}
      <div className="mt-4 flex justify-end gap-2">
        <button className="btn btn-ghost" onClick={onClose}>Cancel</button>
        <button className={clsx('btn', danger ? 'btn-danger' : 'btn-primary')} onClick={onConfirm} autoFocus>{confirm}</button>
      </div>
    </Dialog>
  );
}
