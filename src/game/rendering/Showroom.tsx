'use client'
import {Canvas,useLoader,useThree} from '@react-three/fiber'
import {useEffect,useMemo} from 'react'
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js'
import {RoomEnvironment} from 'three/examples/jsm/environments/RoomEnvironment.js'
import {OrbitControls} from 'three/examples/jsm/controls/OrbitControls.js'
import * as T from 'three'
import {sportsCar,sportsModel} from './sportsCar'
import {autoMesh} from './auto'
import {AUTO,cars,paint,paintNames} from '../world/roads'

function Studio(){
 const {gl,scene,camera,invalidate}=useThree()
 useEffect(()=>{
  const controls=new OrbitControls(camera,gl.domElement)
  controls.target.set(0,.72,0)
  controls.enablePan=false
  controls.minDistance=3.5;controls.maxDistance=10
  controls.minPolarAngle=.24;controls.maxPolarAngle=Math.PI*.49
  const redraw=()=>invalidate()
  controls.update()
  controls.addEventListener('change',redraw)
  const room=new RoomEnvironment()
  const generator=new T.PMREMGenerator(gl)
  const light=generator.fromScene(room,.03)
  scene.environment=light.texture
  room.dispose();generator.dispose();invalidate()
  return ()=>{
   controls.removeEventListener('change',redraw)
   controls.dispose();scene.environment=null;light.dispose()
  }
 },[camera,gl,invalidate,scene])
 return <>
  <directionalLight position={[3,5,-4]} intensity={2.2} castShadow shadow-mapSize={[1024,1024]} shadow-normalBias={.015}/>
  <directionalLight position={[-4,2,3]} intensity={2.6} color="#d2e3ff"/>
  <mesh rotation-x={-Math.PI/2} receiveShadow>
   <planeGeometry args={[18,18]}/>
   <shadowMaterial opacity={.48} transparent/>
  </mesh>
 </>
}
function Coupe({model,color}:{model:number,color:number}){
 const asset=useLoader(GLTFLoader,sportsModel)
 const gt=useMemo(()=>sportsCar(asset.scene,paint[color],model),[asset,model,color])
 useEffect(()=>()=>gt.dispose(),[gt])
 return <primitive object={gt.car}/>
}
function Rickshaw({color}:{color:number}){
 const car=useMemo(()=>autoMesh(paint[color]),[color])
 return <primitive object={car}/>
}
export default function Showroom({model,color}:{model:number,color:number}){
 return <div className="studio" aria-label={cars[model].name+' in '+paintNames[color]}>
  <Canvas frameloop="demand" dpr={[1,1.5]} shadows="percentage" camera={{fov:31,position:[4.7,2.06,-5.15]}}>
   <Studio/>
   {model===AUTO?<Rickshaw color={color}/>:<Coupe model={model} color={color}/>}
  </Canvas>
  <span>Drag to rotate</span>
 </div>
}
