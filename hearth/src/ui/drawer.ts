import { el, narrow } from './dom';
import { icon } from './icons';

export interface Drawer {
  node: HTMLElement;
  head: HTMLElement;
  body: HTMLElement;
  open(focus?: HTMLElement | null): void;
  close(): void;
  readonly isOpen: boolean;
  /** Returns true when it handled Escape itself (an inner step was backed out). */
  escape?: () => boolean;
  onOpen?: () => void;
  onClose?: () => void;
}

let uid = 0;

/** A side panel on wide screens, a bottom sheet with a scrim on phones. Only one is open at a time; index.ts enforces that. */
export function createDrawer(title: string, cls: string): Drawer {
  const id = `drawer-title-${++uid}`;
  let opener: HTMLElement | null = null;
  let timer = 0;
  let open = false;
  const heading = el('h2', { id, tabindex: '-1', textContent: title });
  const head = el('header', { class: 'drawer-head' }, heading,
    el('button', { class: 'btn btn-icon', type: 'button', 'aria-label': `Close ${title.toLowerCase()}`, onclick: () => api.close() }, icon('close')));
  const body = el('div', { class: 'drawer-body' });
  const panel = el('section', { class: `drawer ${cls}`, role: 'dialog', 'aria-labelledby': id, 'data-cap': true }, head, body);
  const scrim = el('div', { class: 'scrim', 'data-cap': true, onclick: () => api.close() });
  const node = el('div', { class: 'drawer-host', hidden: true }, scrim, panel);

  const api: Drawer = {
    node, head, body,
    get isOpen() { return open; },
    open(focus) {
      if (!open) {
        opener = document.activeElement instanceof HTMLElement && document.activeElement !== document.body ? document.activeElement : null;
        open = true;
        clearTimeout(timer);
        node.hidden = false;
        panel.setAttribute('aria-modal', String(narrow.matches));
        void node.offsetWidth;
        node.classList.add('is-open');
        api.onOpen?.();
      }
      // Focusing a text field on a phone would throw the keyboard over the sheet.
      (focus && !(narrow.matches && focus.tagName === 'INPUT') ? focus : heading).focus({ preventScroll: true });
    },
    close() {
      if (!open) return;
      open = false;
      const hadFocus = panel.contains(document.activeElement);
      node.classList.remove('is-open');
      timer = window.setTimeout(() => { node.hidden = true; }, 240);
      if (hadFocus) {
        (document.activeElement as HTMLElement).blur();
        if (opener?.isConnected) opener.focus({ preventScroll: true });
      }
      api.onClose?.();
    },
  };
  return api;
}
