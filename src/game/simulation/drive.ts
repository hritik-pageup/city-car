import {cars,loops,nearest,pose,width} from '../world/roads'
import {Trial} from '../events/trial'
import {REAL,RADIUS,collide,nearestRoad} from '../world/realmap'
export const dt=1/60
export class Drive{
 x=0;z=0;yaw=0;v=0;vx=0;vz=0;steer=0;slide=0;slip=0;impact=0;pitch=0;trial:Trial
 constructor(public route:number,public model:number,public wet:boolean){
 if(route===REAL){const r=nearestRoad({x:0,z:0});Object.assign(this,{x:r.x,z:r.z,yaw:r.yaw})}
 else Object.assign(this,pose(loops[route],0))
 this.trial=new Trial(route)
 }
 recover(){
 const p=this.route===REAL?nearestRoad(this):nearest(this)
 Object.assign(this,{x:p.x,z:p.z,yaw:p.yaw,v:0,vx:0,vz:0,steer:0,slide:0,slip:0,impact:0})
 this.trial.pending=0
 }
 step(keys:Set<string>){
 const before={x:this.x,z:this.z}
 const tune=cars[this.model],gas=keys.has('KeyW')||keys.has('ArrowUp'),brake=keys.has('KeyS')||keys.has('ArrowDown')
 const turn=Number(keys.has('KeyD')||keys.has('ArrowRight'))-Number(keys.has('KeyA')||keys.has('ArrowLeft'))
 this.impact=Math.max(0,this.impact-dt)
 for(let i=0;i<2;i++){
 const h=dt/2
 this.steer+=(turn-this.steer)*h*10
 this.slide+=(Number(keys.has('Space'))-this.slide)*h*5
 const speed=Math.abs(this.v)
 this.yaw+=this.steer*tune.turn*(1+this.slide*.52)*Math.min(1,speed/6)*Math.sign(this.v)*2.1/(1+speed*.044)*h
 const s=Math.sin(this.yaw),c=Math.cos(this.yaw)
 let forward=this.vx*s-this.vz*c,lateral=this.vx*c+this.vz*s
 const accel=brake?(forward>0?-21:-6):gas?(forward<0?19:tune.power):0
 this.pitch+=(accel*.002-this.pitch)*h*6
 forward=Math.max(-10,forward+accel*h)
 forward-=Math.sign(forward)*Math.min(Math.abs(forward),h*(1.5+.0048*speed*speed+this.slide*13))
 lateral*=Math.exp(-h*(this.wet?8:11)*tune.grip*(1-this.slide*.91))
 this.vx=s*forward+c*lateral;this.vz=-c*forward+s*lateral;this.v=forward
 this.x+=this.vx*h;this.z+=this.vz*h
 this.slip=Math.atan2(Math.abs(lateral),Math.abs(forward)+.01)*180/Math.PI
 }
 if(this.route===REAL){
 // Free roam: no road clamp. Buildings are solid, and the loaded area has a soft edge.
 const hit=collide(this,1.5)
 if(hit){
 this.x=hit.x;this.z=hit.z
 const dot=this.vx*hit.nx+this.vz*hit.nz
 if(dot<0){this.vx-=1.5*dot*hit.nx;this.vz-=1.5*dot*hit.nz;this.v*=.8;this.impact=.65}
 }
 const r=Math.hypot(this.x,this.z)
 if(r>RADIUS-25){this.x*=(RADIUS-25)/r;this.z*=(RADIUS-25)/r;this.vx*=.5;this.vz*=.5;this.impact=.65}
 this.trial.drift(this.v*3.6,this.slip,this.impact>0,dt)
 return
 }
 const p=nearest(this)
 if(p.d>width-1){
 const nx=(this.x-p.x)/p.d,nz=(this.z-p.z)/p.d
 this.x=p.x+nx*(width-1.1);this.z=p.z+nz*(width-1.1)
 const dot=this.vx*nx+this.vz*nz
 this.vx-=1.3*dot*nx;this.vz-=1.3*dot*nz
 this.impact=.65
 }
 this.trial.drift(this.v*3.6,this.slip,this.impact>0,dt)
 this.trial.cross(before,this,dt)
 }
}
export class Clock{
 left=0
 run(delta:number,step:()=>void){
 this.left+=Math.min(.15,delta)
 while(this.left+1e-10>=dt){step();this.left-=dt}
 return this.left/dt
 }
}