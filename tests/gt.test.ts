import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js'
import {Mesh,MeshStandardMaterial} from 'three'
import {sportsCar} from '../src/game/rendering/sportsCar'
import {RunningGear} from '../src/game/simulation/gt'
import {Drive,dt} from '../src/game/simulation/drive'

test('inner wheel steers farther and covers less distance, rear wheels lock independently',()=>{
 const gear=new RunningGear()
 const state={v:10,x:0,z:0,yaw:0,spin:0,steer:1,wheelspin:0,slide:1}
 gear.update(dt,state,true,false)
 const [left,right,rear]=gear.wheels
 assert.ok(Math.abs(left.steering)<Math.abs(right.steering))
 assert.ok(Math.abs(left.angle)>Math.abs(right.angle))
 assert.equal(rear.angle,0)
 assert.equal(rear.steering,0)
 const angle=right.steering
 gear.update(dt,{...state,v:33},true,false)
 assert.ok(Math.abs(right.steering)<Math.abs(angle))
 assert.ok(gear.gear>1&&gear.shift>0)
 assert.notEqual(left.lift,right.lift)
})

test('Vela GLB has two working levels, independent lamps, wipers and a reusable undamaged source',async()=>{
 const bytes=readFileSync('public/cars/vela-gt.glb')
 const {scene}=await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'')
 const gt=sportsCar(scene,'#ffffff'),sim=new Drive(0,0,2,null)
 const detail=gt.car.getObjectByName('Detail')!,low=gt.car.getObjectByName('Distance')!
 const triangles=(o:typeof detail)=>{
  let count=0
  o.traverse(m=>{if(m instanceof Mesh)count+=m.geometry.index!.count/3})
  return count
 }
 assert.ok(triangles(detail)>100000&&triangles(low)<triangles(detail)*.4)
 const lamp=(n:string)=>(detail.getObjectByName(n) as Mesh).material as MeshStandardMaterial
 sim.gear.braking=true
 gt.update(sim,.1,.2,-1,2,6)
 assert.ok(detail.visible&&!low.visible)
 assert.ok(lamp('Brake').emissiveIntensity>1)
 assert.ok(lamp('Left').emissiveIntensity>0&&!lamp('Right').emissiveIntensity)
 assert.ok(detail.getObjectByName('Wiper')!.quaternion.w<1)
 assert.notEqual((detail.getObjectByName('Paint') as Mesh).geometry,(scene.getObjectByName('Paint') as Mesh).geometry)
 sim.gear.braking=false
 sim.gear.gear=-1
 gt.update(sim,.1,.3,1,2,18)
 assert.ok(!detail.visible&&low.visible)
 assert.ok(lamp('Reverse').emissiveIntensity>0&&lamp('Brake').emissiveIntensity<1)
 gt.dispose()
})

test('steering follows speed, collision spin reaches the wheels, recovery resets the gearbox',()=>{
 const sim=new Drive(0,0,0,null)
 sim.v=24;sim.vz=-24;sim.yaw=0
 sim.step(new Set(['KeyW','KeyD']))
 assert.ok(sim.yawRate>0&&sim.gear.gear>1)
 const [left,right]=sim.gear.wheels
 assert.ok(Math.abs(left.angle)>Math.abs(right.angle))
 sim.spin=1
 sim.step(new Set())
 assert.ok(sim.yawRate>.8)
 sim.recover()
 assert.equal(sim.yawRate,0)
 assert.equal(sim.gear.gear,1)
 assert.equal(sim.gear.shift,0)
 assert.equal(sim.gear.rpm,850)
 assert.ok(sim.gear.wheels.every(w=>w.steering===0))
})

test('all sports trims use the animated cabin and both wheel sets without modifying the source',async()=>{
 const bytes=readFileSync('public/cars/vela-gt.glb')
 const {scene}=await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'')
 const original=scene.getObjectByName('Steering')!.rotation.clone()
 for(const model of [0,1,2,3]){
  const gt=sportsCar(scene,'#8899ff',model)
  const sim=new Drive(0,model,1,null)
  sim.steer=.5
  gt.update(sim,.1,.1,0,2,1,true)
  let wheels=0,steering=0,displays=0
  gt.car.traverse(obj=>{
   if(obj.userData.name==='Upright')wheels++
   if(obj.userData.name==='Steering'){steering++;assert.ok(obj.rotation.z<0)}
   if(obj.userData.name==='Instrument')displays++
  })
  assert.equal(wheels,8)
  assert.equal(steering,2)
  assert.equal(displays,2)
  assert.equal(gt.car.getObjectByName('Script')!.visible,model===0)
  gt.dispose()
 }
 assert.ok(scene.getObjectByName('Steering')!.rotation.equals(original))
})

test('left and right reach triple the original steady turn rate and release promptly',()=>{
 for(const [key,sign] of [['KeyA',-1],['ArrowLeft',-1],['KeyD',1],['ArrowRight',1]] as const){
  const sim=new Drive(0,0,0,null)
  Object.assign(sim,{x:-155,z:60,yaw:0,v:20,vz:-20})
  const held=new Set([key])
  for(let i=0;i<15;i++)sim.step(held)
  const angle=sign*sim.yaw*180/Math.PI
  assert.ok(angle>20&&angle<28,key+' 250ms turn '+angle)
  assert.ok(sign*(sim.x+155)>0)
  const originalLimit=14.7/sim.v
  assert.ok(Math.abs(sign*sim.yawRate/originalLimit-3)<.15)
  for(let i=0;i<10;i++)sim.step(new Set())
  assert.ok(Math.abs(sim.yawRate)<.04)
 }
})
test('steering at rest cannot pivot the car and reversing inverts the turn',()=>{
 const sim=new Drive(0,0,0,null)
 const heading=sim.yaw
 for(let i=0;i<20;i++)sim.step(new Set(['KeyA']))
 assert.equal(sim.yaw,heading)
 for(let i=0;i<25;i++)sim.step(new Set(['KeyS','KeyA']))
 assert.ok(sim.yaw>heading)
})
