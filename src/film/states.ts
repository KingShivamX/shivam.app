import { Matrix4, Quaternion, Vector3, Euler } from 'three';
import type { Record_ } from './data';

/**
 * Every scene is a layout of the same N slabs. A layout is 3 texels per slab:
 *   row 0: position xyz, glow   row 1: quaternion   row 2: half size xyz, delay (0..1, stagger into this layout)
 */
export const S = { CLOUD: 0, HOUSE: 1, RUIN: 2, TOWERS: 3, STAIRS: 4, HALL: 5, BRIDGE: 6, CROWD: 7 } as const;
export const STATE_COUNT = 8;

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));

/** Deterministic random numbers, so the film is the same film every time. */
export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* ------------------------------------------------------------------ shared shapes (camera and lights use them too) */

const STEP = 1.55, TURN = 0.026, RADIUS = STEP / TURN;
export const heightOf = (rating: number) => Math.max(0, ((rating - 300) / 1150) * 20);
let climb: number[] = [0];
export const stepCount = () => climb.length - 1;
/** A point on the staircase. k is a contest number and may be fractional. */
export function stairAt(k: number, out = new Vector3(), side = 0) {
  const a = k * TURN, r = RADIUS - side;
  const i = Math.max(0, Math.min(climb.length - 1, k)), f = Math.floor(i);
  const y = climb[f] + (climb[Math.min(climb.length - 1, f + 1)] - climb[f]) * (i - f);
  return out.set(RADIUS - Math.cos(a) * r, y, 14 - Math.sin(a) * r);
}
export const stairYaw = (k: number) => -k * TURN;

export const BRIDGE_Y = 7.2;
export const HALL = { cols: 39, rows: 46, dx: 2.35, dz: 2.7, z0: 22 };

/* ------------------------------------------------------------------ the word */

/** Condensed block capitals, 9 x 22, drawn as rectangles [x, y, w, h] from the top left. */
const W = 9, H = 22, K = 3;
const GLYPH: Record<string, number[][]> = {
  A: [[1, 0, 7, 1], [0, 1, 9, 2], [0, 3, K, 19], [6, 3, K, 19], [3, 11, 3, 3]],
  C: [[1, 0, 7, 1], [0, 1, 9, 2], [0, 3, K, 16], [6, 3, K, 3], [6, 16, K, 3], [0, 19, 9, 2], [1, 21, 7, 1]],
  E: [[0, 0, 9, 3], [0, 3, K, 16], [3, 9, 4, 3], [0, 19, 9, 3]],
  P: [[0, 0, 8, 1], [0, 1, 9, 2], [0, 3, K, 19], [6, 3, K, 7], [3, 10, 6, 2], [3, 12, 5, 1]],
  T: [[0, 0, 9, 3], [3, 3, K, 19]],
  D: [[0, 0, 8, 1], [0, 1, 9, 2], [0, 3, K, 16], [6, 3, K, 16], [0, 19, 9, 2], [0, 21, 8, 1]],
};
const GAP_X = 2, GAP_Y = 4;

export interface WordView { eye: Vector3; dist: number; fov: number; lines: string[] }
/** Where you have to stand for the pile to read as a word. */
export function wordView(aspect: number): WordView {
  const tall = aspect < 1;
  const fov = tall ? 46 : 34, dist = 40;
  return { fov, dist, lines: tall ? ['ACCE', 'PTED'] : ['ACCEPTED'], eye: new Vector3(0, tall ? 17 : 10.5, dist) };
}

function wordCells(lines: string[]) {
  const cells: [number, number][] = [];
  const cols = Math.max(...lines.map((l) => l.length)) * (W + GAP_X) - GAP_X;
  const rows = lines.length * (H + GAP_Y) - GAP_Y;
  lines.forEach((line, li) => [...line].forEach((ch, ci) => {
    const seen = new Set<number>();
    for (const [x, y, w, h] of GLYPH[ch]) for (let i = x; i < x + w; i++) for (let j = y; j < y + h; j++) seen.add(j * 100 + i);
    for (const v of seen) cells.push([ci * (W + GAP_X) + (v % 100) + 0.5 - cols / 2, rows / 2 - (li * (H + GAP_Y) + Math.floor(v / 100) + 0.5)]);
  }));
  return { cells, cols, rows };
}

/* ------------------------------------------------------------------ layouts */

export class Layouts {
  readonly n: number;
  readonly data: Float32Array;
  readonly ok: Uint8Array;
  constructor(readonly rec: Record_, aspect: number) {
    this.n = rec.s.length;
    this.data = new Float32Array(this.n * 4 * 3 * STATE_COUNT);
    this.ok = Uint8Array.from(rec.s, (x) => (x[0] === 0 ? 1 : 0));
    climb = [0, ...rec.c.map((c) => heightOf(c[1]))];
    this.house(); this.ruin(); this.towers(); this.stairs(); this.hall(); this.bridge(); this.crowd();   // bridge, crowd and cloud each start from the layout before them
    this.cloud(aspect);
  }

  private set(state: number, i: number, p: Vector3 | number[], q: Quaternion, h: number[], delay: number, glow = 0) {
    const P = Array.isArray(p) ? p : [p.x, p.y, p.z];
    const row = this.n * 4, at = (state * 3) * row + i * 4;
    this.data.set([P[0], P[1], P[2], glow], at);
    this.data.set([q.x, q.y, q.z, q.w], at + row);
    this.data.set([h[0], h[1], h[2], delay], at + row * 2);
  }
  get(state: number, i: number, p: Vector3, q: Quaternion, h: Vector3) {
    const row = this.n * 4, at = (state * 3) * row + i * 4, d = this.data;
    p.set(d[at], d[at + 1], d[at + 2]); q.set(d[at + row], d[at + row + 1], d[at + row + 2], d[at + row + 3]);
    h.set(d[at + row * 2], d[at + row * 2 + 1], d[at + row * 2 + 2]);
  }

  /**
   * Who goes where. Pairs slabs with the places of the next layout by depth, then by left and right, so a
   * change of scene is one readable movement (rows lift, columns rise) and not 1,794 slabs crossing at random.
   */
  private flow(state: number, slabs: number[], places: number[][], bands: number) {
    const d = this.data, row = state * 3 * this.n * 4, out = new Array<number>(places.length), per = Math.ceil(places.length / bands);
    const src = slabs.slice().sort((a, b) => d[row + b * 4 + 2] - d[row + a * 4 + 2]);
    const dst = places.map((_, j) => j).sort((a, b) => places[b][2] - places[a][2]);
    for (let k = 0; k < dst.length; k += per) {
      const s = src.slice(k, k + per).sort((a, b) => d[row + a * 4] - d[row + b * 4]);
      dst.slice(k, k + per).sort((a, b) => places[a][0] - places[b][0]).forEach((j, m) => { out[j] = s[m]; });
    }
    return out;
  }
  /** 0 at the phone, 1 at the back of the crowd: the order the green wave reaches people. */
  private reach(i: number) { const at = S.CROWD * 3 * this.n * 4 + i * 4; return Math.min(1, Math.hypot(this.data[at], this.data[at + 2]) / 50); }

  /** First and last shot. The accepted ones sit on rays from one eye point; the rest lie on the floor. */
  cloud(aspect: number) {
    const v = wordView(aspect), r = rng(8), { cells, cols } = wordCells(v.lines);
    const frameW = 2 * v.dist * Math.tan((v.fov * Math.PI) / 360) * aspect;
    const cell = (frameW * (aspect < 1 ? 0.84 : 0.8)) / cols;
    const m = new Matrix4(), up = new Vector3(0, 1, 0), p = new Vector3(), q = new Quaternion(), e = new Euler();
    const order = this.shuffled(r, cells.length), all = Array.from({ length: this.n }, (_, i) => i);
    const ink: { p: number[]; q: Quaternion; h: number[] }[] = [], litter: typeof ink = [];
    let a = 0;
    for (let i = 0; i < this.n; i++) {
      if (this.ok[i]) {
        const twin = a >= cells.length;                       // spare accepted slabs hide exactly behind others
        const [cx, cy] = cells[twin ? a - cells.length : order[a]];
        const k = twin ? 1.9 + r() * 0.3 : 0.45 + Math.pow(r(), 1.25) * 1.35;
        a++;
        p.set(cx * cell, v.eye.y + cy * cell, 0).sub(v.eye).multiplyScalar(k).add(v.eye);
        m.lookAt(v.eye, p, up); q.setFromRotationMatrix(m);
        const half = cell * k * (twin ? 0.4 : 0.482);
        ink.push({ p: [p.x, p.y, p.z], q: q.clone(), h: [half, half, cell * (0.25 + Math.pow(r(), 3) * 5) * k] });
      } else {
        const z = 26 - Math.pow(r(), 0.8) * 74, x = (r() - 0.5) * (30 + (26 - z) * 1.1);
        const h = [0.35 + r() * 0.75, 0.3 + r() * 0.5, 0.09 + r() * 0.12];
        q.setFromEuler(e.set(-Math.PI / 2 + (r() - 0.5) * 0.5, (r() - 0.5) * 0.4, r() * 6.28));
        litter.push({ p: [x, h[2] + r() * r() * 0.8, z], q: q.clone(), h });
      }
    }
    for (const [set, ok] of [[ink, 1], [litter, 0]] as const) {
      const who = this.flow(S.CROWD, all.filter((i) => this.ok[i] === ok), set.map((x) => x.p), 12);
      set.forEach((x, j) => this.set(S.CLOUD, who[j], x.p, x.q, x.h, this.reach(who[j]) * 0.6 + r() * 0.22));
    }
  }

  private shuffled(r: () => number, n: number) {
    const o = Array.from({ length: n }, (_, i) => i);
    for (let i = n - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [o[i], o[j]] = [o[j], o[i]]; }
    return o;
  }

  /** 2022: a small house on a hill, made of cubes. */
  private house() {
    const r = rng(3), hill = (x: number, z: number) => Math.round(4.2 * Math.exp(-(x * x + z * z * 1.3) / 130) + 0.7 * Math.sin(x * 0.5) * Math.cos(z * 0.42) - 0.35);
    const base = hill(0, 0), v: [number, number, number, number][] = [];
    const x0 = -4, x1 = 4, z0 = -3, z1 = 3, wall = 4;
    for (let y = 0; y < wall; y++) for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) {
      if (x !== x0 && x !== x1 && z !== z0 && z !== z1) continue;
      if (z === z1 && x === 1 && y < 2) continue;                                    // door
      const lit = (z === z1 && x === -2 && (y === 1 || y === 2)) || (x === x1 && z === 0 && y === 2);
      v.push([x, base + 1 + y, z, lit ? 1 : 0]);
    }
    for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) if (x === x0 || x === x1 || z === z0 || z === z1) for (let y = hill(x, z) + 1; y <= base; y++) v.push([x, y, z, 0]);   // footing
    for (let k = 0; k <= 4; k++) for (let x = x0 - 1; x <= x1 + 1; x++) {             // gabled roof
      v.push([x, base + 1 + wall + k, z1 + 1 - k, 0]);
      if (k < 4) v.push([x, base + 1 + wall + k, z0 - 1 + k, 0]);
      if ((x === x0 || x === x1) && k > 0 && k < 4) for (let z = z0 + k; z <= z1 - k; z++) v.push([x, base + wall + k, z, 0]);
    }
    for (let y = 0; y < 3; y++) v.push([3, base + 1 + wall + 3 + y, -2, 0]);          // chimney
    const tx = -10, tz = 1, tb = hill(tx, tz);                                        // one tree
    for (let y = 1; y <= 5; y++) v.push([tx, tb + y, tz, 0]);
    for (let x = -2; x <= 2; x++) for (let y = 0; y < 4; y++) for (let z = -2; z <= 2; z++)
      if (Math.abs(x) + Math.abs(z) + (y > 2 ? 1 : 0) + (y === 0 ? 1 : 0) < 4 && (Math.abs(x) + Math.abs(z) > 1 || y === 3)) v.push([tx + x, tb + 5 + y, tz + z, 0]);
    const ground: [number, number, number, number][] = [];
    for (let x = -26; x <= 26; x++) for (let z = -24; z <= 24; z++) {
      const y = hill(x, z), d = Math.hypot(x, z * 1.1) + 1.6 * Math.sin(Math.atan2(z, x) * 3 + 1);
      if (y < 0) continue;
      ground.push([x, y, z, d]);
      const low = Math.min(hill(x + 1, z), hill(x - 1, z), hill(x, z + 1), hill(x, z - 1));
      for (let yy = Math.max(0, low + 1); yy < y; yy++) ground.push([x, yy, z, d]);
    }
    ground.sort((a, b) => a[3] - b[3]);
    for (const g of ground) { if (v.length >= this.n) break; v.push([g[0], g[1], g[2], 0]); }
    const spin = [0, Math.PI / 2, Math.PI, -Math.PI / 2], q = new Quaternion(), e = new Euler();
    const order = this.shuffled(r, this.n);
    for (let j = 0; j < this.n; j++) {
      const c = v[j] ?? [0, -3, 0, 0];
      q.setFromEuler(e.set(0, c[3] ? (c[0] === x1 ? Math.PI / 2 : 0) : spin[Math.floor(r() * 4)], 0));   // lit windows face out
      this.set(S.HOUSE, order[j], [c[0], c[1] + 0.02, c[2]], q, [0.485, 0.485, 0.485], Math.min(1, (c[1] / 14) * 0.7 + r() * 0.3), c[3]);
    }
  }

  /** How far a floor point is from where the camera walks through the ruin. */
  private walk(x: number, z: number) {
    const W = [[-6, 22], [-7.5, 16.5], [-2.5, 14.5], [0.5, 25], [0.2, 9]];
    let best = 99;
    for (let i = 0; i < W.length - 1; i++) {
      const [ax, az] = W[i], dx = W[i + 1][0] - ax, dz = W[i + 1][1] - az, t = clamp01(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz));
      best = Math.min(best, Math.hypot(x - ax - dx * t, z - az - dz * t));
    }
    return best;
  }

  /** It falls. */
  private ruin() {
    const r = rng(21), q = new Quaternion(), e = new Euler(), p = new Vector3(), pq = new Quaternion(), ph = new Vector3();
    for (let i = 0; i < this.n; i++) {
      this.get(S.HOUSE, i, p, pq, ph);
      const a = Math.atan2(p.z, p.x) + (r() - 0.5) * 0.9, far = Math.hypot(p.x, p.z) * (0.75 + r() * 0.5) + Math.pow(r(), 2.2) * 30 + p.y * 0.9;
      const x = Math.cos(a) * far, z = Math.sin(a) * far, path = this.walk(x, z), up = r() < 0.09 && path > 4;
      const h = up ? [0.4 + r() * 0.7, 1.2 + r() * 2.6, 0.13 + r() * 0.15] : [0.35 + r() * 0.95, 0.35 + r() * 1.5, 0.1 + r() * 0.16];
      if (up) q.setFromEuler(e.set((r() - 0.5) * 0.9, r() * 6.28, (r() - 0.5) * 0.8));
      else q.setFromEuler(e.set(-Math.PI / 2 + (r() - 0.5) * 0.55, (r() - 0.5) * 0.45, r() * 6.28));
      const pile = Math.max(0, 1 - far / 16) * clamp01((path - 1.5) / 3);
      if (path < 3) { h[1] = Math.min(h[1], 0.8); q.setFromEuler(e.set(-Math.PI / 2 + (r() - 0.5) * 0.16, (r() - 0.5) * 0.16, r() * 6.28)); }
      this.set(S.RUIN, i, [x, up ? h[1] * 0.62 : h[2] + r() * pile * 2.6 + r() * 0.15, z], q, h, r() * 0.55 + (1 - Math.min(1, p.y / 14)) * 0.45);
    }
  }

  /** Two wins, stacked by hand. Everything else stays where it fell. */
  private towers() {
    const r = rng(5), q = new Quaternion(), e = new Euler(), p = new Vector3(), pq = new Quaternion(), ph = new Vector3();
    const early = Array.from({ length: this.n }, (_, i) => i).sort((a, b) => ((a * 7919) % this.n) - ((b * 7919) % this.n));
    const used = new Set<number>();
    let c = 0;
    for (const [tx, tz, count, wide] of [[-5.4, -5, 74, 1.9], [5.6, -7, 56, 1.75]] as const) {
      let y = 0, yaw = r();
      for (let k = 0; k < count; k++) {
        const i = early[c++]; used.add(i);
        const t = 0.1 + r() * 0.075; y += t;
        yaw += (r() - 0.5) * 0.34;
        q.setFromEuler(e.set(-Math.PI / 2, 0, yaw));
        this.set(S.TOWERS, i, [tx + (r() - 0.5) * 0.34, y, tz + (r() - 0.5) * 0.34], q, [wide * (0.75 + r() * 0.3), wide * (0.6 + r() * 0.3), t], (k / count) * 0.9);
        y += t;
      }
    }
    for (let i = 0; i < this.n; i++) if (!used.has(i)) {
      this.get(S.RUIN, i, p, pq, ph);
      const near = Math.min(Math.hypot(p.x + 5.4, p.z + 5), Math.hypot(p.x - 5.6, p.z + 7));
      if (near < 3.4 || Math.abs(p.x) < 2.4) { const s = p.x < 0 ? -1 : 1; p.x += s * (Math.abs(p.x) < 2.4 ? 2.6 : 3.4); p.y = Math.min(p.y, ph.z + 0.4); }
      this.set(S.TOWERS, i, p, pq, [ph.x, ph.y, ph.z], r() * 0.5);
    }
  }

  /** 43 steps, 43 contests. Each step stands on the submissions made before it. */
  private stairs() {
    const r = rng(11), q = new Quaternion(), e = new Euler(), p = new Vector3(), { s, c } = this.rec;
    const groups: number[][] = c.map(() => []), rest: number[] = [];
    let k = 0;
    s.forEach((x, i) => { while (k < c.length && x[3] > c[k][2]) k++; (k < c.length ? groups[k] : rest).push(i); });
    groups.forEach((g, gi) => {
      const step = gi + 1;
      g.forEach((i, j) => {
        stairAt(step, p);
        const top = p.y, gap = Math.max(0.2, Math.min(0.62, top / Math.max(1, g.length)));
        const tread = j === 0, y = tread ? top : top - j * gap;
        q.setFromEuler(e.set(-Math.PI / 2, 0, stairYaw(step) + (tread ? 0 : (r() - 0.5) * 0.05)));
        if (y < 0.05) { stairAt(step, p, (r() - 0.5) * 9); this.set(S.STAIRS, i, [p.x, 0.1, p.z], q, [0.6 + r(), 0.5, 0.08], (step / c.length) * 0.75); return; }
        const w = tread ? 2.7 : 2.5 - Math.min(1.5, j * 0.02) - r() * 0.35;
        this.set(S.STAIRS, i, [p.x, y - (tread ? 0.13 : 0.1), p.z], q, [w, 0.76, tread ? 0.13 : Math.min(0.085, gap * 0.34)], (step / c.length) * 0.75 + r() * 0.05);
      });
    });
    rest.forEach((i, j) => {                                                          // after the last contest: a landing
      const row = Math.floor(j / 8), col = j % 8, a = c.length + 1.2 + row * 0.86;
      stairAt(a, p, (col - 3.5) * 1.42);
      q.setFromEuler(e.set(-Math.PI / 2, 0, stairYaw(a)));
      const drop = row > 22 ? Math.pow(row - 22, 1.7) * 0.05 * (0.5 + r()) : 0;
      this.set(S.STAIRS, i, [p.x, p.y - 0.13 - drop, p.z], q, [0.68, 0.62, 0.12], 0.75 + (row / 40) * 0.25);
    });
  }

  /** 39 x 46 = 1,794 monitors, in the order they were submitted. */
  private hall() {
    const r = rng(17), q = new Quaternion(), e = new Euler();
    for (let i = 0; i < this.n; i++) {
      const col = i % HALL.cols, row = Math.floor(i / HALL.cols), off = col - (HALL.cols - 1) / 2;
      const aisle = off === 0 ? 0 : Math.sign(off) * 0.9;
      const x = off * HALL.dx + aisle, z = HALL.z0 - row * HALL.dz;
      q.setFromEuler(e.set(-0.1, (r() - 0.5) * 0.12, 0));
      this.set(S.HALL, i, off === 0 ? [x, 7.6, z] : [x, 1.35, z], q, [0.86, 0.54, 0.05], (row / HALL.rows) * 0.84 + r() * 0.16, 1);
    }
  }

  private bridge() {
    const r = rng(29), q = new Quaternion(), e = new Euler(), flat = new Quaternion().setFromEuler(e.set(-Math.PI / 2, 0, 0));
    const parts: { p: number[]; q: Quaternion; h: number[] }[] = [];
    const z0 = 26, z1 = -106, span = 16.5;
    for (let z = z0; z > z1; z -= 0.62) for (const x of [-1.32, 1.32]) parts.push({ p: [x, BRIDGE_Y - 0.12, z], q: flat, h: [1.28, 0.27, 0.12] });
    for (let z = z0; z > z1; z -= 2.36) for (const x of [-2.75, 2.75]) {
      parts.push({ p: [x, BRIDGE_Y + 0.42, z], q: new Quaternion().setFromEuler(e.set(0, Math.PI / 2, 0)), h: [0.12, 0.62, 0.1] });
      parts.push({ p: [x, BRIDGE_Y + 1.06, z - 1.18], q: new Quaternion().setFromEuler(e.set(0, Math.PI / 2, 0)), h: [1.14, 0.07, 0.13] });
    }
    for (let s = 0; s < 8; s++) {
      const zc = z0 - span * (s + 0.5);
      for (const x of [-2.2, 2.2]) {
        for (let k = 0; k <= 20; k++) {
          const a = (k / 20) * Math.PI, y = 0.3 + Math.sin(a) * 5.9, z = zc + Math.cos(a) * (span / 2 - 0.55);
          parts.push({ p: [x, y, z], q: new Quaternion().setFromEuler(e.set(-Math.atan2(Math.cos(a) * 5.9, Math.sin(a) * 7.7), 0, 0)), h: [0.42, 0.2, 0.62] });
        }
        for (let k = 0; k < 9; k++) {
          const z = zc + ((k + 0.5) / 9 - 0.5) * span, u = Math.max(-1, Math.min(1, (z - zc) / (span / 2 - 0.55))), y = 0.5 + Math.sqrt(1 - u * u) * 5.9;
          const hh = (BRIDGE_Y - 0.3 - y) / 2;
          if (hh > 0.12) parts.push({ p: [x, y + hh, z], q: new Quaternion(), h: [0.16, hh, 0.13] });
        }
      }
      for (let k = 0; k < 7; k++) parts.push({ p: [0, 0.35 + k * 0.95, z0 - span * s], q: flat, h: [2.5, 0.75, 0.2] });
    }
    for (let j = parts.length; j < this.n; j++) {
      const side = r() < 0.5 ? -1 : 1;
      q.setFromEuler(e.set(-Math.PI / 2 + (r() - 0.5) * 0.4, (r() - 0.5) * 0.3, r() * 6.28));
      const h = [0.4 + r() * 1.3, 0.4 + r(), 0.12 + r() * 0.2];
      parts.push({ p: [side * (5 + Math.pow(r(), 1.6) * 34), h[2] * 0.6, 26 - r() * 128], q: q.clone(), h });
    }
    // each monitor becomes the part of the bridge nearest to it: water level first, then piers, arches, deck, rail
    const who = this.flow(S.HALL, Array.from({ length: this.n }, (_, i) => i), parts.map((x) => x.p), HALL.rows);
    parts.forEach((x, j) => this.set(S.BRIDGE, who[j], x.p, x.q, x.h, clamp01((z0 - x.p[2]) / (z0 - z1)) * 0.62 + (x.p[1] / 9) * 0.3 + r() * 0.08));
  }

  /** Everyone, waiting on one message. */
  private crowd() {
    const r = rng(41), q = new Quaternion(), e = new Euler(), places: { p: number[]; q: Quaternion; h: number[]; d: number }[] = [];
    for (let j = 0; j < this.n; j++) {
      const a = j * 2.399963, rad = 4.6 + Math.sqrt(j / this.n) * 44, z = Math.sin(a) * rad;
      let x = Math.cos(a) * rad;
      const way = 0.2 * z;                                                             // they leave a way to the phone
      if (z > 4 && z < 22 && Math.abs(x - way) < 1.7) x = way + (x < way ? -1.7 : 1.7) - (way - x) * 0.4;
      const h = [0.3 + r() * 0.2, 1 + r() * 0.75 + rad * 0.035, 0.1 + r() * 0.05];
      q.setFromEuler(e.set((r() - 0.5) * 0.05, Math.atan2(-x, -z) + (r() - 0.5) * 0.35, 0));
      places.push({ p: [x, h[1], z], q: q.clone(), h, d: (rad / 50) * 0.7 + r() * 0.25 });
    }
    const who = this.flow(S.BRIDGE, Array.from({ length: this.n }, (_, i) => i), places.map((x) => x.p), 30);
    places.forEach((x, j) => this.set(S.CROWD, who[j], x.p, x.q, x.h, x.d));
  }
}
