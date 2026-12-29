import {RunningGear,steeringCurvature,STEERING_GAIN} from './gt'
import {cars,loops,nearest,pose,width} from '../world/roads'
import {Race,cityCourse,locate,type Course} from '../events/race'
import {REAL,getMap,collide,confine,nearestRoad} from '../world/realmap'
import {depth} from '../world/water'
export const dt=1/60
const MU=[1,.74,.64] // tyre grip: dry, rain, storm
const clamp=(v:number,a:number,b:number)=>Math.max(a,Math.min(b,v))
const smooth=(a:number,b:number,v:number)=>{const t=clamp((v-a)/(b-a),0,1);return t*t*(3-2*t)}
function forwardRate(curvature:number,speed:number,turn:number,load:number,slide:number,hydro:number){
 return speed*curvature*turn*(1+load)*(1+.52*slide)*(1-.75*hydro)
}
export class Drive{
 readonly gear=new RunningGear()
 x=0;z=0;yaw=0;v=0;vx=0;vz=0;steer=0;slide=0;slip=0;impact=0;race:Race
 /** Segment of the racing line the car is on. */
 progress=0
 private steeringRate=0
 yawRate=0;spin=0;water=0;hydro=0;wheelspin=0;ax=0;ay=0
 // Sprung body: angles/offset and their velocities.
 pitch=0;roll=0;heave=0;pitchV=0;rollV=0;heaveV=0
 damage=0
 /** Last hard contact, in car coordinates (right, forward), for dents. */
 hit={id:0,right:0,front:0,force:0}
 constructor(public route:number,public model:number,public weather:number,course?:Course|null){
  if(route===REAL){
   const r=nearestRoad(getMap()!.start)
   Object.assign(this,{x:r.x,z:r.z,yaw:r.yaw})
   // Face along the racing line.
   if(course){const s=pose(course.path,0);this.yaw=s.yaw}
  }else Object.assign(this,pose(loops[route],0))
  this.race=new Race(course!==undefined?course:route===REAL?null:cityCourse(route,model,weather))
 }
 private stop(){this.gear.reset();Object.assign(this,{steeringRate:0,yawRate:0,v:0,vx:0,vz:0,spin:0,slip:0,wheelspin:0,ax:0,ay:0,hydro:0,steer:0,slide:0})}
 get mass(){return cars[this.model].mass}
 recover(){
  if(!this.race.live)return
  // In a race, recovering never moves the car to another part of the route.
  const p=this.route===REAL?nearestRoad(this):this.race.course?locate(this.race.course.path,this,this.progress):nearest(this)
  this.stop()
  Object.assign(this,{x:p.x,z:p.z,yaw:p.yaw,impact:0})
  this.race.pending=0
 }
 /** Registers a contact at (px,pz) with a closing speed in m/s. */
 knock(speed:number,px:number,pz:number){
  if(speed>=4&&this.race.phase==='racing')this.race.crashes++
  // Light rubbing right after a hit is the same crash: don't restart the camera shake.
  if(speed<1.5||(speed<4&&this.impact>0))return
  this.impact=.65
  this.heaveV+=Math.min(1.2,speed*.07)
  if(speed<4)return
  const s=Math.sin(this.yaw),c=Math.cos(this.yaw),dx=px-this.x,dz=pz-this.z
  this.damage=Math.min(1,this.damage+Math.pow(speed-4,1.3)*.006)
  this.hit={id:this.hit.id+1,right:dx*c+dz*s,front:dx*s-dz*c,force:speed}
 }
 /** Rigid contact with something immovable; (nx,nz) points away from it. */
 private bounce(nx:number,nz:number,rx:number,rz:number){
  const vn=this.vx*nx+this.vz*nz
  if(vn>=0)return
  const closing=-vn
  this.vx-=1.3*vn*nx;this.vz-=1.3*vn*nz
  // Friction scrubs speed along the surface.
  const tx=-nz,tz=nx,vt=this.vx*tx+this.vz*tz,loss=Math.sign(vt)*Math.min(Math.abs(vt),closing*.25)
  this.vx-=loss*tx;this.vz-=loss*tz
  // An off-centre hit turns the car.
  this.spin=clamp(this.spin+(rx*nz-rz*nx)*closing*.05,-2.5,2.5)
  this.knock(closing,this.x+rx,this.z+rz)
 }
 step(keys:Set<string>){
  const race=this.race
  // The car is held on the grid during the countdown and after the flag.
  if(!race.live){race.tick(dt);this.stop();return}
  const before={x:this.x,z:this.z}
  const tune=cars[this.model],gas=keys.has('KeyW')||keys.has('ArrowUp'),brake=keys.has('KeyS')||keys.has('ArrowDown')
  const turn=Number(keys.has('KeyD')||keys.has('ArrowRight'))-Number(keys.has('KeyA')||keys.has('ArrowLeft'))
  const weather=this.weather
  this.impact=Math.max(0,this.impact-dt)
  for(let i=0;i<2;i++){
   const h=dt/2
   const speed=Math.abs(this.v)
   let s=Math.sin(this.yaw),c=Math.cos(this.yaw)
   let left=0,right=0
   if(weather)for(const w of this.gear.wheels){
    const film=depth(this.x+c*w.x-s*w.z,this.z+s*w.x+c*w.z,weather)
    if(w.x<0)left+=film*.5
    else right+=film*.5
   }
   this.water=(left+right)/2
   // Hydroplaning: the tyres ride up on deep water at speed.
   this.hydro+=(smooth(13,30,speed)*smooth(2,10,this.water)-this.hydro)*h*6
   const mu=MU[weather]-Math.min(.12,this.water*.008),hydro=this.hydro
   const releasing=turn===0||turn*this.steer<0
   this.steer+=(turn-this.steer)*h*(releasing?36:12)
   this.slide+=(Number(keys.has('Space'))-this.slide)*h*5
   // Weight moving forward under braking sharpens turn-in; squatting dulls it.
   const load=clamp(-this.ax*.006,-.1,.16)
   // A bicycle model relates the rack to yaw. Limit lateral force by
   // available traction and relax toward the requested rate over time.
   const curve=steeringCurvature(this.steer,speed)
   const desired=forwardRate(curve,this.v,tune.turn,load,this.slide,hydro)
   const limit=14.7*mu*tune.grip*(1+this.slide*.66)/Math.max(1,speed)
   const requested=clamp(desired,-limit,limit)
   const yaw=this.steeringRate
   const rate=yaw+(requested-yaw)*(1-Math.exp(-h*(releasing?50:23)))
   // Uneven water drags one side harder and pulls the car towards it.
   this.spin+=(right-left)*Math.sign(this.v)*Math.min(speed,30)*.0012*h*3
   this.spin*=Math.exp(-h*3)
   this.steeringRate=rate
   // Apply the extra steering to both heading and travel direction.
   // Keep collision spin and tyre slip independent of steering sensitivity.
   const assist=rate*(STEERING_GAIN-1)
   this.yawRate=rate+assist+this.spin
   this.yaw+=this.yawRate*h
   const tractionYaw=this.yaw-assist*h
   s=Math.sin(tractionYaw);c=Math.cos(tractionYaw)
   let forward=this.vx*s-this.vz*c,lateral=this.vx*c+this.vz*s
   s=Math.sin(this.yaw);c=Math.cos(this.yaw)
   const was=forward
   const engine=tune.power*(1-.35*this.damage)*(this.model!==4&&this.gear.shift>.08?.45:1)
   // Reserve tyre force for cornering under power.
   const reserve=this.model!==4?Math.sqrt(1-Math.min(.81,(this.ay/(20*mu))**2)):1
   const traction=16*mu*reserve*(1-.6*hydro)
   const stop=(this.model!==4?14*reserve:21)*mu*(1-.65*hydro)
   const accel=brake?(forward>0?-stop:-6):gas?(forward<0?stop*.9:Math.min(engine,traction)):0
   this.wheelspin=gas&&forward>=0?Math.max(0,engine-traction)/engine+hydro*.6:0
   forward=Math.max(-10,forward+accel*h)
   const drag=1.5+.0048*speed*speed+this.slide*13*mu+this.water*speed*.0035
   forward-=Math.sign(forward)*Math.min(Math.abs(forward),h*drag)
   // Lateral slip decays under the remaining grip budget. A high slip
   // angle must not produce unlimited lateral acceleration after a spin.
   const correction=lateral*(1-Math.exp(-h*11*Math.pow(mu,1.3)*tune.grip*(1-this.slide*.91)*(1-.85*hydro)))
   const available=15*mu*tune.grip*(1-.74*hydro)*(1-.64*this.slide)
   const lateralLimit=h*Math.sqrt(Math.max(available**2*.12,available**2-(accel*.72)**2))
   lateral-=clamp(correction,-lateralLimit,lateralLimit)
   this.vx=s*forward+c*lateral;this.vz=-c*forward+s*lateral;this.v=forward
   this.x+=this.vx*h;this.z+=this.vz*h
   this.slip=Math.atan2(Math.abs(lateral),Math.abs(forward)+.01)*180/Math.PI
   this.ax+=((forward-was)/h-this.ax)*Math.min(1,h*12)
   this.ay+=(forward*rate-this.ay)*Math.min(1,h*12)
   // Suspension: damped springs driven by the accelerations.
   const soft=this.model===4?1.6:1
   this.pitchV+=((clamp(this.ax*.0022,-.05,.035)*soft-this.pitch)*90-this.pitchV*10)*h
   this.rollV+=((clamp(this.ay*.0017,-.05,.05)*soft-this.roll)*80-this.rollV*9)*h
   this.heaveV+=(-this.heave*140-this.heaveV*9)*h
   this.pitch+=this.pitchV*h;this.roll+=this.rollV*h;this.heave+=this.heaveV*h
  }
  this.gear.update(dt,this,gas,brake)
  if(this.route===REAL){
   // Free roam: no road clamp. Buildings are solid, and the loaded area has a soft edge.
   for(const end of [1.1,-1.1]){
    const fx=Math.sin(this.yaw)*end,fz=-Math.cos(this.yaw)*end
    const hit=collide({x:this.x+fx,z:this.z+fz},1.05)
    if(!hit)continue
    this.x=hit.x-fx;this.z=hit.z-fz
    this.bounce(hit.nx,hit.nz,fx,fz)
   }
   const R=getMap()!.radius-25,r=Math.hypot(this.x,this.z)
   if(r>R){this.x*=R/r;this.z*=R/r;this.vx*=.5;this.vz*=.5;this.impact=.65}
   const edge=confine(this)
   if(edge){this.x=edge.x;this.z=edge.z;this.bounce(edge.nx,edge.nz,edge.nx*-1,edge.nz*-1)}
   if(race.course)this.progress=locate(race.course.path,this,this.progress,20).index
   this.finishStep(before)
   return
  }
  const p=race.course?locate(race.course.path,this,this.progress):nearest(this)
  if(race.course)this.progress=p.index
  if(p.d>width-1){
   const nx=(this.x-p.x)/p.d,nz=(this.z-p.z)/p.d
   this.x=p.x+nx*(width-1.1);this.z=p.z+nz*(width-1.1)
   // Whichever end of the car is nearer the barrier takes the hit.
   let fx=Math.sin(this.yaw)*2,fz=-Math.cos(this.yaw)*2
   if(fx*nx+fz*nz<0){fx=-fx;fz=-fz}
   this.bounce(-nx,-nz,fx,fz)
  }
  this.finishStep(before)
 }
 private finishStep(before:{x:number,z:number}){
  const race=this.race
  race.drift(this.v*3.6,this.slip,this.impact>0,dt)
  race.cross(before,this,this.v)
  race.tick(dt)
  if(race.over)this.stop()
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
