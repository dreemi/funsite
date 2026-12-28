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
  if (y < 3 && r > 3.2 && x > -13.75 && x < -2.45 && z > -9.75 && z < -2.65) {            // the office wing
    if (Math.abs(z + 6) < .36 && x > -4.7) return .04;                                     // through from the tower
    if (Math.abs(x + 4.9) < .30 && z > -3.7) return .04;                                   // porch door
    return x > -12.85 && z > -8.85 && z < -3.55 && r > 4.2 ? .04 : null;
  }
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
export const indoors = (x, y, z) => (Math.hypot(x - T.x, z - T.z) < 4 && y < T.roofY) || (x > WING.x0 && x < -2.6 && z > WING.z0 && z < WING.z1 && y < WING.h);

export function buildStation(W, tex, glb, kit) {
  const { put, std, lit, canvasTex, FONT, B, RB, C, plane, solid, scene, updates, model } = kit;
  // indoor surfaces see far less sky, so their ambient light is cut
  const inner = m => { const old = m.onBeforeCompile; m.onBeforeCompile = (s, r) => { old?.call(m, s, r); s.fragmentShader = s.fragmentShader.replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nreflectedLight.indirectDiffuse*=.62; reflectedLight.indirectSpecular*=.25;'); }; m.customProgramCacheKey = () => 'inner'; return m; };
  const brick = std('#c2aea4', .72, 0, { map: tex.brick_c, normalMap: tex.brick_n }), stone = std('#a9a493', .62), green = std('#38584d', .42, .35), greenD = std('#24382f', .4, .3), cream = std('#c8c1a8', .5), steel = std('#6d7476', .35, .7), dark = std('#17191a', .45), white = std('#c4c6c1', .4), wood = std('#4a3322', .6);
  // the brick and stone that end up inside the wing get indoor light too
  for (const m of [brick, stone]) { m.onBeforeCompile = s => { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWp;').replace('#include <project_vertex>', '#include <project_vertex>\nvWp=(modelMatrix*vec4(transformed,1.)).xyz;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vWp;').replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nif(vWp.x>-13.2&&vWp.x<-1.8&&vWp.z>-9.2&&vWp.z<-3.1&&vWp.y<3.05){ reflectedLight.indirectDiffuse*=.62; reflectedLight.indirectSpecular*=.25; }'); }; m.customProgramCacheKey = () => 'wing'; }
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
  const panel = (w, H, holes, off, place, q) => {
    for (const [d, dp, mat, k] of [[0, .28, brick, 1.7], [-.285, .03, iPl, 1]]) {
      const s = new THREE.Shape([[-w, 0], [w, 0], [w, H], [-w, H]].map(p => new THREE.Vector2(...p)));
      for (const [u, y, ww, hh] of holes) s.holes.push(new THREE.Path([[u - ww / 2, y], [u - ww / 2, y + hh], [u + ww / 2, y + hh], [u + ww / 2, y]].map(p => new THREE.Vector2(...p))));
      const g = new THREE.ExtrudeGeometry(s, { depth: dp, bevelEnabled: false }), uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) + off) / k, uv.getY(i) / k);
      place(g, mat, 0, 0, d - dp);
    }
    let x = -w; const base = (a, b) => { if (b - a > .05) place(B(b - a, .5, .12), stone, (a + b) / 2, .25, .01); };
    for (const [u, y, ww, h, door] of [...holes].sort((a, b) => a[0] - b[0])) {
      if (!door) { place(B(ww + .2, .10, .16), stone, u, y - .05, .02); place(B(ww + .24, .16, .1), stone, u, y + h + .08, .005);
        pane(q(u - ww / 2, y), q(u + ww / 2, y), q(u + ww / 2, y + h), q(u - ww / 2, y + h));
        for (const e of [-ww / 2, 0, ww / 2]) place(B(.045, h, .06), greenD, u + e, y + h / 2, -.15); for (let i = 0; i <= 3; i++) place(B(ww, .04, .06), greenD, u, y + h * i / 3, -.15); }
      else { for (const e of [-ww / 2 - .06, ww / 2 + .06]) place(B(.14, h + .1, .36), stone, u + e, (h + .1) / 2, -.1); place(B(ww + .26, .2, .36), stone, u, h + .1, -.1); base(x, u - ww / 2 - .1); x = u + ww / 2 + .1; }
    }
    base(x, w);
  };
  const wall = (f, holes) => { const a = f * PI / 4; panel(T.r * K, 6.75, holes, f * 3.23, (g, m, u, y, d) => face(g, m, f, u, y, T.r + d), (u, y) => V(T.x + Math.sin(a) * (T.r - .15) + Math.cos(a) * u, y, T.z + Math.cos(a) * (T.r - .15) - Math.sin(a) * u)); };
  const wingWall = (x, z, a, w, holes) => panel(w / 2, 2.98, holes, 0, (g, m, u, y, d) => { g = g.index ? g.toNonIndexed() : g; g.translate(u, y, d); put(g, m, x, 0, z, a); }, (u, y) => V(x - Math.sin(a) * .15 + Math.cos(a) * u, y, z - Math.cos(a) * .15 - Math.sin(a) * u));
  wall(0, [[0, 0, DOOR * 2, 2.3, 1], [0, 3.95, 1.0, 1.7]]);
  for (const f of [1, 2, 3]) wall(f, [[0, 1.0, .85, 1.35], [0, 3.95, 1.0, 1.7]]); for (const f of [4, 5, 7]) wall(f, [[0, 3.95, 1.0, 1.7]]); wall(6, [[0, 0, 1.0, 2.15, 1], [0, 3.95, 1.0, 1.7]]);
  ring(T.r + .07, T.r - .02, .16, 3.42, stone); ring(T.r + .10, T.r - .02, .14, 5.86, stone);
  // the flared crown that carries the gallery
  lathe([[T.r - .01, 5.92], [T.r + .06, 6.05], [T.r + .24, 6.25], [T.r + .62, 6.48], [T.r + 1.15, 6.64], [T.deckR, 6.70], [T.deckR + .04, 6.72], [T.deckR + .04, 6.88], [T.deckR - .06, 6.90], [T.r - .1, 6.90]], stone);
  const plaque = canvasTex(256, 160, (g, w, h) => { g.fillStyle = '#9c9785'; g.fillRect(0, 0, w, h); g.strokeStyle = '#5f5b4e'; g.lineWidth = 5; g.strokeRect(8, 8, w - 16, h - 16); g.fillStyle = '#3f3c33'; g.textAlign = 'center'; g.font = FONT(33, 800); g.fillText('PRAIRIE', w / 2, 50); g.fillText('WEATHER STATION', w / 2, 88, w - 34); g.font = FONT(26, 600); g.fillText('EST. 1948', w / 2, 128); });
  face(plane(.62, .39), std('#ffffff', .6, 0, { map: plaque }), 0, 1.15, 1.5, T.r + .012);
  // open door, folded back against the wall inside
  const dg = B(1.16, 2.24, .05); dg.translate(-.58, 1.14, 0); put(dg, green, T.x - DOOR + .03, 0, T.z + T.r - .3, -1.25);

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
  slab(dk, .16, T.deck - .16, inner(std('#ffffff', .62, 0, { map: checks('#6a6a58', '#4c5a50') })));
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
  const bulb = inner(std('#cfcab8', .25)); put(new THREE.CylinderGeometry(.05, .26, .22, 24, 1, true), inner(std('#b9b8a8', .4, .1, { side: THREE.DoubleSide })), T.x, 3.45, T.z); put(new THREE.SphereGeometry(.06, 14, 10), bulb, T.x, 3.38, T.z); put(C(.008, .008, 3.3, 6), iDark, T.x, 5.15, T.z);
  put(C(.34, .30, .09, 32), inner(std('#bdb8a6', .3)), T.x, 10.09, T.z); put(C(.38, .38, .04, 32), brass, T.x, 10.15, T.z);

  // ---- ground-floor room
  const props = [], prop = (nm, x, y, z, ry, s = 1) => { const o = model(nm, x, z, ry, s); o.position.y = y; props.push(o); o.traverse(m => { if (m.isMesh) { m.material = inner(m.material.clone()); if (nm !== 'Lantern_01') m.material.emissive?.set(0); if (nm === 'desk_lamp_arm_01' && m.material.emissiveMap) m.material.color.set('#77736a'); } }); return o; };
  prop('metal_office_desk', T.x, .04, T.z - .65, PI); prop('vintage_radio_transceiver', T.x - .35, .83, T.z - .72, .2); prop('desk_lamp_arm_01', T.x + .7, .83, T.z - .8, 2.4);
  const map = canvasTex(1024, 700, (g, w, h) => {                                        // a hand-drawn surface analysis
    g.fillStyle = '#d9d0b2'; g.fillRect(0, 0, w, h); g.strokeStyle = 'rgba(70,60,40,.35)'; g.lineWidth = 1.5; for (let i = 1; i < 8; i++) { g.beginPath(); g.moveTo(i * w / 8, 0); g.lineTo(i * w / 8 + 20, h); g.stroke(); g.beginPath(); g.moveTo(0, i * h / 7); g.lineTo(w, i * h / 7 - 16); g.stroke(); }
    g.strokeStyle = '#3c4b57'; g.lineWidth = 2.5; for (let i = 0; i < 9; i++) { g.beginPath(); for (let t = 0; t <= 6.3; t += .1) { const r = 48 + i * 44 + 14 * Math.sin(t * 3 + i); g.lineTo(330 + r * 1.35 * Math.cos(t), 330 + r * .85 * Math.sin(t)); } g.closePath(); g.stroke(); }
    const front = (col, P, tri) => { g.strokeStyle = g.fillStyle = col; g.lineWidth = 6; g.beginPath(); g.moveTo(330, 330); g.quadraticCurveTo(...P); g.stroke(); for (let t = .15; t < 1; t += .13) { const q = 1 - t, x = q * q * 330 + 2 * q * t * P[0] + t * t * P[2], y = q * q * 330 + 2 * q * t * P[1] + t * t * P[3]; g.beginPath(); if (tri) { g.moveTo(x - 4, y - 16); g.lineTo(x + 24, y + 4); g.lineTo(x - 4, y + 16); } else g.arc(x, y - 4, 13, PI, 0); g.fill(); } };
    front('#2b4d8c', [470, 520, 400, 690], true); front('#a5342a', [620, 330, 900, 430], false); g.font = FONT(90, 900); g.fillStyle = '#a5342a'; g.fillText('L', 300, 360); g.fillStyle = '#2b4d8c'; g.fillText('H', 860, 150); g.font = FONT(26, 600); g.fillStyle = '#3b352a'; g.fillText('SURFACE ANALYSIS  18:00', 30, 44); g.fillText('988', 300, 400); g.fillText('1024', 850, 186);
  });
  put(plane(2.1, 1.44), inner(std('#ffffff', .7, 0, { map })), -11.2, 1.7, WING.z0 + .335); put(B(2.2, 1.54, .03), iWood, -11.2, 1.7, WING.z0 + .315);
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
 gl_FragColor=vec4(c*.10*(1.-r*r*.3),1.); }` }));
  scope.applyMatrix4(new THREE.Matrix4().makeRotationY(a7).setPosition(T.x, 0, T.z).multiply(M4(-.32, S0 + .28, apD - .176, -.42, PI))); scene.add(scope);
  // wind dial
  const dial = canvasTex(256, 256, (g, w) => { g.fillStyle = '#e9e2c8'; g.beginPath(); g.arc(128, 128, 126, 0, 7); g.fill(); g.fillStyle = g.strokeStyle = '#1c1a16'; g.textAlign = 'center'; g.textBaseline = 'middle'; for (let i = 0; i <= 16; i++) { const a = -2.36 + i / 16 * 4.71, s = Math.sin(a), c = -Math.cos(a), r = i % 2 ? 108 : 100; g.lineWidth = i % 2 ? 2 : 4; g.beginPath(); g.moveTo(128 + s * r, 128 + c * r); g.lineTo(128 + s * 118, 128 + c * 118); g.stroke(); if (i % 2 === 0) { g.font = FONT(24, 800); g.fillText(i * 5, 128 + s * 80, 128 + c * 80); } } g.font = FONT(20, 700); g.fillText('WIND MPH', 128, 182); });
  face(RB(.44, .44, .26, .04), iGreen, 0, .62, S0 + .2, apD + .12, .30); face(new THREE.TorusGeometry(.172, .016, 10, 36), brass, 0, .62, S0 + .24, apD - .015, -.30, PI);
  const dm = new THREE.Group(); dm.applyMatrix4(new THREE.Matrix4().makeTranslation(T.x, 0, T.z).multiply(M4(.62, S0 + .24, apD - .018, -.30, PI))); dm.add(new THREE.Mesh(new THREE.CircleGeometry(.17, 40), new THREE.MeshStandardMaterial({ map: dial, emissiveMap: dial, emissive: '#0b0906', roughness: .5 })));
  const needle = new THREE.Mesh(new THREE.BoxGeometry(.007, .15, .003).translate(0, .055, .008), new THREE.MeshBasicMaterial({ color: '#7a1408' })); dm.add(needle); scene.add(dm); let nd = 0;
  updates.push(dt => { const mph = W.speed(W.gustAt(T.x, T.z)) * 2.237; nd += (mph - nd) * Math.min(1, dt * 3); needle.rotation.z = 2.36 - Math.min(82, nd) / 80 * 4.71; });
  // the one light left on: an oil lantern on the console
  const LX = T.x + .02, LZ = T.z + apD - .02, lan = prop('Lantern_01', LX, S0 + .01, LZ, .4), flame = new THREE.Mesh(new THREE.SphereGeometry(.013, 12, 10).scale(1, 2.1, 1), new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffab48').multiplyScalar(9) })); flame.position.set(LX, S0 + .155, LZ); scene.add(flame);
  updates.push(() => { flame.scale.set(1, .8 + .35 * W.flick, 1); });
  prop('binoculars', T.x - .55, S0 + .06, T.z + apD, .5); prop('desk_lamp_arm_01', T.x + 2.55, S0 + .1, T.z + 2.0, 3.4); prop('metal_stool_01', T.x - 1.15, T.deck, T.z + 1.1, 0, .82); prop('metal_stool_01', T.x + .75, T.deck, T.z + 1.5, 1, .82);

  // ---- office wing: one long room, open to the tower and to the porch
  const { x0, z0, z1 } = WING, wz = (z0 + z1) / 2, out = (pts, y, h2, mat, k = 1) => { const s = new THREE.Shape(pts.map(([x, z]) => new THREE.Vector2(x, -z))), g = new THREE.ExtrudeGeometry(s, { depth: h2, bevelEnabled: false }).rotateX(-PI / 2), u = g.attributes.uv; for (let i = 0; i < u.count; i++) u.setXY(i, u.getX(i) / k, u.getY(i) / k); put(g, mat, 0, y, 0); };
  const nx = -2.55, bx = -2.05, fx = x => x - (x0 + nx) / 2;
  wingWall((x0 + nx) / 2, z1, 0, nx - x0, [-11.8, -9.0, -6.7].map(x => [fx(x), .95, 1.5, 1.4]).concat([[fx(-4.9), 0, .95, 2.15, 1]]));
  wingWall((x0 + bx) / 2, z0, PI, bx - x0, [[-1.75, 1.05, 1.1, 1.3]]); wingWall(x0, wz, -PI / 2, z1 - z0, [[-1.4, .95, 1.2, 1.4], [1.4, .95, 1.2, 1.4]]);
  const room = [[x0 + .2, z1 - .2], [-2.72, z1 - .2], [-3.88, -4.385], [-3.88, -7.615], [-2.3, z0 + .2], [x0 + .2, z0 + .2]];
  out(room, 0, .04, inner(std(new THREE.Color(2.1, 1.85, 1.6), .6, 0, { map: tex.planks_c, normalMap: tex.planks_n })), 1.6); out(room, 2.93, .06, iCeil); put(B(.6, .05, 1.0), stone, -3.72, .02, T.z);
  const e0 = z1 + .5, e1 = z0 - .6, yr = z => 3.06 + 1.94 * (z > wz ? (e0 - z) / (e0 - wz) : (z - e1) / (wz - e1)), rp = (x, z) => V(x, yr(z), z), L0 = x0 - .6, R0 = x0 + 2.9;
  const tri = []; const fan = (...p) => { for (let i = 1; i < p.length - 1; i++) tri.push(p[0], p[i], p[i + 1]); };
  fan(rp(L0, e0), rp(-2.02, e0), rp(-3.86, -4.385), rp(-3.86, wz), rp(R0, wz)); fan(rp(L0, e1), rp(R0, wz), rp(-3.86, wz), rp(-3.86, -7.615), rp(-1.62, -9.9), rp(-1.62, e1)); fan(rp(L0, e1), rp(L0, e0), rp(R0, wz));
  const rg = new THREE.BufferGeometry().setFromPoints(tri); rg.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(tri.length * 2), 2)); rg.computeVertexNormals(); put(rg, both(green));
  for (let x = x0 - .3; x < -2.1; x += .55) for (const e of [e0, e1]) { const t = (x - L0) / (R0 - L0), stop = x > -3.86 ? (e === e0 ? x - .485 : -11.515 - x) : t < 1 ? e + (wz - e) * t : wz; beam(rp(x, e).add(V(0, .02, 0)), rp(x, stop).add(V(0, .02, 0)), .03, green, .05); }
  for (const [e, r2] of [[e0 - .02, -2.05], [e1 + .02, -1.65]]) put(B(r2 - L0, .16, .05), greenD, (L0 + r2) / 2, 3.0, e); put(B(.05, .16, e0 - e1), greenD, L0 + .02, 3.0, (e0 + e1) / 2);
  { const g = B(.9, 2.1, .05); g.translate(.45, 1.08, 0); put(g, green, -4.9 - .45, 0, z1 - .3, 1.2); }
  put(B(.55, 1.9, .55), brick, x0 + 1.6, 5.0, wz - 1.2); put(B(.7, .14, .7), stone, x0 + 1.6, 6.0, wz - 1.2);
  // furniture: someone was on watch here
  const f0 = .04; prop('metal_office_desk', -7.0, f0, -4.0, 0); solid(-8.0, -4.5, -6.0, -3.4); prop('metal_stool_01', -7.0, f0, -4.95, 0, .62); solid(-7.2, -5.15, -6.8, -4.75);
  prop('Television_01', -6.45, f0 + .79, -4.0, 2.7); prop('desk_lamp_arm_01', -7.7, f0 + .79, -3.8, 1.0);
  prop('wooden_bookshelf_worn', -7.6, f0, -8.86, 0); prop('painted_wooden_cabinet', -9.1, f0, -8.8, 0); solid(-9.8, -9.2, -6.9, -8.55);
  prop('Rockingchair_01', -10.4, f0, -4.7, 2.5); solid(-10.8, -5.1, -10.0, -4.3);
  { const w2 = inner(std('#5a4a3a', .6)), cl = inner(std('#4b5550', .95)), sh = inner(std('#a9a595', .9)); put(B(1.0, .08, 2.05), w2, -12.45, .40, -7.0); for (const z of [-7.98, -6.02]) { put(B(1.04, .75, .06), w2, -12.45, .42, z); } put(RB(.94, .20, 1.9, .07), sh, -12.45, .53, -7.0); put(RB(1.0, .16, 1.35, .06), cl, -12.45, .58, -6.72); put(RB(.62, .15, .38, .07), sh, -12.45, .68, -7.68); solid(-13.0, -8.1, -11.9, -5.9); }
  { const rug = canvasTex(256, 256, g => { const c = ['#4d2a22', '#77705c', '#2c3a36', '#6b4030']; for (let i = 0; i < 9; i++) { g.fillStyle = c[i % 4]; g.beginPath(); g.arc(128, 128, 126 - i * 14, 0, 7); g.fill(); } }); const g = new THREE.CircleGeometry(1.15, 48).rotateX(-PI / 2); g.scale(1.35, 1, 1); put(g, inner(std('#ffffff', .95, 0, { map: rug })), -9.6, .052, -6.3); }
  const P = PORCH, px = (P.x0 + P.x1) / 2, pz0 = z1 - .02; const deck = (h2, m, y) => { for (const [a, b, c] of [[P.x0, -2.55, pz0], [-2.55, P.x1, T.z + T.r - .04]]) put(B(b - a, h2, P.z1 - c), m, (a + b) / 2, y, (P.z1 + c) / 2); }; deck(.07, cream, P.h + .03); put(B(P.x1 - P.x0 + .1, .26, .08), greenD, px, P.h + .1, P.z1); for (const [x, c] of [[P.x0, pz0], [P.x1, T.z + T.r - .7]]) put(B(.08, .26, P.z1 - c), greenD, x, P.h + .1, (P.z1 + c) / 2); deck(.05, green, P.h + .16);
  deck(.06, stone, 0);
  for (const x of [P.x0 + .35, -10.4, -7.0, -3.4, P.x1 - .25]) { put(C(.06, .06, P.h, 14), cream, x, P.h / 2, P.z1 - .28); put(C(.10, .11, .2, 14), stone, x, .1, P.z1 - .28); solid(x - .1, P.z1 - .38, x + .1, P.z1 - .18); }
  const pl = std('#c9c5b4', .25); for (const x of [0, -8.6]) { put(C(.13, .16, .07, 20), dark, x, P.h - .03, -1.2); put(new THREE.SphereGeometry(.10, 16, 10), pl, x, P.h - .08, -1.2); }
  model('painted_wooden_bench', -10.4, -2.55, 0, 1.15); solid(-11.1, -2.95, -9.7, -2.2); model('metal_trash_can', -13.0, -2.5, .5); solid(-13.6, -2.95, -12.4, -2.1);
  const chair = model('plastic_monobloc_chair_01', -7.5, -1.9, .25); updates.push(() => { const g = W.gustAt(-7.5, -2); chair.rotation.z = Math.max(0, g - .75) * .06 * Math.sin(W.time * 17); });

  // ---- on the roof: a hatch, the radome, whip aerials
  put(C(.32, .42, .3, 20), steel, T.x, 12.15, T.z);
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
  return { water, props };
}
