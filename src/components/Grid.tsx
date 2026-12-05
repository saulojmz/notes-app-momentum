import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { Pin } from '@shared/types';
import { useStash } from '@/store';
import { beginPinDrag, justDragged } from '@/lib/pinDrag';
import { PinCard } from './PinCard';

const GAP = 12;
const MIN_COL = 216;

interface Props { pins: Pin[]; padTop?: number }

/** Shortest-column masonry. Aspect ratios are known, so layout never jumps when images arrive. */
export function Grid({ pins, padTop = 0 }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const selection = useStash((s) => s.selection);
  const select = useStash((s) => s.select);
  const clearSelection = useStash((s) => s.clearSelection);
  const openViewer = useStash((s) => s.openViewer);
  const retryPins = useStash((s) => s.retryPins);
  const updatePin = useStash((s) => s.updatePin);
  const setPinDrag = useStash((s) => s.setPinDrag);
  const deletePins = useStash((s) => s.deletePins);
  const movePins = useStash((s) => s.movePins);
  const pulseTrash = useStash((s) => s.pulseTrash);
  const setContextMenu = useStash((s) => s.setContextMenu);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    ro.observe(el);
    setWidth(el.clientWidth);
    return () => ro.disconnect();
  }, []);

  const cols = Math.max(1, Math.floor((width + GAP) / (MIN_COL + GAP)));
  const colWidth = width ? Math.floor((width - GAP * (cols - 1)) / cols) : MIN_COL;

  const columns = useMemo(() => {
    const heights = new Array(cols).fill(0) as number[];
    const buckets: Pin[][] = Array.from({ length: cols }, () => []);
    for (const pin of pins) {
      let i = 0;
      for (let c = 1; c < cols; c++) if (heights[c] < heights[i]) i = c;
      buckets[i].push(pin);
      const r = pin.width && pin.height ? pin.height / pin.width : pin.status === 'failed' ? 0.72 : 1;
      heights[i] += colWidth * r + GAP;
    }
    return buckets;
  }, [pins, cols, colWidth]);

  const ordered = useMemo(() => pins.map((p) => p.id), [pins]);
  const selectedSet = useMemo(() => new Set(selection), [selection]);

  const onCardClick = useCallback((pin: Pin, e: React.MouseEvent) => {
    e.stopPropagation();
    if (justDragged()) return;
    if (e.shiftKey) select(pin.id, 'range', ordered);
    else if (e.metaKey || e.ctrlKey) select(pin.id, 'toggle', ordered);
    else if (pin.status === 'ready' && selectedSet.size <= 1) { select(pin.id, 'replace', ordered); openViewer(pin.id); }
    else select(pin.id, 'replace', ordered);
  }, [select, ordered, selectedSet, openViewer]);

  const onContextMenu = useCallback((pin: Pin, e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (pin.status === 'pending') return;
    const ids = selectedSet.has(pin.id) ? [...selectedSet] : [pin.id];
    if (!selectedSet.has(pin.id)) select(pin.id, 'replace', ordered);
    setContextMenu({ x: e.clientX, y: e.clientY, ids });
  }, [selectedSet, select, ordered, setContextMenu]);

  const onPointerDown = useCallback((pin: Pin, e: React.PointerEvent) => {
    if (pin.status === 'pending') return;
    const card = e.currentTarget as HTMLElement;
    const ids = selectedSet.has(pin.id) ? [...selectedSet] : [pin.id];
    const root = ref.current;
    const extras = ids.length > 1 && root
      ? ids.filter((id) => id !== pin.id).map((id) => root.querySelector<HTMLElement>(`[data-pin-id="${CSS.escape(id)}"]`)).filter((el): el is HTMLElement => !!el)
      : [];
    beginPinDrag(e, {
      ids,
      card,
      extras,
      onOver: (over) => setPinDrag({ ids, over }),
      onDrop: (target) => {
        setPinDrag(null);
        if (!target) return;
        if (target.kind === 'trash') { pulseTrash(); void deletePins(ids); return; }
        const { pins: all } = useStash.getState();
        const moving = ids.filter((id) => all[id] && all[id].boardId !== target.id);
        if (moving.length) void movePins(moving, target.id);
      },
    });
  }, [selectedSet, setPinDrag, deletePins, movePins, pulseTrash]);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const onDown = (e: MouseEvent) => { if (e.target === el || (e.target as HTMLElement).dataset.gridbg) clearSelection(); };
    el.addEventListener('mousedown', onDown);
    return () => el.removeEventListener('mousedown', onDown);
  }, [clearSelection]);

  return (
    <div ref={ref} className="w-full" style={{ paddingTop: padTop }}>
      <div className="flex items-start" style={{ gap: GAP }} data-gridbg="1">
        {columns.map((col, i) => (
          <div key={i} className="flex flex-col" style={{ gap: GAP, width: colWidth }} data-gridbg="1">
            {col.map((pin) => (
              <PinCard
                key={pin.id}
                pin={pin}
                width={colWidth}
                selected={selectedSet.has(pin.id)}
                selecting={selectedSet.size > 0}
                onToggle={() => select(pin.id, 'toggle', ordered)}
                onClick={(e) => onCardClick(pin, e)}
                onContextMenu={(e) => onContextMenu(pin, e)}
                onOpen={() => pin.status === 'ready' && openViewer(pin.id)}
                onRetry={() => void retryPins([pin.id])}
                onPointerDown={(e) => onPointerDown(pin, e)}
                onMeasured={(w, h) => void updatePin(pin.id, { width: w, height: h })}
              />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
