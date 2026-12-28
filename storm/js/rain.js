// Everything that is water in the air near you, plus the leaves the wind picks up. All of it moves on the GPU.
import * as THREE from 'three';
import { GUST_GLSL, LIGHT_GLSL, SHELTER_GLSL, DEPTH_GLSL, TOWER, PORCH } from './weather.js';

const quad = (n, seeds = 4) => {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0]), 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  const s = new Float32Array(n * seeds); for (let i = 0; i < s.length; i++) s[i] = Math.random();
  g.setAttribute('aS', new THREE.InstancedBufferAttribute(s, seeds)); g.instanceCount = n; return g;
};
const blend = { transparent: true, depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, side: THREE.DoubleSide };
const ALL = GUST_GLSL + LIGHT_GLSL + SHELTER_GLSL;
const STREAK_VS = /* glsl */`
uniform float uPix; varying vec3 vC; varying vec2 vU; varying float vA, vZ;
void streak(vec3 a, vec3 v, float expo, float w, float alpha){
  vec3 b=a-v*expo, m=(a+b)*.5, r=m-cameraPosition; float d=length(r); r/=d;
  vec3 side=normalize(cross(r,normalize(v)));
  float ww=max(w,d*uPix*1.15);
  vec3 P=mix(a,b,position.y)+side*position.x*ww*.5;
  vec4 mv=viewMatrix*vec4(P,1.); gl_Position=projectionMatrix*mv; vZ=-mv.z; vU=position.xy;
  vA=alpha*min(1.,w/ww*1.5)*smoothstep(.25,1.1,d);
  vC=dropLight(m,r);
}`;
const STREAK_FS = /* glsl */`precision highp float; varying vec3 vC; varying vec2 vU; varying float vA, vZ; ${DEPTH_GLSL}
void main(){ if(vA<.003||sceneDist(gl_FragCoord.xy/uRes)<vZ) discard;
  float a=vA*(1.-vU.x*vU.x)*smoothstep(0.,.18,vU.y)*smoothstep(1.,.45,vU.y); gl_FragColor=vec4(vC*a*1.25,a*.62); }`;

export function makeRain(W) {
  const scene = new THREE.Scene(), U = W.U, pix = { value: .001 }, layers = [];
  const add = (geo, uniforms, vs, fs) => { const m = new THREE.Mesh(geo, new THREE.ShaderMaterial({ uniforms: { ...U, uPix: pix, ...uniforms }, vertexShader: vs, fragmentShader: fs, ...blend })); m.frustumCulled = false; scene.add(m); return m; };

  // Falling rain: three boxes that follow you. Four fall speeds, so drops shear past each other.
  for (const [n, L, w, alpha] of [[13000, [13, 11, 13], .0026, .42], [46000, [34, 18, 34], .0050, .50], [60000, [80, 26, 80], .012, .44]]) {
    const off = Array.from({ length: 4 }, () => new THREE.Vector3()), vel = Array.from({ length: 4 }, () => new THREE.Vector3(0, -9, 0));
    const mesh = add(quad(n), { uOff: { value: off }, uVel: { value: vel }, uL: { value: new THREE.Vector3(...L) }, uW: { value: w }, uAl: { value: alpha }, uCamV: { value: new THREE.Vector3() } },
      `attribute vec4 aS; uniform vec3 uOff[4], uVel[4], uL, uCamV; uniform float uW, uAl; ${ALL}${STREAK_VS}
void main(){
  int k=int(aS.w*3.999); vec3 v=uVel[k];
  vec3 p=(fract(aS.xyz+uOff[k])-.5)*uL+cameraPosition;
  float g=gustAt(p.xz-uDir*p.y*.35), r=rainAt(p,g), pick=fract(aS.x*91.7+aS.y*47.3);
  vec3 e=abs(p-cameraPosition)/uL; float edge=smoothstep(.5,.38,max(e.x,e.z));
  float a=uAl*edge*smoothstep(r,r-.12,pick);
  if(p.y<0.||a<.003){ gl_Position=vec4(0.,0.,-9.,1.); vA=0.; return; }
  a*=openSky(p,v,.05);
  v.xz*=.92+.25*(g-.5); v.x+=(aS.z-.5)*1.1; v.z+=(aS.x-.5)*1.1;
  streak(p,v-uCamV,.021+.012*aS.y,uW*(.7+.7*aS.z),a);
}`, STREAK_FS);
    layers.push({ off, vel, L, acc: off.map(() => new THREE.Vector3()), mesh, n });
  }

  // Splashes: each lives a fifth of a second, then lands somewhere new
  add(quad(14000), {}, `attribute vec4 aS; varying vec3 vC; varying vec2 vU; varying float vA,vZ,vT,vR; ${ALL}
vec2 h2(vec3 p){ p=fract(p*vec3(.1031,.1030,.0973)); p+=dot(p,p.yzx+33.33); return fract((p.xx+p.yz)*p.zy); }
void main(){ float T=.17+.12*aS.z, c=uTime/T+aS.w*50., k=floor(c); vT=c-k;
  float L=aS.y<.35?7.:(aS.y<.7?16.:34.); vec2 r=h2(vec3(aS.xw*913.,mod(k,1999.)))*L;
  vec2 xz=r+L*floor((cameraPosition.xz-r)/L+.5); float g=gustAt(xz), ws=windSpeed(g);
  vec3 p=vec3(xz.x,.005,xz.y); float d=distance(p,cameraPosition);
  float a=smoothstep(L*.5,L*.36,max(abs(xz.x-cameraPosition.x),abs(xz.y-cameraPosition.z)))*step(fract(aS.x*31.7),rainAt(p,g));
  a*=openSky(p,vec3(uDir.x*ws*.8,-8.5,uDir.y*ws*.8),.05); vR=aS.x;
  if(a<.01){ gl_Position=vec4(0.,0.,-9.,1.); vA=0.; return; }
  float s=(.022+.050*aS.z*aS.z)*(1.+d*.07);
  vec3 rt=vec3(viewMatrix[0][0],viewMatrix[1][0],viewMatrix[2][0]);
  p+=rt*position.x*s*1.5; p.y+=position.y*s*1.6; p.xz+=uDir*position.y*s*ws*.07*vT;
  vec4 mv=viewMatrix*vec4(p,1.); gl_Position=projectionMatrix*mv; vZ=-mv.z-.12; vU=position.xy; vA=a; vC=dropLight(p,normalize(p-cameraPosition)); }`,
    `precision highp float; varying vec3 vC; varying vec2 vU; varying float vA,vZ,vT,vR; ${DEPTH_GLSL}
void main(){ if(sceneDist(gl_FragCoord.xy/uRes)<vZ) discard; float a=0.,t=vT;
  for(int i=0;i<6;i++){ float f=float(i), r=fract(sin(f*12.9+vR*78.2)*4375.5); vec2 v=vec2((f-2.5)*.36+(r-.5)*.3,1.9+1.5*r);
    vec2 q=vec2(v.x*t,v.y*t-2.7*t*t); a+=smoothstep(.085,.01,length((vU-q)*vec2(1.,.55)))*.8; }
    a+=smoothstep(.55,0.,length(vU*vec2(1.3,1.6+t)))*(1.-t)*.55; a=min(a,1.)*(1.-t*t)*vA*.5; if(a<.01) discard; gl_FragColor=vec4(vC*a*1.3,a*.6); }`);

  // Spray torn off the ground: soft wisps that race along at gust speed
  const so = { value: new THREE.Vector2() };
  const spray = add(quad(420), { uSo: so }, `attribute vec4 aS; uniform vec2 uSo; varying vec3 vC; varying vec2 vU,vN; varying float vA,vZ; ${ALL}
void main(){ float L=70.; vec2 q=(fract(aS.xy+uSo*(1.))-.5)*L+cameraPosition.xz; float g=gustAt(q);
  vec3 p=vec3(q.x,0.,q.y); float d=distance(p,cameraPosition);
  float a=smoothstep(.45,1.1,g+.25*aS.z-.1)*uMist*uRain*smoothstep(L*.5,L*.32,length(q-cameraPosition.xz))*smoothstep(1.5,6.,d);
  a*=openSky(vec3(p.x,.3,p.z),vec3(uDir.x*9.,-8.5,uDir.y*9.),1.2);
  if(a<.01){ gl_Position=vec4(0.,0.,-9.,1.); vA=0.; return; }
  vec3 rt=vec3(viewMatrix[0][0],viewMatrix[1][0],viewMatrix[2][0]); float along=dot(rt.xz,uDir);
  float w=1.6+4.2*abs(along)+aS.z*2., h=(.35+.75*aS.w)*(.7+.6*g);
  p+=rt*position.x*w; p.y+=position.y*h-.04;
  vec4 mv=viewMatrix*vec4(p,1.); gl_Position=projectionMatrix*mv; vZ=-mv.z; vU=position.xy;
  vN=vec2(position.x*w*.10*sign(along+.0001)-uTime*.5+aS.x*9., position.y*h*.16+aS.y*7.); vA=a; vC=dropLight(vec3(q.x,.4,q.y),normalize(p-cameraPosition)); }`,
    `precision highp float; varying vec3 vC; varying vec2 vU,vN; varying float vA,vZ; uniform sampler2D tNoise; ${DEPTH_GLSL}
void main(){ float s=clamp((sceneDist(gl_FragCoord.xy/uRes)-vZ)/.7,0.,1.); if(s<=0.) discard;
  float n=texture2D(tNoise,vN*vec2(.55,1.)).b*.6+texture2D(tNoise,vN*vec2(1.7,2.6)+.3).b*.4;
  float x=1.-vU.x*vU.x, a=vA*s*x*x*smoothstep(1.,.05,vU.y)*smoothstep(0.,.06,vU.y)*smoothstep(.34,.72,n)*.42; if(a<.003) discard; gl_FragColor=vec4(vC*a,a*.9); }`);

  // Water running off the tower roof and the porch edge, swept sideways when a gust hits it
  add(quad(3600), {}, `attribute vec4 aS; ${ALL}${STREAK_VS}
void main(){ float id=floor(aS.x*170.), h=fract(sin(id*91.3)*4758.5), b=fract(sin(id*17.7)*9631.1); vec3 e; bool tower=h<.6;
  if(tower){ float a=h/.6*6.28318, m=mod(a+.3927,.7854)-.3927; e=vec3(TC.x+sin(a)*${(TOWER.roofR + .04).toFixed(2)}/cos(m),${(TOWER.roofY + .0).toFixed(2)},TC.y+cos(a)*${(TOWER.roofR + .04).toFixed(2)}/cos(m)); }
  else e=vec3(mix(${PORCH.x0.toFixed(2)},${PORCH.x1.toFixed(2)},(h-.6)/.4),${PORCH.h.toFixed(2)},${(PORCH.z1 + .03).toFixed(2)});
  float D=tower?1.48:.80, t=fract(uTime/D+aS.y)*D, g=gustAt(e.xz), ws=windSpeed(g);
  vec3 v=vec3(uDir.x*ws*.55*t,-9.8*t-.4,uDir.y*ws*.55*t);
  vec3 p=e+vec3(uDir.x*ws*.27*t*t,-4.9*t*t-.4*t,uDir.y*ws*.27*t*t)+(vec3(aS.z,0.,aS.w)-.5)*(.03+.22*t);
  if(p.y<0.||indoors(p)||aS.z>b*uRain*1.5){ gl_Position=vec4(0.,0.,-9.,1.); vA=0.; return; }
  streak(p,v,.024,.007+.006*aS.w,.75); }`, STREAK_FS);

  const tmp = new THREE.Vector3(), so2 = new THREE.Vector2();
  const update = (dt, cam, camV) => {
    const d = U.uDir.value, g = W.gustAt(cam.x, cam.z), ws = W.speed(g);
    pix.value = 2 * Math.tan(cam.fov / 2) / U.uRes.value.y;
    for (const l of layers) {
      for (let k = 0; k < 4; k++) {
        const v = l.vel[k].set(d.x * ws * (.86 - k * .07), -(7.2 + k * .95), d.y * ws * (.86 - k * .07)), a = l.acc[k].addScaledVector(v, dt);
        l.off[k].set(...['x', 'y', 'z'].map((c, i) => { a[c] %= l.L[i] * 4096; const q = (a[c] - cam[c]) / l.L[i]; return q - Math.floor(q); }));
      }
      l.mesh.material.uniforms.uCamV.value.copy(camV);
      l.mesh.geometry.instanceCount = Math.ceil(l.n * Math.min(1, .25 + W.live.rain * .9) * update.detail);
    }
    so2.addScaledVector(d, ws * 1.05 * dt); so.value.set((so2.x - cam.x) / 70, (so2.y - cam.z) / 70); so.value.x -= Math.floor(so.value.x); so.value.y -= Math.floor(so.value.y);
  };
  update.detail = 1;
  return { scene, update };
}

// Torn leaves tumbling across the lot (solid, so they go in the main scene)
export function makeLeaves(W, map) {
  const g = quad(130), off = { value: new THREE.Vector2() }, acc = new THREE.Vector2();
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { ...W.U, uO: off, map: { value: map } },
    vertexShader: `attribute vec4 aS; uniform vec2 uO; varying vec2 vU; varying vec3 vC; ${GUST_GLSL}${LIGHT_GLSL}${SHELTER_GLSL}
void main(){ float L=60.; vec2 q=(fract(aS.xy+uO*(.75+.0*aS.z))-.5)*L+cameraPosition.xz; if(length(q-TC)<4.6||abs(q.x-(${((PORCH.x0+PORCH.x1)/2).toFixed(1)}))<8.2&&abs(q.y+4.7)<5.4){ gl_Position=vec4(0.,0.,-9.,1.); return; } float g=gustAt(q), t=uTime*(5.+6.*aS.w)+aS.z*40.;
  float air=step(.4,aS.w)*(.25+1.7*aS.z*aS.z)*smoothstep(.35,1.,g); float hop=abs(sin(t*.31))*air;
  vec3 a=normalize(vec3(sin(t*.7),cos(t*.9)*air,cos(t*.6))), b=normalize(cross(a,vec3(.3,1.,sin(t)*air+.01)));
  vec3 p=vec3(q.x,.02+hop,q.y)+(a*position.x+b*(position.y*2.-1.))*(.035+.03*aS.z); p.xz+=vec2(sin(t*.23),cos(t*.19))*.4;
  vU=vec2(position.x*.5+.5,position.y); vec3 l; vC=mix(uAmb,uZen,.5); for(int i=0;i<LAMPS;i++) vC+=lampE(i,p,l)*.6; if(uSurge>0.) vC+=surgeE(p,vec3(0.));
  gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); }`,
    fragmentShader: `precision highp float; varying vec2 vU; varying vec3 vC; uniform sampler2D map; void main(){ vec4 t=texture2D(map,vU); if(t.a<.5) discard; gl_FragColor=vec4(t.rgb*vC*.7,1.); }` }));
  m.frustumCulled = false;
  m.userData.update = (dt, cam) => { const d = W.U.uDir.value, s = W.speed(W.gustAt(cam.x, cam.z)); acc.addScaledVector(d, s * .62 * dt);
    const f = v => v / 60 / .75; off.value.set(f(acc.x) - cam.x / 60 / .75, f(acc.y) - cam.z / 60 / .75); };
  return m;
}
