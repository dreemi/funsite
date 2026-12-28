// Light that knows where the walls are.
// tools/bake.cpp traces the sky through the real windows (and the candle's bounce) into two small 3D grids.
// Every material reads them, so rooms are lit from their windows, with dark corners and shaded undersides.
import * as THREE from 'three';

// Anything that is not a real number becomes black here, before a reflection, a blur or the next surface can spread it
export const REAL_GLSL = 'vec3 real(vec3 c){ uvec3 b=floatBitsToUint(c)&0x7f800000u; return b.x==0x7f800000u||b.y==0x7f800000u||b.z==0x7f800000u?vec3(0.):clamp(c,0.,400.); }\n';

export const GI_GLSL = /* glsl */`
precision highp sampler3D;
uniform sampler3D tSkyGI, tRoomGI, tCandleGI; uniform vec3 uS0, uS1, uC0, uC1; uniform vec4 uOpen; uniform vec3 uCandle;
bool inRoom(vec3 p){ vec2 a=abs(p.xz-vec2(0.,-6.)); float o=max(max(a.x,a.y),(a.x+a.y)*.70710678);
  return (p.y<10.14&&o<3.72+.6*clamp((p.y-7.72)/2.4,0.,1.)) || (p.y<2.96&&p.x>-13.24&&p.x<-2.6&&p.z>-9.24&&p.z<-3.16); }
vec4 skySH(vec3 p, vec3 n){                                   // x: brightness, yzw: which way it comes from
  vec3 q=(p+n*.20-uS0)/uS1, e=min(q,1.-q)*uS1; float k=smoothstep(0.,1.2,min(min(e.x,e.z),q.y<.5?9.:e.y));
  if(inRoom(p+n*.12)) return texture(tRoomGI,clamp(q,0.,1.));
  return mix(uOpen,texture(tSkyGI,clamp(q,0.,1.)),k);
}
// eyes adapt far more than a screen can, so the dim end is lifted; direction and falloff survive
uniform float uLift;
float lift(float e){ return uLift*pow(max(e,0.),.55); }
float skyE(vec3 p, vec3 n){ vec4 s=skySH(p,n); return lift(max(s.x+2.*dot(s.yzw,n),s.x*.12)); }
float candleE(vec3 p, vec3 n){ if(!inRoom(p+n*.12)) return 0.; vec3 q=(p+n*.20-uC0)/uC1; if(any(lessThan(q,vec3(0.)))||any(greaterThan(q,vec3(1.)))) return 0.;
  vec3 fe=min(q,1.-q)*uC1; float ed=smoothstep(0.,.25,min(fe.x,fe.z));
  vec4 s=texture(tCandleGI,q)*ed; return 1.0*pow(max(s.x+2.*dot(s.yzw,n),s.x*.12),.62); }
`;
export const TOP_GLSL = /* glsl */`
uniform sampler2D tTop; uniform vec4 uTopBox; uniform float uTopH;
float underSky(vec3 p){                                       // top-down height map: is anything above this point?
  vec2 u=(p.xz-uTopBox.xy)/uTopBox.zw; if(u.x<0.||u.y<0.||u.x>1.||u.y>1.) return 1.; float s=0.;
  for(int i=0;i<4;i++){ vec2 o=(vec2(i&1,i>>1)-.5)*.0022; s+=smoothstep(.30,.08,uTopH*(1.-texture2D(tTop,u+o).x)-p.y); } return s*.25; }
`;

const U = {};
export async function loadGI(W) {
  const read = async n => {
    const r = await fetch(`assets/${n}.bin`); if (!r.ok) throw Error(n); const b = await r.arrayBuffer(), h = new Float32Array(b, 0, 16), t = new THREE.Data3DTexture(new Uint16Array(b, 64), h[6], h[7], h[8]);
    t.userData = { raw: b }; t.type = THREE.HalfFloatType; t.format = THREE.RGBAFormat; t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; return { t, h };
  };
  const v = (h, i) => new THREE.Vector3(h[i], h[i + 1], h[i + 2]), one = new THREE.Data3DTexture(new Uint16Array(4), 1, 1, 1); one.type = THREE.HalfFloatType; one.needsUpdate = true;
  const flat = { t: one, h: [0, -999, 0, 1, 1, 1, 1, 1, 1, .5, 0, .25, 0] }, [s, c, m] = await Promise.all(['light_sky', 'light_candle', 'light_rooms'].map(n => read(n).catch(() => flat)));
  Object.assign(U, { tSkyGI: { value: s.t }, uS0: { value: v(s.h, 0) }, uS1: { value: v(s.h, 3) }, uOpen: { value: new THREE.Vector4(s.h[9], s.h[10], s.h[11], s.h[12]) },
    tRoomGI: { value: m.t }, tCandleGI: { value: c.t }, uC0: { value: v(c.h, 0) }, uC1: { value: v(c.h, 3) }, uCandle: { value: new THREE.Vector3() },
    tTop: { value: null }, uTopBox: { value: new THREE.Vector4(-32, -32, 64, 64) }, uTopH: { value: 24 }, uLift: { value: 1.3 } });
  Object.assign(W.U, U);
  // The rooms were traced with every door shut. What each open door adds is kept separately and mixed in as it swings.
  const add = (await Promise.all(['front', 'porch'].map(async n => { const r = await fetch(`assets/light_door_${n}.bin`); if (!r.ok) throw Error(n); const b = await r.arrayBuffer(), h = new Uint16Array(b, 0, 8); return { x: h[0], y: h[1], z: h[2], w: h[3], h: h[4], d: h[5], v: new Uint16Array(b, 16) }; })).catch(() => [])), im = m.t.image, shut = im.data?.slice(), F = THREE.DataUtils, was = [0, 0];
  U.lightDoors = open => {
    if (!shut || !add.length || open.every((o, i) => Math.abs(o - was[i]) < .001)) return; add.forEach((a, k) => { if (Math.abs(open[k] - was[k]) < .001) return; was[k] = open[k];
      for (let z = 0; z < a.d; z++) for (let y = 0; y < a.h; y++) for (let x = 0; x < a.w; x++) { const i = (x + y * a.w + z * a.w * a.h) * 4, j = (x + a.x + (y + a.y) * im.width + (z + a.z) * im.width * im.height) * 4; for (let c = 0; c < 4; c++) im.data[j + c] = F.toHalfFloat(F.fromHalfFloat(shut[j + c]) + open[k] * F.fromHalfFloat(a.v[i + c])); } });
    m.t.needsUpdate = true; };
}
export const lightDoors = open => U.lightDoors?.(open);

// Teach a built-in material to use the traced light, and to get wet where the sky can reach it.
export function giMaterial(m, W) {
  if (m.userData.gi) return; m.userData.gi = true;
  const old = m.onBeforeCompile, key = m.customProgramCacheKey();
  m.onBeforeCompile = (s, r) => {
    old?.call(m, s, r); Object.assign(s.uniforms, W.U);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWp;').replace('#include <fog_vertex>', `#include <fog_vertex>
 vWp=transformed;
#ifdef USE_INSTANCING
 vWp=(instanceMatrix*vec4(vWp,1.)).xyz;
#endif
 vWp=(modelMatrix*vec4(vWp,1.)).xyz;`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vWp;\n' + GI_GLSL + TOP_GLSL + REAL_GLSL + 'uniform sampler2D tNoise; uniform float uRain, uTime, uSurge; uniform vec3 uAmb, uZen, uSgC;\n')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
 vec3 gN=inverseTransformDirection(normal,viewMatrix), gF=inverseTransformDirection(nonPerturbedNormal,viewMatrix);
 float gWet=underSky(vWp+gF*.10)*clamp(uRain*1.3,0.,1.)*mix(.55,1.,max(gF.y,0.));
 { float run=texture2D(tNoise,vec2((vWp.x+vWp.z)*.9,vWp.y*.16+uTime*.05)).b; gWet*=mix(.6+.6*run,1.,max(gF.y,0.)); gWet=min(gWet,1.); }
 ${m.userData.dull ? 'gWet*=.35;' : ''} diffuseColor.rgb*=mix(1.,.55,gWet*(1.-metalnessFactor)); roughnessFactor=mix(roughnessFactor,.13,gWet*.85);`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
 ${m.userData.noDirect ? 'reflectedLight.directSpecular*=0.;' : ''}
 vec3 gSky=mix(uAmb,uZen,.35), gP=vWp+(gF-gN)*.20; reflectedLight.indirectDiffuse=material.diffuseColor*(gSky*skyE(gP,gN)+uCandle*candleE(gP,gN)); if(uSurge>0.){ if(inRoom(gP)) reflectedLight.indirectDiffuse+=material.diffuseColor*uSgC*.020; else if(vWp.z>-3.){ vec3 l=vec3(clamp(vWp.x,-12.4,-6.),1.65,-3.)-vWp; float d=dot(l,l); reflectedLight.indirectDiffuse+=material.diffuseColor*uSgC*.30*max(dot(gN,l)/sqrt(d),0.)*(-l.z/sqrt(d))/(d+1.2); } }
 { vec3 gR=inverseTransformDirection(reflect(-normalize(vViewPosition),normal),viewMatrix); vec4 a=skySH(vWp,gF); float o=clamp((a.x+3.*dot(a.yzw,gR))/max(uOpen.x+3.*dot(uOpen.yzw,gR),.08),0.,1.); reflectedLight.indirectSpecular=real(reflectedLight.indirectSpecular*o); reflectedLight.directSpecular=real(reflectedLight.directSpecular); }`)
      .replace('#include <opaque_fragment>', '#include <opaque_fragment>\n gl_FragColor.rgb=real(gl_FragColor.rgb);');
  };
  m.customProgramCacheKey = () => key + '|gi' + (m.userData.dull || '') + (m.userData.noDirect ? 'n' : ''); m.needsUpdate = true;
}

// One look straight down at load: what is under a roof, a car or a table, and how high the thing above it is
export function bakeTop(renderer, world, hide) {
  const N = 1024, rt = new THREE.WebGLRenderTarget(N, N, { depthTexture: new THREE.DepthTexture(N, N, THREE.UnsignedIntType) }), b = U.uTopBox.value, H = U.uTopH.value;
  const c = new THREE.OrthographicCamera(-b.z / 2, b.z / 2, b.w / 2, -b.w / 2, 0, H); c.position.set(b.x + b.z / 2, H, b.y + b.w / 2); c.up.set(0, 0, 1); c.lookAt(c.position.x, 0, c.position.z); c.updateMatrixWorld();
  // looking down with +z up on screen puts +x on the left, so flip it back
  c.projectionMatrix.elements[0] *= -1; c.projectionMatrixInverse.copy(c.projectionMatrix).invert();
  const was = hide.map(o => o.visible); hide.forEach(o => o.visible = false); const old = world.scene.overrideMaterial, bg = renderer.getRenderTarget();
  world.scene.overrideMaterial = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }); renderer.setRenderTarget(rt); renderer.autoClear = true; renderer.render(world.scene, c); renderer.setRenderTarget(bg);
  world.scene.overrideMaterial = old; hide.forEach((o, i) => o.visible = was[i]); U.tTop.value = rt.depthTexture;
}
