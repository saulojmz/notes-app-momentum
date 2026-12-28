type Child = Node | string | null | undefined | false;
type Props = Record<string, unknown>;

/** `on*` props become listeners, known DOM properties are assigned, everything else is an attribute. Text is always inserted as text. */
export function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: Props = {}, ...children: Child[]): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on') && typeof v === 'function') node.addEventListener(k.slice(2), v as EventListener);
    else if (k === 'class') node.className = String(v);
    else if (k === 'value' || k === 'textContent' || k === 'disabled' || k === 'hidden') (node as any)[k] = v;
    else node.setAttribute(k, v === true ? '' : String(v));
  }
  for (const c of children) if (c) node.append(c);
  return node;
}

export function setText(node: Node, text: string): void {
  if (node.textContent !== text) node.textContent = text;
}

export function setAttr(node: Element, name: string, value: string | null): void {
  if (value === null) node.removeAttribute(name);
  else if (node.getAttribute(name) !== value) node.setAttribute(name, value);
}

/** localStorage throws in some sandboxes; hints simply show again there. */
const seenHere = new Set<string>();
export function once(key: string): boolean {
  if (seenHere.has(key)) return false;
  seenHere.add(key);
  try {
    const k = `hearth.hint.${key}`;
    if (localStorage.getItem(k)) return false;
    localStorage.setItem(k, '1');
  } catch { /* session-only */ }
  return true;
}

export const coarse = matchMedia('(pointer: coarse)');
export const narrow = matchMedia('(max-width: 719px)');
