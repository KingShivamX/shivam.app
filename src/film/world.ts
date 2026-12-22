import {
  AddEquation, BackSide, BufferAttribute, BufferGeometry, CanvasTexture, ClampToEdgeWrapping, CustomBlending, DataTexture, DepthTexture, FloatType, FrontSide,
  GLSL3, HalfFloatType, InstancedBufferGeometry, LessEqualCompare, LinearFilter, LinearMipmapLinearFilter, Matrix4, Mesh, NearestFilter, OneFactor, OrthographicCamera,
  PerspectiveCamera, PlaneGeometry, Points, Quaternion, RawShaderMaterial, RGBAFormat, Scene, UnsignedByteType, UnsignedIntType, Vector2, Vector3, Vector4, WebGLRenderer, WebGLRenderTarget,
  type IUniform, type Texture,
} from 'three';
import * as G from './shaders';
import { VERDICT_SHORT, type Record_ } from './data';
import { Layouts, S, STATE_COUNT, rng } from './states';
import { CameraPath, blankLook, clamp, flatAt, isCut, lampsAt, lookAt_, moveAt, powerAt, smooth, waveAt, CUT, type Lamp } from './timeline';

type U = Record<string, IUniform>;
const V = [0, 1, 2, 3].map(() => new Vector3()), HALF = new Vector3(0.5, 0.5, 0.5), FLIP = new Matrix4().makeScale(1, -1, 1), SNAP = new Matrix4();   // scratch, so a frame allocates next to nothing
const WARM = [1.5, 0.92, 0.5], GO = [0.7, 1.5, 0.9];
const CHARS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';

/** Quality steps. The film starts on one and moves down only if frames are actually late. */
export const TIERS = [
  { name: 'low', dpr: 1, msaa: 0, mirror: 0, shadow: 1024, bloom: false, dust: 0, cheap: 1 },
  { name: 'mid', dpr: 1.25, msaa: 2, mirror: 0.35, shadow: 1024, bloom: true, dust: 160, cheap: 0 },
  { name: 'high', dpr: 1.5, msaa: 4, mirror: 0.5, shadow: 2048, bloom: true, dust: 420, cheap: 0 },
  { name: 'max', dpr: 2, msaa: 4, mirror: 0.5, shadow: 2048, bloom: true, dust: 420, cheap: 0 },
];

function chamferBox() {
  const pos: number[] = [], ax: number[] = [], idx: number[] = [], at = new Map<string, number>();
  const v = (s: number[], a: number) => {
    const k = s.join() + a;
    if (!at.has(k)) { at.set(k, pos.length / 3); pos.push(...s); ax.push(+(a === 0), +(a === 1), +(a === 2)); }
    return at.get(k)!;
  };
  const tri = (a: number, b: number, c: number) => {                    // wind outwards
    const p = (i: number) => new Vector3(pos[i * 3] * (ax[i * 3] ? 1 : 0.8), pos[i * 3 + 1] * (ax[i * 3 + 1] ? 1 : 0.8), pos[i * 3 + 2] * (ax[i * 3 + 2] ? 1 : 0.8));
    const A = p(a), B = p(b), C = p(c), n = B.clone().sub(A).cross(C.clone().sub(A));
    if (n.dot(A.clone().add(B).add(C)) < 0) idx.push(a, c, b); else idx.push(a, b, c);
  };
  const quad = (a: number, b: number, c: number, d: number) => { tri(a, b, c); tri(a, c, d); };
  for (let a = 0; a < 3; a++) {
    const b = (a + 1) % 3, c = (a + 2) % 3;
    const at3 = (sa: number, sb: number, sc: number) => { const s = [0, 0, 0]; s[a] = sa; s[b] = sb; s[c] = sc; return s; };
    for (const s of [-1, 1]) quad(v(at3(s, -1, -1), a), v(at3(s, 1, -1), a), v(at3(s, 1, 1), a), v(at3(s, -1, 1), a));
    for (const sb of [-1, 1]) for (const sc of [-1, 1])                 // the edge running along axis a
      quad(v(at3(-1, sb, sc), b), v(at3(1, sb, sc), b), v(at3(1, sb, sc), c), v(at3(-1, sb, sc), c));
  }
  for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) tri(v([x, y, z], 0), v([x, y, z], 1), v([x, y, z], 2));
  return { pos: new Float32Array(pos), ax: new Float32Array(ax), idx };
}

function atlas(font: string) {
  const c = document.createElement('canvas'); c.width = c.height = 512;
  const g = c.getContext('2d')!;
  g.fillStyle = '#000'; g.fillRect(0, 0, 512, 512); g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = `800 58px ${font}`;
  [...CHARS].forEach((ch, i) => { const k = i + 1, x = (k % 8) * 64 + 32, y = Math.floor(k / 8) * 64 + 34; g.save(); g.translate(x, y); const w = g.measureText(ch).width; g.scale(Math.min(1, 52 / w), 1); g.fillText(ch, 0, 0); g.restore(); });
  const t = new CanvasTexture(c); t.flipY = false; t.generateMipmaps = true; t.minFilter = LinearMipmapLinearFilter; t.anisotropy = 4;
  return t;
}

function phoneScreen(font: string) {
  const c = document.createElement('canvas'); c.width = 384; c.height = 800;
  const g = c.getContext('2d')!;
  g.beginPath(); g.roundRect(0, 0, 384, 800, 58); g.fillStyle = '#e9efec'; g.fill();
  g.fillStyle = '#0c100e'; g.beginPath(); g.roundRect(146, 22, 92, 26, 13); g.fill();
  g.beginPath(); g.roundRect(26, 286, 332, 132, 34); g.fill();
  g.fillStyle = '#e9efec'; g.font = `600 36px ${font}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('1 new message', 192, 354);
  const t = new CanvasTexture(c); t.anisotropy = 4;
  return t;
}

export class World {
  readonly renderer: WebGLRenderer;
  readonly layouts: Layouts;
  private path: CameraPath;
  private cam = new PerspectiveCamera(40, 1, 0.12, 420);
  private sun = new OrthographicCamera(-1, 1, 1, -1, 1, 220);
  private u: U; private view: U; private mirrorView: U; private shadowView: U;
  private slabs: Mesh; private slabsMat: RawShaderMaterial; private mirrorMat: RawShaderMaterial; private depthMat: RawShaderMaterial;
  private floor: Mesh; private skyM: Mesh; private skyMirror: Mesh; private people: Points; private peopleMirror: Points; private dust: Points; private phone: Mesh;
  private main = new Scene(); private mirrorScene = new Scene(); private depthScene = new Scene(); private fs = new Scene(); private fsMesh: Mesh;
  private rtMain!: WebGLRenderTarget; private rtMirror!: WebGLRenderTarget; private rtShadow!: WebGLRenderTarget; private bloom: WebGLRenderTarget[] = [];
  private mDown: RawShaderMaterial; private mUp: RawShaderMaterial; private mFinal: RawShaderMaterial;
  private look = blankLook(); private camV = new Array(7).fill(0);
  private lamps: Lamp[] = [0, 1, 2].map(() => ({ pos: new Vector3(), on: 0 }));
  private layoutTex: DataTexture;
  private w = 1; private h = 1; private aspect = 1; private boot = 0; private jolt = 0; private wasCut = false;
  tier = 2; pointer = new Vector2(); private lean = new Vector2(); private stir = new Vector2(); private wasAt = new Vector2(); private sway = new Vector2(); hover = -1;
  readonly center = new Vector3();

  constructor(canvas: HTMLCanvasElement, readonly rec: Record_, font: string, tier: number) {
    this.renderer = new WebGLRenderer({ canvas, antialias: false, alpha: false, depth: false, stencil: false, powerPreference: 'high-performance' });
    this.renderer.autoClear = false; this.renderer.info.autoReset = false;
    this.tier = tier;
    this.aspect = innerWidth / innerHeight;
    this.layouts = new Layouts(rec, this.aspect); this.path = new CameraPath(this.aspect);
    const n = this.layouts.n;

    this.layoutTex = new DataTexture(this.layouts.data, n, STATE_COUNT * 3, RGBAFormat, FloatType);
    this.layoutTex.minFilter = this.layoutTex.magFilter = NearestFilter; this.layoutTex.needsUpdate = true;
    const info = new Uint8Array(n * 4 * 4);
    rec.s.forEach(([v, code], i) => {
      info[i * 4] = v === 0 ? 255 : 0;
      [...VERDICT_SHORT[v]].slice(0, 4).forEach((c, j) => { info[(n + i) * 4 + j] = CHARS.indexOf(c) + 1; });
      [...code].slice(0, 8).forEach((c, j) => { info[(n * (j < 4 ? 2 : 3) + i) * 4 + (j % 4)] = CHARS.indexOf(c) + 1; });
    });
    const infoTex = new DataTexture(info, n, 4, RGBAFormat, UnsignedByteType); infoTex.needsUpdate = true;

    const L = this.look, vec = (a: number[]) => ({ value: new Vector3(...(a as [number, number, number])) });
    this.u = {
      uHorizon: vec(L.horizon), uZenith: vec(L.zenith), uGlow: vec(L.glow), uGlowDir: vec(L.glowDir), uGlowSize: { value: 7 }, uFog: { value: 0.01 },
      uKey: vec(L.key), uKeyDir: vec(L.keyDir), uAmbient: { value: 0.5 }, uSlab: vec(L.slab), uNo: vec(L.no), uYes: vec(L.yes), uStamp: { value: 1 }, uWet: { value: 1 },
      uWaveColor: { value: new Vector3(0.35, 2.4, 1.05) }, uWave: { value: 0 }, uPower: { value: 1 }, uFlat: { value: 0 }, uHover: { value: -1 }, uCheap: { value: 0 },
      uTime: { value: 0 }, uTimeV: { value: 0 }, uTimeP: { value: 0 }, uBeat: { value: 0 },
      uLayout: { value: this.layoutTex }, uInfo: { value: infoTex }, uAtlas: { value: atlas(font) },
      uA: { value: 0 }, uB: { value: 1 }, uT: { value: 0 }, uStagger: { value: 0 }, uFall: { value: 0 }, uSpin: { value: 0 }, uFlip: { value: 0 }, uPart: { value: 0 }, uAim: { value: new Vector3(0, 0, -1) }, uFloat: { value: 1 },
      uShadow: { value: null }, uShadowMat: { value: new Matrix4() }, uShadowTexel: { value: 1 / 2048 }, uShadowOn: { value: 1 },
      uLamp: { value: [0, 1, 2, 3].map(() => new Vector4(0, 0, 0, 9)) }, uLampColor: { value: [0, 1, 2, 3].map(() => new Vector3()) },
      uMirror: { value: null }, uMirrorOn: { value: 1 }, uCenter: { value: new Vector3() }, uScale: { value: 1 },
    };
    this.view = { viewProj: { value: new Matrix4() }, uInvViewProj: { value: new Matrix4() }, uEye: { value: new Vector3() }, uEyeP: { value: new Vector3() }, uClip: { value: 0 } };
    this.mirrorView = { viewProj: { value: new Matrix4() }, uInvViewProj: { value: new Matrix4() }, uEye: { value: new Vector3() }, uEyeP: { value: new Vector3() }, uClip: { value: 1 } };
    this.shadowView = { viewProj: { value: new Matrix4() } };

    const mat = (vertexShader: string, fragmentShader: string, extra: U, o: object = {}) =>
      new RawShaderMaterial({ glslVersion: GLSL3, vertexShader, fragmentShader, uniforms: { ...this.u, ...extra }, ...o });
    const add = { transparent: true, blending: CustomBlending, blendEquation: AddEquation, blendSrc: OneFactor, blendDst: OneFactor, depthWrite: false };

    const box = chamferBox(), g = new InstancedBufferGeometry();
    g.setAttribute('position', new BufferAttribute(box.pos, 3)); g.setAttribute('axis', new BufferAttribute(box.ax, 3)); g.setIndex(box.idx); g.instanceCount = n;
    this.slabsMat = mat(G.SLAB_VERT, G.SLAB_FRAG, this.view);
    this.mirrorMat = mat(G.SLAB_VERT, G.SLAB_FRAG, { ...this.mirrorView, uCheap: { value: 1 } }, { side: BackSide });
    this.depthMat = mat(G.DEPTH_VERT, G.DEPTH_FRAG, this.shadowView, { side: FrontSide });
    const mesh = (geo: BufferGeometry, m: RawShaderMaterial, order: number) => { const x = new Mesh(geo, m); x.frustumCulled = false; x.renderOrder = order; x.matrixAutoUpdate = false; return x; };
    this.slabs = mesh(g, this.slabsMat, 1);

    const fsGeo = new BufferGeometry(); fsGeo.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    const flat = { depthTest: false, depthWrite: false };
    this.skyM = mesh(fsGeo, mat(G.SKY_VERT, G.SKY_FRAG, this.view, flat), 0);
    this.skyMirror = mesh(fsGeo, mat(G.SKY_VERT, G.SKY_FRAG, this.mirrorView, flat), 0);
    const fg = new PlaneGeometry(520, 520); fg.rotateX(-Math.PI / 2);
    this.floor = mesh(fg, mat(G.FLOOR_VERT, G.FLOOR_FRAG, this.view), 2);

    const pg = new BufferGeometry(); pg.setAttribute('position', new BufferAttribute(new Float32Array(9), 3)); pg.setAttribute('look', new BufferAttribute(new Float32Array(12), 4));
    const people = (v: U) => { const p = new Points(pg, mat(G.POINT_VERT, G.POINT_FRAG, { ...v, uDust: { value: 0 }, uDustF: { value: 0 } }, add)); p.frustumCulled = false; p.renderOrder = 5; return p; };
    this.people = people(this.view); this.peopleMirror = people(this.mirrorView);
    const r = rng(77), count = 420, dp = new Float32Array(count * 3).map(() => r() * 28), dl = new Float32Array(count * 4).map((_, i) => (i % 4 === 3 ? 0.012 + r() * 0.03 : r()));
    const dg = new BufferGeometry(); dg.setAttribute('position', new BufferAttribute(dp, 3)); dg.setAttribute('look', new BufferAttribute(dl, 4));
    this.dust = new Points(dg, mat(G.POINT_VERT, G.POINT_FRAG, { ...this.view, uDust: { value: 1 }, uDustF: { value: 1 } }, add)); this.dust.frustumCulled = false; this.dust.renderOrder = 4;

    const model = new Matrix4().compose(new Vector3(0, 1.95, 0), new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), -0.08), new Vector3(1, 1, 1));
    this.phone = mesh(new PlaneGeometry(0.72, 1.5), mat(G.PHONE_VERT, G.PHONE_FRAG, { ...this.view, uTex: { value: phoneScreen(font) }, uModel: { value: model }, uOn: { value: 0 }, uTint: { value: new Vector3(1, 1, 1) } }), 1);

    this.main.add(this.skyM, this.slabs, this.floor, this.phone, this.dust, this.people);
    this.mirrorScene.add(this.skyMirror, mesh(g, this.mirrorMat, 1), this.peopleMirror);
    this.depthScene.add(mesh(g, this.depthMat, 0));
    for (const s of [this.main, this.mirrorScene, this.depthScene, this.fs]) s.matrixWorldAutoUpdate = false;

    const post = (f: string, uniforms: U) => new RawShaderMaterial({ glslVersion: GLSL3, vertexShader: G.FS_VERT, fragmentShader: f, uniforms, ...flat });
    this.mDown = post(G.DOWN_FRAG, { uTex: { value: null }, uTexel: { value: new Vector2() }, uFirst: { value: 0 } });
    this.mUp = post(G.UP_FRAG, { uTex: { value: null }, uTexel: { value: new Vector2() }, uGain: { value: 1 } });
    this.mUp.blending = CustomBlending; this.mUp.blendEquation = AddEquation; this.mUp.blendSrc = OneFactor; this.mUp.blendDst = OneFactor; this.mUp.transparent = true;
    this.mFinal = post(G.FINAL_FRAG, { uTex: { value: null }, uBloom: { value: null }, uBloomOn: { value: 1 }, uExposure: { value: 1 }, uGrain: { value: 0.05 }, uSeed: { value: 0 }, uJolt: { value: 0 }, uVignette: { value: 0.4 }, uScrim: { value: 0 }, uBloomGain: { value: 0.55 }, uFade: { value: 0 }, uRes: { value: new Vector2() } });
    this.fsMesh = mesh(fsGeo, this.mFinal, 0); this.fs.add(this.fsMesh);
    this.resize();
  }

  /** Compile every shader before the first visible frame, so nothing hitches mid-scroll. */
  async warm() {
    const r = this.renderer;
    await Promise.all([r.compileAsync(this.main, this.cam), r.compileAsync(this.mirrorScene, this.cam), r.compileAsync(this.depthScene, this.cam)]);
  }

  setTier(t: number) { this.tier = Math.max(0, Math.min(TIERS.length - 1, t)); this.resize(true); }

  resize(force = false) {
    const w = innerWidth, h = Math.max(1, this.renderer.domElement.clientHeight || innerHeight), t = TIERS[this.tier];
    if (!force && w === this.w && h === this.h) return;
    const aspect = w / h, wordMoved = Math.abs(aspect - this.aspect) > 0.004;
    this.w = w; this.h = h; this.aspect = aspect;
    if (wordMoved) { this.layouts.cloud(aspect); this.layoutTex.needsUpdate = true; this.path.build(aspect); }
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, t.dpr)); this.renderer.setSize(w, h, false);
    const W = Math.floor(w * Math.min(devicePixelRatio, t.dpr)), H = Math.floor(h * Math.min(devicePixelRatio, t.dpr));
    this.rtMain?.dispose(); this.rtMirror?.dispose(); this.rtShadow?.depthTexture?.dispose(); this.rtShadow?.dispose(); this.bloom.forEach((b) => b.dispose());
    const o = { type: HalfFloatType, minFilter: LinearFilter, magFilter: LinearFilter, wrapS: ClampToEdgeWrapping, wrapT: ClampToEdgeWrapping, generateMipmaps: false };
    this.rtMain = new WebGLRenderTarget(W, H, { ...o, samples: t.msaa, depthBuffer: true });
    const ms = Math.max(0.1, t.mirror);
    this.rtMirror = new WebGLRenderTarget(Math.ceil(W * ms), Math.ceil(H * ms), { ...o, depthBuffer: true });
    this.rtShadow = new WebGLRenderTarget(t.shadow, t.shadow, { depthBuffer: true });
    const d = new DepthTexture(t.shadow, t.shadow, UnsignedIntType); d.compareFunction = LessEqualCompare; d.minFilter = d.magFilter = LinearFilter; this.rtShadow.depthTexture = d;
    this.bloom = [];
    for (let i = 0, bw = W >> 1, bh = H >> 1; i < 5 && bw > 8 && bh > 8; i++, bw >>= 1, bh >>= 1) this.bloom.push(new WebGLRenderTarget(bw, bh, { ...o, depthBuffer: false }));
    this.u.uShadow.value = d; this.u.uShadowTexel.value = 1 / t.shadow; this.u.uMirror.value = this.rtMirror.texture; this.u.uMirrorOn.value = t.mirror ? 1 : 0; this.u.uCheap.value = t.cheap;
    this.dust.visible = t.dust > 0; this.dust.geometry.setDrawRange(0, t.dust);
    this.mFinal.uniforms.uRes.value.set(W, H); this.mFinal.uniforms.uBloomOn.value = t.bloom ? 1 : 0;
    this.u.uScale.value = H;
  }

  private blit(m: RawShaderMaterial, to: WebGLRenderTarget | null) { this.fsMesh.material = m; this.renderer.setRenderTarget(to); this.renderer.render(this.fs, this.cam); }

  /** Draw film time T. `time` is the ambient clock (stops when paused). */
  render(T: number, time: number, dt: number, o: { beat: number; still: boolean; fade: number }) {
    const u = this.u, L = lookAt_(T, this.look), r = this.renderer;
    r.info.reset();
    const set3 = (k: string, a: number[], s = 1) => (u[k].value as Vector3).set(a[0] * s, a[1] * s, a[2] * s);
    let cut = isCut(T), power = powerAt(T);
    if (!o.still) {                                                       // the jolt when power goes and comes back
      if (cut !== this.wasCut) { this.jolt = 1; this.wasCut = cut; }
      this.jolt = Math.max(0, this.jolt - dt * 2.6);
    } else this.jolt = 0;
    const j = this.jolt, flick = !cut && T > CUT[1] - 0.01 && T < 6 && ((j > 0.7 && j < 0.88) || (j > 0.4 && j < 0.5)) ? 0.12 : 1;   // two stutters, never more
    const dark = cut ? 0 : flick;
    set3('uHorizon', L.horizon, dark); set3('uZenith', L.zenith, dark); set3('uGlow', L.glow, dark);
    set3('uKey', L.key, dark); set3('uSlab', L.slab); set3('uNo', L.no); set3('uYes', L.yes);
    (u.uGlowDir.value as Vector3).set(L.glowDir[0], L.glowDir[1], L.glowDir[2]).normalize(); (u.uKeyDir.value as Vector3).set(L.keyDir[0], L.keyDir[1], L.keyDir[2]).normalize();
    u.uGlowSize.value = L.glowSize[0]; u.uFog.value = L.fog[0] * (this.aspect < 1 ? 0.8 : 1); u.uAmbient.value = L.ambient[0]; u.uFloat.value = o.still ? 0 : L.float[0] * 0.3; u.uWet.value = L.wet[0];
    u.uStamp.value = L.stamp[0]; u.uPower.value = cut ? 0 : power * (flick < 1 ? 0.4 : 1); u.uWave.value = waveAt(T); u.uFlat.value = flatAt(T); u.uHover.value = this.hover;
    u.uTime.value = u.uTimeV.value = u.uTimeP.value = time; u.uBeat.value = o.beat;
    const m = moveAt(T);
    u.uA.value = m.a; u.uB.value = m.b; u.uT.value = m.t; u.uStagger.value = m.stagger; u.uFall.value = m.fall; u.uSpin.value = m.spin; u.uFlip.value = m.flip; u.uPart.value = m.part;

    // camera: on the path, plus a little lean towards the pointer (at the ending only its movement counts: stir the word and it comes apart, stop and it reads again)
    const v = this.path.at(T, this.camV), k = 1 - Math.exp(-dt * 3.2);
    this.lean.x += ((o.still ? 0 : this.pointer.x) - this.lean.x) * k; this.lean.y += ((o.still ? 0 : this.pointer.y) - this.lean.y) * k;
    const end = smooth(8.45, 8.6, T), open = 1 - smooth(0.2, 0.6, T), amt = (0.28 + open * 1.6) * (1 - end), calmS = Math.exp(-dt * 1.7);
    this.stir.x = clamp(this.stir.x * calmS + (o.still ? 0 : this.pointer.x - this.wasAt.x) * 1.1, -1, 1); this.stir.y = clamp(this.stir.y * calmS + (o.still ? 0 : this.pointer.y - this.wasAt.y) * 1.1, -1, 1);
    this.wasAt.copy(this.pointer); this.sway.x += (this.stir.x - this.sway.x) * k * 1.6; this.sway.y += (this.stir.y - this.sway.y) * k * 1.6;
    const c = this.cam;
    c.position.set(v[0], v[1], v[2]); const look = V[0].set(v[3], v[4], v[5]);
    const dir = V[1].copy(look).sub(c.position), right = V[2].set(-dir.z, 0, dir.x).normalize();
    c.position.addScaledVector(right, this.lean.x * amt + this.sway.x * end * 7); c.position.y = Math.max(0.3, c.position.y + this.lean.y * amt * 0.45 + this.sway.y * end * 3);
    c.up.set(0, 1, 0); c.lookAt(look); c.fov = v[6]; c.aspect = this.w / this.h; c.updateProjectionMatrix(); c.updateMatrixWorld(); c.matrixWorldInverse.copy(c.matrixWorld).invert();
    const vp = this.view.viewProj.value as Matrix4; vp.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse);
    (this.view.uInvViewProj.value as Matrix4).copy(vp).invert(); (this.view.uEye.value as Vector3).copy(c.position); (this.view.uEyeP.value as Vector3).copy(c.position);
    const mvp = this.mirrorView.viewProj.value as Matrix4; mvp.multiplyMatrices(vp, FLIP);
    (this.mirrorView.uInvViewProj.value as Matrix4).copy(mvp).invert(); (this.mirrorView.uEye.value as Vector3).set(c.position.x, -c.position.y, c.position.z); (this.mirrorView.uEyeP.value as Vector3).copy(c.position);
    (u.uCenter.value as Vector3).copy(c.position); (u.uAim.value as Vector3).copy(look).sub(c.position).normalize();

    // lights
    lampsAt(T, o.still ? 0 : time, this.lamps, this.aspect < 1);
    const green = smooth(7.7, 8, T), pos = this.people.geometry.getAttribute('position') as BufferAttribute, lk = this.people.geometry.getAttribute('look') as BufferAttribute;
    this.lamps.forEach((l, i) => {
      const c0 = WARM[0] + (GO[0] - WARM[0]) * green, c1 = WARM[1] + (GO[1] - WARM[1]) * green, c2 = WARM[2] + (GO[2] - WARM[2]) * green;
      pos.setXYZ(i, l.pos.x, l.pos.y, l.pos.z); lk.setXYZW(i, c0 * l.on, c1 * l.on, c2 * l.on, 1.5 * Math.min(1, l.on * 2));
      (u.uLamp.value as Vector4[])[i].set(l.pos.x, l.pos.y, l.pos.z, 7); (u.uLampColor.value as Vector3[])[i].set(c0, c1, c2).multiplyScalar(0.55 * l.on);
    });
    pos.needsUpdate = lk.needsUpdate = true;
    const phoneOn = smooth(7.2, 7.24, T) * (1 - smooth(7.86, 7.95, T)), phoneThere = T > 6.98 && T < 8;
    this.phone.visible = phoneThere; (this.phone.material as RawShaderMaterial).uniforms.uOn.value = phoneOn;
    (u.uLamp.value as Vector4[])[3].set(0, 2.1, 1.1, 13); const pg = smooth(7.6, 7.68, T);
    (u.uLampColor.value as Vector3[])[3].set(0.9 - 0.55 * pg, 1 + 0.5 * pg, 1 - 0.35 * pg).multiplyScalar(phoneOn * 1.5);
    ((this.phone.material as RawShaderMaterial).uniforms.uTint.value as Vector3).set(1 - 0.55 * pg, 1 + 0.1 * pg, 1 - 0.35 * pg);

    // sun, following what the camera looks at and snapped to its own texels so shadows never crawl
    const reach = 30 + smooth(0.95, 0.6, T) * 14 + smooth(7.8, 8.2, T) * 14 + smooth(4.7, 4.86, T) * (1 - smooth(4.86, 5.1, T)) * 14, kd = u.uKeyDir.value as Vector3, s = this.sun;
    const focus = this.center.copy(look).sub(c.position); focus.setLength(Math.min(focus.length(), reach * 0.62)).add(c.position); focus.y = Math.max(0, focus.y * 0.6);
    s.left = s.bottom = -reach; s.right = s.top = reach; s.updateProjectionMatrix();
    s.position.copy(focus).addScaledVector(kd, 100); s.up.set(0, 1, 0); s.lookAt(focus); s.updateMatrixWorld(); s.matrixWorldInverse.copy(s.matrixWorld).invert();
    const texel = (reach * 2) / TIERS[this.tier].shadow, sv = s.matrixWorldInverse, o0 = V[3].set(0, 0, 0).applyMatrix4(sv);
    sv.premultiply(SNAP.makeTranslation(Math.round(o0.x / texel) * texel - o0.x, Math.round(o0.y / texel) * texel - o0.y, 0));
    const svp = this.shadowView.viewProj.value as Matrix4; svp.multiplyMatrices(s.projectionMatrix, sv);
    (u.uShadowMat.value as Matrix4).makeTranslation(0.5, 0.5, 0.5).scale(HALF).multiply(svp);

    const tier = TIERS[this.tier], lit = !cut || this.jolt > 0;
    u.uShadow.value = null;
    if (lit) { r.setRenderTarget(this.rtShadow); r.clear(true, true, false); r.render(this.depthScene, c); }
    u.uShadow.value = this.rtShadow.depthTexture;
    if (tier.mirror) { u.uMirror.value = null; r.setRenderTarget(this.rtMirror); r.clear(true, true, false); r.render(this.mirrorScene, c); u.uMirror.value = this.rtMirror.texture; }
    r.setRenderTarget(this.rtMain); r.clear(true, true, false); r.render(this.main, c);
    if (tier.bloom) {
      let src: Texture = this.rtMain.texture, sw = this.rtMain.width, sh = this.rtMain.height;
      this.bloom.forEach((b, i) => { const q = this.mDown.uniforms; q.uTex.value = src; q.uTexel.value.set(1 / sw, 1 / sh); q.uFirst.value = i ? 0 : 1; this.blit(this.mDown, b); src = b.texture; sw = b.width; sh = b.height; });
      for (let i = this.bloom.length - 1; i > 0; i--) { const q = this.mUp.uniforms, b = this.bloom[i]; q.uTex.value = b.texture; q.uTexel.value.set(1 / b.width, 1 / b.height); q.uGain.value = 0.9; this.blit(this.mUp, this.bloom[i - 1]); }
    }
    this.boot = Math.min(1, this.boot + dt / 0.9);
    const f = this.mFinal.uniforms; f.uTex.value = this.rtMain.texture; f.uBloom.value = this.bloom[0]?.texture ?? null;
    f.uExposure.value = L.exposure[0]; f.uVignette.value = L.vignette[0]; f.uGrain.value = L.grain[0]; f.uScrim.value = L.scrim[0]; f.uBloomGain.value = 0.55 - 0.4 * flatAt(T); f.uSeed.value = o.still ? 0 : time % 100; f.uJolt.value = this.jolt * this.jolt; f.uFade.value = o.fade * (o.still ? 1 : smooth(0, 1, this.boot));
    this.blit(this.mFinal, null);
  }

  /** Which submission is under the pointer (opening and ending only, where the slabs hold still). */
  pick(x: number, y: number): number {
    const c = this.cam, d = new Vector3((x / this.w) * 2 - 1, 1 - (y / this.h) * 2, 0.5).unproject(c).sub(c.position).normalize(), o = c.position;
    const p = new Vector3(), q = new Quaternion(), h = new Vector3(), lo = new Vector3(), ld = new Vector3();
    let best = Infinity, hit = -1;
    for (let i = 0; i < this.layouts.n; i++) {
      this.layouts.get(S.CLOUD, i, p, q, h); q.invert();
      lo.copy(o).sub(p); if (lo.lengthSq() > 9e3) continue;
      lo.applyQuaternion(q); ld.copy(d).applyQuaternion(q);
      let t0 = 0, t1 = best;
      for (const a of ['x', 'y', 'z'] as const) {
        const inv = 1 / ld[a], u0 = (-h[a] - lo[a]) * inv, u1 = (h[a] - lo[a]) * inv;
        t0 = Math.max(t0, Math.min(u0, u1)); t1 = Math.min(t1, Math.max(u0, u1));
      }
      if (t0 <= t1 && t0 < best) { best = t0; hit = i; }
    }
    return hit;
  }
  get stats() { return { calls: this.renderer.info.render.calls, tris: this.renderer.info.render.triangles, w: this.rtMain.width, h: this.rtMain.height }; }
}
