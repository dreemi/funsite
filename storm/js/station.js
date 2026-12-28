// The observation station: a three-storey brick tower with a glass weather room, a stair you can climb,
// a gallery outside, a low office wing with a porch, and instruments that read the live storm.
import * as THREE from 'three';
import { GUST_GLSL, SHELTER_GLSL, LIGHT_GLSL, DEPTH_GLSL, TOWER as T, WING, PORCH } from './weather.js';

const PI = Math.PI, K = Math.tan(PI / 8), COS = Math.cos(PI / 8), V = (x, y, z) => new THREE.Vector3(x, y, z);
export const STAIR = { a0: .55, sweep: 3.9, r0: 2.05, r1: 3.25, hole: 1.35 };
const DOOR = .62, mod = a => ((a % (2 * PI)) + 2 * PI) % (2 * PI);

// ---- where you can stand. Returns a floor height, or null if something is in the way.
const DESK = [-1.15, -7.25, 1.15, -6.05];
export function floorAt(x, z, y) {
  const dx = x - T.x, dz = z - T.z, r = Math.hypot(dx, dz), a = mod(Math.atan2(dx, dz)), S = STAIR, pick = [];
  if (r < 3.3) {
    const on = r > S.r0 - .1 && a >= S.a0 && a <= S.a0 + S.sweep, hs = T.deck * (a - S.a0) / S.sweep;
    if (y < 3) { if (x > DESK[0] - .25 && x < DESK[2] + .25 && z > DESK[1] - .25 && z < DESK[3] + .25) return null; }
    pick.push(.04); if (on) pick.push(hs); if (!(on && a > S.a0 + S.sweep - S.hole)) pick.push(T.deck);
    const h = Math.max(...pick.filter(v => v <= y + .45), -1); if (h < 0 || h < y - .6) return null;
    if (on && hs > h + .45 && hs < h + 1.9) return null;                                   // too low to duck under
    if (h > 6.5 && r > 2.72 && !(a > 1.35 && a < 1.8) && (a < 1.2 || a > 5.05)) return null;   // consoles
    return h;
  }
  if (y > 6.4) {
    if (r < 4.55) return Math.abs(dz) < .42 && dx > 0 ? T.deck : (r < 3.45 && a > 1.2 && a < 5.05 ? T.deck : null);
    return r < 5.2 ? T.deck : null;
  }
  if (r < 4.25) return Math.abs(dx) < .36 && dz > 0 ? .04 : null;
  return 0;
}
export const indoors = (x, y, z) => Math.hypot(x - T.x, z - T.z) < 4 && y < T.roofY;

export function buildStation(W, tex, glb, kit) {
  const { put, std, lit, canvasTex, FONT, B, RB, C, plane, solid, scene, updates, model } = kit;
  // indoor surfaces see far less sky, so their ambient light is cut
  const inner = m => { const old = m.onBeforeCompile; m.onBeforeCompile = (s, r) => { old?.call(m, s, r); s.fragmentShader = s.fragmentShader.replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nreflectedLight.indirectDiffuse*=.22; reflectedLight.indirectSpecular*=.25;'); }; m.customProgramCacheKey = () => 'inner'; return m; };
  const brick = std('#c9a596', .72, 0, { map: tex.brick_c, normalMap: tex.brick_n }), stone = std('#a9a493', .62), green = std('#38584d', .42, .35), greenD = std('#24382f', .4, .3), cream = std('#c8c1a8', .5), steel = std('#6d7476', .35, .7), dark = std('#17191a', .45), white = std('#c4c6c1', .4), wood = std('#4a3322', .6);
  const iPl = inner(std('#b4b5a4', .75)), iWood = inner(std('#5d4632', .42)), iSteel = inner(std('#5c6462', .4, .6)), iDark = inner(std('#1a1d1e', .5)), iGreen = inner(std('#48645a', .5)), iCeil = inner(std('#d6d0b8', .7)), brass = inner(std('#a07b35', .3, .9));
  const M4 = (...a) => new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(a[3] || 0, a[4] || 0, a[5] || 0, 'YXZ')).setPosition(a[0], a[1], a[2]);
  // put something on face f of the octagon: u along it, y up, ap out from the centre
  const face = (geo, mat, f, u, y, ap, rx = 0, ry = 0, rz = 0) => { geo = geo.index ? geo.toNonIndexed() : geo; geo.applyMatrix4(M4(u, y, ap, rx, ry, rz)); put(geo, mat, T.x, 0, T.z, f * PI / 4); };
  const beam = (p, q, w, mat, d = w) => { const g = B(w, p.distanceTo(q), d); g.applyMatrix4(new THREE.Matrix4().makeRotationFromQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), q.clone().sub(p).normalize())).setPosition(p.clone().add(q).multiplyScalar(.5))); put(g, mat); };
  const flat = g => { g = g.index ? g.toNonIndexed() : g; g.computeVertexNormals(); return g; };
  const two = new Map(), both = m => { if (!two.has(m)) { const c = m.clone(); c.side = THREE.DoubleSide; c.onBeforeCompile = m.onBeforeCompile; c.customProgramCacheKey = m.customProgramCacheKey; two.set(m, c); } return two.get(m); };
  const lathe = (pts, mat, n = 8) => put(flat(new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(n === 8 ? r / COS : r, y)), n, n === 8 ? PI / 8 : 0)), both(mat), T.x, 0, T.z);
  const pol = (a, r, y) => V(T.x + r * Math.sin(a), y, T.z + r * Math.cos(a));
  const oct = (s, ap) => { for (let i = 0; i < 8; i++) { const a = PI / 8 + i * PI / 4, r = ap / COS; s[i ? 'lineTo' : 'moveTo'](r * Math.sin(a), -r * Math.cos(a)); } s.closePath(); return s; };
  const slab = (shape, h, y, mat) => put(new THREE.ExtrudeGeometry(shape, { depth: h, bevelEnabled: false }).rotateX(-PI / 2), mat, T.x, y, T.z);
  const ring = (o, i, h, y, mat) => { const s = oct(new THREE.Shape(), o); s.holes.push(oct(new THREE.Path(), i)); slab(s, h, y, mat); };
  const glassPanes = [];                                                                // [4 corners], for the pane and the water on it
  const pane = (a, b, c, d) => glassPanes.push([a, b, c, d]);

  // ---- tower walls, with real openings
  const wall = (f, holes) => {
    for (const [ap, dp, mat, k] of [[T.r, .28, brick, 1.7], [T.r - .285, .03, iPl, 1]]) {
      const w = ap * K, s = new THREE.Shape([[-w, 0], [w, 0], [w, 6.75], [-w, 6.75]].map(p => new THREE.Vector2(...p)));
      for (const [u, y, ww, hh] of holes) s.holes.push(new THREE.Path([[u - ww / 2, y], [u - ww / 2, y + hh], [u + ww / 2, y + hh], [u + ww / 2, y]].map(p => new THREE.Vector2(...p))));
      const g = new THREE.ExtrudeGeometry(s, { depth: dp, bevelEnabled: false }), uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) + f * 3.23) / k, uv.getY(i) / k);
      face(g, mat, f, 0, 0, ap - dp);
    }
    for (const [u, y, w, h, door] of holes) {
      if (!door) { face(B(w + .2, .10, .16), stone, f, u, y - .05, T.r + .02); face(B(w + .24, .16, .1), stone, f, u, y + h + .08, T.r + .005);
        const n = V(Math.sin(f * PI / 4), 0, Math.cos(f * PI / 4)), t = V(Math.cos(f * PI / 4), 0, -Math.sin(f * PI / 4)), q = (uu, yy) => V(T.x, yy, T.z).addScaledVector(n, T.r - .15).addScaledVector(t, uu); pane(q(u - w / 2, y), q(u + w / 2, y), q(u + w / 2, y + h), q(u - w / 2, y + h));
        for (const x of [-w / 2, 0, w / 2]) face(B(.045, h, .06), greenD, f, u + x, y + h / 2, T.r - .15); for (let i = 0; i <= 3; i++) face(B(w, .04, .06), greenD, f, u, y + h * i / 3, T.r - .15); }
      else { for (const x of [-w / 2 - .06, w / 2 + .06]) face(B(.14, h + .1, .36), stone, f, u + x, (h + .1) / 2, T.r - .1); face(B(w + .26, .2, .36), stone, f, u, h + .1, T.r - .1); }
    }
    if (f) face(B(2 * (T.r + .05) * K, .5, .12), stone, f, 0, .25, T.r + .01); else for (const s of [-1, 1]) face(B(.86, .5, .12), stone, f, s * 1.2, .25, T.r + .01);
  };
  wall(0, [[0, 0, DOOR * 2, 2.3, 1], [0, 3.95, 1.0, 1.7]]);
  for (const f of [1, 2, 3]) wall(f, [[0, 1.0, .85, 1.35], [0, 3.95, 1.0, 1.7]]); for (const f of [4, 5, 6, 7]) wall(f, [[0, 3.95, 1.0, 1.7]]);
  ring(T.r + .07, T.r - .02, .16, 3.42, stone); ring(T.r + .10, T.r - .02, .14, 5.86, stone);
  // the flared crown that carries the gallery
  lathe([[T.r - .01, 5.92], [T.r + .06, 6.05], [T.r + .24, 6.25], [T.r + .62, 6.48], [T.r + 1.15, 6.64], [T.deckR, 6.70], [T.deckR + .04, 6.72], [T.deckR + .04, 6.88], [T.deckR - .06, 6.90], [T.r - .1, 6.90]], stone);
  const plaque = canvasTex(256, 160, (g, w, h) => { g.fillStyle = '#9c9785'; g.fillRect(0, 0, w, h); g.strokeStyle = '#5f5b4e'; g.lineWidth = 5; g.strokeRect(8, 8, w - 16, h - 16); g.fillStyle = '#3f3c33'; g.textAlign = 'center'; g.font = FONT(30, 600); g.fillText('ESTABLISHED', w / 2, 56); g.font = FONT(74, 900); g.fillText('1948', w / 2, 126); });
  face(plane(.62, .39), std('#ffffff', .6, 0, { map: plaque }), 0, 1.15, 1.5, T.r + .012);
  // open door, folded back against the wall inside
  const dg = B(1.16, 2.24, .05); dg.translate(-.58, 1.14, 0); put(dg, green, T.x - DOOR + .03, 0, T.z + T.r - .3, 1.95);

  // ---- weather room: walls to desk height, then glass that leans out
  const S0 = 7.72, S1 = 10.12, at = (f, k, t) => { const ap = T.r + .6 * t, a = f * PI / 4, u = k * ap * K; return V(T.x + ap * Math.sin(a) + u * Math.cos(a), S0 + (S1 - S0) * t, T.z + ap * Math.cos(a) - u * Math.sin(a)); };
  for (let f = 0; f < 8; f++) {
    const door = f === 2, ks = [-1, -.36, .36, 1], w = 2 * T.r * K;
    for (const [c, len] of door ? [[-.68, .64], [.68, .64]] : [[0, 2]]) { face(B(w * len / 2, S0 - T.deck, .1), cream, f, c * T.r * K, (S0 + T.deck) / 2, T.r - .05); face(B(w * len / 2 * .97, S0 - T.deck, .05), iWood, f, c * T.r * K * .97, (S0 + T.deck) / 2, T.r - .13); face(B(w * len / 2, .07, .26), iWood, f, c * T.r * K * .98, S0, T.r - .1); }
    ks.forEach((k, i) => { beam(at(f, k, door && (i === 1 || i === 2) ? -.34 : 0), at(f, k, 1), i % 3 ? .05 : .11, greenD, .10); });
    beam(at(f, -1, 1), at(f, 1, 1), .12, greenD); if (!door) beam(at(f, -1, 0), at(f, 1, 0), .07, greenD); else { beam(at(f, -.36, .6), at(f, .36, .6), .07, greenD); beam(at(f, -1, 0), at(f, -.36, 0), .07, greenD); beam(at(f, .36, 0), at(f, 1, 0), .07, greenD); }
    for (let i = 0; i < 3; i++) { const lo = door && i === 1 ? .6 : 0; pane(at(f, ks[i], lo), at(f, ks[i + 1], lo), at(f, ks[i + 1], 1), at(f, ks[i], 1)); }
    // gallery rail
    for (let i = 0; i < 4; i++) { const u = (i / 4 * 2 - 1), a = f * PI / 4, ap = T.deckR - .1, p = V(T.x + ap * Math.sin(a) + u * ap * K * Math.cos(a), T.deck, T.z + ap * Math.cos(a) - u * ap * K * Math.sin(a)); beam(p, p.clone().setY(T.deck + 1.05), .035, greenD); }
    for (const h of [.35, .7, 1.05]) { const a = f * PI / 4, ap = T.deckR - .1, p = s => V(T.x + ap * Math.sin(a) + s * ap * K * Math.cos(a), T.deck + h, T.z + ap * Math.cos(a) - s * ap * K * Math.sin(a)); beam(p(-1), p(1), h > 1 ? .055 : .025, greenD); }
    // standing-seam roof ribs
    for (let i = -4; i <= 4; i++) { const u = i * .55, a = f * PI / 4, e = T.roofR + .02, tp = Math.max(1.35, Math.abs(u) / K + .02); if (tp > e - .2) continue; const p = ap => V(T.x + ap * Math.sin(a) + u * Math.cos(a), 10.56 + (e - ap) / (e - 1.3) * 1.35, T.z + ap * Math.cos(a) - u * Math.sin(a)); beam(p(e), p(tp), .035, green, .05); }
  }
  lathe([[4.42, 10.14], [T.roofR - .02, 10.26]], cream); lathe([[T.roofR - .06, 10.24], [T.roofR + .04, 10.24], [T.roofR + .04, 10.52]], greenD); lathe([[T.roofR + .02, 10.52], [1.3, 11.88], [1.3, 12.02], [.02, 12.06]], green);
  lathe([[4.46, 10.13], [.02, 10.17]], iCeil);
  // deck with the stairwell cut out of it
  const S = STAIR, aE = S.a0 + S.sweep, dk = oct(new THREE.Shape(), T.r - .05), hole = new THREE.Path(), hp = (a, r) => [r * Math.sin(a), -r * Math.cos(a)];
  for (let i = 0; i <= 12; i++) hole[i ? 'lineTo' : 'moveTo'](...hp(aE - S.hole + S.hole * i / 12, S.r1 + .05)); for (let i = 12; i >= 0; i--) hole.lineTo(...hp(aE - S.hole + S.hole * i / 12, S.r0 - .02)); hole.closePath(); dk.holes.push(hole);
  const checks = (a, b) => { const t = canvasTex(128, 128, g => { g.fillStyle = a; g.fillRect(0, 0, 128, 128); g.fillStyle = b; g.fillRect(0, 0, 64, 64); g.fillRect(64, 64, 64, 64); g.fillStyle = 'rgba(0,0,0,.06)'; for (let i = 0; i < 160; i++) g.fillRect(Math.random() * 128, Math.random() * 128, 6, 1); }); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(1.1, 1.1); return t; };
  slab(dk, .16, T.deck - .16, inner(std('#ffffff', .35, 0, { map: checks('#6a6a58', '#4c5a50') })));
  slab(oct(new THREE.Shape(), T.r - .27), .04, 0, inner(std('#ffffff', .3, 0, { map: checks('#7d3a2c', '#8f8a76') })));
  put(B(1.6, .06, .9), stone, T.x, .02, T.z + T.r + .2);

  // ---- stair
  const n = 38, rise = T.deck / n, da = S.sweep / n, rm = (S.r0 + S.r1) / 2;
  for (let i = 0; i < n; i++) { const a = S.a0 + (i + .5) * da, p = pol(a, rm, (i + 1) * rise - .025); put(B(.32, .045, 1.16), iWood, p.x, p.y, p.z, a); if (i % 2 === 0) { const q = pol(a, S.r0 + .03, (i + 1) * rise); beam(q, q.clone().setY(q.y + .95), .022, iSteel); } }
  const helix = (r, dy, a1 = aE) => new THREE.CatmullRomCurve3(Array.from({ length: 40 }, (_, i) => { const t = i / 39; return pol(S.a0 + (a1 - S.a0) * t, r, T.deck * t * (a1 - S.a0) / S.sweep + dy); }));
  put(new THREE.TubeGeometry(helix(S.r0 + .03, 1.06), 120, .026, 8), iWood); for (const r of [S.r0 + .02, S.r1 - .02]) put(new THREE.TubeGeometry(helix(r, .02), 120, .05, 6), iSteel);
  for (let i = 0; i <= 7; i++) { const p = pol(aE - S.hole * i / 7, S.r0 - .06, T.deck); beam(p, p.clone().setY(T.deck + 1), .025, iSteel); if (i) { const q = pol(aE - S.hole * (i - 1) / 7, S.r0 - .06, T.deck + 1); beam(p.clone().setY(T.deck + 1), q, .045, iWood); beam(p.clone().setY(T.deck + .5), q.clone().setY(T.deck + .5), .02, iSteel); } }
  { const p = pol(aE - S.hole - .02, S.r0 - .06, T.deck + 1), q = pol(aE - S.hole - .02, S.r1 + .05, T.deck + 1); beam(p, q, .045, iWood); beam(q, q.clone().setY(T.deck), .03, iSteel); beam(p.clone().setY(T.deck + .5), q.clone().setY(T.deck + .5), .02, iSteel); }

  // ---- lamps inside
  const bulb = lit('#ffd9a0', 6); put(new THREE.CylinderGeometry(.05, .26, .22, 24, 1, true), inner(std('#b9b8a8', .4, .1, { side: THREE.DoubleSide })), T.x, 3.45, T.z); put(new THREE.SphereGeometry(.06, 14, 10), bulb, T.x, 3.38, T.z); put(C(.008, .008, 3.3, 6), iDark, T.x, 5.15, T.z);
  put(C(.34, .30, .09, 32), lit('#ffd9a0', 2.6), T.x, 10.09, T.z); put(C(.38, .38, .04, 32), brass, T.x, 10.15, T.z);

  // ---- ground-floor room
  const prop = (nm, x, y, z, ry, s = 1) => { const o = model(nm, x, z, ry, s); o.position.y = y; o.traverse(m => { if (m.isMesh) { m.material = inner(m.material.clone()); } }); return o; };
  prop('metal_office_desk', T.x, .04, T.z - .65, PI); prop('vintage_radio_transceiver', T.x - .35, .83, T.z - .72, .2); prop('desk_lamp_arm_01', T.x + .7, .83, T.z - .8, 2.4);
  const map = canvasTex(1024, 700, (g, w, h) => {                                        // a hand-drawn surface analysis
    g.fillStyle = '#d9d0b2'; g.fillRect(0, 0, w, h); g.strokeStyle = 'rgba(70,60,40,.35)'; g.lineWidth = 1.5; for (let i = 1; i < 8; i++) { g.beginPath(); g.moveTo(i * w / 8, 0); g.lineTo(i * w / 8 + 20, h); g.stroke(); g.beginPath(); g.moveTo(0, i * h / 7); g.lineTo(w, i * h / 7 - 16); g.stroke(); }
    g.strokeStyle = '#3c4b57'; g.lineWidth = 2.5; for (let i = 0; i < 9; i++) { g.beginPath(); for (let t = 0; t <= 6.3; t += .1) { const r = 48 + i * 44 + 14 * Math.sin(t * 3 + i); g.lineTo(330 + r * 1.35 * Math.cos(t), 330 + r * .85 * Math.sin(t)); } g.closePath(); g.stroke(); }
    const front = (col, P, tri) => { g.strokeStyle = g.fillStyle = col; g.lineWidth = 6; g.beginPath(); g.moveTo(330, 330); g.quadraticCurveTo(...P); g.stroke(); for (let t = .15; t < 1; t += .13) { const q = 1 - t, x = q * q * 330 + 2 * q * t * P[0] + t * t * P[2], y = q * q * 330 + 2 * q * t * P[1] + t * t * P[3]; g.beginPath(); if (tri) { g.moveTo(x - 4, y - 16); g.lineTo(x + 24, y + 4); g.lineTo(x - 4, y + 16); } else g.arc(x, y - 4, 13, PI, 0); g.fill(); } };
    front('#2b4d8c', [470, 520, 400, 690], true); front('#a5342a', [620, 330, 900, 430], false); g.font = FONT(90, 900); g.fillStyle = '#a5342a'; g.fillText('L', 300, 360); g.fillStyle = '#2b4d8c'; g.fillText('H', 860, 150); g.font = FONT(26, 600); g.fillStyle = '#3b352a'; g.fillText('SURFACE ANALYSIS  18:00', 30, 44); g.fillText('988', 300, 400); g.fillText('1024', 850, 186);
  });
  face(plane(2.1, 1.44), inner(std('#ffffff', .7, 0, { map })), 6, 0, 1.75, T.r - .325, 0, PI); face(B(2.2, 1.54, .03), iWood, 6, 0, 1.75, T.r - .30);
  { const a = 7 * PI / 4, ap = T.r - .33, o = prop('vintage_telephone_wall_clock', T.x + ap * Math.sin(a), 1.35, T.z + ap * Math.cos(a), a + PI); o.scale.setScalar(1); }

  // ---- weather room: consoles under the front windows
  const apD = T.r - .47;
  for (const f of [0, 1, 7]) { face(B(2 * apD * K * .93, .05, .66), iWood, f, 0, S0 - .02, apD); face(B(2 * (apD - .2) * K * .9, .72, .04), iGreen, f, 0, 7.30, apD - .14); }
  // radar scope: it draws the real gust field around you, so you can see a squall coming
  face(RB(.74, .52, .46, .05), iGreen, 7, -.32, S0 + .20, apD + .06, .42); face(new THREE.TorusGeometry(.212, .022, 10, 40), brass, 7, -.32, S0 + .28, apD - .172, -.42, PI);
  const a7 = 7 * PI / 4, scope = new THREE.Mesh(new THREE.CircleGeometry(.21, 48), new THREE.ShaderMaterial({ uniforms: { ...W.U, uA: { value: new THREE.Vector2(Math.sin(a7), Math.cos(a7)) } }, vertexShader: 'varying vec2 vP; void main(){ vP=position.xy/.21; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: `precision highp float; varying vec2 vP; uniform vec2 uA; ${GUST_GLSL}
void main(){ float r=length(vP); vec2 p=vec2(${T.x.toFixed(1)},${T.z.toFixed(1)})+(vec2(-uA.y,uA.x)*vP.x+uA*vP.y)*160.; float g=rainAt(vec3(p.x,0.,p.y),gustAt(p)); float n=texture2D(tNoise,p/31.).b; g+= (n-.5)*.16;
 vec3 c=mix(vec3(.01,.09,.04),vec3(.05,.62,.16),smoothstep(.50,.78,g)); c=mix(c,vec3(.85,.72,.08),smoothstep(.90,1.05,g)); c=mix(c,vec3(.95,.16,.06),smoothstep(1.18,1.32,g));
 float a=atan(vP.x,vP.y)/6.28318, s=fract(uTime/4.-a); c*=.35+.85*exp(-s*2.2); c+=vec3(.2,.9,.4)*smoothstep(.992,1.,1.-s)*.6;
 for(int i=1;i<4;i++) c+=vec3(.03,.22,.09)*smoothstep(.012,.0,abs(r-float(i)*.333)); c+=vec3(.03,.2,.08)*(smoothstep(.008,0.,abs(vP.x))+smoothstep(.008,0.,abs(vP.y))); c+=smoothstep(.03,.015,r);
 gl_FragColor=vec4(c*.62*(1.-r*r*.3),1.); }` }));
  scope.applyMatrix4(new THREE.Matrix4().makeRotationY(a7).setPosition(T.x, 0, T.z).multiply(M4(-.32, S0 + .28, apD - .176, -.42, PI))); scene.add(scope);
  // wind dial
  const dial = canvasTex(256, 256, (g, w) => { g.fillStyle = '#e9e2c8'; g.beginPath(); g.arc(128, 128, 126, 0, 7); g.fill(); g.fillStyle = g.strokeStyle = '#1c1a16'; g.textAlign = 'center'; g.textBaseline = 'middle'; for (let i = 0; i <= 16; i++) { const a = -2.36 + i / 16 * 4.71, s = Math.sin(a), c = -Math.cos(a), r = i % 2 ? 108 : 100; g.lineWidth = i % 2 ? 2 : 4; g.beginPath(); g.moveTo(128 + s * r, 128 + c * r); g.lineTo(128 + s * 118, 128 + c * 118); g.stroke(); if (i % 2 === 0) { g.font = FONT(24, 800); g.fillText(i * 5, 128 + s * 80, 128 + c * 80); } } g.font = FONT(20, 700); g.fillText('WIND MPH', 128, 182); });
  face(RB(.44, .44, .26, .04), iGreen, 0, .62, S0 + .2, apD + .12, .30); face(new THREE.TorusGeometry(.172, .016, 10, 36), brass, 0, .62, S0 + .24, apD - .015, -.30, PI);
  const dm = new THREE.Group(); dm.applyMatrix4(new THREE.Matrix4().makeTranslation(T.x, 0, T.z).multiply(M4(.62, S0 + .24, apD - .018, -.30, PI))); dm.add(new THREE.Mesh(new THREE.CircleGeometry(.17, 40), new THREE.MeshStandardMaterial({ map: dial, emissiveMap: dial, emissive: '#6b5a38', roughness: .5 })));
  const needle = new THREE.Mesh(new THREE.BoxGeometry(.007, .15, .003).translate(0, .055, .008), new THREE.MeshBasicMaterial({ color: '#7a1408' })); dm.add(needle); scene.add(dm); let nd = 0;
  updates.push(dt => { const mph = W.speed(W.gustAt(T.x, T.z)) * 2.237; nd += (mph - nd) * Math.min(1, dt * 3); needle.rotation.z = 2.36 - Math.min(82, nd) / 80 * 4.71; });
  prop('binoculars', T.x - .55, S0 + .06, T.z + apD, .5); prop('desk_lamp_arm_01', T.x + 2.55, S0 + .1, T.z + 2.0, 3.4); prop('metal_stool_01', T.x - 1.15, T.deck, T.z + 1.1, 0, .82); prop('metal_stool_01', T.x + .75, T.deck, T.z + 1.5, 1, .82);

  // ---- office wing and porch
  const { x0, x1, z0, z1, h } = WING, wx = (x0 + x1) / 2, wz = (z0 + z1) / 2, ww = x1 - x0, wd = z1 - z0;
  const wg = B(ww, h, wd), wu = wg.attributes.uv, wp = wg.attributes.position, wn = wg.attributes.normal; for (let i = 0; i < wu.count; i++) wu.setXY(i, (Math.abs(wn.getX(i)) > .5 ? wp.getZ(i) : wp.getX(i)) / 1.7, (wp.getY(i) + h / 2) / 1.7); put(wg, brick, wx, h / 2, wz);
  put(B(ww + .12, .5, wd + .12), stone, wx, .25, wz); solid(x0 - .1, z0 - .1, x1 + .3, z1 + .1);
  const rv = [[x0 - .6, 3.06, z1 + .5], [x1 - .08, 3.06, z1 + .5], [x1 - .08, 3.06, z0 - .6], [x0 - .6, 3.06, z0 - .6], [x0 + 2.9, 5.0, wz], [x1 - .08, 5.0, wz]].map(p => V(...p));
  const rg = new THREE.BufferGeometry().setFromPoints([0, 1, 5, 0, 5, 4, 2, 3, 4, 2, 4, 5, 3, 0, 4, 0, 3, 2, 0, 2, 1].map(i => rv[i])); rg.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(42), 2)); rg.computeVertexNormals(); put(rg, green);
  for (let x = x0 - .3; x < x1 - .1; x += .55) { const t = Math.min(1, (x - x0 + .6) / 3.5); for (const [e, s] of [[z1 + .5, 1], [z0 - .6, -1]]) beam(V(x, 3.08, e), V(x, 3.08 + 1.94 * t, e + (wz - e) * t), .03, green, .05); }
  const blinds = canvasTex(256, 256, (g, w, H) => { const q = g.createLinearGradient(0, 0, 0, H); q.addColorStop(0, '#ffd28c'); q.addColorStop(1, '#a8733a'); g.fillStyle = q; g.fillRect(0, 0, w, H); for (let y = 0; y < H; y += 12) { g.fillStyle = 'rgba(40,22,8,.62)'; g.fillRect(0, y, w, 4); } g.fillStyle = 'rgba(30,18,8,.55)'; g.fillRect(168, 120, 46, 136); g.beginPath(); g.arc(191, 108, 24, 0, 7); g.fill(); });
  const bl = lit('#ffffff', .85, { map: blinds });
  for (const x of [-11.8, -9.0, -6.2]) { put(plane(1.5, 1.35), bl, x, 1.65, z1 + .012); for (const u of [-.75, 0, .75]) put(B(.06, 1.42, .08), greenD, x + u, 1.65, z1 + .03); for (const v of [.96, 1.65, 2.34]) put(B(1.56, .05, .08), greenD, x, v, z1 + .03); put(B(1.8, .1, .2), stone, x, .9, z1 + .06); }
  for (const z of [z0 + 1.8, z1 - 1.8]) { put(plane(1.2, 1.35), bl, x0 - .012, 1.65, z, -PI / 2); for (const v of [.96, 1.65, 2.34]) put(B(.08, .05, 1.26), greenD, x0 - .03, v, z); for (const u of [-.6, 0, .6]) put(B(.08, 1.4, .06), greenD, x0 - .03, 1.65, z + u); }
  put(B(.55, 1.9, .55), brick, x0 + 1.6, 5.0, wz - 1.2); put(B(.7, .14, .7), stone, x0 + 1.6, 6.0, wz - 1.2);
  const P = PORCH, px = (P.x0 + P.x1) / 2, pz0 = z1; const deck = (h2, m, y) => { for (const [a, b, c] of [[P.x0, -2.55, pz0], [-2.55, P.x1, T.z + T.r - .04]]) put(B(b - a, h2, P.z1 - c), m, (a + b) / 2, y, (P.z1 + c) / 2); }; deck(.07, cream, P.h + .03); put(B(P.x1 - P.x0 + .1, .26, .08), greenD, px, P.h + .1, P.z1); for (const [x, c] of [[P.x0, pz0], [P.x1, T.z + T.r - .7]]) put(B(.08, .26, P.z1 - c), greenD, x, P.h + .1, (P.z1 + c) / 2); deck(.05, green, P.h + .16);
  deck(.06, stone, 0);
  for (const x of [P.x0 + .35, -10.4, -7.0, -3.4, P.x1 - .25]) { put(C(.06, .06, P.h, 14), cream, x, P.h / 2, P.z1 - .28); put(C(.10, .11, .2, 14), stone, x, .1, P.z1 - .28); solid(x - .1, P.z1 - .38, x + .1, P.z1 - .18); }
  const board = canvasTex(1024, 96, (g, w, H) => { g.fillStyle = '#22352d'; g.fillRect(0, 0, w, H); g.fillStyle = '#e8dfc2'; g.font = FONT(66, 800); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('PRAIRIE WEATHER STATION', w / 2, H / 2 + 5, w - 50); });
  put(plane(6.2, .58), std('#ffffff', .5, 0, { map: board, emissiveMap: board, emissive: '#8a7c60' }), -6.4, P.h + .44, P.z1 + .07); put(B(6.3, .66, .06), greenD, -6.4, P.h + .44, P.z1 + .03);
  const pl = lit('#ffd9a0', 8); for (const x of [0, -8.6]) { put(C(.13, .16, .07, 20), dark, x, P.h - .03, -1.2); put(new THREE.SphereGeometry(.10, 16, 10), pl, x, P.h - .08, -1.2); }
  model('painted_wooden_bench', -4.7, -2.55, 0, 1.15); solid(-5.4, -2.95, -4.0, -2.2); model('metal_trash_can', -10.2, -2.5, .5); solid(-10.9, -2.95, -9.6, -2.1);
  const chair = model('plastic_monobloc_chair_01', -7.5, -1.9, .25); updates.push(() => { const g = W.gustAt(-7.5, -2); chair.rotation.z = Math.max(0, g - .75) * .06 * Math.sin(W.time * 17); });

  // small floods tucked under the gallery wash the brick
  for (const f of [0, 1, 7]) { face(C(.07, .10, .16, 14), dark, f, 0, 6.42, T.r + .85); face(C(.075, .075, .02, 14), lit('#ffe2b4', 9), f, 0, 6.335, T.r + .85); }

  // ---- on the roof: beacon, radome, whip aerials
  put(C(.32, .42, .35, 20), steel, T.x, 12.2, T.z); put(C(.26, .26, .42, 20), lit('#eaf4ff', 3.2), T.x, 12.58, T.z); put(C(.12, .30, .12, 20), dark, T.x, 12.85, T.z);
  put(C(.5, .56, .3, 20), steel, T.x + 1.9, 11.62, T.z - 1.7); put(new THREE.SphereGeometry(.82, 28, 18), white, T.x + 1.9, 12.4, T.z - 1.7);
  for (const [x, z, l] of [[-2.6, -1.4, 2.6], [2.7, 1.9, 1.9], [-.8, -3.1, 3.1]]) put(C(.008, .018, l, 6), steel, T.x + x, 11 + l / 2, T.z + z);

  // ---- glass, and the rain running down it
  const verts = [], uvs = []; let run = 0;
  for (const [a, b, c, d] of glassPanes) { const w = a.distanceTo(b), h2 = a.distanceTo(d), w2 = d.distanceTo(c), o = (w2 - w) / 2; for (const [p, u, v] of [[a, 0, 0], [b, w, 0], [c, w + o, h2], [a, 0, 0], [c, w + o, h2], [d, -o, h2]]) { verts.push(p); uvs.push(run + u, v); } run += 3.7; }
  const gg = new THREE.BufferGeometry().setFromPoints(verts); gg.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(uvs), 2)); gg.computeVertexNormals();
  const glass = new THREE.Mesh(gg, new THREE.MeshPhysicalMaterial({ color: '#0a0f0e', roughness: .06, transparent: true, opacity: .13, side: THREE.DoubleSide, depthWrite: false })); glass.renderOrder = 3; scene.add(glass);
  const water = new THREE.Mesh(gg, new THREE.ShaderMaterial({ uniforms: W.U, transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    vertexShader: `varying vec2 vU; varying vec3 vW; varying float vZ,vN; ${GUST_GLSL} void main(){ vU=uv; vW=position; vN=dot(normalize(normal.xz),-uDir)*sign(dot(normal.xz,position.xz-vec2(${T.x.toFixed(1)},${T.z.toFixed(1)}))); vec4 m=viewMatrix*vec4(position,1.); vZ=-m.z; gl_Position=projectionMatrix*m; }`,
    fragmentShader: `precision highp float; varying vec2 vU; varying vec3 vW; varying float vZ,vN; ${GUST_GLSL}${LIGHT_GLSL}${DEPTH_GLSL}
vec3 h3(vec2 p){ vec3 a=fract(p.xyx*vec3(.1031,.1030,.0973)); a+=dot(a,a.yzx+33.33); return fract((a.xxy+a.yzz)*a.zyx); }
void bead(vec2 d,float r,inout vec2 n,inout float a){ float l=length(d)/r; float k=smoothstep(1.,.75,l); n=mix(n,d/r,k); a=max(a,k); }
void main(){ if(sceneDist(gl_FragCoord.xy/uRes)<vZ-.05||vZ>14.) discard; float wet=uRain*clamp(.45+.75*vN,.12,1.); vec2 n=vec2(0.); float a=0.;
  for(int k=0;k<2;k++){ float s=k==0?.034:.019; vec2 g=vU/s, i=floor(g); vec3 h=h3(i+float(k)*57.); float life=fract(h.z+uTime*(.05+.09*h.x)); if(h.y<wet*.75) bead((fract(g)-.18-.64*h.xz)*s,s*(.06+.13*h.x*h.x*1.4)*smoothstep(0.,.1,life)*smoothstep(1.,.8,life),n,a); }
  for(int k=0;k<2;k++){ float cw=k==0?.085:.055, c=floor(vU.x/cw); vec3 h=h3(vec2(c,float(k)*31.+3.)); float sp=.16+.35*h.x, L=.9+.9*h.y, y=vU.y+uTime*sp+.05*sin(uTime*1.7+h.z*9.)+h.z*7., ci=floor(y/L), fy=y-ci*L; vec3 q=h3(vec2(c,ci)); if(q.x>wet*.9) continue;
    float x=(fract(vU.x/cw)-.5)*cw-(q.y-.5)*cw*.5-.006*sin(vU.y*23.+q.z*9.)-.004*sin(vU.y*51.); float r=.0055+.005*q.z; bead(vec2(x,(fy-.05)*.72),r,n,a);
    float tr=smoothstep(.05,.09,fy)*smoothstep(.05+.5*q.y+.15,.08,fy); float t=smoothstep(r*.55,r*.2,abs(x))*tr; n=mix(n,vec2(x/r,.25),t*.7); a=max(a,t*.55); }
  if(a<.02) discard; float near=smoothstep(8.,2.2,vZ); vec3 sky=mix(uAmb,uZen,.2), c=mix(sky*1.25,sky*.16,smoothstep(-.75,.55,n.y)); c+=sky*1.6*smoothstep(.35,.0,length(n-vec2(-.3,-.45)));
  a*=near*.85; gl_FragColor=vec4(c*a,a); }` })); water.frustumCulled = false; water.renderOrder = 50;
  return { water };
}
