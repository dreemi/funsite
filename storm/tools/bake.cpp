// Traces the light grids used by js/gi.js.   g++ -O3 -march=native -ffast-math -fopenmp bake.cpp -o bake
// ./bake tris.bin outdir cx cy cz [x y z brightness, for each further candle]      tris.bin: float32 x 12 per triangle (three corners, then linear rgb albedo)
#include <cstdio>
#include <cstdlib>
#include <cmath>
#include <vector>
#include <algorithm>
#include <cstdint>
#include <string>
#include <omp.h>
struct V{float x,y,z;};
static inline V operator+(V a,V b){return{a.x+b.x,a.y+b.y,a.z+b.z};} static inline V operator-(V a,V b){return{a.x-b.x,a.y-b.y,a.z-b.z};} static inline V operator*(V a,float s){return{a.x*s,a.y*s,a.z*s};}
static inline float dot(V a,V b){return a.x*b.x+a.y*b.y+a.z*b.z;} static inline V cross(V a,V b){return{a.y*b.z-a.z*b.y,a.z*b.x-a.x*b.z,a.x*b.y-a.y*b.x};} static inline V norm(V a){float l=sqrtf(dot(a,a));return a*(1.f/(l+1e-20f));}
struct T{V a,e1,e2,n;float alb;}; struct N{V lo,hi;int l,c;};
std::vector<T> t; std::vector<N> bn;
static void bb(int s,int e,V&lo,V&hi){lo={1e9,1e9,1e9};hi={-1e9,-1e9,-1e9};for(int i=s;i<e;i++)for(V p:{t[i].a,t[i].a+t[i].e1,t[i].a+t[i].e2}){lo={std::min(lo.x,p.x),std::min(lo.y,p.y),std::min(lo.z,p.z)};hi={std::max(hi.x,p.x),std::max(hi.y,p.y),std::max(hi.z,p.z)};}}
static void build(int k,int s,int e){V lo,hi;bb(s,e,lo,hi);bn[k].lo=lo;bn[k].hi=hi;if(e-s<=4){bn[k].l=s;bn[k].c=e-s;return;}V d=hi-lo;int ax=d.x>d.y?(d.x>d.z?0:2):(d.y>d.z?1:2);auto ce=[&](const T&q){V c=q.a*3.f+q.e1+q.e2;return ax==0?c.x:ax==1?c.y:c.z;};int m=(s+e)/2;std::nth_element(t.begin()+s,t.begin()+m,t.begin()+e,[&](const T&a,const T&b){return ce(a)<ce(b);});int c=bn.size();bn.push_back({});bn.push_back({});bn[k].l=c;bn[k].c=0;build(c,s,m);build(c+1,m,e);}
static int hit(V o,V d,float&tm,bool any){V i={1/d.x,1/d.y,1/d.z};int st[64],sp=0,best=-1;st[sp++]=0;while(sp){N&q=bn[st[--sp]];float a=(q.lo.x-o.x)*i.x,b=(q.hi.x-o.x)*i.x,c=(q.lo.y-o.y)*i.y,e=(q.hi.y-o.y)*i.y,f=(q.lo.z-o.z)*i.z,g=(q.hi.z-o.z)*i.z;float n=std::max({std::min(a,b),std::min(c,e),std::min(f,g),0.f}),x=std::min({std::max(a,b),std::max(c,e),std::max(f,g),tm});if(n>x)continue;if(!q.c){st[sp++]=q.l;st[sp++]=q.l+1;continue;}for(int k=q.l;k<q.l+q.c;k++){T&r=t[k];V p=cross(d,r.e2);float de=dot(r.e1,p);if(fabsf(de)<1e-12f)continue;float iv=1/de;V s=o-r.a;float u=dot(s,p)*iv;if(u<0||u>1)continue;V w=cross(s,r.e1);float v=dot(d,w)*iv;if(v<0||u+v>1)continue;float z=dot(r.e2,w)*iv;if(z>1e-4f&&z<tm){tm=z;best=k;if(any)return k;}}}return best;}
struct R{uint32_t s;float f(){s^=s<<13;s^=s>>17;s^=s<<5;return(s>>8)*(1.f/16777216.f);}};
// Storm-dusk sky: dim overcast, brighter where the cloud is thinner, up-wind over the road
static const V key=norm({-.62f,.38f,.68f}); static float SK=1;
static float sky(V d){if(d.y<0)return .05f*SK;float k=std::max(0.f,dot(d,key));return SK*(.42f*(1+2*d.y)/3+1.9f*k*k*k);}
static V cosd(V n,R&r){float a=6.2831853f*r.f(),u=r.f(),s=sqrtf(u);V t1=norm(fabsf(n.y)<.9f?cross(n,{0,1,0}):cross(n,{1,0,0})),t2=cross(n,t1);return norm(t1*(cosf(a)*s)+t2*(sinf(a)*s)+n*sqrtf(1-u));}
static uint16_t half(float f){if(f!=f)f=0;union{float f;uint32_t i;}u={f};uint32_t s=(u.i>>16)&0x8000;int e=((u.i>>23)&255)-112;uint32_t m=(u.i>>13)&1023;if(e<=0)return s;if(e>30)return s|0x7bff;return s|(e<<10)|m;}
static bool inside(V p){float x=fabsf(p.x),z=fabsf(p.z+6),a=std::max({x,z,(x+z)*.70710678f});if(p.y<10.14f&&a<3.72f+.6f*std::min(1.f,std::max(0.f,(p.y-7.72f)/2.4f)))return true;return p.y<2.96f&&p.x>-13.24f&&p.x<-2.6f&&p.z>-9.24f&&p.z<-3.16f;}
int main(int c,char**v){FILE*f=fopen(v[1],"rb");float q[12];while(fread(q,4,12,f)==12){V a={q[0],q[1],q[2]},b={q[3],q[4],q[5]},d={q[6],q[7],q[8]};T k;k.a=a;k.e1=b-a;k.e2=d-a;V n=cross(k.e1,k.e2);if(dot(n,n)<1e-16f)continue;k.n=norm(n);k.alb=std::min(.8f,.3f*q[9]+.59f*q[10]+.11f*q[11]);t.push_back(k);}fclose(f);
  bn.reserve(t.size()*2+8);bn.push_back({});build(0,0,t.size());printf("%zu triangles\n",t.size());V cp={(float)atof(v[3]),(float)atof(v[4]),(float)atof(v[5])}; std::vector<std::pair<V,float>> cs{{cp,1.f}}; for(int i=6;i+3<c;i+=4)cs.push_back({{(float)atof(v[i]),(float)atof(v[i+1]),(float)atof(v[i+2])},(float)atof(v[i+3])});
  {R r{77};double e=0;for(int i=0;i<400000;i++)e+=sky(cosd({0,1,0},r));SK=400000/e;}                    // open ground gets exactly 1
  double op[4]={0};{R r{5};for(int i=0;i<400000;i++){float z=2*r.f()-1,a=6.2831853f*r.f(),s=sqrtf(1-z*z);V d={s*cosf(a),z,s*sinf(a)};float L=sky(d);op[0]+=L;op[1]+=L*d.x;op[2]+=L*d.y;op[3]+=L*d.z;}for(double&x:op)x/=400000;}
  for(int g=0;g<(getenv("ROOMS_ONLY")?1:2);g++){V lo=g?V{-13.8f,0,-10.8f}:V{-15.5f,0,-11.5f},sz=g?V{18.6f,10.6f,9.6f}:V{26.f,11.6f,15.f};float st=g?.30f:.26f;int X=sz.x/st+1,Y=sz.y/st+1,Z=sz.z/st+1,M=X*Y*Z,RN=g?320:288;std::vector<float>o(M*4);
    auto save=[&](int cls,std::vector<float>&d){float H[16]={lo.x-sz.x/(X-1)/2,lo.y-sz.y/(Y-1)/2,lo.z-sz.z/(Z-1)/2,sz.x*X/(X-1),sz.y*Y/(Y-1),sz.z*Z/(Z-1),(float)X,(float)Y,(float)Z,(float)op[0],(float)op[1],(float)op[2],(float)op[3]};
      std::vector<uint16_t>hf(M*4);for(int i=0;i<M*4;i++)hf[i]=half(d[i]);FILE*f=fopen((std::string(v[2])+(g?"/light_candle.bin":cls?"/light_sky.bin":"/light_rooms.bin")).c_str(),"wb");fwrite(H,4,16,f);fwrite(hf.data(),2,M*4,f);fclose(f);};std::vector<char>bad(M);
    #pragma omp parallel for schedule(dynamic,64)
    for(int i=0;i<M;i++){int x=i%X,y=i/X%Y,z=i/X/Y;V p={lo.x+sz.x*x/(X-1),lo.y+std::max(.03f,sz.y*y/(Y-1)),lo.z+sz.z*z/(Z-1)};R r{(uint32_t)i*2654435761u+1u};double s[4]={0};int back=0;float ro=r.f();
      for(int k=0;k<RN;k++){float zz=1-2*(k+.5f)/RN,a=2.399963f*k+ro*6.28f,q2=sqrtf(1-zz*zz);V d={q2*cosf(a),zz,q2*sinf(a)},d0=d,o2=p;float th=1,L=0;
        for(int b=0;b<5;b++){float tm=1e6;int h=hit(o2,d,tm,false);float gt=d.y<-1e-5f?-o2.y/d.y:1e9f;V n;float al;
          if(h>=0&&tm<gt){n=t[h].n;if(b==0&&dot(n,d)>0&&tm<1.2f)back++;if(dot(n,d)>0)n=n*-1.f;al=t[h].alb;}else if(gt<400){tm=gt;n={0,1,0};al=.07f;}else{if(!g)L+=th*sky(d);break;}
          V w=o2+d*tm+n*2e-3f;th*=al;if(g)for(auto&cn:cs){V l=cn.first-w;float D=dot(l,l),dl=sqrtf(D);l=l*(1/dl);float co=dot(l,n);if(co>0){float t2=dl-.03f;if(hit(w,l,t2,true)<0)L+=cn.second*th*co/(3.14159265f*std::max(D,.02f));}}
          if(b>1){float pr=std::min(.9f,al+.15f);if(r.f()>pr)break;th/=pr;}o2=w;d=cosd(n,r);}
        s[0]+=L;s[1]+=L*d0.x;s[2]+=L*d0.y;s[3]+=L*d0.z;}
      for(int k=0;k<4;k++)o[i*4+k]=s[k]/RN;bad[i]=back>RN*.30;}
    // Indoor and outdoor points are kept as two sets and each is spread through the walls from its own side,
    // so nothing bright leaks in and nothing dark bleeds onto the plaster.
    int nb=0;for(int cls=g?0:1;cls>=0;cls--){auto o1=o;std::vector<char>ok(M);for(int i=0;i<M;i++){int x=i%X,y=i/X%Y,z=i/X/Y;V p={lo.x+sz.x*x/(X-1),lo.y+sz.y*y/(Y-1),lo.z+sz.z*z/(Z-1)};ok[i]=!bad[i]&&(inside(p)?0:1)==cls;nb+=!ok[i];}
      auto spread=[&](bool all){auto o2=o1;auto k1=ok;
        #pragma omp parallel for
        for(int i=0;i<M;i++){if(!all&&k1[i])continue;if(all&&!k1[i])continue;int x=i%X,y=i/X%Y,z=i/X/Y;float w=0,s[4]={0};for(int d=0;d<27;d++){int a=d%3-1,b=d/3%3-1,e=d/9-1;if(x+a<0||y+b<0||z+e<0||x+a>=X||y+b>=Y||z+e>=Z)continue;int j=x+a+X*(y+b+Y*(z+e));if(!k1[j])continue;float q=1.f/(1<<(abs(a)+abs(b)+abs(e)));w+=q;for(int k=0;k<4;k++)s[k]+=q*o2[j*4+k];}if(w>0){for(int k=0;k<4;k++)o1[i*4+k]=s[k]/w;ok[i]=1;}}};
      spread(true);for(int n=0;n<5;n++)spread(false);save(cls,o1);}
    printf("%dx%dx%d filled %d open %.3f\n",X,Y,Z,nb,op[0]);}}
