import {cars,gates,loops,pose,type Point} from '../world/roads'

/** radius: the gate counts from any direction within this distance, instead of as a line crossed forwards. */
export type Gate={x:number,z:number,yaw:number,radius?:number}
/** A race: the racing line, the gates to pass in order (the last one is the finish) and the time allowed. */
export type Course={path:Point[],checkpoints:Gate[],limit:number}
export type Phase='countdown'|'racing'|'won'|'lost'|'free'
export const COUNTDOWN=3
/** Half-width of a gate: wider than the drivable road, so it can't be driven around. */
const REACH=14

/** Nearest point on the line, searching only near segment `from` so progress can't jump across to another part of the route. */
export function locate(path:Point[],p:Point,from:number,span=8){
 const n=path.length-1,closed=Math.hypot(path[0].x-path[n].x,path[0].z-path[n].z)<1
 let best={x:path[0].x,z:path[0].z,d:Infinity,index:from,yaw:0}
 for(let k=from-span;k<=from+span;k++){
  if(!closed&&(k<0||k>=n))continue
  const i=((k%n)+n)%n,a=path[i],b=path[i+1],dx=b.x-a.x,dz=b.z-a.z
  const t=Math.max(0,Math.min(1,((p.x-a.x)*dx+(p.z-a.z)*dz)/(dx*dx+dz*dz||1)))
  const x=a.x+t*dx,z=a.z+t*dz,d=Math.hypot(p.x-x,p.z-z)
  if(d<best.d)best={x,z,d,index:i,yaw:Math.atan2(dx,-dz)}
 }
 return best
}
export function length(path:Point[]){
 let total=0
 for(let i=1;i<path.length;i++)total+=Math.hypot(path[i].x-path[i-1].x,path[i].z-path[i-1].z)
 return total
}
/** The same line with points at most 5 m apart, so gates and distances can be placed precisely. */
export function resample(path:Point[]){
 const line=[path[0]]
 for(let i=1;i<path.length;i++){
  const a=path[i-1],b=path[i],d=Math.hypot(b.x-a.x,b.z-a.z)
  if(d<.01)continue
  const n=Math.ceil(d/5)
  for(let k=1;k<=n;k++)line.push({x:a.x+(b.x-a.x)*k/n,z:a.z+(b.z-a.z)*k/n})
 }
 return line
}
/** Seconds allowed. Bends, not top speed, set the lap pace, so faster cars get only a slightly tighter limit. */
export function timeLimit(metres:number,model:number,weather:number){
 const top=Math.sqrt((cars[model].power-1.5)/.0048)
 return Math.ceil((metres/(9.5+top*.23)+10)*[1,1.06,1.12][weather])
}
/** One lap of a district loop: three checkpoints, then the start/finish arch. */
export function cityCourse(route:number,model:number,weather:number):Course{
 const [start,...rest]=gates(route),path=loops[route]
 return {path,checkpoints:[...rest,start],limit:timeLimit(length(path),model,weather)}
}
/** Point-to-point race along a planned road route. */
export function roadCourse(path:Point[],model:number,weather:number):Course|null{
 const total=length(path)
 if(path.length<2||total<80)return null
 const line=resample(path)
 // A rerouted driver may reach a gate from either side, so these are circles.
 // Keep gates on actual route vertices, at quarters of the road distance.
 let i=0,s=0
 const checkpoints=[.25,.5,.75,1].map(f=>{
  while(i<line.length-1&&(f===1||s<total*f)){
   const a=line[i],b=line[++i]
   s+=Math.hypot(b.x-a.x,b.z-a.z)
  }
  return {...pose(line,Math.min(i,line.length-1.001)),...line[i],radius:REACH}
 })
 return {path:line,checkpoints,limit:timeLimit(total,model,weather)}
}

export class Race{
 phase:Phase
 countdown=COUNTDOWN;elapsed=0;next=0;missed=false
 splits:number[]=[];topSpeed=0;distance=0;crashes=0
 score=0;pending=0;stable=0
 constructor(public course:Course|null){this.phase=course?'countdown':'free'}
 get left(){return this.course?Math.max(0,this.course.limit-this.elapsed):0}
 /** Driving controls work only here. */
 get live(){return this.phase==='racing'||this.phase==='free'}
 get over(){return this.phase==='won'||this.phase==='lost'}
 /** Advances the countdown or the race clock. */
 tick(dt:number){
  if(this.phase==='countdown'){
   this.countdown-=dt
   if(this.countdown<=1e-9){this.countdown=0;this.phase='racing'}
  }else if(this.phase==='racing'){
   this.elapsed+=dt
   if(this.elapsed>=this.course!.limit-1e-9){this.elapsed=this.course!.limit;this.phase='lost'}
  }
 }
 /** Registers movement from a to b against the gates. */
 cross(a:Point,b:Point,speed:number){
  if(this.phase!=='racing')return
  this.distance+=Math.hypot(b.x-a.x,b.z-a.z)
  this.topSpeed=Math.max(this.topSpeed,Math.abs(speed))
  const list=this.course!.checkpoints
  for(let i=this.next;i<list.length;i++){
   const g=list[i],s=Math.sin(g.yaw),c=Math.cos(g.yaw)
   const side=(p:Point)=>(p.x-g.x)*s-(p.z-g.z)*c
   const inside=(p:Point)=>Math.hypot(p.x-g.x,p.z-g.z)<=g.radius!
   if(g.radius?!inside(b)||inside(a):side(a)>=0||side(b)<0||Math.abs((b.x-g.x)*c+(b.z-g.z)*s)>REACH)continue
   // A later gate reached out of turn doesn't count. Passing the finish line early is normal on a lap.
   if(i!==this.next){if(i<list.length-1)this.missed=true;return}
   this.missed=false;this.splits.push(this.elapsed)
   if(++this.next===list.length){this.phase='won';this.score+=Math.floor(this.pending);this.pending=0}
   return
  }
 }
 drift(speed:number,angle:number,hit:boolean,dt:number){
  if(this.over)return
  if(hit||angle>85){this.pending=this.stable=0;return}
  if(speed>25&&angle>12){
   this.pending+=speed*angle*.075*dt;this.stable=0
  }else if((this.stable+=dt)>=.5){this.score+=Math.floor(this.pending);this.pending=0}
 }
}
