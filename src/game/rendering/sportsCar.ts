import * as T from 'three'
import {STEERING_GAIN} from '../simulation/gt'
import type {Drive} from '../simulation/drive'

// Object-space beads follow the panel under acceleration and camera motion.
const finishShader=`
vec3 p=panelPos;
vec2 surfaceUV=vec2(p.x+.6*p.y,p.z+.85*p.y);
float dirt=fract(sin(dot(floor(surfaceUV*230.),vec2(12.9898,78.233)))*43758.5453);
float scratches=smoothstep(.98,1.,sin(830.*p.y+3.*p.z))*step(.87,dirt);
float grime=(1.-smoothstep(.16,.66,p.y))*dirt*wear;
diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.15,.103,.078),grime*.46);
diffuseColor.rgb+=scratches*wear*.16;
vec2 cells=surfaceUV*54.;
float seed=fract(sin(floor(cells.x)*63.39)*457.31);
cells.y+=clockTime*(1.1+seed*1.4)*step(.76,seed);
float phase=fract(sin(dot(floor(cells),vec2(43.31,56.27)))*967.54);
vec2 drop=fract(cells)-.5;
drop.x+=(phase-.5)*.58;
float radius=.195*min(1.,fract(phase+clockTime*.21)*3.);
float bead=(1.-smoothstep(radius*.47,radius+.045,length(drop)))*rainFilm;
if(p.z<-.24&&p.y>.83){
 for(int i=0;i<2;i++){
  vec2 arm=vec2(p.x-(i==0?-.66:.035),(p.z+1.01)*1.12);
  float arc=atan(arm.y,arm.x);
  if(length(arm)<.67&&arc<1.55&&arm.y>0.){
   float pass=acos(clamp(1.-arc/.777,-1.,1.));
   float age=min(mod(sweepAngle-pass,6.283185),mod(sweepAngle+pass,6.283185));
   bead*=smoothstep(.05,4.,age);
  }
 }
}
`
// The curved instrument panel is part of the GLB. Its texture only changes
// when the readout changes and is shared by the two levels of detail.
function cluster(){
 const canvas=document.createElement('canvas')
 canvas.width=512;canvas.height=144
 const ctx=canvas.getContext('2d')!
 const map=new T.CanvasTexture(canvas)
 map.flipY=false;map.colorSpace=T.SRGBColorSpace
 const panel=new T.MeshBasicMaterial({map,side:T.DoubleSide,toneMapped:false})
 let previous=''
 function draw(sim:Drive,signal:number){
  const speed=Math.round(Math.abs(sim.v)*3.6),gear=sim.gear.gear
  const rpm=Math.round(sim.gear.rpm/100)
  const key=[speed,gear,rpm,signal].join('/')
  if(previous===key)return
  previous=key
  ctx.fillStyle='#071119';ctx.fillRect(0,0,512,144)
  ctx.textAlign='center'
  ctx.font='700 72px Arial';ctx.fillStyle='white';ctx.fillText(String(speed),256,89)
  ctx.font='600 22px Arial';ctx.fillStyle='#a7bbca';ctx.fillText('KM/H',256,114)
  ctx.font='700 48px Arial';ctx.fillStyle='#ff8349';ctx.fillText(gear<0?'R':'D'+gear,396,84)
  ctx.font='700 28px Arial';ctx.fillStyle='#d6eaff';ctx.fillText(String(rpm*100),111,69)
  ctx.font='600 17px Arial';ctx.fillText('RPM',111,91)
  for(let i=0;i<38;i++){
   ctx.fillStyle=i>=rpm/2?'#233341':i>31?'#ff412e':'#48e6ff'
   ctx.fillRect(29+i*12,121,10,10)
  }
  if(signal){ctx.font='bold 40px Arial';ctx.fillStyle='#3afa91';ctx.fillText(signal<0?'\u2190':'\u2192',signal<0?30:482,82)}
  map.needsUpdate=true
 }
 return {panel,draw,dispose(){map.dispose();panel.dispose()}}
}

// The four road cars share the GT chassis. Change the overhangs outside
// the wheel wells so tyres remain round and suspension pickup points match.
function bodyStyle(g:T.BufferGeometry,model:number){
 const pos=g.getAttribute('position')
 for(let i=0;i<pos.count;i++){
  const x=pos.getX(i),y=pos.getY(i),z=pos.getZ(i)
  const nose=Math.max(0,-z-1.84),tail=Math.max(0,z-1.84)
  const roof=Math.max(0,y-.93)*T.MathUtils.smoothstep(z,-.31,.51)
  if(model===1)pos.setXYZ(i,x,y+roof*.35,z+.26*nose-.48*tail+roof*.74)
  if(model===2)pos.setXYZ(i,x*1.035,y+roof*.18,z+.12*tail)
  if(model===3)pos.setXYZ(i,x*1.018,y-roof*.11,z-.36*nose+.09*tail)
 }
 g.computeVertexNormals()
}
export const sportsModel='/cars/vela-gt.glb'
export const drivingModel='/cars/vela-drive.glb'
export function sportsCar(source:T.Object3D,color:string,model=0){
 const dash=typeof document==='undefined'?null:cluster()
 const steering:T.Object3D[]=[]
 const car=source.clone(true)
 const probe=new T.WebGLCubeRenderTarget(96,{generateMipmaps:false,minFilter:T.LinearFilter})
 const camera=new T.CubeCamera(.3,220,probe)
 const uniforms={clockTime:{value:0},rainFilm:{value:0},wear:{value:.05},sweepAngle:{value:0},localSky:{value:probe.texture},reflectivityGT:{value:0}}
 const materials=new Map<string,T.MeshStandardMaterial>()
 const suspension:{hub:T.Object3D,spin:T.Object3D,index:number}[]=[],wipers:T.Object3D[]=[],shells:T.Object3D[]=[]
 const geometries=new Set<T.BufferGeometry>()
 const detail=car.getObjectByName('Detail'),distance=car.getObjectByName('Distance')!
 distance.visible=!detail
 car.traverse(obj=>{
  const name=obj.userData.name||obj.name
  if(name==='Coachwork')shells.push(obj)
  if(name==='Script')obj.visible=model===0
  if(name==='Steering')steering.push(obj)
  if(name==='Wiper')wipers.push(obj)
  if(name==='Upright'){
   obj.userData.wheel=true
   suspension.push({hub:obj,spin:obj.children[0],index:(obj.position.x>0?1:0)+(obj.position.z>0?2:0)})
  }
  if(!(obj instanceof T.Mesh))return
  // Damage must never mutate useLoader's cached original.
  obj.geometry=obj.geometry.clone();geometries.add(obj.geometry)
  const src=obj.material as T.MeshStandardMaterial,key=src.name
  if(model&&obj.parent?.userData.name==='Coachwork')bodyStyle(obj.geometry,model)
  if(key==='Instrument'&&dash){obj.material=dash.panel;return}
  if(!materials.has(key)){
   let m=src.clone()
   if(key==='Caliper')m.color.set([0xffad0d,0xf64322,0x1995ff,0xf9c453][model])
   if(key==='Alloy'&&model===3)m.color.setHex(0x948677)
   if(key==='Paint'||key==='Glass'){
    const glass=key==='Glass'
    const coat=new T.MeshPhysicalMaterial({color:glass?src.color:color,vertexColors:true,metalness:glass?.08:.59,
     side:T.DoubleSide,roughness:glass?.08:.24,clearcoat:1,clearcoatRoughness:.095,transparent:glass,opacity:glass?.47:1,depthWrite:!glass})
    coat.envMapIntensity=.78
    coat.onBeforeCompile=shader=>{
     Object.assign(shader.uniforms,uniforms)
     shader.vertexShader='varying vec3 panelPos;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\npanelPos=position;')
     shader.fragmentShader='varying vec3 panelPos; uniform float clockTime,rainFilm,wear,sweepAngle,reflectivityGT;uniform samplerCube localSky;\n'+shader.fragmentShader
      .replace('#include <color_fragment>','#include <color_fragment>\n'+finishShader)
      .replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
       normal=normalize(normal+vec3(drop*bead*.85,0.));`)
      .replace('#include <opaque_fragment>',`
       vec3 reflected=transformDirectionByInverseViewMatrix(reflect(-normalize(vViewPosition),normal),viewMatrix);
       float grazing=1.-abs(dot(normal,normalize(vViewPosition)));
       outgoingLight=mix(outgoingLight,textureCube(localSky,reflected).rgb,reflectivityGT*(.08+grazing*grazing*.42));
       outgoingLight+=bead*(.017+.24*max(0.,drop.y));
       #include <opaque_fragment>`)
    }
    m=coat
   }
   materials.set(key,m)
  }
  obj.material=materials.get(key)!
  obj.receiveShadow=true
  obj.castShadow=['Paint','Rubber','Carbon'].includes(key)
 })
 const mat=(key:string)=>materials.get(key)!
 let face=0,last=-1,phase=0
 // Amortise the six environment views. Never render the planar mirror recursively.
 function capture(gl:T.WebGLRenderer,scene:T.Scene,road:T.Object3D,quality:number,time:number){
  if(quality<2){uniforms.reflectivityGT.value=0;return}
  if(time-last<(quality===2?.035:.095))return
  last=time
  if(camera.coordinateSystem!==gl.coordinateSystem){
   camera.coordinateSystem=gl.coordinateSystem
   camera.updateCoordinateSystem()
  }
  camera.position.copy(car.position);camera.position.y+=1.25;camera.updateMatrixWorld()
  const previous=gl.getRenderTarget(),visible=road.visible,show=car.visible,shadow=gl.shadowMap.autoUpdate
  try{
   car.visible=road.visible=false;gl.shadowMap.autoUpdate=false
   gl.setRenderTarget(probe,face%6)
   gl.render(scene,camera.children[face%6] as T.Camera)
   if(++face>=6)uniforms.reflectivityGT.value=1
  }finally{
   gl.setRenderTarget(previous);car.visible=show;road.visible=visible;gl.shadowMap.autoUpdate=shadow
  }
 }
 function update(sim:Drive,dt:number,time:number,signal:number,quality:number,range:number,cockpit=false){
  if(detail){detail.visible=range<13&&quality===2;distance.visible=!detail.visible}
  mat('Glass').opacity=cockpit?.17:.47
  for(const wheel of steering)wheel.rotation.z=-sim.steer*STEERING_GAIN*2.3/(1+Math.abs(sim.v)*.045)
  if(cockpit)dash?.draw(sim,time%.72<.36?signal:0)
  const wet=sim.weather>0
  const gear=sim.gear
  for(const {hub,spin,index} of suspension){
   const w=gear.wheels[index]
   hub.position.y=.36+w.lift;hub.rotation.y=w.steering;spin.rotation.x=w.angle
  }
  for(const shell of shells){
   shell.rotation.set(sim.pitch,0,sim.roll)
   shell.position.y=T.MathUtils.clamp(sim.heave,-.065,.086)+gear.wheels.reduce((v,w)=>v+w.lift,0)/4
  }
  phase=wet?phase+dt*(sim.weather===2?7.4:4.5):0
  const angle=.777*(1-Math.cos(phase))
  for(const w of wipers)w.quaternion.setFromAxisAngle(axis,angle)
  uniforms.clockTime.value=time
  uniforms.sweepAngle.value=phase%(2*Math.PI)
  uniforms.wear.value=Math.min(1,.08+sim.damage+sim.race.distance/3500)
  uniforms.rainFilm.value=T.MathUtils.damp(uniforms.rainFilm.value,wet?1:0,wet?1.3:.25,dt)
  mat('Rubber').roughness=wet?.31:.77
  mat('Paint').roughness=wet?.16:.26
  mat('LED').emissiveIntensity=wet?4:2
  mat('Brake').emissiveIntensity=gear.braking?2.8:.34
  mat('Brake').color.set(gear.braking?0xb00003:0x500006)
  const blink=time% .72<.36
  for(const [key,on] of [['Left',signal<0&&blink],['Right',signal>0&&blink],['Reverse',gear.gear<0]] as const){
   mat(key).emissiveIntensity=on?3:0
   mat(key).color.set(on?(key==='Reverse'?0xffffff:0xff5c00):0x242128)
  }
 }
 const axis=new T.Vector3(0,-.88,.47).normalize()
 return {car,update,capture,dispose(){dash?.dispose();probe.dispose();materials.forEach(m=>m.dispose());geometries.forEach(g=>g.dispose())}}
}
