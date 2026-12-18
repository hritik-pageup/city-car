'use client'
import {useEffect,useMemo,useRef} from 'react'
import {Canvas,useFrame,useThree} from '@react-three/fiber'
import * as T from 'three'
import {city} from './city'
import {Drive,Clock} from '../simulation/drive'
import {useGame,usePrefs,set,finish,keys,actions} from '../input/state'
import {paint} from '../world/roads'
import {REAL,getMap,toLatLng} from '../world/realmap'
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

function World({hud}:{hud:React.RefObject<HTMLDivElement|null>}){
 const {route,model,color,weather,quality}=usePrefs.getState()
 const real=route===REAL&&getMap()
 const world=useMemo(()=>real?realCity(real):city(route),[route,real])
 const sim=useMemo(()=>new Drive(route,model,weather>0),[route,model,weather])
 const car=useMemo(()=>carMesh(paint[color]),[color])
 const clock=useMemo(()=>new Clock(),[])
 const {camera}=useThree()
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
 world.shadow.rotation.z=-sim.yaw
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
 const tr=sim.trial,gates=tr.arches.length
 if(real){
 const {lat,lng}=toLatLng(sim.x,sim.z)
 hud.current.innerHTML=`<b>${Math.round(Math.abs(sim.v)*3.6)}</b> km/h<br><small>${real.name.replace(/[&<>"']/g,'')}<br>${lat.toFixed(5)}, ${lng.toFixed(5)}</small>`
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
 return <>
 <Canvas style={{position:'fixed',inset:0}} camera={{fov:62,near:.1,far:900,position:[0,4,10]}} dpr={[1,2]}>
 <World hud={hud}/>
 </Canvas>
 <div ref={hud} style={{position:'fixed',left:24,bottom:24,color:'#fff',font:'600 18px Arial',textShadow:'0 0 8px #000',pointerEvents:'none'}}/>
 </>
}
