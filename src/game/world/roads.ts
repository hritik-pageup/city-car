import {CatmullRomCurve3,Vector3} from 'three'
export const districts=['Sadar Bazaar','Bhedaghat','Madan Mahal']
export const colors=['#ff7a1a','#2fd37a','#d94a38']
export const centers=[0,-600,600]
export const cars=[
 {name:'Vela GT',type:'Sports coupe',power:10,turn:1,grip:1,mass:1350},
 {name:'Kite RS',type:'Agile hatchback',power:9,turn:1.16,grip:1.05,mass:1100},
 {name:'Orion X',type:'All-wheel drive',power:11,turn:.94,grip:1.3,mass:1650},
 {name:'Rook V8',type:'Torque fastback',power:12,turn:.88,grip:.8,mass:1550},
 {name:'Auto Rickshaw',type:'Three-wheeler · BS6',power:5,turn:1.25,grip:.85,mass:620}]
export const AUTO=4
export const paint=['#853cff','#00bddd','#ff2757','#ff8b21','#d7e7ff','#5a6a30','#f2b705']
export const paintNames=['Violet','Cyan','Crimson','Orange','Silver','Olive','Yellow']
export type Point={x:number,z:number}
export function path(nodes:number[][],closed=false,offset=0){
 const curve=new CatmullRomCurve3(nodes.map(([x,z])=>new Vector3(x+offset,0,z)),closed)
 curve.arcLengthDivisions=2000
 return curve.getSpacedPoints(Math.ceil(curve.getLength()/5)).map(({x,z})=>({x,z}))
}
const core=[[-155,120],[-155,0],[-155,-120],[-130,-161],[-60,-174],[100,-172],[160,-130],[163,-75],[129,-47],[22,-50],[-16,-15],[5,29],[140,60],[162,101],[135,154],[0,169],[-114,169],[-148,156]]
export const loops=centers.map((x,i)=>path(core.map(([a,b])=>[a,b*(i===1?2:i===2?1.45:1)]),true,x))
export const ring=path([[-850,0],[-850,-750],[-760,-850],[0,-850],[760,-850],[850,-750],[850,0],[850,750],[760,850],[0,850],[-760,850],[-850,750]],true)
export const roads=[...loops,ring,...[-1,1].map(s=>path([[-875,s*530],[875,s*530]])),...centers.map(x=>path([[x,-870],[x,870]])),path([[-870,0],[870,0]])]
export function pose(line:Point[],n:number){
 const i=((n%(line.length-1))+line.length-1)%(line.length-1)
 const a=line[Math.floor(i)],b=line[Math.floor(i)+1],t=i%1
 return {x:a.x+(b.x-a.x)*t,z:a.z+(b.z-a.z)*t,yaw:Math.atan2(b.x-a.x,a.z-b.z)}
}
export function gates(id:number){
 const line=loops[id]
 if(!line)return []
 return [15,.28*line.length,.55*line.length,.79*line.length].map(n=>pose(line,Math.round(n)))
}
export const width=13 // half-width of the drivable road
const grid=new Map<number,{a:Point,b:Point,line:number,i:number}[]>()
const key=(x:number,z:number)=>Math.floor(x/32)*1000+Math.floor(z/32)
roads.forEach((r,line)=>r.slice(1).forEach((b,i)=>{
 const a=r[i]
 for(let x=-32;x<=32;x+=32)for(let z=-32;z<=32;z+=32){
 const k=key(a.x+x,a.z+z)
 if(!grid.has(k))grid.set(k,[])
 grid.get(k)!.push({a,b,line,i})
 }
}))
export function nearest(p:Point,only=-1){
 let best={x:0,z:0,d:Infinity,yaw:0,line:-1,index:0}
 for(const {a,b,line,i} of grid.get(key(p.x,p.z))||[]){
 if(only>=0&&only!==line)continue
 const dx=b.x-a.x,dz=b.z-a.z
 const t=Math.max(0,Math.min(1,((p.x-a.x)*dx+(p.z-a.z)*dz)/(dx*dx+dz*dz)))
 const x=a.x+t*dx,z=a.z+t*dz,d=(p.x-x)**2+(p.z-z)**2
 if(d<best.d)best={x,z,d,yaw:Math.atan2(dx,-dz),line,index:i+t}
 }
 best.d=Math.sqrt(best.d)
 return best
}