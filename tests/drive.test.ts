import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Drive,dt} from '../src/game/simulation/drive'
import {collidePair,spawn,stepTraffic} from '../src/game/simulation/traffic'
import {depth} from '../src/game/world/water'
import {Race,locate} from '../src/game/events/race'
import {cars,loops,pose} from '../src/game/world/roads'

/** A car with no race, so physics can be tested without the countdown. */
const free=(route:number,model:number,weather:number)=>new Drive(route,model,weather,null)

/** Metres needed to stop from 25 m/s on an open stretch. */
function stopping(weather:number){
 const d=free(0,0,weather)
 Object.assign(d,{x:-155,z:100,yaw:0,vz:-25,v:25})
 let metres=0
 while(d.v>1){const z=d.z;d.step(new Set(['KeyS']));metres+=Math.abs(d.z-z)}
 return metres
}
test('rain lengthens braking distance, storm most of all',()=>{
 assert.ok(stopping(1)>stopping(0)*1.15)
 assert.ok(stopping(2)>stopping(1))
})
test('puddles exist only in the wet and cover part of the ground',()=>{
 let pools=0,cells=0
 for(let x=0;x<128;x+=2)for(let z=0;z<128;z+=2){
  cells++
  assert.equal(depth(x,z,0),0)
  if(depth(x,z,2)>5)pools++
 }
 assert.ok(pools>cells*.02&&pools<cells*.6,pools+'/'+cells)
})
test('hitting the barrier costs speed and damages the car',()=>{
 const d=free(0,0,0)
 Object.assign(d,{x:-150,z:60,yaw:-Math.PI/2,vx:-25,v:25})
 for(let i=0;i<1/dt;i++)d.step(new Set())
 assert.ok(d.damage>0)
 assert.ok(d.hit.id>0)
 assert.ok(Math.abs(d.vx)<15)
})
test('a collision conserves momentum and throws the lighter body forward',()=>{
 const a={x:0,z:0,yaw:0,vx:0,vz:-20,spin:0,mass:1350},b={x:0,z:-3.5,yaw:0,vx:0,vz:0,spin:0,mass:620}
 assert.ok(collidePair(a,'player',b,'car')>0)
 assert.ok(Math.abs(a.mass*a.vz+b.mass*b.vz+1350*20)<1e-6)
 assert.ok(b.vz<a.vz)
})
/** Puts the car in the path of a traffic car, `gap` metres ahead of it. */
function meet(gap:number){
 const d=free(0,0,0),bodies=spawn(0,d),t=bodies.filter(b=>b.kind==='car')[2]
 Object.assign(d,{x:t.x+Math.sin(t.yaw)*gap,z:t.z-Math.cos(t.yaw)*gap,yaw:t.yaw})
 return {d,bodies,t,ahead:()=>(t.x-d.x)*Math.sin(d.yaw)-(t.z-d.z)*Math.cos(d.yaw)}
}
test('traffic goes round a stopped player instead of waiting forever',()=>{
 const {d,bodies,t,ahead}=meet(14)
 for(let i=0;i<7/dt;i++){d.step(new Set());stepTraffic(bodies,d,dt)}
 assert.ok(ahead()>0,'still stuck behind: '+ahead().toFixed(1))
 assert.ok(Math.hypot(t.vx,t.vz)>3)
})
test('a gently pushed car rolls instead of acting like a wall',()=>{
 const {d,bodies,t}=meet(-4.4)
 Object.assign(d,{v:2,vx:Math.sin(d.yaw)*2,vz:-Math.cos(d.yaw)*2})
 t.speed=0
 const from={x:t.x,z:t.z}
 for(let i=0;i<3/dt;i++){d.step(new Set(['KeyW']));stepTraffic(bodies,d,dt)}
 assert.ok(Math.hypot(t.x-from.x,t.z-from.z)>8)
})
