import { create } from 'zustand';
import type { Board, IngestInput, LibraryEvent, Pin, Settings, UpdateStatus } from '@shared/types';
import { api } from '@/lib/api';
import { parsePayload } from '@/lib/clipboard';

export type View = { kind: 'all' } | { kind: 'board'; id: string } | { kind: 'import' } | { kind: 'settings' };

export interface Toast { id: number; text: string; action?: { label: string; run: () => void } }

export interface PendingAdd { items: IngestInput[]; label: string }

export interface ClipboardOffer { text: string; count: number; domain: string }

export type DropTarget = { kind: 'trash' } | { kind: 'board'; id: string };

export interface PinDrag { ids: string[]; over: DropTarget | null }

export interface ContextMenuState { x: number; y: number; ids: string[] }

export type HistoryEntry =
  | { kind: 'delete'; ids: string[] }
  | { kind: 'move'; from: Record<string, string> };

interface StashStore {
  loaded: boolean;
  settings: Settings;
  boards: Board[];
  pins: Record<string, Pin>;
  view: View;
  search: string;
  selection: string[];
  /** Select mode: the only way pins get selected. Entered from the Select button. */
  selectMode: boolean;
  viewerId: string | null;
  pendingAdd: PendingAdd | null;
  movePending: string[] | null;
  clipboardOffer: ClipboardOffer | null;
  dismissedClipboard: string | null;
  toasts: Toast[];
  newBoardOpen: boolean;
  pinDrag: PinDrag | null;
  trashPulse: number;
  update: UpdateStatus | null;
  history: HistoryEntry[];
  contextMenu: ContextMenuState | null;

  load: () => Promise<void>;
  apply: (e: LibraryEvent) => void;
  setView: (v: View) => void;
  setSearch: (s: string) => void;
  select: (id: string, mode: 'replace' | 'toggle' | 'range', ordered: string[]) => void;
  selectAll: (ids: string[]) => void;
  setSelectMode: (on: boolean) => void;
  clearSelection: () => void;
  openViewer: (id: string | null) => void;
  toast: (text: string, action?: Toast['action']) => void;
  dismissToast: (id: number) => void;

  addItems: (items: IngestInput[], label?: string, boardId?: string) => Promise<void>;
  confirmAdd: (boardId: string) => Promise<void>;
  cancelAdd: () => void;
  createBoard: (name: string) => Promise<Board>;
  renameBoard: (id: string, name: string) => Promise<void>;
  deleteBoard: (id: string) => Promise<void>;
  deletePins: (ids: string[]) => Promise<void>;
  askMove: (ids: string[] | null) => void;
  movePins: (ids: string[], boardId: string) => Promise<void>;
  retryPins: (ids: string[]) => Promise<void>;
  updatePin: (id: string, patch: Partial<Pick<Pin, 'title' | 'width' | 'height'>>) => Promise<void>;
  checkClipboard: () => Promise<void>;
  dismissClipboard: () => void;
  setNewBoardOpen: (open: boolean) => void;
  setPinDrag: (drag: PinDrag | null) => void;
  pulseTrash: () => void;
  setUpdate: (update: UpdateStatus) => void;
  undo: () => Promise<void>;
  setContextMenu: (menu: ContextMenuState | null) => void;
  quickLook: () => void;
  chooseLibrary: () => Promise<void>;
}

/** Pass as boardId to force the board picker even when a board is open. */
export const PICK_A_BOARD = '__pick__';

let toastSeq = 0;

export const useStash = create<StashStore>((set, get) => ({
  loaded: false,
  settings: { libraryPath: '' },
  boards: [],
  pins: {},
  view: { kind: 'all' },
  search: '',
  selection: [],
  selectMode: false,
  viewerId: null,
  pendingAdd: null,
  movePending: null,
  clipboardOffer: null,
  dismissedClipboard: null,
  toasts: [],
  newBoardOpen: false,
  pinDrag: null,
  trashPulse: 0,
  update: null,
  history: [],
  contextMenu: null,

  load: async () => {
    const state = await api().getState();
    const pins: Record<string, Pin> = {};
    for (const pin of state.pins) pins[pin.id] = pin;
    set({ loaded: true, settings: state.settings, boards: state.boards, pins });
  },

  apply: (e) => {
    if (e.type === 'pin') set((s) => ({ pins: { ...s.pins, [e.pin.id]: e.pin } }));
    else if (e.type === 'pin-removed') set((s) => { const pins = { ...s.pins }; delete pins[e.id]; return { pins, selection: s.selection.filter((id) => id !== e.id), viewerId: s.viewerId === e.id ? null : s.viewerId }; });
    else if (e.type === 'boards') set({ boards: e.boards });
    else if (e.type === 'reload') { set({ view: { kind: 'all' }, selection: [], selectMode: false, viewerId: null }); void get().load(); }
    else if (e.type === 'notice') get().toast(e.text);
    else if (e.type === 'open-board') get().setView({ kind: 'board', id: e.id });
  },

  setView: (view) => {
    set({ view, selection: [], selectMode: false, contextMenu: null, search: view.kind === 'all' || view.kind === 'board' ? get().search : '' });
    api().setActiveBoard(view.kind === 'board' ? view.id : null);
  },
  setSearch: (search) => set({ search }),

  select: (id, mode, ordered) => {
    const { selection } = get();
    if (mode === 'replace') return set({ selection: [id] });
    if (mode === 'toggle') return set({ selection: selection.includes(id) ? selection.filter((x) => x !== id) : [...selection, id] });
    const anchor = selection[selection.length - 1];
    const a = ordered.indexOf(anchor);
    const b = ordered.indexOf(id);
    if (a < 0 || b < 0) return set({ selection: [id] });
    const [lo, hi] = a < b ? [a, b] : [b, a];
    const range = ordered.slice(lo, hi + 1);
    set({ selection: [...new Set([...selection, ...range])] });
  },
  selectAll: (ids) => set({ selection: ids }),
  setSelectMode: (selectMode) => set(selectMode ? { selectMode } : { selectMode, selection: [] }),
  clearSelection: () => set({ selection: [] }),
  openViewer: (viewerId) => set({ viewerId }),

  toast: (text, action) => {
    const id = ++toastSeq;
    set((s) => ({ toasts: [...s.toasts.slice(-2), { id, text, action }] }));
    setTimeout(() => get().dismissToast(id), action ? 7000 : 3500);
  },
  dismissToast: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),

  addItems: async (items, label, boardId) => {
    if (!items.length) { get().toast('Nothing to add: no image or link found'); return; }
    const { view, boards } = get();
    const target = boardId ?? (view.kind === 'board' ? view.id : undefined);
    const text = label ?? (items.length === 1 ? '1 item' : `${items.length} items`);
    if (target && boards.some((b) => b.id === target)) {
      set({ pendingAdd: null });
      const summary = await api().ingest({ boardId: target, items });
      const board = boards.find((b) => b.id === target)!;
      if (view.kind !== 'board' || view.id !== target) get().toast(`Adding ${text} to ${board.name}`, { label: 'Open', run: () => get().setView({ kind: 'board', id: target }) });
      if (summary.duplicates) get().toast(summary.duplicates === 1 ? 'Skipped 1 duplicate' : `Skipped ${summary.duplicates} duplicates`);
      return;
    }
    set({ pendingAdd: { items, label: text } });
  },
  confirmAdd: async (boardId) => {
    const pending = get().pendingAdd;
    if (!pending) return;
    set({ pendingAdd: null });
    await get().addItems(pending.items, pending.label, boardId);
  },
  cancelAdd: () => set({ pendingAdd: null }),

  createBoard: async (name) => {
    const board = await api().createBoard(name);
    set((s) => ({ boards: s.boards.some((b) => b.id === board.id) ? s.boards : [...s.boards, board] }));
    return board;
  },
  renameBoard: async (id, name) => { await api().renameBoard(id, name); },
  deleteBoard: async (id) => {
    const board = get().boards.find((b) => b.id === id);
    await api().deleteBoard(id);
    set((s) => {
      const pins = Object.fromEntries(Object.entries(s.pins).filter(([, p]) => p.boardId !== id));
      const view: View = s.view.kind === 'board' && s.view.id === id ? { kind: 'all' } : s.view;
      return { pins, view, selection: [] };
    });
    if (board) get().toast(`Moved “${board.name}” to the Trash`);
  },
  deletePins: async (ids) => {
    if (!ids.length) return;
    await api().deletePins(ids);
    set((s) => {
      const pins = { ...s.pins };
      for (const id of ids) delete pins[id];
      return { pins, selection: [], viewerId: ids.includes(s.viewerId ?? '') ? null : s.viewerId, history: [...s.history.slice(-49), { kind: 'delete', ids }] };
    });
    get().toast(ids.length === 1 ? 'Moved 1 pin to the Trash' : `Moved ${ids.length} pins to the Trash`, { label: 'Undo', run: () => void get().undo() });
  },
  askMove: (ids) => set({ movePending: ids }),
  movePins: async (ids, boardId) => {
    set({ movePending: null });
    const from: Record<string, string> = {};
    for (const id of ids) { const prev = get().pins[id]; if (prev && prev.boardId !== boardId) from[id] = prev.boardId; }
    await api().movePins(ids, boardId);
    const board = get().boards.find((b) => b.id === boardId);
    set((s) => ({ selection: [], history: Object.keys(from).length ? [...s.history.slice(-49), { kind: 'move', from }] : s.history }));
    if (board) get().toast(`Moved ${ids.length === 1 ? '1 pin' : `${ids.length} pins`} to ${board.name}`, { label: 'Open', run: () => get().setView({ kind: 'board', id: boardId }) });
  },
  retryPins: async (ids) => { await api().retryPins(ids); },
  updatePin: async (id, patch) => { await api().updatePin(id, patch); },

  checkClipboard: async () => {
    const text = await api().readClipboardText().catch(() => '');
    const { dismissedClipboard, clipboardOffer } = get();
    const payload = parsePayload(text);
    if (!payload || !payload.items.length || text === dismissedClipboard) {
      if (clipboardOffer && (!payload || text !== clipboardOffer.text)) set({ clipboardOffer: null });
      return;
    }
    if (clipboardOffer?.text === text) return;
    let domain = 'a page';
    try { domain = new URL(payload.source).hostname.replace(/^www\./, ''); } catch { /* keep default */ }
    set({ clipboardOffer: { text, count: payload.items.length, domain } });
  },
  dismissClipboard: () => set((s) => ({ dismissedClipboard: s.clipboardOffer?.text ?? null, clipboardOffer: null })),
  setNewBoardOpen: (newBoardOpen) => set({ newBoardOpen }),
  setPinDrag: (pinDrag) => set({ pinDrag }),
  pulseTrash: () => set((s) => ({ trashPulse: s.trashPulse + 1 })),
  setUpdate: (update) => set({ update }),
  setContextMenu: (contextMenu) => set({ contextMenu }),
  quickLook: () => {
    const { viewerId, selection, pins } = get();
    if (viewerId) return set({ viewerId: null });
    const first = selection.map((id) => pins[id]).find((p) => p && p.status === 'ready');
    if (first) set({ viewerId: first.id });
  },
  undo: async () => {
    const entry = get().history[get().history.length - 1];
    if (!entry) return;
    set((s) => ({ history: s.history.slice(0, -1) }));
    if (entry.kind === 'delete') {
      const pins = await api().restorePins(entry.ids);
      if (!pins.length) { get().toast('Nothing to restore'); return; }
      set((s) => { const next = { ...s.pins }; for (const p of pins) next[p.id] = p; return { pins: next, selection: pins.map((p) => p.id) }; });
      get().toast(pins.length === 1 ? 'Restored 1 pin' : `Restored ${pins.length} pins`);
      return;
    }
    const groups = new Map<string, string[]>();
    for (const [id, boardId] of Object.entries(entry.from)) {
      if (!get().pins[id] || !get().boards.some((b) => b.id === boardId)) continue;
      groups.set(boardId, [...(groups.get(boardId) ?? []), id]);
    }
    let n = 0;
    for (const [boardId, ids] of groups) { await api().movePins(ids, boardId); n += ids.length; }
    get().toast(n === 0 ? 'Nothing to move back' : n === 1 ? 'Moved 1 pin back' : `Moved ${n} pins back`);
  },

  chooseLibrary: async () => {
    const settings = await api().chooseLibrary();
    if (settings) { set({ settings }); get().toast(`Library is now ${settings.libraryPath}`); }
  },
}));

// Selectors ---------------------------------------------------------------------

export function visiblePins(state: Pick<StashStore, 'pins' | 'boards' | 'view' | 'search'>): Pin[] {
  const { pins, boards, view, search } = state;
  let list = Object.values(pins);
  const q = search.trim().toLowerCase();
  if (view.kind === 'board') list = list.filter((p) => p.boardId === view.id);
  if (q) {
    const boardName = new Map(boards.map((b) => [b.id, b.name.toLowerCase()]));
    list = list.filter((p) => p.title.toLowerCase().includes(q) || (p.sourceDomain ?? '').includes(q) || (boardName.get(p.boardId) ?? '').includes(q) || (p.sourceUrl ?? '').toLowerCase().includes(q));
  }
  return list.sort((a, b) => (a.addedAt < b.addedAt ? 1 : a.addedAt > b.addedAt ? -1 : 0));
}

export function pinSrc(pin: Pin, full = false): string | null {
  const rel = full ? pin.file : pin.thumb ?? pin.file;
  if (!rel) return null;
  if (/^(data:|blob:|https?:)/.test(rel)) return rel;
  return `stash://library/${rel.split('/').map(encodeURIComponent).join('/')}`;
}
