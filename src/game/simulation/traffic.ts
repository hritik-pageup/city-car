import {loops,pose,type Point} from '../world/roads'
import {REAL,getMap} from '../world/realmap'
import type {Drive} from './drive'
export type Body={kind:'car'|'cone'|'barrel',x:number,z:number,y:number,yaw:number,vx:number,vz:number,spin:number,tip:number,mass:number,stun:number,wait:number,passing:number,swerve:number,line:Point[],s:number,dir:number,speed:number,lane:number,color:string}
const colors=['#c9302c','#2457a6','#e8e4da','#1f6f4a','#f2b705','#4b4f58']
function body(kind:Body['kind'],x:number,z:number,extra:Partial<Body>={}):Body{
 return {kind,x,z,y:0,yaw:0,vx:0,vz:0,spin:0,tip:0,mass:kind==='car'?1200:kind==='cone'?5:30,stun:0,wait:0,passing:0,swerve:0,line:[],s:0,dir:1,speed:0,lane:0,color:'#ff6a1a',...extra}
}
/** Other road users and loose objects the player can hit. */
export function spawn(route:number,start:Point){
 const out:Body[]=[]
 const lines:{line:Point[],at:number}[]=[]
 if(route===REAL){
  const roads=getMap()!.roads.filter(r=>r.drive&&r.pts.length>1)
   .map(r=>({pts:r.pts,d:Math.min(...r.pts.map(p=>Math.hypot(p.x-start.x,p.z-start.z)))}))
   .filter(r=>r.d<250).sort((a,b)=>a.d-b.d)
  for(const r of roads){
   // Resample to even 5 m steps, the spacing the path follower expects.
   const line=[r.pts[0]]
   for(let i=1;i<r.pts.length;i++){
    const a=r.pts[i-1],b=r.pts[i],n=Math.max(1,Math.round(Math.hypot(b.x-a.x,b.z-a.z)/5))
    for(let k=1;k<=n;k++)line.push({x:a.x+(b.x-a.x)*k/n,z:a.z+(b.z-a.z)*k/n})
   }
   if(line.length>16)lines.push({line,at:(line.length-1)*.6})
   if(lines.length===6)break
  }
 }else{
  const line=loops[route]
  for(const f of [.12,.27,.43,.58,.73,.88])lines.push({line,at:(line.length-1)*f})
  // Cones and barrels along the kerbs.
  for(const f of [.07,.2,.36,.5,.66,.82])for(let k=0;k<4;k++){
   const p=pose(line,(line.length-1)*f+k*.7),side=f*100%2<1?1:-1,off=side*(8+k*.5)
   out.push(body(k===3?'barrel':'cone',p.x+off*Math.cos(p.yaw),p.z+off*Math.sin(p.yaw)))
  }
 }
 lines.forEach(({line,at},i)=>{
  const b=body('car',0,0,{line,s:at,speed:7+i%3*2,lane:route===REAL?-1.8:-4.5,color:colors[i%colors.length]})
  const p=aim(b);b.x=p.x;b.z=p.z;b.yaw=p.yaw
  if(Math.hypot(b.x-start.x,b.z-start.z)>25)out.push(b)
 })
 return out
}
/** Lane position at the body's progress. India drives on the left. */
function aim(b:Body){
 const n=b.line.length-1,closed=Math.hypot(b.line[0].x-b.line[n].x,b.line[0].z-b.line[n].z)<6
 const p=pose(b.line,closed?b.s:Math.max(0,Math.min(n-.001,b.s)))
 const yaw=b.dir>0?p.yaw:p.yaw+Math.PI
 const off=b.lane+b.swerve
 return {x:p.x+off*Math.cos(yaw),z:p.z+off*Math.sin(yaw),yaw,closed}
}
/** Picks up the path from wherever a knock left the car, so it never slides back to where it was. */
function rejoin(b:Body){
 let best=Infinity
 for(let i=0;i<b.line.length-1;i++){
  const p=b.line[i],q=b.line[i+1],dx=q.x-p.x,dz=q.z-p.z
  const t=Math.max(0,Math.min(1,((b.x-p.x)*dx+(b.z-p.z)*dz)/(dx*dx+dz*dz||1)))
  const d=(b.x-p.x-dx*t)**2+(b.z-p.z-dz*t)**2
  if(d<best){best=d;b.s=i+t}
 }
}
const turn=(a:number)=>Math.atan2(Math.sin(a),Math.cos(a))
type Mover={x:number,z:number,yaw:number,vx:number,vz:number,spin:number,mass:number}
function circles(o:Mover,kind:string){
 if(kind!=='car'&&kind!=='player')return [{x:o.x,z:o.z,r:kind==='cone'?.35:.5}]
 const small=o.mass<700,half=small?.8:1.25,r=small?.75:1
 const x=Math.sin(o.yaw)*half,z=-Math.cos(o.yaw)*half
 return [{x:o.x+x,z:o.z+z,r},{x:o.x-x,z:o.z-z,r}]
}
/** Impulse collision between two bodies. Returns the closing speed, or 0 if they are apart. */
export function collidePair(a:Mover,akind:string,b:Mover,bkind:string){
 if(Math.abs(a.x-b.x)>6||Math.abs(a.z-b.z)>6)return 0
 let best={over:0,nx:0,nz:0,px:0,pz:0}
 for(const p of circles(a,akind))for(const q of circles(b,bkind)){
  const dx=p.x-q.x,dz=p.z-q.z,d=Math.hypot(dx,dz)||.001,over=p.r+q.r-d
  if(over>best.over)best={over,nx:dx/d,nz:dz/d,px:q.x+dx/d*q.r,pz:q.z+dz/d*q.r}
 }
 const {over,nx,nz,px,pz}=best
 if(!over)return 0
 const total=a.mass+b.mass
 a.x+=nx*over*b.mass/total;a.z+=nz*over*b.mass/total
 b.x-=nx*over*a.mass/total;b.z-=nz*over*a.mass/total
 const vn=(a.vx-b.vx)*nx+(a.vz-b.vz)*nz
 if(vn>=0)return 0
 const j=-1.25*vn/(1/a.mass+1/b.mass)
 a.vx+=j/a.mass*nx;a.vz+=j/a.mass*nz
 b.vx-=j/b.mass*nx;b.vz-=j/b.mass*nz
 const spin=(o:Mover,sign:number)=>Math.max(-3,Math.min(3,o.spin+sign*((px-o.x)*nz-(pz-o.z)*nx)*j/o.mass*.25))
 a.spin=spin(a,1);b.spin=spin(b,-1)
 return -vn
}
export function stepTraffic(bodies:Body[],sim:Drive,dt:number){
 // Everything waits for GO and freezes at the flag.
 if(!sim.race.live)return
 const player={x:sim.x,z:sim.z,yaw:sim.yaw,vx:sim.vx,vz:sim.vz,spin:sim.spin,mass:sim.mass}
 for(const b of bodies){
  if(b.kind==='car'&&b.stun<=0){
   // Brake for the player or a car directly ahead.
   const fx=Math.sin(b.yaw),fz=-Math.cos(b.yaw)
   const obstacle=[player,...bodies].find(o=>{
    if(o===b||('kind' in o&&o.kind!=='car'))return false
    const dx=o.x-b.x,dz=o.z-b.z,ahead=dx*fx+dz*fz
    return ahead>0&&ahead<11&&Math.abs(dx*-fz+dz*fx)<2.4
   })
   // Stuck behind something: back off, then pull out and go round it.
   b.wait=obstacle?b.wait+dt:0
   if(b.wait>2&&b.passing<=0){
    const side=(obstacle!.x-b.x)*-fz+(obstacle!.z-b.z)*fx
    b.passing=6;b.swerve=side>0?-4:4;b.wait=0
   }
   b.passing=Math.max(0,b.passing-dt)
   if(!b.passing)b.swerve=0
   const reversing=b.passing>4.8,blocked=!!obstacle&&!b.passing
   const speed=reversing?-3:blocked?0:b.speed
   b.s+=b.dir*speed*dt/5
   let p=aim(b)
   if(!p.closed&&(b.s<0||b.s>b.line.length-1)){b.dir*=-1;b.s=Math.max(0,Math.min(b.line.length-1,b.s));p=aim(b)}
   const k=Math.min(1,dt*4)
   const ex=p.x-b.x,ez=p.z-b.z,pull=blocked||reversing?0:Math.min(1.5,3/(Math.hypot(ex,ez)||1))
   const wantX=Math.sin(p.yaw)*speed+ex*pull,wantZ=-Math.cos(p.yaw)*speed+ez*pull
   b.vx+=(wantX-b.vx)*k;b.vz+=(wantZ-b.vz)*k
   b.yaw+=turn(p.yaw-b.yaw)*k;b.spin=0
  }else{
   b.stun=Math.max(0,b.stun-dt)
   if(!b.stun&&b.kind==='car')rejoin(b)
   const slow=Math.exp(-dt*(b.kind==='car'?1.6:2.2))
   b.vx*=slow;b.vz*=slow;b.spin*=slow;b.yaw+=b.spin*dt
   if(b.kind!=='car'){
    if(Math.hypot(b.vx,b.vz)>2)b.tip=Math.min(Math.PI/2,b.tip+dt*7)
    else if(b.tip>.6)b.tip=Math.min(Math.PI/2,b.tip+dt*5)
   }
  }
  b.x+=b.vx*dt;b.z+=b.vz*dt
 }
 for(let i=0;i<bodies.length;i++){
  const b=bodies[i]
  for(let j=i+1;j<bodies.length;j++){
   const o=bodies[j]
   if(collidePair(b,b.kind,o,o.kind)>2){b.stun=o.stun=1.5}
  }
  const closing=collidePair(player,'player',b,b.kind)
  if(!closing)continue
  // Any contact lets the body roll freely; otherwise a pushed car would brake like a wall.
  b.stun=Math.max(b.stun,closing>1.5?(b.kind==='car'?2:1):.4)
  // The heavier the other body, the harder the player feels it.
  sim.knock(closing*2*b.mass/(b.mass+sim.mass),(player.x+b.x)/2,(player.z+b.z)/2)
 }
 sim.x=player.x;sim.z=player.z;sim.vx=player.vx;sim.vz=player.vz;sim.spin=player.spin
}
