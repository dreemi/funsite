// The place around the station: your car, the drive, instruments, wires, a field and trees.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { GUST_GLSL, LIGHT_GLSL, TOWER, PORCH, ROAD } from './weather.js';
import { buildStation } from './station.js';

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

  const steel = std('#7c8386', .34, .7), dark = std('#1b1e20', .42), curb = std('#77766f', .8), wood = std('#3a2f26', .85), white = std('#c9cbc6', .4), orange = std('#c4541a', .5);
  const model = (n, x, z, ry, s = 1) => { const o = glb[n] ? glb[n].clone(true) : new THREE.Group(); o.position.set(x, 0, z); o.rotation.y = ry; o.scale.setScalar(s); o.traverse(m => { if (m.isMesh) m.material.roughness = Math.min(m.material.roughness, .6); }); scene.add(o); return o; };
  const station = buildStation(W, tex, glb, { put, std, lit, canvasTex, FONT, B, RB, C, plane, solid, scene, updates, model });

  // ---- road sign and marker posts along the drive
  const board = canvasTex(1024, 420, (g, w, H) => { g.fillStyle = '#22352d'; g.fillRect(0, 0, w, H); g.strokeStyle = '#e8dfc2'; g.lineWidth = 9; g.strokeRect(20, 20, w - 40, H - 40); g.fillStyle = '#e8dfc2'; g.textAlign = 'center'; g.font = FONT(128, 900); g.fillText('PRAIRIE', w / 2, 160); g.font = FONT(84, 700); g.fillText('WEATHER STATION', w / 2, 256); g.font = FONT(48, 600); g.fillText('VISITORS WELCOME', w / 2, 344); });
  for (const x of [-1.5, 1.5]) put(B(.16, 2.5, .16), wood, 21 + x, 1.25, 41.6); put(B(3.5, 1.46, .1), wood, 21, 1.72, 41.6); solid(19.2, 41.3, 22.8, 41.9);
  for (const f of [0, 1]) put(plane(3.3, 1.35), std('#ffffff', .5, 0, { map: board }), 21, 1.72, 41.6 + (f ? -.06 : .06), f ? Math.PI : 0);
  for (let z = 18; z < 42; z += 6) for (const s of [-1, 1]) { const x = 13 + 1.6 * Math.sin((z - 15) * .105) + s * 3.3; put(B(.09, .95, .09), white, x, .47, z); put(B(.10, .12, .10), orange, x, .82, z); }

  // ---- the instrument plot
  const I = [14.5, -9.5]; for (const [x, z] of [[-.3, -.25], [.3, -.25], [-.3, .25], [.3, .25]]) put(B(.06, 1.2, .06), white, I[0] + x, .6, I[1] + z);
  put(B(.62, .62, .52), dark, I[0], 1.5, I[1]); for (let i = 0; i < 8; i++) { const y = 1.24 + i * .075; for (const s of [-1, 1]) { put(B(.76, .012, .07), white, I[0], y, I[1] + s * .31, 0, s * .7); put(B(.07, .012, .66), white, I[0] + s * .36, y, I[1], 0, 0, -s * .7); } }
  for (const x of [-.38, .38]) for (const z of [-.33, .33]) put(B(.05, .72, .05), white, I[0] + x, 1.52, I[1] + z); put(B(.94, .04, .84), white, I[0], 1.91, I[1], 0, .06); solid(I[0] - .5, I[1] - .45, I[0] + .5, I[1] + .45);
  put(C(.105, .105, .42, 20), steel, 17.4, .62, -8.2); put(C(.03, .03, .5, 8), steel, 17.4, .22, -8.2); solid(17.2, -8.4, 17.6, -8.0);
  // cups and vane, turning with the gust that is really there
  const spin = []; const mast = (x, z, y0, y1) => { if (y0 < 1) { put(C(.035, .06, y1 - y0, 10), steel, x, (y0 + y1) / 2, z); solid(x - .15, z - .15, x + .15, z + .15); } else put(C(.025, .03, y1 - y0, 8), steel, x, (y0 + y1) / 2, z); put(B(.03, .03, 1.1), steel, x, y1, z);
    const cups = new THREE.Group(), vane = new THREE.Group(); cups.position.set(x, y1 + .16, z - .5); vane.position.set(x, y1 + .2, z + .5);
    for (let i = 0; i < 3; i++) { const a = i * 2.094, arm = new THREE.Mesh(B(.26, .012, .012).translate(.13, 0, 0), steel), cup = new THREE.Mesh(new THREE.SphereGeometry(.062, 12, 8, 0, Math.PI), std('#1b1e20', .42, 0, { side: THREE.DoubleSide })); arm.rotation.y = a; cup.position.set(Math.cos(a) * .26, 0, -Math.sin(a) * .26); cup.rotation.y = a + Math.PI / 2; cups.add(arm, cup); }
    vane.add(new THREE.Mesh(B(.8, .018, .018), steel)); const fin = new THREE.Mesh(B(.26, .2, .008), orange); fin.position.set(.42, .02, 0); vane.add(fin); const nose = new THREE.Mesh(new THREE.ConeGeometry(.035, .12, 10).rotateZ(Math.PI / 2), dark); nose.position.x = -.45; vane.add(nose); scene.add(cups, vane); spin.push([cups, vane, x, z]); };
  mast(19.8, -11, 0, 9.5); mast(TOWER.x - 2.0, TOWER.z - .6, 11, 13.6);
  updates.push(dt => { const d = W.U.uDir.value; for (const [c, v, x, z] of spin) { const g = W.gustAt(x, z); c.rotation.y += W.speed(g) * dt * 1.6; v.rotation.y = -Math.atan2(d.y, d.x) + .16 * g * Math.sin(W.time * 2.7 + x) + .07 * Math.sin(W.time * 7.1); } });
  // windsock: limp in a lull, stiff in a gust
  const wx = 22.5, wz = -3, wh = 6.4, RN = 12, SG = 16; put(C(.05, .08, wh, 12), white, wx, wh / 2, wz); solid(wx - .15, wz - .15, wx + .15, wz + .15); put(new THREE.TorusGeometry(.26, .014, 8, 24), steel, wx + .02, wh - .1, wz, Math.PI / 2);
  const sg = new THREE.CylinderGeometry(1, 1, 1, SG, RN, true), sock = new THREE.Mesh(sg, new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: .7, vertexColors: true })); sock.frustumCulled = false; const sc = new Float32Array(sg.attributes.position.count * 3); for (let j = 0; j <= RN; j++) for (let i = 0; i <= SG; i++) new THREE.Color(Math.min(RN - 1, j) / 2.4 % 2 < 1 ? '#d2521a' : '#d6d3c8').toArray(sc, (j * (SG + 1) + i) * 3); sg.setAttribute('color', new THREE.BufferAttribute(sc, 3)); scene.add(sock); let lift = .5;
  updates.push(dt => { const d = W.U.uDir.value, sp = W.speed(W.gustAt(wx, wz)); lift += (Math.min(1, sp / 15) - lift) * Math.min(1, dt * 2.5); const p = new THREE.Vector3(wx, wh - .1, wz), t = new THREE.Vector3(), s = new THREE.Vector3(-d.y, 0, d.x), u = new THREE.Vector3(), a = sg.attributes.position;
    for (let j = 0; j <= RN; j++) { const q = j / RN, th = (1 - lift) * 1.45 * Math.min(1, .25 + q * 1.3) + .13 * lift * Math.sin(W.time * 13 - q * 7) * q, y = .16 * Math.sin(W.time * 5.3 - q * 4) * q; t.set(d.x * Math.cos(th) + s.x * y, -Math.sin(th), d.y * Math.cos(th) + s.z * y).normalize(); u.crossVectors(s, t).normalize(); const r = .26 - .13 * q;
      for (let i = 0; i <= SG; i++) { const k = i / SG * 6.2832; a.setXYZ(j * (SG + 1) + i, p.x + (s.x * Math.cos(k) + u.x * Math.sin(k)) * r, p.y + u.y * Math.sin(k) * r, p.z + (s.z * Math.cos(k) + u.z * Math.sin(k)) * r); } p.addScaledVector(t, 2.3 / RN); }
    a.needsUpdate = true; sg.computeVertexNormals(); });

  // ---- street lights
  const post = (x, z, a, col, k) => { put(C(.07, .13, 8.6, 14), steel, x, 4.3, z); const ex = x + Math.cos(a) * .9, ez = z + Math.sin(a) * .9; put(C(.045, .045, 1.8, 10), steel, ex, 8.55, ez, -a, 0, Math.PI / 2 - .06); const hX = x + Math.cos(a) * 2, hZ = z + Math.sin(a) * 2; put(RB(.72, .13, .32, .05), dark, hX, 8.62, hZ, -a); put(plane(.5, .22), lit(col, k), hX, 8.545, hZ, -a, Math.PI / 2); put(C(.24, .28, .3, 14), curb, x, .15, z); solid(x - .25, z - .25, x + .25, z + .25); return [hX, 8.45, hZ]; };
  const L1 = post(13.4, 2.6, 3.0, '#ffa24a', 26);

  // ---- utility line
  const poles = [-105, -70, -35, 0, 35, 70, 105], pz = ROAD + 9.5, wires = [];
  poles.forEach((x, i) => { put(C(.12, .17, 10.5, 12), wood, x, 5.25, pz, 0, (i % 2 - .5) * .02, .012 * (i % 3 - 1)); put(B(.12, .14, 2.5), wood, x, 9.5, pz); for (const z of [-1.1, .5, 1.1]) put(C(.05, .06, .2, 8), dark, x, 9.68, pz + z); if (i === 2) put(C(.3, .3, .95, 16), steel, x, 8.2, pz - .42); });
  for (let i = 0; i < poles.length - 1; i++) for (const z of [-1.1, .5, 1.1]) { const g = new THREE.TubeGeometry(new THREE.LineCurve3(new THREE.Vector3(poles[i], 9.78, pz + z), new THREE.Vector3(poles[i + 1], 9.78, pz + z)), 24, .022, 4); wires.push(g); }
  const wm = new THREE.Mesh(mergeGeometries(wires), windy(std('#0a0b0c', .6), W, `float sp=sin(uv.x*3.14159); float gg=gustAt(wp.xz); wp.y-=sp*1.05-sp*.12*sin(uTime*2.3+wp.z*4.+root.x); wp.z+=sp*(.55*gg*sin(uTime*1.7+wp.z*3.+wp.x*.02)+.5*uDir.y); wp.x+=sp*.2*gg*sin(uTime*2.9);`)); wm.material.defines = { USE_UV: '' }; scene.add(wm);

  for (const [mat, list] of bins) { const m = new THREE.Mesh(mergeGeometries(list), mat); scene.add(m); }

  // ---- your car, under its cover
  const car = model('covered_car', 6.4, 4.1, 0), bb = new THREE.Box3().setFromObject(car), sz2 = bb.getSize(new THREE.Vector3());
  if (!bb.isEmpty()) { car.rotation.y = (sz2.x > sz2.z ? Math.PI / 2 : 0) + .4; solid(5.0, 2.0, 7.8, 6.2); }
  car.traverse(m => { if (m.isMesh) { m.material = m.material.clone(); m.material.color.setScalar(2.1); m.material.roughness = .38; windy(m.material, W, `float cg=gustAt(wp.xz); float fl=smoothstep(.15,.7,wp.y)*(.35+cg); vec3 cq=wp.xyz*3.1-vec3(uDir.x,0.,uDir.y)*uTime*9.; wp.xyz+=normalize(mat3(modelMatrix)*objectNormal)*fl*.013*(sin(cq.x+cq.y*1.7)+sin(cq.z*1.9-cq.y)+.6*sin(cq.x*2.7+cq.z*2.1));`); } });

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
    const side = r(), x = side < .55 ? (r() - .5) * 190 : (r() < .5 ? -1 : 1) * (38 + r() * 40), z = side < .3 ? -27 - r() * 34 : side < .55 ? ROAD + 18 + r() * 40 : -30 + r() * 72;
    if (z > ROAD - 8 && z < ROAD + 14) continue; if (spots.every(q => (q[0] - x) ** 2 + (q[1] - z) ** 2 > 22)) spots.push([x, z, .8 + r() * .65, r() * 6.28]);
  }
  [tree(11), tree(523), tree(8081)].forEach((g, k) => { const list = spots.filter((_, i) => i % 3 === k);
    g.forEach((geo, j) => { const m = new THREE.InstancedMesh(geo, j ? leafM : barkM, list.length), M = new THREE.Matrix4(); list.forEach(([x, z, sc, a], i) => m.setMatrixAt(i, M.makeRotationY(a).scale(new THREE.Vector3(sc, sc * (1 + .12 * k), sc)).setPosition(x, -.05, z))); m.frustumCulled = false; scene.add(m); }); });

  // ---- grass: the clearest place to watch a gust arrive
  const NB = 150000, gg = new THREE.InstancedBufferGeometry(), aP = new Float32Array(NB * 4);
  gg.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, 0, 0, 1, 0, 0, -.75, .45, 0, .75, .45, 0, 0, 1, 0]), 3)); gg.setIndex([0, 1, 2, 1, 3, 2, 2, 3, 4]);
  for (let i = 0; i < NB;) { const a = r(), n2 = r();
    let x, z; if (a < .62) { x = -30 + r() * 68; z = -20 + r() * 63; } else if (a < .80) { x = (r() - .5) * 120; z = ROAD + 4.7 + n2 * n2 * 26; } else if (a < .92) { x = (r() < .5 ? -30 - n2 * n2 * 24 : 38 + n2 * n2 * 20); z = -22 + r() * 65; } else { x = (r() - .5) * 90; z = -20 - n2 * 18; }
    const cx = x - 13 - 1.6 * Math.sin((z - 15) * .105);
    if ((x > -5.3 && x < 20.3 && z > 0 && z < 15.3) || (Math.abs(cx) < 2.8 + 4 * Math.max(0, Math.min(1, (z - 38) / 7)) && z > 14 && z < 46) || (x > PORCH.x0 - .1 && x < PORCH.x1 + .1 && z > PORCH.z0 && z < PORCH.z1 + .2) || Math.hypot(x - TOWER.x, z - TOWER.z) < 4.2 || Math.abs(z - ROAD) < 4.5) continue;
    aP.set([x, z, r(), r()], i * 4); i++; }
  gg.setAttribute('aP', new THREE.InstancedBufferAttribute(aP, 4)); gg.instanceCount = NB;
  const grass = new THREE.Mesh(gg, new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { ...W.U, uPix: { value: .001 } }, vertexShader: `attribute vec4 aP; uniform float uPix; varying vec3 vC; ${GUST_GLSL}${LIGHT_GLSL}
void main(){ vec2 q=aP.xy; float g=gustAt(q), y=position.y; float n=textureLod(tNoise,q/17.,0.).a, H=(.26+.50*aP.z*aP.z+.40*n)*mix(.62,1.15,smoothstep(16.,34.,length(q-vec2(4.,-2.)))); vec3 b=vec3(q.x,0.,q.y); float d=distance(b,cameraPosition);
  float a=aP.w*6.283; vec2 lean=vec2(cos(a),sin(a))*.35+uDir*(.25+1.15*g+.22*g*sin(uTime*(6.+4.*aP.z)+q.x*2.+a))*min(uWind*.085,1.7);
  float l=length(lean); vec2 dn=lean/max(l,.001); float th=min(l*y*1.05,1.45);
  vec3 p=b+vec3(dn.x*sin(th),cos(th),dn.y*sin(th))*y*H; vec3 v=normalize(p-cameraPosition), sd=normalize(vec3(-v.z,0.,v.x));
  p+=sd*position.x*max(.013+.010*aP.z,d*uPix*.8)*(1.-.35*y);
  vec3 E=mix(uAmb,uZen,.45)*(.30+.70*y), L; for(int i=0;i<LAMPS;i++) E+=lampE(i,p,L)*(.35+.4*y);
  vec3 c=mix(vec3(.070,.095,.036),vec3(.20,.185,.085),clamp(aP.z*.7+n*.5-.15,0.,1.)); c*=.5+.8*y; c+=vec3(.055,.065,.06)*smoothstep(.55,1.2,g)*y;
  vC=c*E*1.35; gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); }`, fragmentShader: `precision highp float; varying vec3 vC; void main(){ gl_FragColor=vec4(vC,1.); }` }));
  grass.frustumCulled = false; scene.add(grass);

  // ---- lights shared by the built-in materials and the custom shaders
  const warm = [1, .93, .80], sod = [1, .50, .16], set = (i, p, d, c, k) => { W.U.uLampP.value[i].set(...p); W.U.uLampD.value[i].set(...d); W.lampBase[i] = c.map(v => v * k); };
  set(0, [0, 2.72, -1.2], [0, -1, 0, .02], warm, 2.7); set(1, [-8.6, 2.72, -1.2], [0, -1, 0, .02], warm, 2.7);
  set(2, L1, [0, -1, 0, .15], sod, 30); set(3, [TOWER.x, 12.6, TOWER.z], [1, 0, 0, .90], [.80, .92, 1], 3200);         // 3 is the rotating beacon
  set(4, [TOWER.x, 9.2, TOWER.z], [0, 1, 0, -.62], [1, .78, .48], 13); set(5, [TOWER.x, 1.9, TOWER.z + 3.4], [0, -.2, .98, .35], [1, .74, .42], 5);
  for (const [y, k, d, o] of [[3.3, 5.5, 9, 0], [9.6, 6.5, 7, 0], [5.9, 5.5, 8, 5.3], [5.9, 3.5, 8, 5.31]]) { const l = new THREE.PointLight(o ? '#ffdcae' : '#ffdfb8', k * Math.PI, d, 1.6); l.position.set(TOWER.x + (o > 5.3 ? 3.7 : 0), y, TOWER.z + (o > 5.3 ? 3.7 : o)); scene.add(l); updates.push(() => l.intensity = k * Math.PI * (.45 + .55 * W.lampK)); }
  const hemi = new THREE.HemisphereLight(0xffffff, 0x000000, Math.PI); scene.add(hemi);
  const bulbs = W.lampBase.map((_, i) => { const p = W.U.uLampP.value[i], d = W.U.uLampD.value[i], l = i !== 4 ? new THREE.SpotLight(0xffffff, 1, 0, Math.min(1.5, Math.acos(Math.max(d.w, .03))), .7, 2) : null; if (!l) return null; l.position.copy(p); if (l.target) { l.target.position.set(p.x + d.x, p.y + d.y, p.z + d.z); scene.add(l.target); } scene.add(l); return l; });
  const bolt = new THREE.DirectionalLight(0xcfdcff, 0); scene.add(bolt, bolt.target);
  updates.push(() => {
    const U = W.U; hemi.color.setRGB(...U.uZen.value.toArray().map((v, i) => v * .5 + U.uAmb.value.toArray()[i] * .5)); hemi.groundColor.copy(hemi.color).multiplyScalar(.35);
    const ba = W.beacon ? W.time * (W.calmFlash ? 0 : 1.05) : 0; U.uLampD.value[3].set(Math.cos(ba), -.035, Math.sin(ba), .90); if (!W.beacon) U.uLampC.value[3].set(0, 0, 0); bulbs[3].target.position.set(TOWER.x + Math.cos(ba) * 10, 12.25, TOWER.z + Math.sin(ba) * 10);
    bulbs.forEach((l, i) => { if (!l) return; const c = U.uLampC.value[i]; l.color.setRGB(c.x, c.y, c.z); l.intensity = Math.PI; });
    bolt.position.copy(U.uFlashDir.value).multiplyScalar(100).setY(60); bolt.intensity = U.uFlash.value * 1.6;
    glow.forEach(([m, c]) => m.color.copy(c).multiplyScalar(.35 + .65 * W.lampK));
  });
  return { scene, solids, grass, water: station.water, update: dt => updates.forEach(f => f(dt)) };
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
