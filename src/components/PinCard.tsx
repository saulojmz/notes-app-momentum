import { memo, useState } from 'react';
import clsx from 'clsx';
import { AlertCircle, Check, RotateCw } from 'lucide-react';
import type { Pin } from '@shared/types';
import { pinSrc } from '@/store';

interface Props {
  pin: Pin;
  width: number;
  selected: boolean;
  /** Another card is selected, so every card shows its circle. */
  selecting: boolean;
  onToggle: () => void;
  onClick: (e: React.MouseEvent) => void;
  onContextMenu: (e: React.MouseEvent) => void;
  onOpen: () => void;
  onRetry: () => void;
  onPointerDown: (e: React.PointerEvent) => void;
  onMeasured: (w: number, h: number) => void;
}

function ratio(pin: Pin): number {
  if (pin.width && pin.height) return pin.height / pin.width;
  return pin.status === 'failed' ? 0.72 : 1;
}

export const PinCard = memo(function PinCard({ pin, width, selected, selecting, onToggle, onClick, onContextMenu, onOpen, onRetry, onPointerDown, onMeasured }: Props) {
  const [loaded, setLoaded] = useState(false);
  const height = Math.round(width * ratio(pin));
  const src = pinSrc(pin);
  const caption = pin.title || pin.sourceDomain || '';

  return (
    <div
      role="button"
      tabIndex={0}
      aria-label={pin.title || pin.sourceDomain || 'Pin'}
      aria-selected={selected}
      data-pin-id={pin.id}
      onPointerDown={onPointerDown}
      onClick={onClick}
      onContextMenu={onContextMenu}
      onDoubleClick={onOpen}
      onKeyDown={(e) => { if (e.key === 'Enter') onOpen(); }}
      className={clsx(
        'group relative overflow-hidden rounded-lg bg-card transition-[box-shadow] duration-150',
        selected ? 'shadow-[0_0_0_2px_var(--accent)]' : 'hover:shadow-[0_0_0_1px_var(--line-strong)]',
      )}
      style={{ width, height }}
    >
      {pin.status === 'ready' && src && (
        <img
          src={src}
          alt={pin.title}
          loading="lazy"
          decoding="async"
          draggable={false}
          onLoad={(e) => {
            setLoaded(true);
            const img = e.currentTarget;
            if ((!pin.width || !pin.height) && img.naturalWidth) onMeasured(img.naturalWidth, img.naturalHeight);
          }}
          className={clsx('block h-full w-full object-cover transition-opacity duration-300 ease-out', loaded ? 'opacity-100' : 'opacity-0')}
        />
      )}
      {pin.status === 'pending' && <div className="skeleton absolute inset-0" aria-label="Loading" />}
      {pin.status === 'failed' && (
        <div className="absolute inset-0 flex flex-col gap-2 border border-dashed border-line rounded-lg p-3">
          <div className="flex items-start gap-2">
            <AlertCircle size={16} strokeWidth={1.5} className="mt-0.5 shrink-0 text-fg-3" />
            <div className="min-w-0">
              <p className="line-clamp-2 text-[12px] leading-4 text-fg-2">{pin.error ?? 'Could not save'}</p>
              <p className="truncate font-mono text-[11px] text-fg-3">{pin.sourceDomain ?? ''}</p>
            </div>
          </div>
          <button className="btn mt-auto h-7 self-start px-2 text-[12px]" onClick={(e) => { e.stopPropagation(); onRetry(); }}>
            <RotateCw size={14} strokeWidth={1.5} /> Retry
          </button>
        </div>
      )}
      {pin.status !== 'pending' && (
        <button
          type="button"
          aria-label={selected ? 'Deselect' : 'Select'}
          aria-pressed={selected}
          data-select="1"
          onClick={(e) => { e.stopPropagation(); onToggle(); }}
          onDoubleClick={(e) => e.stopPropagation()}
          className={clsx(
            'absolute z-[1] flex h-5 w-5 items-center justify-center rounded-full border transition-[opacity,background-color,border-color,transform] duration-150',
            // On a failed card the circle takes the alert icon's slot instead of sitting on top of it.
            pin.status === 'failed' ? 'left-[10px] top-[10px]' : 'left-2 top-2',
            selected
              ? 'border-accent bg-accent text-page opacity-100'
              : pin.status === 'failed'
                ? 'border-fg-3 bg-card text-transparent hover:border-fg'
                : 'border-white/80 bg-black/35 text-transparent hover:bg-black/55 hover:border-white',
            selected || selecting ? 'opacity-100' : 'opacity-0 group-hover:opacity-100 focus-visible:opacity-100',
          )}
        >
          <Check size={12} strokeWidth={3} />
        </button>
      )}
      {pin.status === 'ready' && caption && (
        <div data-caption="1" className="pointer-events-none absolute inset-x-0 bottom-0 flex h-9 items-end bg-gradient-to-t from-black/70 to-transparent px-2.5 pb-2 opacity-0 transition-opacity duration-150 group-hover:opacity-100">
          <span className="truncate text-[12px] text-white/90">{caption}</span>
        </div>
      )}
    </div>
  );
});
