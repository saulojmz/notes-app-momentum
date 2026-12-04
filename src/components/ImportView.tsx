import { useMemo, useState } from 'react';
import { Bookmark, FolderOpen, RotateCw } from 'lucide-react';
import type { Pin } from '@shared/types';
import { useStash } from '@/store';
import { api, modKey } from '@/lib/api';
import { inputsFromText, parsePayload } from '@/lib/clipboard';
import { BOOKMARKLET_HREF } from '@/lib/bookmarklet';

interface Props { failed: Pin[]; pending: Pin[] }

/** Every door into Stash on one page. All of them end in the same queue. */
export function ImportView({ failed, pending }: Props) {
  const boards = useStash((s) => s.boards);
  const addItems = useStash((s) => s.addItems);
  const retryPins = useStash((s) => s.retryPins);
  const deletePins = useStash((s) => s.deletePins);
  const toast = useStash((s) => s.toast);
  const setView = useStash((s) => s.setView);
  const [text, setText] = useState('');
  const [boardId, setBoardId] = useState<string>('');
  const items = useMemo(() => inputsFromText(text), [text]);
  const payload = useMemo(() => parsePayload(text), [text]);
  const boardName = new Map(boards.map((b) => [b.id, b.name]));

  const submit = async () => {
    if (!items.length) return;
    await addItems(items, items.length === 1 ? '1 link' : `${items.length} links`, boardId || undefined);
    setText('');
  };

  const importFolder = async () => {
    const folder = await api().pickFolder();
    if (!folder) return;
    const name = folder.split(/[\\/]/).filter(Boolean).pop() ?? 'Imported';
    const existing = boards.find((b) => b.name.toLowerCase() === name.toLowerCase());
    const board = existing ?? (await useStash.getState().createBoard(name));
    await addItems([{ kind: 'path', path: folder }], `the folder “${name}”`, board.id);
    setView({ kind: 'board', id: board.id });
  };

  const copyBookmarklet = async () => {
    await navigator.clipboard.writeText(BOOKMARKLET_HREF);
    toast('Bookmarklet copied. Make a new bookmark and paste it as the address');
  };

  return (
    <div className="mx-auto w-full max-w-[720px] pb-16">
      <h1 className="text-[22px] font-medium leading-7 text-fg">Import</h1>
      <p className="mt-1 text-fg-2">Anything that reaches Stash goes through one queue. Images are copied into your library as files, with the page they came from remembered.</p>

      <section className="mt-10">
        <h2 className="text-[15px] font-medium text-fg">Paste links</h2>
        <p className="mt-1 text-fg-2">One link per line, or any text with links in it. Pin, post, Are.na block and plain image links all work. Stash fetches the main image of each page.</p>
        <textarea
          className="field mt-3 min-h-[120px] font-mono text-[12px]"
          placeholder={'https://www.pinterest.com/pin/…\nhttps://x.com/…/status/…\nhttps://www.are.na/block/…'}
          value={text}
          onChange={(e) => setText(e.target.value)}
          spellCheck={false}
        />
        <div className="mt-3 flex items-center gap-2">
          <select className="field w-auto min-w-[180px] pr-8" value={boardId} onChange={(e) => setBoardId(e.target.value)} aria-label="Board">
            <option value="">Choose board when adding</option>
            {boards.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
          </select>
          <button className="btn btn-primary" disabled={!items.length} onClick={() => void submit()}>
            {payload ? `Add ${items.length} from ${(() => { try { return new URL(payload.source).hostname.replace(/^www\./, ''); } catch { return 'page'; } })()}` : items.length ? `Add ${items.length} ${items.length === 1 ? 'link' : 'links'}` : 'Add links'}
          </button>
          <span className="tnum ml-auto font-mono text-[11px] text-fg-3">{text.trim() && !items.length ? 'No links found' : ''}</span>
        </div>
      </section>

      <section className="mt-12">
        <h2 className="text-[15px] font-medium text-fg">From your browser</h2>
        <p className="mt-1 text-fg-2">
          Drag this button to your bookmarks bar. On any page, including a Pinterest board or your X bookmarks while you are logged in, click it: it copies every large image on the page with its link. Then switch back to Stash and paste. Pages that load as you scroll only give what has loaded, so scroll to the bottom first.
        </p>
        <div className="mt-4 flex items-center gap-3">
          <a
            href={BOOKMARKLET_HREF}
            draggable
            onClick={(e) => { e.preventDefault(); toast('Drag this to your bookmarks bar instead of clicking it here'); }}
            className="btn cursor-grab active:cursor-grabbing"
            title="Drag me to your bookmarks bar"
          >
            <Bookmark size={16} strokeWidth={1.5} /> Save to Stash
          </a>
          <button className="btn btn-ghost" onClick={() => void copyBookmarklet()}>Copy as text instead</button>
        </div>
        <ol className="mt-4 space-y-1 text-fg-2">
          <li className="flex gap-3"><span className="tnum w-4 shrink-0 font-mono text-[11px] text-fg-3 leading-5">1</span>Open the board, bookmarks page or channel in your browser and scroll to the end.</li>
          <li className="flex gap-3"><span className="tnum w-4 shrink-0 font-mono text-[11px] text-fg-3 leading-5">2</span>Click Save to Stash in your bookmarks bar. A note at the bottom says how many images it copied.</li>
          <li className="flex gap-3"><span className="tnum w-4 shrink-0 font-mono text-[11px] text-fg-3 leading-5">3</span>Come back to Stash. A bar at the top offers to add them to a board, or press <span className="kbd">{modKey()}V</span> on any board.</li>
        </ol>
      </section>

      <section className="mt-12">
        <h2 className="text-[15px] font-medium text-fg">A folder of images</h2>
        <p className="mt-1 text-fg-2">The folder becomes a board with the same name. You can also drop a folder on any board in the sidebar.</p>
        <button className="btn mt-4" onClick={() => void importFolder()}><FolderOpen size={16} strokeWidth={1.5} /> Choose folder</button>
      </section>

      {(failed.length > 0 || pending.length > 0) && (
        <section className="mt-12">
          <div className="flex items-center justify-between">
            <h2 className="text-[15px] font-medium text-fg">
              {pending.length > 0 && <span>{pending.length} loading</span>}
              {pending.length > 0 && failed.length > 0 && <span className="text-fg-3"> · </span>}
              {failed.length > 0 && <span>{failed.length} could not be saved</span>}
            </h2>
            {failed.length > 0 && (
              <div className="flex gap-2">
                <button className="btn" onClick={() => void retryPins(failed.map((p) => p.id))}><RotateCw size={16} strokeWidth={1.5} /> Retry all</button>
                <button className="btn btn-ghost" onClick={() => void deletePins(failed.map((p) => p.id))}>Remove all</button>
              </div>
            )}
          </div>
          <ul className="mt-3 divide-y divide-line rounded-lg border border-line">
            {failed.map((p) => (
              <li key={p.id} className="flex h-10 items-center gap-3 px-3">
                <span className="w-[200px] shrink-0 truncate text-fg">{p.title || p.sourceDomain || 'Untitled'}</span>
                <span className="min-w-0 flex-1 truncate text-fg-3">{p.error}</span>
                <span className="w-[120px] shrink-0 truncate text-[12px] text-fg-3">{boardName.get(p.boardId)}</span>
                {p.sourceUrl && <button className="btn btn-ghost h-7 px-2 text-[12px]" onClick={() => void api().openExternal(p.sourceUrl!)}>Open</button>}
                <button className="btn btn-ghost h-7 px-2 text-[12px]" onClick={() => void retryPins([p.id])}>Retry</button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
