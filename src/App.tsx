import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { PICK_A_BOARD, useStash, visiblePins } from '@/store';
import { api, revealLabel } from '@/lib/api';
import { inputsFromDataTransfer, inputsFromText, isExternalDrag } from '@/lib/clipboard';
import { Sidebar } from '@/components/Sidebar';
import { TopBar } from '@/components/TopBar';
import { Grid } from '@/components/Grid';
import { Viewer } from '@/components/Viewer';
import { ImportView } from '@/components/ImportView';
import { SettingsView } from '@/components/SettingsView';
import { EmptyBoard, FirstRun, NoResults } from '@/components/Empty';
import { BoardPicker } from '@/components/BoardPicker';
import { ConfirmDialog, PromptDialog } from '@/components/Dialog';
import { Toasts } from '@/components/Toasts';
import { TrashCan } from '@/components/TrashCan';
import { ContextMenu } from '@/components/ContextMenu';

export default function App() {
  const s = useStash();
  const { loaded, boards, pins, view, search, selection } = s;
  const [dragging, setDragging] = useState(false);
  const [renameOpen, setRenameOpen] = useState(false);
  const [confirm, setConfirm] = useState<{ kind: 'pins'; ids: string[] } | { kind: 'board'; id: string } | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const dragDepth = useRef(0);

  useEffect(() => {
    void s.load();
    const off = api().onEvent((e) => useStash.getState().apply(e));
    const onFocus = () => void useStash.getState().checkClipboard();
    window.addEventListener('focus', onFocus);
    onFocus();
    return () => { off(); window.removeEventListener('focus', onFocus); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const list = useMemo(() => visiblePins({ pins, boards, view, search }), [pins, boards, view, search]);
  const counts = useMemo(() => { const m = new Map<string, number>(); for (const p of Object.values(pins)) m.set(p.boardId, (m.get(p.boardId) ?? 0) + 1); return m; }, [pins]);
  const all = useMemo(() => Object.values(pins), [pins]);
  const failed = useMemo(() => all.filter((p) => p.status === 'failed').sort((a, b) => (a.addedAt < b.addedAt ? 1 : -1)), [all]);
  const pending = useMemo(() => all.filter((p) => p.status === 'pending'), [all]);
  const board = view.kind === 'board' ? boards.find((b) => b.id === view.id) ?? null : null;
  const gridView = view.kind === 'all' || view.kind === 'board';

  // Drops anywhere in the window --------------------------------------------
  const onDragEnter = useCallback((e: React.DragEvent) => {
    if (!isExternalDrag(e.dataTransfer)) return;
    e.preventDefault();
    dragDepth.current++;
    setDragging(true);
  }, []);
  const onDragOver = useCallback((e: React.DragEvent) => {
    if (!isExternalDrag(e.dataTransfer)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
  }, []);
  const onDragLeave = useCallback(() => {
    dragDepth.current = Math.max(0, dragDepth.current - 1);
    if (dragDepth.current === 0) setDragging(false);
  }, []);
  const onDrop = useCallback(async (e: React.DragEvent) => {
    dragDepth.current = 0;
    setDragging(false);
    if (!isExternalDrag(e.dataTransfer)) return;
    e.preventDefault();
    const items = await inputsFromDataTransfer(e.dataTransfer);
    await useStash.getState().addItems(items);
  }, []);

  // Paste and keys ---------------------------------------------------------------
  useEffect(() => {
    const isEditable = (t: EventTarget | null) => t instanceof HTMLElement && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable);
    const onPaste = async (e: ClipboardEvent) => {
      if (isEditable(e.target) || !e.clipboardData) return;
      const st = useStash.getState();
      if (st.view.kind === 'import' || st.view.kind === 'settings') st.setView({ kind: 'all' });
      const files = Array.from(e.clipboardData.files).filter((f) => f.type.startsWith('image/'));
      if (files.length) {
        e.preventDefault();
        const items = await Promise.all(files.map(async (f) => ({ kind: 'bytes' as const, data: new Uint8Array(await f.arrayBuffer()), mime: f.type, name: f.name !== 'image.png' ? f.name : undefined })));
        return useStash.getState().addItems(items, files.length === 1 ? 'the pasted image' : `${files.length} pasted images`);
      }
      const text = e.clipboardData.getData('text/plain');
      if (!text) return;
      e.preventDefault();
      const items = inputsFromText(text);
      await useStash.getState().addItems(items, items.length === 1 ? '1 link' : `${items.length} links`);
      if (st.clipboardOffer?.text === text) st.dismissClipboard();
    };
    const onKey = (e: KeyboardEvent) => {
      const st = useStash.getState();
      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.key.toLowerCase() === 'n') { e.preventDefault(); st.setNewBoardOpen(true); return; }
      if (mod && e.key.toLowerCase() === 'f') { e.preventDefault(); searchRef.current?.focus(); searchRef.current?.select(); return; }
      if (mod && e.key.toLowerCase() === 'i') { e.preventDefault(); st.setView({ kind: 'import' }); return; }
      if (isEditable(e.target)) return;
      if (mod && !e.shiftKey && e.key.toLowerCase() === 'z') { e.preventDefault(); void st.undo(); return; }
      if (e.key === ' ' && !mod && !e.altKey && (st.viewerId || st.selection.length)) { e.preventDefault(); st.quickLook(); return; }
      if (mod && e.key.toLowerCase() === 'a' && st.selectMode) {
        e.preventDefault();
        st.selectAll(visiblePins(st).filter((p) => p.status !== 'pending').map((p) => p.id));
      } else if ((e.key === 'Backspace' || e.key === 'Delete') && st.selection.length && !st.viewerId) {
        e.preventDefault();
        setConfirm({ kind: 'pins', ids: st.selection });
      } else if (e.key === 'Escape' && !st.viewerId && st.selectMode) {
        st.setSelectMode(false);
      }
    };
    document.addEventListener('paste', onPaste);
    window.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('paste', onPaste); window.removeEventListener('keydown', onKey); };
  }, []);

  useEffect(() => api().onMenu((action) => {
    const st = useStash.getState();
    if (action === 'new-board') st.setNewBoardOpen(true);
    else if (action === 'import') st.setView({ kind: 'import' });
    else { searchRef.current?.focus(); searchRef.current?.select(); }
  }), []);

  useEffect(() => {
    const st = useStash.getState();
    void api().updateStatus().then(st.setUpdate);
    let announced: string | null = null;
    return api().onUpdate((u) => {
      st.setUpdate(u);
      if (u.state === 'ready' && u.version && announced !== u.version) {
        announced = u.version;
        st.toast(`Stash ${u.version} is ready`, { label: 'Restart to update', run: () => void api().installUpdate() });
      }
    });
  }, []);

  const requestDelete = (ids: string[]) => setConfirm({ kind: 'pins', ids });

  if (!loaded) return <div className="h-full w-full bg-page" />;

  return (
    <div className="relative flex h-full w-full bg-page" onDragEnter={onDragEnter} onDragOver={onDragOver} onDragLeave={onDragLeave} onDrop={(e) => void onDrop(e)}>
      <Sidebar counts={counts} total={all.length} failed={failed.length} />

      <main className="relative flex min-w-0 flex-1 flex-col">
        {gridView ? (
          <>
            <TopBar
              ref={searchRef}
              board={board}
              count={list.length}
              selectedCount={selection.length}
              onRename={() => setRenameOpen(true)}
              onDeleteBoard={() => board && setConfirm({ kind: 'board', id: board.id })}
              onDeleteSelected={() => requestDelete(selection)}
              onMoveSelected={() => s.askMove(selection)}
            />
            {s.clipboardOffer && (
              <div className="rise mx-6 mb-3 flex h-10 items-center gap-2 rounded-lg border border-line bg-card pl-3 pr-1">
                <span className="text-fg">{s.clipboardOffer.count === 1 ? '1 image' : `${s.clipboardOffer.count} images`} from {s.clipboardOffer.domain} are on your clipboard</span>
                <button className="btn btn-primary ml-2 h-7 px-2.5" onClick={() => { const offer = s.clipboardOffer!; void s.addItems(inputsFromText(offer.text), `${offer.count} images`).then(() => s.dismissClipboard()); }}>
                  {board ? `Add to ${board.name}` : 'Add to a board…'}
                </button>
                {board && <button className="btn btn-ghost h-7 px-2" onClick={() => { const offer = s.clipboardOffer!; void s.addItems(inputsFromText(offer.text), `${offer.count} images`, PICK_A_BOARD).then(() => s.dismissClipboard()); }}>Other board</button>}
                <button className="btn btn-ghost ml-auto h-7 w-7 justify-center px-0" aria-label="Dismiss" onClick={s.dismissClipboard}><X size={14} strokeWidth={1.5} /></button>
              </div>
            )}
            <div className="min-h-0 flex-1 overflow-y-auto px-6 pb-20">
              {boards.length === 0 && all.length === 0 ? <FirstRun />
                : list.length === 0 && search.trim() ? <NoResults query={search.trim()} />
                : list.length === 0 && board ? <EmptyBoard name={board.name} />
                : list.length === 0 ? <EmptyBoard name="Your stash" />
                : <Grid pins={list} padTop={4} />}
            </div>
            {all.length > 0 && <TrashCan onClick={() => { if (selection.length) requestDelete(selection); }} />}
          </>
        ) : (
          <div className="min-h-0 flex-1 overflow-y-auto px-8 pt-12">
            {view.kind === 'import' ? <ImportView failed={failed} pending={pending} /> : <SettingsView />}
          </div>
        )}
      </main>

      {dragging && (
        <div className="pointer-events-none fade absolute inset-2 z-20 flex items-end justify-center rounded-xl border border-dashed border-[rgba(157,193,255,0.7)] bg-[rgba(20,20,21,0.4)] pb-8">
          <span className="rounded-lg border border-line bg-card px-3 py-1.5 text-fg shadow-[0_8px_24px_rgba(0,0,0,0.45)]">
            {board ? `Drop to add to ${board.name}` : 'Drop to add, then pick a board'}
          </span>
        </div>
      )}

      <Viewer pins={list} onDelete={requestDelete} />

      <PromptDialog open={s.newBoardOpen} title="New board" placeholder="Board name" confirm="Create" onClose={() => s.setNewBoardOpen(false)}
        onSubmit={async (name) => { const b = await s.createBoard(name); s.setNewBoardOpen(false); s.setView({ kind: 'board', id: b.id }); }} />

      <PromptDialog open={renameOpen && !!board} title="Rename board" initial={board?.name ?? ''} confirm="Rename" onClose={() => setRenameOpen(false)}
        onSubmit={async (name) => { if (board) await s.renameBoard(board.id, name); setRenameOpen(false); }} />

      <BoardPicker open={!!s.pendingAdd} title={`Add ${s.pendingAdd?.label ?? ''} to`} boards={boards} counts={counts} onClose={s.cancelAdd}
        onPick={(id) => void s.confirmAdd(id)} onCreate={s.createBoard} />

      <BoardPicker open={!!s.movePending} title={`Move ${s.movePending?.length === 1 ? '1 pin' : `${s.movePending?.length ?? 0} pins`} to`} boards={boards} counts={counts}
        exclude={board?.id} onClose={() => s.askMove(null)} onPick={(id) => void s.movePins(s.movePending ?? [], id)} onCreate={s.createBoard} />

      <ConfirmDialog
        open={confirm?.kind === 'pins'}
        title={confirm?.kind === 'pins' ? (confirm.ids.length === 1 ? 'Move this pin to the Trash?' : `Move ${confirm.ids.length} pins to the Trash?`) : ''}
        detail="The image file goes to your system Trash, so you can still get it back from there."
        confirm="Move to Trash" danger onClose={() => setConfirm(null)}
        onConfirm={() => { if (confirm?.kind === 'pins') void s.deletePins(confirm.ids); setConfirm(null); }} />

      <ConfirmDialog
        open={confirm?.kind === 'board'}
        title={confirm?.kind === 'board' ? `Move “${boards.find((b) => b.id === confirm.id)?.name ?? ''}” to the Trash?` : ''}
        detail={confirm?.kind === 'board' ? `The board folder with its ${counts.get(confirm.id) ?? 0} images goes to your system Trash.` : ''}
        confirm="Move to Trash" danger onClose={() => setConfirm(null)}
        onConfirm={() => { if (confirm?.kind === 'board') void s.deleteBoard(confirm.id); setConfirm(null); }} />

      {s.contextMenu && (() => {
        const menu = s.contextMenu;
        const items = menu.ids.map((id) => s.pins[id]).filter(Boolean);
        const one = items.length === 1 ? items[0] : null;
        const n = items.length;
        const links = items.map((p) => p.sourceUrl).filter((u): u is string => !!u);
        const entries: (import('@/components/Menu').MenuItem | 'separator')[] = [];
        if (one?.sourceUrl) entries.push({ label: 'Open source page', onSelect: () => void api().openExternal(one.sourceUrl!) });
        if (one?.status === 'ready' && one.file) entries.push({ label: 'Copy image', onSelect: () => void api().copyImage(one.id).then((ok) => s.toast(ok ? 'Image copied' : 'Could not copy that image')) });
        if (links.length) entries.push({ label: links.length === 1 ? 'Copy link' : `Copy ${links.length} links`, onSelect: () => void api().copyText(links.join('\n')).then(() => s.toast(links.length === 1 ? 'Link copied' : `${links.length} links copied`)) });
        if (one?.file) entries.push({ label: revealLabel(), onSelect: () => void api().revealPath(one.file!) });
        if (entries.length) entries.push('separator');
        entries.push({ label: n === 1 ? 'Move to board…' : `Move ${n} pins to…`, onSelect: () => s.askMove(menu.ids) });
        entries.push({ label: n === 1 ? 'Delete' : `Delete ${n} pins`, danger: true, onSelect: () => void s.deletePins(menu.ids) });
        return <ContextMenu x={menu.x} y={menu.y} items={entries} onClose={() => s.setContextMenu(null)} />;
      })()}
      <Toasts />
    </div>
  );
}
