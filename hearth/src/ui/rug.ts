const SVG = `<svg viewBox="0 0 640 380" aria-hidden="true" focusable="false">
<defs>
<pattern id="hr-weave" width="4" height="4" patternUnits="userSpaceOnUse"><path d="M0 1h2M2 3h2" stroke="#000" stroke-opacity=".17"/><path d="M2 1h2M0 3h2" stroke="#fff" stroke-opacity=".05"/></pattern>
<pattern id="hr-border" x="30" y="22" width="29" height="28" patternUnits="userSpaceOnUse"><path d="M14.5 4 24.500 14 14.500 24 4.500 14z" fill="#c9a871"/><path d="M14.500 9.500 19 14 14.500 18.500 10 14z" fill="#6b241b"/></pattern>
<pattern id="hr-fringe" width="7" height="6" patternUnits="userSpaceOnUse"><path d="M0 2.500h7" stroke="#cdb68c" stroke-width="2"/></pattern>
</defs>
<path d="M0 12h22v356H0zM618 12h22v356h-22z" fill="url(#hr-fringe)"/>
<path d="M20 10h600v360H20z" fill="#2a3340"/>
<path d="M30 22h580v28H30zM30 330h580v28H30zM30 50h29v280H30zM581 50h29v280h-29z" fill="url(#hr-border)"/>
<path d="M62 53h516v274H62z" fill="#c9a871"/>
<path d="M66 57h508v266H66z" fill="#6f261c"/>
<path d="M80 71h480v238H80z" fill="none" stroke="#c9a871" stroke-opacity=".55" stroke-width="2"/>
<path d="M320 92l150 98-150 98-150-98z" fill="#2a3340"/><path d="M320 104l132 86-132 86-132-86z" fill="none" stroke="#c9a871" stroke-width="3"/>
<path d="M320 132l88 58-88 58-88-58z" fill="#7d2f22"/><path d="M320 158l48 32-48 32-48-32z" fill="#c9a871"/><path d="M320 172l27 18-27 18-27-18z" fill="#2a3340"/>
<g fill="#c9a871"><path d="M116 96l16 11-16 11-16-11zM524 96l16 11-16 11-16-11zM116 262l16 11-16 11-16-11zM524 262l16 11-16 11-16-11z"/></g>
<path d="M20 10h600v360H20z" fill="url(#hr-weave)"/></svg>`;

export function rug(): HTMLElement {
  const d = document.createElement('div');
  d.className = 'rug';
  d.innerHTML = SVG;
  return d;
}
