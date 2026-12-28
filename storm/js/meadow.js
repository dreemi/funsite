// Grass beyond the reach of single blades: cards of whole tufts, drawn from the same blades and seed heads,
// that stand back from you (real blades do the close work), turn to face you, lie over in the same gusts and flash pale as each one passes. That flash is what makes a wave.
import * as THREE from 'three';

// four clumps side by side: red is how light each blade is, alpha is the cut-out
function photographTufts(seed) {
  const w = 512, h = 128, c = document.createElement('canvas'); c.width = w * 4; c.height = h; const g = c.getContext('2d'); let s = 91; const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let k = 0; k < 4; k++) { g.save(); g.beginPath(); g.rect(k * w, 0, w, h); g.clip();
    for (let i = 0; i < 620; i++) { const f = i / 620, x = k * w + r() * w, H = h * (.34 + .52 * r() * (1.1 - .45 * f)), lean = (r() - .35) * 46, b = 2.2 + 3.2 * r(), v = 60 + 150 * f * (.55 + .45 * r()) | 0; g.fillStyle = `rgb(${v},${v},${v})`;
      for (const o of [-w, 0, w]) { const X = x + o; if (X < k * w - 60 || X > k * w + w + 60) continue; g.beginPath(); g.moveTo(X - b, h); g.quadraticCurveTo(X - b * .4 + lean * .2, h - H * .6, X + lean, h - H); g.quadraticCurveTo(X + b * .9 + lean * .2, h - H * .6, X + b, h); g.fill(); } }
    if (seed) { g.filter = 'grayscale(1) brightness(1.5)'; for (let i = 0; i < 9; i++) { const sw = seed.width / 4, H = h * (.80 + .18 * r()); g.drawImage(seed, (r() * 4 | 0) * sw, 0, sw, seed.height, k * w + 20 + r() * (w - 60), h - H, 26, H); } g.filter = 'none'; } g.restore(); }
  const t = new THREE.CanvasTexture(c); t.anisotropy = 4; t.wrapS = THREE.RepeatWrapping; return t;
}

// place(x, z) says whether grass may grow there; ground(x, z) is its height
export function makeMeadow({ uniforms, pars, colour, light, seed, place, ground, reach = 250, count = 64000, farReach = 660, farCount = 52000, centre = [2, 14] }) {
  let s = 1357; const r = () => (s = (s * 48271) % 2147483647) / 2147483647, L = [];
  for (let i = 0; i < count * 6 && L.length < count; i++) { const d = Math.pow(r(), .72) * reach, a = r() * 6.28318, x = centre[0] + Math.cos(a) * d, z = centre[1] + Math.sin(a) * d; if (place(x, z)) L.push([x, ground(x, z), z, d, r()]); }
  for (let i = 0, n = 0; i < farCount * 3 && n < farCount; i++) { const d = reach * .62 + Math.pow(r(), .74) * (farReach - reach * .62), a = r() * 6.28318, x = centre[0] + Math.cos(a) * d, z = centre[1] + Math.sin(a) * d; if (place(x, z)) { L.push([x, ground(x, z), z, d, r()]); n++; } }      // sparser and wider, over the hills
  L.sort((p, q) => p[3] - q[3]); const A = new Float32Array(L.length * 4), D = new Float32Array(L.length); L.forEach(([x, y, z, d, k], i) => { A.set([x, y, z, k], i * 4); D[i] = d; });
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, -1, .55, 0, 1, .55, 0, -1, 1, 0, 1, 1, 0], 3)); g.setIndex([0, 1, 2, 1, 3, 2, 2, 3, 4, 3, 5, 4]);
  g.setAttribute('aT', new THREE.InstancedBufferAttribute(A, 4)); g.setAttribute('aD', new THREE.InstancedBufferAttribute(D, 1)); g.instanceCount = L.length;
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { ...uniforms, tTuft: { value: photographTufts(seed) } },
    vertexShader: `attribute vec4 aT; attribute float aD; varying vec3 vC; varying vec2 vB; varying float vS,vX; ${pars} ${colour}
void main(){ vec3 b=aT.xyz; vec2 q=b.xz; vec4 at=viewMatrix*vec4(b,1.); if(at.z>4.||abs(at.x)*projectionMatrix[0][0]>max(-at.z,0.)+20.){ gl_Position=vec4(2.,2.,2.,1.); return; }
  float y=position.y, d=distance(b,cameraPosition), wide=mix(.7,3.4,smoothstep(35.,210.,aD))+5.5*smoothstep(170.,600.,aD); vec3 v=normalize(b-cameraPosition), side=normalize(vec3(-v.z,0.,v.x)); q+=side.xz*position.x*wide;      // both ends of a card take the wind and colour of where they stand, so neighbours match
  float g=gustAt(q), H=(.98+.50*textureLod(tNoise,q/17.,0.).a)*(.85+.4*aT.w)*mix(.6,1.,smoothstep(11.,30.,length(q-vec2(2.,-2.))))*(1.+.7*smoothstep(200.,600.,aD))*smoothstep(0.,14.,d-20.-46.*pow(fract(aT.w*7.),1.4))*(1.-smoothstep(0.,60.,aD-480.-120.*fract(aT.w*23.))); if(H<.03){ gl_Position=vec4(2.,2.,2.,1.); return; }
  float l=(.25+1.15*g+.12*g*sin(uTime*5.+q.x*.8+aT.w*6.))*min(uWind*.085,1.7), th=min(l*(.35+.65*y),1.25);
  vec3 p=b+vec3(uDir.x*sin(th),cos(th),uDir.y*sin(th))*y*H+side*position.x*wide; p.y-=.06+.25*smoothstep(150.,300.,aD);
  vec3 c=meadowColour(q,y,.5+.22*(aT.w-.5))*gustSheen(g,d), E=${light};
  vC=c*E; vS=y; vX=position.x; vB=vec2((floor(aT.w*3.99)+.5+.5*position.x*min(wide/2.4,1.))*.25,y); gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); }`,
    fragmentShader: `precision highp float; varying vec3 vC; varying vec2 vB; varying float vS,vX; uniform sampler2D tTuft;
void main(){ vec4 t=texture2D(tTuft,vB); t.a*=1.-smoothstep(.55,1.,abs(vX))*(.35+.65*vS); vec2 e=fwidth(vB*vec2(2048.,128.)); if(t.a*(1.+.35*max(0.,log2(max(e.x,e.y))))<.45) discard; float k=t.r/max(t.a,.3); gl_FragColor=vec4(vC*(.38+1.1*k)*mix(vec3(.86,1.06,.88),vec3(1.12,.98,.98),smoothstep(.25,.7,k)),1.); }` }));
  m.frustumCulled = false; return m;
}
