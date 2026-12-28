// The observation station: a three-storey brick tower with a glass weather room, a stair you can climb,
// a gallery outside, and a low office wing with a porch. The building is modelled here and surfaced with
// scanned textures; everything in it is a scanned model from Poly Haven.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { GUST_GLSL, LIGHT_GLSL, DEPTH_GLSL, SHELTER_GLSL, TOWER as T, WING, PORCH } from './weather.js';

const PI = Math.PI, K = Math.tan(PI / 8), COS = Math.cos(PI / 8), V = (x, y, z) => new THREE.Vector3(x, y, z);
export const STAIR = { a0: .55, sweep: 3.9, r0: 2.05, r1: 3.25, hole: 1.35 };
const DOOR = .62, mod = a => ((a % (2 * PI)) + 2 * PI) % (2 * PI);

// ---- where you can stand. Returns a floor height, or null if something is in the way.
// The three doors. `open` runs 0 shut to 1 wide; `block` is the ground a shut door stands on, [x0, z0, x1, z1].
export const DOORS = [
  { id: 'front', fl: 0, x: 0, z: -2.412, block: [-.75, -2.66, .75, -2.06], w: 1.28, h: 2.29, hx: -.64, turn: 0, max: 1.78 },
  { id: 'porch', fl: 0, x: -4.9, z: -3.312, block: [-5.5, -3.55, -4.3, -2.95], w: .99, h: 2.15, hx: -5.395, turn: 0, max: 1.62 },
  { id: 'gallery', fl: 6.9, glass: true, x: 3.86, z: -6, block: [3.56, -6.65, 4.16, -5.35], w: 1.04, h: 2.17, hz: -5.48, turn: Math.PI / 2, max: 1.72 }
].map(d => ({ ...d, open: 0, want: 0, t: 0 }));
const within = (d, x, z, pad = 0) => x > d.block[0] - pad && x < d.block[2] + pad && z > d.block[1] - pad && z < d.block[3] + pad;
const DESK = [-1.15, -7.25, 1.15, -6.05];
export function floorAt(x, z, y) {
  for (const d of DOORS) if (d.open < .55 && Math.abs(y - d.fl) < 1 && within(d, x, z)) return null;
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
    return h;
  }
  if (y > 6.4) {
    if (r < 4.55) return Math.abs(dz) < .42 && dx > 0 ? T.deck : (r < 3.42 ? T.deck : null);
    return r < 5.2 ? T.deck : null;
  }
  if (r < 4.25) return Math.abs(dx) < .36 && dz > 0 ? .04 : null;
  return 0;
}
export const indoors = (x, y, z) => (Math.hypot(x - T.x, z - T.z) < 4 && y < T.roofY) || (x > WING.x0 && x < -2.6 && z > WING.z0 && z < WING.z1 && y < WING.h);

export function buildStation(W, tex, glb, kit) {
  const { put, std, canvasTex, FONT, B, plane, solid, scene, updates, model } = kit;
  const inner = m => m;                                 // indoor or out, light comes from the traced grid in gi.js
  // scanned surfaces; the number is how many metres one tile of the texture covers
  const mk = (n, c, metres, r = .7, m = 0) => { const q = std(c, r, m, { map: tex[n + '_c'], normalMap: tex[n + '_n'] }); q.userData.k = metres; return q; }, gain = (r, g, b) => new THREE.Color(r, g, b);
  const brick = std('#c2aea4', .72, 0, { map: tex.brick_c, normalMap: tex.brick_n }); brick.userData.k = 1.7;
  const stone = mk('conc', '#bdb5a2', 2.4), roofM = mk('slate', gain(1.0, 1.05, 1.1), 2.2, .5), trim = mk('metal', gain(1.0, 1.1, 1.05), 1.1, .45, .2), soffit = mk('ceil', gain(1.6, 1.55, 1.45), 1.9), doorM = std('#7d8a78', .62, 0, { map: tex.door_c, normalMap: tex.door_n }), brass = std('#e0bd7c', .38, .30, { map: tex.metal_c });
  const iPl = inner(mk('plaster', '#a4957f', 2.2, .85)), iWood = inner(mk('wood', '#b3a294', 1.1, .5)), iSteel = inner(mk('metal', '#a3a69f', .8, .5, .4)), iCeil = inner(mk('ceil', gain(1.25, 1.12, .98), 1.9)), iFloor = inner(mk('floor', gain(1.15, 1.13, 1.1), 1.9, .55));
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
  const doors = [];                                                                     // open doorways, no glass
  const pane = (a, b, c, d) => glassPanes.push([a, b, c, d]);

  // ---- tower walls, with real openings
  const panel = (w, H, holes, off, place, q) => {
    for (const [d, dp, mat, k] of [[0, .28, brick, 1.7], [-.285, .03, iPl, 1]]) {
      const s = new THREE.Shape([[-w, 0], [w, 0], [w, H], [-w, H]].map(p => new THREE.Vector2(...p)));
      for (const [u, y, ww, hh] of holes) s.holes.push(new THREE.Path([[u - ww / 2, y], [u - ww / 2, y + hh], [u + ww / 2, y + hh], [u + ww / 2, y]].map(p => new THREE.Vector2(...p))));
      const g = new THREE.ExtrudeGeometry(s, { depth: dp, bevelEnabled: false }), uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) + off) / k, uv.getY(i) / k); if (mat === brick) g.userData.uv = true;      // courses already line up
      place(g, mat, 0, 0, d - dp);
    }
    let x = -w; const base = (a, b) => { if (b - a > .05) place(B(b - a, .5, .12), stone, (a + b) / 2, .25, .01); };
    for (const [u, y, ww, h, door] of [...holes].sort((a, b) => a[0] - b[0])) {
      if (!door) { place(B(ww + .2, .10, .16), stone, u, y - .05, .02); place(B(ww + .24, .16, .1), stone, u, y + h + .08, .005);
        pane(q(u - ww / 2, y), q(u + ww / 2, y), q(u + ww / 2, y + h), q(u - ww / 2, y + h));
        for (const e of [-ww / 2, 0, ww / 2]) place(B(.045, h, .06), trim, u + e, y + h / 2, -.15); for (let i = 0; i <= 3; i++) place(B(ww, .04, .06), trim, u, y + h * i / 3, -.15); }
      else { doors.push([doors.length, q(u - ww / 2, y), q(u + ww / 2, y), q(u + ww / 2, y + h), q(u - ww / 2, y + h)]); for (const e of [-ww / 2 - .06, ww / 2 + .06]) place(B(.14, h + .1, .36), stone, u + e, (h + .1) / 2, -.1); place(B(ww + .26, .2, .36), stone, u, h + .1, -.1); base(x, u - ww / 2 - .1); x = u + ww / 2 + .1; }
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
  const plaque = canvasTex(512, 320, (g, w, h) => { g.drawImage(tex.metal_c.image, 0, 0, 512, 320, 0, 0, w, h); g.fillStyle = 'rgba(70,64,48,.62)'; g.fillRect(0, 0, w, h); g.strokeStyle = g.fillStyle = '#cbbf98'; g.lineWidth = 6; g.strokeRect(16, 16, w - 32, h - 32); g.textAlign = 'center'; g.font = FONT(66, 800); g.fillText('PRAIRIE', w / 2, 100); g.fillText('WEATHER STATION', w / 2, 176, w - 68); g.font = FONT(50, 600); g.fillText('EST. 1948', w / 2, 256); });
  face(plane(.62, .39), std('#ffffff', .6, 0, { map: plaque }), 0, 1.15, 1.5, T.r + .012);

  // ---- weather room: walls to desk height, then glass that leans out
  const S0 = 7.72, S1 = 10.12, at = (f, k, t) => { const ap = T.r + .6 * t, a = f * PI / 4, u = k * ap * K; return V(T.x + ap * Math.sin(a) + u * Math.cos(a), S0 + (S1 - S0) * t, T.z + ap * Math.cos(a) - u * Math.sin(a)); };
  for (let f = 0; f < 8; f++) {
    const door = f === 2, ks = [-1, -.36, .36, 1], w = 2 * T.r * K;
    for (const [c, len] of door ? [[-.68, .64], [.68, .64]] : [[0, 2]]) { face(B(w * len / 2, S0 - T.deck, .1), trim, f, c * T.r * K, (S0 + T.deck) / 2, T.r - .05); face(B(w * len / 2 * .97, S0 - T.deck, .05), iWood, f, c * T.r * K * .97, (S0 + T.deck) / 2, T.r - .13); face(B(w * len / 2, .07, .26), iWood, f, c * T.r * K * .98, S0, T.r - .1); }
    ks.forEach((k, i) => { beam(at(f, k, door && (i === 1 || i === 2) ? -.34 : 0), at(f, k, 1), i % 3 ? .05 : .11, trim, .10); });
    beam(at(f, -1, 1), at(f, 1, 1), .12, trim); if (!door) beam(at(f, -1, 0), at(f, 1, 0), .07, trim); else { beam(at(f, -.36, .6), at(f, .36, .6), .07, trim); beam(at(f, -1, 0), at(f, -.36, 0), .07, trim); beam(at(f, .36, 0), at(f, 1, 0), .07, trim); }
    for (let i = 0; i < 3; i++) { const lo = door && i === 1 ? .6 : 0; if (lo) doors.push([9, at(f, ks[1], -.34), at(f, ks[2], -.34), at(f, ks[2], .6), at(f, ks[1], .6)]); pane(at(f, ks[i], lo), at(f, ks[i + 1], lo), at(f, ks[i + 1], 1), at(f, ks[i], 1)); }
    // gallery rail
    for (let i = 0; i < 4; i++) { const u = (i / 4 * 2 - 1), a = f * PI / 4, ap = T.deckR - .1, p = V(T.x + ap * Math.sin(a) + u * ap * K * Math.cos(a), T.deck, T.z + ap * Math.cos(a) - u * ap * K * Math.sin(a)); beam(p, p.clone().setY(T.deck + 1.05), .035, trim); }
    for (const h of [.35, .7, 1.05]) { const a = f * PI / 4, ap = T.deckR - .1, p = s => V(T.x + ap * Math.sin(a) + s * ap * K * Math.cos(a), T.deck + h, T.z + ap * Math.cos(a) - s * ap * K * Math.sin(a)); beam(p(-1), p(1), h > 1 ? .055 : .025, trim); }
  }
  lathe([[4.42, 10.14], [T.roofR - .02, 10.26]], soffit); lathe([[T.roofR - .06, 10.24], [T.roofR + .04, 10.24], [T.roofR + .04, 10.52]], trim); lathe([[T.roofR + .02, 10.52], [.02, 12.2]], roofM);
  lathe([[4.46, 10.13], [.02, 10.17]], iCeil);
  // the lightning rod: a tapered steel point on the roof, with its earth cable running down the slates and the wall
  put(new THREE.CylinderGeometry(.022, .055, 2.5, 10), iSteel, T.x, 13.35, T.z); put(new THREE.CylinderGeometry(.10, .16, .16, 12), trim, T.x, 12.16, T.z); put(new THREE.SphereGeometry(.10, 16, 12), iSteel, T.x, 13.5, T.z);
  { const a = PI / 8 * 7, q = (r, y) => V(T.x + r * Math.sin(a), y, T.z + r * Math.cos(a)), run = [q(.10, 12.22), q(3.0, 11.42), q(T.roofR / COS + .06, 10.56), q(T.roofR / COS + .06, 10.2), q(4.75, 10.06), q(T.r / COS + .10, 6.2), q(T.r / COS + .10, 0)]; for (let i = 1; i < run.length; i++) beam(run[i - 1], run[i], .028, iSteel); }
  // an upright frame boxed through the leaning glass, for the door to the gallery
  for (const u of [-.60, .60]) face(B(.13, 2.30, .66), trim, 2, u, T.deck + 1.15, 3.98); face(B(1.33, .13, .66), trim, 2, 0, T.deck + 2.26, 3.98); face(B(1.08, .03, .5), trim, 2, 0, T.deck + .015, 3.95);
  // ---- doors: cut from one scan of a real door. Six panes of glass at the top of the tower, six wooden panels below
  const leafX = [69, 123, 241, 268, 389, 439], leafY = [10, 61, 256, 281, 475, 502, 696, 1022], clearM = new THREE.MeshPhysicalMaterial({ color: '#0a0f0e', roughness: .06, transparent: true, opacity: .15, side: THREE.DoubleSide, depthWrite: false }); clearM.userData.noDirect = true;
  for (const d of DOORS) {
    const L = new THREE.Group(), parts = [], X = p => (p - leafX[0]) / (leafX[5] - leafX[0]) * d.w, Y = p => (1 - (p - leafY[0]) / (leafY[7] - leafY[0])) * d.h;
    const piece = (x0, x1, y0, y1, th, src) => { const a = X(x0), b = X(x1), lo = Y(y1), hi = Y(y0), g = B(b - a, hi - lo, th).toNonIndexed(), p = g.attributes.position, uv = g.attributes.uv; for (let i = 0; i < p.count; i++) { const fx = p.getX(i) / (b - a) + .5, fy = .5 - p.getY(i) / (hi - lo), s = src || [x0, x1, y0, y1]; uv.setXY(i, (s[0] + (s[1] - s[0]) * fx) / 512, 1 - (s[2] + (s[3] - s[2]) * fy) / 1024); } g.translate((a + b) / 2, (lo + hi) / 2, 0); parts.push(g); };
    piece(69, 123, 10, 1022, .046); piece(389, 439, 10, 1022, .046); piece(241, 268, 61, 696, .040); for (const [a, b] of [[10, 61], [256, 281], [475, 502], [696, 1022]]) piece(123, 389, a, b, .044);
    for (const [y0, y1] of [[61, 256], [281, 475], [502, 696]]) for (const [x0, x1] of [[123, 241], [268, 389]]) {
      if (d.glass) { const g = new THREE.Mesh(plane(X(x1) - X(x0), Y(y0) - Y(y1)), clearM); g.position.set((X(x0) + X(x1)) / 2, (Y(y0) + Y(y1)) / 2, 0); g.renderOrder = 3; L.add(g); }
      else piece(x0, x1, y0, y1, .018, [130, 385, 712 + (x0 > 200 ? 90 : 0), 860 + (x0 > 200 ? 90 : 0)]);
    }
    L.add(new THREE.Mesh(mergeGeometries(parts), doorM));
    const fit = [], kx = d.w - .068, ky = 1.02, knob = [[.0, .062], [.017, .060], [.026, .050], [.028, .040], [.022, .030], [.011, .024], [.010, .008], [.027, .006], [.029, .0]].reverse().map(p => new THREE.Vector2(...p));
    for (const s of [1, -1]) { const g = new THREE.LatheGeometry(knob, 22).rotateX(s * PI / 2); g.translate(kx, ky, s * .023); fit.push(g.toNonIndexed()); const e = B(.040, .150, .006).toNonIndexed(); e.translate(kx, ky - .055, s * .025); fit.push(e); }
    for (const y of [.25, d.h / 2, d.h - .25]) { const g = new THREE.CylinderGeometry(.012, .012, .10, 10).toNonIndexed(); g.translate(-.004, y, -.026); fit.push(g); }
    L.add(new THREE.Mesh(mergeGeometries(fit), brass)); L.position.set(d.hx ?? d.x, d.fl + (d.fl ? .03 : .045), d.hz ?? d.z); scene.add(L); d.leaf = L;
    d.pose = () => { const e = d.t * d.t * (3 - 2 * d.t); d.open = e; L.rotation.y = d.turn + e * d.max; }; d.pose();
  }
  // deck with the stairwell cut out of it
  const S = STAIR, aE = S.a0 + S.sweep, dk = oct(new THREE.Shape(), T.r - .05), hole = new THREE.Path(), hp = (a, r) => [r * Math.sin(a), -r * Math.cos(a)];
  for (let i = 0; i <= 12; i++) hole[i ? 'lineTo' : 'moveTo'](...hp(aE - S.hole + S.hole * i / 12, S.r1 + .05)); for (let i = 12; i >= 0; i--) hole.lineTo(...hp(aE - S.hole + S.hole * i / 12, S.r0 - .02)); hole.closePath(); dk.holes.push(hole);
  slab(dk, .16, T.deck - .16, iFloor);
  slab(oct(new THREE.Shape(), T.r - .27), .04, 0, iFloor);
  put(B(1.6, .06, .9), stone, T.x, .02, T.z + T.r + .2);

  // ---- stair
  const n = 38, rise = T.deck / n, da = S.sweep / n, rm = (S.r0 + S.r1) / 2;
  for (let i = 0; i < n; i++) { const a = S.a0 + (i + .5) * da, p = pol(a, rm, (i + 1) * rise - .025); put(B(.32, .045, 1.16), iWood, p.x, p.y, p.z, a); if (i % 2 === 0) { const q = pol(a, S.r0 + .03, (i + 1) * rise); beam(q, q.clone().setY(q.y + .95), .022, iSteel); } }
  const helix = (r, dy, a1 = aE) => new THREE.CatmullRomCurve3(Array.from({ length: 40 }, (_, i) => { const t = i / 39; return pol(S.a0 + (a1 - S.a0) * t, r, T.deck * t * (a1 - S.a0) / S.sweep + dy); }));
  put(new THREE.TubeGeometry(helix(S.r0 + .03, 1.06), 120, .026, 8), iWood); for (const r of [S.r0 + .02, S.r1 - .02]) put(new THREE.TubeGeometry(helix(r, .02), 120, .05, 6), iSteel);
  for (let i = 0; i <= 7; i++) { const p = pol(aE - S.hole * i / 7, S.r0 - .06, T.deck); beam(p, p.clone().setY(T.deck + 1), .025, iSteel); if (i) { const q = pol(aE - S.hole * (i - 1) / 7, S.r0 - .06, T.deck + 1); beam(p.clone().setY(T.deck + 1), q, .045, iWood); beam(p.clone().setY(T.deck + .5), q.clone().setY(T.deck + .5), .02, iSteel); } }
  { const p = pol(aE - S.hole - .02, S.r0 - .06, T.deck + 1), q = pol(aE - S.hole - .02, S.r1 + .05, T.deck + 1); beam(p, q, .045, iWood); beam(q, q.clone().setY(T.deck), .03, iSteel); beam(p.clone().setY(T.deck + .5), q.clone().setY(T.deck + .5), .02, iSteel); }

  // ---- furniture: all scanned models. `sit` rests the model on height y; otherwise y is its own origin.
  const props = [], prop = (nm, x, y, z, ry, s = 1, sit = true) => { const o = model(nm, x, z, ry, s); o.position.y = y; props.push(o);
    o.traverse(m => { if (m.isMesh) { m.material = inner(m.material.clone()); m.material.emissive?.set(0); if (nm.startsWith('hanging_picture') && /glass/.test(m.material.name)) m.visible = false; } }); if (sit) { const b = new THREE.Box3().setFromObject(o); if (!b.isEmpty()) o.position.y += y - b.min.y; } return o; };
  const hangOn = (nm, f, u, y, s = 1) => { const a = f * PI / 4, ap = T.r - .325; return prop(nm, T.x + ap * Math.sin(a) + u * Math.cos(a), y, T.z + ap * Math.cos(a) - u * Math.sin(a), a + PI, s, false); };

  // ground floor
  prop('metal_office_desk', T.x, .04, T.z - .65, PI); prop('vintage_radio_transceiver', T.x - .35, .83, T.z - .72, .2); prop('desk_lamp_arm_01', T.x + .7, .83, T.z - .8, 2.4); prop('binder_notebook', T.x + .1, .83, T.z - .5, .3);
  prop('hanging_industrial_lamp', T.x, T.deck - .17, T.z, 0, 1.15, false); hangOn('vintage_telephone_wall_clock', 7, 0, 1.35); hangOn('power_box_01', 5, -.4, 1.6, 1.3);

  // weather room: a table by the front windows, a chair, and one candle
  const ty = T.deck + .8, tz = T.z + 3.02; prop('wooden_table_02', T.x, T.deck, tz, 0); solid(-.62, tz - .4, .62, tz + .5, 2);
  prop('painted_wooden_chair_02', T.x - .15, T.deck, tz - .78, .15); solid(-.4, tz - 1.0, .12, tz - .5, 2);
  prop('binder_notebook', T.x - .12, ty, tz - .16, PI + .1); prop('seadogs_compass', T.x + .22, ty, tz - .2, 2.6); prop('binoculars', T.x + .12, ty, tz + .2, 1.0);
  prop('wooden_crate_01', T.x + 2.0, T.deck, T.z - 2.0, PI * .75); solid(1.6, T.z - 2.4, 2.4, T.z - 1.6, 2); prop('vintage_suitcase', T.x + 2.35, T.deck, T.z + 1.9, .8, .9); solid(1.9, T.z + 1.5, 2.8, T.z + 2.3, 2);
  const sx = T.x - .30, sy = ty, szz = tz + .16, scopeBox = prop('vintage_spacecraft_instrument', sx, sy, szz, PI);
  // two candles: one on the far left corner of the desk up here, a dimmer one on a stool by the foot of the stairs
  const candleAt = (x, y, z) => { const c = prop('wooden_candlestick', x, y, z, 0), b = new THREE.Box3().setFromObject(c), tp = b.isEmpty() ? y + .22 : b.max.y; c.userData.noShadow = true;
    const f = new THREE.Mesh(new THREE.SphereGeometry(.0065, 12, 10).scale(1, 2.3, 1), new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffab48').multiplyScalar(3.2) })); f.position.set(x, tp + .010, z); scene.add(f); updates.push(() => f.scale.set(1, .75 + .4 * W.flick, 1)); return tp; };
  const cx = T.x + .46, cz = tz + .22, top = candleAt(cx, ty, cz), hx = T.x + .74, hz = T.z + 1.28, stool = prop('metal_stool_01', hx, .04, hz, .4, .8), hb = new THREE.Box3().setFromObject(stool); solid(hx - .16, hz - .16, hx + .16, hz + .16);
  const topB = candleAt(hx, hb.isEmpty() ? .75 : hb.max.y - .004, hz);
  // the old scope: its round screen draws the real gust field around you, so you can see a squall coming
  const scope = new THREE.Mesh(new THREE.CircleGeometry(.0745, 48), new THREE.ShaderMaterial({ uniforms: W.U, vertexShader: 'varying vec2 vP; void main(){ vP=position.xy/.0745; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: `precision highp float; varying vec2 vP; ${GUST_GLSL}
void main(){ float r=length(vP); vec2 p=vec2(${T.x.toFixed(1)},${T.z.toFixed(1)})+vec2(-vP.x,vP.y)*160.; float g=rainAt(vec3(p.x,0.,p.y),gustAt(p)); float n=texture2D(tNoise,p/31.).b; g+=(n-.5)*.16;
 float v=smoothstep(.45,1.25,g); vec3 c=mix(vec3(.02,.05,.025),vec3(.20,.62,.26),v*v);
 float a=atan(vP.x,vP.y)/6.28318, s=fract(uTime/5.-a); c*=.3+.9*exp(-s*2.4); c+=vec3(.15,.5,.22)*smoothstep(.992,1.,1.-s)*.5;
 for(int i=1;i<4;i++) c+=vec3(.03,.13,.05)*smoothstep(.016,.0,abs(r-float(i)*.33)); c+=vec3(.03,.12,.05)*(smoothstep(.01,0.,abs(vP.x))+smoothstep(.01,0.,abs(vP.y)));
 gl_FragColor=vec4(c*.055*(1.-r*r*.55),1.); }` }));
  scope.position.set(-.0645, 0, .0900); scopeBox.add(scope);

  // ---- office wing: one long room, open to the tower and to the porch
  const { x0, z0, z1 } = WING, wz = (z0 + z1) / 2, out = (pts, y, h2, mat, k = 1) => { const s = new THREE.Shape(pts.map(([x, z]) => new THREE.Vector2(x, -z))), g = new THREE.ExtrudeGeometry(s, { depth: h2, bevelEnabled: false }).rotateX(-PI / 2), u = g.attributes.uv; for (let i = 0; i < u.count; i++) u.setXY(i, u.getX(i) / k, u.getY(i) / k); put(g, mat, 0, y, 0); };
  const nx = -2.55, bx = -2.05, fx = x => x - (x0 + nx) / 2;
  wingWall((x0 + nx) / 2, z1, 0, nx - x0, [-11.8, -9.0, -6.7].map(x => [fx(x), .95, 1.5, 1.4]).concat([[fx(-4.9), 0, .95, 2.15, 1]]));
  wingWall((x0 + bx) / 2, z0, PI, bx - x0, [[-1.75, 1.05, 1.1, 1.3]]); wingWall(x0, wz, -PI / 2, z1 - z0, [[-1.4, .95, 1.2, 1.4], [1.4, .95, 1.2, 1.4]]);
  const room = [[x0 + .2, z1 - .2], [-2.72, z1 - .2], [-3.88, -4.385], [-3.88, -7.615], [-2.3, z0 + .2], [x0 + .2, z0 + .2]];
  out(room, 0, .04, iFloor); out(room, 2.93, .06, iCeil); put(B(.6, .05, 1.0), stone, -3.72, .02, T.z);
  const e0 = z1 + .5, e1 = z0 - .6, yr = z => 3.06 + 1.94 * (z > wz ? (e0 - z) / (e0 - wz) : (z - e1) / (wz - e1)), rp = (x, z) => V(x, yr(z), z), L0 = x0 - .6, R0 = x0 + 2.9;
  const tri = []; const fan = (...p) => { for (let i = 1; i < p.length - 1; i++) tri.push(p[0], p[i], p[i + 1]); };
  fan(rp(L0, e0), rp(-2.02, e0), rp(-3.86, -4.385), rp(-3.86, wz), rp(R0, wz)); fan(rp(L0, e1), rp(R0, wz), rp(-3.86, wz), rp(-3.86, -7.615), rp(-1.62, -9.9), rp(-1.62, e1)); fan(rp(L0, e1), rp(L0, e0), rp(R0, wz));
  const rg = new THREE.BufferGeometry().setFromPoints(tri); rg.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(tri.length * 2), 2)); rg.computeVertexNormals(); put(rg, both(roofM));
  for (const [e, r2] of [[e0 - .02, -2.05], [e1 + .02, -1.65]]) put(B(r2 - L0, .16, .05), trim, (L0 + r2) / 2, 3.0, e); put(B(.05, .16, e0 - e1), trim, L0 + .02, 3.0, (e0 + e1) / 2);
  // boarded eaves: they close the space between the top of the walls and the underside of the slates
  out([[L0, e0], [-2.02, e0], [-3.88, -4.385], [-3.88, -7.615], [-1.62, -9.88], [-1.62, e1], [L0, e1]], 2.972, .03, soffit, 1.9);
  // lead flashing where the slates meet the tower
  { const run = [rp(-2.02, e0), rp(-3.88, -4.385), rp(-3.88, wz), rp(-3.88, -7.615), rp(-1.62, -9.88)]; for (let i = 1; i < run.length; i++) { const a = run[i - 1].clone(), b = run[i].clone(); a.y += .05; b.y += .05; beam(a, b, .10, iSteel, .16); } }
  // an iron stove in the back corner, its pipe going up through the ceiling into the chimney
  const vx = -12.72, vz = -8.87, vt = 2.38; prop('scandinavian_masonry_heater', vx + .223, .04, vz + .187, PI * .25); solid(-13.1, -9.3, -12.0, -8.2);
  put(new THREE.CylinderGeometry(.104, .104, 2.95 - vt, 20, 1, true), iSteel, vx, (2.95 + vt) / 2, vz); put(new THREE.CylinderGeometry(.15, .15, .02, 24), iSteel, vx, 2.92, vz);
  put(B(.55, 2.75, .55), brick, vx, 4.35, vz); put(B(.68, .14, .68), stone, vx, 5.78, vz); put(B(.24, .26, .24), brick, vx, 5.95, vz);
  { const c = (x, z) => V(vx + x * .31, yr(vz + z * .31) + .04, vz + z * .31), q = [c(-1, -1), c(1, -1), c(1, 1), c(-1, 1)]; q.forEach((p, i) => beam(p, q[(i + 1) % 4], .07, iSteel, .12)); }
  // someone was on watch here
  const f0 = .04; prop('painted_wooden_table', -8.4, f0, -4.05, 0, .82); solid(-9.4, -4.55, -7.4, -3.4); prop('painted_wooden_chair_02', -8.1, f0, -4.95, .2); solid(-8.4, -5.2, -7.8, -4.7);
  prop('desk_lamp_arm_01', -9.1, f0 + .79, -3.8, 1.0); prop('binder_notebook', -8.3, f0 + .79, -4.2, PI);
  const dx = -7.92, dz = -3.86, topC = candleAt(dx, f0 + .79, dz);      // and one on the office desk
  prop('wooden_bookshelf_worn', -7.7, f0, -8.8, 0); for (const [x, y] of [[-8.3, 1.29], [-8.0, .985], [-7.75, .69]]) prop('book_encyclopedia_set_01', x, f0 + y, -8.8, 0);
  prop('WoodenTable_03', -9.5, f0, -8.78, 0); prop('Television_01', -9.5, f0 + .83, -8.8, .1); prop('painted_wooden_cabinet', -11.0, f0, -8.8, 0); solid(-11.7, -9.2, -6.95, -8.5);
  prop('Rockingchair_01', -11.3, f0, -4.7, 2.5); solid(-11.7, -5.1, -10.9, -4.3); prop('vintage_day_bed', -12.6, f0, -7.0, PI / 2); solid(-13.1, -8.05, -12.1, -5.95);
  prop('vintage_grandfather_clock_01', -4.5, f0, -8.82, 0); solid(-4.9, -9.2, -4.1, -8.5); prop('standing_chalkboard_01', -5.5, f0, -7.9, .5); solid(-5.9, -8.2, -5.1, -7.6);
  prop('vintage_suitcase', -11.9, f0, -5.4, 1.2, .9); prop('metal_stool_01', -10.3, f0, -6.6, 0, .62); solid(-10.5, -6.8, -10.1, -6.4);
  prop('hanging_picture_frame_02', -10.0, 1.85, z0 + .33, 0, 1.2, false); prop('hanging_picture_frame_02', x0 + .33, 1.7, wz, PI / 2, 1.2, false);
  const P = PORCH, px = (P.x0 + P.x1) / 2, pz0 = z1 - .02; const deck = (h2, m, y) => { for (const [a, b, c] of [[P.x0, -2.55, pz0], [-2.55, -2.2, -2.9], [-2.2, -1.7, -2.45], [-1.7, P.x1, T.z + T.r - .04]]) put(B(b - a, h2, P.z1 - c), m, (a + b) / 2, y, (P.z1 + c) / 2); }; deck(.07, soffit, P.h + .03); put(B(P.x1 - P.x0 + .1, .26, .08), trim, px, P.h + .1, P.z1); for (const [x, c] of [[P.x0, pz0], [P.x1, T.z + T.r - .7]]) put(B(.08, .26, P.z1 - c), trim, x, P.h + .1, (P.z1 + c) / 2); deck(.05, roofM, P.h + .16);
  deck(.06, stone, 0);
  for (const x of [P.x0 + .35, -10.4, -7.0, -3.4, P.x1 - .25]) { put(B(.12, P.h, .12), trim, x, P.h / 2, P.z1 - .28); put(B(.22, .2, .22), stone, x, .1, P.z1 - .28); solid(x - .1, P.z1 - .38, x + .1, P.z1 - .18); }
  for (const [x, z] of [[1.15, T.z + T.r + .01], [-5.72, z1 + .01]]) { const o = model('industrial_wall_lamp', x, z, 0); o.position.y = 2.2; o.traverse(m => m.isMesh && m.material.emissive?.set(0)); }
  const boots = model('rubber_boots', -.55, -1.75, .3), bb = new THREE.Box3().setFromObject(boots); if (!bb.isEmpty()) { boots.position.x += -1.25 - (bb.min.x + bb.max.x) / 2; }
  model('painted_wooden_bench', -10.4, -2.55, 0, 1.15); solid(-11.1, -2.95, -9.7, -2.2); model('metal_trash_can', -13.0, -2.5, .5); solid(-13.6, -2.95, -12.4, -2.1);
  const chair = model('plastic_monobloc_chair_01', -7.5, -1.9, .25); updates.push(() => { const g = W.gustAt(-7.5, -2); chair.rotation.z = Math.max(0, g - .75) * .06 * Math.sin(W.time * 17); });

  // ---- glass, and the rain running down it
  const verts = [], uvs = []; let run = 0;
  for (const [a, b, c, d] of glassPanes) { const w = a.distanceTo(b), h2 = a.distanceTo(d), w2 = d.distanceTo(c), o = (w2 - w) / 2; for (const [p, u, v] of [[a, 0, 0], [b, w, 0], [c, w + o, h2], [a, 0, 0], [c, w + o, h2], [d, -o, h2]]) { verts.push(p); uvs.push(run + u, v); } run += 3.7; }
  const gg = new THREE.BufferGeometry().setFromPoints(verts); gg.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(uvs), 2)); gg.computeVertexNormals();
  const glass = new THREE.Mesh(gg, new THREE.MeshPhysicalMaterial({ color: '#0a0f0e', roughness: .06, transparent: true, opacity: .13, side: THREE.DoubleSide, depthWrite: false })); glass.material.userData.noDirect = true; glass.renderOrder = 3; scene.add(glass);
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
  // every window and doorway, blinding white from outside after a direct hit
  const bv = [], bw = []; for (const [k, a, b, c, d] of [...glassPanes.map(p => [9, ...p]), ...doors]) { bv.push(a, b, c, a, c, d); for (let i = 0; i < 6; i++) bw.push(k); }
  const bg = new THREE.BufferGeometry().setFromPoints(bv); bg.setAttribute('aK', new THREE.Float32BufferAttribute(bw, 1));
  const blaze = new THREE.Mesh(bg, new THREE.ShaderMaterial({ uniforms: { ...W.U, uDoor: { value: new THREE.Vector2() } }, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
    vertexShader: 'attribute float aK; uniform vec2 uDoor; varying float vK; varying vec3 vW; void main(){ vK=aK<.5?uDoor.x:aK<1.5?1.:aK<3.5?uDoor.y:1.; vW=position; gl_Position=projectionMatrix*viewMatrix*vec4(position,1.); }',
    fragmentShader: `precision highp float; varying float vK; varying vec3 vW; uniform float uSurge; ${GUST_GLSL}${SHELTER_GLSL} void main(){ if(indoors(cameraPosition)) discard; float n=texture2D(tNoise,vec2(uTime*.7,vW.y*.02)).b; gl_FragColor=vec4(vec3(.86,.94,1.)*uSurge*vK*(17.+8.*n),0.); }` })); blaze.frustumCulled = false; blaze.renderOrder = 6; blaze.visible = false; scene.add(blaze);
  // The candle and its table, properly mirrored in the panes: each pixel of glass follows its reflected ray back into the room
  const shine = new THREE.Mesh(gg, new THREE.ShaderMaterial({ uniforms: { ...W.U, uF: { value: new THREE.Vector3(cx, top + .012, cz) }, uTab: { value: new THREE.Vector4(T.x, tz, .57, .35) }, uTy: { value: new THREE.Vector2(ty, T.deck) }, tWood: { value: tex.wood_c }, tFloor: { value: tex.floor_c } },
    transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
    vertexShader: `varying vec3 vW,vG; varying float vZ; void main(){ vW=position; vG=normal; vec4 m=viewMatrix*vec4(position,1.); vZ=-m.z; gl_Position=projectionMatrix*m; }`,
    fragmentShader: `precision highp float; varying vec3 vW,vG; varying float vZ; uniform vec3 uF,uCandle; uniform vec4 uTab; uniform vec2 uTy; uniform sampler2D tWood,tFloor,tNoise; uniform float uTime; ${DEPTH_GLSL}
vec3 room(vec3 o, vec3 r, float px){ vec3 c=vec3(0.);
  // table top and floor, lit by the flame, with the table's own shadow
  if(abs(r.y)<1e-4) r.y=1e-4; float t=(uTy.x-o.y)/r.y; vec3 h=o+r*t; vec2 e=abs(h.xz-uTab.xy)-uTab.zw; float seen=0.;
  if(t>0.&&max(e.x,e.y)<0.){ vec3 l=uF-h; c+=pow(texture2D(tWood,h.xz*1.1).rgb,vec3(2.2))*1.5*uCandle*max(l.y,.02)/pow(dot(l,l)+.004,1.5); seen=1.; }
  else { t=(uTy.y-o.y)/r.y; h=o+r*t; if(t>0.&&length(h.xz-vec2(${T.x.toFixed(1)},${T.z.toFixed(1)}))<3.7){ vec3 l=uF-h; vec2 s=h.xz+l.xz*((uTy.x-uTy.y)/l.y); vec2 k=abs(s-uTab.xy)-uTab.zw; c+=pow(texture2D(tFloor,h.xz/1.9).rgb,vec3(2.2))*uCandle*l.y/pow(dot(l,l),1.5)*smoothstep(-.02,.05,max(k.x,k.y)); } }
  // wax and stick
  float s=dot(uF-o,r); vec3 q=o+r*s-uF; float x=length(q.xz), y=q.y; if(s<0.) return c;
  float body=smoothstep(.013+px,.011-px*.4,x)*step(y,-.012)*smoothstep(-.235,-.225,y); c=mix(c,uCandle*(7.*exp(min(y,0.)*22.)+1.1)*vec3(1.,.86,.62),body);
  // flame: a hot teardrop, a soft glow around it
  float sway=.0022*sin(uTime*7.3)*smoothstep(-.01,.03,y); float w=.0062*smoothstep(-.016,-.004,y)*smoothstep(.034,.0,y)+.0005; float fl=smoothstep(w+px,w*.35,abs(x-sway))*step(-.018,y)*step(y,.036);
  float d2=dot(q,q); c+=vec3(1.,.58,.20)*fl*34.+vec3(1.,.52,.18)*(.0011/(d2+.0006)+.0045/(d2+.02)); return c; }
void main(){ vec3 C=cameraPosition-vec3(${T.x.toFixed(1)},0.,${T.z.toFixed(1)}); if(C.y<${T.deck.toFixed(1)}||length(C.xz)>4.3||sceneDist(gl_FragCoord.xy/uRes)<vZ-.05) discard;
  vec3 V=normalize(vW-cameraPosition), N=normalize(vG); if(dot(N,V)>0.) N=-N; float cs=-dot(N,V), F=.045+.955*pow(1.-cs,5.); F=min(F*1.9,.75);
  // old glass is never quite flat, and has two faces, so the image wavers and doubles
  vec2 g=vec2(dot(vW.xz,normalize(vec2(-N.z,N.x))),vW.y); vec2 wv=(texture2D(tNoise,g*.33).rg-.5)*.012+(texture2D(tNoise,g*1.3+.4).rg-.5)*.0022; vec3 T1=normalize(cross(N,vec3(0.,1.,0.))); vec3 Nw=normalize(N+T1*wv.x+vec3(0.,wv.y,0.));
  vec3 R=reflect(V,Nw); float px=fwidth(dot(uF-vW,T1))*.0+vZ*.0011+.0009*length(uF-vW); vec3 c=room(vW,R,px)*.62+room(vW-N*.006+V*.007/max(cs,.2),R,px)*.38; gl_FragColor=vec4(min(c*F*1.5,vec3(60.)),0.); }` })); shine.frustumCulled = false; shine.renderOrder = 40;
  return { water, shine, blaze, props, candle: new THREE.Vector3(cx, top + .02, cz), candleB: new THREE.Vector3(hx, topB + .02, hz), candleC: new THREE.Vector3(dx, topC + .02, dz) };
}
