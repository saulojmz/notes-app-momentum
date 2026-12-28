import type { BookRecord, UIActions } from '../core/contracts';
import { paintCover, whenVisible } from './cover';
import { el, setText } from './dom';
import { createDrawer, type Drawer } from './drawer';
import { lastPageOf, plural, progressText } from './format';
import { icon } from './icons';

type Sort = 'recent' | 'added' | 'title' | 'author';

interface Row { node: HTMLElement; book: BookRecord; update(b: BookRecord): void; settle(): boolean; }

export interface LibraryDrawer extends Drawer {
  setBooks(books: BookRecord[], persistent: boolean): void;
  focusSearch(): void;
}

export function createLibraryDrawer(actions: UIActions, add: () => void): LibraryDrawer {
  const drawer = createDrawer('All books', 'drawer-library');
  let books: BookRecord[] = [];
  let sort: Sort = 'recent';
  const rows = new Map<string, Row>();

  const search = el('input', { type: 'search', class: 'field', placeholder: 'Title or author', 'aria-label': 'Search your books', autocomplete: 'off', spellcheck: 'false', oninput: () => render() });
  const order = el('select', { class: 'select', 'aria-label': 'Sort books', onchange: () => { sort = order.value as Sort; render(); } },
    el('option', { value: 'recent' }, 'Last read'),
    el('option', { value: 'added' }, 'Last added'),
    el('option', { value: 'title' }, 'Title'),
    el('option', { value: 'author' }, 'Author'));
  const list = el('ul', { class: 'books' });
  const empty = el('p', { class: 'empty', hidden: true });
  const note = el('p', { class: 'note', hidden: true }, 'This window can’t save books, so they will be gone once you close it.');
  const tally = el('span', { class: 'tally', 'aria-live': 'polite' });

  drawer.body.append(
    el('div', { class: 'library-tools' }, el('div', { class: 'search' }, icon('search'), search), order),
    note, list, empty);
  drawer.node.querySelector('.drawer')!.append(el('footer', { class: 'drawer-foot' }, tally,
    el('button', { class: 'btn btn-paper', type: 'button', onclick: add }, icon('plus'), 'Add a book')));

  const compare: Record<Sort, (a: BookRecord, b: BookRecord) => number> = {
    recent: (a, b) => (b.lastOpenedAt ?? 0) - (a.lastOpenedAt ?? 0) || b.addedAt - a.addedAt,
    added: (a, b) => b.addedAt - a.addedAt,
    title: (a, b) => a.title.localeCompare(b.title, undefined, { numeric: true }),
    author: (a, b) => (a.author || '\uffff').localeCompare(b.author || '\uffff') || a.title.localeCompare(b.title),
  };

  function createRow(first: BookRecord): Row {
    const title = el('span', { class: 'book-title' });
    const author = el('span', { class: 'book-author' });
    const meta = el('span', { class: 'book-meta' });
    const cover = el('canvas', { class: 'cover', 'aria-hidden': 'true' });
    cover.style.backgroundColor = first.accent;
    const open = el('button', { class: 'book-open', type: 'button', onclick: () => actions.openBook(row.book.id) },
      cover, el('span', { class: 'book-text' }, title, author, meta));
    const rename = el('button', { class: 'btn btn-icon', type: 'button', onclick: () => edit() }, icon('pencil'));
    const remove = el('button', { class: 'btn btn-icon', type: 'button', onclick: () => ask() }, icon('trash'));
    const main = el('div', { class: 'book-main' }, open, el('div', { class: 'book-actions' }, rename, remove));
    const node = el('li', { class: 'book' }, main);
    let extra: HTMLElement | null = null;
    let returnTo: HTMLElement | null = null;

    const settle = (): boolean => {
      if (!extra) return false;
      extra.remove(); extra = null;
      main.hidden = false;
      returnTo?.focus({ preventScroll: true });
      return true;
    };
    const swap = (next: HTMLElement, from: HTMLElement, focus: HTMLElement) => {
      for (const r of rows.values()) r.settle();
      extra = next; returnTo = from; main.hidden = true; node.append(next); focus.focus();
    };

    const edit = () => {
      const t = el('input', { class: 'field', value: row.book.title, autocomplete: 'off', maxlength: 300 });
      const a = el('input', { class: 'field', value: row.book.author, autocomplete: 'off', maxlength: 200 });
      const form = el('form', { class: 'book-edit', onsubmit: (e: Event) => {
        e.preventDefault();
        const name = t.value.trim();
        if (!name) { t.focus(); return; }
        actions.renameBook(row.book.id, name, a.value.trim());
        settle();
      } },
        el('label', {}, 'Title', t), el('label', {}, 'Author', a),
        el('div', { class: 'row-buttons' },
          el('button', { class: 'btn btn-paper', type: 'submit' }, 'Save'),
          el('button', { class: 'btn', type: 'button', onclick: settle }, 'Cancel')));
      swap(form, rename, t);
      t.setSelectionRange(0, t.value.length, 'backward');
    };

    const ask = () => {
      const keep = el('button', { class: 'btn btn-paper', type: 'button', onclick: settle }, 'Keep it');
      swap(el('div', { class: 'book-remove', role: 'group', 'aria-label': `Remove ${row.book.title}` },
        el('p', {}, el('strong', {}, `Remove “${row.book.title}”?`),
          'Your place and bookmarks go with it. The original file stays where it is.'),
        el('div', { class: 'row-buttons' }, keep,
          el('button', { class: 'btn btn-remove', type: 'button', onclick: () => { settle(); actions.removeBook(row.book.id); drawer.head.querySelector('h2')!.focus(); } }, 'Remove'))),
      remove, keep);
    };

    const row: Row = {
      node, book: first, settle,
      update(b) {
        row.book = b;
        setText(title, b.title);
        setText(author, b.author || 'Unknown author');
        setText(meta, b.lastPage > 0 ? progressText(b) : plural(lastPageOf(b), 'page'));
        rename.setAttribute('aria-label', `Rename ${b.title}`);
        remove.setAttribute('aria-label', `Remove ${b.title}`);
      },
    };
    row.update(first);
    whenVisible(cover, () => void paintCover(cover, first.cover, 72, first.aspect));
    return row;
  }

  function render() {
    if (!drawer.isOpen) return;
    const words = search.value.toLocaleLowerCase().split(/\s+/).filter(Boolean);
    const shown = books
      .filter((b) => { const hay = `${b.title} ${b.author}`.toLocaleLowerCase(); return words.every((w) => hay.includes(w)); })
      .sort(compare[sort]);
    const ids = new Set(books.map((b) => b.id));
    for (const [id, r] of rows) if (!ids.has(id)) { r.node.remove(); rows.delete(id); }
    const nodes = shown.map((b) => {
      let r = rows.get(b.id);
      if (r) r.update(b); else rows.set(b.id, r = createRow(b));
      return r.node;
    });
    // Re-appending would drop keyboard focus, so only touch the DOM when the order really changed.
    if (nodes.length !== list.children.length || nodes.some((n, i) => list.children[i] !== n)) list.replaceChildren(...nodes);
    empty.hidden = shown.length > 0;
    setText(empty, books.length ? `Nothing here matches “${search.value.trim()}”.` : 'Your shelf is empty. Add a PDF or a text file to start it off.');
    setText(tally, words.length ? `${shown.length} of ${plural(books.length, 'book')}` : plural(books.length, 'book'));
  }

  list.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    const buttons = [...list.querySelectorAll<HTMLElement>('.book-open')];
    const i = buttons.indexOf(document.activeElement as HTMLElement);
    if (i < 0) return;
    e.preventDefault();
    if (e.key === 'ArrowUp' && i === 0) search.focus(); else buttons[i + (e.key === 'ArrowDown' ? 1 : -1)]?.focus();
  });
  search.addEventListener('keydown', (e) => {
    const first = list.querySelector<HTMLElement>('.book-open');
    if (e.key === 'ArrowDown') { e.preventDefault(); first?.focus(); }
    if (e.key === 'Enter' && search.value.trim()) first?.click();
  });

  drawer.onOpen = () => { search.value = ''; render(); };
  drawer.onClose = () => { for (const r of rows.values()) r.settle(); };
  drawer.escape = () => {
    for (const r of rows.values()) if (r.settle()) return true;
    if (search.value) { search.value = ''; render(); return true; }
    return false;
  };

  return Object.assign(drawer, {
    setBooks(next: BookRecord[], persistent: boolean) { books = next; note.hidden = persistent; render(); },
    focusSearch() { drawer.open(search); },
  });
}
