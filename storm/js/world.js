// The place: a two-lane highway fuel stop with a canopy, a shop, wires, a field and trees.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { GUST_GLSL, LIGHT_GLSL, CANOPY, STORE } from './weather.js';

const canvasTex = (w, h, draw) => { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; };
const FONT = (px, w = 800) => `${w} ${px}px Overpass, "Arial Narrow", Arial, sans-serif`;

// Bend any built-in material with the wind. `move` edits wp (world position); `local` is the undeformed point.
function windy(mat, W, move) {
  mat.onBeforeCompile = s => {
    Object.assign(s.uniforms, W.U);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + GUST_GLSL)
      .replace('#include <project_vertex>', `vec3 local=transformed; vec4 wp=vec4(transformed,1.); vec3 root=modelMatrix[3].xyz;
#ifdef USE_INSTANCING
 wp=instanceMatrix*wp; root=(modelMatrix*vec4(instanceMatrix[3].xyz,1.)).xyz;
#endif
 wp=modelMatrix*wp; ${move} vec4 mvPosition=viewMatrix*wp; gl_Position=projectionMatrix*mvPosition;`);
  };
  mat.customProgramCacheKey = () => move; return mat;
}

export function makeWorld(W, tex, glb) {
  const scene = new THREE.Scene(), solids = [], updates = [], far = [];
  scene.fog = new THREE.FogExp2(0, 0);                 // only used while drawing the reflection
  const std = (c, r = .5, m = 0, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m, ...o });
  const glow = [];                                     // emissive things that follow the lamp level
  const lit = (c, k, o = {}) => { const m = new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k), ...o }); glow.push([m, m.color.clone()]); return m; };
  const bins = new Map();
  const put = (geo, mat, x = 0, y = 0, z = 0, ry = 0, rx = 0, rz = 0) => {
    geo = geo.index ? geo.toNonIndexed() : geo; for (const k of Object.keys(geo.attributes)) if (!['position', 'normal', 'uv'].includes(k)) geo.deleteAttribute(k);
    geo.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')).setPosition(x, y, z));
    if (!bins.has(mat)) bins.set(mat, []); bins.get(mat).push(geo);
  };
  const B = (w, h, d) => new THREE.BoxGeometry(w, h, d), RB = (w, h, d, r = .04) => new RoundedBoxGeometry(w, h, d, 3, r), C = (a, b, h, n = 20) => new THREE.CylinderGeometry(a, b, h, n);
  const plane = (w, h) => new THREE.PlaneGeometry(w, h);
  const solid = (x0, z0, x1, z1) => solids.push([x0, z0, x1, z1]);

  // ---- materials
  const white = std('#c9cbc6', .38), steel = std('#8b9094', .32, .75), dark = std('#1b1e20', .42), red = std('#8e1f1a', .32), curb = std('#77766f', .8), yellow = std('#c08a12', .45), rubber = std('#101112', .5), wood = std('#3a2f26', .85);
  const wall = std('#b9b4a4', .7, 0, { map: tex.wall_c, normalMap: tex.wall_n });
  const roof = std('#33373a', .7);

  // ---- canopy
  const { hx, hz, h } = CANOPY;
  put(B(hx * 2, .72, hz * 2), white, 0, h + .40, 0); put(B(hx * 2 - .5, .05, hz * 2 - .5), std('#d6d8d4', .45), 0, h + .015, 0);
  put(B(hx * 2 + .06, .17, hz * 2 + .06), red, 0, h + .20, 0);
  const panel = lit('#fff6e6', 7);
  for (const x of [-6, -3, 0, 3, 6]) for (const z of [-2.2, 2.2]) { put(B(1.02, .06, 1.02), steel, x, h - .01, z); put(plane(.88, .88), panel, x, h - .045, z, 0, Math.PI / 2); }
  const fascia = canvasTex(1024, 96, (g, w, H) => { g.clearRect(0, 0, w, H); g.fillStyle = '#8e1f1a'; g.font = FONT(74, 900); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('PRAIRIE STOP', w / 2, H / 2 + 6); });
  const fm = new THREE.MeshStandardMaterial({ map: fascia, transparent: true, roughness: .4 });
  put(plane(5.2, .48), fm, 0, h + .52, hz + .012); put(plane(5.2, .48), fm, 0, h + .52, -hz - .012, Math.PI);
  const pumpFace = canvasTex(256, 512, (g, w, H) => {
    g.fillStyle = '#d4d5cf'; g.fillRect(0, 0, w, H); g.fillStyle = '#8e1f1a'; g.fillRect(0, 0, w, 74); g.fillStyle = '#fff'; g.font = FONT(38, 900); g.textAlign = 'center'; g.fillText('PRAIRIE', w / 2, 52);
    g.fillStyle = '#0d1512'; g.fillRect(24, 94, 208, 126); g.fillStyle = '#b9d8b4'; g.font = '700 46px "Courier New", monospace'; g.textAlign = 'right'; g.fillText('18.42', 218, 142); g.fillText('6.375', 218, 200);
    g.textAlign = 'center'; ['87', '89', '91'].forEach((t, i) => { g.fillStyle = ['#e9e5d8', '#d9b53a', '#a93226'][i]; g.fillRect(26 + i * 70, 246, 62, 84); g.fillStyle = '#16181a'; g.font = FONT(38, 900); g.fillText(t, 57 + i * 70, 302); });
    g.fillStyle = '#2b2f31'; g.fillRect(150, 350, 80, 118); g.fillStyle = '#777'; for (let i = 0; i < 12; i++) g.fillRect(160 + (i % 3) * 22, 362 + (i / 3 | 0) * 24, 16, 16); g.fillStyle = '#1b1d1f'; g.fillRect(28, 350, 100, 16);
    g.fillStyle = 'rgba(60,50,35,.12)'; for (let i = 0; i < 90; i++) g.fillRect(Math.random() * w, H * .5 + Math.random() * H * .5, 1.5, 20 + Math.random() * 60);
  });
  const pf = new THREE.MeshStandardMaterial({ map: pumpFace, roughness: .28, emissiveMap: pumpFace, emissive: '#666' });
  for (const s of [-1, 1]) {
    const cx = s * 4.5;
    put(RB(5.2, .19, 1.2, .08), curb, cx, .085, 0); put(B(.42, h, .42), steel, cx, h / 2, 0); put(B(.5, 1.1, .5), red, cx, .7, 0); solid(cx - 2.6, -.6, cx + 2.6, .6);
    for (const d of [-1.45, 1.45]) {
      const x = cx + d;
      put(RB(.86, 1.5, .52, .05), white, x, .93, 0); put(RB(.92, .30, .58, .06), red, x, 1.80, 0); put(B(.88, .10, .54), dark, x, .22, 0);
      for (const f of [0, 1]) put(plane(.66, 1.28), pf, x, .98, f ? -.266 : .266, f ? Math.PI : 0);
      for (const f of [-1, 1]) {
        put(RB(.09, .30, .16, .03), dark, x + f * .47, 1.2, .1); put(C(.018, .018, .24, 8), steel, x + f * .52, 1.30, .22, 0, .9);
        const a = new THREE.Vector3(x + f * .47, 1.86, 0), b = new THREE.Vector3(x + f * .53, 1.12, .12);
        const cv = new THREE.CatmullRomCurve3([a, new THREE.Vector3(x + f * .66, 1.72, -.04), new THREE.Vector3(x + f * .76, 1.0, -.06), new THREE.Vector3(x + f * .70, .50, .02), new THREE.Vector3(x + f * .59, .72, .10), b]);
        put(new THREE.TubeGeometry(cv, 36, .017, 8), rubber);
      }
    }
    for (const d of [-2.95, 2.95]) { put(C(.085, .085, 1, 18), yellow, cx + d, .5, 0); put(new THREE.SphereGeometry(.085, 14, 8), yellow, cx + d, 1, 0); }
    put(RB(.34, .62, .34, .03), dark, cx + .55, .5, .1); put(RB(.36, .07, .36, .03), steel, cx + .55, .83, .1);
  }

  // ---- shop
  const S = STORE, sw = S.x1 - S.x0, sd = S.z1 - S.z0, sz = (S.z0 + S.z1) / 2;
  const wg = (w, hh, d, x, y, z) => { const g = B(w, hh, d), u = g.attributes.uv, p = g.attributes.position, n = g.attributes.normal; for (let i = 0; i < u.count; i++) u.setXY(i, (Math.abs(n.getX(i)) > .5 ? p.getZ(i) : p.getX(i) + x) / 1.9, (p.getY(i) + y) / 1.9); put(g, wall, x, y, z); };
  wg(sw, S.h, sd - .3, 0, S.h / 2, sz - .15);
  for (const [x0, x1] of [[-9, -7.9], [-4.35, -3.75], [-1.15, -.95], [.95, 1.15], [3.75, 4.35], [7.9, 9]]) wg(x1 - x0, S.h, .3, (x0 + x1) / 2, S.h / 2, S.z1 - .15);
  wg(sw, 1.45, .3, 0, 3.58, S.z1 - .15); for (const x of [-6.1, -2.45, 2.45, 6.1]) wg(3.6, .62, .28, x, .31, S.z1 - .16);
  put(B(sw + .3, .22, sd + .3), white, 0, S.h + .1, sz); put(B(sw + .34, .10, sd + .34), red, 0, S.h - .06, sz); put(B(sw - .6, .1, sd - .6), roof, 0, S.h + .15, sz);
  put(RB(1.6, .9, 1.1), steel, 3.5, S.h + .6, sz - 1); put(C(.045, .045, S.h, 10), white, -8.6, S.h / 2, S.z1 + .06);
  put(B(sw - 2, .14, 1.5), curb, 0, .05, S.z1 + .72);
  solid(S.x0 - .2, S.z0 - .2, S.x1 + .2, S.z1 + .05);
  const inside = (seed, door) => canvasTex(512, 384, (g, w, H) => {
    let s = seed; const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
    const gr = g.createLinearGradient(0, 0, 0, H); gr.addColorStop(0, '#e9e4d2'); gr.addColorStop(.25, '#c9c3ae'); gr.addColorStop(1, '#5d574a'); g.fillStyle = gr; g.fillRect(0, 0, w, H);
    g.fillStyle = '#fffdf2'; for (let i = 0; i < 4; i++) g.fillRect(20 + i * 130, 14 + (i % 2) * 8, 92, 9);
    const cols = ['#a8402f', '#c98f2b', '#386a78', '#e0d9c5', '#57733f', '#7b3b57', '#2f4a86', '#ddd'];
    g.fillStyle = '#2a3036'; g.fillRect(0, 74, w, 150); for (let c = 0; c < 5; c++) { g.fillStyle = '#dfe9ea'; g.fillRect(8 + c * 102, 82, 90, 134); for (let y = 0; y < 5; y++) for (let i = 0; i < 11; i++) { g.fillStyle = cols[r() * 8 | 0]; g.fillRect(11 + c * 102 + i * 8, 86 + y * 26, 6, 17); } }
    for (let q = 0; q < 2; q++) { const y0 = 214 + q * 74; for (let k = 0; k < (door ? 1 : 3); k++) { const x0 = -30 + k * 190 + q * 50; g.fillStyle = '#4a4438'; g.fillRect(x0, y0, 168, 92); for (let y = 0; y < 3; y++) for (let i = 0; i < 12; i++) { g.fillStyle = cols[r() * 8 | 0]; g.fillRect(x0 + 4 + i * 13.5, y0 + 4 + y * 26 + r() * 5, 11, 18); } } }
    g.fillStyle = 'rgba(20,15,8,.28)'; g.fillRect(0, 0, w, H);
  });
  const glass = new THREE.MeshPhysicalMaterial({ color: '#0b0d0e', roughness: .05, metalness: 0, transparent: true, opacity: .16 });
  [[-6.125, 3.55, 1], [-2.45, 2.6, 7], [2.45, 2.6, 13], [6.125, 3.55, 19]].forEach(([x, w, s]) => {
    put(plane(w, 2.25), lit('#ffffff', 1.25, { map: inside(s * 97 + 5) }), x, 1.74, S.z1 - .26); put(plane(w, 2.25), glass, x, 1.74, S.z1 - .06);
    for (const e of [-w / 2, 0, w / 2]) put(B(.06, 2.3, .09), steel, x + e, 1.74, S.z1 - .05); for (const e of [.62, 2.86]) put(B(w, .06, .09), steel, x, e, S.z1 - .05);
  });
  put(plane(1.9, 2.75), lit('#ffffff', 1.25, { map: inside(4242, true) }), 0, 1.5, S.z1 - .26); put(plane(1.9, 2.75), glass, 0, 1.5, S.z1 - .06);
  for (const x of [-.95, 0, .95]) put(B(.08, 2.8, .1), steel, x, 1.5, S.z1 - .04); for (const x of [-.14, .14]) put(C(.018, .018, .9, 8), steel, x, 1.25, S.z1 + .06);
  const sign = canvasTex(1024, 128, (g, w, H) => { g.fillStyle = '#7c1712'; g.fillRect(0, 0, w, H); g.fillStyle = '#fff3da'; g.font = FONT(88, 900); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('PRAIRIE STOP   FOOD & FUEL', w / 2, H / 2 + 8, w - 40); });
  put(B(7.4, .86, .16), dark, 0, 3.72, S.z1 + .06); put(plane(7.2, .74), lit('#ffffff', 1.5, { map: sign }), 0, 3.72, S.z1 + .145);
  const open = canvasTex(256, 128, (g, w, H) => { g.fillStyle = '#050505'; g.fillRect(0, 0, w, H); g.shadowBlur = 16; g.shadowColor = '#ff3b1f'; g.strokeStyle = '#ff8a70'; g.lineWidth = 5; g.font = FONT(74, 600); g.textAlign = 'center'; g.strokeText('OPEN', w / 2, 88); g.shadowColor = '#2f7bff'; g.strokeStyle = '#8ab6ff'; g.strokeRect(12, 14, w - 24, H - 28); });
  put(plane(.84, .42), lit('#ffffff', 3.2, { map: open }), 2.9, 2.35, S.z1 - .10);
  const ice = canvasTex(256, 256, (g, w, H) => { g.fillStyle = '#dfe6e8'; g.fillRect(0, 0, w, H); g.fillStyle = '#24527a'; g.font = FONT(128, 900); g.textAlign = 'center'; g.fillText('ICE', w / 2, 168); g.fillRect(0, 214, w, 18); g.strokeStyle = '#889'; g.lineWidth = 4; g.strokeRect(6, 6, w - 12, H - 12); });
  put(RB(1.7, 1.75, .8, .05), white, -8, .98, S.z1 + .62); put(plane(1.55, 1.5), new THREE.MeshStandardMaterial({ map: ice, roughness: .3 }), -8, 1.0, S.z1 + 1.03); solid(-8.9, S.z1, -7.1, S.z1 + 1.05);
  for (const x of [-7, -4.2, -1.4, 1.4, 4.2, 7]) put(RB(1.8, .15, .2, .05), curb, x, .07, -12.75);

  // ---- price sign
  const price = canvasTex(512, 640, (g, w, H) => {
    g.fillStyle = '#7c1712'; g.fillRect(0, 0, w, 210); g.fillStyle = '#fff3da'; g.textAlign = 'center'; g.font = FONT(104, 900); g.fillText('PRAIRIE', w / 2, 108); g.fillText('STOP', w / 2, 194);
    g.fillStyle = '#e8e4d6'; g.fillRect(0, 210, w, H); [['REGULAR', '2.89'], ['DIESEL', '3.46']].forEach(([a, b], i) => { const y = 226 + i * 206; g.fillStyle = '#0c0c0c'; g.fillRect(24, y + 54, w - 48, 136); g.fillStyle = '#16181a'; g.font = FONT(46, 800); g.fillText(a, w / 2, y + 44); g.fillStyle = i ? '#4bff7c' : '#ff4a2a'; g.font = FONT(140, 900); g.fillText(b, w / 2 - 14, y + 172); });
  });
  for (const x of [-.95, .95]) put(C(.11, .11, 7, 14), steel, 21 + x, 3.5, 16.5); put(RB(2.7, 3.3, .42, .06), dark, 21, 5.5, 16.5);
  for (const f of [0, 1]) put(plane(2.5, 3.1), lit('#ffffff', 1.5, { map: price }), 21, 5.5, 16.5 + (f ? -.22 : .22), f ? Math.PI : 0); solid(19.8, 16.2, 22.2, 16.8);

  // ---- street lights
  const post = (x, z, a, col, k) => { put(C(.07, .13, 8.6, 14), steel, x, 4.3, z); const ex = x + Math.cos(a) * .9, ez = z + Math.sin(a) * .9; put(C(.045, .045, 1.8, 10), steel, ex, 8.55, ez, -a, 0, Math.PI / 2 - .06); const hX = x + Math.cos(a) * 2, hZ = z + Math.sin(a) * 2; put(RB(.72, .13, .32, .05), dark, hX, 8.62, hZ, -a); put(plane(.5, .22), lit(col, k), hX, 8.545, hZ, -a, Math.PI / 2); put(C(.24, .28, .3, 14), curb, x, .15, z); solid(x - .25, z - .25, x + .25, z + .25); return [hX, 8.45, hZ]; };
  const L1 = post(-22.5, 21.5, .35, '#ff9a3c', 26), L2 = post(24.5, -9, 2.75, '#ffa24a', 26);

  // ---- utility line
  const poles = [-105, -70, -35, 0, 35, 70, 105], pz = 39.5, wires = [];
  poles.forEach((x, i) => { put(C(.12, .17, 10.5, 12), wood, x, 5.25, pz, 0, (i % 2 - .5) * .02, .012 * (i % 3 - 1)); put(B(.12, .14, 2.5), wood, x, 9.5, pz); for (const z of [-1.1, .5, 1.1]) put(C(.05, .06, .2, 8), dark, x, 9.68, pz + z); if (i === 2) put(C(.3, .3, .95, 16), steel, x, 8.2, pz - .42); });
  for (let i = 0; i < poles.length - 1; i++) for (const z of [-1.1, .5, 1.1]) { const g = new THREE.TubeGeometry(new THREE.LineCurve3(new THREE.Vector3(poles[i], 9.78, pz + z), new THREE.Vector3(poles[i + 1], 9.78, pz + z)), 24, .022, 4); wires.push(g); }
  const wm = new THREE.Mesh(mergeGeometries(wires), windy(std('#0a0b0c', .6), W, `float sp=sin(uv.x*3.14159); float gg=gustAt(wp.xz); wp.y-=sp*1.05-sp*.12*sin(uTime*2.3+wp.z*4.+root.x); wp.z+=sp*(.55*gg*sin(uTime*1.7+wp.z*3.+wp.x*.02)+.5*uDir.y); wp.x+=sp*.2*gg*sin(uTime*2.9);`)); wm.material.defines = { USE_UV: '' }; scene.add(wm);

  for (const [mat, list] of bins) { const m = new THREE.Mesh(mergeGeometries(list), mat); scene.add(m); if (mat === glass) m.renderOrder = 2; }

  // ---- hanging sign that swings on two chains
  const hang = new THREE.Group(); hang.position.set(0, h - .03, hz - .35);
  const ht = canvasTex(512, 160, (g, w, H) => { g.fillStyle = '#e6e2d3'; g.fillRect(0, 0, w, H); g.fillStyle = '#16181a'; g.font = FONT(58, 900); g.textAlign = 'center'; g.fillText('CLEARANCE', w / 2, 70); g.fillStyle = '#8e1f1a'; g.fillText('13 FT 6 IN', w / 2, 132); });
  const hs = new THREE.Mesh(RB(2.1, .5, .045, .02), white); hs.position.y = -.72; hang.add(hs);
  for (const f of [0, 1]) { const q = new THREE.Mesh(plane(2, .46), new THREE.MeshStandardMaterial({ map: ht, roughness: .4 })); q.position.set(0, -.72, f ? -.026 : .026); q.rotation.y = f ? Math.PI : 0; hang.add(q); }
  for (const x of [-.85, .85]) { const q = new THREE.Mesh(C(.009, .009, .5, 6), steel); q.position.set(x, -.24, 0); hang.add(q); } scene.add(hang);
  let sa = 0, sv = 0;
  updates.push(dt => { const g = W.gustAt(0, hz), s = W.speed(g), d = W.U.uDir.value; const f = (d.y * .9 + .22) * s * s * .055 * (1 + .5 * Math.sin(W.time * 7.3)); for (let i = 0; i < 4; i++) { sv += (f - 13.6 * Math.sin(sa) - 1.1 * sv) * dt / 4; sa += sv * dt / 4; } hang.rotation.x = -Math.max(-1.1, Math.min(1.1, sa)); hang.rotation.y = .04 * Math.sin(W.time * 2.1) * g; });

  // ---- scanned props
  const model = (n, x, z, ry, s = 1) => { const o = glb[n] ? glb[n].clone(true) : new THREE.Group(); o.position.set(x, 0, z); o.rotation.y = ry; o.scale.setScalar(s); o.traverse(m => { if (m.isMesh) { m.material.roughness = Math.min(m.material.roughness, .6); } }); scene.add(o); return o; };
  const car = model('covered_car', -5.6, -10.9, 0), bb = new THREE.Box3().setFromObject(car), sz2 = bb.getSize(new THREE.Vector3());
  if (sz2.x > sz2.z) { car.rotation.y = Math.PI / 2; bb.setFromObject(car); } if (!bb.isEmpty()) solid(bb.min.x - .1, bb.min.z - .1, bb.max.x + .1, bb.max.z + .1);
  car.traverse(m => { if (m.isMesh) { m.material = m.material.clone(); windy(m.material, W, `float cg=gustAt(wp.xz); float fl=smoothstep(.15,.7,wp.y)*(.35+cg); vec3 cq=wp.xyz*3.1-vec3(uDir.x,0.,uDir.y)*uTime*9.; wp.xyz+=normalize(mat3(modelMatrix)*objectNormal)*fl*.013*(sin(cq.x+cq.y*1.7)+sin(cq.z*1.9-cq.y)+.6*sin(cq.x*2.7+cq.z*2.1));`); } });
  model('metal_trash_can', 8.1, -13.2, .5); solid(7.5, -13.7, 8.9, -12.7); const chair = model('plastic_monobloc_chair_01', -2.9, -13.1, .3);
  updates.push(() => { const g = W.gustAt(-2.9, -13); chair.rotation.z = Math.max(0, g - .75) * .05 * Math.sin(W.time * 17); });

  // ---- trees: a real branch structure, leaf cards cut from scanned leaves
  const tree = seed => {
    let s = seed; const r = () => (s = (s * 16807) % 2147483647) / 2147483647, bark = [], cards = [], up = new THREE.Vector3(0, 1, 0);
    const grow = (p, d, len, rad, lv) => {
      const q = p.clone().addScaledVector(d, len), g = new THREE.CylinderGeometry(rad * .68, rad, len, lv < 2 ? 7 : 4, 1, true).toNonIndexed();
      g.applyMatrix4(new THREE.Matrix4().compose(p.clone().lerp(q, .5), new THREE.Quaternion().setFromUnitVectors(up, d), new THREE.Vector3(1, 1, 1))); bark.push(g);
      if (lv >= 2) for (let i = 0, n = lv === 4 ? 4 : 2; i < n; i++) {
        const c = new THREE.PlaneGeometry(1.25, 1.25).toNonIndexed(); c.translate(0, .55, 0); const k = .8 + r() * .6;
        c.applyMatrix4(new THREE.Matrix4().compose(p.clone().lerp(q, .3 + r() * .7), new THREE.Quaternion().setFromEuler(new THREE.Euler((r() - .5) * 2.4, r() * 6.28, (r() - .5) * 2.4)), new THREE.Vector3(k, k, k))); cards.push(c);
      }
      if (lv === 4 || (lv === 3 && r() < .35)) return;
      for (let i = 0, n = lv === 0 ? 7 : 3; i < n; i++) { const a = i / n * 6.28 + r() * 1.3, t = (lv ? .40 : .62) + r() * .45; const e = new THREE.Vector3(Math.cos(a) * t, .75 + r() * .4, Math.sin(a) * t).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(up, d)).normalize(); e.y += .12; e.normalize(); grow(p.clone().lerp(q, lv === 0 ? .42 + .58 * i / n : .55 + .45 * r()), e, len * (.62 + r() * .2), rad * .55, lv + 1); }
    };
    grow(new THREE.Vector3(), new THREE.Vector3((r() - .5) * .1, 1, (r() - .5) * .1).normalize(), 2.5, .22, 0);
    const lg = mergeGeometries(cards), pos = lg.attributes.position, nor = lg.attributes.normal, v = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) { v.fromBufferAttribute(pos, i).sub(new THREE.Vector3(0, 4.6, 0)).normalize(); v.y = v.y * .8 + .25; v.normalize(); nor.setXYZ(i, v.x, v.y, v.z); }
    return [mergeGeometries(bark), lg];
  };
  const sway = flutter => `float hh=max(local.y,0.)*length(instanceMatrix[1].xyz); float gg=gustAt(root.xz-uDir*hh*.4); float ph=root.x*1.3+root.z*.7;
 float bend=pow(hh/9.,1.6)*(.25+1.5*gg*gg)*uWind*.075*(1.+.22*sin(uTime*1.9+ph)+.10*sin(uTime*4.3+ph)); wp.xz+=uDir*bend; wp.y-=bend*bend*.10;` +
    (flutter ? `vec3 fq=local*2.3+vec3(ph); float am=(.05+.17*gg)*min(uWind*.09,1.4); wp.xyz+=am*vec3(sin(uTime*11.+fq.x*3.+fq.y),sin(uTime*13.+fq.z*3.)*.7,sin(uTime*9.7+fq.y*3.));` : '');
  const barkM = windy(std('#2c2620', .75), W, sway(false)), leafM = windy(std('#93a874', .5, 0, { map: tex.leaves, alphaTest: .42, side: THREE.DoubleSide }), W, sway(true));
  let s = 77; const r = () => (s = (s * 16807) % 2147483647) / 2147483647, spots = [];
  for (let i = 0; i < 200 && spots.length < 74; i++) {
    const side = r(), x = side < .5 ? (r() - .5) * 190 : (r() < .5 ? -1 : 1) * (37 + r() * 38), z = side < .25 ? -31 - r() * 36 : side < .5 ? 47 + r() * 45 : (r() - .5) * 88;
    if (z > 20 && z < 45) continue; if (spots.every(q => (q[0] - x) ** 2 + (q[1] - z) ** 2 > 22)) spots.push([x, z, .8 + r() * .65, r() * 6.28]);
  }
  [tree(11), tree(523), tree(8081)].forEach((g, k) => { const list = spots.filter((_, i) => i % 3 === k);
    g.forEach((geo, j) => { const m = new THREE.InstancedMesh(geo, j ? leafM : barkM, list.length), M = new THREE.Matrix4(); list.forEach(([x, z, sc, a], i) => m.setMatrixAt(i, M.makeRotationY(a).scale(new THREE.Vector3(sc, sc * (1 + .12 * k), sc)).setPosition(x, -.05, z))); m.frustumCulled = false; scene.add(m); }); });

  // ---- grass: the clearest place to watch a gust arrive
  const NB = 64000, gg = new THREE.InstancedBufferGeometry(), aP = new Float32Array(NB * 4);
  gg.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, 0, 0, 1, 0, 0, -.75, .45, 0, .75, .45, 0, 0, 1, 0]), 3)); gg.setIndex([0, 1, 2, 1, 3, 2, 2, 3, 4]);
  for (let i = 0; i < NB;) { const a = r(), near = r();
    let x, z; if (a < .30) { x = (r() - .5) * 90; z = 19.4 + r() * 6.2; } else if (a < .62) { x = (r() - .5) * 110; z = 34.6 + near * near * 26; } else if (a < .9) { x = (r() < .5 ? -1 : 1) * (26.2 + near * near * 22); z = -27 + r() * 52; } else { x = (r() - .5) * 90; z = -27.4 - near * 20; }
    if ((z > 18.8 && z < 26 && ((x > -20.4 && x < -9.6) || (x > 9.6 && x < 20.4))) || (x > -20.4 && x < 20.4 && Math.abs(z + 24) < 3)) continue;
    aP.set([x, z, r(), r()], i * 4); i++; }
  gg.setAttribute('aP', new THREE.InstancedBufferAttribute(aP, 4)); gg.instanceCount = NB;
  const grass = new THREE.Mesh(gg, new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { ...W.U, uPix: { value: .001 } }, vertexShader: `attribute vec4 aP; uniform float uPix; varying vec3 vC; ${GUST_GLSL}${LIGHT_GLSL}
void main(){ vec2 q=aP.xy; float g=gustAt(q), y=position.y; float n=textureLod(tNoise,q/17.,0.).a, H=(.28+.55*aP.z*aP.z+.35*n)*1.05; vec3 b=vec3(q.x,0.,q.y); float d=distance(b,cameraPosition);
  float a=aP.w*6.283; vec2 lean=vec2(cos(a),sin(a))*.35+uDir*(.25+1.15*g+.22*g*sin(uTime*(6.+4.*aP.z)+q.x*2.+a))*min(uWind*.085,1.7);
  float l=length(lean); vec2 dn=lean/max(l,.001); float th=min(l*y*1.05,1.45);
  vec3 p=b+vec3(dn.x*sin(th),cos(th),dn.y*sin(th))*y*H; vec3 v=normalize(p-cameraPosition), sd=normalize(vec3(-v.z,0.,v.x));
  p+=sd*position.x*max(.006+.005*aP.z,d*uPix*.75)*(1.-.35*y);
  vec3 E=mix(uAmb,uZen,.45)*(.30+.70*y), L; for(int i=0;i<LAMPS;i++) E+=lampE(i,p,L)*(.35+.4*y);
  vec3 c=mix(vec3(.070,.095,.036),vec3(.20,.185,.085),clamp(aP.z*.7+n*.5-.15,0.,1.)); c*=.5+.8*y; c+=vec3(.055,.065,.06)*smoothstep(.55,1.2,g)*y;
  vC=c*E*1.35; gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); }`, fragmentShader: `precision highp float; varying vec3 vC; void main(){ gl_FragColor=vec4(vC,1.); }` }));
  grass.frustumCulled = false; scene.add(grass);

  // ---- lights shared by the built-in materials and the custom shaders
  const warm = [1, .93, .80], sod = [1, .50, .16], set = (i, p, d, c, k) => { W.U.uLampP.value[i].set(...p); W.U.uLampD.value[i].set(...d); W.lampBase[i] = c.map(v => v * k); };
  set(0, [-4, h - .1, 0], [0, -1, 0, .02], warm, 9); set(1, [4, h - .1, 0], [0, -1, 0, .02], warm, 9);
  set(2, L1, [0, -1, 0, .15], sod, 30); set(3, L2, [0, -1, 0, .15], sod, 30);
  set(4, [0, 2.3, S.z1 - .3], [0, -.25, .968, .0], [1, .90, .72], 5.5); set(5, [21, 5.4, 16.5], [0, -1, 0, -3], [1, .55, .42], 2.2);
  const hemi = new THREE.HemisphereLight(0xffffff, 0x000000, Math.PI); scene.add(hemi);
  const bulbs = W.lampBase.map((_, i) => { const p = W.U.uLampP.value[i], d = W.U.uLampD.value[i], l = i < 5 ? new THREE.SpotLight(0xffffff, 1, 0, Math.min(1.5, Math.acos(Math.max(d.w, .03))), .7, 2) : new THREE.PointLight(0xffffff, 1, 0, 2); l.position.copy(p); if (l.target) { l.target.position.set(p.x + d.x, p.y + d.y, p.z + d.z); scene.add(l.target); } scene.add(l); return l; });
  const bolt = new THREE.DirectionalLight(0xcfdcff, 0); scene.add(bolt, bolt.target);
  updates.push(() => {
    const U = W.U; hemi.color.setRGB(...U.uZen.value.toArray().map((v, i) => v * .5 + U.uAmb.value.toArray()[i] * .5)); hemi.groundColor.copy(hemi.color).multiplyScalar(.35);
    bulbs.forEach((l, i) => { const c = U.uLampC.value[i]; l.color.setRGB(c.x, c.y, c.z); l.intensity = Math.PI; });
    bolt.position.copy(U.uFlashDir.value).multiplyScalar(100).setY(60); bolt.intensity = U.uFlash.value * 1.6;
    glow.forEach(([m, c]) => m.color.copy(c).multiplyScalar(.35 + .65 * W.lampK));
  });
  return { scene, solids, grass, update: dt => updates.forEach(f => f(dt)) };
}

// Low storm cloud, two decks sliding with the wind, lit from inside by lightning
export function makeSky(W) {
  const m = new THREE.Mesh(new THREE.SphereGeometry(800, 32, 20), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, uniforms: W.U,
    vertexShader: `varying vec3 vD; void main(){ vD=position; vec4 p=projectionMatrix*viewMatrix*vec4(position+cameraPosition,1.); gl_Position=p.xyww; }`,
    fragmentShader: `precision highp float; varying vec3 vD; uniform vec3 uHor,uFlashDir; uniform float uFlash; ${GUST_GLSL}${LIGHT_GLSL}
void main(){ vec3 d=normalize(vD); float y=max(d.y,0.); vec2 p=windUV(d.xz)/(y+.11); float a=uTime*uWind*.0011;
  float n1=texture2D(tNoise,p*.055-vec2(a,0.)).a; vec2 w=vec2(n1-.5)*.09; float n2=texture2D(tNoise,p*.13+w-vec2(a*1.9,0.)).b, n3=texture2D(tNoise,p*.36+w*2.-vec2(a*3.1,.02)).b;
  float c=n1*.50+n2*.33+n3*.17; float k=smoothstep(.28,.72,c); vec3 lo=uZen*.55, hi=mix(uZen,uHor,.55)*1.12; vec3 col=mix(hi,lo,k);
  float scud=smoothstep(.56,.75,texture2D(tNoise,p*.21-vec2(a*4.6,.1)).b*.7+n3*.3); col=mix(col,uZen*.42,scud*.55);
  col=mix(col,uHor,exp(-y*7.5)); float t=max(dot(d,uFlashDir),0.); col+=uFlash*vec3(.62,.72,1.)*(.10+1.5*pow(t,7.))*(.35+k*.9)*(.35+uHor.g*1.5);
  gl_FragColor=vec4(col,1.); }` }));
  m.frustumCulled = false; m.renderOrder = -10; return m;
}
