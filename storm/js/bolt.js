// The lightning you can see. Each strike grows a fresh forked channel from cloud to ground:
// a jagged main stroke, branches off it, and smaller branches off those, drawn as camera-facing ribbons.
import * as THREE from 'three';
import { DEPTH_GLSL, TOWER } from './weather.js';

const MAX = 4200;
export function makeBolt(W) {
  const g = new THREE.InstancedBufferGeometry(), A = new Float32Array(MAX * 3), B = new Float32Array(MAX * 3), D = new Float32Array(MAX * 3);
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
  const at = [['aA', A], ['aB', B], ['aD', D]].map(([n, a]) => { const q = new THREE.InstancedBufferAttribute(a, 3); q.setUsage(THREE.DynamicDrawUsage); g.setAttribute(n, q); return q; }); g.instanceCount = 0;
  const u = { ...W.U, uI: { value: 0 }, uAge: { value: 9 }, uScale: { value: 1 }, uVeil: { value: 1 }, tFog: { value: null }, uPix: { value: .001 } };
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({
    uniforms: u, transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
    vertexShader: `attribute vec3 aA,aB,aD; uniform float uPix,uScale,uAge; varying float vX,vZ,vB,vC;
void main(){ vec3 d=normalize(aB-aA), m=(aA+aB)*.5, r=m-cameraPosition; float z=length(r); r/=z; vec3 s=normalize(cross(r,d)+vec3(1e-5));
  float core=max(aD.x*uScale,z*uPix*.62), w=core*9.; vC=1./9.;
  vec3 p=mix(aA-d*core*.4,aB+d*core*.4,position.y)+s*position.x*w; vec4 v=viewMatrix*vec4(p,1.); gl_Position=projectionMatrix*v; vZ=-v.z; vX=position.x;
  float shown=step(aD.z*.045,uAge), main=step(.9,aD.y); vB=shown*aD.y*mix(exp(-uAge*7.)+.10*exp(-uAge*2.),1.,main)*min(1.,.35+aD.x*uScale/(z*uPix)); vB*=mix(1.,smoothstep(-.02,.17,aD.z),main); }`,
    fragmentShader: `precision highp float; varying float vX,vZ,vB,vC; uniform float uI,uVeil; uniform sampler2D tFog; ${DEPTH_GLSL}
void main(){ vec2 uv=gl_FragCoord.xy/uRes; float air=max(texture2D(tFog,uv).a,0.), see=sceneDist(uv)<min(vZ,860.)?1.-smoothstep(.02,.22,air):1.; if(see<.01) discard;       // trees lost in the rain cannot hide it
  float x=abs(vX);
  float core=smoothstep(vC*1.25,vC*.35,x), halo=pow(1.-x,4.); vec3 c=vec3(1.,.95,1.)*core*46.+vec3(.40,.48,1.)*halo*.85; 
  gl_FragColor=vec4(min(c*vB*uI*uVeil*see,vec3(80.)),0.); }` }));
  m.frustumCulled = false; m.visible = false; m.renderOrder = -5;

  let n = 0, ws = 1; const v = () => new THREE.Vector3(), R = Math.random, put = (a, b, w, br, t) => { if (n >= MAX) return; a.toArray(A, n * 3); b.toArray(B, n * 3); D.set([w, br, t], n * 3); n++; };
  // split a line again and again, nudging each midpoint: the classic way to get a lightning path
  const jag = (a, b, lv, rough) => { let p = [a, b]; for (let i = 0; i < lv; i++) { const q = [p[0]]; for (let j = 1; j < p.length; j++) { const s = p[j - 1], e = p[j], l = s.distanceTo(e) * rough, c = s.clone().lerp(e, .5 + (R() - .5) * .2); c.x += (R() - .5) * l; c.y += (R() - .5) * l * .5; c.z += (R() - .5) * l; q.push(c, e); } p = q; } return p; };
  const line = (p, w, br, t0, t1) => { for (let i = 1; i < p.length; i++) { const t = i / p.length; put(p[i - 1], p[i], w * ws * (br < .9 ? 1 - .85 * t : 1), br, t0 + (t1 - t0) * t); } };
  const branch = (o, side, len, w, br, t, depth) => {
    const e = o.clone().add(v().set(side.x * len * (.55 + R() * .5), -len * (.45 + R() * .55), side.z * len * (.55 + R() * .5))); if (e.y < 4) e.y = 4 + R() * 20;
    const p = jag(o, e, depth ? 5 : 6, .42); line(p, w, br, t, t + .3);
    if (depth < 2) for (let i = 0, c = 1 + (R() * 3 | 0); i < c; i++) { const s = side.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), (R() - .5) * 2.2); branch(p[(p.length * (.2 + R() * .6)) | 0], s, len * (.3 + R() * .35), w * .55, br * .6, t + .15, depth + 1); }
  };
  const base = v();
  return {
    mesh: m, uniforms: u,
    strike(cam, s) {
      if (s.sheet) { m.visible = false; return; }
      n = 0; ws = s.rod ? .2 : Math.max(1, s.height / 900); const rd = Math.min(s.dist, 620), k = rd / s.dist, H = s.height, c = Math.cos(s.angle), q = Math.sin(s.angle);
      base.set(cam.x + c * rd, (1 - k) * 1.6, cam.z + q * rd);
      if (s.rod) base.set(TOWER.x, 14.6, TOWER.z);
      const lean = (R() - .5) * .7, foot = v(), top = v().set(-q * H * lean, H, c * H * lean).addScaledVector(v().set(c, 0, q), (R() - .3) * H * .3), p = jag(top, foot, s.dist < 900 ? 8 : 7, .36);
      if (s.rod) { const e = p.splice(-46), f = [e[0]]; for (let i = 1; i < e.length; i++) f.push(...jag(e[i - 1], e[i], 3, .5).slice(1)); p.push(...f); line([v(), v().set(.03, -.8, .02), v().set(-.02, -1.6, 0), v().set(0, -2.5, 0)], .4, 1, 1, 1); }      // you are close enough to see every kink
      line(p, .55, 1, 0, 1); if (R() < .5) line(jag(top, p[p.length * .4 | 0].clone(), 5, .4), .2, .55, 0, .4);
      for (let i = 0, c2 = 11 + (R() * 9 | 0); i < c2; i++) { const t = .06 + R() * .74, a = R() * 6.283; branch(p[p.length * t | 0], v().set(Math.cos(a), 0, Math.sin(a)), H * (.10 + R() * .26) * (1.1 - t * .5), .15, .42, t, 0); }
      for (let i = 0; i < n; i++) for (const L of [A, B]) { L[i * 3] = L[i * 3] * k + base.x; L[i * 3 + 1] = L[i * 3 + 1] * k + base.y; L[i * 3 + 2] = L[i * 3 + 2] * k + base.z; }
      at.forEach(a => a.needsUpdate = true); g.instanceCount = n; u.uScale.value = k; u.uAge.value = 0; u.uVeil.value = Math.exp(-s.dist / 5200); m.visible = true;
    },
    update(dt, pix, fog) {
      if (!m.visible) return; u.uAge.value += dt; u.uPix.value = pix; u.tFog.value = fog;
      const a = u.uAge.value; u.uI.value = (W.calmFlash ? .25 * Math.exp(-a * 3) : Math.max(W.flashShape, .16 * Math.exp(-a * 3.2))); if (W.surge > .2) u.uI.value = Math.max(u.uI.value, W.surge * .5 * Math.exp(-a * 1.5)); if (a > 1.8) m.visible = false;
    }
  };
}
