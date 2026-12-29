// Wheel centres relative to the sprung mass. Positive local Z is rearward.
export const STEERING_GAIN=3
const ratios=[3.82,2.54,1.86,1.48,1.19,.98]
const rpmPerSpeed=60*3.9/(2*Math.PI*.358)
// Rack travel sets the requested turning radius. The tyre model can still
// understeer or slide, so actual yaw and distance travelled are independent.
export function steeringCurvature(input:number,speed:number){
 return input*.226/(1+.043*speed+.004*speed*speed)
}
export class RunningGear{
 reset(){
  this.gear=1;this.rpm=850;this.shift=0;this.braking=this.throttle=false
  for(const w of this.wheels){w.steering=0;w.velocity=w.lift=0}
 }
 gear=1;rpm=850;shift=0;braking=false;throttle=false
 wheels=[-1,1].flatMap(end=>[-1,1].map(side=>({x:side*.857,z:end*1.38,angle:0,steering:0,lift:0,velocity:0})))
 update(dt:number,car:{x:number,z:number,yaw:number,v:number,steer:number,wheelspin:number,slide:number,spin:number,yawRate?:number,vx?:number,vz?:number},gas:boolean,brake:boolean){
  const speed=Math.abs(car.v)
  this.braking=(brake&&car.v>=0)||(gas&&car.v<0)||car.slide>.3
  this.throttle=(gas&&car.v>=0)||(brake&&car.v<0)
  this.shift=Math.max(0,this.shift-dt)
  // Shift hysteresis keeps the box from hunting near the changeover.
  const shaft=speed*rpmPerSpeed
  if(car.v<-.2)this.gear=-1
  else if(this.gear<0)this.gear=1
  else if(!this.shift){
   const rpm=shaft*ratios[this.gear-1]
   if(rpm>6800&&this.gear<ratios.length){this.gear++;this.shift=.16}
   else if(rpm<3450&&this.gear>1){this.gear--;this.shift=.12}
  }
  const target=shaft*(this.gear<0?3.6:ratios[this.gear-1])*(1+car.wheelspin)
  this.rpm+=(Math.min(7550,Math.max(this.throttle?1900:850,target))-this.rpm)*(1-Math.exp(-dt*15))
  const s=Math.sin(car.yaw),c=Math.cos(car.yaw)
  // Keep the rendered wheels inside the arches at full lock.
  const curvature=Math.max(-.29,Math.min(.29,STEERING_GAIN*steeringCurvature(car.steer,speed)))
  const yawRate=car.yawRate??(car.v*curvature+car.spin)
  const lateral=(car.vx??0)*c+(car.vz??0)*s
  for(const w of this.wheels){
   const track=1-w.x*curvature
   w.steering=w.z<0?-Math.atan2(2.76*curvature,track):0
   const linear=(car.v-yawRate*w.x)*Math.cos(w.steering)-(lateral-yawRate*w.z)*Math.sin(w.steering)
   w.angle=(w.angle-linear*dt/.358*(w.z>0?(1+car.wheelspin)*(1-car.slide):1))%(2*Math.PI)
   // Flat game roads have no elevation mesh. Sample small-scale surface
   // irregularities in world space so both axles encounter the same bumps.
   const x=car.x+c*w.x-s*w.z,z=car.z+s*w.x+c*w.z
   const road=.008*Math.sin(1.8*x+.87*z)+.005*Math.sin(2.1*z-.83*x)
   w.velocity+=((road-w.lift)*1300-46*w.velocity)*dt
   w.lift+=w.velocity*dt
  }
 }
}
