// Wet asphalt, puddles, the road and the soil: one flat plane, one shader, a true mirrored reflection.
import * as THREE from 'three';
import { GI_GLSL, TOP_GLSL, REAL_GLSL } from './gi.js';
import { GUST_GLSL, LIGHT_GLSL, SHELTER_GLSL, ROAD } from './weather.js';

// Bent grass shows its pale side. Far off, that flash is all you see of a gust, so it grows with distance.
// living, tired, straw and dead, in drifts across the field and mixed blade by blade. Blades, tufts and bare distance all share it.
export const GRASS_MIX_GLSL = `vec3 grassMix(vec2 q, float y, float k){ float k1=textureLod(tNoise,q/61.+.2,0.).a, k2=textureLod(tNoise,q/9.+.7,0.).g, dry=clamp((k1-.42)*1.9+(k2-.5)*.9+(k-.5)*1.15+.42,0.,1.);
  vec3 c=mix(vec3(.105,.165,.050),vec3(.215,.225,.082),smoothstep(0.,.42,dry)); c=mix(c,vec3(.50,.39,.185),smoothstep(.40,.74,dry)); c=mix(c,vec3(.27,.175,.10),smoothstep(.80,1.,dry)); return mix(c,vec3(.46,.36,.18),smoothstep(.55,1.,y)*.55); }
`;
export const SHEEN_GLSL = 'float gustSheen(float g, float d){ return mix(1.,mix(.94,1.62,smoothstep(.42,1.20,g)),smoothstep(18.,75.,d)); }\n';

// flat where you walk and along the highway, rising into low wooded hills far away
const CELL = 30, N = 60; let field;
export function hillAt(W, x, z) {
  if (!field) { field = new Float32Array((N + 1) ** 2); const ss = (a, b, v) => { v = Math.min(1, Math.max(0, (v - a) / (b - a))); return v * v * (3 - 2 * v); }; for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) { const X = (i - N / 2) * CELL, Z = (j - N / 2) * CELL; field[j * (N + 1) + i] = ss(170, 560, Math.hypot(X, Z)) * ss(30, 210, Math.abs(Z - ROAD)) * (4 + 34 * W.tex(0, X / 820 + .1, Z / 820 + .3)); } }
  const u = Math.min(N - .001, Math.max(0, x / CELL + N / 2)), v = Math.min(N - .001, Math.max(0, z / CELL + N / 2)), i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, h = (p, q) => field[(j + q) * (N + 1) + i + p];
  return (h(0, 0) * (1 - a) + h(1, 0) * a) * (1 - b) + (h(0, 1) * (1 - a) + h(1, 1) * a) * b;
}

export function makeGround(W, tex, refl) {
  const mat = new THREE.ShaderMaterial({
    uniforms: { ...W.U, tA: { value: tex.asphalt_c }, tN: { value: tex.asphalt_n }, tG: { value: tex.grass_c }, tRefl: refl.texture, uReflM: refl.matrix },
    vertexShader: `varying vec3 vW; void main(){ vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`,
    fragmentShader: /* glsl */`
precision highp float; varying vec3 vW;
#include <packing>
uniform sampler2D tBolt; uniform mat4 uBoltM; uniform vec3 uBoltC, uBoltD, uBoltH, uBoltG; uniform float uFlash, uWet, uClear, uWarm;
uniform sampler2D tA,tN,tG,tRefl; uniform mat4 uReflM;
${GUST_GLSL}${LIGHT_GLSL}${SHELTER_GLSL}${GI_GLSL}${TOP_GLSL}${SHEEN_GLSL}${GRASS_MIX_GLSL}${REAL_GLSL}
float box(vec2 p, vec2 a, vec2 b){ vec2 c=(a+b)*.5, h=(b-a)*.5, d=abs(p-c)-h; return length(max(d,0.))+min(max(d.x,d.y),0.); }
vec2 h22(vec2 p){ vec3 a=fract(p.xyx*vec3(.1031,.1030,.0973)); a+=dot(a,a.yzx+33.33); return fract((a.xx+a.yz)*a.zy); }
// expanding rings where drops land in standing water
vec2 rings(vec2 p, float size, float rate, float amount){
  vec2 g=p/size, id=floor(g), n=vec2(0.);
  for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){
    vec2 c=id+vec2(x,y), h=h22(c); float t=uTime*rate+h.x*7.; float k=floor(t); t-=k;
    vec2 o=h22(c+k*17.3); if(h22(c+k*3.1).y>amount) continue;
    vec2 d=g-(c+.2+.6*o); float r=length(d), w=r-t*1.05;
    n+=d/(r+.01)*sin(w*34.)*smoothstep(.13,0.,abs(w))*(1.-t)*(1.-t);
  } return n; }
float line(float x,float w){ float f=fwidth(x); return 1.-smoothstep(w-f,w+f,abs(x)); }
void main(){
  vec2 p=vW.xz; vec3 V=cameraPosition-vW; float dist=length(V); V/=dist;
  float g=gustAt(p), ws=windSpeed(g);
  vec4 nz=texture2D(tNoise,p/19.), nf=texture2D(tNoise,p/4.3);
  // what is paved
  float cx=p.x-13.-1.6*sin((p.y-15.)*.105), mouth=smoothstep(38.,45.,p.y)*4.;         // the drive bends a little and opens at the road
  float lot=min(min(box(p,vec2(-5.,.2),vec2(20.,15.)),box(p,vec2(4.9,-9.3),vec2(10.1,1.5))), max(abs(cx)-2.6-mouth, max(13.-p.y,p.y-46.)));
  float road=abs(p.y-${ROAD}.)-4.2;
  float edge=(nf.b-.5)*.7+(nz.b-.5)*.5, sd=min(lot,road)+edge;
  float pave=smoothstep(.12,-.12,sd);
  vec3 a1=texture2D(tA,p/3.4).rgb, a2=texture2D(tA,vec2(p.y,-p.x)/9.1).rgb;
  vec3 alb=mix(a1,a2,.35)*.85*(.7+.6*nz.g);
  vec3 soil=texture2D(tG,p/2.7).rgb*vec3(.37,.42,.27)*(.6+.7*nz.b);
  soil=mix(vec3(dot(soil,vec3(.3,.5,.2))),soil,.55)*.8;
  // far off, where single blades are too small to draw, the ground takes the colour of the grass
  float turfy=smoothstep(14.,70.,dist); { vec3 turf=grassMix(p,.8,.5)*(1.15+.55*nz.b)*mix(vec3(1.),vec3(1.0,.77,.48),uClear*uWarm)*gustSheen(g,dist); soil=mix(soil,turf,turfy); }
  // paint, worn by the grain of the asphalt
  float wear=smoothstep(.12,.42,a1.g+nf.b*.35-.12), pt=0., yl=0.;
  if(road<0.){ yl=line(abs(p.y-${ROAD}.)-.14,.055); pt=line(abs(p.y-${ROAD}.)-3.75,.06); }
  alb=mix(alb,vec3(.62),pt*wear*.8); alb=mix(alb,vec3(.62,.42,.07),yl*wear*.85);
  float oil=smoothstep(.55,.8,nz.a)*smoothstep(3.,.5,abs(p.y-4.))*step(0.,p.x); alb*=1.-.45*oil;
  alb=mix(soil,alb,pave);
  // how wet it is: the middle of the forecourt stays half dry
  vec3 fall=vec3(uDir.x*ws*.8,-8.5,uDir.y*ws*.8);
  float open=openSky(vec3(p.x,.02,p.y),fall,1.6)*underSky(vec3(p.x-uDir.x*.15,.05,p.y-uDir.y*.15));
  float drift=max(open,smoothstep(.62,.35,nz.a+.15*nf.a)*.55);
  float wet=mix(.12,1.,drift)*uWet;
  float h=nz.a*.62+nf.a*.3+(a1.g-.2)*.3;
  float gut=smoothstep(1.4,0.,abs(road-.1))*pave*.10;          // water collects along the road edge
  float pud=smoothstep(.47,.40,h-gut-.04*uRain)*pave*drift;
  float film=mix(.38,1.,pud)*wet*mix(.35,1.,pave);
  // normals: grain, drop rings, and ripples combed by the wind
  float near=1./(1.+dist*dist*.004), fine=smoothstep(26.,5.,dist);
  vec3 tn=texture2D(tN,p/3.4).xyz*2.-1.;
  vec2 n=tn.xy*.34*(1.-pud*.95)*near;
  float ra=rainAt(vW,g)*open;
  if(dist<26.) n+=(rings(p,.34,1.9,ra)+rings(p+7.7,.21,2.6,ra)*.8)*fine*(.05+.20*pud);
  vec2 q=windUV(p); float sl=uAdv*.16;
  vec2 e=vec2(.03,0.); vec2 wu=vec2((q.x-sl)/1.5,q.y/4.2), wv=vec2((q.x-sl*1.7)/.52+.4,q.y/1.3);
  #define WV(o) (texture2D(tNoise,wu+(o)).b+.45*texture2D(tNoise,wv+(o)*2.).b)
  float w0=WV(vec2(0.)); vec2 wg=vec2(WV(e.xy)-w0,WV(e.yx)-w0);
  vec2 wn=uDir*wg.x+vec2(-uDir.y,uDir.x)*wg.y;
  n+=wn*(.04+.20*g)*(.12+pud)*open*near;
  vec3 Nn=normalize(vec3(n.x,1.,n.y));
  // mirror
  float rough=mix(.55,.10,pud)+(1.-fine)*.16*ra+.05*g*open;
  vec4 rc=uReflM*vec4(vW,1.); vec2 uv=rc.xy/rc.w;
  vec2 off=(viewMatrix*vec4(Nn.x,0.,Nn.z,0.)).xy*vec2(.16,.30)/(1.+dist*.02);
  float lod=1.+rough*6.5; vec3 R=vec3(0.); float tw=0.;
  for(int i=-2;i<=3;i++){ float f=float(i), w=exp(-f*f*.22); vec2 u=uv+off+vec2(0.,f*(.012+rough*.05));
    R+=min(real(textureLod(tRefl,clamp(u,.002,.998),lod*.62).rgb),vec3(9.))*w; tw+=w; } R/=tw;
  float nv=clamp(dot(Nn,V),.02,1.); float F=.025+.975*pow(1.-nv,5.); F=min(F,.72);
  // light
float sky=skyE(vec3(p.x,.03,p.y),vec3(0.,1.,0.))/uLift*1.3;
  vec3 E=mix(uZen,uAmb,.35)*sky, S=vec3(0.), l;
  for(int i=0;i<LAMPS;i++){ vec3 c=lampE(i,vW,l); E+=c*max(l.y,0.); vec3 H=normalize(l+V); float s=mix(60.,260.,pud); S+=c*pow(max(dot(Nn,H),0.),s)*s*.0016*film; }
  if(uSurge>0.) E+=surgeE(vW+vec3(0.,.05,0.),vec3(0.,1.,0.));
  E+=uCandle*candleE(vec3(p.x,.03,p.y),vec3(0.,1.,0.));
  if(uBoltC.x>.0004){ vec4 b=uBoltM*vec4(vW+vec3(0.,.03,0.),1.); vec3 q=b.xyz/b.w; float lit=1.; if(all(greaterThan(q.xy,vec2(0.)))&&all(lessThan(q.xy,vec2(1.)))){ lit=0.; for(int i=0;i<4;i++) lit+=.25*step(q.z-.0008,unpackRGBAToDepth(texture2D(tBolt,q.xy+(vec2(i&1,i>>1)-.5)*.0009))); } E+=uBoltC*lit*mix(uBoltD.y,mix(.7,.065,uClear)*.8,turfy*(1.-pave)); }
  if(uFlash>.002){ vec3 q=reflect(-V,Nn); S+=uBoltG*pow(max(dot(normalize(q.xz),uBoltH.xz),0.),uBoltH.y*1.6)*smoothstep(0.,.06,q.y)*film*(.4+14.*pow(1.-max(Nn.y*V.y,0.),4.)); }   // the bolt, mirrored in the wet road
  vec3 col=alb*mix(1.,.5,wet*pave)*mix(1.,.55,wet*(1.-pave)*(1.-turfy))*E;
  col=mix(col,R,F*film)+S;
  // rain bursting off the ground: a pale fuzz that thickens with distance and runs downwind in streaks
  vec3 glow=mix(uAmb,uZen,.4)*.9; for(int i=0;i<LAMPS;i++) glow+=lampE(i,vW+vec3(0.,.15,0.),l)*.30; if(uSurge>0.) glow+=surgeE(vW+vec3(0.,.15,0.),vec3(0.))*.5;
  float ad=uAdv*1.25; vec2 ws1=vec2((q.x-ad)/15.,q.y/3.1), ws2=vec2((q.x-ad*1.12)/38.+.3,q.y/9.);
  ws1.y+=.12*texture2D(tNoise,vec2((q.x-ad*.7)/30.,q.y/22.)).g;
  float st=texture2D(tNoise,ws1).b*.55+texture2D(tNoise,ws2).b*.45;
  float snake=smoothstep(.43,.68,st+.10*(g-.6));
  float graze=1.-exp(-dist*.055);
  float fuzz=ra*(.03+.30*graze)*mix(.5,1.,pave)+snake*(.10+.42*graze)*smoothstep(.35,1.05,g)*uMist*open*1.15;
  col=mix(col,glow,clamp(fuzz,0.,.8));
  gl_FragColor=vec4(real(col),1.);
}`
  });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(CELL * N, CELL * N, N, N).rotateX(-Math.PI / 2), mat), q = m.geometry.attributes.position; for (let i = 0; i < q.count; i++) q.setY(i, hillAt(W, q.getX(i), q.getZ(i)));
  m.frustumCulled = false; return m;
}
