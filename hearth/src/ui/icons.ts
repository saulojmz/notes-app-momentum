/** One hand-drawn set: 20px grid, 1.5 stroke, round joins. */
const paths = {
  back: 'M16.5 10h-13M8.5 5l-5 5 5 5',
  shelf: 'M3 16.5h14M4.5 16.5v-11h3.2v11M7.7 8h2.9v8.5M12.2 7.3l2.6-.8 2.3 9.4',
  plus: 'M10 4.5v11M4.5 10h11',
  minus: 'M4.5 10h11',
  sound: 'M3.2 7.9v4.2h2.7L9.8 15.4V4.6L5.9 7.9zM12.6 7.7a3.3 3.3 0 0 1 0 4.6M14.9 5.5a6.4 6.4 0 0 1 0 9',
  muted: 'M3.2 7.9v4.2h2.7L9.8 15.4V4.6L5.9 7.9zM13 8l4 4M17 8l-4 4',
  settings: 'M3.5 6h6.7M14.8 6h1.7M3.5 14h1.7M9.8 14h6.7M14.8 6a2.3 2.3 0 1 1-4.6 0 2.3 2.3 0 0 1 4.6 0M9.8 14a2.3 2.3 0 1 1-4.6 0 2.3 2.3 0 0 1 4.6 0',
  expand: 'M4 8V4h4M12 4h4v4M16 12v4h-4M8 16H4v-4',
  compress: 'M8 4v4H4M16 8h-4V4M12 16v-4h4M4 12h4v4',
  close: 'M5 5l10 10M15 5L5 15',
  contents: 'M3.5 5.5h13M6.5 10h10M6.5 14.5h10M3.5 10h.2M3.5 14.5h.2',
  search: 'M13.7 8.7a5 5 0 1 1-10 0 5 5 0 0 1 10 0M12.4 12.4l4.1 4.1',
  ribbon: 'M6 3.5h8v13l-4-3.4-4 3.4z',
  type: 'M2.8 15.5L7.6 4.5l4.8 11M4.4 12h6.4M17.2 15.5v-5.6M17.2 12.7a2.2 2.6 0 1 1-4.3 0 2.2 2.6 0 0 1 4.3 0',
  eye: 'M2.5 10c1.900-3.300 4.400-5 7.500-5s5.600 1.700 7.500 5c-1.900 3.300-4.400 5-7.500 5s-5.600-1.700-7.500-5M12.300 10a2.300 2.300 0 1 1-4.600 0 2.300 2.300 0 0 1 4.600 0',
  eyeOff: 'M2.5 10c1.900-3.300 4.400-5 7.500-5s5.600 1.700 7.500 5c-1.900 3.300-4.400 5-7.500 5s-5.600-1.700-7.500-5M12.300 10a2.300 2.300 0 1 1-4.600 0 2.300 2.300 0 0 1 4.600 0M4 16.500L16 3.500',
  left: 'M12 5l-5 5 5 5',
  right: 'M8 5l5 5-5 5',
  pencil: 'M4 16l.8-3.5L13 4.3l2.7 2.7-8.2 8.2zM11.2 6.1l2.7 2.7',
  trash: 'M4.5 6h11M8 6V4h4v2M6 6l.7 10h6.6L14 6M8.7 8.8v4.6M11.3 8.8v4.6',
  alert: 'M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0M10 6.5v4.2M10 13.4v.1',
} as const;

export type IconName = keyof typeof paths;
const NS = 'http://www.w3.org/2000/svg';

export function icon(name: IconName): SVGSVGElement {
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 20 20');
  svg.setAttribute('class', `icon icon-${name}`);
  svg.setAttribute('aria-hidden', 'true');
  const p = document.createElementNS(NS, 'path');
  p.setAttribute('d', paths[name]);
  svg.append(p);
  return svg;
}

export function swapIcon(host: Element, name: IconName): void {
  const old = host.querySelector('.icon');
  if (old?.classList.contains(`icon-${name}`)) return;
  const next = icon(name);
  if (old) old.replaceWith(next); else host.prepend(next);
}
