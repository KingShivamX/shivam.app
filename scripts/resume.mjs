/**
 * Draws public/RESUME_SHIVAM_HIPPALGAVE.pdf into resume.html, so shivam.app/resume shows the resume itself
 * on every device (phones do not reliably show a PDF inside a page). To update the resume, replace that one PDF.
 *
 * Per page: an SVG drawing (glyphs as shapes, sharp at any zoom) and, on top, the same text invisible but real:
 * it carries the links, find in page, selection and screen readers.
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export const PDF = 'RESUME_SHIVAM_HIPPALGAVE.pdf';
const file = fileURLToPath(new URL(`../public/${PDF}`, import.meta.url));

const PAD = 11;        // white kept around the content, in pt
const MIN_BODY = 11;   // px: the whole page is shown at once only while body text is at least this big
const READ_BODY = 17;  // px: body text when the page has to scroll instead
const SHRINK = 0.92;   // the invisible text is set a little small, then justified to the exact drawn width
const CHROME = 57;     // px: the bar above the page plus the gap below it

const n = (x, d = 2) => String(+x.toFixed(d)).replace(/^(-?)0\./, '$1.');
const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

/* ---------- the drawing */

/** Glyph outline in em units to whole numbers on a 1000 grid, relative commands. */
function outline(d) {
  const out = [], tokens = d.match(/[a-zA-Z]|-?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/g) ?? [];
  let cmd = '', i = 0, x = 0, y = 0, sx = 0, sy = 0;
  const num = () => Math.round(tokens[i++] * 1000);
  const put = (c, a) => out.push(c + a.join(' ').replace(/ -/g, '-'));
  while (i < tokens.length) {
    if (/[a-zA-Z]/.test(tokens[i])) cmd = tokens[i++];
    if (cmd === 'Z') { out.push('z'); x = sx; y = sy; continue; }
    if (cmd === 'H') { const p = num(); put('h', [p - x]); x = p; continue; }
    if (cmd === 'V') { const p = num(); put('v', [p - y]); y = p; continue; }
    const pairs = { M: 1, L: 1, Q: 2, C: 3 }[cmd];
    if (!pairs) throw new Error(`unexpected "${cmd}" in a glyph outline`);
    const a = [];
    for (let k = 0; k < pairs; k++) a.push(num(), num());
    put(cmd === 'M' ? 'm' : cmd.toLowerCase(), a.map((v, k) => v - (k % 2 ? y : x)));
    [x, y] = a.slice(-2);
    if (cmd === 'M') { sx = x; sy = y; cmd = 'L'; }
  }
  return out.join('');
}

/** Pictures become files of a sensible size: the PDF carries a 1254 px photo for a stamp-sized frame. */
function picture(mupdf, base64, width, height, shownPt, assets) {
  const image = new mupdf.Image(Buffer.from(base64, 'base64'));
  const w = Math.min(width, Math.ceil(shownPt * 6)), h = Math.max(1, Math.round((height * w) / width));
  const alpha = !!image.getMask() || image.toPixmap().getAlpha() > 0;
  const pix = new mupdf.Pixmap(mupdf.ColorSpace.DeviceRGB, [0, 0, w, h], alpha);
  if (alpha) pix.clear(); else pix.clear(255);
  const dev = new mupdf.DrawDevice(mupdf.Matrix.identity, pix);
  dev.fillImage(image, [w, 0, 0, h, 0, 0], 1);
  dev.close();
  const bytes = Buffer.from(alpha ? pix.asPNG() : pix.asJPEG(82));
  const name = `assets/resume-${createHash('sha256').update(bytes).digest('hex').slice(0, 8)}.${alpha ? 'png' : 'jpg'}`;
  assets.set(name, bytes);
  return `/${name}`;
}

function drawing(mupdf, page, at, crop, assets) {
  const buffer = new mupdf.Buffer(), writer = new mupdf.DocumentWriter(buffer, 'svg', 'text=path');
  page.run(writer.beginPage(page.getBounds()), mupdf.Matrix.identity);
  writer.endPage(); writer.close();
  let s = buffer.asString().replace(/^[\s\S]*?<svg[^>]*>/, '').replace(/<\/svg>\s*$/, '');

  // pictures first: they are most of the bytes
  s = s.replace(/(<g transform="matrix\(([^)]+)\)">\s*)?<image\b([^>]*?)href="data:image\/\w+;base64,([^"]*)"([^>]*)\/>/g, (_, g = '', m, before, data, after) => {
    const attrs = before + after, w = +/ width="([\d.]+)"/.exec(attrs)[1], h = +/ height="([\d.]+)"/.exec(attrs)[1];
    const shown = m ? Math.hypot(...m.split(',').slice(0, 2).map(Number)) * w : w / 4;
    return `${g}<image${attrs.replace(/ xlink:$| xlink:(?= )/, '').trimEnd()} preserveAspectRatio="none" href="${picture(mupdf, data, w, h, shown, assets)}"/>`;
  });

  s = s.replace(/<path id="font_([^"]+)" d="([^"]*)"\/>/g, (_, id, d) => `<path id="${id}" d="${outline(d)}"/>`);

  // glyphs in a row share size and colour: say those once
  let run = '';
  const end = () => { const e = run && '</g>'; run = ''; return e; };
  s = s.split(/(?<=>)\s*\n/).map((line) => {
    const u = /^<use\b[^>]*?href="#font_([^"]+)" transform="matrix\(([^)]+)\)"([^>]*)\/>$/.exec(line.trim());
    if (!u) return end() + line.trim();
    const [a, b, c, d, e, f] = u[2].split(',').map(Number), look = u[3].trim();
    if (b || c) return `${end()}<use href="#${u[1]}" transform="matrix(${[a, b, c, d].map((v) => n(v / 1000, 6))} ${n(e, 3)} ${n(f, 3)})" ${look}/>`;
    const key = `<g transform="scale(${n(a / 1000, 6)} ${n(d / 1000, 6)})"${look && ` ${look}`}>`;
    const open = key === run ? '' : end() + (run = key);
    return `${open}<use href="#${u[1]}" x="${n((e / a) * 1000, 0)}" y="${n((f / d) * 1000, 0)}"/>`;
  }).join('') + end();

  s = s.replace(/ stroke-linecap="butt"| stroke-linejoin="miter"| stroke-miterlimit="10"/g, '').replace(/transform="matrix\(1,0,0,-1,/g, 'transform="matrix(1 0 0-1 ')
    .replace(/xlink:href/g, 'href');
  // ids are per document in HTML: keep pages (and the rest of the page) apart
  s = s.replace(/ id="([^"]+)"/g, ` id="r${at}$1"`).replace(/href="#([^"]+)"/g, `href="#r${at}$1"`).replace(/url\(#([^)]+)\)/g, `url(#r${at}$1)`);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${crop.map((v) => n(v)).join(' ')}" stroke-miterlimit="10" aria-hidden="true" focusable="false">${s}</svg>`;
}

/* ---------- the text on top */

function readText(page) {
  const lines = [];
  let line;
  page.toStructuredText('preserve-whitespace').walk({
    beginLine() { lines.push(line = []); },
    onChar(c, origin, font, size, q) {
      const xs = [q[0], q[2], q[4], q[6]];
      line.push({ c, size, bold: font.isBold() || /bold|black|heavy|cmbx/i.test(font.getName()), base: origin[1], x0: Math.min(...xs), x1: Math.max(...xs) });
    },
  });
  return lines.filter((l) => l.some((k) => k.c.trim()));
}
const mode = (chars) => {
  const count = new Map();
  for (const k of chars) if (k.c.trim()) { const s = k.size.toFixed(1); count.set(s, (count.get(s) ?? 0) + 1); }
  return +[...count].sort((a, b) => b[1] - a[1])[0][0];
};
const isIcon = (c) => /[\uE000-\uF8FF\uFFFD\u0000-\u001F]/u.test(c);
const isBullet = (c) => /[•‣▪◦●○∙·]/u.test(c);

/** Bigger tap areas for fingers: grow every link, but never closer than halfway to the next one. */
function hotspots(page) {
  const rects = page.getLinks().filter((l) => /^(https?:|mailto:|tel:)/i.test(l.getURI())).map((l) => ({ uri: l.getURI(), r: l.getBounds() }));
  for (const a of rects) {
    let [left, up, right, down] = [14, 14, 14, 14];
    for (const b of rects) {
      if (a === b) continue;
      const besideX = b.r[0] < a.r[2] + 14 && b.r[2] > a.r[0] - 14, besideY = b.r[1] < a.r[3] && b.r[3] > a.r[1];
      if (besideY && b.r[0] >= a.r[2]) right = Math.min(right, (b.r[0] - a.r[2]) / 2);
      if (besideY && b.r[2] <= a.r[0]) left = Math.min(left, (a.r[0] - b.r[2]) / 2);
      if (besideX && b.r[1] >= a.r[3]) down = Math.min(down, (b.r[1] - a.r[3]) / 2);
      if (besideX && b.r[3] <= a.r[1]) up = Math.min(up, (a.r[1] - b.r[3]) / 2);
    }
    a.grow = [up, right, down, left];
  }
  return rects;
}

const grow = (link, em) => link.grow.map((v) => `${n(-v / em)}em`).join(' ');

/** Characters to HTML, bold kept, so the invisible words sit under the drawn ones. */
function words(chars) {
  let html = '', bold = false, space = true;
  for (const k of chars) {
    if (!k.c.trim()) { if (!space) html += ' '; space = true; continue; }
    if (k.bold !== bold) { html = bold ? html.replace(/( ?)$/, '</b>$1') : `${html}<b>`; bold = k.bold; }
    html += esc(k.c === '\u02DC' ? '~' : k.c); space = false;
  }
  return html.trimEnd() + (bold ? '</b>' : '');
}

function textLayer(lines, links, crop, body, biggest) {
  const [cx, cy, W, H] = crop, px = (v) => `${n((v / W) * 100)}%`, py = (v) => `${n((v / H) * 100)}%`;
  const used = new Set();
  let html = '', inList = false;
  for (const chars of lines) {
    const size = mode(chars), first = chars.find((k) => k.c.trim()), bullet = isBullet(first.c);
    // cut the line where a link starts or ends, at icons, and at wide gaps
    const parts = [];
    let part = null;
    for (const k of chars) {
      if (isIcon(k.c) || (bullet && k === first)) { part = null; continue; }
      const mid = (k.x0 + k.x1) / 2, link = links.find(({ r }) => mid > r[0] && mid < r[2] && k.base > r[1] && k.base < r[3] + 1);
      if (!part || part.link !== link || k.x0 - part.x1 > size * 1.6) {
        if (!k.c.trim()) { if (part && part.link === link) part.chars.push({ ...k, c: ' ' }); continue; }
        parts.push(part = { link, chars: [], x0: k.x0, x1: k.x1, base: k.base, size });
      }
      part.chars.push(k);
      if (k.c.trim()) part.x1 = Math.max(part.x1, k.x1);
    }
    const cells = parts.map((p) => {
      const text = words(p.chars), em = size * SHRINK;
      const top = p.base - size * 0.92, tall = size * 1.2;
      const cls = size === body ? '' : ` class="s${String(size).replace('.', '_')}"`;
      if (!p.link) return `<span${cls} style="left:${px(p.x0 - cx)};top:${py(top - cy)};width:${px(p.x1 - p.x0)}">${text}</span>`;
      used.add(p.link);
      const [l, t, r, b] = p.link.r;
      return `<a${cls} href="${esc(p.link.uri)}" style="left:${px(l - cx)};top:${py(t - cy)};width:${px(r - l)};height:${py(b - t)};padding:${px(Math.max(0, top - t))} ${px(Math.max(0, r - p.x1))} 0 ${px(Math.max(0, p.x0 - l))};--grow:${grow(p.link, em)}">${text}</a>`;
    });
    if (!cells.length) continue;
    const tag = bullet ? 'li' : biggest && size === biggest ? 'h1' : size >= body * 1.15 ? 'h2' : 'p';
    if (bullet !== inList) { html += bullet ? '<ul role="list">' : '</ul>'; inList = bullet; }
    html += `<${tag}>${cells.join(' ')}</${tag}>`;
  }
  if (inList) html += '</ul>';
  // a link with no text under it (an icon, a picture) still has to work
  for (const l of links) if (!used.has(l)) {
    const [x0, y0, x1, y1] = l.r;
    html += `<a href="${esc(l.uri)}" aria-label="${esc(l.uri.replace(/^(https?:\/\/|mailto:|tel:)/, ''))}" style="left:${px(x0 - cx)};top:${py(y0 - cy)};width:${px(x1 - x0)};height:${py(y1 - y0)};--grow:${grow(l, body * SHRINK)}"></a>`;
  }
  return html;
}

/* ---------- all of it */

/** Where there is ink, in pt. */
function ink(mupdf, page) {
  const pix = page.toPixmap(mupdf.Matrix.scale(2, 2), mupdf.ColorSpace.DeviceGray, false, true);
  const data = pix.getPixels(), w = pix.getWidth(), h = pix.getHeight(), stride = pix.getStride(), box = [w, h, -1, -1];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (data[y * stride + x] < 245) {
    if (x < box[0]) box[0] = x; if (x > box[2]) box[2] = x;
    if (y < box[1]) box[1] = y; if (y > box[3]) box[3] = y;
  }
  return box[2] < 0 ? null : [box[0] / 2 + pix.getX() / 2, box[1] / 2 + pix.getY() / 2, (box[2] + 1 + pix.getX()) / 2, (box[3] + 1 + pix.getY()) / 2];
}

export async function drawResume(bytes) {
  const mupdf = await import('mupdf');
  const doc = mupdf.Document.openDocument(bytes, 'application/pdf');
  if (doc.needsPassword()) throw new Error('the PDF is locked with a password');
  const count = doc.countPages();
  if (!count) throw new Error('the PDF has no pages');

  const pages = Array.from({ length: count }, (_, i) => doc.loadPage(i));
  const inks = pages.map((p) => ink(mupdf, p));
  if (inks.every((b) => !b)) throw new Error('every page of the PDF is blank');
  const texts = pages.map(readText), all = texts.flat(2);
  const body = all.length ? mode(all) : 11, biggest = all.length ? Math.max(...texts[0].map(mode)) : 0;

  // one crop for all pages, so they line up
  const [bx0, by0, bx1, by1] = pages[0].getBounds(), some = inks.filter(Boolean), edge = (k, f) => f(...some.map((b) => b[k]));
  const x0 = Math.max(bx0, edge(0, Math.min) - PAD), y0 = Math.max(by0, edge(1, Math.min) - PAD);
  const W = Math.min(bx1, edge(2, Math.max) + PAD) - x0, H = Math.min(by1, edge(3, Math.max) + PAD) - y0;
  const crop = [x0, y0, W, H], assets = new Map();

  const sheets = pages.map((p, i) => `<article class="sheet"${count > 1 ? ` aria-label="page ${i + 1} of ${count}"` : ''}>${drawing(mupdf, p, i ? `${i}-` : '', crop, assets)}<div class="text">${textLayer(texts[i], hotspots(p), crop, body, i ? 0 : biggest)}</div></article>`);

  const whole = Math.ceil((H * MIN_BODY) / body + CHROME), sizes = [...new Set(texts.flat().map(mode))].filter((s) => s !== body);
  const css = `:root{--read:${Math.round((W * READ_BODY) / body)}px;--whole:${n(W / H, 5)}}`
    + `.sheet{aspect-ratio:${n(W)}/${n(H)}}.text{font-size:${n(100 / W * SHRINK * body, 4)}vw;font-size:${n(100 / W * SHRINK * body, 4)}cqw}`
    + sizes.map((s) => `.s${String(s).replace('.', '_')}{font-size:${n(s / body, 3)}em}`).join('')
    + `@media screen and (min-height:${whole}px){:root{--read:calc((100vh - ${CHROME}px)*var(--whole));--read:calc((100svh - ${CHROME}px - env(safe-area-inset-top) - env(safe-area-inset-bottom))*var(--whole))}}`
    + `@page{size:${n(bx1 - bx0)}pt ${n(by1 - by0)}pt;margin:0}@media print{.sheet{width:${n(W)}pt;margin:${n(y0 - by0)}pt 0 0 ${n(x0 - bx0)}pt}}`;
  return { css, html: sheets.join('\n'), assets, count };
}

/** Vite plugin: fills resume.html in dev and in build, from whatever PDF is in public/. */
export function resume() {
  let cache = { key: '' }, building = false;
  const draw = async () => {
    let bytes;
    try { bytes = readFileSync(file); } catch { throw new Error(`[resume] public/${PDF} is missing. Put the resume PDF there, with exactly that name.`); }
    const key = createHash('sha256').update(bytes).digest('hex');
    if (cache.key !== key) {
      try { cache = { key, ...(await drawResume(bytes)) }; }
      catch (e) { throw new Error(`[resume] public/${PDF} could not be drawn: ${e.message}. Export the PDF again and replace that file.`, { cause: e }); }
    }
    return cache;
  };
  return {
    name: 'resume',
    configResolved(c) { building = c.command === 'build'; },
    async buildStart() {
      if (!building) return;
      for (const [fileName, source] of (await draw()).assets) this.emitFile({ type: 'asset', fileName, source });
    },
    configureServer(server) {
      server.watcher.add(file);
      server.watcher.on('change', (f) => { if (f === file) server.ws.send({ type: 'full-reload' }); });
      server.middlewares.use(async (req, res, next) => {
        const name = (req.url ?? '').slice(1).split('?')[0];
        if (!name.startsWith('assets/resume-')) return next();
        const bytes = (await draw().catch(() => null))?.assets.get(name);
        if (!bytes) return next();
        res.setHeader('Content-Type', name.endsWith('.png') ? 'image/png' : 'image/jpeg');
        res.end(bytes);
      });
    },
    transformIndexHtml: {
      order: 'post',
      async handler(html, ctx) {
        if (!ctx.filename.endsWith('/resume.html')) return html;
        const { css, html: sheets } = await draw();
        for (const mark of ['<!--resume:css-->', '<!--resume:pages-->']) if (!html.includes(mark)) throw new Error(`[resume] resume.html has lost its ${mark} marker.`);
        return html.replace('<!--resume:css-->', () => `<style>${css}</style>`).replace('<!--resume:pages-->', () => sheets);
      },
    },
  };
}
