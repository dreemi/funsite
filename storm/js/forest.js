// Thousands of distant trees for almost nothing. Works in any three.js scene; nothing here knows about the storm.
//
//   const imp = bakeImpostor(renderer, [{ geometry, map, color, alphaTest, oneSided }, ...])      // once per kind of tree, at load
//   scene.add(plantImpostors(imp, trees, { uniforms, pars, light, move, near }))        // trees: [x, y, z, scale, scaleY, turn]
//
// 1. Bake: the real tree is photographed from N x N directions spread over a half-dome (an octahedral map). Each photo keeps
//    colour, cut-out, surface direction and depth, so the copy can still be lit by whatever the sky is doing.
// 2. Draw: each far tree is one flat card. It finds the three photos nearest your viewpoint, slides each one by its own
//    depth so branches line up, and blends them. Drive past or fly over and it turns like the real thing.
// 3. Trim: most of a square card is empty air that the GPU would still have to test. The card is cut into strips, and each
//    corner looks up how wide the tree is at that height in those three photos, so the outline refits itself as you move.
import * as THREE from 'three';

const OCT = /* glsl */`
vec3 octDir(vec2 e){ vec2 p=vec2(e.x+e.y,e.x-e.y)*.5; return normalize(vec3(p.x,1.-abs(p.x)-abs(p.y),p.y)); }
void octBasis(vec3 d, out vec3 r, out vec3 u){ r=normalize(cross(vec3(0.,1.,0.),d)); u=cross(d,r); }
`;

export function bakeImpostor(renderer, parts, { grid = 12, px = 128, strips = 12 } = {}) {
  const box = new THREE.Box3(), crown = new THREE.Box3(), v = new THREE.Vector3();
  for (const p of parts) { p.geometry.computeBoundingBox(); box.union(p.geometry.boundingBox); if (p.alphaTest) crown.union(p.geometry.boundingBox); }
  if (crown.isEmpty()) crown.copy(box);
  const C = box.getCenter(new THREE.Vector3()); let R = 0;
  for (const p of parts) { const a = p.geometry.attributes.position; for (let i = 0; i < a.count; i++) R = Math.max(R, v.fromBufferAttribute(a, i).distanceTo(C)); } R *= 1.04;

  // the photo booth: each view is taken at three times the size, then averaged down, so twigs become soft instead of ragged
  const SS = 3, size = grid * px, dir = { value: new THREE.Vector2() }, booth = new THREE.Scene(), cam = new THREE.Camera(), junk = [];
  for (const p of parts) {
    const m = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, side: THREE.DoubleSide, uniforms: { uE: dir, uC: { value: C }, uR: { value: R }, tMap: { value: p.map }, uOne: { value: p.oneSided ? 1 : 0 }, uCol: { value: new THREE.Color(p.color ?? '#ffffff') }, uCut: { value: p.alphaTest || 0 } },
      vertexShader: `uniform vec2 uE; uniform vec3 uC; uniform float uR; out vec2 vU; out vec3 vN; out float vH; ${OCT} void main(){ vec3 d=octDir(uE), r, u; octBasis(d,r,u); vec3 p=(position-uC)/uR; vU=uv; vN=normal; vH=dot(p,d); gl_Position=vec4(dot(p,r),dot(p,u),-vH*.99,1.); }`,
      fragmentShader: `precision highp float; layout(location=0) out vec4 o0; layout(location=1) out vec4 o1; in vec2 vU; in vec3 vN; in float vH; uniform sampler2D tMap; uniform vec3 uCol; uniform float uCut,uOne;
void main(){ vec4 t=texture(tMap,vU); if(t.a<uCut) discard; vec3 n=normalize(vN)*(gl_FrontFacing||uOne>.5?1.:-1.); o0=vec4(sqrt(clamp(t.rgb*uCol,0.,1.)),1.); o1=vec4(n*.5+.5,vH*.5+.5); }` });
    const o = new THREE.Mesh(p.geometry, m); o.frustumCulled = false; booth.add(o); junk.push(m);
  }
  const tile = new THREE.WebGLRenderTarget(px * SS, px * SS, { count: 2, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
  const atlas = new THREE.WebGLRenderTarget(size, size, { count: 2, depthBuffer: false, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: true, anisotropy: 1 });
  const small = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false, uniforms: { a: { value: tile.textures[0] }, b: { value: tile.textures[1] }, uO: { value: new THREE.Vector2() } }, vertexShader: 'void main(){ gl_Position=vec4(position.xy,0.,1.); }',
    fragmentShader: `precision highp float; layout(location=0) out vec4 o0; layout(location=1) out vec4 o1; uniform sampler2D a,b; uniform vec2 uO;
void main(){ ivec2 q=ivec2(gl_FragCoord.xy-uO)*${SS}; o0=o1=vec4(0.); for(int y=0;y<${SS};y++) for(int x=0;x<${SS};x++){ vec4 s=texelFetch(a,q+ivec2(x,y),0); o0+=s; o1+=texelFetch(b,q+ivec2(x,y),0)*s.a; } o0/=${SS * SS}.; o1/=${SS * SS}.; }` });
  const plane = new THREE.PlaneGeometry(2, 2), quad = new THREE.Mesh(plane, small), qs = new THREE.Scene().add(quad); quad.frustumCulled = false; junk.push(small, plane);
  const old = { rt: renderer.getRenderTarget(), auto: renderer.autoClear, a: renderer.getClearAlpha(), c: renderer.getClearColor(new THREE.Color()) }; renderer.setClearColor(0, 0);
  for (let j = 0; j < grid; j++) for (let i = 0; i < grid; i++) {
    dir.value.set(i / (grid - 1) * 2 - 1, j / (grid - 1) * 2 - 1); renderer.autoClear = true; renderer.setRenderTarget(tile); renderer.render(booth, cam);
    const last = i === grid - 1 && j === grid - 1; atlas.textures.forEach(t => t.generateMipmaps = last); atlas.viewport.set(i * px, j * px, px, px); small.uniforms.uO.value.set(i * px, j * px); renderer.autoClear = false; renderer.setRenderTarget(atlas); renderer.render(qs, cam);
  }

  // measure each photo: how far left and right does the tree reach at every strip?
  const buf = new Uint8Array(size * size * 4); renderer.readRenderTargetPixels(atlas, 0, 0, size, size, buf);
  renderer.setRenderTarget(old.rt); renderer.autoClear = old.auto; renderer.setClearColor(old.c, old.a); tile.dispose(); junk.forEach(o => o.dispose());
  const hull = new Float32Array((strips + 1) * grid * grid * 4); let used = 0;
  for (let f = 0; f < grid * grid; f++) {
    const x0 = f % grid * px, y0 = Math.floor(f / grid) * px, L = [], H = [];
    for (let s = 0; s < strips; s++) { let l = 9, h = -9; for (let y = Math.floor(s * px / strips); y < Math.ceil((s + 1) * px / strips); y++) for (let x = 0; x < px; x++) if (buf[((y0 + y) * size + x0 + x) * 4 + 3] > 20) { l = Math.min(l, x); h = Math.max(h, x + 1); } L.push(l === 9 && h < 0 ? 9 : l / px * 2 - 1); H.push(h < 0 ? -9 : h / px * 2 - 1); }
    for (let s = 0; s <= strips; s++) { const a = Math.min(L[s - 1] ?? 9, L[s] ?? 9), b = Math.max(H[s - 1] ?? -9, H[s] ?? -9), k = (f * (strips + 1) + s) * 4; hull[k] = a; hull[k + 1] = b; if (s) { const w = (q, r) => Math.max(0, r - q); used += (w(a, b) + w(hull[k - 4], hull[k - 3])) / 2 / strips / 2; } }
  }
  const tHull = new THREE.DataTexture(hull, strips + 1, grid * grid, THREE.RGBAFormat, THREE.FloatType); tHull.needsUpdate = true;
  return { atlas, tHull, C, R, grid, px, strips, trimmed: 1 - used / (grid * grid), crown: { c: crown.getCenter(new THREE.Vector3()), r: crown.getSize(new THREE.Vector3()).multiplyScalar(.5) } };
}

// Grainy cross-fade between a real tree and its card. Give the real tree's shader the opposite test and the two swap without a pop.
export const FADE_GLSL = 'float grain(vec2 p){ return fract(52.9829189*fract(dot(floor(p),vec2(.06711056,.00583715)))); }\n';

// light: GLSL that sets `vec3 col` from alb, n (world), wp, sky (0..1 openness) and through (0..1, how much key light gets past the leaves)
// keyDir: name of the uniform holding the direction to the sun. move: GLSL that may push `wp`, given root and hh (height above it)
export function plantImpostors(imp, trees, { uniforms = {}, pars = '', light = 'col=alb*(.3+max(n.y,0.)*.7);', move = '', keyDir = null, near = [0, .01], eye = 'cameraPosition', density = .34 } = {}) {
  const g = new THREE.InstancedBufferGeometry(), S = imp.strips, pos = [], idx = [], n = trees.length, T = new Float32Array(n * 4), Z = new Float32Array(n * 3);
  for (let j = 0; j <= S; j++) { pos.push(-1, j, 0, 1, j, 0); if (j < S) idx.push(j * 2, j * 2 + 1, j * 2 + 2, j * 2 + 1, j * 2 + 3, j * 2 + 2); }
  trees.forEach(([x, y, z, s, sy, a], i) => { T.set([x, y, z, a], i * 4); Z.set([s, sy, (Math.sin(x * 12.9 + z * 78.2) * 43758.5 % 1 + 1) % 1], i * 3); });
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.setAttribute('aT', new THREE.InstancedBufferAttribute(T, 4)); g.setAttribute('aS', new THREE.InstancedBufferAttribute(Z, 3)); g.instanceCount = n;
  const u = x => ({ value: x }), N = imp.grid;
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({
    side: THREE.DoubleSide, uniforms: { ...uniforms, tAlb: u(imp.atlas.textures[0]), tNrm: u(imp.atlas.textures[1]), tHull: u(imp.tHull), uC: u(imp.C), uR: u(imp.R), uKc: u(imp.crown.c), uKr: u(imp.crown.r) },
    vertexShader: `attribute vec4 aT; attribute vec3 aS; uniform sampler2D tHull; uniform vec3 uC; uniform float uR; ${pars}
varying vec4 vA,vB,vC; varying vec3 vP,vW; flat varying vec4 fA; flat varying vec4 fB; flat varying vec3 fD; flat varying vec4 fT; ${OCT}
vec4 look(vec2 cell, vec3 P, vec3 v){ vec3 d=octDir(cell/${N - 1}.*2.-1.), r, u; octBasis(d,r,u); float k=dot(v,d); vec3 q=(P-uC+v*(dot(uC-P,d)/k))/uR; return vec4(dot(q,r),dot(q,u),vec2(dot(v,r),dot(v,u))/k); }
vec2 wide(vec2 cell){ return texelFetch(tHull,ivec2(int(position.y+.5),int(cell.y+.5)*${N}+int(cell.x+.5)),0).xy; }
void main(){
  float c=cos(aT.w), s=sin(aT.w); vec3 S=vec3(aS.x,aS.y,aS.x), q=cameraPosition-aT.xyz, cam=vec3(c*q.x-s*q.z,q.y,s*q.x+c*q.z)/S;      // the viewer, as this tree sees them
  float far=distance(aT.xz,${eye}.xz); fT=vec4(c,s,smoothstep(${near[0].toFixed(2)},${near[1].toFixed(2)},far),aS.z); vec4 at=viewMatrix*vec4(aT.xyz+vec3(0.,uC.y*S.y,0.),1.); float big=uR*max(S.x,S.y)*1.3;      // not in view: stop here
  if(fT.z<=0.||at.z>big||abs(at.x)*projectionMatrix[0][0]>max(-at.z,0.)+big*(1.+projectionMatrix[0][0])){ gl_Position=vec4(2.,2.,2.,1.); return; }
  vec3 d=cam-uC; d.y=max(d.y,length(d)*.001); d=normalize(d); vec3 o=d/(abs(d.x)+d.y+abs(d.z)); vec2 e=(vec2(o.x+o.z,o.x-o.z)*.5+.5)*${N - 1}., b=min(floor(e),${N - 2}.), f=e-b, k=f.x>f.y?vec2(1.,0.):vec2(0.,1.);
  vec2 w0=wide(b), w1=wide(b+k), w2=wide(b+1.); float lo=min(w0.x,min(w1.x,w2.x))-.05, hi=max(w0.y,max(w1.y,w2.y))+.05; if(lo>hi||d.y>.8){ float t=d.y>.8?1.:0.; lo=-t; hi=t; }
  vec3 r,u; octBasis(d,r,u); vec3 P=uC+uR*(r*(position.x<0.?max(lo,-1.):min(hi,1.))+u*(position.y/${S}.*2.-1.)), v=P-cam;
  vA=look(b,P,v); vB=look(b+k,P,v); vC=look(b+1.,P,v); fA=vec4(b,b+k); fB=vec4(b+1.,min(1.-f.x,1.-f.y),min(f.x,f.y)); fD=d; vP=P;
  vec3 h=P*S; vec4 wp=vec4(aT.x+c*h.x+s*h.z,aT.y+h.y,aT.z-s*h.x+c*h.z,1.); vec3 root=aT.xyz; float hh=max(h.y,0.); ${move}
  vW=wp.xyz; gl_Position=projectionMatrix*viewMatrix*wp; }`,
    fragmentShader: `precision highp float; ${pars} ${FADE_GLSL}
varying vec4 vA,vB,vC; varying vec3 vP,vW; flat varying vec4 fA; flat varying vec4 fB; flat varying vec3 fD; flat varying vec4 fT; uniform sampler2D tAlb,tNrm; uniform vec3 uKc,uKr; uniform float uR; ${keyDir ? '' : 'const vec3 kUp=vec3(0.,1.,0.);'}
float cut, sum=0.;
void add(vec2 cell, vec4 v, float w, vec2 dx, vec2 dy, inout vec4 A, inout vec4 B){ if(w<cut) return; sum+=w; const float k=${(1 / N).toFixed(6)};
  vec2 q=clamp(v.xy,-1.,1.), uv=(cell+q*.5+.5)*k; float a=textureGrad(tAlb,uv,dx,dy).a; if(a>.02){ float h=textureGrad(tNrm,uv,dx,dy).a/a*2.-1.; q=v.xy+v.zw*h; if(max(abs(q.x),abs(q.y))>.985) return; uv=(cell+q*.5+.5)*k; }
  A+=w*textureGrad(tAlb,uv,dx,dy); B+=w*textureGrad(tNrm,uv,dx,dy); }
void main(){ if(fT.z<1.&&grain(gl_FragCoord.xy)>=fT.z) discard;
  vec2 dx=dFdx(vA.xy)*${(.5 / N).toFixed(6)}, dy=dFdy(vA.xy)*${(.5 / N).toFixed(6)}; float lod=max(0.,.5*log2(max(dot(dx,dx),dot(dy,dy))*${(N * imp.px) ** 2}.));
  cut=lod>1.8?.30:.015;                                                    // tiny ones only need their best photo or two
  vec4 A=vec4(0.), B=vec4(0.); add(fA.xy,vA,fB.z,dx,dy,A,B); add(fA.zw,vB,1.-fB.z-fB.w,dx,dy,A,B); add(fB.xy,vC,fB.w,dx,dy,A,B);
  A/=sum; B/=sum;
  if(A.a*(1.+.28*lod)<.42) discard;                                        // small copies lose their twigs to blur, so keep a little more of them
  vec3 alb=A.rgb/A.a; alb*=alb; alb*=mix(1.,.72+.5*fT.w,fT.z); vec3 l=B.xyz/A.a*2.-1.; vec3 n=normalize(vec3(fT.x*l.x+fT.y*l.z,l.y,-fT.y*l.x+fT.x*l.z)+1e-5), wp=vW;
  // light that reaches this leaf has come through the rest of the crown: measure that path through an egg the size of the crown
  vec3 p=(vP+fD*(B.a/A.a*2.-1.)*uR-uKc)/uKr, kd=${keyDir || 'kUp'}; kd=vec3(fT.x*kd.x-fT.y*kd.z,kd.y,fT.y*kd.x+fT.x*kd.z); vec3 r=kd/uKr; float a=dot(r,r), b=dot(p,r), D=b*b-a*(dot(p,p)-1.), way=0.; if(D>0.){ D=sqrt(D); way=max((-b+D)/a,0.)-max((-b-D)/a,0.); }
  float through=exp(-way*${density.toFixed(3)}), sky=mix(.62,1.,smoothstep(.2,1.,length(p))); vec3 col=vec3(0.); ${light}
  gl_FragColor=vec4(col,1.); }`
  }));
  m.frustumCulled = false; return m;
}
