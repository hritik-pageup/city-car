import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Drive,dt} from '../src/game/simulation/drive'
import {spawn,stepTraffic} from '../src/game/simulation/traffic'
import {COUNTDOWN,roadCourse} from '../src/game/events/race'
import {cars,loops,pose,nearest} from '../src/game/world/roads'

const press=(...k:string[])=>new Set(k)
const run=(d:Drive,keys:Set<string>,seconds:number)=>{for(let i=0;i<Math.round(seconds/dt);i++)d.step(keys)}
/** Follows the racing line, slowing for bends. */
function pilot(d:Drive){
 const path=d.race.course!.path,n=path.length-1,speed=Math.abs(d.v)
 const aim=pose(path,d.progress+2+Math.floor(speed/7))
 const want=Math.atan2(aim.x-d.x,-(aim.z-d.z)),error=Math.atan2(Math.sin(want-d.yaw),Math.cos(want-d.yaw))
 const far=pose(path,Math.min(d.progress+4+Math.floor(speed/3),path===loops[d.route]?1e9:n-1))
 const bend=Math.abs(Math.atan2(Math.sin(far.yaw-d.yaw),Math.cos(far.yaw-d.yaw)))
 const keys=new Set<string>()
 if(bend>.6&&speed>14)keys.add('KeyS');else keys.add('KeyW')
 if(error>.05)keys.add('KeyD');if(error<-.05)keys.add('KeyA')
 return keys
}
function lap(route:number,model:number,weather:number){
 const d=new Drive(route,model,weather)
 while(!d.race.over)d.step(d.race.live?pilot(d):press())
 return d
}

test('the car cannot move until the countdown reaches GO',()=>{
 const d=new Drive(0,0,0),start={x:d.x,z:d.z,yaw:d.yaw}
 run(d,press('KeyW','KeyD'),COUNTDOWN-.1)
 assert.equal(d.race.phase,'countdown')
 assert.deepEqual({x:d.x,z:d.z,yaw:d.yaw},start)
 assert.equal(d.race.elapsed,0)
 run(d,press('KeyW'),1)
 assert.equal(d.race.phase,'racing')
 assert.ok(d.v>3)
})
test('running out of time loses, stops the car and ignores the controls',()=>{
 const d=new Drive(0,0,0)
 run(d,press(),COUNTDOWN)
 run(d,press(),d.race.course!.limit-2)
 run(d,press('KeyW'),3)
 assert.equal(d.race.phase,'lost')
 assert.equal(d.race.left,0)
 const at={x:d.x,z:d.z}
 run(d,press('KeyW'),2);d.recover()
 assert.deepEqual({x:d.x,z:d.z,v:d.v,vx:d.vx,vz:d.vz},{...at,v:0,vx:0,vz:0})
})
test('every district and car can finish inside the time limit, in any weather',()=>{
 for(let route=0;route<loops.length;route++)for(let model=0;model<cars.length;model++)for(let weather=0;weather<3;weather++){
  const d=lap(route,model,weather),r=d.race,name=[route,model,weather].join()
  assert.equal(r.phase,'won',name+' reached '+r.next+' gates')
  assert.equal(r.next,4,name)
  assert.ok(r.elapsed>r.course!.limit*.4 && r.elapsed<r.course!.limit*.92,name+' limit out of range: '+r.elapsed.toFixed(0)+'/'+r.course!.limit)
  assert.equal(d.v,0)
 }
})
test('the finish does not count before the checkpoints',()=>{
 const d=new Drive(0,0,0)
 run(d,press(),COUNTDOWN)
 // The start/finish arch is just ahead of the grid.
 run(d,press('KeyW'),4)
 assert.equal(d.race.phase,'racing')
 assert.equal(d.race.next,0)
 assert.equal(d.race.missed,false)
})
test('the car stays on the circuit however it is steered',()=>{
 for(const keys of [press('KeyW'),press('KeyW','KeyD'),press('KeyW','KeyA','Space')]){
  const d=new Drive(1,0,2)
  for(let i=0;i<40/dt;i++){d.step(keys);assert.ok(nearest(d,1).d<13,'left the circuit at '+d.x.toFixed(0)+','+d.z.toFixed(0))}
 }
})
test('traffic is held until GO',()=>{
 const d=new Drive(0,0,0),bodies=spawn(0,d),before=JSON.stringify(bodies.map(b=>[b.x,b.z]))
 for(let i=0;i<(COUNTDOWN-.1)/dt;i++){d.step(press());stepTraffic(bodies,d,dt)}
 assert.equal(JSON.stringify(bodies.map(b=>[b.x,b.z])),before)
})
test('a planned road route gets ordered checkpoints and a finish',()=>{
 const course=roadCourse([{x:0,z:0},{x:0,z:-300},{x:200,z:-300}],0,0)!
 assert.equal(course.checkpoints.length,4)
 assert.ok(Math.hypot(course.checkpoints[3].x-200,course.checkpoints[3].z+300)<1)
 assert.ok(course.limit>15&&course.limit<90)
 assert.equal(roadCourse([{x:0,z:0},{x:0,z:-20}],0,0),null)
})
