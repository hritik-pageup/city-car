import * as T from 'three'
import type {Point} from '../world/roads'
import type {Course} from '../events/race'
const turn=(a:number)=>Math.atan2(Math.sin(a),Math.cos(a))
/** Floating arrows along the racing line, a beacon on the next gate and, on the real map, the gates themselves. */
export function pointers(course:Course|null,drawGates:boolean){
 const group=new T.Group()
 const shape=new T.Shape([[0,1.5],[1.3,0],[.55,0],[0,.65],[-.55,0],[-1.3,0]].map(([x,y])=>new T.Vector2(x,y)))
 const geo=new T.ExtrudeGeometry(shape,{depth:.18,bevelEnabled:false});geo.rotateX(-Math.PI/2)
 const arrows=Array.from({length:7},()=>{
  const m=new T.Mesh(geo,new T.MeshBasicMaterial({color:'#19c8ff',transparent:true,depthWrite:false,fog:false}))
  m.renderOrder=3;m.rotation.order='YXZ';m.rotation.x=.31;m.scale.setScalar(.88);group.add(m);return m
 })
 const beam=new T.Mesh(new T.CylinderGeometry(2.2,2.2,60,20,1,true),new T.MeshBasicMaterial({color:'#2fd37a',transparent:true,opacity:.22,depthWrite:false,side:T.DoubleSide,fog:false}))
 group.add(beam)
 const gates=drawGates&&course?course.checkpoints.map(g=>{
  const arch=new T.Group(),mat=new T.MeshBasicMaterial({color:'#ff7a1a'}),cube=new T.BoxGeometry()
  for(const [x,y,w,h] of [[-9,3.5,.4,7],[9,3.5,.4,7],[0,7,18.4,.9]]){const m=new T.Mesh(cube,mat);m.position.set(x,y,0);m.scale.set(w,h,.5);arch.add(m)}
  arch.position.set(g.x,0,g.z);arch.rotation.y=-g.yaw;group.add(arch);return mat
 }):[]
 /** path and index: the guided route and the car's segment on it. */
 function update(path:Point[],index:number,next:number,time:number,car:{x:number,z:number,yaw:number}){
  // Space chevrons by metres, independent of the density of map vertices.
  let segment=index,at=0
  if(course&&path[index+1]){
   const a=path[index],b=path[index+1],dx=b.x-a.x,dz=b.z-a.z,d=Math.hypot(dx,dz)
   if(d)at=-T.MathUtils.clamp(((car.x-a.x)*dx+(car.z-a.z)*dz)/d,0,d)
  }
  const sample=(metres:number)=>{
   while(segment+1<path.length){
    const a=path[segment],b=path[segment+1],dx=b.x-a.x,dz=b.z-a.z,d=Math.hypot(dx,dz)
    if(d>.001&&at+d>=metres){
     const k=(metres-at)/d
     return {x:a.x+dx*k,z:a.z+dz*k,yaw:Math.atan2(dx,-dz)}
    }
    at+=d;segment++
   }
  }
  arrows.forEach((m,i)=>{
   m.visible=false
   if((course&&next>=course.checkpoints.length)||(!course&&i>=4))return
   const distance=11+i*14
   const p=sample(distance)
   if(!p)return
   const dx=p.x-car.x,dz=p.z-car.z
   if(dx*Math.sin(car.yaw)-dz*Math.cos(car.yaw)<4)return
   const ahead=sample(distance+8)
   const bend=ahead?turn(ahead.yaw-p.yaw):0,sharp=Math.abs(bend)>.45
   m.visible=true
   m.position.set(p.x,.48+.032*Math.sin(time*3-i),p.z)
   m.scale.setScalar(i===0?.88:.66)
   m.rotation.y=-(p.yaw+(sharp?bend*.5:0))
   m.material.color.set(sharp?'#ff9a1f':'#00dcff')
   m.material.opacity=1-i*.135
  })
  const g=course?.checkpoints[next]
  beam.visible=!!g
  if(g&&course){beam.position.set(g.x,37,g.z);beam.material.color.set(next===course.checkpoints.length-1?'#ffffff':'#2fd37a')}
  gates.forEach((m,i)=>m.color.set(i<next?'#777777':i===next?'#2fd37a':'#ff7a1a'))
 }
 return {group,update}
}
