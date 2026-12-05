// Word файлын (.docx) оқиды: мәтін, тақырыпша, тізім, кесте, сурет. Word-тың өзі оқушыға берілмейді.
const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
async function unzip(file) {
  const buf = await file.arrayBuffer(), d = new DataView(buf), out = new Map();
  let e = buf.byteLength - 22; while (e >= 0 && d.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) throw new Error('zip');
  let p = d.getUint32(e + 16, true);
  for (let k = d.getUint16(e + 10, true); k > 0; k--) {
    if (d.getUint32(p, true) !== 0x02014b50) throw new Error('zip');
    const how = d.getUint16(p + 10, true), size = d.getUint32(p + 20, true), n = d.getUint16(p + 28, true), at = d.getUint32(p + 42, true);
    const name = new TextDecoder().decode(new Uint8Array(buf, p + 46, n));
    const start = at + 30 + d.getUint16(at + 26, true) + d.getUint16(at + 28, true);
    out.set(name, async () => { const b = new Blob([buf.slice(start, start + size)]); return how === 0 ? b : new Response(b.stream().pipeThrough(new DecompressionStream('deflate-raw'))).blob(); });
    p += 46 + n + d.getUint16(p + 30, true) + d.getUint16(p + 32, true);
  }
  return out;
}
const TYPES = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', bmp: 'image/bmp' };
export async function readDocx(file) {
  const zip = await unzip(file);
  if (!zip.has('word/document.xml')) throw new Error('docx');
  const xml = async (n) => (zip.has(n) ? new DOMParser().parseFromString(await (await zip.get(n)()).text(), 'text/xml') : null);
  const [doc, rels, styles, nums] = [await xml('word/document.xml'), await xml('word/_rels/document.xml.rels'), await xml('word/styles.xml'), await xml('word/numbering.xml')];
  const kids = (el, n) => [...(el?.children || [])].filter((c) => c.localName === n), kid = (el, n) => kids(el, n)[0];
  const val = (el) => el?.getAttribute('w:val');
  const deep = (el, n) => [...el.getElementsByTagNameNS('*', n)];
  const link = new Map(deep(rels || doc, 'Relationship').map((r) => [r.getAttribute('Id'), r.getAttribute('Target')]));
  const heads = new Set((styles ? deep(styles, 'style') : []).filter((s) => /^(heading|title)/i.test(val(kid(s, 'name')) || '')).map((s) => s.getAttribute('w:styleId')));
  const fmt = new Map();
  if (nums) { const abs = new Map(deep(nums, 'abstractNum').map((a) => [a.getAttribute('w:abstractNumId'), a])); for (const n of kids(nums.documentElement, 'num')) { const a = abs.get(val(kid(n, 'abstractNumId'))); if (a) fmt.set(n.getAttribute('w:numId'), kids(a, 'lvl').map((l) => val(kid(l, 'numFmt')))); } }
  const count = {}, images = []; let skipped = 0;
  const on = (pr, n) => { const x = kid(pr, n); return !!x && !['0', 'false', 'none'].includes(val(x)); };
  async function para(p) {
    const pr = kid(p, 'pPr'), out = []; let html = '', plain = '', allBold = true;
    const flush = () => { if (plain.trim()) out.push({ html, plain: plain.trim(), bold: allBold }); html = ''; plain = ''; allBold = true; };
    for (const r of deep(p, 'r')) {
      if (r.namespaceURI.includes('/math') || r.closest?.('del, txbxContent')) continue;
      const rp = kid(r, 'rPr'), b = on(rp, 'b'), i = on(rp, 'i'); let t = '';
      for (const c of r.children) {
        if (c.localName === 't') t += c.textContent; else if (c.localName === 'br' || c.localName === 'tab') t += c.localName === 'br' ? '\n' : ' ';
        else for (const bl of c.localName === 'drawing' || c.localName === 'pict' || c.localName === 'AlternateContent' ? deep(c, 'blip') : []) {
          const target = link.get(bl.getAttribute('r:embed')) || '', path = target.startsWith('/') ? target.slice(1) : 'word/' + target, type = TYPES[path.split('.').pop().toLowerCase()];
          if (type && zip.has(path)) { flush(); out.push({ img: images.push(new Blob([await zip.get(path)()], { type })) - 1 }); } else skipped++;
        }
      }
      if (!t) continue;
      if (t.trim() && !b) allBold = false;
      plain += t; let h = esc(t).replace(/\n/g, '<br>'); if (i) h = `<em>${h}</em>`; if (b) h = `<strong>${h}</strong>`; html += h;
    }
    flush();
    const style = val(kid(pr, 'pStyle')), center = val(kid(pr, 'jc')) === 'center', np = kid(pr, 'numPr'); let mark = '';
    if (np && out.some((o) => o.html)) { const id = val(kid(np, 'numId')), lv = +(val(kid(np, 'ilvl')) || 0), f = fmt.get(id)?.[lv]; if (f === 'decimal') { const k = id + ':' + lv; mark = (count[k] = (count[k] || 0) + 1) + '. '; } else if (f !== 'none') mark = '• '; }
    return out.map((o, i) => o.img != null ? { t: 'img', img: o.img } : heads.has(style) || (!mark && o.bold && o.plain.length < 160) ? { t: 'h', html: esc(o.plain), center } : { t: mark ? 'li' : 'p', html: (i === 0 ? mark : '') + o.html, center });
  }
  async function body(el) {
    const out = [];
    for (const c of el.children) {
      if (c.localName === 'p') out.push(...await para(c));
      else if (c.localName === 'tbl') { const rows = []; for (const r of kids(c, 'tr')) { const row = []; for (const x of kids(r, 'tc')) row.push({ span: +(val(kid(kid(x, 'tcPr'), 'gridSpan')) || 1), blocks: await body(x) }); rows.push(row); } out.push({ t: 'table', rows }); }
      else if (c.localName === 'sdt') out.push(...await body(kid(c, 'sdtContent') || c)); 
    }
    return out;
  }
  const blocks = await body(kid(doc.documentElement, 'body'));
  if (!blocks.length) throw new Error('empty');
  return { name: file.name, blocks, images, skipped };
}
export function drawDocx(m) {
  const urls = m.images.map((b) => URL.createObjectURL(b));
  const one = (b) => b.t === 'img' ? `<img src="${urls[b.img]}" alt="Материалдағы сурет" draggable="false">` : b.t === 'table' ? `<div class="tw"><table>${b.rows.map((r) => `<tr>${r.map((c) => `<td colspan="${c.span}">${c.blocks.map(one).join('')}</td>`).join('')}</tr>`).join('')}</table></div>` : `<${b.t === 'h' ? 'h3' : 'p'} class="${b.t === 'li' ? 'li' : ''}${b.center ? ' c' : ''}">${b.html}</${b.t === 'h' ? 'h3' : 'p'}>`;
  return { html: m.blocks.map(one).join(''), free: () => urls.forEach((u) => URL.revokeObjectURL(u)) };
}
