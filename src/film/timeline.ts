import { Color, Vector3 } from 'three';
import { S, BRIDGE_Y, HALL, stairAt, stepCount, wordView } from './states';

/**
 * Film time T = chapter + progress through that chapter's section (0 = title ... 8 = accepted, 9 = credits).
 * Everything below is a function of T, so scrolling back rewinds the film exactly.
 */
export const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const smooth = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };

/* ------------------------------------------------------------------ which layout becomes which, and when */
interface Move { at: [number, number]; a: number; b: number; stagger: number; fall: number; spin: number; flip: number; part: number; t: number }
const go = (from: number, to: number, a: number, b: number, stagger: number, o: Partial<Move> = {}): Move => ({ at: [from, to], a, b, stagger, fall: 0, spin: 0, flip: 0, part: 0, t: 0, ...o });
const MOVES: Move[] = [
  go(0.52, 1.14, S.CLOUD, S.HOUSE, 0.9, { spin: 1, part: 5 }),
  go(1.72, 2.2, S.HOUSE, S.RUIN, 0.7, { fall: 1, part: 3.4 }),
  go(2.74, 3.42, S.RUIN, S.TOWERS, 1.6, { part: 3 }),
  go(3.76, 4.2, S.TOWERS, S.STAIRS, 1.4, { part: 7 }),
  go(4.86, 5.2, S.STAIRS, S.HALL, 1.2, { spin: 1, flip: 1, part: 5 }),
  go(5.84, 6.24, S.HALL, S.BRIDGE, 1.3, { spin: 1, flip: 1, part: 5 }),
  go(6.78, 7.18, S.BRIDGE, S.CROWD, 0.8, { part: 5 }),
  go(7.66, 8.42, S.CROWD, S.CLOUD, 1.1, { spin: 1, part: 5 }),
];
export function moveAt(T: number) {
  let m = MOVES[0];
  for (const x of MOVES) if (T >= x.at[0]) m = x;
  m.t = clamp((T - m.at[0]) / (m.at[1] - m.at[0]));
  return m;
}

/* ------------------------------------------------------------------ the sky is the verdict */
const hex = (h: string, k = 1) => { const c = new Color(h); return [c.r * k, c.g * k, c.b * k]; };
export interface Look {
  horizon: number[]; zenith: number[]; glow: number[]; glowDir: number[]; glowSize: number[]; fog: number[];
  key: number[]; keyDir: number[]; ambient: number[]; slab: number[]; no: number[]; yes: number[];
  exposure: number[]; vignette: number[]; float: number[]; wet: number[]; stamp: number[]; grain: number[]; scrim: number[];
}
const RED: Look = {
  horizon: hex('#c90d07'), zenith: hex('#300103'), glow: [2.1, 0.05, 0.022], glowDir: [-0.62, 0.14, -0.78], glowSize: [6], fog: [0.0135],
  key: [3.4, 0.5, 0.3], keyDir: [-0.55, 0.42, -0.6], ambient: [0.42], slab: hex('#232021'), no: [2.6, 0.12, 0.05], yes: [1.5, 1.35, 1.2],
  exposure: [1], vignette: [0.42], float: [1], wet: [1], stamp: [0.9], grain: [0.055], scrim: [0.42],
};
const ASH: Look = { ...RED,
  horizon: hex('#cfcac0'), zenith: hex('#6d747c'), glow: [0.95, 0.76, 0.5], glowDir: [0.5, 0.16, -0.85], glowSize: [8], fog: [0.0098],
  key: [7.5, 6, 4.3], keyDir: [0.86, 0.42, 0.1], ambient: [0.27], slab: hex('#4a4744'), no: [1.7, 0.6, 0.12], yes: [3.2, 2.1, 0.9],
  vignette: [0.3], float: [0], wet: [0.85], stamp: [0.3], exposure: [1.12], scrim: [0.66] };
const BAD: Look = { ...RED, glowDir: [0.25, 0.1, -0.96], fog: [0.021], float: [0], horizon: hex('#bd0b06'), glow: [2, 0.05, 0.02], keyDir: [0.35, 0.3, -0.75] };
const SPARK: Look = { ...RED, horizon: hex('#a00d07'), zenith: hex('#150102'), glow: [6, 0.62, 0.16], glowDir: [0, 0.075, -1], glowSize: [26], fog: [0.017], float: [0],
  key: [5, 1.1, 0.5], keyDir: [0.04, 0.24, -0.95] };
const CLIMB: Look = { ...RED, horizon: hex('#980c06'), zenith: hex('#170102'), glow: [2.3, 0.1, 0.035], glowDir: [0.62, 0.3, -0.72], glowSize: [8], fog: [0.0115],
  key: [4.2, 0.85, 0.5], keyDir: [0.35, 0.62, -0.35], float: [0], ambient: [0.62] };
const CLIMB2: Look = { ...CLIMB, horizon: hex('#cc1608'), glow: [2.8, 0.17, 0.05], fog: [0.0088], keyDir: [0.6, 0.5, 0.35] };
const HALLS: Look = { ...RED, horizon: hex('#2e0302'), zenith: hex('#050001'), glow: [0.5, 0.02, 0.008], glowDir: [0, 0.05, -1], glowSize: [10], fog: [0.0145],
  key: [0.5, 0.1, 0.07], keyDir: [0.2, 0.9, 0.3], ambient: [0.45], no: [2.1, 0.085, 0.035], yes: [1.75, 1.62, 1.5], float: [0], stamp: [0] };
const DUSK: Look = { ...RED, horizon: hex('#a5190d'), zenith: hex('#12050b'), glow: [2.9, 0.42, 0.14], glowDir: [0.36, 0.06, -0.93], glowSize: [12], fog: [0.0112],
  key: [4.2, 1.25, 0.7], keyDir: [0.62, 0.34, -0.5], float: [0], ambient: [0.55] };
const NIGHT: Look = { ...RED, horizon: hex('#10151a'), zenith: hex('#030405'), glow: [0, 0, 0], glowSize: [8], fog: [0.026],
  key: [0.3, 0.38, 0.46], keyDir: [0.3, 0.55, -0.6], ambient: [0.55], slab: hex('#33353a'), float: [0], stamp: [0.3], yes: [0.9, 1, 1] };
const GREEN: Look = { ...RED, horizon: hex('#04a544'), zenith: hex('#01381a'), glow: [0.012, 1.0, 0.17], glowDir: [0, 0.2, -0.98], glowSize: [5], fog: [0.0068],
  key: [0.3, 2.6, 1.1], keyDir: [-0.45, 0.6, -0.5], slab: hex('#18201c'), no: [1.5, 0.1, 0.04], yes: [0.62, 1.9, 1.05], float: [0], ambient: [0.5], vignette: [0.3], scrim: [0.36] };
const TITLE = RED;
const LOOKS: [number, Look][] = [
  [0, TITLE], [0.6, TITLE], [0.98, ASH], [1.7, ASH], [1.96, BAD], [2.7, BAD], [3.2, SPARK], [3.74, SPARK], [4.12, CLIMB], [4.5, CLIMB], [4.8, CLIMB2],
  [4.9, CLIMB2], [5.14, HALLS], [5.84, HALLS], [6.16, DUSK], [6.76, DUSK], [7.08, NIGHT], [7.6, NIGHT], [7.9, GREEN], [9.5, GREEN],
];
const KEYS = Object.keys(RED) as (keyof Look)[];
export function lookAt_(T: number, out: Look): Look {
  let i = 0;
  while (i < LOOKS.length - 2 && T > LOOKS[i + 1][0]) i++;
  const [ta, a] = LOOKS[i], [tb, b] = LOOKS[i + 1], t = smooth(ta, tb, T);
  for (const k of KEYS) { const o = out[k], p = a[k], q = b[k]; for (let j = 0; j < o.length; j++) o[j] = p[j] + (q[j] - p[j]) * t; }
  return out;
}
export const blankLook = () => structuredClone(RED);

/* ------------------------------------------------------------------ the climb */
export const climbK = (T: number) => { const u = clamp((T - 4.14) / 0.7); return (stepCount() + 3) * (1 - Math.pow(1 - u, 1.25)) * 0.999; };

/* ------------------------------------------------------------------ camera */
type Key = [T: number, pos: number[], look: number[], fov: number, tall?: { pos?: number[]; look?: number[]; fov?: number }];
export class CameraPath {
  private keys: { T: number; v: number[] }[] = [];
  constructor(aspect: number) { this.build(aspect); }
  build(aspect: number) {
    const w = wordView(aspect), e = w.eye, tall = aspect < 1;
    const p = new Vector3(), q = new Vector3();
    const K: Key[] = [
      // the pile, from the wrong side
      [-0.2, [21.5, 4.4, 24], [-4, 10.4, -8], 44, { pos: [27, 9, 27], look: [-2, 17, -4], fov: 50 }],
      [0.3, [24, 3.4, 21], [-4, 9.8, -7], 44, { pos: [30, 6, 26], look: [-2, 15, -4], fov: 50 }],
      [0.62, [22, 3.2, 27], [-1, 7, -4], 38, { pos: [28, 6, 34], look: [-1, 11, -4], fov: 42 }],
      // the house
      [1.02, [21, 8, 31], [-1, 5.6, 0], 34, { pos: [27, 12, 40], look: [-1.6, 5, 0] }],
      [1.36, [9.5, 7, 36], [-1.6, 5.7, 0], 32, { pos: [12.2, 11.6, 56], look: [-2.9, 5.2, 0] }],
      [1.7, [-2, 5.8, 32], [-1, 5.9, 0], 32, { pos: [-4, 9, 55], look: [-3.2, 5.6, 0] }],
      // the floor
      [1.98, [-6, 2.4, 21], [0, 3, 0], 38],
      [2.3, [-7.5, 0.95, 16.5], [1, 1.5, -6], 40],
      [2.74, [-2.5, 0.85, 14.5], [1.5, 1.6, -10], 40],
      // two towers
      [3.14, [0.6, 1.1, 19], [0, 4.6, -10], 42, { pos: [0.3, 1.2, 25] }],
      [3.5, [0.1, 1.7, 15.5], [0, 5.4, -10], 42, { pos: [0.1, 1.7, 21] }],
      [3.8, [0, 2.4, 9], [0, 5.2, -12], 44, { pos: [0, 2.4, 13] }],
    ];
    K.push([3.92, [-4.6, 4, 15], [0, 5.2, -9], 46], [4.03, [-7, 5, 21], [0.4, 5.6, -4], 48]);
    for (let T = 4.12; T <= 4.721; T += 0.06) {                       // behind yourself, looking up
      const k = climbK(T), late = smooth(4.3, 4.7, T);
      const lvl = (stairAt(k - 1, p).y + stairAt(k + 1.5, p).y + stairAt(k + 3.5, p).y) / 3, early = 1 - smooth(4.2, 4.46, T);
      stairAt(k - 4.6 - late * 1.5 - early * 1.6, p, 1.1 + late * 1.6 - early * 7); stairAt(k + 5.5 - early * 2, q);
      const up = 2.5 + late * 0.9 + (tall ? 0.9 : 0);
      K.push([T, [p.x, lvl + up, p.z], [q.x, q.y + 0.4 - early * 1.2, q.z], 50]);
    }
    const mid = stairAt(24, new Vector3());
    K.push([4.86, [mid.x - 34, 23, mid.z + 13], [mid.x + 1, 10.5, mid.z - 1], 44, { pos: [mid.x - 48, 27, mid.z + 24], fov: 48 }]);
    // the hall
    K.push([5.1, [2.6, 9.5, 31], [0, 1.2, -8], 42], [5.28, [1.6, 4.3, 22], [0, 1.5, -12], 42], [5.46, [1.28, 2.3, 10.5], [0.2, 3.5, -14], 44],
      [5.72, [1.2, 2.2, 8.4], [0.2, 3.4, -14], 44], [5.86, [1.2, 2.5, 6], [0, 3, -14], 44]);
    // the bridge
    K.push([6.1, [14, 4.2, 22], [0, 6.4, -14], 40, { pos: [19, 6, 28], look: [0, 6.4, -3] }], [6.36, [17.5, 3.2, 4], [-1, 6.6, -30], 40, { pos: [23, 5, 13], look: [0, 6.8, -20] }],
      [6.62, [9.5, 9.6, -10], [-1, 7.4, -46], 42, { look: [0, 7.4, -31] }], [6.8, [2.2, 10.4, -20], [0, 7.4, -58], 44], [6.95, [4.6, 12.4, 2], [0, 4, -30], 42]);
    // the message
    K.push([7.1, [3.4, 5.2, 17], [0, 2.1, 0], 38], [7.36, [1, 2.3, 7.4], [0, 1.95, 0], 34], [7.6, [0.35, 2, 4.6], [0, 1.9, 0], 32],
      [7.7, [1.6, 5, 10.5], [0, 2, -1], 38], [7.82, [6, 13, 23], [0, 2.6, -7], 40]);
    // the pile, from the right side
    K.push([8, [15, 15, 35], [0, 7.4, -3], 40, { pos: [16, 19, 36], look: [0, 12, -3] }]);
    K.push([8.24, [9.5, e.y + 1.2, e.z - 2.5], [0, e.y - 0.4, 0], w.fov + 3, { fov: w.fov + 3 }]);
    for (const T of [8.5, 8.62, 8.8, 9.3]) K.push([T, [e.x, e.y, e.z], [0, e.y, 0], w.fov, { fov: w.fov }]);
    this.keys = K.map(([T, pos, look, fov, t]) => {
      const f = t?.fov && tall ? t.fov : tall && T < 8.4 ? fov * 1.32 : fov;
      return { T, v: [...(tall && t?.pos ? t.pos : pos), ...(tall && t?.look ? t.look : look), f] };
    });
  }
  /** Monotone-ish cubic through the keys: no overshoot on holds, no corners on moves. */
  at(T: number, out: number[]) {
    const K = this.keys; let i = 0;
    while (i < K.length - 2 && T > K[i + 1].T) i++;
    const a = K[i], b = K[i + 1], z = K[Math.max(0, i - 1)], c = K[Math.min(K.length - 1, i + 2)];
    const h = b.T - a.T, t = clamp((T - a.T) / h), t2 = t * t, t3 = t2 * t;
    for (let j = 0; j < 7; j++) {
      const d = (b.v[j] - a.v[j]) / h, d0 = i ? (a.v[j] - z.v[j]) / (a.T - z.T) : d, d1 = c === b ? d : (c.v[j] - b.v[j]) / (c.T - b.T);
      const slope = (m: number, n: number) => (m * n <= 0 ? 0 : (2 * m * n) / (m + n));
      const m0 = slope(d0, d) * h, m1 = slope(d, d1) * h;
      out[j] = (2 * t3 - 3 * t2 + 1) * a.v[j] + (t3 - 2 * t2 + t) * m0 + (-2 * t3 + 3 * t2) * b.v[j] + (t3 - t2) * m1;
    }
    return out;
  }
}

/* ------------------------------------------------------------------ power, wave, alignment */
export const CUT: [number, number] = [5.5, 5.74];                       // the power is out between these two
export function powerAt(T: number) {
  if (T < 4.9) return 1;
  if (T < CUT[0]) return smooth(4.98, 5.16, T);
  if (T < CUT[1]) return 0;
  return clamp((T - CUT[1]) / 0.09);
}
export const isCut = (T: number) => T >= CUT[0] && T < CUT[1];
export const waveAt = (T: number) => (T < 7.6 ? 0 : Math.pow(clamp((T - 7.6) / 0.34), 1.6) * 90);
export const flatAt = (T: number) => smooth(8.4, 8.52, T);

/* ------------------------------------------------------------------ three lights: one person, then three */
const mixV = (a: Vector3, b: Vector3, t: number) => a.lerp(b, t);
export interface Lamp { pos: Vector3; on: number }
const tmp = new Vector3();
const side = [0, -1.5, 1.45], ahead = [0, -1.1, -0.5], at = new Vector3();
const HX = [0.12, -1.02, 1.3], HY = [1.72, 1.62, 1.66], HZ = [-3.4, -3.0, -3.1], BX = [0, -0.9, 0.85], PX = [0.05, -6, 7], PZ = [0.2, -14, -9], EX = [0, -1, 1.05], EZ = [12, 11.4, 11.7];
const SPOTS: [number, Vector3][] = [
  [0.9, new Vector3(9, 0.5, 11)],
  [2.0, new Vector3(-1, 1.2, 4)],
  [2.7, new Vector3(1.6, 0.5, 1)],
  [3.4, new Vector3(0, 0.55, -1)],
  [3.95, new Vector3(0, 0.6, 8)],
];
/** `narrow`: a phone held upright. The three stay closer together there, and a step higher, so all of them are in the frame. */
export function lampsAt(T: number, time: number, out: Lamp[], narrow = false) {
  for (let i = 0; i < 3; i++) {
    const L = out[i], friend = i > 0;
    const k = climbK(T) + ahead[i] * (1 - 0.6 * smooth(4.5, 4.75, T)) + (narrow ? 1.1 : 0);
    const p = at.copy(SPOTS[0][1]);
    for (let s = 1; s < SPOTS.length; s++) mixV(p, SPOTS[s][1], smooth(SPOTS[s - 1][0], SPOTS[s][0], T));
    stairAt(Math.max(0, k), tmp, side[i] * (narrow ? 0.52 : 1)); tmp.y += 0.55 + Math.abs(Math.sin(k * Math.PI)) * 0.12;
    mixV(p, tmp, smooth(3.95, 4.18, T));
    mixV(p, tmp.set(HX[i], HY[i], HZ[i]), smooth(4.86, 5.16, T));
    mixV(p, tmp.set(BX[i], BRIDGE_Y + 0.75, 6 - (T - 6.1) * 62 + ahead[i] * 1.3), smooth(5.84, 6.12, T));
    mixV(p, tmp.set(PX[i], 1.9, PZ[i]), smooth(6.84, 7.1, T));
    mixV(p, tmp.set(EX[i], 0.5, EZ[i]), smooth(7.75, 8.2, T));
    L.pos.copy(p);
    const joined = smooth(4.36, 4.5, T) * (1 - smooth(6.8, 6.95, T)) + smooth(8.0, 8.3, T);
    const alone = 1 - smooth(6.95, 7.1, T) + smooth(7.8, 8.1, T);
    L.on = (friend ? joined : alone) * (0.9 + 0.1 * Math.sin(time * (1.3 + i * 0.37) + i * 2));
  }
}
export const HALL_FRONT = HALL.z0;
