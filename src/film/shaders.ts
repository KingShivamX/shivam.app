/** Shared by every material, so silhouettes melt into exactly the sky behind them. */
export const COMMON = /* glsl */ `
precision highp float;
uniform vec3 uHorizon, uZenith, uGlow, uGlowDir;
uniform float uGlowSize, uFog, uTime, uBeat;
uniform vec3 uEye;

float hash1(float n){ return fract(sin(n * 91.3458) * 47453.5453); }
float hash2(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
  return mix(mix(hash2(i), hash2(i+vec2(1,0)), f.x), mix(hash2(i+vec2(0,1)), hash2(i+vec2(1,1)), f.x), f.y); }

vec3 sky(vec3 d){
  float up = smoothstep(-.02, .62, d.y);
  vec3 c = mix(uHorizon, uZenith, up);
  float g = max(dot(d, uGlowDir), 0.);
  return c + uGlow * (pow(g, uGlowSize) * .55 + pow(g, uGlowSize * 9.) * .9);
}
float fogAmount(vec3 p){
  float d = distance(p, uEye) * uFog;
  float low = exp(-max(p.y, 0.) * .13);
  return 1. - exp(-pow(d, 1.6) * mix(.62, 1.25, low));
}
vec3 applyFog(vec3 c, vec3 p){
  vec3 v = normalize(p - uEye);
  v.y = max(v.y, 0.);
  return mix(c, sky(v), fogAmount(p));
}
`;

const SLAB_XF = /* glsl */ `
precision highp float;
precision highp sampler2D;
uniform sampler2D uLayout;
uniform int uA, uB;
uniform float uT, uStagger, uFall, uSpin, uFlip, uPart, uFloat, uTimeV;
uniform vec3 uCenter, uAim;
in vec3 position; in vec3 axis;

float hashV(float n){ return fract(sin(n * 91.3458) * 47453.5453); }
vec4 qmul(vec4 a, vec4 b){ return vec4(a.w*b.xyz + b.w*a.xyz + cross(a.xyz, b.xyz), a.w*b.w - dot(a.xyz, b.xyz)); }
vec3 qrot(vec4 q, vec3 v){ return v + 2. * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
float bounce(float t){
  if (t < .62) return (t/.62)*(t/.62);
  if (t < .84) { float u = (t-.73)/.11; return 1. - .07*(1.-u*u); }
  float u = (t-.92)/.08; return 1. - .015*(1.-u*u);
}

struct Slab { vec3 p; vec4 q; vec3 h; float glow; float t; };
Slab slab(){
  int i = gl_InstanceID;
  vec4 a0 = texelFetch(uLayout, ivec2(i, uA*3), 0), b0 = texelFetch(uLayout, ivec2(i, uB*3), 0);
  vec4 a1 = texelFetch(uLayout, ivec2(i, uA*3+1), 0), b1 = texelFetch(uLayout, ivec2(i, uB*3+1), 0);
  vec4 a2 = texelFetch(uLayout, ivec2(i, uA*3+2), 0), b2 = texelFetch(uLayout, ivec2(i, uB*3+2), 0);
  float r = hashV(float(i) + 3.7), t = clamp(uT * (1. + uStagger) - b2.w * uStagger, 0., 1.);
  float e = t*t*t*(t*(t*6.-15.)+10.);
  Slab s; s.t = e;
  vec3 mid = mix(a0.xyz, b0.xyz, e);
  float travel = distance(a0.xyz, b0.xyz);
  mid.y += sin(3.14159 * e) * min(travel * .16, 5.) * (.4 + r);
  vec3 fall = vec3(mix(a0.xz, b0.xz, 1. - (1.-t)*(1.-t)), 0.).xzy;
  fall.y = mix(a0.y, b0.y, bounce(t));
  s.p = mix(mid, fall, uFall);
  if (dot(a1, b1) < 0.) b1 = -b1;
  s.q = normalize(mix(a1, b1, mix(e, min(1., t*1.35), uFall)));
  float turn = 6.28318 * e * uSpin * step(.35, r + uFlip) * step(.02, travel);
  vec3 ax = normalize(vec3(hashV(float(i)+.1), hashV(float(i)+.2), hashV(float(i)+.3)) - .5);
  ax = normalize(mix(ax, vec3(1,0,0), uFlip));                       // tumbling, or turning over together like cards
  s.q = qmul(vec4(ax * sin(turn*.5), cos(turn*.5)), s.q);
  s.h = mix(a2.xyz, b2.xyz, e);
  s.glow = mix(a0.w, b0.w, smoothstep(.6, 1., e));
  // while slabs are in the air they part around whoever is watching: never one in the face
  vec3 off = s.p - uCenter; float along = dot(off, uAim); vec3 side = off - uAim * along; float gap = length(side) + .001;
  float clear = uPart * smoothstep(0., .12, t) * smoothstep(1., .8, t) * smoothstep(-7., -2., along) * smoothstep(20., 9., along);
  s.p += side / gap * (sqrt(gap * gap + clear * clear) - gap);
  s.p.y = max(s.p.y, min(s.h.z, max(a0.y, b0.y)));
  s.p += qrot(s.q, vec3(0,0,1)) * sin(uTimeV * (.25 + r*.3) + r * 40.) * uFloat * (.4 + r) * s.h.z;
  return s;
}
vec3 local(Slab s){                    // chamfered box: faces reach full size, edges are inset by a fixed bevel
  float b = min(min(s.h.x, min(s.h.y, s.h.z)) * .42, .045);
  return position * (s.h - b * (1. - axis));
}
`;

export const SLAB_VERT = SLAB_XF + /* glsl */ `
uniform mat4 viewProj, uShadowMat;
uniform float uClip;
out vec3 vPos, vNormal, vLocal, vHalf, vFace, vShadow;
flat out int vId; flat out float vGlow; out float vClip;
void main(){
  Slab s = slab();
  vec3 l = local(s), n = position * axis;
  vPos = s.p + qrot(s.q, l);
  vNormal = qrot(s.q, n); vLocal = l; vHalf = s.h; vFace = n; vGlow = s.glow; vId = gl_InstanceID;
  vec4 sh = uShadowMat * vec4(vPos + vNormal * .05, 1.); vShadow = sh.xyz;
  vClip = uClip > 0. ? vPos.y : 1.;
  gl_Position = viewProj * vec4(vPos, 1.);
}`;

export const DEPTH_VERT = SLAB_XF + /* glsl */ `
uniform mat4 viewProj;
void main(){ Slab s = slab(); gl_Position = viewProj * vec4(s.p + qrot(s.q, local(s)), 1.); }`;
export const DEPTH_FRAG = /* glsl */ `precision mediump float; out vec4 o; void main(){ o = vec4(1.); }`;

const SHADOW = /* glsl */ `
precision highp sampler2DShadow;
uniform sampler2DShadow uShadow;
uniform float uShadowTexel, uShadowOn;
float shadowAt(vec3 s, vec2 seed){
  if (uShadowOn < .5 || s.x < .01 || s.x > .99 || s.y < .01 || s.y > .99 || s.z > 1.) return 1.;
  float a = hash2(seed) * 6.283, sum = 0.; vec2 e = vec2(cos(a), sin(a)) * uShadowTexel;
  s.z -= .0012;
  sum += texture(uShadow, vec3(s.xy + e * .7, s.z)); sum += texture(uShadow, vec3(s.xy - e * .7, s.z));
  sum += texture(uShadow, vec3(s.xy + e.yx * vec2(-1.7,1.7), s.z)); sum += texture(uShadow, vec3(s.xy + e.yx * vec2(1.7,-1.7), s.z));
  vec2 edge = smoothstep(vec2(0.), vec2(.08), s.xy) * smoothstep(vec2(0.), vec2(.08), 1. - s.xy);
  return mix(1., sum * .25, edge.x * edge.y);
}
uniform vec4 uLamp[4];       // xyz + reach
uniform vec3 uLampColor[4];
vec3 lamps(vec3 p, vec3 n){
  vec3 c = vec3(0.);
  for (int i = 0; i < 4; i++) {
    vec3 d = uLamp[i].xyz - p; float r2 = dot(d, d), k = 1. - smoothstep(0., uLamp[i].w * uLamp[i].w, r2);
    c += uLampColor[i] * k * k * (.25 + .75 * max(dot(n, d) / sqrt(r2 + .001), 0.)) / (1. + r2 * .35);
  }
  return c;
}
`;

export const SLAB_FRAG = COMMON + SHADOW + /* glsl */ `
in vec3 vPos, vNormal, vLocal, vHalf, vFace, vShadow;
flat in int vId; flat in float vGlow; in float vClip;
uniform sampler2D uInfo;     // per slab: verdict flags and stamp characters
uniform sampler2D uAtlas;
uniform vec3 uKey, uKeyDir, uSlab, uNo, uYes, uWaveColor;
uniform float uAmbient, uPower, uStamp, uWave, uHover, uFlat, uCheap;
layout(location = 0) out vec4 o;

float glyph(float c, vec2 uv, vec2 gx, vec2 gy){
  if (uv.x < 0. || uv.x > 1. || uv.y < 0. || uv.y > 1. || c < .5) return 0.;
  vec2 cell = vec2(mod(c, 8.), floor(c / 8.));
  return textureGrad(uAtlas, (cell + vec2(uv.x, 1. - uv.y)) / 8., gx / 8., gy / 8.).r;
}
float stamp(vec2 p, vec2 half_, vec2 dx, vec2 dy){     // verdict large, problem code small
  float size = min(half_.y * .62, half_.x * .5), n = 0.;
  vec4 a = texelFetch(uInfo, ivec2(vId, 1), 0) * 255., b = texelFetch(uInfo, ivec2(vId, 2), 0) * 255., c = texelFetch(uInfo, ivec2(vId, 3), 0) * 255.;
  float len = 0.; for (int i = 0; i < 4; i++) if (a[i] > .5) len += 1.;
  vec2 cs = vec2(size * .66, size);
  vec2 q = vec2(p.x + len * cs.x * .5, p.y + size * .22) / cs;
  int i = int(floor(q.x));
  if (i >= 0 && i < 4) n = max(n, glyph(a[i], vec2(fract(q.x), q.y), dx / cs, dy / cs));
  float clen = 0.; for (int k = 0; k < 4; k++) { if (b[k] > .5) clen += 1.; if (c[k] > .5) clen += 1.; }
  vec2 cs2 = cs * .4;
  vec2 q2 = vec2(p.x + clen * cs2.x * .5, p.y + size * .74) / cs2;
  int j = int(floor(q2.x));
  if (j >= 0 && j < 8) n = max(n, .8 * glyph(j < 4 ? b[j] : c[j-4], vec2(fract(q2.x), q2.y), dx / cs2, dy / cs2));
  return n;
}

void main(){
  if (vClip < 0.) discard;
  float r = hash1(float(vId) + 1.3);
  vec4 info = texelFetch(uInfo, ivec2(vId, 0), 0);
  float ok = info.r;
  vec3 n = normalize(vNormal), v = normalize(uEye - vPos);

  // one honest material: cast, slightly worn
  vec2 uv = abs(vFace.z) > .5 ? vLocal.xy : abs(vFace.y) > .5 ? vLocal.xz : vLocal.zy;
  uv += r * 37.;
  float grain = uCheap > .5 ? .5 : noise(uv * 7.) * .55 + noise(uv * 31.) * .45;
  vec3 base = uSlab * (.62 + .5 * r) * (.78 + .44 * grain);
  float rough = mix(.34, .62, grain);

  float sh = shadowAt(vShadow, gl_FragCoord.xy);
  float nl = dot(n, uKeyDir), diff = max(nl, 0.) * sh;
  vec3 ambient = mix(uHorizon * .55, uZenith * .8 + uHorizon * .2, n.y * .5 + .5) * uAmbient;
  ambient *= mix(.45, 1., smoothstep(0., 2.2, vPos.y));
  vec3 c = base * (uKey * diff + ambient * 2.2 + lamps(vPos, n) * 6.);

  vec3 h = normalize(uKeyDir + v);
  float a2 = rough * rough * rough * rough, nh = max(dot(n, h), 0.), dn = nh * nh * (a2 - 1.) + 1.;
  float fres = pow(1. - max(dot(n, v), 0.), 4.);
  c += uKey * sh * max(nl, 0.) * min(a2 / (3.14159 * dn * dn), 6.) * (.045 + .5 * fres);
  vec3 rd = reflect(-v, n); rd.y = abs(rd.y);
  c += sky(rd) * (.035 + .55 * fres) * mix(1., .35, rough) * mix(.5, 1., sh);

  // each slab carries its own submission
  float face = step(.5, abs(vFace.z));
  vec2 sp = vec2(vLocal.x * sign(vFace.z), vLocal.y);
  float lit = step(hash1(float(vId) + 9.1) * .16 + clamp((22. - vPos.z) / 124., 0., 1.) * .83, uPower - .001);   // the room comes on row by row
  vec3 tint = mix(uNo, uYes, ok);
  float wave = uWave > 0. ? smoothstep(uWave, uWave - 7., length(vPos.xz)) : 0.;
  tint = mix(tint, mix(uNo * .35, uWaveColor, ok), wave);
  float st = 0.;
  if (face > .5 && (uStamp > 0. || vGlow > .01)) st = stamp(sp, vHalf.xy, dFdx(sp), dFdy(sp));
  c = mix(c, c * .3 + tint * .5, st * uStamp * (1. - vGlow));
  float front = step(.5, vFace.z);
  float scan = .86 + .14 * sin(vLocal.y * 95. + uTime * 3.);
  vec2 edge = smoothstep(vec2(0.), vec2(.05), vHalf.xy - abs(vLocal.xy));
  vec3 screen = tint * mix(.42 + .25 * r, 1.9, st) * scan * edge.x * edge.y * (1. + uBeat * .35);
  c = mix(c, screen, vGlow * front * lit);
  c += tint * wave * (.1 * smoothstep(90., 55., uWave) + 1.5 * exp(-abs(length(vPos.xz) - uWave + 3.) * .42)) * (.06 + .94 * ok) * (.12 + exp(-vPos.y * .55)) * (.55 + .45 * grain);   // light climbs from the floor

  if (abs(float(vId) - uHover) < .5) c = mix(c, vec3(1.6), .72);
  c = applyFog(c, vPos);
  // seen from the right place, the word is flat ink
  vec3 ink = vec3(.0008, .0075, .004) * (.7 + .6 * r) + st * uHorizon * .55;
  if (abs(float(vId) - uHover) < .5) ink = vec3(1.4);
  c = mix(c, ink, uFlat * ok * smoothstep(.3, .9, vFace.z));
  o = vec4(c, 1.);
}`;

export const FLOOR_VERT = /* glsl */ `
precision highp float;
in vec3 position; uniform mat4 viewProj, uShadowMat; uniform vec3 uCenter;
out vec3 vPos, vShadow; out vec4 vClipPos;
void main(){ vPos = position + vec3(uCenter.x, 0., uCenter.z); vShadow = (uShadowMat * vec4(vPos, 1.)).xyz;
  vClipPos = viewProj * vec4(vPos, 1.); gl_Position = vClipPos; }`;
export const FLOOR_FRAG = COMMON + SHADOW + /* glsl */ `
in vec3 vPos, vShadow; in vec4 vClipPos;
uniform sampler2D uMirror; uniform float uMirrorOn, uAmbient, uWave, uWet; uniform vec3 uKey, uKeyDir, uSlab, uWaveColor;
layout(location = 0) out vec4 o;
void main(){
  vec3 toEye = uEye - vPos; float dist = length(toEye); vec3 v = toEye / dist;
  float near = exp(-dist * .035);
  float puddle = smoothstep(.36, .62, noise(vPos.xz * .16) * .7 + noise(vPos.xz * .53 + 9.) * .3);
  float fine = noise(vPos.xz * 5.) * .6 + noise(vPos.xz * 19.) * .4;
  float wet = mix(.35, 1., puddle) * uWet;
  vec2 ripple = (vec2(noise(vPos.xz * 1.7 + uTime * .16), noise(vPos.zx * 1.7 - uTime * .13)) - .5) * mix(.05, .008, puddle);
  vec3 n = normalize(vec3(ripple.x, 1., ripple.y));
  vec3 rd = reflect(-v, n); rd.y = abs(rd.y);
  vec3 mirror = sky(rd);
  if (uMirrorOn > .5) {
    vec2 uv = vClipPos.xy / vClipPos.w * .5 + .5;
    uv += ripple * vec2(.9, 1.6) * (.25 + near);
    vec3 m = texture(uMirror, uv).rgb;
    float sp = mix(.012, .003, puddle);
    m = m * .4 + .15 * (texture(uMirror, uv + vec2(0., sp)).rgb + texture(uMirror, uv - vec2(0., sp)).rgb
      + texture(uMirror, uv + vec2(sp * .5, sp * 2.)).rgb + texture(uMirror, uv - vec2(sp * .5, sp * 2.)).rgb);
    mirror = m;
  }
  float sh = shadowAt(vShadow, gl_FragCoord.xy);
  float fres = mix(.14, 1., pow(1. - max(v.y, 0.), 3.));
  vec3 base = uSlab * (.35 + .4 * fine) * mix(1., .45, puddle);
  vec3 c = base * (uKey * max(uKeyDir.y, 0.) * sh + uHorizon * uAmbient + lamps(vPos, vec3(0,1,0)) * 5.);
  c += mirror * fres * wet * mix(.72, 1., sh);
  float w = uWave > 0. ? exp(-abs(length(vPos.xz) - uWave) * .55) : 0.;
  c += uWaveColor * w * .35;
  o = vec4(applyFog(c, vPos), 1.);
}`;

export const SKY_VERT = /* glsl */ `
precision highp float; in vec3 position; uniform mat4 uInvViewProj; out vec3 vDir;
void main(){ vec4 a = uInvViewProj * vec4(position.xy, 1., 1.), b = uInvViewProj * vec4(position.xy, -1., 1.); vDir = a.xyz/a.w - b.xyz/b.w; gl_Position = vec4(position.xy, 1., 1.); }`;
export const SKY_FRAG = COMMON + /* glsl */ `
in vec3 vDir; layout(location = 0) out vec4 o;
void main(){ vec3 d = normalize(vDir); d.y = max(d.y, 0.);
  float drift = noise(vec2(d.x * 3. + uTime * .012, d.z * 3. + d.y * 5.)) * .6 + noise(vec2(d.x * 9. - uTime * .02, d.z * 9. + d.y * 13.)) * .4;
  o = vec4(sky(d) * (.9 + .2 * drift), 1.); }`;

/** Small lights: people. Dust: air. */
export const POINT_VERT = /* glsl */ `
precision highp float;
in vec3 position; in vec4 look; uniform mat4 viewProj; uniform float uScale, uDust, uTimeP; uniform vec3 uEyeP;
out vec4 vLook; 
void main(){
  vec3 p = position;
  if (uDust > .5) { p += vec3(sin(uTimeP * .11 + look.x * 60.), sin(uTimeP * .07 + look.y * 50.), cos(uTimeP * .09 + look.z * 40.)) * 1.4; p = mod(p - uEyeP + 14., 28.) - 14. + uEyeP; }
  gl_Position = viewProj * vec4(p, 1.);
  float d = max(gl_Position.w, .1);
  gl_PointSize = clamp(uScale * look.w / d, 0., uDust > .5 ? 22. : 420.);
  vLook = vec4(look.rgb, uDust > .5 ? smoothstep(.3, 3., d) * smoothstep(20., 7., d) : 1.);
  if (uDust > .5 && p.y < .05) vLook.a = 0.;
}`;
export const POINT_FRAG = COMMON + /* glsl */ `
in vec4 vLook; uniform float uDustF; layout(location = 0) out vec4 o;
void main(){ float d = length(gl_PointCoord - .5) * 2.; if (d > 1.) discard;
  if (uDustF > .5) { o = vec4((uHorizon + uGlow) * (.35 + vLook.r * .5) * smoothstep(1., .1, d) * vLook.a * .5, 1.); return; }
  float core = smoothstep(.09, .05, d), halo = pow(1. - d, 3.2);
  o = vec4(vLook.rgb * (core * 7. + halo * .55), 1.); }`;

export const PHONE_VERT = /* glsl */ `
precision highp float; in vec3 position; in vec2 uv; uniform mat4 viewProj, uModel; out vec2 vUv; out vec3 vPos;
void main(){ vUv = uv; vec4 p = uModel * vec4(position, 1.); vPos = p.xyz; gl_Position = viewProj * p; }`;
export const PHONE_FRAG = COMMON + /* glsl */ `
in vec2 vUv; in vec3 vPos; uniform sampler2D uTex; uniform float uOn; uniform vec3 uTint; layout(location = 0) out vec4 o;
void main(){ vec4 t = texture(uTex, vUv); if (t.a < .5) discard; o = vec4(applyFog(mix(vec3(.012), t.rgb * 1.5 * uTint, uOn), vPos), 1.); }`;

export const FS_VERT = /* glsl */ `precision highp float; in vec3 position; out vec2 vUv; void main(){ vUv = position.xy * .5 + .5; gl_Position = vec4(position.xy, 0., 1.); }`;
export const DOWN_FRAG = /* glsl */ `
precision highp float; in vec2 vUv; uniform sampler2D uTex; uniform vec2 uTexel; uniform float uFirst; out vec4 o;
void main(){ vec3 c = texture(uTex, vUv).rgb * .5;
  c += .125 * (texture(uTex, vUv + uTexel * vec2(1,1)).rgb + texture(uTex, vUv + uTexel * vec2(-1,1)).rgb + texture(uTex, vUv + uTexel * vec2(1,-1)).rgb + texture(uTex, vUv - uTexel).rgb);
  if (uFirst > .5) { float l = max(c.r, max(c.g, c.b)); c *= smoothstep(.75, 1.7, l); c = min(c, vec3(8.)); }
  o = vec4(c, 1.); }`;
export const UP_FRAG = /* glsl */ `
precision highp float; in vec2 vUv; uniform sampler2D uTex; uniform vec2 uTexel; uniform float uGain; out vec4 o;
void main(){ vec3 c = texture(uTex, vUv).rgb * 4.; vec2 t = uTexel;
  c += 2. * (texture(uTex, vUv + vec2(t.x,0)).rgb + texture(uTex, vUv - vec2(t.x,0)).rgb + texture(uTex, vUv + vec2(0,t.y)).rgb + texture(uTex, vUv - vec2(0,t.y)).rgb);
  c += texture(uTex, vUv + t).rgb + texture(uTex, vUv - t).rgb + texture(uTex, vUv + vec2(t.x,-t.y)).rgb + texture(uTex, vUv + vec2(-t.x,t.y)).rgb;
  o = vec4(c / 16. * uGain, 1.); }`;
export const FINAL_FRAG = /* glsl */ `
precision highp float; in vec2 vUv; uniform sampler2D uTex, uBloom; uniform float uBloomOn, uExposure, uGrain, uSeed, uJolt, uVignette, uFade, uScrim, uBloomGain; uniform vec2 uRes; out vec4 o;
float h(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
void main(){
  vec2 uv = vUv; float band = step(.93, h(vec2(floor(uv.y * 38.), floor(uSeed * 24.))));
  uv.x += band * uJolt * .035 * (h(vec2(uSeed, floor(uv.y * 38.))) - .5);
  vec2 off = (uv - .5) * uJolt * .012;
  vec3 c = uJolt > .001 ? vec3(texture(uTex, uv + off).r, texture(uTex, uv).g, texture(uTex, uv - off).b) : texture(uTex, uv).rgb;
  if (uBloomOn > .5) c += texture(uBloom, uv).rgb * uBloomGain;
  c *= uExposure;
  c = c * (1. + c * .06) / (1. + c * .92);            // soft shoulder per channel: red stays red
  c = pow(max(c, 0.), vec3(1. / 2.2));
  vec2 d = (vUv - .5) * vec2(uRes.x / uRes.y > 1. ? 1. : .8, 1.);
  c *= 1. - uVignette * smoothstep(.25, .85, length(d));
  c *= 1. - uScrim * smoothstep(1., .1, length((vUv - vec2(.5, .17)) / vec2(.7, .27)));   // subtitles stay readable
  float g = h(floor(vUv * uRes) + floor(uSeed * 24.) * 17.) - .5;
  c += g * uGrain * (1. - .5 * dot(c, vec3(.33)));
  o = vec4(c * uFade, 1.);
}`;
