import {gates,Point} from '../world/roads'
export function time(s:number){return s?Math.floor(s/60)+':'+(s%60).toFixed(2).padStart(5,'0'):'–:––.––'}
export class Trial {
 next=0; elapsed=0; score=0; pending=0; stable=0; done=false; missed=false
 arches:ReturnType<typeof gates>
 constructor(route:number){this.arches=gates(route)}
 cross(a:Point,b:Point,dt:number){
 if(this.done)return
 if(this.next)this.elapsed+=dt
 this.arches.forEach((g,i)=>{
 const s=Math.sin(g.yaw),c=Math.cos(g.yaw)
 const side=(p:Point)=>(p.x-g.x)*s-(p.z-g.z)*c
 if(side(a)>=0||side(b)<0||Math.abs((b.x-g.x)*c+(b.z-g.z)*s)>9)return
 if(this.next!==i){
 if(this.next&&i===0){this.missed=true;this.next=0;this.elapsed=0}
 return
 }
 this.missed=false
 if(i===0){this.score=this.pending=0}
 this.next++
 if(this.next===this.arches.length)this.next=0,this.done=true
 })
 }
 drift(speed:number,angle:number,hit:boolean,dt:number){
 if(hit||angle>85){this.pending=this.stable=0;return}
 if(speed>25&&angle>12){
 this.pending+=speed*angle*.075*dt;this.stable=0
 }else if((this.stable+=dt)>=.5){this.score+=Math.floor(this.pending);this.pending=0}
 }
}