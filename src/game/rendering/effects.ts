import * as T from 'three'
const rand=(a:number,b:number)=>a+Math.random()*(b-a)
const hashGLSL=`vec3 hash(vec3 p){p=fract(p*vec3(.1031,.1030,.0973));p+=dot(p,p.yxz+33.33);return fract((p.xxy+p.yxx)*p.zyx);}`
const soft=`varying float vA;uniform vec3 tint;void main(){float r=length(gl_PointCoord-.5)*2.;if(r>1.)discard;float a=(1.-r*r)*vA;gl_FragColor=vec4(tint,a);
#include <colorspace_fragment>
}`
const crown=`varying float vA;varying float vP;uniform vec3 tint;void main(){
 vec2 p=(gl_PointCoord-vec2(.5,.8))*vec2(2.,-2.);
 // Droplets thrown up and out in a crown that falls back.
 float a=0.;
 for(int i=0;i<5;i++){float f=float(i)/4.-.5;vec2 q=vec2(f*1.6*vP,(1.-f*f*2.)*vP*(1.-vP)*3.);a+=smoothstep(.13,.02,length(p-q));}
 if(a<=0.)discard;gl_FragColor=vec4(tint,min(a,1.)*vA);
#include <colorspace_fragment>
}`
function seeds(n:number){
 const s=new Float32Array(n*3);for(let i=0;i<s.length;i++)s[i]=Math.random()
 return new T.BufferAttribute(s,3)
}
function material(vertexShader:string,fragmentShader:string,uniforms:Record<string,{value:unknown}>){
 return new T.ShaderMaterial({vertexShader,fragmentShader,uniforms,transparent:true,depthWrite:false})
}
export function effects(){
 const group=new T.Group()
 const shared={t:{value:0},center:{value:new T.Vector3()},scale:{value:600},tint:{value:new T.Color('#c9dcf2')},amount:{value:1}}

 // Falling rain: streaks that slant with wind and with the car's own speed.
 const DROPS=6000
 const rainGeo=new T.BufferGeometry(),base=seeds(DROPS),pos=new Float32Array(DROPS*6),end=new Float32Array(DROPS*2)
 for(let i=0;i<DROPS;i++){for(let k=0;k<2;k++)pos.set([base.getX(i),base.getY(i),base.getZ(i)],i*6+k*3);end[i*2+1]=1}
 rainGeo.setAttribute('position',new T.BufferAttribute(pos,3));rainGeo.setAttribute('end',new T.BufferAttribute(end,1))
 const wind={value:new T.Vector3()},travel={value:new T.Vector3()}
 const rain=new T.LineSegments(rainGeo,material(`attribute float end;uniform float t;uniform vec3 center,wind,travel;varying float vA;
 void main(){
  float fall=17.+position.x*6.;
  vec3 p=vec3(position.x,0.,position.z)*56.;
  p.xz=mod(p.xz+wind.xz*t-center.xz,56.)-28.+center.xz;
  p.y=mod(position.y*24.-t*fall,24.);
  p-=(vec3(wind.x,-fall,wind.z)-travel)*end*.028;
  vec4 mv=viewMatrix*vec4(p,1.);
  vA=(1.-end*.8)*smoothstep(.8,3.,-mv.z)*.55;
  gl_Position=projectionMatrix*mv;
 }`,`varying float vA;uniform vec3 tint;void main(){gl_FragColor=vec4(tint,vA);
#include <colorspace_fragment>
}`,{...shared,wind,travel}))
 rain.frustumCulled=false;group.add(rain)

 // Drops bursting on the ground around the car.
 const SPLASH=1400
 const splashGeo=new T.BufferGeometry();splashGeo.setAttribute('position',seeds(SPLASH))
 const splash=new T.Points(splashGeo,material(`uniform float t,scale;uniform vec3 center;varying float vA,vP;${hashGLSL}
 void main(){
  float life=t*3.+position.z,cycle=floor(life);vP=fract(life);
  vec3 h=hash(position*97.+mod(cycle,289.));
  vec3 p=vec3(mod(h.x*36.-center.x,36.)-18.+center.x,.1,mod(h.y*36.-center.z,36.)-18.+center.z);
  vec4 mv=viewMatrix*vec4(p,1.);
  vA=.75*(1.-vP);gl_PointSize=min(40.,(.18+h.z*.2)*scale/-mv.z);gl_Position=projectionMatrix*mv;
 }`,crown,shared))
 splash.frustumCulled=false;group.add(splash)

 // Drops bursting on the player's bodywork; added to the car group by the caller.
 function onBody(auto:boolean){
  const n=110,p=new Float32Array(n*3)
  for(let i=0;i<n;i++){
   const roof=Math.random()<.5
   if(auto)p.set([rand(-.6,.6),roof?1.92:1.15,roof?rand(-.7,1.1):rand(-1.4,-.8)],i*3)
   else if(roof)p.set([rand(-.65,.65),1.57,rand(-.3,.7)],i*3)
   else{const hood=Math.random()<.65;p.set([rand(-.85,.85),hood?.98:1.06,hood?rand(-2,-.9):rand(1.4,2.2)],i*3)}
  }
  const g=new T.BufferGeometry();g.setAttribute('position',new T.BufferAttribute(p,3))
  const points=new T.Points(g,material(`uniform float t,scale;varying float vA,vP;${hashGLSL}
  void main(){
   vec3 h=hash(position*31.);float life=t*(2.+h.x*2.)+h.y,cycle=floor(life);vP=fract(life);
   vec3 j=hash(position*17.+mod(cycle,97.))-.5;
   vec4 mv=modelViewMatrix*vec4(position+vec3(j.x*.25,0.,j.z*.25),1.);
   vA=.8*(1.-vP);gl_PointSize=min(24.,.14*scale/-mv.z);gl_Position=projectionMatrix*mv;
  }`,crown,shared))
  points.userData.fx=true;points.frustumCulled=false
  return points
 }

 // Drifting mist.
 const MIST=70
 const mistGeo=new T.BufferGeometry();mistGeo.setAttribute('position',seeds(MIST))
 const mist=new T.Points(mistGeo,material(`uniform float t,scale,amount;uniform vec3 center;varying float vA;
 void main(){
  vec3 p=vec3(mod(position.x*90.+t*1.3-center.x,90.)-45.+center.x,.6+position.y*2.2,mod(position.z*90.+t*.6-center.z,90.)-45.+center.z);
  vec4 mv=viewMatrix*vec4(p,1.);
  float edge=1.-smoothstep(30.,45.,distance(p.xz,center.xz));
  vA=.085*amount*edge*smoothstep(5.,16.,-mv.z);gl_PointSize=min(700.,(7.+position.y*5.)*scale/-mv.z);gl_Position=projectionMatrix*mv;
 }`,soft,shared))
 mist.frustumCulled=false;group.add(mist)

 // Water spray, splashes and smoke: a recycled particle pool moved on the CPU.
 const pool=(max:number,color:string)=>{
  const p=new Float32Array(max*3),v=new Float32Array(max*3),size=new Float32Array(max),alpha=new Float32Array(max)
  const age=new Float32Array(max).fill(9),life=new Float32Array(max).fill(1),grow=new Float32Array(max),weight=new Float32Array(max),peak=new Float32Array(max)
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.BufferAttribute(p,3));g.setAttribute('size',new T.BufferAttribute(size,1));g.setAttribute('alpha',new T.BufferAttribute(alpha,1))
  const points=new T.Points(g,material(`attribute float size,alpha;uniform float scale;varying float vA;
  void main(){vec4 mv=modelViewMatrix*vec4(position,1.);vA=alpha*smoothstep(.6,3.,-mv.z);gl_PointSize=vA>0.?min(115.,size*scale/-mv.z):0.;gl_Position=projectionMatrix*mv;}`,soft,{scale:shared.scale,tint:{value:new T.Color(color)}}))
  points.frustumCulled=false;group.add(points)
  let next=0,untilIdle=0
  return {
   emit(x:number,y:number,z:number,vx:number,vy:number,vz:number,s:number,a:number,t:number,growth:number,gravity:number){
    untilIdle=Math.max(untilIdle,t)
    const i=next++%max
    p.set([x,y,z],i*3);v.set([vx,vy,vz],i*3)
    size[i]=s;peak[i]=a;age[i]=0;life[i]=t;grow[i]=growth;weight[i]=gravity
   },
   step(dt:number){
    points.visible=untilIdle>0
    if(!points.visible){next=0;return}
    untilIdle-=dt
    const used=Math.min(max,next)
    g.setDrawRange(0,used)
    const drag=Math.exp(-dt*1.8)
    for(let i=0;i<used;i++){
     if(age[i]>=life[i]){alpha[i]=0;continue}
     age[i]+=dt
     const k=i*3
     v[k]*=drag;v[k+2]*=drag;v[k+1]-=weight[i]*dt
     p[k]+=v[k]*dt;p[k+1]=Math.max(.05,p[k+1]+v[k+1]*dt);p[k+2]+=v[k+2]*dt
     size[i]+=grow[i]*dt
     alpha[i]=peak[i]*Math.max(0,1-age[i]/life[i])
    }
    for(const n of ['position','size','alpha'])g.getAttribute(n).needsUpdate=true
   }
  }
 }
 const water=pool(900,'#dbe8f7'),smoke=pool(160,'#55555a')
 const carry:number[]=[]
 /** Spray thrown by one tyre; the water leaves along the car's travel and out to the side. */
 function tyre(id:number,x:number,z:number,vx:number,vz:number,side:number,sideX:number,sideZ:number,depthMm:number,dt:number){
  const speed=Math.hypot(vx,vz)
  if(speed<3||depthMm<=0){carry[id]=0;return}
  const wetness=Math.min(1,depthMm/12)
  carry[id]=(carry[id]||0)+dt*Math.min(90,speed*(.6+depthMm*.45))
  for(;carry[id]>=1;carry[id]--){
   const follow=rand(.3,.75),out=side*rand(.2,1)*(1+speed*.07*wetness)
   // Fine mist trailing behind.
   water.emit(x+rand(-.15,.15),.15,z+rand(-.15,.15),vx*follow+sideX*out,rand(.3,1)+speed*.05,vz*follow+sideZ*out,rand(.12,.3),.14+.24*wetness,rand(.35,.8),1.2+speed*.05,3)
   // Heavy sheets of water only where it pools.
   if(depthMm>3&&Math.random()<.8){
    const wide=side*rand(1,2.5+speed*.12)
    water.emit(x,.1,z,vx*.45+sideX*wide,rand(1,2)+speed*wetness*.12,vz*.45+sideZ*wide,rand(.08,.2),.75,rand(.3,.7),.25,11)
   }
  }
 }
 function update(dt:number,t:number,x:number,z:number,vx:number,vz:number,weather:number,quality:number,pixels:number){
  shared.t.value=t%3600;shared.center.value.set(x,0,z);shared.scale.value=pixels
  shared.amount.value=weather===2?1.5:1
  rain.visible=splash.visible=weather>0
  mist.visible=weather>0&&quality===2
  wind.value.set(weather===2?4.5:1.2,0,weather===2?2:.5);travel.value.set(vx,0,vz)
  rainGeo.setDrawRange(0,[1,2,4][quality]*[0,300,500][weather]*2)
  splashGeo.setDrawRange(0,[60,220,800][quality]*(weather===2?1:.65))
  mistGeo.setDrawRange(0,[0,0,32][quality])
  water.step(dt);smoke.step(dt)
 }
 return {group,update,tyre,onBody,smoke:(x:number,y:number,z:number)=>smoke.emit(x+rand(-.3,.3),y,z+rand(-.3,.3),rand(-.3,.3),rand(.8,1.6),rand(-.3,.3),rand(.3,.5),.35,rand(.8,1.6),1.4,-.4)}
}
