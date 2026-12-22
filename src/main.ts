import './style.css';
import { loadRecord, describe } from './film/data';
import type { World } from './film/world';
import { ledger, reserve } from './ledger';

const root = document.documentElement;
const $ = <E extends HTMLElement>(s: string) => document.querySelector<E>(s)!;
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));

/* ------------------------------------------------------------------ the message form works with or without the film */
{
  const form = $<HTMLFormElement>('#submit'), box = $<HTMLTextAreaElement>('#message'), verdict = $('#verdict');
  box.addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); form.requestSubmit(); } });
  box.addEventListener('input', () => box.removeAttribute('aria-invalid'));
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const text = box.value.trim();
    if (!text) { box.setAttribute('aria-invalid', 'true'); verdict.textContent = 'nothing to submit yet. write a line first.'; box.focus(); return; }
    location.href = `mailto:shivamhippalgave@gmail.com?subject=${encodeURIComponent('submission from shivam.app')}&body=${encodeURIComponent(text)}`;
    verdict.textContent = 'it is in your mail app now. press send there.';
  });
}

reserve($<HTMLCanvasElement>('#ledger'));
loadRecord().then((rec) => ledger($<HTMLCanvasElement>('#ledger'), $('#tag'), rec, reduced)).catch(() => $('.ledger').remove());

/* ------------------------------------------------------------------ film */
const shots = [...document.querySelectorAll<HTMLElement>('.shot')], credits = $('#credits');
const cues = shots.flatMap((s, i) => [...s.querySelectorAll<HTMLElement>('[data-from]')].map((el) => ({ el, from: i + +el.dataset.from!, to: i + +el.dataset.to!, on: el.hasAttribute('data-on') })));
const links = [...document.querySelectorAll<HTMLAnchorElement>('.tests a')];
let tops: number[] = [], long = 1, sizeW = 0, sizeH = 0, paused = false;

function measure() {
  tops = [...shots, credits].map((s) => s.offsetTop); long = credits.offsetHeight; sizeW = innerWidth; sizeH = innerHeight;
}
/** Scroll position to film time. Whole numbers are chapter starts. */
function filmTime() {
  const y = scrollY; let i = 0;
  while (i < tops.length - 2 && y >= tops[i + 1]) i++;
  return clamp(i + (y - tops[i]) / (tops[i + 1] - tops[i] || 1), 0, 9);
}

function startingTier() {
  const mem = (navigator as { deviceMemory?: number }).deviceMemory ?? 8, cores = navigator.hardwareConcurrency ?? 8;
  if (matchMedia('(pointer: coarse)').matches || innerWidth < 720) return mem <= 3 || cores < 4 ? 0 : 1;   // Safari says 4 cores for every iPhone
  return cores <= 4 || mem <= 4 ? 1 : 2;
}

async function film() {
  const canvas = $<HTMLCanvasElement>('#film-canvas');
  if (!document.createElement('canvas').getContext('webgl2')) throw new Error('no WebGL2');
  root.classList.add('film', 'ready'); measure();
  const face = 'Anybody, sans-serif';
  const late = new Promise<never>((_, no) => setTimeout(no, 20000, new Error('the film files are too slow to arrive')));
  const [{ World }, tl, { stepCount }, rec] = await Promise.race([late, Promise.all([
    import('./film/world'), import('./film/timeline'), import('./film/states'), loadRecord(),
    document.fonts.load(`800 58px ${face}`), document.fonts.load(`600 36px ${face}`),
  ])]);
  let world: World;   // assigned below; a failure anywhere here lands on the text version
  const forced = new URLSearchParams(location.search).get('tier');
  world = new World(canvas, rec, face, forced ? +forced : startingTier()); await world.warm();

  /* sound is loaded only when asked for */
  const sound = $<HTMLButtonElement>('#sound'), soundLabel = $('#sound span'); let score: import('./audio').Score | undefined;
  sound.addEventListener('click', async () => {
    sound.disabled = true;
    if (!score) { soundLabel.textContent = 'tuning'; const c = new AudioContext({ sampleRate: 44100, latencyHint: 'interactive' }); c.resume().catch(() => {}); score = new (await import('./audio')).Score(c); }   // opened inside the tap itself, or Safari keeps it silent
    let on = await score.toggle(); if (on && paused) on = await score.toggle(); sound.disabled = false; sound.setAttribute('aria-pressed', String(on)); soundLabel.textContent = on ? 'sound on' : 'sound off'; listen.textContent = on ? 'stop it' : 'play it';
  });
  const listen = $<HTMLButtonElement>('#listen'); listen.addEventListener('click', () => sound.click());
  const pause = $<HTMLButtonElement>('#pause'), pauseLabel = $('#pause span');
  pause.addEventListener('click', () => { paused = !paused; pause.setAttribute('aria-pressed', String(paused)); pauseLabel.textContent = paused ? 'play' : 'pause'; if (paused && score?.on) sound.click(); });

  const statusEl = $('#status'), statusText = $('#status-text'), statusTest = $('#status-test'), ratingEl = $('#rating'), contestEl = $('#contest'), clockEl = $('#clock'), tag = $('#tag');
  const text = (el: HTMLElement, v: string) => { if (el.textContent !== v) el.textContent = v; };
  let lastClock = -1;
  function ui(T: number) {
    for (const c of cues) { const on = T >= c.from && T < c.to; if (on !== c.on) { c.on = on; c.el.toggleAttribute('data-on', on); } }
    const i = Math.min(8, Math.floor(T)), s = shots[i], q = T - i, cut = tl.isCut(T);
    const settled = i === 0 || i === 4 || q > (i === 8 ? 0.42 : i === 5 ? 0.5 : i === 7 ? 0.58 : 0.2);
    const [word, on = ''] = (settled ? s.dataset.status! : `running on test ${i}`).split(/(?= on test)/); text(statusText, word); text(statusTest, on);
    statusEl.dataset.tone = !settled ? '' : 'bad' in s.dataset ? 'bad' : 'good' in s.dataset ? 'good' : '';
    root.classList.toggle('cut', cut); root.classList.toggle('green', T > 7.66);
    root.classList.toggle('ending', credits.getBoundingClientRect().top < innerHeight - 24);
    links.forEach((a, k) => { const p = clamp(k < 8 ? T - (k + 1) : (T - 8.98) * 50, 0, 1).toFixed(3); if (a.style.getPropertyValue('--p') !== p) a.style.setProperty('--p', p); if (k < 8 && k + 1 === i) a.setAttribute('aria-current', 'step'); else a.removeAttribute('aria-current'); });
    if (i === 4) { const k = clamp(Math.floor(tl.climbK(T)), 1, stepCount()); text(ratingEl, String(rec.c[k - 1][1])); text(contestEl, rec.c[k - 1][0]); }
    if (cut) { const sec = Math.round(clamp((T - tl.CUT[0] - 0.02) / 0.17, 0, 1) * 1200); if (sec !== lastClock) { if (Math.abs(sec - lastClock) > 20) score?.tick(); lastClock = sec; text(clockEl, `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`); } }
  }

  /* reading a slab: the opening and the ending hold still long enough to point at one */
  const canRead = (T: number) => T < 0.4 || (T > 8.5 && T < 8.96);
  let px = -1, py = -1, dirty = false;
  const show = (x: number, y: number) => {
    const id = canRead(shown) ? world.pick(x, y) : -1;
    if (id !== world.hover) {
      world.hover = id; tag.hidden = id < 0;
      if (id >= 0) { const d = describe(rec, id); tag.replaceChildren(Object.assign(document.createElement('b'), { textContent: d.title }), `${d.verdict}`, document.createElement('br'), d.when); }
    }
    if (id >= 0) { const w = tag.offsetWidth, h = tag.offsetHeight; tag.style.transform = `translate(${clamp(x + 18, 8, innerWidth - w - 8)}px, ${clamp(y - h - 16, 8, innerHeight - h - 8)}px)`; }
  };
  addEventListener('pointermove', (e) => { if (e.pointerType === 'touch') { world.pointer.set((e.clientX / innerWidth) * 2 - 1, 0); return; } px = e.clientX; py = e.clientY; dirty = true; world.pointer.set((px / innerWidth) * 2 - 1, 1 - (py / innerHeight) * 2); }, { passive: true });
  document.addEventListener('pointerleave', () => { world.pointer.set(0, 0); px = -1; dirty = true; });
  addEventListener('click', (e) => { if ((e.target as Element).closest('a,button,textarea,summary,.credits')) return; show(e.clientX, e.clientY); });

  let shown = filmTime(), fade = 1, cutTo = -1, time = 0, last = 0, slow = 0, seen = 0, tick = 0, drawn = '', settledAt = performance.now();
  const STILLS = [0.3, 1.4, 2.4, 3.5, 4.3, 4.6, 4.84, 5.3, 5.62, 5.8, 6.4, 6.66, 7.4, 7.62, 8.62];
  const still = (T: number) => STILLS.reduce((a, b) => (Math.abs(b - T) < Math.abs(a - T) ? b : a));

  let held = 0, heldY = 0;
  function frame(now: number) {
    requestAnimationFrame(frame);
    const dt = Math.min(0.1, (now - (last || now)) / 1000); last = now;
    if (sizeW !== innerWidth || sizeH !== innerHeight) keep();                                                 // whichever comes first, the event or the frame
    const target = filmTime(); held = target; heldY = scrollY;
    const calm = reduced.matches, goal = calm ? still(target) : target;
    if (calm ? goal !== shown && cutTo < 0 : Math.abs(goal - shown) > 1.15 && cutTo < 0) cutTo = goal;      // far jumps are a film cut, not a fast forward
    if (cutTo >= 0) { fade -= dt * 6; if (fade <= 0) { shown = goal; cutTo = -1; fade = 0; } } else fade = Math.min(1, fade + dt * 4);
    if (!calm && cutTo < 0) { shown += (goal - shown) * (1 - Math.exp(-dt * 7.5)); if (Math.abs(goal - shown) < 0.00004) shown = goal; }
    if (!paused && !calm) time += dt;
    const T = shown; ui(calm ? target : T);
    score?.update(T, tl.isCut(T));
    if (dirty) settledAt = now;
    if (dirty || !canRead(T) || ++tick % 8 === 0) { dirty = false; if (px >= 0 || (world.hover >= 0 && !canRead(T))) show(px, py); }
    if (credits.getBoundingClientRect().top <= 0) { seen = 0; return; }                                       // fully covered: draw nothing
    const key = `${T.toFixed(5)}|${time}|${fade}|${world.hover}|${innerWidth}x${innerHeight}|${world.tier}`;
    if (key === drawn && (paused || calm) && now - settledAt > 4000) return;                                     // nothing changed: rest
    if (key !== drawn) settledAt = now; drawn = key;
    world.resize();
    world.render(T, time, dt, { beat: score?.beat() ?? 0, still: calm, fade });
    if (!root.classList.contains('running')) root.classList.add('running');
    if (!forced && dt > 0 && dt < 0.1 && document.visibilityState === 'visible') {                              // late frames: step quality down, wait, look again
      seen++; if (seen > 20) slow = slow * 0.97 + (dt > 0.0205 ? 0.03 : 0);
      if (slow > 0.4 && world.tier > 0) { world.setTier(world.tier - 1); slow = 0; seen = -30; }
    }
  }
  /* turning the phone or resizing the window changes every height: stay on the same moment of the film (or the same line of the credits) */
  const keep = () => {
    const was = tops, T = held, past = (heldY - was[9]) / long; measure();
    if (was.length === tops.length && was.every((t, i) => t === tops[i])) return;
    const i = Math.min(8, Math.floor(T)); scrollTo({ top: T >= 9 ? tops[9] + past * long : tops[i] + (T - i) * (tops[i + 1] - tops[i]), behavior: 'instant' });
    if (!reduced.matches) shown = filmTime(); held = filmTime(); heldY = scrollY;
  };
  addEventListener('resize', keep); document.fonts.ready.then(measure);
  if (import.meta.env.DEV || new URLSearchParams(location.search).has('debug')) window.__film = { world, at: () => shown, tops: () => tops, go: (T: number) => { const i = Math.min(8, Math.floor(T)); scrollTo({ top: tops[i] + (T - i) * (tops[i + 1] - tops[i]), behavior: 'instant' }); }, measureScore: async () => (await import('./audio')).measureScore(), sheet: import.meta.env.DEV ? async (t: number[], c?: number, w?: number) => (await import('./dev/sheet')).sheet(world, t, c, w) : undefined };
  const jump = new URLSearchParams(location.search).get('t'); if (jump) (window.__film as { go(T: number): void })?.go(+jump);
  measure(); shown = reduced.matches ? still(filmTime()) : filmTime();
  requestAnimationFrame(frame);
}
film().catch((e) => {
  root.classList.remove('film', 'running', 'cut', 'green', 'ending');
  console.info('film unavailable, showing the text version:', e); });
