import { useMemo, useState } from 'react';
import { Plus } from 'lucide-react';
import type { Board } from '@shared/types';
import { Dialog } from './Dialog';

interface Props { open: boolean; title: string; boards: Board[]; counts: Map<string, number>; exclude?: string; onClose: () => void; onPick: (boardId: string) => void; onCreate: (name: string) => Promise<Board> }

/** Pick a board or type a new name; the same list serves "add to" and "move to". */
export function BoardPicker({ open, title, boards, counts, exclude, onClose, onPick, onCreate }: Props) {
  const [query, setQuery] = useState('');
  const q = query.trim().toLowerCase();
  const list = useMemo(() => boards.filter((b) => b.id !== exclude && (!q || b.name.toLowerCase().includes(q))), [boards, exclude, q]);
  const exact = boards.some((b) => b.name.toLowerCase() === q);

  const submit = async () => {
    if (list.length) return onPick(list[0].id);
    if (q && !exact) onPick((await onCreate(query.trim())).id);
  };

  return (
    <Dialog open={open} onClose={() => { setQuery(''); onClose(); }} title={title}>
      <input className="field" placeholder="Find or name a board" value={query} onChange={(e) => setQuery(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void submit(); } }} />
      <div className="mt-2 max-h-[280px] overflow-y-auto">
        {list.map((b) => (
          <button key={b.id} className="row" onClick={() => onPick(b.id)}>
            <span className="flex-1 truncate">{b.name}</span>
            <span className="tnum font-mono text-[11px] text-fg-3">{counts.get(b.id) ?? 0}</span>
          </button>
        ))}
        {q && !exact && (
          <button className="row" onClick={async () => onPick((await onCreate(query.trim())).id)}>
            <Plus size={16} strokeWidth={1.5} className="text-fg-3" />
            <span className="flex-1 truncate">New board “{query.trim()}”</span>
          </button>
        )}
        {!list.length && !q && <p className="px-2 py-3 text-fg-3">No boards yet. Type a name to make one.</p>}
      </div>
    </Dialog>
  );
}
