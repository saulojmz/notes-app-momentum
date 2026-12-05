import { useEffect, useState } from 'react';
import clsx from 'clsx';
import { Trash2 } from 'lucide-react';
import { useStash } from '@/store';

interface Props { onClick: () => void }

/** Drop target in the corner of the board. Pins dragged here go to the system Trash. */
export function TrashCan({ onClick }: Props) {
  const drag = useStash((s) => s.pinDrag);
  const pulse = useStash((s) => s.trashPulse);
  const selected = useStash((s) => s.selection.length);
  const [gulping, setGulping] = useState(false);

  useEffect(() => {
    if (!pulse) return;
    setGulping(true);
    const t = window.setTimeout(() => setGulping(false), 420);
    return () => window.clearTimeout(t);
  }, [pulse]);

  const dragging = !!drag;
  const over = drag?.over?.kind === 'trash';
  const label = over ? 'Release to delete' : dragging ? 'Drag here to delete' : selected ? `Delete ${selected} selected` : 'Trash';

  return (
    <button
      type="button"
      data-drop-trash="1"
      aria-label={label}
      title={dragging ? undefined : 'Drag pins here to delete them'}
      onClick={onClick}
      className={clsx(
        'absolute bottom-6 right-6 z-10 flex h-10 w-10 items-center justify-center rounded-full border bg-card transition-[transform,box-shadow,border-color,color,background-color] duration-200 ease-out',
        over
          ? 'scale-110 border-transparent bg-raised text-danger shadow-[0_0_0_2px_var(--danger),0_12px_32px_rgba(0,0,0,0.5)]'
          : dragging
            ? 'scale-105 border-line-strong text-fg shadow-[0_12px_32px_rgba(0,0,0,0.5)]'
            : 'border-line text-fg-3 shadow-[0_8px_24px_rgba(0,0,0,0.35)] hover:border-line-strong hover:text-fg',
        gulping && 'gulp',
      )}
    >
      <Trash2 size={16} strokeWidth={1.5} />
    </button>
  );
}
