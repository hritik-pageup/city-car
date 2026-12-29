import type {Point} from '../world/roads'
import type {Race} from '../events/race'
import type {Navigator,TurnKind} from '../simulation/navigation'
export const SIZE=260
type C=CanvasRenderingContext2D
const trace=(c:C,pts:Point[])=>{c.beginPath();pts.forEach((p,i)=>i?c.lineTo(p.x,p.z):c.moveTo(p.x,p.z));c.stroke()}
/** Driven route in grey, the rest bright, with chevrons showing which way to go. px = metres per screen pixel. */
function route(c:C,nav:Navigator|null,px:number,preview:Point[]){
 c.lineCap='round';c.lineJoin='round'
 c.strokeStyle='#8b8f98';c.lineWidth=6*px
 for(const part of nav?.completed??[])trace(c,part)
 const ahead=nav?.remaining??preview
 c.strokeStyle='#08306b';c.lineWidth=9*px;trace(c,ahead)
 c.strokeStyle='#00d8ff';c.lineWidth=6*px;trace(c,ahead)
 c.strokeStyle='#08306b';c.lineWidth=1.6*px
 let gap=0
 for(let i=1;i<ahead.length&&i<160;i++){
  const a=ahead[i-1],b=ahead[i];gap+=Math.hypot(b.x-a.x,b.z-a.z)
  if(gap<34*px)continue
  gap=0;const k=3*px
  c.save();c.translate(b.x,b.z);c.rotate(Math.atan2(b.x-a.x,a.z-b.z));c.beginPath();c.moveTo(-k,k*.7);c.lineTo(0,-k*.7);c.lineTo(k,k*.7);c.stroke();c.restore()
 }
}
/** Numbered checkpoints and the chequered flag, kept upright whatever the map's rotation. */
function gates(c:C,race:Race,px:number,yaw:number,r=10){
 const list=race.course?.checkpoints??[]
 list.forEach((g,i)=>{
  c.save();c.translate(g.x,g.z);c.rotate(yaw);c.scale(px,px)
  if(i===race.next){c.strokeStyle='#2fd37a';c.lineWidth=3;c.beginPath();c.arc(0,0,r*1.45,0,7);c.stroke()}
  if(i===list.length-1){
   // Flag pole and cloth.
   c.fillStyle='#fff';c.fillRect(-r*.8,-r*1.6,2,r*2.4)
   const q=r*.45
   for(let u=0;u<4;u++)for(let v=0;v<3;v++){c.fillStyle=(u+v)%2?'#fff':'#111';c.fillRect(-r*.8+2+u*q,-r*1.6+v*q,q,q)}
  }else{
   c.fillStyle=i<race.next?'#8b8f98':i===race.next?'#2fd37a':'#ff7a1a';c.beginPath();c.arc(0,0,r,0,7);c.fill()
   c.strokeStyle='#fff';c.lineWidth=2;c.stroke()
   c.fillStyle='#fff';c.font='bold '+r*1.2+'px Arial';c.textAlign='center';c.textBaseline='middle';c.fillText(String(i+1),0,1)
  }
  c.restore()
 })
}
/** The car: an arrow showing where it is and which way it points. */
function arrow(c:C,x:number,y:number,angle:number,size=12){
 c.save();c.translate(x,y);c.rotate(angle);c.fillStyle='#ff5a1f';c.strokeStyle='#fff';c.lineWidth=2.5
 c.beginPath();c.moveTo(0,-size);c.lineTo(size*.75,size*.8);c.lineTo(0,size*.35);c.lineTo(-size*.75,size*.8);c.closePath();c.fill();c.stroke();c.restore()
}
export type View={x:number,z:number,yaw:number,mapYaw:number,span:number,night:boolean,background:(c:C)=>void}
/** Heading-up navigation map. */
export function drawMap(c:C,view:View,race:Race,nav:Navigator|null,preview:Point[]=[]){
 const ratio=c.canvas.width/SIZE,scale=SIZE/view.span,px=1/scale,cx=SIZE/2,cy=SIZE*.66
 c.setTransform(ratio,0,0,ratio,0,0);c.clearRect(0,0,SIZE,SIZE)
 c.fillStyle=view.night?'#20242c':'#d9dccb';c.fillRect(0,0,SIZE,SIZE)
 c.save();c.translate(cx,cy);c.rotate(-view.mapYaw);c.scale(scale,scale);c.translate(-view.x,-view.z)
 view.background(c)
 if(nav||preview.length>1)route(c,nav,px,preview)
 gates(c,race,px,view.mapYaw)
 c.restore()
 // Only point along the road. A bearing to a distant gate can cross a block.
 arrow(c,cx,cy,view.yaw-view.mapYaw)
 if(!nav){
  const degrees=(Math.round(view.yaw*180/Math.PI)%360+360)%360
  const heading=['N','NE','E','SE','S','SW','W','NW'][Math.round(degrees/45)%8]
  c.fillStyle='#111b2deb';c.beginPath();c.roundRect(9,9,84,26,8);c.fill()
  c.font='bold 14px Arial';c.fillStyle='#fff';c.textAlign='center';c.textBaseline='middle'
  c.fillText(heading+'  '+degrees+'\u00b0',51,22)
 }
 // North marker.
 c.save();c.translate(SIZE-18,18);c.fillStyle='#000a';c.beginPath();c.arc(0,0,11,0,7);c.fill()
 c.rotate(-view.mapYaw);c.fillStyle='#fff';c.font='bold 11px Arial';c.textAlign='center';c.textBaseline='middle';c.fillText('N',0,0);c.restore()
}
/** North-up picture of the whole route. */
export function drawOverview(c:C,race:Race,nav:Navigator,x:number,z:number,yaw:number){
 const size=c.canvas.width/2,completed=nav.completed,remaining=nav.remaining
 let x0=Infinity,x1=-Infinity,z0=Infinity,z1=-Infinity
 for(const part of [...completed,remaining,[{x,z}],nav.course.checkpoints])for(const p of part){x0=Math.min(x0,p.x);x1=Math.max(x1,p.x);z0=Math.min(z0,p.z);z1=Math.max(z1,p.z)}
 const scale=(size-28)/Math.max(x1-x0,z1-z0,1),px=1/scale
 c.setTransform(2,0,0,2,0,0);c.clearRect(0,0,size,size);c.fillStyle='#141821e6';c.fillRect(0,0,size,size)
 c.save();c.translate(size/2,size/2);c.scale(scale,scale);c.translate(-(x0+x1)/2,-(z0+z1)/2)
 c.lineCap='round';c.lineJoin='round'
 c.strokeStyle='#8b8f98';c.lineWidth=3*px;for(const part of completed)trace(c,part)
 c.strokeStyle='#00d8ff';trace(c,remaining)
 gates(c,race,px,0,8)
 arrow2(c,x,z,yaw,px)
 c.restore()
}
function arrow2(c:C,x:number,z:number,yaw:number,px:number){c.save();c.translate(x,z);c.scale(px,px);arrow(c,0,0,yaw,7);c.restore()}

const ICONS:Record<TurnKind,string>={
 straight:'M12 21V4M6 10l6-6 6 6',
 left:'M18 21v-8a4 4 0 0 0-4-4H5M10 4 5 9l5 5',
 right:'M6 21v-8a4 4 0 0 1 4-4h9M14 4l5 5-5 5',
 uturn:'M18 21V9a5 5 0 0 0-10 0v8M4 13l4 5 4-5',
}
export const metres=(n:number)=>n>=950?(n/1000).toFixed(1)+' km':(n<50?Math.round(n):Math.round(n/10)*10)+' m'
/** The instruction banner above the map and the distances below it. */
export function guidance(race:Race,nav:Navigator,car:{yaw:number}){
 if(nav.unavailable&&!nav.wrong)return {banner:'<div><b>Route unavailable</b><span>Return to the highlighted road</span></div>',footer:'Recalculating...'}
 const {kind,distance}=nav.instruction(car),gatesLeft=race.course!.checkpoints.length-race.next
 const upcoming=nav.turns.find(t=>t.s>nav.s)
 const straight=upcoming&&distance>250?'Straight, then '+(upcoming.kind==='uturn'?'U-turn':upcoming.kind):'Continue straight'
 const label=kind==='straight'?straight:kind==='uturn'?'Make a U-turn':'Turn '+kind
 const rerouted=nav.reroutes>0&&nav.sinceReroute<3
 const banner=`<svg viewBox="0 0 24 24" width="42" height="42" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="${ICONS[nav.wrong&&kind!=='uturn'?'straight':kind]}"/></svg>`+
  `<div><b>${nav.wrong?'WRONG WAY':distance?metres(distance):'Now'}</b><span>${nav.wrong?(kind==='uturn'?'Turn around':'Drive forward'):rerouted?'Rerouted · '+label:label}</span></div>`
 const cp=gatesLeft>1?`<div><small>Checkpoint ${race.next+1}</small><b>${metres(nav.toCheckpoint(race.next))}</b></div>`:''
 return {banner,footer:cp+`<div><small>Finish</small><b>${metres(nav.toFinish)}</b></div>`}
}
