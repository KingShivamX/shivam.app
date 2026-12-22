/**
 * The score. Written as notes and synthesised on the visitor's machine the first time they ask for sound:
 * no audio files, no samples, nothing licensed. 84 bpm, C minor, eight bars that turn around on a Db - G7.
 * This file is also its own worker: the loops are computed there, sample by sample, so the film never drops a
 * frame. (Plain arithmetic, not an OfflineAudioContext, which crawls on a busy machine.)
 */
const SR = 44100, LO = 22050, LOW = 11025, BEAT = 60 / 84, BEATS = 32, TAU = 2 * Math.PI;    // LO: all but the drums. LOW: pad
const { sin, exp, min, max, abs, floor, round } = Math;
const clamp = (x: number, a = 0, b = 1) => min(b, max(a, x));
const midi = (n: number) => 440 * Math.pow(2, (n - 69) / 12);
const swing = (b: number) => (abs((b * 4) % 2 - 1) < 0.01 ? b + 0.045 : b);

/* ---- the notes. beats count from 0 to 32 */
const CHORDS: [number, number, number, number[]][] = [                         // beat, length, root, hand (most fingers stay, the rest move by a step)
  [0, 4, 48, [58, 63, 65, 67]], [4, 4, 44, [58, 60, 63, 67]], [8, 4, 41, [56, 60, 63, 65]], [12, 4, 43, [56, 59, 63, 65]],      // Cm11  Abmaj9  Fm7  G7(b9 b13)
  [16, 4, 44, [58, 60, 63, 67]], [20, 4, 43, [58, 62, 65, 67]], [24, 4, 41, [56, 60, 63, 65]], [28, 2, 49, [56, 60, 63, 65]], [30, 2, 43, [56, 59, 63, 65]],   // Abmaj9  Gm7  Fm7  Dbmaj9  G7
];
const COMP = [[[0, 1, 1.6], [1.75, 0.45, 0.5], [2.75, 0.7, 1.1]], [[0, 0.85, 1.35], [1.5, 0.5, 0.4], [2.5, 0.66, 1.3]]];       // beat, velocity, length
const KICKS = [[0, 1], [1.75, 0.78], [2.5, 0.9], [4, 1], [4.75, 0.74], [6.5, 0.9], [8, 1], [9.75, 0.78], [10.5, 0.9], [12, 1], [13.75, 0.78], [14.5, 0.9], [15.25, 0.5],
  [16, 1], [17.75, 0.78], [18.5, 0.9], [20, 1], [20.75, 0.74], [22.5, 0.9], [23.75, 0.5], [24, 1], [25.75, 0.78], [26.5, 0.9], [28, 1], [30, 0.85]];
const GHOSTS = [[2.25, 0.1], [6.75, 0.15], [7.25, 0.1], [10.25, 0.12], [14.75, 0.17], [15.75, 0.2], [18.25, 0.1], [22.75, 0.16], [23.25, 0.1], [26.25, 0.13], [31.5, 0.3], [31.75, 0.5]];
const BASS: number[][] = [                                                     // beat, note, length, velocity, slide to
  [0, 36, 1.6, 1], [1.75, 36, 0.55, 0.8], [2.5, 36, 1.2, 0.9], [4, 32, 0.65, 1], [4.75, 32, 1.4, 0.85], [6.5, 32, 0.9, 0.9], [7.5, 32, 0.45, 0.7, 29],
  [8, 29, 1.6, 1], [9.75, 29, 0.55, 0.8], [10.5, 29, 1.4, 0.9, 41], [12, 31, 1.6, 1], [13.75, 31, 0.55, 0.8], [14.5, 31, 1.4, 0.9, 32],
  [16, 32, 1.6, 1], [17.75, 32, 0.55, 0.8], [18.5, 32, 1.2, 0.9], [20, 31, 0.65, 1], [20.75, 31, 1.4, 0.85], [22.5, 31, 0.9, 0.9], [23.5, 31, 0.45, 0.7, 29],
  [24, 29, 1.6, 1], [25.75, 29, 0.55, 0.8], [26.5, 29, 1.4, 0.9, 36], [28, 37, 1.9, 1, 31], [30, 31, 1.4, 0.95],
];
/* one tune, three lives: a small one, one that cannot finish, and the whole of it */
const TUNES: Record<'seed' | 'broken' | 'hook', number[][]> = {
  seed: [[0.5, 75, 1], [1.25, 74, 0.8], [2, 72, 0.85], [2.75, 67, 0.95], [8.5, 75, 0.9], [9.25, 74, 0.7], [10, 72, 0.8], [10.75, 68, 0.9]],
  broken: [[0.5, 75, 1], [1.25, 74, 0.8], [8.5, 75, 0.9], [9.25, 74, 0.8], [9.5, 74, 0.55], [9.75, 74, 0.35], [14.75, 67, 0.4]],
  hook: [[0.5, 75, 1], [1.25, 74, 0.8], [2, 72, 0.85], [2.75, 67, 0.95], [6, 70, 0.6], [6.75, 72, 0.65], [7.25, 74, 0.75],
    [8.5, 75, 1], [9.25, 74, 0.8], [10, 72, 0.85], [10.75, 68, 0.95], [13, 77, 0.7], [13.75, 75, 0.7], [14.5, 71, 0.8],
    [16.5, 75, 1], [17.25, 74, 0.8], [18, 72, 0.85], [18.75, 67, 0.95], [22, 70, 0.65], [22.75, 74, 0.7], [23.25, 77, 0.75],
    [24.5, 75, 1], [25.25, 77, 0.85], [26, 79, 1], [28.5, 80, 1], [29.25, 79, 0.85], [30, 77, 0.9], [30.75, 71, 0.8]],
};

/* ---- tools. every loop is a ring: what runs past the end lands on the start, so there is no seam to hide */
type Wave = Float32Array<ArrayBuffer>;
const ring = (beats: number, sr: number, ch = 1): Wave[] => Array.from({ length: ch }, () => new Float32Array(round(beats * BEAT * sr)));
const make = (s: number, sr: number, f: (t: number, i: number) => number): Wave => { const d = new Float32Array(floor(s * sr)); for (let i = 0; i < d.length; i++) d[i] = f(i / sr, i) * min(1, (s - i / sr) / 0.03); return d; };
const soft = (x: number) => { x = clamp(x, -3, 3); return (x * (27 + x * x)) / (27 + 9 * x * x); };       // tape-like saturation
function hiss(s: number, sr: number, a = 1234567) { return make(s, sr, () => (a = (Math.imul(a, 1103515245) + 12345) | 0) / 2147483648); }
/** Lay a sound into the ring at beat b. */
function lay(out: Wave[], src: Wave, sr: number, b: number, v: number, d = 9, pan = 0, rate = 1) {
  const n = out[0].length, i0 = round(b * BEAT * sr), len = min(floor(src.length / rate) - 1, round(d * sr)), end = 0.04 * sr;
  for (let k = 0; k < out.length; k++) { const o = out[k], g = v * (out.length < 2 ? 1 : k ? min(1, 1 + pan) : min(1, 1 - pan)); let j = ((i0 % n) + n) % n; for (let i = 0; i < len; i++) { const p = i * rate, q = p | 0; o[j] += (src[q] + (src[q + 1] - src[q]) * (p - q)) * g * min(1, (len - i) / end); if (++j === n) j = 0; } }
}
/** Add a whole ring to another, turned by b beats. */
function tap(out: Wave[], src: Wave, sr: number, b: number, v: number, pan = 0) { const n = src.length, s = n - round(b * BEAT * sr); out.forEach((o, k) => { const g = v * min(1, k ? 1 + pan : 1 - pan); for (let i = 0; i < n; i++) o[i] += src[(i + s) % n] * g; }); }
/** Two pole filter, in place. warm = samples from the end of the ring played first, so its memory matches at the seam. */
function filt(d: Wave, sr: number, type: 'low' | 'high' | 'band', f: number | ((i: number) => number), q = 0.7, warm = 0) {
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0, b0 = 0, b1 = 0, b2 = 0, a1 = 0, a2 = 0; const n = d.length;
  for (let i = -warm; i < n; i++) {
    if (i === -warm || (typeof f === 'function' && !(i & 63))) { const w = (TAU * (typeof f === 'function' ? f((i + n) % n) : f)) / sr, c = Math.cos(w), al = sin(w) / 2 / q, a0 = 1 + al; b1 = type === 'low' ? (1 - c) / a0 : type === 'high' ? -(1 + c) / a0 : 0; b0 = b1 ? abs(b1) / 2 : al / a0; b2 = b1 ? b0 : -b0; a1 = (-2 * c) / a0; a2 = (1 - al) / a0; }
    const x = d[i < 0 ? i + n : i], y = b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2; x2 = x1; x1 = x; y2 = y1; y1 = y; if (i >= 0) d[i] = y;
  }
  return d;
}
/** A room: two diffusers into eight delay lines that feed each other. Runs at 11 kHz whatever it is fed, which is dark, soft and cheap. */
function room(out: Wave[], sr: number, wet: number, secs: number, size = 1, warm = 0) {
  const step = round(sr / LOW), lens = [211, 263, 307, 359, 413, 479, 547, 641].map((x) => round(x * size)), lines = lens.map((x) => new Float64Array(x)), at = new Int32Array(8), lp = new Float64Array(8), g = Float64Array.from(lens, (x) => Math.pow(10, (-3 * x) / secs / LOW));
  const da = new Float64Array(57), db = new Float64Array(137), n = floor(out[0].length / step), L = out[0], R = out[out.length - 1]; let ia = 0, ib = 0, l0 = 0, r0 = 0;
  for (let i = -warm; i < n; i++) {
    const k = (i < 0 ? i + n : i) * step; let x = 0, s = 0, l = 0, r = 0; for (let j = k; j < k + step; j++) x += L[j] + R[j]; x /= 2 * step;
    const u = da[ia]; x -= 0.6 * u; da[ia] = x; x = u + 0.6 * x; if (++ia === 57) ia = 0; const w = db[ib]; x -= 0.6 * w; db[ib] = x; x = w + 0.6 * x; if (++ib === 137) ib = 0;
    for (let j = 0; j < 8; j++) { const o = lines[j][at[j]]; s += lp[j] += (o - lp[j]) * 0.65; if (j & 1) r += j & 2 ? -o : o; else l += j & 2 ? -o : o; }
    s /= 4; for (let j = 0; j < 8; j++) { const a = at[j]; lines[j][a] = (lp[j] - s) * g[j] + x; at[j] = a + 1 === lens[j] ? 0 : a + 1; }
    l *= wet; r *= wet; if (i >= 0) for (let j = 0; j < step; j++) { const f = (j + 1) / step; L[k + j] += l0 + (l - l0) * f; if (R !== L) R[k + j] += r0 + (r - r0) * f; } l0 = l; r0 = r;
  }
  return out;
}
/** Tape: a delay that drifts a whole number of times per loop. cents = how far the pitch leans. */
function tape(d: Wave, cents: number, turns: number, phase = 0) {
  const n = d.length, x = d.slice(), w = (TAU * turns) / n, depth = (cents * 0.000578) / w;   // in samples
  for (let i = 0; i < n; i++) { let p = i - depth * (1 + sin(w * i + phase)); if (p < 0) p += n; const q = p | 0, a = x[q]; d[i] = a + (x[q + 1 === n ? 0 : q + 1] - a) * (p - q); }
}

/* ---- the loops */
const NAMES = ['pad', 'keys', 'bass', 'drums', 'hats', 'seed', 'broken', 'hook', 'dust', 'duck'] as const, RATES = [LOW, LO, LO, SR, SR, LO, LO, LO, LO, LOW];
function compose(): Wave[][] {
  /* pad: a choir of soft saws, the root in the middle and the hand spread wide */
  const saw = Float32Array.from({ length: 2049 }, (_, i) => { let y = 0; for (let k = 1; k < 11; k++) y += sin((TAU * k * i) / 2048) / k; return y * 0.6; });
  const pad = ring(BEATS, LOW, 2), np = pad[0].length;
  for (const [b, len, root, hand] of CHORDS) [root, ...hand].forEach((m, i) => { for (const c of [-6, 6]) {
    const N = floor((len * BEAT + 0.6) * LOW), inc = (midi(m + c / 100) / LOW) * 2048, p = i ? (i - 2.5) * 0.45 + c / 60 : 0, l = 0.055 * min(1, 1 - p), r = 0.055 * min(1, 1 + p); let ph = i * 377, j = round(b * BEAT * LOW);
    for (let k = 0; k < N; k++) { const q = ph | 0, y = (saw[q] + (saw[q + 1] - saw[q]) * (ph - q)) * (k < 7500 ? k / 7500 : N - k < 6500 ? (N - k) / 6500 : 1); pad[0][j] += y * l; pad[1][j] += y * r; ph += inc; if (ph >= 2048) ph -= 2048; if (++j === np) j = 0; }
  } });
  pad.forEach((d) => filt(d, LOW, 'low', (i) => 480 - 150 * Math.cos((TAU * 8 * i) / np), 0.7, 2000)); room(pad, LOW, 0.12, 2.4, 1, 24000);

  /* keys: a sine bending a sine, plus the tick of the tine. played soft it is also duller */
  const ep = new Map<number, Wave>(), key = (m: number, hard: number) => { const id = m * 2 + hard; if (!ep.has(id)) { const w = TAU * midi(m), k = hard ? 1.5 : 0.7; ep.set(id, make(2.2, LO, (t) => min(1, t / 0.004) * (0.24 * exp(-t * 1.3) + 0.26 * exp(-t * 6)) * sin(w * t + k * (0.85 * exp(-t * 5) + 0.15) * sin(w * t)) + 0.04 * k * exp(-t * 38) * sin(w * 7 * t))); } return ep.get(id)!; };
  const keys = ring(BEATS, LO, 2), n = keys[0].length;
  CHORDS.forEach(([b, l, , hand], bar) => (l < 4 ? [[0, 0.95, 1.7]] : COMP[bar % 2]).forEach(([at, v, d]) => hand.forEach((m, i) => lay(keys, key(m, +(v > 0.6)), LO, swing(b + at) + i * 0.016, 0.5 * v * (i === 3 ? 1 : 0.8), d * BEAT + 0.1, (i - 1.5) * 0.25))));
  keys.forEach((d, k) => { for (let i = 0; i < n; i++) d[i] = soft(d[i] * 1.5) * 0.7 * (1 + (k ? 0.16 : -0.16) * sin((TAU * 32 * i) / n)); filt(d, LO, 'low', 2600, 0.6, 2000); tape(d, 7, 12, k); }); room(keys, LO, 0.1, 1.7, 1, 18000);

  /* bass: one voice, so a slide is a real slide. driven, so a phone speaker finds it too */
  const bass = ring(BEATS, LO); let ph = 0;
  for (const [b, m, l, v, to] of BASS) {
    const i0 = round(swing(b) * BEAT * LO), d = l * BEAT, N = floor(d * LO), f0 = midi(m), k = to ? Math.log(midi(to) / f0) : 0;
    for (let i = 0; i < N && i0 + i < n; i++) { const t = i / LO; ph += (f0 * exp(k * clamp((t / d - 0.48) / 0.28)) * (1 + 0.8 * exp(-t * 70))) / LO; bass[0][i0 + i] = soft(3 * v * min(1, t / 0.005) * exp((-1.1 * t) / d) * min(1, (d - t) / 0.03) * sin(TAU * ph)) * 0.34; }
  }
  filt(bass[0], LO, 'low', 1300, 0.6, 2000);

  /* drums: a kick that falls onto a low G, a snare of body, paper and air, ghosts between */
  const air = hiss(1, SR), kick = make(0.5, SR, (t, i) => soft(2.1 * min(1, t / 0.0015) * exp(-t * 7.5) * sin(TAU * (49 * t + 3.9 * (1 - exp(-t * 36))))) * 0.8 + 0.16 * exp(-t * 260) * (air[i] - air[i + 1]));
  const paper = filt(air.slice(0, SR * 0.5), SR, 'band', 1700, 0.6), top = filt(air.slice(9000, 9000 + SR * 0.5), SR, 'high', 4500);
  const snare = room([make(0.5, SR, (t, i) => soft(1.9 * min(1, t / 0.0008) * (0.62 * exp(-t * 24) * sin(TAU * (178 * t + 1.1 * (1 - exp(-t * 70)))) + 0.95 * exp(-t * 26) * paper[i] + 0.5 * exp(-t * 17) * top[i])) * 0.8)], SR, 0.05, 0.4, 0.5)[0], ghost = filt(snare.slice(0, SR * 0.2), SR, 'low', 2600);
  const drums = ring(BEATS, SR), N = drums[0].length; for (const [b, v] of KICKS) lay(drums, kick, SR, swing(b), v * 0.74);
  for (let b = 1; b < BEATS; b += 2) lay(drums, snare, SR, b + 0.015, b % 4 === 1 ? 0.8 : 0.84, 9, 0, b % 4 === 1 ? 1 : 0.985);       // the backbeat sits a hair late
  for (const [b, v] of GHOSTS) lay(drums, v < 0.25 ? ghost : snare, SR, swing(b) + 0.008, v * 1.1, 0.2, 0, 1.04);
  for (let i = 0; i < N; i++) drums[0][i] = soft(drums[0][i] * 1.15) * 0.92;

  /* hats: no two the same strength, a roll into bar 5, silence for the turn in bar 8 */
  const tin = filt(filt(air.slice(), SR, 'high', 7400), SR, 'high', 6000, 1.4), shut = make(0.09, SR, (t, i) => min(1, t / 0.0007) * exp(-t * 62) * tin[i + 5000]), openHat = make(0.42, SR, (t, i) => min(1, t / 0.002) * exp(-t * 10) * tin[i + 9000]);
  const hats = ring(BEATS, SR), hat = (b: number, v: number) => { const x = sin(b * 97.3); lay(hats, shut, SR, max(0, swing(b) + x * 0.004), v * 2 * (1 + x * 0.16), 9, 0, 1 + x * 0.05); };
  for (let i = 0; i < 118; i++) { const v = [0.3, 0, 0.19, 0.07, 0.27, 0.05, 0.2, i % 32 > 16 ? 0.1 : 0][i % 8]; if (v && !(i > 59 && i < 64)) hat(i / 4, v); }
  for (let i = 0; i < 6; i++) hat(15 + i / 6, 0.07 + i * 0.03); hat(23.125, 0.09); hat(27.375, 0.08); for (const b of [7.5, 19.5, 29.5]) lay(hats, openHat, SR, b, 0.3);

  /* the tune: a soft mallet. whole, it is doubled an octave down */
  const mallet = new Map<number, Wave>(), tune = (name: keyof typeof TUNES) => {
    const whole = name === 'hook', beats = whole ? BEATS : 16, dry = ring(beats, LO), out = ring(beats, LO, 2);
    for (const [b, m, v] of TUNES[name]) {
      if (!mallet.has(m)) { const w = TAU * midi(m); mallet.set(m, make(1.9, LO, (t) => min(1, t / 0.003) * (0.5 * exp(-t * 3.4) * sin(w * t) + 0.07 * exp(-t * 9) * sin(2 * w * t) + 0.1 * exp(-t * 22) * sin(4 * w * t)))); }
      lay(dry, mallet.get(m)!, LO, swing(b), v * 0.36); if (whole) lay(dry, mallet.get(m)!, LO, swing(b) + 0.01, v * 0.19, 1.9, 0, 0.5);
    }
    tape(dry[0], name === 'broken' ? 15 : 4, whole ? 14 : 7); tap(out, dry[0], LO, 0, 1); filt(dry[0], LO, 'low', 1500, 0.6, 2000);
    [[1.5, 0.26, 0.6], [3, 0.09, -0.6], [4.5, 0.03, 0.6]].forEach(([b, v, p]) => tap(out, dry[0], LO, b, v, p)); return room(out, LO, 0.1, 2.2, 1, 22000);
  };
  const tunes = [tune('seed'), tune('broken'), tune('hook')];

  /* dust: the record under it all, three turns of the plate. duck: not heard, it leans on the others under each kick */
  let a = 4242; const dust = [0, 1].map(() => { let e = 0, lp = 0; return Float32Array.from({ length: 5.4 * LO }, () => { a = (Math.imul(a, 1103515245) + 12345) | 0; const u = (a >>> 8) / 16777216; if (u > 0.9998) e = 0.5; e *= 0.85; return (lp += ((u - 0.5) * (0.008 + e * 0.5) - lp) * 0.6); }); });
  const duck = ring(BEATS, LOW); for (const [k, v] of KICKS) { const i0 = round(swing(k) * BEAT * LOW); for (let i = 0; i < 6000; i++) { const j = (i0 + i) % duck[0].length; duck[0][j] = min(duck[0][j], -v * min(1, i / 40, (6000 - i) / 1000) * exp(-i / 1500)); } }
  return [pad, keys, bass, drums, hats, ...tunes, dust, duck];
}
if (typeof document === 'undefined') self.onmessage = () => { const w = compose(); postMessage(w, { transfer: w.flat().map((d) => d.buffer) }); };
/** In the worker if there is one, here if not. */
const render = () => new Promise<Wave[][]>((done, fail) => {
  const here = () => { try { done(compose()); } catch (e) { fail(e); } };
  try { const w = new Worker(import.meta.url, { type: 'module' }); w.onmessage = (e) => { done(e.data); w.terminate(); }; w.onerror = (e) => { e.preventDefault(); here(); }; w.postMessage(0); } catch { here(); }
});

/* what plays when: pad keys bass drums hats tune dust, then how open the filter is (Hz) */
const MIX: [number, number[]][] = [
  [0, [1.2, 0.4, 0, 0, 0, 0, 1, 9000]], [0.8, [1, 0.4, 0, 0, 0, 0.6, 1, 9000]], [1.2, [0.7, 0.5, 0, 0, 0, 1.25, 1, 12000]], [1.75, [0.7, 0.45, 0, 0, 0, 1.1, 1, 12000]],
  [1.95, [1.1, 0, 0.35, 0, 0, 0.8, 1, 1100]], [2.7, [1, 0.2, 0.4, 0, 0, 0.8, 1, 1600]], [3.2, [0.75, 0.85, 0.45, 0, 0.5, 0, 0.9, 9000]], [4.1, [0.5, 0.85, 0.6, 0.4, 0.7, 0, 0.8, 12000]],
  [4.5, [0.5, 0.85, 0.72, 0.72, 0.8, 0, 0.7, 16000]], [5.4, [0.5, 0.85, 0.78, 0.8, 0.85, 0, 0.7, 16000]], [6.1, [0.5, 0.9, 0.78, 0.8, 0.85, 0.5, 0.7, 16000]], [6.8, [0.6, 0.9, 0.72, 0.72, 0.75, 0.5, 0.7, 16000]],
  [7.1, [0.9, 0.6, 0.55, 0.5, 0.4, 0, 1, 420]], [7.6, [1, 0.4, 0.3, 0, 0, 0, 1, 500]], [8.2, [1.1, 0.7, 0.3, 0, 0.4, 0.7, 1, 5000]], [8.36, [1, 0.4, 0, 0, 0, 0.6, 1, 3000]], [8.429, [1, 0.4, 0, 0, 0, 0.6, 1, 3000]],      // a held breath
  [8.43, [0.75, 0.88, 0.8, 0.84, 0.9, 1.2, 0.7, 18000]], [10, [0.7, 0.85, 0.76, 0.76, 0.8, 1, 0.8, 18000]],
];
function mixAt(T: number) { let i = 0; while (i < MIX.length - 2 && T > MIX[i + 1][0]) i++; const [a, x] = MIX[i], [b, y] = MIX[i + 1], t = clamp((T - a) / (b - a)); return x.map((v, j) => v + (y[j] - v) * t); }

function noise(c: BaseAudioContext) { const b = c.createBuffer(1, SR, SR); b.copyToChannel(hiss(1, SR), 0); return b; }
const env = (p: AudioParam, t: number, peak: number, attack: number, decay: number) => { p.setValueAtTime(0.0001, t); p.linearRampToValueAtTime(peak, t + attack); p.exponentialRampToValueAtTime(0.0001, t + attack + decay); };

export class Score {
  private ctx?: AudioContext; private bufs: AudioBuffer[] = []; private to: AudioNode[] = []; private knobs: AudioParam[] = []; private set: number[] = []; private src: [AudioBufferSourceNode, GainNode][] = [];
  private master!: GainNode; private fx!: GainNode; private t0 = 0; private lastT = 0; private dead = false; private noise!: AudioBuffer; private half = NaN; private open: boolean[] = [];
  on = false; ready = false;
  constructor(private made?: AudioContext) {}                                 // made during the tap, before this file had loaded

  async toggle(): Promise<boolean> {
    if (this.on) { this.on = false; this.hush(); return false; }
    try {
      if (!this.ctx) this.wire();
      this.on = true; this.ctx!.resume().catch(() => {});
      if (!this.ready) { this.bufs = (await render()).map((w, i) => { const b = this.ctx!.createBuffer(w.length, w[0].length, RATES[i]); w.forEach((d, k) => b.copyToChannel(d, k)); return b; }); this.ready = true; }
    } catch { this.on = false; return false; }                                  // a browser that cannot render it stays silent, the page goes on
    if (!this.on) return false;
    if (!this.src.length && !this.dead) this.start();
    this.swell(); return true;
  }
  private hush() { const c = this.ctx!; this.master.gain.setTargetAtTime(0, c.currentTime, 0.12); setTimeout(() => { if (!this.on || document.hidden) void c.suspend(); }, 600); }
  private swell() { const c = this.ctx!; void c.resume(); this.master.gain.cancelScheduledValues(c.currentTime); this.master.gain.setTargetAtTime(0.85, c.currentTime, 0.25); }
  private wire() {
    const c = (this.ctx = this.made ?? new AudioContext({ sampleRate: SR, latencyHint: 'interactive' })), gain = (v: number, to: AudioNode) => { const g = c.createGain(); g.gain.value = v; g.connect(to); return g; };
    const comp = c.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 3.2; comp.attack.value = 0.004; comp.release.value = 0.18;
    const clip = c.createWaveShaper(); clip.curve = Float32Array.from({ length: 2049 }, (_, i) => Math.tanh((i / 1024 - 1) * 2) * 0.92); clip.connect(c.destination); comp.connect(gain(0.5, clip));   // nothing leaves above 0.89
    this.master = gain(0, comp); this.fx = gain(1, this.master); this.noise = noise(c);
    const filter = c.createBiquadFilter(), side = c.createStereoPanner(); filter.frequency.value = 9000; filter.connect(this.master); side.pan.value = 0.16; side.connect(filter);
    const lean = gain(1, filter), leanBass = gain(1, filter);
    const g = [lean, lean, leanBass, filter, side, lean, filter].map((to) => gain(0, to)), duck = gain(0, lean.gain as unknown as AudioNode); duck.connect(gain(0.9, leanBass.gain as unknown as AudioNode));
    this.to = [g[0], g[1], g[2], g[3], g[4], gain(0, g[5]), gain(0, g[5]), gain(0, g[5]), g[6], duck];
    this.knobs = [...g.map((x) => x.gain), filter.frequency, duck.gain, ...[5, 6, 7].map((i) => (this.to[i] as GainNode).gain)];
    document.addEventListener('visibilitychange', () => { if (this.on) { if (document.hidden) this.hush(); else this.swell(); } });
  }
  private start() {
    const c = this.ctx!, t = (this.t0 = c.currentTime + 0.03); this.half = NaN;
    this.src = this.bufs.map((b, i) => { const n = c.createBufferSource(), g = c.createGain(); n.buffer = b; n.loop = true; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(1, t + 0.003); n.connect(g); g.connect(this.to[i]); n.start(t); return [n, g]; });
  }
  private stop(slow: number) { const t = this.ctx!.currentTime; for (const [s, g] of this.src) { s.playbackRate.setValueAtTime(1, t); s.playbackRate.linearRampToValueAtTime(0.02, t + slow); g.gain.cancelScheduledValues(t); g.gain.setValueAtTime(1, t); g.gain.setValueAtTime(1, t + slow * 0.6); g.gain.linearRampToValueAtTime(0, t + slow); s.stop(t + slow); } this.src = []; }
  private turn(i: number, v: number, t: number, tau: number) { const was = this.set[i]; if (Math.abs(v - was) <= Math.abs(was) * 0.004) return; this.set[i] = v; this.knobs[i].setTargetAtTime(v, t, tau); }

  /** 0..1, follows the kick you hear. Drives the light, never the camera. */
  beat(): number {
    if (!this.on || !this.src.length) return 0;
    const b = ((this.ctx!.currentTime - this.t0) / BEAT) % BEATS; let d = BEATS, w = 0;
    for (const [k, v] of KICKS) { const x = b - swing(k); if (x >= 0 && x < d) { d = x; w = v; } }
    return Math.exp(-d * 5) * w * Math.min(1, this.set[3] || 0);
  }
  update(T: number, cut: boolean) {
    const was = this.lastT; this.lastT = T;
    if (!this.on || !this.ready) return;
    const c = this.ctx!, t = c.currentTime;
    if (cut && !this.dead) { this.dead = true; this.stop(0.42); this.thud(); }
    if (!cut && this.dead) { this.dead = false; this.slam(); this.start(); }
    if (was < 7.2 && T >= 7.2 && T < 7.5) this.ding();
    if (was < 8.43 && T >= 8.43 && T < 8.8 && !this.dead) { this.stop(0.05); this.start(); this.slam(); }       // the drop lands with the word
    /* levels glide with the scroll, but bass, drums, hats and tune only come in on beat 1 or 3 */
    const m = mixAt(T), half = Math.floor((t + 0.05 - this.t0) / BEAT / 2), edge = half !== this.half; this.half = half;
    m.push(0, +(T < 1.85 || (T > 6 && T < 8.43)), +(T >= 1.85 && T <= 6), +(T >= 8.43));
    m.forEach((v, i) => { let tau = 0.12; if (i === 8) v = this.set[3] * 0.5; if (i > 1 && i < 6) { const shut = !this.open[i]; this.open[i] = v > 0.03 && (edge || !shut); if (!this.open[i]) v = 0; else if (shut) tau = 0.012; } this.turn(i, v, t, tau); });
  }
  private shot(f0: number, f1: number, d: number, v: number, at = 0, type: OscillatorType = 'sine') { const c = this.ctx!, t = c.currentTime + at, o = c.createOscillator(), g = c.createGain(); o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + d); env(g.gain, t, v, 0.004, d); o.connect(g); g.connect(this.fx); o.start(t); o.stop(t + d + 0.1); }
  private burst(d: number, v: number, f: number) { const c = this.ctx!, t = c.currentTime, s = c.createBufferSource(), g = c.createGain(), q = c.createBiquadFilter(); s.buffer = this.noise; q.type = 'lowpass'; q.frequency.setValueAtTime(f, t); q.frequency.exponentialRampToValueAtTime(120, t + d); env(g.gain, t, v, 0.002, d); s.connect(q); q.connect(g); g.connect(this.fx); s.start(t, 0, d + 0.05); }
  private thud() { this.shot(120, 28, 0.8, 0.7); this.burst(0.25, 0.4, 3000); }
  private slam() { this.shot(90, 34, 1.1, 0.8); this.burst(0.7, 0.35, 5000); }
  private ding() { this.shot(784, 784, 0.5, 0.16); this.shot(1568, 1568, 0.8, 0.14, 0.11); }                        // two Gs: in key over every chord
  tick() { if (this.on && this.ready) this.shot(2100, 1500, 0.02, 0.07, 0, 'square'); }
}
/** For tests: compute every loop and report how loud it is and whether its seam is shut. */
export async function measureScore() {
  const t = performance.now(), all = await render(), o: Record<string, Record<string, number>> = { all: { ms: round(performance.now() - t) } };
  all.forEach((w, i) => { const d = w[0]; let p = 0, e = 0, m = 0; for (const x of d) { p = max(p, abs(x)); e += x * x; m += x; } o[NAMES[i]] = { peak: +p.toFixed(3), rms: +Math.sqrt(e / d.length).toFixed(4), seam: +abs(d[0] - d[d.length - 1]).toFixed(4), dc: +(m / d.length).toFixed(5), mb: +((w.length * d.length * 4) / 1e6).toFixed(2) }; });
  return o;
}
