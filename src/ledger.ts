import { describe, type Record_ } from './film/data';

/** Keep the wall's place before its data arrives, so nothing below it jumps. */
const columns = (w: number) => Math.floor(w / (w > 700 ? 14 : 10));
export function reserve(canvas: HTMLCanvasElement) { const w = canvas.parentElement!.clientWidth, c = columns(w); if (c > 0) canvas.style.height = `${(Math.ceil(1794 / c) * w) / c}px`; }

/** Every submission as one square, in the order they were made. They light up one after another, then any of them can be read. */
export function ledger(canvas: HTMLCanvasElement, tag: HTMLElement, rec: Record_, reduced: MediaQueryList) {
  const g = canvas.getContext('2d')!, n = rec.s.length, ok = rec.s.map((_, i) => describe(rec, i).ok);
  let cols = 1, cell = 14, shown = 0, over = -1, started = 0;
  canvas.parentElement!.dataset.ready = '';
  const one = (i: number) => {
    const x = (i % cols) * cell, y = Math.floor(i / cols) * cell, s = cell - Math.max(2, cell * 0.24);
    g.clearRect(x, y, cell, cell);
    if (i === over) { g.fillStyle = '#ffffff'; g.fillRect(x, y, cell - 1, cell - 1); return; }
    if (i >= shown) { g.fillStyle = '#03341d'; g.fillRect(x, y, s, s); return; }
    if (ok[i]) { g.fillStyle = '#38f59a'; g.fillRect(x, y, s, s); } else { g.strokeStyle = '#4f9f77'; g.lineWidth = 1; g.strokeRect(x + 0.5, y + 0.5, s - 1, s - 1); }
  };
  const size = () => {
    const w = canvas.parentElement!.clientWidth, dpr = Math.min(3, devicePixelRatio || 1); if (!w) return;
    cols = columns(w); cell = w / cols; const h = Math.ceil(n / cols) * cell;
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr); canvas.style.height = `${h}px`; g.setTransform(dpr, 0, 0, dpr, 0, 0);
    for (let i = 0; i < n; i++) one(i);
  };
  let was = 0; new ResizeObserver(() => { const w = canvas.parentElement!.clientWidth; if (w !== was) { was = w; setTimeout(size); } }).observe(canvas.parentElement!);
  new IntersectionObserver((e, io) => {
    if (!e.some((x) => x.isIntersecting)) return; io.disconnect();
    if (reduced.matches) { shown = n; size(); return; }
    const step = (now: number) => { started ||= now; const k = Math.min(1, (now - started) / 2600), to = Math.round(n * (1 - Math.pow(1 - k, 2.2))); shown = to; for (let i = last; i < to; i++) one(i); last = to; if (k < 1) requestAnimationFrame(step); };
    let last = 0; requestAnimationFrame(step);
  }, { threshold: 0.15 }).observe(canvas);

  const read = (e: PointerEvent | MouseEvent) => {
    const r = canvas.getBoundingClientRect(), c = Math.floor((e.clientX - r.left) / cell), i = Math.floor((e.clientY - r.top) / cell) * cols + c;
    const id = c >= 0 && c < cols && i >= 0 && i < shown ? i : -1, was = over; over = id;
    if (was !== id) { if (was >= 0) one(was); if (id >= 0) one(id); }
    tag.hidden = id < 0; if (id < 0) return;
    const d = describe(rec, id); tag.replaceChildren(Object.assign(document.createElement('b'), { textContent: d.title }), d.verdict, document.createElement('br'), d.when);
    tag.style.transform = `translate(${Math.min(innerWidth - tag.offsetWidth - 8, Math.max(8, e.clientX + 18))}px, ${Math.max(8, e.clientY - tag.offsetHeight - 16)}px)`;
  };
  const leave = () => { const was = over; over = -1; if (was >= 0) one(was); tag.hidden = true; };
  canvas.addEventListener('pointermove', (e) => { if (e.pointerType !== 'touch') read(e); });
  canvas.addEventListener('click', read); canvas.addEventListener('pointerleave', (e) => { if (e.pointerType !== 'touch') leave(); });
  addEventListener('scroll', () => { if (over >= 0) leave(); }, { passive: true });
}
