'use client'
import {useEffect,useMemo,useRef} from 'react'
import {Canvas,useFrame,useThree} from '@react-three/fiber'
import * as T from 'three'
import {city} from './city'
import {Drive,Clock} from '../simulation/drive'
import {useGame,usePrefs,set,finish,keys,actions} from '../input/state'
import {paint,AUTO,type Point} from '../world/roads'
import {autoMesh} from './auto'
import {REAL,getMap,toLatLng,car as here,route as plan} from '../world/realmap'
import {realCity} from './realcity'
import {sound} from '../audio/audio'
import {time} from '../events/trial'

function profile(pts:number[][],width:number,bevel:number){
 const sh=new T.Shape();pts.forEach(([u,y],i)=>i?sh.lineTo(u,y):sh.moveTo(u,y));sh.closePath()
 const g=new T.ExtrudeGeometry(sh,{depth:width-bevel*2,bevelEnabled:true,bevelSize:bevel,bevelThickness:bevel,bevelSegments:4,curveSegments:8})
 g.translate(0,0,-(width-bevel*2)/2);return g
}
function carMesh(color:string){
 const g=new T.Group()
 const paintMat=new T.MeshPhysicalMaterial({color,metalness:.55,roughness:.28,clearcoat:1,clearcoatRoughness:.08})
 const glass=new T.MeshPhysicalMaterial({color:'#0b1226',metalness:.9,roughness:.05,clearcoat:1})
 const dark=new T.MeshStandardMaterial({color:'#07070d',roughness:.8})
 const body=new T.Mesh(profile([[-2.2,.32],[-2.28,.74],[-1.9,.96],[-1,1.02],[.5,.98],[1.5,.82],[2.15,.68],[2.28,.5],[2.2,.32]],1.9,.08),paintMat)
 body.rotation.y=Math.PI/2;g.add(body)
 const cabin=new T.Mesh(profile([[-1.25,.98],[-.75,1.48],[.25,1.5],[.95,1.02]],1.52,.07),glass)
 cabin.rotation.y=Math.PI/2;g.add(cabin)
 const roof=new T.Mesh(profile([[-.8,1.47],[-.7,1.52],[.2,1.54],[.3,1.47]],1.4,.05),paintMat)
 roof.rotation.y=Math.PI/2;g.add(roof)
 const under=new T.Mesh(new T.BoxGeometry(1.8,.18,4.3),dark);under.position.y=.3;g.add(under)
 for(const s of [-1,1]){
 const win=new T.Mesh(new T.BoxGeometry(.05,.08,1.9),paintMat);win.position.set(s*.93,.98,0);g.add(win)
 const mirror=new T.Mesh(new T.BoxGeometry(.22,.14,.12),paintMat);mirror.position.set(s*1.0,1.1,-.75);g.add(mirror)
 const head=new T.Mesh(new T.BoxGeometry(.5,.12,.06),new T.MeshBasicMaterial({color:'#fff6d0'}));head.position.set(s*.65,.66,-2.26);g.add(head)
 const tail=new T.Mesh(new T.BoxGeometry(.55,.1,.06),new T.MeshBasicMaterial({color:'#ff1b3a'}));tail.position.set(s*.62,.76,2.28);g.add(tail)
 for(const z of [-1.4,1.4]){
 const w=new T.Group();w.position.set(s*.92,.37,z)
 const tire=new T.Mesh(new T.CylinderGeometry(.37,.37,.28,28),new T.MeshStandardMaterial({color:'#0c0c10',roughness:.9}));tire.rotation.z=Math.PI/2;w.add(tire)
 const rim=new T.Mesh(new T.CylinderGeometry(.24,.24,.3,12),new T.MeshStandardMaterial({color:'#c9cfe0',metalness:.9,roughness:.25}));rim.rotation.z=Math.PI/2;w.add(rim)
 g.add(w)
 }
 }
 const strip=new T.Mesh(new T.BoxGeometry(1.4,.04,.06),new T.MeshBasicMaterial({color:'#ff1b3a'}));strip.position.set(0,.8,2.29);g.add(strip)
 const wing=new T.Mesh(new T.BoxGeometry(1.7,.06,.38),paintMat);wing.position.set(0,1.18,2.05);g.add(wing)
 for(const s of [-1,1]){const st=new T.Mesh(new T.BoxGeometry(.06,.2,.1),dark);st.position.set(s*.6,1.08,2.05);g.add(st)}
 const splitter=new T.Mesh(new T.BoxGeometry(1.95,.05,.3),dark);splitter.position.set(0,.3,-2.3);g.add(splitter)
 return g
}

let miniCanvas:HTMLCanvasElement|null=null
let nav:Point[]|null=null
let navEl:HTMLDivElement|null=null
const turn=(a:number)=>Math.atan2(Math.sin(a),Math.cos(a))
const head=(a:Point,b:Point)=>Math.atan2(b.x-a.x,-(b.z-a.z))
/** Arrow angle and text for the route ahead of the car. */
function guide(map:NonNullable<ReturnType<typeof getMap>>,x:number,z:number,yaw:number){
 if(!map.dest)return ''
 const left=Math.hypot(map.dest.x-x,map.dest.z-z)
 if(left<25)return `<div class="nav"><b>You have arrived</b><span>${map.destName.replace(/[&<>"']/g,'')}</span></div>`
 if(!nav||nav.length<2)return `<div class="nav"><b>No road route</b><span>${Math.round(left)} m as the crow flies</span></div>`
 // Resample the route every 8 m, aim at a point ~30 m ahead, and look 300 m ahead for the first real bend.
 const pts:Point[]=[{x,z}];let acc=0
 for(let i=1;i<nav.length&&pts.length<60;i++){
  const a=nav[i-1],b=nav[i],d=Math.hypot(b.x-a.x,b.z-a.z)
  for(let t=8-acc;t<d;t+=8)pts.push({x:a.x+(b.x-a.x)*t/d,z:a.z+(b.z-a.z)*t/d})
  acc=(acc+d)%8
 }
 const aim=pts[Math.min(4,pts.length-1)]
 const rel=turn(head({x,z},aim)-yaw)
 let text='Continue straight',dist=0
 for(let k=4;k+3<pts.length;k++){
  const dh=turn(head(pts[k+2],pts[k+3])-head(pts[k-1],pts[k]))
  if(Math.abs(dh)>.7){dist=k*8;text=(dh>0?'Turn right':'Turn left');break}
 }
 const m=(n:number)=>n>=1000?(n/1000).toFixed(1)+' km':Math.round(n/10)*10+' m'
 return `<div class="nav"><svg width="44" height="44" viewBox="0 0 24 24" style="transform:rotate(${rel}rad);flex:none"><path d="M12 2 21 21l-9-5-9 5z" fill="#19c8ff"/></svg><div><b>${text}${dist?' in '+m(dist):''}</b><span>${m(left)} to ${map.destName.replace(/[&<>"']/g,'')}</span></div></div>`
}
function drawMini(map:NonNullable<ReturnType<typeof getMap>>,x:number,z:number,yaw:number){
 const c=miniCanvas?.getContext('2d');if(!c)return
 const S=200,sc=S/260
 c.setTransform(1,0,0,1,0,0);c.clearRect(0,0,S,S)
 c.save();c.beginPath();c.arc(S/2,S/2,S/2-2,0,7);c.clip();c.fillStyle='#d9dccb';c.fillRect(0,0,S,S)
 c.translate(S/2,S*.62);c.rotate(-yaw);c.scale(sc,sc);c.translate(-x,-z)
 for(const a of map.areas){c.fillStyle=a.kind==='water'?'#9cc3dd':'#b9d3a0';c.beginPath();a.pts.forEach((p,i)=>i?c.lineTo(p.x,p.z):c.moveTo(p.x,p.z));c.fill()}
 c.fillStyle='#bdb6a6'
 for(const b of map.buildings){if(Math.abs(b.pts[0].x-x)>200||Math.abs(b.pts[0].z-z)>200)continue;c.beginPath();b.pts.forEach((p,i)=>i?c.lineTo(p.x,p.z):c.moveTo(p.x,p.z));c.fill()}
 c.lineCap='round';c.lineJoin='round'
 for(const r of map.roads){c.strokeStyle=r.drive?'#fff':'#c9c3b5';c.lineWidth=r.width*(r.drive?1.1:.8);c.beginPath();r.pts.forEach((p,i)=>i?c.lineTo(p.x,p.z):c.moveTo(p.x,p.z));c.stroke()}
 if(nav){c.strokeStyle='#1a73e8';c.lineWidth=9;c.beginPath();nav.forEach((p,i)=>i?c.lineTo(p.x,p.z):c.moveTo(p.x,p.z));c.stroke()}
 if(map.dest){c.fillStyle='#e8352a';c.strokeStyle='#fff';c.lineWidth=5;c.beginPath();c.arc(map.dest.x,map.dest.z,14,0,7);c.fill();c.stroke()}
 c.restore()
 if(map.dest&&Math.hypot(map.dest.x-x,map.dest.z-z)>118){
  const a=head({x,z},map.dest)-yaw,px=S/2+Math.sin(a)*86,pz=S/2-Math.cos(a)*86
  c.save();c.translate(px,pz);c.rotate(a);c.fillStyle='#e8352a';c.strokeStyle='#fff';c.lineWidth=2;c.beginPath();c.moveTo(0,-10);c.lineTo(9,8);c.lineTo(0,3);c.lineTo(-9,8);c.closePath();c.fill();c.stroke();c.restore()
 }
 c.fillStyle='#ff5a1f';c.beginPath();c.moveTo(S/2,S*.62-10);c.lineTo(S/2+7,S*.62+8);c.lineTo(S/2-7,S*.62+8);c.fill()
 c.strokeStyle='#fff';c.lineWidth=3;c.beginPath();c.arc(S/2,S/2,S/2-2,0,7);c.stroke()
}
function World({hud}:{hud:React.RefObject<HTMLDivElement|null>}){
 const {route,model,color,weather,quality}=usePrefs.getState()
 const real=route===REAL&&getMap()
 const world=useMemo(()=>real?realCity(real):city(route),[route,real])
 const sim=useMemo(()=>new Drive(route,model,weather>0),[route,model,weather])
 const car=useMemo(()=>model===AUTO?autoMesh(paint[color]):carMesh(paint[color]),[color,model])
 const clock=useMemo(()=>new Clock(),[])
 const {camera}=useThree()
 const navAt=useRef(-9)
 const t=useRef(0),look=useRef(new T.Vector3()),last=useRef(0)
 useEffect(()=>{set({ready:true,elapsed:0,points:0})},[])
 useFrame((_,delta)=>{
 const {mode}=useGame.getState()
 t.current+=delta
 if(mode==='drive'){
 if(actions.recover){actions.recover=false;sim.recover()}
 clock.run(delta,()=>{if(!sim.trial.done)sim.step(keys)})
 const prefs=usePrefs.getState()
 sound(prefs.sound,sim.v,sim.slip,weather)
 if(sim.trial.done){sim.trial.done=false;finish(sim.trial.elapsed,sim.trial.score)}
 }
 const s=Math.sin(sim.yaw),c=Math.cos(sim.yaw),fx=s,fz=-c
 car.position.set(sim.x,0,sim.z);car.rotation.set(sim.pitch,-sim.yaw,0,'YXZ')
 world.shadow.rotation.z=-sim.yaw;here.x=sim.x;here.z=sim.z
 world.update(sim.x,sim.z,t.current,sim.trial.next,weather,quality)
 const cam=actions.camera,cp=camera as T.PerspectiveCamera
 let target:[number,number,number],lookAt:[number,number,number]
 if(actions.tour){
 const a=t.current*.25
 target=[sim.x+Math.cos(a)*22,9,sim.z+Math.sin(a)*22];lookAt=[sim.x,1,sim.z]
 }else if(cam===1){
 target=[sim.x+fx*.4,1.25,sim.z+fz*.4];lookAt=[sim.x+fx*20,1.1,sim.z+fz*20]
 }else if(cam===2){
 target=[sim.x-fx*16,6.5,sim.z-fz*16];lookAt=[sim.x+fx*8,0,sim.z+fz*8]
 }else if(cam===3){
 target=[sim.x+c*9-fx*4,2,sim.z+s*9-fz*4];lookAt=[sim.x,.8,sim.z]
 }else{
 target=[sim.x-fx*9,3.6,sim.z-fz*9];lookAt=[sim.x+fx*6,1.2,sim.z+fz*6]
 }
 car.visible=cam!==1||actions.tour
 const k=1-Math.exp(-delta*(cam===1&&!actions.tour?40:8))
 camera.position.lerp(new T.Vector3(...target),k)
 look.current.lerp(new T.Vector3(...lookAt),k)
 camera.lookAt(look.current)
 const fov=62+Math.min(18,Math.abs(sim.v)*.35)
 if(Math.abs(cp.fov-fov)>.05){cp.fov=fov;cp.updateProjectionMatrix()}
 if(hud.current&&t.current-last.current>.05){
 last.current=t.current
 if(real){
 if(real.dest&&t.current-navAt.current>1){navAt.current=t.current;nav=plan({x:sim.x,z:sim.z},real.dest);(world as ReturnType<typeof realCity>).setRoute(nav)}
 drawMini(real,sim.x,sim.z,sim.yaw)
 if(navEl)navEl.innerHTML=guide(real,sim.x,sim.z,sim.yaw)
 }
 const tr=sim.trial,gates=tr.arches.length
 if(real){
 const {lat,lng}=toLatLng(sim.x,sim.z)
 hud.current.innerHTML=`<b>${Math.round(Math.abs(sim.v)*3.6)}</b> km/h<br><small>${real.name.replace(/[&<>"']/g,'')}<br>${real.dest?'':'Press N to set a destination<br>'}${lat.toFixed(5)}, ${lng.toFixed(5)}</small>`
 }else
 hud.current.innerHTML=`<b>${Math.round(Math.abs(sim.v)*3.6)}</b> km/h<br>${time(tr.elapsed)}<br>`+
 `<small>${tr.next?'Gate '+tr.next+'/'+(gates-1):'Go through START'} · ${tr.score} pts${tr.missed?' · missed':''}</small>`
 }
 })
 return <>
 <color attach="background" args={['#e6c9a0']}/>
 <fog attach="fog" args={['#e9cfa6',90,weather?300:520]}/>
 <ambientLight intensity={1.5} color='#fff1dc'/>
 <directionalLight position={[30,40,60]} intensity={2.4} color='#fff4d6'/>
 <directionalLight position={[-30,20,-40]} intensity={.8} color='#9ec5ff'/>
 <primitive object={world.scene}/>
 <primitive object={car}/>
 </>
}

export default function Scene(){
 const hud=useRef<HTMLDivElement>(null)
 const mini=useRef<HTMLCanvasElement>(null)
 const navBox=useRef<HTMLDivElement>(null)
 useEffect(()=>{miniCanvas=mini.current;navEl=navBox.current;nav=null;return()=>{miniCanvas=null;navEl=null;nav=null}},[])
 return <>
 <Canvas style={{position:'fixed',inset:0}} camera={{fov:62,near:.1,far:900,position:[0,4,10]}} dpr={[1,2]}>
 <World hud={hud}/>
 </Canvas>
 <canvas ref={mini} width={200} height={200} style={{position:'fixed',right:24,bottom:24,width:200,height:200,borderRadius:'50%',boxShadow:'0 0 18px #000a',pointerEvents:'none',display:getMap()&&usePrefs.getState().route===REAL?'block':'none'}}/>
 <div ref={navBox} style={{position:'fixed',top:20,left:'50%',transform:'translateX(-50%)',pointerEvents:'none'}}/>
 <div ref={hud} style={{position:'fixed',left:24,bottom:24,color:'#fff',font:'600 18px Arial',textShadow:'0 0 8px #000',pointerEvents:'none'}}/>
 </>
}
