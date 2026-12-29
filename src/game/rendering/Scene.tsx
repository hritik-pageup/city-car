'use client'
import {useEffect,useMemo,useRef} from 'react'
import {Canvas,useFrame,useThree,useLoader} from '@react-three/fiber'
import * as T from 'three'
import {city} from './city'
import {Drive,Clock,dt as STEP} from '../simulation/drive'
import {spawn,stepTraffic} from '../simulation/traffic'
import {depth} from '../world/water'
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js'
import {sportsCar,sportsModel,drivingModel} from './sportsCar'

import {FrameBudget,resolution} from './performance'
import {wetRoad} from './wet'
import {effects} from './effects'
import {trafficMeshes,dent,shadows} from './vehicles'
import {useGame,usePrefs,set,finish,keys,actions} from '../input/state'
import {paint,AUTO,roads,type Point} from '../world/roads'
import {autoMesh} from './auto'
import {REAL,getMap,toLatLng,car as here,route as plan,roadAhead} from '../world/realmap'
import {realCity} from './realcity'
import {sound,chime} from '../audio/audio'
import {roadCourse} from '../events/race'
import {pointers} from './pointers'
import {drawMap,drawOverview,guidance,SIZE} from './minimap'
import {Navigator} from '../simulation/navigation'
import {time} from '../events/trial'

let miniCanvas:HTMLCanvasElement|null=null
let overCanvas:HTMLCanvasElement|null=null
let bannerEl:HTMLDivElement|null=null,footerEl:HTMLDivElement|null=null
let topEl:HTMLDivElement|null=null,countEl:HTMLDivElement|null=null
type Map_=NonNullable<ReturnType<typeof getMap>>
/** Roads and surroundings under the route: the real streets, or the district's road grid. */
function background(c:CanvasRenderingContext2D,map:Map_|false|null){
 const path=(pts:Point[])=>{c.beginPath();pts.forEach((p,i)=>i?c.lineTo(p.x,p.z):c.moveTo(p.x,p.z))}
 c.lineCap='round';c.lineJoin='round'
 if(!map){
  c.strokeStyle='#4a505c';c.lineWidth=26
  for(const r of roads){path(r);c.stroke()}
  return
 }
 for(const a of map.areas){c.fillStyle=a.kind==='water'?'#9cc3dd':'#b9d3a0';path(a.pts);c.fill()}
 c.fillStyle='#bdb6a6'
 for(const b of map.buildings){path(b.pts);c.fill()}
 for(const r of map.roads){c.strokeStyle=r.drive?'#fff':'#c9c3b5';c.lineWidth=r.width*(r.drive?1.1:.8);path(r.pts);c.stroke()}
}
// Bake the loaded map once so crossing a neighbourhood boundary cannot stall
// steering. Blit only the square surrounding the car, then overlay live GPS.
function mapLayer(map:Map_|false|null){
 const layer=document.createElement('canvas')
 const radius=map?map.radius+100:1050
 const side=Math.min(2048,Math.ceil(2.5*radius)),scale=side/(2*radius)
 layer.width=layer.height=side
 const ctx=layer.getContext('2d')!
 ctx.setTransform(scale,0,0,scale,side/2,side/2)
 background(ctx,map)
 return (c:CanvasRenderingContext2D,x:number,z:number)=>{
  const w=800
  c.drawImage(layer,(radius+x-w/2)*scale,(radius+z-w/2)*scale,w*scale,w*scale,x-w/2,z-w/2,w,w)
 }
}
// Atmosphere per weather: clear, rain, storm.
const LOOK=[
 {sky:'#e6c9a0',fog:'#e9cfa6',near:90,far:520,ambient:1.5,sun:2.4,dim:1,shade:.34,beam:0},
 {sky:'#8d98a8',fog:'#8d98a8',near:25,far:290,ambient:1.15,sun:.9,dim:.68,shade:.2,beam:.22},
 {sky:'#4d5666',fog:'#59616f',near:15,far:220,ambient:.85,sun:.5,dim:.5,shade:.14,beam:.34},
]
/** Darkens the unlit world materials for overcast weather. */
function overcast(root:T.Object3D,amount:number){
 root.traverse(o=>{
  const m=(o as T.Mesh).material as T.MeshBasicMaterial|undefined
  if(!m||!m.color||m.blending===T.AdditiveBlending)return
  m.userData.base??=m.color.clone()
  m.color.copy(m.userData.base).multiplyScalar(amount)
 })
}
function World({hud}:{hud:React.RefObject<HTMLDivElement|null>}){
 const {route,model,color}=usePrefs.getState()
 const selected=usePrefs(s=>s.quality)
 const [asset]=useLoader(GLTFLoader,model===AUTO?[]:[selected===2?sportsModel:drivingModel])
 const gt=useMemo(()=>asset?sportsCar(asset.scene,paint[color],model):null,[asset,color,model])
 useEffect(()=>()=>gt?.dispose(),[gt])
 const real=route===REAL&&getMap()
 const streets=useMemo(()=>mapLayer(real),[real])
 const world=useMemo(()=>real?realCity(real):city(route),[route,real])
 const sim=useMemo(()=>{
  const {weather}=usePrefs.getState()
  if(!real)return new Drive(route,model,weather)
  // Start and finish on the road, so the route never runs through a building.
  const path=real.path
  return new Drive(route,model,weather,path?roadCourse(path,model,weather):null)
 },[route,model])
 const marks=useMemo(()=>pointers(sim.race.course,route===REAL),[sim,route])
 const preview=useRef<Point[]>([])
 const lastPreview=useRef({x:Infinity,z:Infinity,yaw:Infinity})
 const navigator=useMemo(()=>sim.race.course&&new Navigator(sim.race.course,route===REAL?plan:undefined),[sim,route])
 const mapYaw=useRef(sim.yaw),span=useRef(260),mapAt=useRef(0),ribbonAt=useRef(-9)
 const shownState=useRef({count:'',gates:0,done:false})
 const fx=useMemo(()=>effects(),[])
 const road=useMemo(()=>wetRoad(route===REAL?.21:.078),[route])
 const car=useMemo(()=>gt?.car??shadows(autoMesh(paint[color])),[color,model,gt])
 useEffect(()=>{if(gt)return;const drops=fx.onBody(model===AUTO);car.add(drops);bodyRain.current=drops;return()=>{car.remove(drops)}},[car,fx,model,gt])
 const bodyRain=useRef<T.Object3D|null>(null)
 const bodies=useMemo(()=>spawn(route,{x:sim.x,z:sim.z}),[sim,route])
 const traffic=useMemo(()=>trafficMeshes(bodies),[bodies])
 const lights=useMemo(()=>{
  const ambient=new T.AmbientLight('#fff1dc'),sun=new T.DirectionalLight('#fff4d6'),fill=new T.DirectionalLight('#9ec5ff',.8),group=new T.Group()
  sun.castShadow=true;sun.shadow.mapSize.set(1024,1024);sun.shadow.bias=-.0006;sun.shadow.normalBias=.04
  Object.assign(sun.shadow.camera,{left:-45,right:45,top:45,bottom:-45,near:1,far:220})
  fill.position.set(-30,20,-40);group.add(ambient,sun,sun.target,fill)
  // Catches sun shadows over the unlit ground.
  const catcher=new T.Mesh(new T.PlaneGeometry(120,120),new T.ShadowMaterial({opacity:.3,depthWrite:false}))
  catcher.rotation.x=-Math.PI/2;catcher.receiveShadow=true;group.add(catcher)
  // The map uses unlit asphalt. Project the two lamp footprints onto
  // that layer as well as illuminating PBR geometry with spotlights.
  function footprint(width:number,length:number,spread:number,color:number){
   const n=128,data=new Uint8Array(n*n*4)
   for(let y=0;y<n;y++)for(let x=0;x<n;x++){
    const d=(y+.5)/n,lateral=((x+.5)/n-.5)*width
    const radius=.26+spread*d*length
    let power=0
    for(const side of [-1,1]){
     const u=(lateral-side*(.62+d*width*.08))/radius
     power+=Math.exp(-u*u*1.9)
    }
    const falloff=(1-Math.exp(-d*16))*(1-d)**1.65
    data.set([255,255,255,Math.min(255,Math.round(255*power*falloff))],(y*n+x)*4)
   }
   const map=new T.DataTexture(data,n,n)
   map.magFilter=map.minFilter=T.LinearFilter;map.needsUpdate=true
   const pool=new T.Mesh(new T.PlaneGeometry(width,length),new T.MeshBasicMaterial({
    map,color,transparent:true,depthWrite:false,blending:T.AdditiveBlending
   }))
   pool.rotation.order='YXZ';pool.rotation.x=-Math.PI/2;pool.renderOrder=2;group.add(pool)
   return pool
  }
  const beam=footprint(13,27,.225,0xd8eaff)
  const rear=footprint(4.8,4,.38,0xff1020)
  const heads=[-1,1].map(side=>{
   const lamp=new T.SpotLight(0xe3f2ff,65,38,.32,.65,1.65)
   group.add(lamp,lamp.target)
   return {lamp,side}
  })
  return {group,ambient,sun,catcher,beam,rear,heads}
 },[])
 const {gl,scene,size,setDpr}=useThree()
 // A simple sky environment so paint and glass pick up reflections.
 useEffect(()=>{
  const env=new T.Scene()
  env.add(new T.Mesh(new T.SphereGeometry(50,32,16),new T.ShaderMaterial({side:T.BackSide,
   vertexShader:'varying vec3 p;void main(){p=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
   fragmentShader:'varying vec3 p;void main(){vec3 c=p.y>0.?mix(vec3(.75,.72,.68),vec3(.25,.4,.65),p.y):vec3(.12,.11,.1);c+=smoothstep(.8,1.,sin(atan(p.z,p.x)*6.))*smoothstep(.35,0.,abs(p.y-.25))*.9;gl_FragColor=vec4(c,1.);}'})))
  const gen=new T.PMREMGenerator(gl),target=gen.fromScene(env)
  scene.environment=target.texture;scene.environmentIntensity=.55
  return()=>{scene.environment=null;target.dispose();gen.dispose()}
 },[gl,scene])

 const budget=useMemo(()=>new FrameBudget(selected),[selected])

 const storm=useRef({next:6,flash:0,thunder:99,rumble:0}),shown=useRef(''),hits=useRef(0),wakeAt=useRef(0),smokeAt=useRef(0),spun=useRef(0)

 const clock=useMemo(()=>new Clock(),[])
 const {camera}=useThree()
 const targetPoint=useMemo(()=>new T.Vector3(),[])
 const t=useRef(0),look=useRef(new T.Vector3()),last=useRef(0)
 useEffect(()=>{set({ready:true})},[])
 useFrame((_,delta)=>{
 const {mode}=useGame.getState()
 t.current+=delta
 const prefs=usePrefs.getState(),weather=prefs.weather,look_=LOOK[weather]
 if(mode==='drive')budget.sample(delta)
 const quality=budget.quality
 const dpr=resolution(quality,size.width,size.height,window.devicePixelRatio)*budget.scale
 if(Math.abs(dpr-gl.getPixelRatio())>.01)setDpr(dpr)
 if(mode==='drive'){
 if(actions.recover){actions.recover=false;sim.recover()}
 sim.weather=weather
 clock.run(delta,()=>{sim.step(keys);if(prefs.traffic)stepTraffic(bodies,sim,STEP)})
 // Storm: a lightning flash, then its thunder a moment later.
 const st=storm.current
 st.flash=Math.max(0,st.flash-delta*4);st.rumble=Math.max(0,st.rumble-delta*.6);st.thunder-=delta
 if(weather===2&&(st.next-=delta)<0){st.next=7+Math.random()*12;st.flash=1;st.thunder=.7}
 if(st.thunder<=0){st.thunder=99;st.rumble=1}
 sound(prefs.sound,sim.v,Math.max(sim.slip,sim.wheelspin*25),weather,sim.water,st.rumble,sim.gear,sim.hit.id!==hits.current?sim.hit.force:0)
 // Countdown, checkpoint and finish cues.
 const race=sim.race,cue=shownState.current
 const count=race.phase==='countdown'?String(Math.ceil(race.countdown)):race.phase==='racing'&&race.elapsed<1?'GO!':''
 if(count!==cue.count){
  cue.count=count
  if(countEl)countEl.innerHTML=count?'<span>'+count+'</span>':''
  if(count)chime(prefs.sound,count==='GO!'?[880,1320]:[440],.1,count==='GO!'?.45:.2)
 }
 if(race.next!==cue.gates){cue.gates=race.next;if(!race.over)chime(prefs.sound,[660,990])}
 if(race.over&&!cue.done){
  cue.done=true
  const won=race.phase==='won'
  chime(prefs.sound,won?[523,659,784,1047]:[330,262,196],.16,.35)
  finish({won,time:race.elapsed,limit:race.course!.limit,points:race.score,passed:race.next,gates:race.course!.checkpoints.length,top:race.topSpeed,distance:race.distance,crashes:race.crashes,damage:sim.damage,splits:race.splits})
 }
 }
 const s=Math.sin(sim.yaw),c=Math.cos(sim.yaw),fwdX=s,fwdZ=-c
 car.position.set(sim.x,gt?(real?.21:.074):Math.max(-.08,Math.min(.12,sim.heave)),sim.z);car.rotation.set(gt?0:sim.pitch,-sim.yaw,gt?0:sim.roll,'YXZ')
 world.shadow.rotation.z=-sim.yaw;here.x=sim.x;here.z=sim.z
 const flash=storm.current.flash
 if(real)(world as ReturnType<typeof realCity>).update(sim.x,sim.z,weather,flash,quality)
 // The arches are stored start-first; the race order is checkpoints 1-3, then the start/finish.
 else (world as ReturnType<typeof city>).update(sim.x,sim.z,t.current,(sim.race.next+1)%4,weather,quality,flash)
 if(navigator){
  navigator.update(sim,sim.race.next,mode==='drive'?delta:0)
  marks?.update(navigator.line,navigator.at,sim.race.next,t.current,sim)
 }
 // The map turns with the car (smoothed) and zooms out with speed.
 mapYaw.current+=Math.atan2(Math.sin(sim.yaw-mapYaw.current),Math.cos(sim.yaw-mapYaw.current))*(1-Math.exp(-delta*18))
 span.current+=(230+Math.abs(sim.v)*4-span.current)*(1-Math.exp(-delta*2))
 if((mapAt.current+=delta)>=1/[15,20,30][quality]){
  mapAt.current=0
  if(real&&!navigator){
   const last=lastPreview.current
   if(Math.abs(sim.x-last.x)+Math.abs(sim.z-last.z)>.35||Math.abs(sim.yaw-last.yaw)>.025){
    preview.current=roadAhead(sim)
    last.x=sim.x;last.z=sim.z;last.yaw=sim.yaw
   }
   marks.update(preview.current,0,0,t.current,sim)
  }
  const c=miniCanvas?.getContext('2d')
  if(c)drawMap(c,{x:sim.x,z:sim.z,yaw:sim.yaw,mapYaw:mapYaw.current,span:span.current,night:!real,background:g=>streets(g,sim.x,sim.z)},sim.race,navigator,preview.current)
 }
 const look_key=world.scene.uuid+weather+quality
 if(shown.current!==look_key){
  shown.current=look_key;overcast(world.scene,look_.dim);overcast(traffic.group,weather?.85:1)
  ;(scene.background as T.Color).set(look_.sky)
  const fog=scene.fog as T.Fog;fog.color.set(look_.fog);fog.near=quality===2?look_.near:60;fog.far=Math.min(look_.far,[155,235,520][quality])
 }
 lights.ambient.intensity=look_.ambient+flash*5;lights.sun.intensity=look_.sun;lights.sun.castShadow=quality===2
 lights.sun.position.set(sim.x+30,40,sim.z+60);lights.sun.target.position.set(sim.x,0,sim.z)
 lights.catcher.visible=quality===2;lights.catcher.position.set(sim.x,route===REAL?.215:.09,sim.z);lights.catcher.material.opacity=look_.shade
 lights.beam.position.set(sim.x+fwdX*15.9,route===REAL?.25:.11,sim.z+fwdZ*15.9);lights.beam.rotation.y=-sim.yaw
 lights.beam.material.opacity=look_.beam+(gt ? .085 : 0)
 const reversing=sim.gear.gear<0
 lights.rear.visible=!!gt&&(reversing||sim.gear.braking||weather>0)
 lights.rear.position.set(sim.x-fwdX*4.31,lights.beam.position.y,sim.z-fwdZ*4.31)
 lights.rear.rotation.y=Math.PI-sim.yaw
 lights.rear.material.color.setHex(reversing?0xe6f3ff:0xff0815)
 lights.rear.material.opacity=(weather?.48:.19)*(reversing||sim.gear.braking?1:.24)
 for(const {lamp,side} of lights.heads){
  lamp.visible=!!gt&&quality===2
  lamp.position.set(sim.x+fwdX*2.41+c*side*.62,car.position.y+.61,sim.z+fwdZ*2.41+s*side*.62)
  lamp.target.position.set(sim.x+fwdX*23+c*side*1.3,0,sim.z+fwdZ*23+s*side*1.3)
 }
 road.update(sim.x,sim.z,t.current,weather,quality,scene.background as T.Color,size)
 traffic.group.visible=prefs.traffic
 if(prefs.traffic)traffic.update(sim.x,sim.z,quality)
 // Wheels, dents, smoke, tyre spray and ripples.
 const moving=mode==='pause'?0:delta
 spun.current=(spun.current+sim.v*(1+sim.wheelspin*2)*moving/.37)%(Math.PI*2)
 if(!gt)car.traverse(o=>{if(o.userData.wheel)o.rotation.x=-spun.current})
 if(sim.hit.id!==hits.current){hits.current=sim.hit.id;dent(car,sim.hit)}
 if(sim.damage>.45&&(smokeAt.current+=moving)>.07){smokeAt.current=0;fx.smoke(sim.x+fwdX*1.6,1,sim.z+fwdZ*1.6)}
 const spray=(id:number,x:number,z:number,yaw:number,vx:number,vz:number,back:number,offset:number)=>{
  const sx=Math.cos(yaw),sz=Math.sin(yaw)
  const wx=x-Math.sin(yaw)*back+sx*offset,wz=z+Math.cos(yaw)*back+sz*offset
  const mm=depth(wx,wz,weather)
  fx.tyre(id,wx,wz,vx,vz,Math.sign(offset),sx,sz,mm,moving)
  return {wx,wz,mm}
 }
 const ripple=(wakeAt.current+=moving)>.09
 if(ripple)wakeAt.current=0
 for(const [id,wheel] of sim.gear.wheels.entries()){
  const w=spray(id,sim.x,sim.z,sim.yaw,sim.vx,sim.vz,wheel.z,wheel.x)
  if(wheel.z>0)road.trail(id,w.wx,w.wz,t.current,weather>0)
  if(ripple&&w.mm>3&&Math.abs(sim.v)>1)road.wake(w.wx,w.wz,t.current,Math.min(1,w.mm/14))
 }
 if(prefs.traffic)bodies.forEach((b,i)=>{
  if(b.kind!=='car'||Math.abs(b.x-sim.x)+Math.abs(b.z-sim.z)>90)return
  for(const side of [-1,1])spray(4+i*2+(side+1)/2,b.x,b.z,b.yaw,b.vx,b.vz,1.4,side*.9)
 })
 if(bodyRain.current)bodyRain.current.visible=weather>0
 fx.update(moving,t.current,sim.x,sim.z,sim.vx,sim.vz,weather,quality,size.height*dpr/(2*Math.tan((camera as T.PerspectiveCamera).fov*Math.PI/360)))
 const cam=actions.camera,cockpit=!!gt&&cam===1&&!actions.tour,cp=camera as T.PerspectiveCamera
 let target:[number,number,number],lookAt:[number,number,number]
 if(actions.tour){
 const a=t.current*.25
 target=[sim.x+Math.cos(a)*22,9,sim.z+Math.sin(a)*22];lookAt=[sim.x,1,sim.z]
 }else if(cockpit){
 // Keep the eye fixed relative to the sprung cabin, even at low frame rates.
 const eye=car.position.y+1.182+T.MathUtils.clamp(sim.heave,-.065,.086)-.396*sim.roll-.105*sim.pitch
 target=[sim.x-.396*c-.105*fwdX,eye,sim.z-.396*s-.105*fwdZ]
 lookAt=[target[0]+fwdX*20,eye-1.52+sim.pitch*12,target[2]+fwdZ*20]
 }else if(cam===1){
 target=[sim.x+fwdX*.4,1.25,sim.z+fwdZ*.4];lookAt=[sim.x+fwdX*20,1.1,sim.z+fwdZ*20]
 }else if(cam===2){
 target=[sim.x-fwdX*16,6.5,sim.z-fwdZ*16];lookAt=[sim.x+fwdX*8,0,sim.z+fwdZ*8]
 }else if(cam===4){
 target=[sim.x+c*3.6+fwdX*4.8,1.55,sim.z+s*3.6+fwdZ*4.8];lookAt=[sim.x,.76,sim.z]
 }else if(cam===3){
 target=[sim.x+c*4.8-fwdX*3,1.48,sim.z+s*4.8-fwdZ*3];lookAt=[sim.x,.8,sim.z]
 }else{
 const chase=gt?6.05+Math.min(1,Math.abs(sim.v)*.023):9
 target=[sim.x-fwdX*chase,gt?2.32:3.6,sim.z-fwdZ*chase];lookAt=[sim.x+fwdX*6,gt?.74:1.2,sim.z+fwdZ*6]
 }
 car.visible=cockpit||cam!==1||actions.tour
 const k=cockpit?1:1-Math.exp(-delta*(cam===1&&!actions.tour?40:cam===0&&!actions.tour?18:8))
 // Cancel most of the steady-state tracking error without removing turn inertia.
 const lead=gt&&!actions.tour&&cam!==1?Math.min(.12,delta*(1-k)/Math.max(.001,k))*.82:0
 target[0]+=sim.vx*lead;target[2]+=sim.vz*lead
 lookAt[0]+=sim.vx*lead;lookAt[2]+=sim.vz*lead
 camera.position.lerp(targetPoint.set(...target),k)
 look.current.lerp(targetPoint.set(...lookAt),k)
 if(gt){
  gt.update(sim,moving,t.current,actions.signal,quality,camera.position.distanceTo(car.position),cockpit)
  if(car.visible&&!cockpit)gt.capture(gl,scene,road.mesh,quality,t.current)
  const vibration=mode==='drive'?.00065*Math.abs(sim.ax)+.000009*sim.v**2:0
  camera.position.y+=Math.sin(t.current*82)*vibration
 }
 camera.lookAt(look.current)
 if(mode==='drive'&&sim.impact>.4&&!cockpit){camera.position.x+=(Math.random()-.5)*(sim.impact-.4)*.5;camera.position.y+=(Math.random()-.5)*(sim.impact-.4)*.5}
 const fov=(cockpit?74:62)+Math.min(18,Math.abs(sim.v)*.35)
 if(Math.abs(cp.fov-fov)>.05){cp.fov=fov;cp.updateProjectionMatrix()}
 if(hud.current&&t.current-last.current>=1/[10,15,20][quality]){
 last.current=t.current
 if(real&&navigator&&t.current-ribbonAt.current>.5&&(ribbonAt.current<0||Math.abs(sim.v)>0.1||navigator.sinceReroute<.6)){ribbonAt.current=t.current;(world as ReturnType<typeof realCity>).setRoute(navigator.remaining)}
 if(navigator){
  const g=guidance(sim.race,navigator,sim)
  if(bannerEl){if(bannerEl.innerHTML!==g.banner)bannerEl.innerHTML=g.banner;bannerEl.className='gpsBanner'+(navigator.wrong?' wrong':'')}
  if(footerEl&&footerEl.innerHTML!==g.footer)footerEl.innerHTML=g.footer
  const o=overCanvas?.getContext('2d');if(o)drawOverview(o,sim.race,navigator,sim.x,sim.z,sim.yaw)
 }
 const race=sim.race,course=race.course
 if(topEl){
  if(!course)topEl.innerHTML=''
  else{
   const gates=course.checkpoints.length,left=race.left,wrong=race.live&&!!navigator?.wrong
   const note=race.missed?'⚠ Checkpoint missed: go back':race.next<gates-1?'Checkpoint '+(race.next+1)+' of '+(gates-1):'Head for the finish'
   topEl.innerHTML='<div class="timer'+(left<10&&race.phase==='racing'?' low':'')+'">'+time(left||.001)+'</div><div class="'+(race.missed?'warn':'')+'">'+note+'</div>'+(wrong?'<div class="wrongWay">WRONG WAY</div>':'')
  }
 }
 const alerts=(gt?'<br><small>'+(sim.gear.gear<0?'R':'D'+sim.gear.gear)+' &middot; '+Math.round(sim.gear.rpm/50)*50+' RPM</small>':'')+(sim.hydro>.35?'<br><small style="color:#7fd4ff">⚠ Aquaplaning: ease off</small>':'')+(sim.damage>.02?'<br><small style="color:#ff8a70">Damage '+Math.round(sim.damage*100)+'%</small>':'')
 if(real){
 const {lat,lng}=toLatLng(sim.x,sim.z)
 hud.current.innerHTML=`<b>${Math.round(Math.abs(sim.v)*3.6)}</b> km/h<br><small>${real.name.replace(/[&<>"']/g,'')}<br>${real.dest?'':'Press N to set a destination<br>'}${lat.toFixed(5)}, ${lng.toFixed(5)}</small>`+alerts
 }else
 hud.current.innerHTML=`<b>${Math.round(Math.abs(sim.v)*3.6)}</b> km/h<br><small>${race.score} drift pts</small>`+alerts
 }
 })
 return <>
 <color attach="background" args={['#e6c9a0']}/>
 <fog attach="fog" args={['#e9cfa6',90,520]}/>
 <primitive object={lights.group}/>
 <primitive object={world.scene}/>
 <primitive object={road.mesh}/>
 <primitive object={road.tracks}/>
 <primitive object={fx.group}/>
 <primitive object={traffic.group}/>
 {marks&&<primitive object={marks.group}/>}
 <primitive object={car}/>
 </>
}

export default function Scene(){
 const driving=useGame(s=>s.mode==='drive')
 const hud=useRef<HTMLDivElement>(null)
 const mini=useRef<HTMLCanvasElement>(null),over=useRef<HTMLCanvasElement>(null)
 const banner=useRef<HTMLDivElement>(null),footer=useRef<HTMLDivElement>(null)
 const top=useRef<HTMLDivElement>(null),count=useRef<HTMLDivElement>(null)
 useEffect(()=>{
  miniCanvas=mini.current;overCanvas=over.current;bannerEl=banner.current;footerEl=footer.current;topEl=top.current;countEl=count.current
  return()=>{miniCanvas=overCanvas=null;bannerEl=footerEl=topEl=countEl=null}
 },[])
 // A route exists for every district race, and on the real map once there is a destination.
 const guided=usePrefs.getState().route!==REAL||!!getMap()?.dest
 return <>
 <Canvas style={{position:'fixed',inset:0}} camera={{fov:62,near:.1,far:900,position:[0,4,10]}} frameloop={driving?'always':'demand'} gl={{antialias:false,powerPreference:'high-performance'}} dpr={1} shadows="percentage">
 <World hud={hud}/>
 </Canvas>
 <div className="gps">
 <div ref={banner} className="gpsBanner" style={{display:guided?undefined:'none'}}/>
 <canvas aria-label="Heading-up GPS" ref={mini} width={SIZE*2} height={SIZE*2}/>
 <div ref={footer} className="gpsFooter" style={{display:guided?undefined:'none'}}/>
 </div>
 {guided&&<canvas aria-label="Full race route" ref={over} width={300} height={300} className="gpsOverview"/>}
 <div ref={top} className="raceTop"/>
 <div ref={count} className="countdown" aria-live="assertive"/>
 <div ref={hud} style={{position:'fixed',left:24,bottom:24,color:'#fff',font:'600 18px Arial',textShadow:'0 0 8px #000',pointerEvents:'none'}}/>
 </>
}
