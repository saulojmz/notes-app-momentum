import { useState } from 'react';
import clsx from 'clsx';
import { Download, LayoutGrid, Plus, Settings } from 'lucide-react';
import { useStash, type View } from '@/store';
import { inputsFromDataTransfer, isExternalDrag } from '@/lib/clipboard';
import { isMac } from '@/lib/api';

interface Props { counts: Map<string, number>; total: number; failed: number }

export function Sidebar({ counts, total, failed }: Props) {
  const boards = useStash((s) => s.boards);
  const view = useStash((s) => s.view);
  const setView = useStash((s) => s.setView);
  const setNewBoardOpen = useStash((s) => s.setNewBoardOpen);
  const addItems = useStash((s) => s.addItems);
  const movePins = useStash((s) => s.movePins);
  const [dropId, setDropId] = useState<string | null>(null);

  const is = (v: View) => (view.kind === v.kind && (v.kind !== 'board' || (view.kind === 'board' && view.id === v.id)));

  const onDrop = async (e: React.DragEvent, boardId: string) => {
    e.preventDefault();
    e.stopPropagation();
    setDropId(null);
    const internal = e.dataTransfer.getData('application/x-stash-pins');
    if (internal) return movePins(JSON.parse(internal) as string[], boardId);
    const items = await inputsFromDataTransfer(e.dataTransfer);
    await addItems(items, undefined, boardId);
  };

  return (
    <aside className={clsx('flex h-full w-[240px] shrink-0 flex-col border-r border-line bg-rail', isMac() ? 'pt-[44px]' : 'pt-3')}>
      <div className={clsx('drag-region absolute left-0 top-0 h-[44px] w-[240px]', !isMac() && 'hidden')} />
      <div className="px-3">
        <div className="mb-2 flex h-8 items-center justify-between px-2">
          <span className="text-[15px] font-medium text-fg">Stash</span>
          <span className="tnum font-mono text-[11px] text-fg-3">{total}</span>
        </div>
        <button className="row" data-active={is({ kind: 'all' })} onClick={() => setView({ kind: 'all' })}>
          <LayoutGrid size={16} strokeWidth={1.5} className="text-fg-3" />
          <span className="flex-1">All pins</span>
        </button>
      </div>

      <div className="mt-6 flex items-center justify-between px-5 pb-2">
        <span className="text-[12px] text-fg-3">Boards</span>
        <button className="btn btn-ghost -mr-2 h-6 w-6 justify-center px-0" aria-label="New board" title="New board (⌘N)" onClick={() => setNewBoardOpen(true)}>
          <Plus size={16} strokeWidth={1.5} />
        </button>
      </div>
      <nav className="flex-1 overflow-y-auto px-3" aria-label="Boards">
        {boards.length === 0 && (
          <p className="px-2 py-1 text-[12px] leading-5 text-fg-3">No boards yet</p>
        )}
        {boards.map((b) => (
          <button
            key={b.id}
            className="row mb-0.5"
            data-active={is({ kind: 'board', id: b.id })}
            data-drop={dropId === b.id}
            onClick={() => setView({ kind: 'board', id: b.id })}
            onDragOver={(e) => { if (isExternalDrag(e.dataTransfer) || e.dataTransfer.types.includes('application/x-stash-pins')) { e.preventDefault(); e.stopPropagation(); e.dataTransfer.dropEffect = 'copy'; if (dropId !== b.id) setDropId(b.id); } }}
            onDragLeave={() => setDropId((d) => (d === b.id ? null : d))}
            onDrop={(e) => void onDrop(e, b.id)}
          >
            <span className="flex-1 truncate">{b.name}</span>
            <span className="tnum font-mono text-[11px] text-fg-3">{counts.get(b.id) ?? 0}</span>
          </button>
        ))}
      </nav>

      <div className="border-t border-line p-3">
        <button className="row" data-active={is({ kind: 'import' })} onClick={() => setView({ kind: 'import' })}>
          <Download size={16} strokeWidth={1.5} className="text-fg-3" />
          <span className="flex-1">Import</span>
          {failed > 0 && <span className="tnum font-mono text-[11px] text-danger" title={`${failed} failed`}>{failed}</span>}
        </button>
        <button className="row" data-active={is({ kind: 'settings' })} onClick={() => setView({ kind: 'settings' })}>
          <Settings size={16} strokeWidth={1.5} className="text-fg-3" />
          <span className="flex-1">Settings</span>
        </button>
      </div>
    </aside>
  );
}
