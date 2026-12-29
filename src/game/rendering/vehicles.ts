import * as T from 'three'
import {mergeGeometries} from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import {carMesh} from './car'
import type {Body} from '../simulation/traffic'
import type {Drive} from '../simulation/drive'
export function shadows(o:T.Object3D){o.traverse(m=>{if((m as T.Mesh).isMesh&&!((m as T.Mesh).material as T.Material).transparent)m.castShadow=true});return o}
// Traffic has no animated parts. Bake all panels, lamps and tyres once,
 // then draw each visible body in a single call.
function trafficCar(color:string){
 const source=carMesh(color),parts:T.BufferGeometry[]=[]
 source.updateMatrixWorld(true)
 source.traverse(obj=>{
  if(!(obj instanceof T.Mesh))return
  const g=obj.geometry.index?obj.geometry.toNonIndexed():obj.geometry
  g.applyMatrix4(obj.matrixWorld)
  const rgb=new Float32Array(g.attributes.position.count*3)
  for(let i=0;i<rgb.length;i+=3)obj.material.color.toArray(rgb,i)
  g.setAttribute('color',new T.BufferAttribute(rgb,3))
  parts.push(g)
 })
 return new T.Mesh(mergeGeometries(parts,false)!,new T.MeshLambertMaterial({vertexColors:true}))
}
/** Meshes for traffic, cones and barrels. */
export function trafficMeshes(bodies:Body[]){
 const group=new T.Group()
 const cone=new T.ConeGeometry(.3,.8,16),barrel=new T.CylinderGeometry(.42,.42,1,18),foot=new T.BoxGeometry(.6,.07,.6),band=new T.CylinderGeometry(.14,.19,.14,16)
 const orange=new T.MeshStandardMaterial({color:'#ff5a0a',roughness:.55}),white=new T.MeshStandardMaterial({color:'#f4f4ee',roughness:.3})
 const drum=new T.MeshStandardMaterial({color:'#2457a6',roughness:.4,metalness:.4})
 const meshes=bodies.map(b=>{
  let m:T.Object3D
  if(b.kind==='car')m=trafficCar(b.color)
  else{
   m=new T.Group()
   const add=(g:T.BufferGeometry,mat:T.Material,y:number)=>{const o=new T.Mesh(g,mat);o.position.y=y;m.add(o)}
   if(b.kind==='cone'){add(foot,orange,.04);add(cone,orange,.45);add(band,white,.45)}
   else add(barrel,drum,.5)
  }
  shadows(m);group.add(m);return m
 })
 function update(x:number,z:number,quality:number){
  const range=[140,215,460][quality]
  bodies.forEach((b,i)=>{
   const m=meshes[i]
   m.visible=Math.abs(b.x-x)<range&&Math.abs(b.z-z)<range
   if(!m.visible)return
   m.position.set(b.x,b.tip?Math.sin(b.tip)*.3:0,b.z)
   m.rotation.set(-b.tip,b.kind==='car'?-b.yaw:-Math.atan2(b.vx,-b.vz||1),0,'YXZ')
  })
 }
 return {group,update}
}
const jitter=(x:number,y:number,z:number)=>{const n=Math.sin(x*12.9+y*78.2+z*37.7)*43758.5;return n-Math.floor(n)}
/** Pushes bodywork inwards around the last contact point. */
export function dent(car:T.Object3D,hit:Drive['hit']){
 car.updateMatrixWorld(true)
 const inverse=car.matrixWorld.clone().invert(),v=new T.Vector3()
 const at=new T.Vector3(Math.max(-.95,Math.min(.95,hit.right)),.7,-Math.max(-2.2,Math.min(2.2,hit.front)))
 const inward=new T.Vector3(-at.x,0,-at.z).normalize()
 const push=Math.min(.22,hit.force*.012)
 car.traverse(o=>{
  const mesh=o as T.Mesh
  if(!mesh.isMesh||o.parent?.userData.wheel||o.parent?.parent?.userData.wheel||o.userData.fx)return
  const toCar=inverse.clone().multiply(mesh.matrixWorld),back=toCar.clone().invert()
  const pos=mesh.geometry.getAttribute('position')
  // Remember the undamaged shape so repeated hits can't crumple the car without limit.
  const original:Float32Array=mesh.geometry.userData.original??=Float32Array.from(pos.array)
  const first=new T.Vector3()
  let moved=false
  for(let i=0;i<pos.count;i++){
   v.fromBufferAttribute(pos,i).applyMatrix4(toCar)
   const d=v.distanceTo(at)
   if(d>1.15)continue
   v.addScaledVector(inward,push*(1-d/1.15)*(.5+jitter(v.x,v.y,v.z)))
   v.applyMatrix4(back)
   first.fromArray(original,i*3);v.sub(first).clampLength(0,.3).add(first)
   pos.setXYZ(i,v.x,v.y,v.z);moved=true
  }
  if(moved){pos.needsUpdate=true;mesh.geometry.computeVertexNormals()}
 })
}
