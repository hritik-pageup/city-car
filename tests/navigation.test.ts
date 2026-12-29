import {test} from 'node:test'
import assert from 'node:assert/strict'
import {installMap,route,roadAhead,getMap,type RealMap} from '../src/game/world/realmap'
import {Navigator,findTurns} from '../src/game/simulation/navigation'
import {cityCourse,resample,roadCourse,length} from '../src/game/events/race'
import {loops,pose,type Point} from '../src/game/world/roads'

const car=(p:{x:number,z:number,yaw:number},speed=10)=>({x:p.x,z:p.z,yaw:p.yaw,vx:Math.sin(p.yaw)*speed,vz:-Math.cos(p.yaw)*speed})
const kinds=(pts:number[][])=>findTurns(resample(pts.map(([x,z])=>({x,z})))).map(t=>t.kind)

test('turns are classified as left, right and U-turn',()=>{
 assert.deepEqual(kinds([[0,0],[0,-200]]),[])
 assert.deepEqual(kinds([[0,0],[0,-100],[100,-100]]),['right'])
 assert.deepEqual(kinds([[0,0],[0,-100],[-100,-100]]),['left'])
 assert.deepEqual(kinds([[0,0],[0,-100],[8,-100],[8,0]]),['uturn'])
})
test('distances shrink around a whole lap, ending at the finish',()=>{
 for(let route=0;route<loops.length;route++){
  const course=cityCourse(route,0,0),nav=new Navigator(course),loop=loops[route],n=loop.length-1
  assert.ok(nav.toFinish>length(loop),'the finish is a full lap away')
  assert.ok(nav.turns.length>=3,'bends are announced')
  let next=0,last=nav.toFinish
  for(let i=0;i<=n+15;i+=.5){
   const p=pose(loop,i);nav.update(car(p),next,.1)
   assert.ok(nav.toFinish<=last+1e-6,'progress went backwards at '+i);last=nav.toFinish
   assert.ok(nav.off<1&&!nav.wrong)
   if(next<3&&nav.toCheckpoint(next)<1)next++
  }
  assert.equal(next,3)
  assert.ok(nav.toFinish<3,String(nav.toFinish))
 }
})
test('driving against the route raises a wrong-way warning, which then clears',()=>{
 const nav=new Navigator(cityCourse(0,0,0)),loop=loops[0]
 nav.update(car(pose(loop,0)),0,.1)
 const p=pose(loop,6),back={...car(p),yaw:p.yaw+Math.PI,vx:-Math.sin(p.yaw)*10,vz:Math.cos(p.yaw)*10}
 nav.update(back,0,.3);assert.equal(nav.wrong,false,'not on a momentary wobble')
 nav.update(back,0,.5);assert.equal(nav.wrong,true)
 assert.equal(nav.instruction(back).kind,'uturn')
 nav.update(car(p),0,.1);assert.equal(nav.wrong,false)
})
test('leaving the route plans a new one along the roads to the next checkpoint',()=>{
 const course=roadCourse([{x:0,z:0},{x:0,z:-400},{x:300,z:-400}],0,0)!
 // Stand-in road network: go via the cross street at x=60.
 const asked:Point[][]=[]
 const nav=new Navigator(course,(from,to)=>{asked.push([from,to]);return [from,{x:0,z:from.z},to]})
 nav.update({x:0,z:-20,yaw:0,vx:0,vz:-10},0,.1)
 const astray={x:60,z:-60,yaw:Math.PI/2,vx:10,vz:0}
 for(let i=0;i<10;i++)nav.update(astray,0,.1)
 assert.equal(nav.reroutes,1)
 assert.equal(asked[0][1],course.checkpoints[0])
 assert.ok(nav.off<1,'the new route starts at the car')
 assert.ok(Math.abs(nav.line.at(-1)!.x-300)<1,'and still ends at the finish')
 assert.ok(nav.toCheckpoint(0)>0&&nav.toCheckpoint(0)<nav.toFinish)
 assert.ok(nav.completed.flat().length>2,'the driven stretch is kept')
})

test('reversing past the grid keeps matching the circuit and adds return distance',()=>{
 const nav=new Navigator(cityCourse(1,0,0)),start=nav.toFinish
 for(let i=1;i<=30;i++)nav.update(car(pose(loops[1],-i),-10),0,.1)
 assert.ok(nav.wrong&&nav.off<.01)
 assert.ok(Math.abs(nav.toFinish-start-150)<1)
 nav.update(car(pose(loops[1],-29)),0,.1)
 assert.equal(nav.wrong,false)
})

test('turn and finish distances follow the road through a corner',()=>{
 const nav=new Navigator(roadCourse([{x:0,z:0},{x:0,z:-100},{x:100,z:-100}],0,0)!)
 nav.update(car({x:0,z:-30,yaw:0}),0,.1)
 assert.deepEqual(nav.instruction({yaw:0}),{kind:'right',distance:70})
 assert.equal(nav.toCheckpoint(0),20)
 assert.equal(nav.toFinish,170)
})

function streetMap():RealMap{
 const start={x:-80,z:0},dest={x:80,z:0}
 const road=(pts:Point[],drive=true)=>({pts,width:6,rank:1,drive})
 return {start,dest,name:'Test',lat:0,lng:0,radius:150,destName:'Finish',areas:[],
  roads:[road([start,dest]),road([start,{x:-80,z:15},{x:80,z:15},dest],false),
   road([start,{x:-80,z:-60},{x:80,z:-60},dest])],
  buildings:[{h:20,pts:[{x:-2,z:-8},{x:2,z:-8},{x:2,z:8},{x:-2,z:8}]}]}
}

test('routing avoids a blocked road and a footpath and rejects unreachable destinations',()=>{
 const map=streetMap()
 installMap(map)
 assert.ok(map.path!.some(p=>p.z===-60))
 assert.ok(map.path!.every(p=>p.z<=0))
 const blocked=streetMap()
 blocked.radius=105
 assert.throws(()=>installMap(blocked),/No clear road/)
 assert.equal(getMap(),map)
 assert.deepEqual(route(map.start,map.dest!),map.path)
})

test('a missed turn reroutes through connected streets, keeping the next gate and finish',()=>{
 const map=streetMap()
 installMap(map)
 const course=roadCourse(map.path!,0,0)!
 const nav=new Navigator(course,route)
 nav.update(car({x:-40,z:0,yaw:Math.PI/2}),0,.7)
 assert.equal(nav.reroutes,1)
 assert.ok(nav.line.some(p=>p.x===-80&&p.z===0))
 assert.ok(nav.toCheckpoint(0)>100)
 assert.deepEqual(nav.line.at(-1),map.dest)
 assert.equal(nav.instruction({yaw:Math.PI/2}).kind,'uturn')
})

test('a failed reroute preserves the course and retries on reconnection',()=>{
 const course=roadCourse([{x:0,z:0},{x:0,z:-400}],0,0)!
 const nav=new Navigator(course,()=>null)
 nav.update(car({x:30,z:-20,yaw:0}),0,.7)
 assert.equal(nav.unavailable,true)
 assert.equal(nav.line,course.path)
 nav.update(car({x:0,z:-25,yaw:0}),0,.1)
 assert.equal(nav.unavailable,false)
})

test('free drive preview follows heading at a crossing and stops at a dead end',()=>{
 const map=streetMap()
 map.dest=null;map.buildings=[]
 map.roads=[{drive:true,width:8,rank:1,pts:[{x:0,z:70},{x:0,z:0},{x:0,z:-65}]},
  {drive:true,width:8,rank:1,pts:[{x:-70,z:0},{x:0,z:0},{x:70,z:0}]}]
 installMap(map)
 assert.deepEqual(roadAhead({x:0,z:0,yaw:0},40).at(-1),{x:0,z:-40})
 assert.deepEqual(roadAhead({x:0,z:0,yaw:Math.PI/2},40).at(-1),{x:40,z:0})
 assert.equal(roadAhead({x:0,z:0,yaw:Math.PI}).at(-1)!.z,70)
 assert.ok(roadAhead({x:0,z:-65,yaw:0}).length<2)
})
test('free drive arrows cannot continue through a building',()=>{
 const map=streetMap()
 map.dest=null
 installMap(map)
 const ahead=roadAhead({x:-44,z:0,yaw:Math.PI/2})
 assert.ok(ahead.length>1)
 assert.ok(ahead.every(p=>p.x< -2))
})
