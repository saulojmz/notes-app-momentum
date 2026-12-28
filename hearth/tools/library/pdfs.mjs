// Small hand-made PDFs for the library tests.
const esc = s => s.replace(/[()\\]/g, '\\$&');

/** pages: { w, h, rotate, ops, images }[]; outline: { title, page, kids }[] */
export function pdf({ pages, info = {}, outline = null, named = {}, encrypt = false, jpx = null }) {
  const objs = [null]; const add = body => objs.push(body) - 1;
  const cat = add(''), tree = add(''), font = add('<< /Type /Font /Subtype /Type1 /BaseFont /Times-Roman >>');
  const img = jpx ? add(Buffer.concat([Buffer.from(`<< /Type /XObject /Subtype /Image /Width 64 /Height 96 /Filter /JPXDecode /Length ${jpx.length} >>\nstream\n`), jpx, Buffer.from('\nendstream')])) : 0;
  const refs = pages.map(p => {
    const c = add(`<< /Length ${Buffer.byteLength(p.ops, 'latin1')} >>\nstream\n${p.ops}\nendstream`);
    return add(`<< /Type /Page /Parent ${tree} 0 R /MediaBox [0 0 ${p.w ?? 420} ${p.h ?? 630}] ${p.rotate ? `/Rotate ${p.rotate}` : ''} /Contents ${c} 0 R /Resources << /Font << /F ${font} 0 R >> ${img ? `/XObject << /I ${img} 0 R >>` : ''} >> >>`);
  });
  objs[tree] = `<< /Type /Pages /Kids [${refs.map(r => `${r} 0 R`).join(' ')}] /Count ${refs.length} >>`;
  let extra = '';
  if (outline) {
    const build = (items, parent) => {
      const ids = items.map(() => add(''));
      items.forEach((it, i) => {
        const kids = it.kids?.length ? build(it.kids, ids[i]) : null;
        const dest = typeof it.page === 'string' ? `(${it.page})` : it.page === null ? '' : `[${refs[it.page]} 0 R /Fit]`;
        objs[ids[i]] = `<< /Title (${esc(it.title)}) /Parent ${parent} 0 R ${dest && `/Dest ${dest}`} ${i ? `/Prev ${ids[i - 1]} 0 R` : ''} ${i < ids.length - 1 ? `/Next ${ids[i + 1]} 0 R` : ''} ${kids ? `/First ${kids[0]} 0 R /Last ${kids.at(-1)} 0 R /Count ${kids.length}` : ''} >>`;
      });
      return ids;
    };
    const root = add(''), top = build(outline, root);
    objs[root] = `<< /Type /Outlines /First ${top[0]} 0 R /Last ${top.at(-1)} 0 R /Count ${top.length} >>`;
    extra = `/Outlines ${root} 0 R /Names << /Dests << /Names [${Object.entries(named).map(([k, v]) => `(${k}) [${refs[v]} 0 R /Fit]`).join(' ')}] >> >>`;
  }
  objs[cat] = `<< /Type /Catalog /Pages ${tree} 0 R ${extra} >>`;
  const inf = add(`<< ${Object.entries(info).map(([k, v]) => `/${k} (${esc(v)})`).join(' ')} >>`);
  const enc = encrypt ? add(`<< /Filter /Standard /V 2 /R 3 /Length 128 /P -44 /O <${'5a'.repeat(32)}> /U <${'c3'.repeat(32)}> >>`) : 0;
  const parts = [Buffer.from('%PDF-1.7\n%\xe2\xe3\xcf\xd3\n', 'latin1')]; const at = []; let n = parts[0].length;
  for (let i = 1; i < objs.length; i++) { const b = Buffer.concat([Buffer.from(`${i} 0 obj\n`), Buffer.isBuffer(objs[i]) ? objs[i] : Buffer.from(objs[i], 'latin1'), Buffer.from('\nendobj\n')]); at[i] = n; n += b.length; parts.push(b); }
  parts.push(Buffer.from(`xref\n0 ${objs.length}\n0000000000 65535 f \n${at.slice(1).map(o => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${objs.length} /Root ${cat} 0 R /Info ${inf} 0 R ${enc ? `/Encrypt ${enc} 0 R /ID [<00> <00>]` : ''} >>\nstartxref\n${n}\n%%EOF\n`));
  return Buffer.concat(parts);
}

export const text = (lines, size = 14, x = 60, y = 540) => `BT /F ${size} Tf ${size * 1.4} TL ${x} ${y} Td ${lines.map(l => `(${esc(l)}) Tj T*`).join(' ')} ET`;
export const fill = (r, g, b, x, y, w, h) => `${r} ${g} ${b} rg ${x} ${y} ${w} ${h} re f 0 g`;
