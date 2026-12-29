import * as T from 'three'
import {Reflector} from 'three/examples/jsm/objects/Reflector.js'
import {field,SIZE,TILE,level} from '../world/water'
const WAKES=24
const shader={
 name:'WetRoad',
 uniforms:{color:{value:null},tDiffuse:{value:null},textureMatrix:{value:null},field:{value:null},time:{value:0},level:{value:.6},wet:{value:1},mirror:{value:1},sky:{value:new T.Color()},wakes:{value:Array.from({length:WAKES},()=>new T.Vector4(0,0,-9,0))}},
 vertexShader:`uniform mat4 textureMatrix;varying vec4 vUv;varying vec3 vWorld;
 void main(){vUv=textureMatrix*vec4(position,1.);vec4 w=modelMatrix*vec4(position,1.);vWorld=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}`,
 fragmentShader:`uniform sampler2D tDiffuse,field;uniform float time,level,wet,mirror;uniform vec3 sky;uniform vec4 wakes[${WAKES}];
 varying vec4 vUv;varying vec3 vWorld;
 vec3 hash(vec2 p){vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));q+=dot(q,q.yxz+33.33);return fract((q.xxy+q.yzz)*q.zyx);}
 // Slope of the ring left by a raindrop landing in this cell.
 vec2 drop(vec2 p,float rate){
  vec2 cell=floor(p);vec3 h=hash(cell);
  float phase=fract(time*rate+h.z);
  vec2 d=fract(p)-.5-(h.xy-.5)*.4;float len=length(d)+1e-4,off=len-phase*.3;
  return d/len*sin(off*60.)*smoothstep(.07,0.,abs(off))*(1.-phase);
 }
 void main(){
  vec2 w=vWorld.xz;
  float n=texture2D(field,w/${TILE}.).r;
  float puddle=smoothstep(level-.015,level+.05,n);
  float dist=distance(cameraPosition,vWorld);
  vec2 slope=vec2(0.);
  if(mirror>.5&&dist<60.){
   float near=1.-smoothstep(30.,60.,dist);
   slope=(drop(w*1.7,1.4)+drop(w*2.3+7.3,1.9)+drop(w*3.1+3.1,1.6))*near;
  }
  if(mirror>.5)for(int i=0;i<${WAKES};i++){
   float age=time-wakes[i].z;
   if(age<0.||age>1.8)continue;
   vec2 d=w-wakes[i].xy;float len=length(d)+1e-4,off=len-.35-age*2.4;
   slope+=d/len*sin(off*11.)*exp(-abs(off)*3.)*(1.-age/1.8)*wakes[i].w;
  }
  slope*=.3+.7*puddle;
  vec3 view=normalize(cameraPosition-vWorld);
  float fresnel=.03+.97*pow(1.-max(view.y,0.),4.);
  vec3 refl=sky;
  if(mirror>.5){
   vec4 uv=vUv;uv.xy+=slope*.035*uv.w;
   // Rough damp asphalt smears reflections vertically; standing water stays sharp.
   float blur=mix(.014,.0015,puddle)*uv.w;
   refl=vec3(0.);
   for(int k=-2;k<=2;k++)refl+=texture2DProj(tDiffuse,uv+vec4(sin(w.y*23.+float(k))*blur*.15,float(k)*blur,0.,0.)).rgb;
   refl*=.2;
  }
  float shine=wet*mix(fresnel*.45,clamp(fresnel*.65+.24,0.,.9),puddle);
  float dark=wet*mix(.22,.42,puddle);
  float glint=clamp(length(slope)*.22,0.,.3)*wet;
  float fade=1.-smoothstep(110.,190.,dist);
  gl_FragColor=vec4(refl*shine+sky*glint,dark+shine*(1.-dark))*fade;
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
 }`
}
/** Wet asphalt and puddles: a planar mirror laid over the road, following the car. */
export function wetRoad(height:number){
 const fieldTex=new T.DataTexture(field,SIZE,SIZE,T.RedFormat,T.UnsignedByteType)
 fieldTex.wrapS=fieldTex.wrapT=T.RepeatWrapping;fieldTex.magFilter=fieldTex.minFilter=T.LinearFilter;fieldTex.needsUpdate=true
 const mesh=new Reflector(new T.PlaneGeometry(400,400),{shader,textureWidth:512,textureHeight:288,clipBias:.003,multisample:0})
 const mat=mesh.material as T.ShaderMaterial
 Object.assign(mat,{transparent:true,depthWrite:false,blending:T.CustomBlending,blendSrc:T.OneFactor,blendDst:T.OneMinusSrcAlphaFactor})
 mat.uniforms.field.value=fieldTex
 mesh.rotation.x=-Math.PI/2;mesh.position.y=height;mesh.renderOrder=1
 const render=mesh.onBeforeRender,skip=()=>{}
 let next=0,width=512
 function update(x:number,z:number,time:number,weather:number,quality:number,sky:T.Color,screen:{width:number,height:number}){
  mesh.visible=weather>0
  mesh.position.x=x;mesh.position.z=z
  const u=mat.uniforms
  u.time.value=time;u.level.value=level[weather];u.wet.value=weather===2?1:.85;u.sky.value.copy(sky)
  const mirror=quality===2
  u.mirror.value=mirror?1:0;mesh.onBeforeRender=mirror?render:skip
  const w=Math.max(1,Math.min(640,Math.round(screen.width*.4)))
  if(mirror&&w!==width){width=w;mesh.getRenderTarget().setSize(w,Math.round(w*screen.height/screen.width))}
 }
 function wake(x:number,z:number,time:number,strength:number){
  mat.uniforms.wakes.value[next++%WAKES].set(x,z,time,strength)
 }
 // Fading twin ribbons where the rear tyres displace the surface film.
 const capacity=128,vertices=new Float32Array(capacity*18),ages=new Float32Array(capacity*6).fill(-10)
 const trackGeo=new T.BufferGeometry()
 trackGeo.setAttribute('position',new T.BufferAttribute(vertices,3))
 trackGeo.setAttribute('born',new T.BufferAttribute(ages,1))
 const tracks=new T.Mesh(trackGeo,new T.ShaderMaterial({
  transparent:true,depthWrite:false,side:T.DoubleSide,uniforms:{now:mat.uniforms.time},
  vertexShader:'attribute float born;uniform float now;varying float fade;void main(){fade=clamp(1.-(now-born)/1.65,0.,1.);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
  fragmentShader:'varying float fade;void main(){gl_FragColor=vec4(.024,.031,.038,fade*.32);}'
 }))
 tracks.frustumCulled=false;tracks.renderOrder=2
 const last:T.Vector3[]=[]
 let cursor=0
 function trail(id:number,x:number,z:number,time:number,wet:boolean){
  tracks.visible=wet
  if(!wet){last.length=0;return}
  const point=new T.Vector3(x,height+.012,z),a=last[id]
  if(a){
   const d=point.distanceTo(a)
   if(d<.18)return
   if(d<6){
    const dx=(z-a.z)*.117/d,dz=(a.x-x)*.117/d,i=cursor++%capacity
    let k=i*18
    for(const [p,sign] of [[a,-1],[a,1],[point,1],[point,1],[point,-1],[a,-1]] as const){
     vertices[k++]=p.x+sign*dx;vertices[k++]=p.y;vertices[k++]=p.z+sign*dz
    }
    ages.fill(time,i*6,i*6+6)
    trackGeo.attributes.position.needsUpdate=trackGeo.attributes.born.needsUpdate=true
   }
  }
  last[id]=point
 }
 return {mesh,update,wake,tracks,trail}
}
