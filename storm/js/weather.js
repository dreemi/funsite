// The gust field: one tiling noise map that slides downwind.
// The CPU (sound, camera, swinging sign) and the GPU (rain, mist, ground, grass, trees)
// read the same map with the same maths, so everything reacts to the same gust.
import * as THREE from 'three';
import { SCENES, TIMES, OPEN, MOON } from './presets.js';

// Where things stand, in metres. The highway runs along x at z = ROAD.
export const TOWER = { x: 0, z: -6, r: 3.9, deck: 6.9, deckR: 5.5, roofY: 10.3, roofR: 5.7 };
export const WING = { x0: -13.4, x1: -3.78, z0: -9.4, z1: -3, h: 3.1 };
export const PORCH = { x0: -13.8, x1: 2.4, z0: -9.9, z1: .6, h: 2.85 };
export const ROAD = 48;
const F = v => v.toFixed(3);
export const LAMPS = 1;
export const SURGE = { a: [0, 9.15, -6], b: [-.7, 2.5, -5.2], far: 70, power: 330 };       // the lights that burn in the tower after a direct hit

const ROD_ODDS = 1 / 50;                               // how often a strike finds the lightning rod on the tower
const N = 256;
function noiseMap() {
  let s = 1234567;
  const rnd = () => ((s = Math.imul(s ^ (s >>> 15), 2246822519) + 0x9e3779b9 | 0) >>> 0) / 4294967296;
  const layer = (period, oct, gain) => {
    const out = new Float32Array(N * N);
    let amp = 1, lo = 1e9, hi = -1e9;
    for (let o = 0; o < oct; o++, period *= 2, amp *= gain) {
      const g = Array.from({ length: period * period }, () => { const a = rnd() * 6.2832; return [Math.cos(a), Math.sin(a)]; });
      const f = t => t * t * t * (t * (t * 6 - 15) + 10);
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
        const u = x / N * period, v = y / N * period, i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j;
        const d = (p, q) => { const e = g[((j + q) % period) * period + (i + p) % period]; return e[0] * (a - p) + e[1] * (b - q); };
        const fa = f(a), fb = f(b);
        const t = d(0, 0) + (d(1, 0) - d(0, 0)) * fa, w = d(0, 1) + (d(1, 1) - d(0, 1)) * fa;
        out[y * N + x] += amp * (t + (w - t) * fb);
      }
    }
    for (const v of out) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
    return out.map(v => (v - lo) / (hi - lo));
  };
  const c = [layer(3, 3, .45), layer(4, 4, .5), layer(6, 5, .55), layer(4, 6, .55)];
  const px = new Uint8Array(N * N * 4);
  for (let i = 0; i < N * N; i++) for (let k = 0; k < 4; k++) px[i * 4 + k] = c[k][i] * 255;
  return px;
}

export const GUST_GLSL = /* glsl */`
uniform sampler2D tNoise;
uniform vec2 uDir;                 // downwind, in xz
uniform float uAdv, uTime, uWind, uGust, uRain, uMist, uFront, uFrontAmp;
vec2 windUV(vec2 p){ return vec2(dot(p,uDir), dot(p,vec2(-uDir.y,uDir.x))); }
// 0 in a lull, about 1 inside a gust, up to 1.6 at the head of a squall
float gustAt(vec2 p){
  vec2 q = windUV(p);
  float a = q.x - uAdv;
  float R = textureLod(tNoise, vec2(a/170., q.y/330.), 0.).r;
  float G = textureLod(tNoise, vec2(a/73.+.31, q.y/150.), 0.).g;
  float g = smoothstep(.36,.74, .6*R+.4*G);
  float x = q.x - uFront + (G-.5)*26.;
  float f = uFrontAmp*smoothstep(3.,-5.,x)*exp(min(x,0.)/38.);
  return mix(.5, g, uGust) + f;
}
float windSpeed(float g){ return uWind*(.45+.85*g); }
float rainAt(vec3 p, float g){ return uRain*(.30+.85*g); }
`;
export const LIGHT_GLSL = /* glsl */`
#define LAMPS ${LAMPS}
uniform vec3 uAmb, uZen;           // light from the horizon and from overhead (lightning included)
uniform vec3 uLampP[LAMPS], uLampC[LAMPS];
uniform vec4 uLampD[LAMPS];        // direction it points, and the cosine where it cuts off
// When lightning hits the rod, two blinding lights burn inside the tower. Their shadow maps are the real walls and
// windows, so the light only gets out where there is glass or an open door.
uniform vec3 uKeyC, uKeyD;           // the sun or moon, when the cloud lets it through
uniform float uSurge; uniform vec3 uSgA, uSgB, uSgC; uniform sampler2D tSgA, tSgB;
vec2 sgUV(vec3 v){ vec3 a=abs(v); float k=1./max(a.x,max(a.y,a.z)); a*=k; v*=k*(1.-2./1024.); vec2 q=v.xy; float e=1.-1.5/1024.;
  if(a.z>=e){ if(v.z>0.) q.x=4.-v.x; } else if(a.x>=e){ float s=sign(v.x); q.x=v.z*s+2.*s; } else { float s=sign(v.y); q=vec2(v.x+2.*s+2.,v.z*s-2.); } return vec2(.125,.25)*q+vec2(.375,.75); }
float sgSee(sampler2D m, vec3 v){ float d=length(v); return d>${SURGE.far}.?0.:step((d-.04)/(${SURGE.far}.-.04)-.0012,dot(textureLod(m,sgUV(v/d),0.),vec4(255./256.,255./65536.,255./16777216.,1./16777216.))); }
// light arriving at p on a surface facing n; pass n=vec3(0.) for something that catches it from every side
vec3 surgeE(vec3 p, vec3 n){ vec3 a=p-uSgA, b=p-uSgB; float A=dot(a,a), B=dot(b,b); bool any3=dot(n,n)<.5;
  float s=sgSee(tSgA,a)*(any3?.5:max(dot(n,-a)/sqrt(A),0.))/(A+.5)+sgSee(tSgB,b)*(any3?.5:max(dot(n,-b)/sqrt(B),0.))/(B+.5);
  if(p.z>-3.){ vec3 l=vec3(clamp(p.x,-12.4,-6.),1.65,-3.)-p; float d=dot(l,l); s+=.30*(any3?.5:max(dot(n,l)/sqrt(d),0.))*(-l.z/sqrt(d))/(d+1.2); }      // the office windows
  return uSgC*s; }
vec3 lampE(int i, vec3 p, out vec3 l){
  vec3 v = uLampP[i]-p; float d2 = dot(v,v); l = v/sqrt(d2);
  return uLampC[i]/(d2+.35)*smoothstep(uLampD[i].w, uLampD[i].w+.35, dot(-l,uLampD[i].xyz));
}
// light on a small drop: lamps glow much brighter when you look toward them
vec3 dropLight(vec3 p, vec3 ray){
  vec3 c = mix(uAmb,uZen,.35), l;
  for(int i=0;i<LAMPS;i++){ vec3 e = lampE(i,p,l); float k = max(dot(ray,l),0.); c += e*(.22+1.6*k*k*k*k*k*k); }
  float sk=max(dot(ray,uKeyD),0.); sk*=sk; sk*=sk; c += uKeyC*(.05+.55*sk*sk*sk);
  if(uSurge>0.) c += surgeE(p,vec3(0.))*1.3;
  return c;
}
`;
export const SHELTER_GLSL = /* glsl */`
#define TC vec2(${F(TOWER.x)},${F(TOWER.z)})
bool indoors(vec3 p){ return (p.y<${F(WING.h)}&&p.x>${F(WING.x0)}&&p.x<-2.6&&p.z>${F(WING.z0)}&&p.z<${F(WING.z1)}) || p.y<${F(TOWER.roofY)} && length(p.xz-TC)<${F(TOWER.r)}+.6*clamp((p.y-7.72)/2.4,0.,1.); }
// Can a drop moving at v reach p, or does the tower, its gallery, its roof or the porch stop it first?
float openSky(vec3 p, vec3 v, float soft){
  if(indoors(p)) return 0.; float k=1., dy=max(-v.y,.1); vec2 c=p.xz-TC;
  if(p.y<${F(TOWER.roofY)}){
    vec2 d=-v.xz*(${F(TOWER.roofY)}-p.y)/dy;                      // back along the path, up to roof height
    k*=smoothstep(-soft,soft*.2+.001,length(c+d)-${F(TOWER.roofR)});
    float t=clamp(-dot(c,d)/max(dot(d,d),1e-4),0.,1.);
    k*=smoothstep(0.,.12,length(c+d*t)-${F(TOWER.r + .08)});
    if(p.y<${F(TOWER.deck)}) k*=smoothstep(-soft,soft*.2+.001,length(c-v.xz*(${F(TOWER.deck)}-p.y)/dy)-${F(TOWER.deckR)});
  }
  if(p.y<${F(PORCH.h)}){ vec2 q=p.xz-v.xz*(${F(PORCH.h)}-p.y)/dy, e=abs(q-vec2(${F((PORCH.x0 + PORCH.x1) / 2)},${F((PORCH.z0 + PORCH.z1) / 2)}))-vec2(${F((PORCH.x1 - PORCH.x0) / 2)},${F((PORCH.z1 - PORCH.z0) / 2)});
    k*=smoothstep(-soft,soft*.2+.001,max(e.x,e.y)); }
  return k;
}
`;
export const DEPTH_GLSL = /* glsl */`
uniform sampler2D tDepth; uniform vec2 uRes; uniform float uNear, uFar;
float sceneDist(vec2 uv){ float z = texture2D(tDepth,uv).x; return uNear*uFar/(uFar-z*(uFar-uNear)); }
`;

const v3 = () => new THREE.Vector3();
export class Weather {
  constructor() {
    this.p = { ...SCENES.hardRain };
    this.live = { ...this.p };
    this.px = noiseMap();
    const t = new THREE.DataTexture(this.px, N, N);
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter;
    t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true;
    const u = v => ({ value: v }), arr = f => Array.from({ length: LAMPS }, f);
    this.U = {
      tNoise: u(t), uDir: u(new THREE.Vector2(1, 0)), uAdv: u(0), uTime: u(0), uWind: u(13), uGust: u(1), uRain: u(1), uMist: u(1),
      uFront: u(-999), uFrontAmp: u(0), uAmb: u(v3()), uZen: u(v3()), uHor: u(v3()), uFlash: u(0), uFlashDir: u(v3()), uBoltH: u(new THREE.Vector3(1, 40, 0)), uBoltG: u(v3()), uBoltT: u(1), uClear: u(0), uWet: u(1), uSun: u(new THREE.Vector3(-1, .12, 0).normalize()), uSunSky: u(new THREE.Vector3(-1, .12, 0)), uMoon: u(new THREE.Vector3(...MOON).normalize()), uSkyW: u(v3()), uWarm: u(0), uKeyC: u(v3()), uKeyD: u(v3()),
      tBolt: u(null), uBoltM: u(null), uBoltC: u(v3()), uBoltD: u(new THREE.Vector3(0, 1, 0)),
      uLampP: u(arr(v3)), uLampC: u(arr(v3)), uLampD: u(arr(() => new THREE.Vector4(0, -1, 0, -1))),
      uEye: u(v3()), uSurge: u(0), uSgA: u(new THREE.Vector3(...SURGE.a)), uSgB: u(new THREE.Vector3(...SURGE.b)), uSgC: u(v3()), tSgA: u(null), tSgB: u(null),
      tDepth: u(null), uRes: u(new THREE.Vector2()), uNear: u(.08), uFar: u(900)
    };
    this.lampBase = arr(() => [0, 0, 0]);
    this.time = 0; this.exposure = 1; this.lampK = 1; this.nextFront = 9;
    this.flash = 0; this.pulses = []; this.nextBolt = 7; this.onBolt = null; this.calmFlash = false; this.flick = 1; this.rate = 1.6; this.surgeT = 99; this.surge = 0;
  }
  tex(ch, u, v) {
    u = (u - Math.floor(u)) * N - .5; v = (v - Math.floor(v)) * N - .5;
    const i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, g = (x, y) => this.px[(((y + N) % N) * N + (x + N) % N) * 4 + ch] / 255;
    return (g(i, j) * (1 - a) + g(i + 1, j) * a) * (1 - b) + (g(i, j + 1) * (1 - a) + g(i + 1, j + 1) * a) * b;
  }
  gustAt(x, z) {                                       // the same maths as GUST_GLSL
    const U = this.U, d = U.uDir.value, qx = x * d.x + z * d.y, qy = -x * d.y + z * d.x, a = qx - U.uAdv.value;
    const ss = (p, q, t) => { t = Math.min(1, Math.max(0, (t - p) / (q - p))); return t * t * (3 - 2 * t); };
    const R = this.tex(0, a / 170, qy / 330), G = this.tex(1, a / 73 + .31, qy / 150);
    const f = qx - U.uFront.value + (G - .5) * 26;
    return .5 + (ss(.36, .74, .6 * R + .4 * G) - .5) * U.uGust.value + U.uFrontAmp.value * (1 - ss(-5, 3, f)) * Math.exp(Math.min(f, 0) / 38);
  }
  speed(g) { return this.U.uWind.value * (.45 + .85 * g); }
  squall(cam, amp = 1, lead = 55) {                    // start a wall of wind upwind of the viewer
    const d = this.U.uDir.value;
    this.U.uFront.value = cam.x * d.x + cam.z * d.y - lead; this.U.uFrontAmp.value = amp; this.frontAge = 0;
    this.nextFront = 24 + Math.random() * 22;
  }
  strike(cam, near, rod = !near && Math.random() < ROD_ODDS) {
    this.struck = true; const R = Math.random, r = R();
    if (rod) this.surgeT = 0;
    // some right on top of you, some a mile off, most rolling around the horizon
    const dx = TOWER.x - cam.x, dz = TOWER.z - cam.z, dist = rod ? Math.max(9, Math.hypot(dx, dz)) : near ? 190 + R() * 330 : r < .22 ? 130 + R() * 370 : r < .58 ? 500 + R() * 1100 : 1600 + R() * 3000;
    // more often than not, somewhere you are already looking
    const look = Math.atan2(-Math.cos(cam.yaw || 0), -Math.sin(cam.yaw || 0)), angle = rod ? Math.atan2(dz, dx) : near || R() < .62 ? look + (R() - .5) * 1.0 : R() * 6.283;
    const s = Math.min(1, Math.pow(420 / dist, .65)), sheet = !near && !rod && dist > 1600 && R() < .4;
    this.U.uFlashDir.value.set(Math.cos(angle), .18, Math.sin(angle)).normalize(); this.U.uBoltH.value.set(Math.cos(angle), Math.min(260, Math.max(26, dist / 4)), Math.sin(angle)); this.peak = s;
    let t = 0; this.pulses = []; for (let i = 0, n = 2 + (R() * 4 | 0); i < n; i++) { this.pulses.push([t, s * (i ? .45 + R() * .55 : 1)]); t += .05 + R() * .15; }
    const height = Math.max(720, dist * .46) * (.85 + R() * .35); this.U.uBoltT.value = height / dist;
    this.onBolt?.({ dist, angle, strength: s, sheet, height, rod });
  }
  update(dt, cam) {
    const U = this.U, L = this.live, P = this.p, k = 1 - Math.exp(-dt * this.rate);
    for (const n in P) if (typeof P[n] === 'number') L[n] += (P[n] - L[n]) * k;
    this.time += dt; U.uTime.value = this.time;
    const a = L.windAngle * Math.PI / 180; U.uDir.value.set(Math.cos(a), Math.sin(a));
    U.uWind.value = L.wind; U.uGust.value = L.gust; U.uClear.value = L.clear < .004 ? 0 : L.clear; U.uWet.value += (Math.min(1, L.rain * 2.5) - U.uWet.value) * (1 - Math.exp(-dt * .9)); U.uRain.value = L.rain; U.uMist.value = L.mist;
    U.uAdv.value += L.wind * .95 * dt;
    U.uFront.value += L.wind * 1.25 * dt;
    if ((L.clear < .3 || P.rain > .1) && (this.nextFront -= dt) < 0) this.squall(cam, (.45 + Math.random() * .4) * L.gust);
    // time of day
    const x = L.time * 2, A = TIMES[x < 1 ? 0 : 1], B = TIMES[x < 1 ? 1 : 2], m = x < 1 ? x : x - 1;
    const mix = (p, q) => p.map((v, i) => Math.exp(Math.log(v) * (1 - m) + Math.log(q[i]) * m));
    let oi = 0; while (oi < OPEN.length - 2 && L.time > OPEN[oi + 1].t) oi++; const O0 = OPEN[oi], O1 = OPEN[oi + 1], om = Math.min(1, Math.max(0, (L.time - O0.t) / (O1.t - O0.t))), lp = k => typeof O0[k] === 'number' ? O0[k] + (O1[k] - O0[k]) * om : O0[k].map((v, i) => v + (O1[k][i] - v) * om);
    const EVENING = { zenith: lp('zenith'), horizon: lp('horizon'), lamp: lp('lamp'), exposure: lp('exposure'), sun: lp('sun') }, el = lp('el') * Math.PI / 180, az = lp('az');
    U.uSunSky.value.set(-Math.cos(el) * Math.cos(az), Math.sin(el), -Math.cos(el) * Math.sin(az)); U.uSun.value.copy(L.time < .5 ? U.uSunSky.value : U.uMoon.value); if (L.time < .5) U.uSun.value.setY(Math.max(U.uSun.value.y, .05)).normalize(); U.uSkyW.value.set(...lp('sky')); U.uWarm.value = lp('warm');
    const C = U.uClear.value, ev = (p, q) => p.map((v, i) => v + (q[i] - v) * C); this.exposure = (A.exposure + (B.exposure - A.exposure) * m) * (1 - C) + EVENING.exposure * C; this.lampK = (A.lamp + (B.lamp - A.lamp) * m) * (1 - C) + EVENING.lamp * C; this.sun = EVENING.sun; U.uKeyC.value.set(...EVENING.sun).multiplyScalar(C * C); U.uKeyD.value.copy(U.uSun.value);
    const q = this.time; this.flick = this.calmFlash ? 1 : .84 + .09 * Math.sin(q * 7.3) * Math.sin(q * 2.1) + .06 * Math.sin(q * 17.9 + 1) + .05 * Math.sin(q * 31 + 2);
    // lightning
    if (L.lightning > .02 && L.clear < .8 && (this.nextBolt -= dt * (.25 + L.lightning * 1.6)) < 0) { this.nextBolt = 5 + Math.random() * 15; this.strike(cam); }
    // a hit on the rod: the whole building burns white, stutters, and dies away
    if (this.surgeT < 9) { const t = this.surgeT += dt, n = this.tex(2, t * .9, .37), hold = this.calmFlash ? .25 * Math.min(1, t) : .74 + .5 * (n - .3); this.surge = Math.min(1, t / .05) * hold * (t < 1.5 ? 1 : Math.exp(-(t - 1.5) * 1.75) * (.75 + .5 * n)); if (t > 6 || this.surge < .0015 && t > 1.5) { this.surge = 0; this.surgeT = 99; } }
    U.uSurge.value = this.surge; U.uSgC.value.set(.84, .92, 1).multiplyScalar(this.surge * SURGE.power);
    let f = 0;
    this.pulses = this.pulses.filter(q => { q[0] -= dt; if (q[0] <= 0) f = Math.max(f, q[1]); return q[0] > 0; });
    this.flash = Math.max(this.flash * Math.exp(-dt * 11), f);
    const F = this.calmFlash ? 0 : this.flash; U.uFlash.value = F; this.flashShape = this.flash / (this.peak || 1); U.uBoltG.value.set(.62, .72, 1).multiplyScalar(F * (.10 + .5 * (1 - L.time)));
    const day = 1 - L.time, fl = F * (.015 + .4 * day * day);
    const hz = ev(mix(A.horizon, B.horizon), EVENING.horizon), zn = ev(mix(A.zenith, B.zenith), EVENING.zenith);
    U.uHor.value.fromArray(hz);
    U.uAmb.value.set(hz[0] + fl * .8, hz[1] + fl * .9, hz[2] + fl * 1.1);
    U.uZen.value.set(zn[0] + fl * .7, zn[1] + fl * .8, zn[2] + fl);
    this.lampBase.forEach((c, i) => U.uLampC.value[i].fromArray(c).multiplyScalar(this.lampK * this.flick));
  }
}
