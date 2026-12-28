// Frame order: mirrored view -> scene -> half-size mist march -> composite -> rain on top -> bloom -> film curve.
import * as THREE from 'three';
import { GUST_GLSL, LIGHT_GLSL, SHELTER_GLSL, DEPTH_GLSL } from './weather.js';

const HF = THREE.HalfFloatType, FS = `varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }`;
export function makePost(renderer, W) {
  const U = W.U, cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)), qs = new THREE.Scene().add(quad); quad.frustumCulled = false;
  const rt = (o = {}) => new THREE.WebGLRenderTarget(4, 4, { type: HF, depthBuffer: false, ...o });
  const depth = new THREE.DepthTexture(4, 4, THREE.UnsignedIntType);
  const A = rt({ depthBuffer: true, samples: 4, depthTexture: depth }), Bf = rt(), V1 = rt(), V2 = rt(), O1 = rt(), O2 = rt(), mips = [0, 1, 2, 3, 4].map(() => rt()), ups = [0, 1, 2, 3].map(() => rt());
  U.tDepth.value = depth;
  // Reads the raw bits, so no compiler can assume broken numbers away. One bad pixel would otherwise bloom into a black square.
  const FIN = 'vec3 fin(vec3 c){ uvec3 b=floatBitsToUint(c)&0x7f800000u; return b.x==0x7f800000u||b.y==0x7f800000u||b.z==0x7f800000u?vec3(0.):clamp(c,0.,400.); }\n';
  const M = (uniforms, fs) => new THREE.ShaderMaterial({ uniforms, vertexShader: FS, fragmentShader: 'precision highp float; varying vec2 vUv;\n' + FIN + fs, depthTest: false, depthWrite: false });
  const inv = { value: new THREE.Matrix4() }, t = () => ({ value: null }), _ = 0;

  // The mist: walk along each view ray through rain curtains and blown spray
  const march = M({ ...U, uInv: inv, uHalf: { value: new THREE.Vector2() } }, /* glsl */`
uniform mat4 uInv; uniform vec3 uHor, uBoltH, uBoltG, uSun, uBoltC; uniform float uClear; uniform float uBoltT; ${GUST_GLSL}${LIGHT_GLSL}${SHELTER_GLSL}${DEPTH_GLSL}
void main(){
  vec4 h=uInv*vec4(vUv*2.-1.,1.,1.); vec3 rd=normalize(h.xyz/h.w-cameraPosition);
  vec4 h0=uInv*vec4(0.,0.,1.,1.); float cz=dot(rd,normalize(h0.xyz/h0.w-cameraPosition));
  float far=min(sceneDist(vUv)/cz,170.);
  float j=fract(52.9829189*fract(dot(floor(gl_FragCoord.xy),vec2(.06711056,.00583715))));
  vec3 fall=vec3(uDir.x*uWind*.9,-8.5,uDir.y*uWind*.9);
  vec3 bg=uBoltG*pow(max(dot(normalize(rd.xz+vec2(1e-4)),uBoltH.xz),0.),uBoltH.y)*smoothstep(-.12,.06,rd.y)*smoothstep(uBoltT*1.5,uBoltT*.45,rd.y/max(length(rd.xz),1e-3))*1.3;       // rain lit up around the bolt
  float T=1., t0=.4; vec3 S=vec3(0.); const float N=26.; float k=log(170./.4);
  for(float i=0.;i<N;i++){
    float t1=.4*exp(k*(i+1.)/N); if(t0>=far) break; float tb=min(t1,far), ds=tb-t0, t=t0+ds*j; vec3 p=cameraPosition+rd*t;
    float g=gustAt(p.xz-uDir*p.y*.55); vec2 q=windUV(p.xz); float ad=uAdv*1.12;
    // curtains lean with height; wisps are stretched along the wind
    float w1=textureLod(tNoise,vec2((q.x-ad-p.y*.9)/44.,(q.y+p.y*.35)/15.),0.).b;
    float w2=textureLod(tNoise,vec2((q.x-ad*1.2-p.y*.5)/13.,(q.y*.8+p.y*1.1)/6.),0.).g;
    float wisp=smoothstep(.30,.78,w1*.62+w2*.38);
    float open=openSky(p,fall,1.5);
    float cur=g*g*(.10+1.9*wisp*wisp)*exp(-max(p.y,0.)/18.);
    float low=exp(-max(p.y,0.)/.55)*smoothstep(.45,1.15,g)*smoothstep(.35,.75,w2)*2.6;
    float sg=.0022*(1.-.45*uClear)+uClear*.0045*exp(-max(p.y,0.)/2.2)+uRain*(.0045+uMist*(.062*cur*open+.030*low*open+.004*open));
    if(indoors(p)) sg=0.;
    float a=1.-exp(-sg*ds); vec3 L=mix(uAmb,uZen,.12)*(.74+.62*wisp*min(g,1.3))*mix(1.,.30,(1.-uClear)*smoothstep(10.,100.,t))+uClear*uBoltC*(.035+.30*pow(max(dot(rd,uSun),0.),10.))+bg*smoothstep(8.,70.,t), l;
    for(int m=0;m<LAMPS;m++){ vec3 e=lampE(m,p,l); float f=max(dot(rd,l),0.); L+=e*(.16+.55*f*f*f*f); }
    S+=T*a*L; T*=1.-a; t0=t1; }
  // past the last step of the walk, the same air carries on to the far woods
  float D=sceneDist(vUv)/cz; if(D>170.&&sceneDist(vUv)<880.){ float a=1.-exp(-(.0022*(1.-.45*uClear)+uRain*(.0045+uMist*.010))*(D-170.)); S+=T*a*(mix(uAmb,uZen,.12)*mix(1.,.34,1.-uClear)+uClear*uBoltC*(.035+.30*pow(max(dot(rd,uSun),0.),10.))); T*=1.-a; }
  // light pouring out of the windows, caught by the rain: only while the tower burns
  if(uSurge>0.){ vec3 o=cameraPosition-vec3(0.,5.,-6.); float b=dot(o,rd), q=b*b-dot(o,o)+2500.; if(q>0.){ q=sqrt(q); float a0=max(-b-q,.3), a1=min(-b+q,far); if(a1>a0){ float ds=(a1-a0)/44.; vec3 s=vec3(0.);
    for(float i=0.;i<44.;i++){ float t=a0+(i+j)*ds; vec3 p=cameraPosition+rd*t; if(indoors(p)) continue; vec2 w=windUV(p.xz); float n=textureLod(tNoise,vec2((w.x-uAdv*1.1-p.y*.7)/17.,(w.y+p.y)/8.),0.).b; s+=surgeE(p,vec3(0.))*(.25+1.6*n*n)*exp(-t*.018)*smoothstep(2500.,300.,dot(p-vec3(0.,5.,-6.),p-vec3(0.,5.,-6.))); }
    S+=s*ds*(.008+.021*uRain*uMist); } } }
  gl_FragColor=vec4(S,T); }`);
  // contact shading: how boxed-in is each pixel by what is right next to it?
  const ao = M({ ...U, uTan: { value: new THREE.Vector2() } }, `uniform vec2 uTan; ${DEPTH_GLSL}
vec3 vp(vec2 u){ float z=sceneDist(u); return vec3((u*2.-1.)*uTan*z,-z); }
void main(){ vec3 c=vp(vUv); float z=-c.z; if(z>45.){ gl_FragColor=vec4(1.); return; } vec2 px=1./vec2(textureSize(tDepth,0));
  vec3 r1=vp(vUv+vec2(px.x*2.,0.))-c, r2=c-vp(vUv-vec2(px.x*2.,0.)), u1=vp(vUv+vec2(0.,px.y*2.))-c, u2=c-vp(vUv-vec2(0.,px.y*2.)); vec3 n=normalize(cross(abs(r1.z)<abs(r2.z)?r1:r2,abs(u1.z)<abs(u2.z)?u1:u2));
  float j=fract(52.9829189*fract(dot(floor(gl_FragCoord.xy),vec2(.06711056,.00583715)))), R=.45, s=0.; vec2 rad=min(R/(z*uTan*2.),vec2(.16));
  for(int i=0;i<10;i++){ float f=float(i), a=(f+j)*2.39996, k=(f+.6)/10.; vec3 d=vp(vUv+vec2(cos(a),sin(a))*rad*k)-c; float q=dot(d,d); s+=max(dot(n,d)/sqrt(q+1e-5)-.10-.004*z,0.)*smoothstep(R*R*1.6,0.,q); }
  gl_FragColor=vec4(vec3(clamp(1.-s*.26,0.,1.)),1.); }`);
  const blur = M({ ...U, tV: t(), uPx: { value: new THREE.Vector2() } }, `uniform sampler2D tV; uniform vec2 uPx; ${DEPTH_GLSL}
void main(){ float d=sceneDist(vUv), w=0.; vec4 s=vec4(0.); for(int y=-2;y<=2;y++) for(int x=-2;x<=2;x++){ vec2 u=vUv+vec2(x,y)*uPx; float k=exp(-abs(sceneDist(u)-d)/(d*.08+.05)); s+=texture2D(tV,u)*k; w+=k; } gl_FragColor=s/w; }`);
  const comp = M({ ...U, tA: t(), tV: t(), tO: t(), uAO: { value: 1 }, uPx: { value: new THREE.Vector2() } }, `uniform sampler2D tA,tV,tO; uniform float uAO; uniform vec2 uPx; ${DEPTH_GLSL}
void main(){ float d=sceneDist(vUv), w=1e-4; vec4 v=texture2D(tV,vUv)*1e-4; float o=1e-4; for(int i=0;i<4;i++){ vec2 u=vUv+(vec2(i&1,i>>1)-.5)*uPx; float k=exp(-abs(sceneDist(u)-d)/(d*.05+.03)); v+=texture2D(tV,u)*k; o+=texture2D(tO,u).r*k; w+=k; } v/=w; o/=w; vec3 a=texture2D(tA,vUv).rgb; a=fin(a); a*=mix(1.,o,uAO); gl_FragColor=vec4(min(a,vec3(30.))*v.a+v.rgb,1.); }`);
  const down = M({ tA: t(), uPx: { value: new THREE.Vector2() }, uFirst: { value: 0 } }, `uniform sampler2D tA; uniform vec2 uPx; uniform float uFirst; vec3 s(vec2 o){ vec3 c=texture2D(tA,vUv+o*uPx).rgb; if(uFirst>.5) c=fin(c); if(uFirst>.5) c/=1.+max(c.r,max(c.g,c.b))*.12; return c; }
void main(){ gl_FragColor=vec4(s(vec2(0.))*.25+(s(vec2(1.,1.))+s(vec2(-1.,1.))+s(vec2(1.,-1.))+s(vec2(-1.,-1.)))*.125+(s(vec2(2.,0.))+s(vec2(-2.,0.))+s(vec2(0.,2.))+s(vec2(0.,-2.)))*.0625,1.); }`);
  const up = M({ tA: t(), tB: t(), uPx: { value: new THREE.Vector2() } }, `uniform sampler2D tA,tB; uniform vec2 uPx; void main(){ vec3 c=vec3(0.); for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++) c+=texture2D(tB,vUv+vec2(x,y)*uPx).rgb*(x==0?2.:1.)*(y==0?2.:1.)/16.; gl_FragColor=vec4(mix(texture2D(tA,vUv).rgb,c,.62),1.); }`);
  const out = M({ ...U, tA: t(), tB: t(), uExp: { value: 1 } }, `uniform sampler2D tA,tB; uniform float uExp,uTime,uFlash,uClear; 
vec3 film(vec3 x){ return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.); }
void main(){ vec3 c=mix(fin(texture2D(tA,vUv).rgb),texture2D(tB,vUv).rgb,.17)*uExp; vec2 q=vUv-.5; c*=1.-dot(q,q)*.8;
  float l=dot(c,vec3(.2126,.7152,.0722)); c=mix(vec3(l),c,mix(.80,1.06,uClear)); c=mix(film(c),film(vec3(l))*c/max(l,1e-4),.25); c=clamp(c,0.,1.); c=mix(c,c*c*(3.-2.*c),.18);
  c=mix(c*12.92,1.055*pow(max(c,vec3(1e-5)),vec3(1./2.4))-.055,step(.0031308,c));
  float n=fract(sin(dot(gl_FragCoord.xy+fract(uTime)*91.,vec2(12.9898,78.233)))*43758.5453)-.5; gl_FragColor=vec4(c+n*.022*(1.-min(l,1.)*.5),1.); }`);

  // mirror
  const refl = { texture: { value: null }, matrix: { value: new THREE.Matrix4() } };
  const R = new THREE.WebGLRenderTarget(4, 4, { type: HF, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }); refl.texture.value = R.texture;
  const mc = new THREE.PerspectiveCamera();
  const run = (mat, target) => { quad.material = mat; renderer.setRenderTarget(target); renderer.render(qs, cam); };
  let w = 4, h = 4;
  return {
    refl, A, raw: Bf, fog: V2, ao: true,
    size(W2, H2) { w = W2; h = H2; A.setSize(w, h); Bf.setSize(w, h); const a = Math.ceil(w / 2), b = Math.ceil(h / 2); V1.setSize(a, b); V2.setSize(a, b); O1.setSize(a, b); O2.setSize(a, b); R.setSize(a, b); mips.forEach((m, i) => m.setSize(Math.max(2, w >> i + 1), Math.max(2, h >> i + 1))); ups.forEach((m, i) => m.setSize(Math.max(2, w >> i + 1), Math.max(2, h >> i + 1))); U.uRes.value.set(w, h); },
    render(world, ground, rainScene, camera) {
      renderer.autoClear = true;
      // reflection
      mc.copy(camera, false); const e = new THREE.Vector3().setFromMatrixPosition(camera.matrixWorld), f = new THREE.Vector3(0, 0, -1).transformDirection(camera.matrixWorld), u = new THREE.Vector3(0, 1, 0).transformDirection(camera.matrixWorld);
      for (const v of [e, f, u]) v.y *= -1; mc.position.copy(e); mc.up.copy(u); mc.lookAt(e.clone().add(f)); mc.updateMatrixWorld(); mc.projectionMatrix.copy(camera.projectionMatrix); mc.projectionMatrixInverse.copy(camera.projectionMatrixInverse);
      refl.matrix.value.set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, .5, .5, 0, 0, 0, 1).multiply(mc.projectionMatrix).multiply(mc.matrixWorldInverse);
      const fog = world.scene.fog; fog.color.setRGB(...U.uHor.value.toArray().map(v => v * .5)); fog.density = .010 + .006 * W.live.rain * W.live.mist;
      const near = world.lights.some(l => l.shadow.needsUpdate) || Math.hypot(camera.position.x + 4, camera.position.z + 6) < 17; world.props.concat(world.far, world.trees).forEach(o => o.visible = near && world.lights.some(l => l.shadow.needsUpdate)); ground.visible = world.grass.visible = false; renderer.setRenderTarget(R); renderer.render(world.scene, mc); ground.visible = world.grass.visible = true; world.far.concat(world.trees).forEach(o => o.visible = true); world.props.forEach(o => o.visible = near);        // furniture is only drawn when you could see it
      fog.density = 0;
      renderer.setRenderTarget(A); renderer.render(world.scene, camera);
      renderer.autoClear = false;
      inv.value.multiplyMatrices(camera.matrixWorld, camera.projectionMatrixInverse);
      // quads use their own camera, so hand the shaders the real eye position
      cam.position.copy(camera.position); 
      run(march, V1); blur.uniforms.tV.value = V1.texture; blur.uniforms.uPx.value.set(1 / V1.width, 1 / V1.height); run(blur, V2);
      if (this.ao) { ao.uniforms.uTan.value.set(1 / camera.projectionMatrix.elements[0], 1 / camera.projectionMatrix.elements[5]); run(ao, O1); blur.uniforms.tV.value = O1.texture; run(blur, O2); } comp.uniforms.uAO.value = this.ao ? .9 : 0; comp.uniforms.tO.value = O2.texture;
      comp.uniforms.tA.value = A.texture; comp.uniforms.tV.value = V2.texture; comp.uniforms.uPx.value.set(1 / V2.width, 1 / V2.height); run(comp, Bf);
      renderer.setRenderTarget(Bf); renderer.render(rainScene, camera);
      let src = Bf; mips.forEach((m, i) => { down.uniforms.tA.value = src.texture; down.uniforms.uPx.value.set(1 / src.width, 1 / src.height); down.uniforms.uFirst.value = i ? 0 : 1; run(down, m); src = m; });
      for (let i = 3; i >= 0; i--) { up.uniforms.tA.value = mips[i].texture; up.uniforms.tB.value = src.texture; up.uniforms.uPx.value.set(1 / src.width, 1 / src.height); run(up, ups[i]); src = ups[i]; }
      out.uniforms.tA.value = Bf.texture; out.uniforms.tB.value = src.texture; out.uniforms.uExp.value = W.exposure * (W.adapt || 1); run(out, null);
    }
  };
}
