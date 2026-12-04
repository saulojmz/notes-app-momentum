import { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, ExternalLink, FolderOpen, X } from 'lucide-react';
import type { Pin } from '@shared/types';
import { pinSrc, useStash } from '@/store';
import { api, isMac } from '@/lib/api';
import { formatBytes, formatDate } from '@/lib/format';
import { Menu } from './Menu';

interface Props { pins: Pin[]; onDelete: (ids: string[]) => void }

/** Full-window look at one pin, with the facts about it underneath and arrows through the current list. */
export function Viewer({ pins, onDelete }: Props) {
  const viewerId = useStash((s) => s.viewerId);
  const openViewer = useStash((s) => s.openViewer);
  const boards = useStash((s) => s.boards);
  const updatePin = useStash((s) => s.updatePin);
  const askMove = useStash((s) => s.askMove);
  const index = useMemo(() => pins.findIndex((p) => p.id === viewerId), [pins, viewerId]);
  const pin = index >= 0 ? pins[index] : null;
  const [title, setTitle] = useState('');
  useEffect(() => { setTitle(pin?.title ?? ''); }, [pin?.id, pin?.title]);

  const step = (d: number) => {
    const ready = pins.filter((p) => p.status === 'ready');
    const i = ready.findIndex((p) => p.id === viewerId);
    const next = ready[(i + d + ready.length) % ready.length];
    if (next) openViewer(next.id);
  };

  useEffect(() => {
    if (!pin) return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).tagName === 'INPUT') return;
      if (e.key === 'Escape') openViewer(null);
      else if (e.key === 'ArrowRight') step(1);
      else if (e.key === 'ArrowLeft') step(-1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  if (!pin) return null;
  const board = boards.find((b) => b.id === pin.boardId);
  const src = pinSrc(pin, true);
  const commitTitle = () => { if (title.trim() !== pin.title) void updatePin(pin.id, { title: title.trim() }); };

  return (
    <div className="fade fixed inset-0 z-30 flex flex-col bg-[rgba(20,20,21,0.95)] backdrop-blur-sm" onClick={() => openViewer(null)}>
      <div className={`flex h-14 shrink-0 items-center justify-between pr-4 ${isMac() ? 'pl-20' : 'pl-4'}`} onClick={(e) => e.stopPropagation()}>
        <span className="tnum font-mono text-[12px] text-fg-3">{index + 1} / {pins.length}</span>
        <div className="flex items-center gap-1">
          {pin.sourceUrl && (
            <button className="btn btn-ghost" onClick={() => void api().openExternal(pin.sourceUrl!)}>
              <ExternalLink size={16} strokeWidth={1.5} /> Open source
            </button>
          )}
          <Menu label="More" items={[
            { label: isMac() ? 'Show in Finder' : 'Show folder', onSelect: () => { if (pin.file) void api().revealPath(pin.file); } },
            { label: 'Move to board…', onSelect: () => askMove([pin.id]) },
            'separator',
            { label: 'Move to Trash', danger: true, onSelect: () => onDelete([pin.id]) },
          ]}><FolderOpen size={16} strokeWidth={1.5} /></Menu>
          <button className="btn btn-ghost btn-icon" aria-label="Close" onClick={() => openViewer(null)}><X size={16} strokeWidth={1.5} /></button>
        </div>
      </div>

      <div className="relative flex min-h-0 flex-1 items-center justify-center px-16">
        {src && <img src={src} alt={pin.title} className="max-h-full max-w-full rounded object-contain shadow-[0_24px_64px_rgba(0,0,0,0.5)]" onClick={(e) => e.stopPropagation()} draggable={false} />}
        <button className="btn btn-ghost btn-icon absolute left-4 top-1/2 -translate-y-1/2" aria-label="Previous" onClick={(e) => { e.stopPropagation(); step(-1); }}><ChevronLeft size={18} strokeWidth={1.5} /></button>
        <button className="btn btn-ghost btn-icon absolute right-4 top-1/2 -translate-y-1/2" aria-label="Next" onClick={(e) => { e.stopPropagation(); step(1); }}><ChevronRight size={18} strokeWidth={1.5} /></button>
      </div>

      <div className="flex h-20 shrink-0 items-center justify-between gap-6 px-6" onClick={(e) => e.stopPropagation()}>
        <div className="min-w-0 flex-1">
          <input
            className="h-7 w-full max-w-[560px] rounded bg-transparent px-1 -mx-1 text-[15px] text-fg placeholder:text-fg-3 hover:bg-hover focus:bg-raised"
            placeholder="Add a title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            onBlur={commitTitle}
            onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
          />
          <p className="mt-0.5 truncate text-[12px] text-fg-3">
            {board?.name}
            {pin.sourceDomain && <> · {pin.sourceDomain}</>}
          </p>
        </div>
        <p className="tnum shrink-0 font-mono text-[12px] text-fg-3">
          {pin.width && pin.height ? `${pin.width} × ${pin.height}` : ''}{pin.bytes ? ` · ${formatBytes(pin.bytes)}` : ''} · {formatDate(pin.addedAt)}
        </p>
      </div>
    </div>
  );
}
