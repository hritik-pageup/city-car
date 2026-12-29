// Turn-by-turn guidance along a race course: progress, turns, distances, rerouting and wrong-way detection.
import {pose,type Point} from '../world/roads'
import {locate,resample,type Course} from '../events/race'
export type TurnKind='left'|'right'|'uturn'|'straight'
export type Turn={s:number,kind:TurnKind}
export type Router=(from:Point,to:Point)=>Point[]|null
type Car={x:number,z:number,vx:number,vz:number,yaw:number}
const wrap=(a:number)=>Math.atan2(Math.sin(a),Math.cos(a))
const OFF_ROUTE=10 // metres from the line that counts as a wrong turn

/** Bends sharp enough to announce, found from the change of heading along the line. */
export function findTurns(line:Point[],circuit=false){
 const h=line.slice(1).map((b,i)=>Math.atan2(b.x-line[i].x,line[i].z-b.z)),n=h.length
 const cum=distances(line),turns:Turn[]=[]
 // District bends are sweeping curves. Street corners can be just metres apart.
 const span=circuit?7:3
 const bend=(i:number)=>wrap(h[Math.min(n-1,i+span)]-h[Math.max(0,i-span)])
 for(let i=0;i<n;i++){
  if(Math.abs(bend(i))<.6)continue
  const sign=Math.sign(bend(i));let end=i
  while(end+1<n&&Math.abs(bend(end+1))>=.6&&Math.sign(bend(end+1))===sign)end++
  let total=0,sharpest=i,most=0
  for(let k=Math.max(1,i-2);k<=Math.min(n-1,end+2);k++){
   const d=wrap(h[k]-h[k-1]);total+=d
   if(Math.abs(d)>most){most=Math.abs(d);sharpest=k}
  }
  if(Math.abs(total)>=.6)turns.push({s:cum[sharpest],kind:Math.abs(total)>2.5&&cum[end]-cum[i]<65?'uturn':total>0?'right':'left'})
  i=end
 }
 return turns
}
function distances(line:Point[]){
 const out=[0]
 for(let i=1;i<line.length;i++)out.push(out[i-1]+Math.hypot(line[i].x-line[i-1].x,line[i].z-line[i-1].z))
 return out
}

export class Navigator{
 /** The route being guided, from where it was last planned to the finish. */
 line:Point[]=[]
 /** Stretches already driven on earlier versions of the route. */
 done:Point[][]=[]
 turns:Turn[]=[]
 at=0;s=0;off=0;wrong=false;reroutes=0;sinceReroute=9
 point:Point={x:0,z:0}
 private cum:number[]=[]
 private marks:number[]=[]
 private offFor=0;private backFor=0
 private lap:boolean
 private grid=0
 unavailable=false
 constructor(public course:Course,private router?:Router){
  const path=course.path,n=path.length-1,last=course.checkpoints[course.checkpoints.length-1]
  this.lap=!last.radius&&Math.hypot(path[0].x-path[n].x,path[0].z-path[n].z)<1
  let line=path
  if(this.lap){
   // Unroll the circuit: one lap from the grid, then on to the finish arch.
   const finish=path.findIndex(p=>Math.hypot(p.x-last.x,p.z-last.z)<.01)
   // Include the approach behind the grid for drivers reversing across the seam.
   this.grid=n
   line=[...path,...path.slice(1),...path.slice(1,finish+1)]
  }
  this.load(line,0)
 }
 private load(line:Point[],next:number){
  this.line=line;this.cum=distances(line);this.turns=findTurns(line,this.lap);this.at=this.grid;this.s=this.cum[this.grid];this.point=line[this.grid]
  // Distance along the line to each gate still to come.
  let from=this.grid
  this.marks=this.course.checkpoints.map((gate,i)=>{
   if(i<next)return 0
   let best=from,bd=Infinity
   for(let k=from;k<line.length;k++){
    const d=Math.hypot(line[k].x-gate.x,line[k].z-gate.z)
    if(d<bd){bd=d;best=k}
   }
   from=best
   return this.cum[best]
  })
 }
 update(car:Car,next:number,dt:number){
  let found=locate(this.line,car,this.at,12)
  // Real roads can be left and rejoined far from the last position; a circuit cannot.
  if(!this.lap&&found.d>OFF_ROUTE){
   const other=locate(this.line,car,this.at,this.line.length)
   // Never jump across an unvisited gate at a crossing or on a parallel street.
   if(this.cum[other.index]<=this.marks[next]+15)found=other
  }
  // A detour can approach a gate along the outgoing road. Once it counts,
  // match the outgoing leg even when both directions share the same geometry.
  if(!this.lap&&next>0&&this.cum[found.index]<this.marks[next-1]){
   const gate=this.cum.indexOf(this.marks[next-1])
   if(gate>0&&gate<this.line.length-1){
    const after=locate(this.line.slice(gate,gate+14),car,0,12)
    if(after.d<=found.d+.1)found={...after,index:gate+after.index}
   }
  }
  this.at=found.index;this.off=found.d;this.point={x:found.x,z:found.z}
  this.s=this.cum[found.index]+Math.hypot(found.x-this.line[found.index].x,found.z-this.line[found.index].z)
  const speed=Math.hypot(car.vx,car.vz)
  const along=car.vx*Math.sin(found.yaw)-car.vz*Math.cos(found.yaw)
  this.backFor=speed>3&&along<-.6*speed?this.backFor+dt:0
  this.wrong=this.backFor>.6
  this.sinceReroute+=dt
  if(this.off<=OFF_ROUTE&&this.s<=this.marks[next]+15)this.unavailable=false
  const overshot=next<this.marks.length&&this.s>this.marks[next]+15
  this.offFor=this.off>OFF_ROUTE||overshot?this.offFor+dt:0
  if(this.router&&this.offFor>.5&&this.sinceReroute>2&&next<this.course.checkpoints.length)this.reroute(car,next)
 }
 /** Plans from the car back to the next gate, then carries on along the original course. */
 private reroute(car:Car,next:number){
  const gate=this.course.checkpoints[next],path=this.course.path
  const to=this.router!({x:car.x,z:car.z},gate)
  this.sinceReroute=this.offFor=0
  if(!to||to.length<2){this.unavailable=true;return}
  this.unavailable=false
  let rest=0,bd=Infinity
  path.forEach((p,i)=>{const d=Math.hypot(p.x-gate.x,p.z-gate.z);if(d<bd){bd=d;rest=i}})
  const line=resample([...to,...path.slice(rest+1)])
  if(line.length<2)return
  this.done.push([...this.line.slice(0,this.at+1),this.point])
  this.load(line,next)
  this.off=0;this.backFor=0;this.wrong=false
  this.reroutes++
 }
 toCheckpoint(next:number){return next<this.marks.length?Math.max(0,this.marks[next]-this.s):0}
 get toFinish(){return Math.max(0,this.marks[this.marks.length-1]-this.s)}
 /** What to do next, and how far away it is. */
 instruction(car:{yaw:number}):{kind:TurnKind,distance:number}{
  // Facing away from the route: turn round first.
  const here=pose(this.line,Math.min(this.at,this.line.length-1.001))
  if(Math.abs(wrap(here.yaw-car.yaw))>2.4)return {kind:'uturn',distance:0}
  const turn=this.turns.find(t=>t.s>this.s-2)
  if(!turn)return {kind:'straight',distance:this.toFinish}
  const distance=Math.max(0,turn.s-this.s)
  return distance>250?{kind:'straight',distance}:{kind:turn.kind,distance}
 }
 /** The part still to drive, starting at the car. */
 get remaining(){return [this.point,...this.line.slice(this.at+1)]}
 get completed(){return [...this.done,[...this.line.slice(this.grid,this.at+1),this.point]]}
}
