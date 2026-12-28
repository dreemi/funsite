// The place around the station: your car, the drive, instruments, wires, a field and trees.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { GUST_GLSL, LIGHT_GLSL, TOWER, PORCH, ROAD, SURGE } from './weather.js';
import { buildStation } from './station.js';
import { giMaterial, GI_GLSL } from './gi.js';
import { bakeImpostor, plantImpostors, FADE_GLSL } from './forest.js';
import { hillAt } from './ground.js';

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

const SUN_GLSL = `
#include <packing>
uniform sampler2D tBolt; uniform mat4 uBoltM; uniform vec3 uBoltC, uSun; uniform float uClear, uWarm;
float sunAt(vec3 p){ if(uClear<.02) return 1.; vec3 q=(uBoltM*vec4(p,1.)).xyz; if(q.x<0.||q.y<0.||q.x>1.||q.y>1.) return 1.; return step(q.z-.0016,unpackRGBAToDepth(textureLod(tBolt,q.xy,0.))); }
`;

// Lay a texture over any shape at true scale: each face is mapped from the direction it faces.
function boxUV(g, k) {
  const p = g.attributes.position, uv = new Float32Array(p.count * 2), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3();
  for (let i = 0; i < p.count; i += 3) {
    a.fromBufferAttribute(p, i); b.fromBufferAttribute(p, i + 1); c.fromBufferAttribute(p, i + 2); n.crossVectors(b.sub(a), c.sub(a)); const x = Math.abs(n.x), y = Math.abs(n.y), z = Math.abs(n.z);
    for (let j = i; j < i + 3; j++) { const X = p.getX(j), Y = p.getY(j), Z = p.getZ(j), q = y >= x && y >= z ? (x > z ? [Z, X] : [X, Z]) : x > z ? [Z, Y] : [X, Y]; uv[j * 2] = q[0] / k; uv[j * 2 + 1] = q[1] / k; }
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
}

const LOW = .42;                                       // the stair candle, next to the one upstairs. Baked in: retrace the light if you change it

export function makeWorld(renderer, W, tex, glb) {
  const scene = new THREE.Scene(), solids = [], updates = [], far = [];
  scene.fog = new THREE.FogExp2(0, 0);                 // only used while drawing the reflection
  const std = (c, r = .5, m = 0, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m, ...o });
  const glow = [];                                     // emissive things that follow the lamp level
  const lit = (c, k, o = {}) => { const m = new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k), ...o }); glow.push([m, m.color.clone()]); return m; };
  const bins = new Map();
  const put = (geo, mat, x = 0, y = 0, z = 0, ry = 0, rx = 0, rz = 0) => {
    const own = geo.userData.uv; geo = geo.index ? geo.toNonIndexed() : geo; for (const k of Object.keys(geo.attributes)) if (!['position', 'normal', 'uv'].includes(k)) geo.deleteAttribute(k);
    geo.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')).setPosition(x, y, z));
    if (mat.userData.k && !own) boxUV(geo, mat.userData.k);
    if (!bins.has(mat)) bins.set(mat, []); bins.get(mat).push(geo);
  };
  const B = (w, h, d) => new THREE.BoxGeometry(w, h, d);
  const plane = (w, h) => new THREE.PlaneGeometry(w, h);
  const solid = (x0, z0, x1, z1, floor = 0) => solids.push([x0, z0, x1, z1, floor]);

  const model = (n, x, z, ry, s = 1) => { const o = glb[n] ? glb[n].clone(true) : new THREE.Group(); o.position.set(x, 0, z); o.rotation.y = ry; o.scale.setScalar(s); o.traverse(m => { if (m.isMesh) m.material.roughness = Math.min(m.material.roughness, .6); }); scene.add(o); return o; };
  const station = buildStation(W, tex, glb, { put, std, canvasTex, FONT, B, plane, solid, scene, updates, model });

  // ---- utility line: scanned poles, with wires that swing
  const poles = [-105, -70, -35, 0, 35, 70, 105], pz = ROAD + 9.5, wires = [], ps = 1.55;
  for (const x of poles) { const o = model('modular_electricity_poles', x, pz, 0, ps), n = o.children.length ? new THREE.Box3().setFromObject(o) : null; if (n && !n.isEmpty()) { const c = (n.min.x + n.max.x) / 2 - x; far.push(o); o.children.forEach(k => k.position.x -= c / ps); o.rotation.y = Math.PI / 2; } }
  for (let i = 0; i < poles.length - 1; i++) for (const z of [-.82, .30, .82]) wires.push(new THREE.TubeGeometry(new THREE.LineCurve3(new THREE.Vector3(poles[i], 5.86 * ps, pz + z), new THREE.Vector3(poles[i + 1], 5.86 * ps, pz + z)), 24, .016, 4));
  const wm = new THREE.Mesh(mergeGeometries(wires), windy(std('#0a0b0c', .6), W, `float sp=sin(uv.x*3.14159); float gg=gustAt(wp.xz); wp.y-=sp*1.05-sp*.12*sin(uTime*2.3+wp.z*4.+root.x); wp.z+=sp*(.55*gg*sin(uTime*1.7+wp.z*3.+wp.x*.02)+.5*uDir.y); wp.x+=sp*.2*gg*sin(uTime*2.9);`)); wm.material.defines = { USE_UV: '' }; scene.add(wm);

  for (const [mat, list] of bins) { const m = new THREE.Mesh(mergeGeometries(list), mat); scene.add(m); }

  // ---- your car, under its cover
  // nose in beside the tower, trunk to the road
  const car = model('covered_car', 7.6, -5.4, Math.PI), bb = new THREE.Box3().setFromObject(car);
  if (!bb.isEmpty()) { solid(6.5, -7.8, 8.7, -3.0); }
  car.traverse(m => { if (m.isMesh) { m.material = m.material.clone(); m.material.color.setScalar(3); m.material.roughness = .38; windy(m.material, W, `float cg=gustAt(wp.xz); float fl=smoothstep(.15,.7,wp.y)*(.35+cg); vec3 cq=wp.xyz*3.1-vec3(uDir.x,0.,uDir.y)*uTime*9.; wp.xyz+=normalize(mat3(modelMatrix)*objectNormal)*fl*.013*(sin(cq.x+cq.y*1.7)+sin(cq.z*1.9-cq.y)+.6*sin(cq.x*2.7+cq.z*2.1));`); } });

  // ---- trees: scanned trunks and branches, trimmed down, with leaf cards cut from scanned leaves
  const dull = m => { m.userData.dull = 1; return m; }, sway = flutter => `float hh=max(local.y,0.)*length(instanceMatrix[1].xyz); float gg=gustAt(root.xz-uDir*hh*.4); float ph=root.x*1.3+root.z*.7;
 float bend=pow(hh/9.,1.6)*(.25+1.5*gg*gg)*uWind*.075*(1.+.22*sin(uTime*1.9+ph)+.10*sin(uTime*4.3+ph)); wp.xz+=uDir*bend; wp.y-=bend*bend*.10;` +
    (flutter ? `vec3 fq=local*2.3+vec3(ph); float am=(.05+.17*gg)*min(uWind*.09,1.4); wp.xyz+=am*vec3(sin(uTime*11.+fq.x*3.+fq.y),sin(uTime*13.+fq.z*3.)*.7,sin(uTime*9.7+fq.y*3.));` : '');
  // near trees are real, far ones are cards (forest.js); between these two distances one dissolves into the other
  const NEAR = [70, 79], lod = (m, leaf) => { const o = m.onBeforeCompile, k = m.customProgramCacheKey(); m.onBeforeCompile = (q, r2) => { o.call(m, q, r2); q.vertexShader = q.vertexShader.replace('#include <common>', '#include <common>\nvarying float vFar; uniform vec3 uEye;'); q.fragmentShader = q.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vFar;\n' + FADE_GLSL).replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
 { float f=smoothstep(${NEAR[0]}.,${NEAR[1]}.,vFar); if(f>0.&&grain(gl_FragCoord.xy)<f) discard; }`); if (leaf) q.fragmentShader = q.fragmentShader.replace('#include <normal_fragment_begin>', THREE.ShaderChunk.normal_fragment_begin.replace('gl_FrontFacing ? 1.0 : - 1.0', '1.0')); }; m.customProgramCacheKey = () => k + '|lod' + !!leaf; return m; }, dist = ' vFar=distance(root.xz,uEye.xz);';
  const BARK = '#8a7f74', LEAF = '#93a874', barkM = lod(dull(windy(std(BARK, .8, 0, { map: tex.bark_c }), W, sway(false) + dist))), leafM = lod(dull(windy(std(LEAF, .92, 0, { map: tex.leaves, alphaTest: .42, side: THREE.DoubleSide }), W, sway(true) + dist)), true);
  let s = 77; const r = () => (s = (s * 16807) % 2147483647) / 2147483647, spots = [];
  // woods, thickets, open ground and the odd tree on its own: a slow noise decides which is where
  for (let i = 0; i < 9000 && spots.length < 150; i++) {
    const x = (r() - .5) * 250, z = -100 + r() * 235; if ((Math.abs(x) < 33 && z > -24 && z < ROAD + 12) || (z > ROAD - 9 && z < ROAD + 14)) continue;
    const d = THREE.MathUtils.smoothstep(W.tex(3, x / 210 + .13, z / 210 + .41) * .75 + W.tex(1, x / 70, z / 70) * .25, .46, .60), near = Math.hypot(x, z - 10) < 95; if (r() > .025 + .975 * d * (near ? 1 : .55)) continue;
    const gap = 13 - 9.6 * d; if (spots.some(q => (q[0] - x) ** 2 + (q[1] - z) ** 2 < gap * gap)) continue;
    const lone = d < .15; spots.push([x, z, lone ? .95 + r() * .4 : (r() < .3 ? .34 + r() * .25 : .62 + r() * .55), r() * 6.28]);
  }
  // and on to the horizon: thousands more, thick in the hollows of the same noise, thinning into fields
  const all = spots.map(([x, z, sc, a]) => [x, -.08, z, sc, sc * (.85 + .3 * ((x * 7.13 + z * 3.7) % 1 + 1) % 1), a]); let s2 = 4242; const r3 = () => (s2 = (s2 * 48271) % 2147483647) / 2147483647, CELL = 6.6;
  for (let gx = -640; gx < 640; gx += CELL) for (let gz = -640; gz < 640; gz += CELL) {
    const x = gx + r3() * CELL, z = gz + r3() * CELL, a = r3(), b = r3(), c = r3(), rr = Math.hypot(x, z); if (Math.hypot(x, z - 15) < 92 || rr > 640 || Math.abs(z - ROAD) < 13 || spots.some(q => (q[0] - x) ** 2 + (q[1] - z) ** 2 < 22)) continue;
    const d = THREE.MathUtils.smoothstep(W.tex(3, x / 210 + .13, z / 210 + .41) * .55 + W.tex(1, x / 70, z / 70) * .2 + W.tex(0, x / 640 + .2, z / 640) * .25, .43, .56) * (.62 + .45 * THREE.MathUtils.smoothstep(rr, 120, 260)); if (a > .014 + .80 * d) continue;
    const sc = d < .1 ? .9 + b * .4 : .55 + b * .62; all.push([x, hillAt(W, x, z) - .3, z, sc, sc * (.85 + .5 * c), c * 40]);
  }
  all.sort((p, q) => Math.hypot(p[0], p[2] - 10) - Math.hypot(q[0], q[2] - 10));       // nearest first, so hidden ones are skipped early
  const trees = [], cards = [], M0 = new THREE.Matrix4(), V0 = new THREE.Vector3(), real = []; ['tree_a', 'tree_b', 'tree_c'].forEach((n, k) => {
    // light a crown as one soft rounded mass: lean every leaf's direction outward from its middle
    glb[n]?.traverse(o => { if (!o.isMesh || !o.name.startsWith('leaves') || o.geometry.userData.bent) return; const g = o.geometry, p = g.attributes.position, q = g.attributes.normal, m = new Float32Array(p.count * 3), a = new THREE.Vector3(), b = new THREE.Vector3(); g.userData.bent = 1; g.computeBoundingBox(); const c = g.boundingBox.getCenter(new THREE.Vector3()); c.y -= 1.2;
      for (let i = 0; i < p.count; i++) { a.fromBufferAttribute(p, i).sub(c).normalize(); b.fromBufferAttribute(q, i); if (b.dot(a) < 0) b.negate(); b.lerp(a, .55).normalize().toArray(m, i * 3); } g.setAttribute('normal', new THREE.BufferAttribute(m, 3)); });
    const list = all.filter((_, i) => i % 3 === k), close = list.filter(t => Math.hypot(t[0], t[2] - 15) < 150), parts = [], ms = [];
    glb[n]?.traverse(o => { if (!o.isMesh) return; const leaf = o.name.startsWith('leaves'); parts.push({ geometry: o.geometry, map: leaf ? tex.leaves : tex.bark_c, color: leaf ? LEAF : BARK, alphaTest: leaf ? .42 : 0, oneSided: leaf }); const m = new THREE.InstancedMesh(o.geometry, leaf ? leafM : barkM, close.length); m.count = 0; ms.push(m); trees.push(m); m.frustumCulled = false; scene.add(m); });
    if (!parts.length) return; real.push([close, ms]);
    const imp = bakeImpostor(renderer, parts), card = plantImpostors(imp, list, { uniforms: W.U, near: NEAR, eye: 'uEye', keyDir: 'uBoltD', pars: `uniform vec3 uEye,uBoltD,uBoltC; ${GUST_GLSL}${LIGHT_GLSL}${GI_GLSL}`,
      move: 'float gg=gustAt(root.xz-uDir*hh*.4), ph=root.x*1.3+root.z*.7, bend=pow(hh/9.,1.6)*(.25+1.5*gg*gg)*uWind*.075*(1.+.22*sin(uTime*1.9+ph)+.10*sin(uTime*4.3+ph)); wp.xz+=uDir*bend; wp.y-=bend*bend*.10;',
      light: 'float e=max(uOpen.x+2.*dot(uOpen.yzw,n),uOpen.x*.12); col=alb*(mix(uAmb,uZen,.35)*lift(e)*sky+uBoltC*1.25*max(dot(n,uBoltD),0.)*through)*(1.-.12*uRain)+uBoltC*.018*max(dot(n,uBoltD),0.)*through;', density: .27 });
    card.userData = { count: list.length, trimmed: imp.trimmed }; cards.push(card); far.push(card); scene.add(card);
  });
  // which trees are close enough to be real? checked again every few steps you take
  const lastAt = new THREE.Vector3(1e6, 0, 0); updates.push(() => { const e = W.U.uEye.value; if (Math.hypot(e.x - lastAt.x, e.z - lastAt.z) < 2.5) return; lastAt.copy(e);
    for (const [list, ms] of real) { let n = 0; for (const [x, y, z, sc, sy, a] of list) if (Math.hypot(x - e.x, z - e.z) < NEAR[1] + 3) { M0.makeRotationY(a).scale(V0.set(sc, sy, sc)).setPosition(x, y, z); ms.forEach(m => m.setMatrixAt(n, M0)); n++; } ms.forEach(m => { m.count = n; m.instanceMatrix.needsUpdate = true; }); } });

  // ---- grass: the clearest place to watch a gust arrive
  const NB = 150000, gg = new THREE.InstancedBufferGeometry(), aP = new Float32Array(NB * 4);
  gg.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, 0, 0, 1, 0, 0, -.92, .36, 0, .92, .36, 0, -.62, .70, 0, .62, .70, 0, 0, 1, 0]), 3)); gg.setIndex([0, 1, 2, 1, 3, 2, 2, 3, 4, 3, 5, 4, 4, 5, 6]);
  for (let i = 0; i < NB;) { const a = r(), n2 = r();
    let x, z; if (a < .62) { x = -30 + r() * 68; z = -20 + r() * 63; } else if (a < .80) { x = (r() - .5) * 120; z = ROAD + 4.7 + n2 * n2 * 26; } else if (a < .92) { x = (r() < .5 ? -30 - n2 * n2 * 24 : 38 + n2 * n2 * 20); z = -22 + r() * 65; } else { x = (r() - .5) * 90; z = -20 - n2 * 18; }
    const cx = x - 13 - 1.6 * Math.sin((z - 15) * .105);
    if ((x > -5.3 && x < 20.3 && z > 0 && z < 15.3) || (x > 4.6 && x < 10.4 && z > -9.6 && z < 1) || (Math.abs(cx) < 2.8 + 4 * Math.max(0, Math.min(1, (z - 38) / 7)) && z > 14 && z < 46) || (x > PORCH.x0 - .1 && x < PORCH.x1 + .1 && z > PORCH.z0 && z < PORCH.z1 + .2) || Math.hypot(x - TOWER.x, z - TOWER.z) < 4.2 || Math.abs(z - ROAD) < 4.5) continue;
    aP.set([x, z, r(), r()], i * 4); i++; }
  gg.setAttribute('aP', new THREE.InstancedBufferAttribute(aP, 4)); gg.instanceCount = NB;
  const grass = new THREE.Mesh(gg, new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { ...W.U, uPix: { value: .001 }, tB: { value: tex.blade } }, vertexShader: `attribute vec4 aP; uniform float uPix; varying vec3 vC; varying vec2 vB; ${GUST_GLSL}${LIGHT_GLSL}${GI_GLSL}${SUN_GLSL}
void main(){ vec2 q=aP.xy; float g=gustAt(q), y=position.y; float n=textureLod(tNoise,q/17.,0.).a, H=(.42+.72*aP.z*aP.z+.62*n)*mix(.55,1.2,smoothstep(11.,30.,length(q-vec2(2.,-2.)))); vec3 b=vec3(q.x,0.,q.y); float d=distance(b,cameraPosition);
  float a=aP.w*6.283; vec2 lean=vec2(cos(a),sin(a))*.35+uDir*(.25+1.15*g+.22*g*sin(uTime*(6.+4.*aP.z)+q.x*2.+a))*min(uWind*.085,1.7);
  float l=length(lean); vec2 dn=lean/max(l,.001); float th=min(l*y*1.05,1.45);
  vec3 p=b+vec3(dn.x*sin(th),cos(th),dn.y*sin(th))*y*H; vec3 v=normalize(p-cameraPosition), sd=normalize(vec3(-v.z,0.,v.x));
  p+=sd*position.x*max(.009+.009*aP.z,d*uPix*.8)*(1.-.35*y);
  vec3 E=mix(uAmb,uZen,.45)*(.22+.78*y)*skyE(p+vec3(0.,.1,0.),vec3(0.,1.,0.))/uLift, L; for(int i=0;i<LAMPS;i++) E+=lampE(i,p,L)*(.35+.4*y); if(uSurge>0.) E+=surgeE(p,vec3(0.))*(.25+.9*y);
  // living, tired, straw and dead, in drifts across the field and mixed blade by blade
  float k1=textureLod(tNoise,q/61.+.2,0.).a, k2=textureLod(tNoise,q/9.+.7,0.).g, dry=clamp((k1-.42)*1.9+(k2-.5)*.9+(aP.w-.5)*1.15+.42,0.,1.);
  vec3 c=mix(vec3(.105,.165,.050),vec3(.215,.225,.082),smoothstep(0.,.42,dry)); c=mix(c,vec3(.50,.39,.185),smoothstep(.40,.74,dry)); c=mix(c,vec3(.27,.175,.10),smoothstep(.80,1.,dry)); c=mix(c,vec3(.46,.36,.18),smoothstep(.55,1.,y)*.55);
  c*=(.35+.95*y)*(.75+.5*aP.z)*2.3; c+=vec3(.06,.07,.07)*smoothstep(.55,1.2,g)*y; E+=uBoltC*mix(.7,.065,uClear)*(.20+.55*y+uClear*2.0*y*pow(max(dot(v,uSun),0.),3.))*sunAt(p);
  vB=vec2(.5+.42*position.x+(position.y>.9?.3*(aP.w-.5):0.),y); vC=c*E*mix(vec3(1.35),vec3(1.30,1.0,.62),uClear*uWarm); gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); }`, fragmentShader: `precision highp float; varying vec3 vC; varying vec2 vB; uniform sampler2D tB; void main(){ gl_FragColor=vec4(vC*(.35+.65*texture2D(tB,vB).g/.15),1.); }` }));
  grass.frustumCulled = false; scene.add(grass);
  // taller stems gone to seed, cut from scans, standing above the rest
  const NS = 11000, sg = new THREE.InstancedBufferGeometry(), pl = new THREE.PlaneGeometry(1, 1, 1, 4).translate(0, .5, 0), aQ = []; sg.index = pl.index; sg.setAttribute('position', pl.attributes.position); sg.setAttribute('uv', pl.attributes.uv);
  for (let i = 0; i < NB && aQ.length < NS * 4; i++) { const x = aP[i * 4], z = aP[i * 4 + 1]; if (Math.hypot(x - 2, z + 2) > 15 && W.tex(2, x / 23, z / 23) + r() * .5 > .72) aQ.push(x, z, r(), r()); }
  sg.setAttribute('aP', new THREE.InstancedBufferAttribute(new Float32Array(aQ), 4)); sg.instanceCount = aQ.length / 4;
  const stems = new THREE.Mesh(sg, new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { ...W.U, tB: { value: tex.seed } }, vertexShader: `attribute vec4 aP; varying vec3 vC; varying vec2 vB; ${GUST_GLSL}${LIGHT_GLSL}${GI_GLSL}${SUN_GLSL}
void main(){ vec2 q=aP.xy; float g=gustAt(q), y=position.y, H=.95+.75*aP.z; vec3 b=vec3(q.x,0.,q.y); float a=aP.w*6.283; vec2 lean=vec2(cos(a),sin(a))*.16+uDir*(.16+.85*g+.20*g*sin(uTime*(5.+3.*aP.z)+q.x*2.+a))*min(uWind*.085,1.7);
  float l=length(lean); vec2 dn=lean/max(l,.001); float th=min(l*y*1.05,1.4); vec3 p=b+vec3(dn.x*sin(th),cos(th),dn.y*sin(th))*y*H, v=normalize(p-cameraPosition); p+=normalize(vec3(-v.z,0.,v.x))*position.x*H*.125;
  vec3 E=mix(uAmb,uZen,.45)*(.4+.6*y)*skyE(p+vec3(0.,.1,0.),vec3(0.,1.,0.))/uLift+uBoltC*mix(.8,.09,uClear)*(.45+uClear*1.4*pow(max(dot(v,uSun),0.),3.))*sunAt(p); if(uSurge>0.) E+=surgeE(p,vec3(0.)); vC=E*mix(vec3(1.25,1.1,.85),vec3(.75,.6,.45),aP.w); vB=vec2((floor(aP.z*3.99)+uv.x)*.25,uv.y); gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); }`,
    fragmentShader: `precision highp float; varying vec3 vC; varying vec2 vB; uniform sampler2D tB; void main(){ vec4 t=texture2D(tB,vB,-.7); if(t.a<.38) discard; gl_FragColor=vec4(vC*t.rgb*1.5,1.); }` }));
  stems.frustumCulled = false; scene.add(stems); far.push(stems);

  // ---- lights shared by the built-in materials and the custom shaders
  W.U.uLampP.value[0].copy(station.candle); W.U.uLampD.value[0].set(0, .94, .34, -.42); W.lampBase[0] = [.30, .135, .04];   // the candle: the only light the rain can catch
  const cp = station.candle, lan = new THREE.PointLight('#ffb468', 1, 14, 2), warm = new THREE.Vector3(...lan.color.toArray()); lan.position.copy(cp); scene.add(lan);
  lan.castShadow = true; lan.shadow.mapSize.set(512, 512); lan.shadow.camera.near = .04; lan.shadow.bias = -.004; lan.shadow.normalBias = .012; lan.shadow.radius = 3; lan.shadow.autoUpdate = false; lan.shadow.needsUpdate = true;
  const cq = station.candleB, low = new THREE.PointLight('#ffb468', 1, 9, 2); low.position.copy(cq); scene.add(low); low.castShadow = true; low.shadow.copy(lan.shadow); low.shadow.autoUpdate = false; low.shadow.needsUpdate = true; let tock = 0;      // just enough to find the stairs by
  const bolt = new THREE.DirectionalLight(0xcfdcff, 0); scene.add(bolt, bolt.target); bolt.target.position.set(-2, 2, -2); const lastSun = new THREE.Vector3(); let tick = 0, wasSunny = false, burning = false;
  bolt.castShadow = true; bolt.shadow.mapSize.set(2048, 2048); Object.assign(bolt.shadow.camera, { left: -30, right: 30, top: 24, bottom: -24, near: 5, far: 220 }); bolt.shadow.bias = -.0006; bolt.shadow.normalBias = .04; bolt.shadow.autoUpdate = false; bolt.shadow.needsUpdate = true;
  W.U.uBoltM.value = bolt.shadow.matrix;
  updates.push(() => {
    const U = W.U, k = .23 * Math.PI * W.flick * (.3 + .7 * W.lampK), t = W.time; lan.intensity = k; low.intensity = k * LOW; U.uLift.value = (1.3 + 3.1 * THREE.MathUtils.smoothstep(W.live.time, .1, .55)) * (1 - U.uClear.value) + (1.25 + 3.1 * THREE.MathUtils.smoothstep(W.live.time, .36, .75)) * U.uClear.value; U.uCandle.value.copy(warm).multiplyScalar(k);
    // after a direct hit both candles' lights are borrowed: moved to the middle of the rooms and turned up a thousandfold
    const on = W.surge > 0; if (on !== burning) { burning = on; if (on) { lan.position.set(...SURGE.a); low.position.set(...SURGE.b); } else { lan.position.copy(cp); low.position.copy(cq); } for (const l of [lan, low]) { l.color.set(on ? '#ecf5ff' : '#ffb468'); l.distance = on ? SURGE.far : l === lan ? 14 : 9; l.shadow.needsUpdate = true; } }
    if (on) lan.intensity = low.intensity = W.surge * SURGE.power * Math.PI; U.tSgA.value = lan.shadow.map?.texture || null; U.tSgB.value = low.shadow.map?.texture || null; station.blaze.visible = on || t < 1;
    // the flame leans in the draught, so the shadows in the glass room breathe with it
    if (!on && W.inCab && !W.calmFlash && (tick = (tick + 1) % 2) === 0) { lan.position.set(cp.x + .010 * Math.sin(t * 2.3) + .004 * Math.sin(t * 11), cp.y + .006 * (W.flick - .85) * 6, cp.z + .009 * Math.sin(t * 1.7 + 1)); lan.shadow.needsUpdate = true; }
    if (!on && W.inHall && !W.calmFlash && (tock = (tock + 1) % 3) === 0) { low.position.set(cq.x + .009 * Math.sin(t * 1.9 + 2) + .003 * Math.sin(t * 9.7), cq.y, cq.z + .008 * Math.sin(t * 1.5)); low.shadow.needsUpdate = true; }
    // each strike throws its own shadows, from wherever it hit
    if (W.struck) { W.struck = false; bolt.shadow.needsUpdate = true; }
    const C = U.uClear.value, sunny = C > .02 && U.uFlash.value < .01, d = U.uBoltD.value.copy(sunny ? U.uSun.value : U.uFlashDir.value); if (!sunny) d.setY(.62); d.normalize(); bolt.position.copy(bolt.target.position).addScaledVector(d, 100);
    if (sunny) { bolt.color.setRGB(...W.sun); bolt.intensity = Math.PI * C * C; U.uBoltC.value.set(...W.sun).multiplyScalar(C * C); } else { bolt.color.setRGB(.62, .72, 1); bolt.intensity = U.uFlash.value * .42 * Math.PI * (.35 + W.live.time); U.uBoltC.value.set(.62, .72, 1).multiplyScalar(bolt.intensity / Math.PI); }
    if (sunny !== wasSunny || (sunny && lastSun.distanceTo(d) > .004)) { wasSunny = sunny; lastSun.copy(d); const hi = THREE.MathUtils.smoothstep(d.y, .15, .7); const c = bolt.shadow.camera; c.left = sunny ? -46 : -30; c.right = sunny ? 46 : 30; c.top = sunny ? 34 + 12 * hi : 24; c.bottom = sunny ? -14 - 32 * hi : -24; c.updateProjectionMatrix(); bolt.shadow.needsUpdate = true; }
    U.tBolt.value = bolt.shadow.map?.texture || null;
    trees.forEach(m => m.castShadow = bolt.shadow.needsUpdate);
    glow.forEach(([m, c]) => m.color.copy(c).multiplyScalar(.35 + .65 * W.lampK));
  });
  // everything solid casts and receives; pale things finally have a dark side
  const skip = new Set(); scene.traverse(o => { if (o.userData.noShadow) o.traverse(c => skip.add(c)); });
  scene.traverse(o => { if (!o.isMesh || !o.material.isMeshStandardMaterial) return; giMaterial(o.material, W); const s = !o.material.transparent && !skip.has(o) && !trees.includes(o) && o !== wm; o.castShadow = s; o.receiveShadow = !o.material.transparent; });
  return { scene, solids, grass, trees, cards, wires: wm, lights: [lan, low, bolt], candle: cp, candleB: cq, LOW, water: station.water, shine: station.shine, props: station.props, far, update: dt => updates.forEach(f => f(dt)) };
}

// Low storm cloud, two decks sliding with the wind, lit from inside by lightning
export function makeSky(W) {
  const m = new THREE.Mesh(new THREE.SphereGeometry(800, 32, 20), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, uniforms: W.U,
    vertexShader: `varying vec3 vD; void main(){ vD=position; vec4 p=projectionMatrix*viewMatrix*vec4(position+cameraPosition,1.); gl_Position=p.xyww; }`,
    fragmentShader: `precision highp float; varying vec3 vD; uniform vec3 uHor,uFlashDir,uSun; uniform float uFlash,uClear; uniform vec3 uSunSky,uMoon,uSkyW; ${GUST_GLSL}${LIGHT_GLSL}
float hash(vec2 p){ vec3 a=fract(p.xyx*vec3(.1031,.1030,.0973)); a+=dot(a,a.yzx+33.33); return fract((a.x+a.y)*a.z); }
void main(){ vec3 d=normalize(vD); float y=max(d.y,0.); vec2 p=windUV(d.xz)/(y+.11); float a=uTime*uWind*.0011;
  float n1=texture2D(tNoise,p*.055-vec2(a,0.)).a; vec2 w=vec2(n1-.5)*.09; float n2=texture2D(tNoise,p*.13+w-vec2(a*1.9,0.)).b, n3=texture2D(tNoise,p*.36+w*2.-vec2(a*3.1,.02)).b;
  float c=n1*.50+n2*.33+n3*.17; float k=smoothstep(.28,.72,c); vec3 lo=uZen*.55, hi=mix(uZen,uHor,.55)*1.12; vec3 col=mix(hi,lo,k);
  float scud=smoothstep(.56,.75,texture2D(tNoise,p*.21-vec2(a*4.6,.1)).b*.7+n3*.3); col=mix(col,uZen*.42,scud*.55);
  col=mix(col,uHor*.34,exp(-y*5.)); float t=max(dot(d,uFlashDir),0.); col+=uFlash*vec3(.62,.72,1.)*(.10+1.5*pow(t,7.))*(.35+k*.9)*(.35+uHor.g*1.5);
  if(uClear>.001){
    // open evening sky: warm at the sun, violet away from it, thin cloud lit from below
    float mu=dot(d,uSunSky), side=.5+.5*dot(normalize(d.xz+vec2(1e-4)),normalize(uSunSky.xz)); vec3 hor=mix(vec3(.40,.31,.36),vec3(1.05,.56,.25),side*side), e=mix(hor,vec3(.36,.36,.42),smoothstep(0.,.20,y)); e=mix(e,vec3(.10,.165,.30),smoothstep(.10,.75,y));
    vec2 q=vec2(d.x,d.z)/(y+.10); float t0=uTime*.0016, a1=texture2D(tNoise,q*vec2(.050,.105)+vec2(t0,.1)).a, a2=texture2D(tNoise,q*vec2(.15,.36)+a1*.12+vec2(t0*1.7,.4)).b, a3=texture2D(tNoise,q*vec2(.5,1.3)+a2*.1).b;
    float cl=smoothstep(.50,.80,a1*.55+a2*.32+a3*.13)*smoothstep(.015,.10,y)*(1.-.55*smoothstep(.35,.9,y)); vec3 lit=mix(vec3(.30,.25,.33),vec3(1.45,.74,.40),pow(max(side,0.),1.6)*(1.-.45*smoothstep(.1,.6,y)));
    float Wd=uSkyW.x, Wt=uSkyW.y, Wn=uSkyW.z;                // how much day, dusk and night
    if(Wd>0.){ e=mix(e,mix(vec3(.62,.76,.92),vec3(.10,.24,.60),pow(smoothstep(-.02,.75,y),.6)),Wd); lit=mix(lit,vec3(1.25,1.24,1.22)*(.72+.4*a2),Wd); }
    e+=mix(vec3(1.25,.60,.22),vec3(.42,.40,.34),Wd)*(.34*pow(max(mu,0.),7.)+.75*pow(max(mu,0.),70.)); 
    if(Wt>0.){ vec3 k=mix(vec3(1.),mix(vec3(.050,.058,.125),vec3(.34,.15,.115),pow(side,2.5)*exp(-y*4.5)),Wt); e*=k; lit*=mix(vec3(1.),mix(vec3(.05,.045,.085),vec3(.17,.066,.072),pow(side,2.)),Wt); }
    if(Wn>0.){ float mm=dot(d,uMoon); vec3 q3=normalize(d); vec2 sp=vec2(atan(q3.z,q3.x)*190./6.28318*max(.15,sqrt(1.-q3.y*q3.y)),asin(clamp(q3.y,-1.,1.))*60.); sp=vec2(q3.x,q3.z)/(1.+q3.y)*88.; vec2 si=floor(sp), sf=fract(sp)-.5; float h=hash(si), r2=length(sf-(vec2(hash(si+3.1),hash(si+7.7))-.5)*.7), star=smoothstep(.055+.05*fract(h*97.),0.,r2)*step(.55,h)*pow(fract(h*31.),5.)*(.75+.25*sin(uTime*(2.+5.*h)+h*40.));
      vec3 nt=mix(vec3(.0105,.0135,.0215),vec3(.0028,.0042,.0105),smoothstep(0.,.55,y))+vec3(.55,.62,.80)*star*smoothstep(.02,.25,y)*.9+vec3(.030,.036,.050)*(pow(max(mm,0.),18.)*.5+pow(max(mm,0.),300.)*2.);
      vec2 mp=vec2(dot(d,normalize(cross(vec3(0.,1.,0.),uMoon))),dot(d,cross(uMoon,normalize(cross(vec3(0.,1.,0.),uMoon)))))/.021; float disc=smoothstep(1.,.93,length(mp))*step(0.,mm); nt=mix(nt,vec3(.95,.97,1.)*1.1*(.62+.55*texture2D(tNoise,mp*.09+.3).b),disc);
      e=mix(e,nt,Wn); lit=mix(lit,vec3(.012,.0145,.021)*(1.+5.*pow(max(mm,0.),12.)),Wn); }
    e=mix(e,lit,cl*mix(.80,.92,Wn)); e+=(1.-Wn)*mix(vec3(1.),vec3(1.5,1.9,2.6),Wd)*vec3(1.,.72,.42)*(smoothstep(.99990,.99995,mu)*60.+pow(max(mu,0.),900.)*3.)*(1.-cl*.6);
    // a far line of woods, soft with haze
    float az=atan(d.z,d.x), hl=.010+.016*texture2D(tNoise,vec2(az*1.1,.3)).a+.006*texture2D(tNoise,vec2(az*6.,.7)).b; e=mix(mix(mix(vec3(.085,.085,.095),hor,.42),uHor*.5,max(Wd,max(Wt,Wn))),e,smoothstep(hl-.0015,hl+.0015,d.y));
    // between storm and open sky the cloud breaks up, opening low in the west first, with its torn edges catching the sun
    float th=clamp(k*.55+smoothstep(.36,.64,c)*.45,0.,1.)-.30*pow(side,2.)*exp(-y*5.), op=smoothstep(0.,.35,uClear*uClear*1.35-th); vec3 rim=mix(mix(vec3(1.5,.62,.26),vec3(.9),Wd),vec3(.05),max(Wt,Wn));
    col+=rim*uClear*(.10+.75*pow(side,3.))*(.25+.75*(1.-k))*mix(.35,1.,exp(-y*2.)); col=mix(col,e,op);
  }
  gl_FragColor=vec4(col,1.); }` }));
  m.frustumCulled = false; m.renderOrder = -10; return m;
}
