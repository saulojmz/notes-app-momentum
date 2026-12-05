import { forwardRef } from 'react';
import { CheckSquare, MoreHorizontal, Search, X } from 'lucide-react';
import type { Board } from '@shared/types';
import { useStash } from '@/store';
import { api, revealLabel } from '@/lib/api';
import { Menu } from './Menu';

interface Props { board: Board | null; count: number; selectedCount: number; onRename: () => void; onDeleteBoard: () => void; onDeleteSelected: () => void; onMoveSelected: () => void }

export const TopBar = forwardRef<HTMLInputElement, Props>(function TopBar({ board, count, selectedCount, onRename, onDeleteBoard, onDeleteSelected, onMoveSelected }, searchRef) {
  const search = useStash((s) => s.search);
  const setSearch = useStash((s) => s.setSearch);
  const selectMode = useStash((s) => s.selectMode);
  const setSelectMode = useStash((s) => s.setSelectMode);
  const title = board ? board.name : 'All pins';

  return (
    <header className="drag-region flex h-14 shrink-0 items-center gap-3 px-6">
      <div className="no-drag flex min-w-0 items-center gap-2">
        <h1 className="truncate text-[15px] font-medium text-fg" onDoubleClick={board ? onRename : undefined}>{title}</h1>
        <span className="tnum font-mono text-[12px] text-fg-3">{count}</span>
        {board && (
          <Menu label="Board actions" className="-ml-1" align="left" items={[
            { label: 'Rename', onSelect: onRename },
            { label: revealLabel(), onSelect: () => void api().revealPath(board.folder) },
            'separator',
            { label: 'Move board to Trash', danger: true, onSelect: onDeleteBoard },
          ]}>
            <MoreHorizontal size={16} strokeWidth={1.5} />
          </Menu>
        )}
      </div>

      <div className="no-drag relative ml-auto w-[260px]">
        <Search size={14} strokeWidth={1.5} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-fg-3" />
        <input ref={searchRef} className="field pl-8 pr-7" placeholder="Search" value={search} onChange={(e) => setSearch(e.target.value)} onKeyDown={(e) => { if (e.key === 'Escape') { setSearch(''); (e.target as HTMLInputElement).blur(); } }} aria-label="Search pins" />
        {search && <button className="absolute right-1.5 top-1/2 flex h-5 w-5 -translate-y-1/2 items-center justify-center rounded-sm text-fg-3 hover:text-fg" aria-label="Clear search" onClick={() => setSearch('')}><X size={14} strokeWidth={1.5} /></button>}
      </div>

      {selectMode ? (
        <div className="no-drag rise flex items-center gap-1 rounded-lg border border-line bg-card py-0.5 pl-3 pr-1">
          <span className="tnum text-fg-2">{selectedCount === 0 ? 'Select pins' : `${selectedCount} selected`}</span>
          <button className="btn btn-ghost h-7 px-2" disabled={!selectedCount} onClick={onMoveSelected}>Move to…</button>
          <button className="btn btn-ghost btn-danger h-7 px-2" disabled={!selectedCount} onClick={onDeleteSelected}>Trash</button>
          <button className="btn btn-primary ml-1 h-7 px-2.5" onClick={() => setSelectMode(false)}>Done</button>
        </div>
      ) : (
        <button className="btn no-drag" disabled={count === 0} onClick={() => setSelectMode(true)} aria-pressed={false}>
          <CheckSquare size={15} strokeWidth={1.5} /> Select
        </button>
      )}
    </header>
  );
});
