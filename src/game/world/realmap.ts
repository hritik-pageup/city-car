import type {Point} from './roads'
import {length} from '../events/race'
import {VectorTile} from '@mapbox/vector-tile'
import {PbfReader} from 'pbf'
// Real-world map data from OpenStreetMap (the same road/building data Google Maps users see on the ground).
// Local frame: metres, origin at the chosen location, +x east, -z north (matches the game's yaw convention).
export const REAL=3
export const RADIUS=500 // default area; grows to cover a destination
export const MAX_RADIUS=1700
export type Road={pts:Point[],width:number,rank:number,drive:boolean}
export type Building={pts:Point[],h:number}
export type Area={pts:Point[],kind:'park'|'water'}
export type RealMap={name:string,lat:number,lng:number,radius:number,start:Point,dest:Point|null,destName:string,roads:Road[],buildings:Building[],areas:Area[],path?:Point[]}
let current:RealMap|null=null
export const getMap=()=>current
export const car={x:0,z:0} // live car position, so the UI can start a route from here
const widths:Record<string,[number,number]>={motorway:[16,5],trunk:[15,5],primary:[13,4],secondary:[11,3],tertiary:[9,2],unclassified:[8,1],residential:[8,1],living_street:[6,1],service:[5,0],track:[4,0],pedestrian:[5,0],footway:[2.5,0],path:[2,0],cycleway:[2.5,0],steps:[2,0]}
const noDrive=new Set(['footway','path','cycleway','steps','pedestrian','track'])
function drivable(kind:string,tags:Record<string,unknown>){
 const access=tags.motorcar??tags.motor_vehicle??tags.vehicle??tags.access
 return !noDrive.has(kind)&&access!=='no'&&access!=='private'&&
  (Object.hasOwn(widths,kind)||/^(motorway|trunk|primary|secondary|tertiary)_link$/.test(kind)||kind==='road')
}
const M_LAT=110540
const mLng=(lat:number)=>111320*Math.cos(lat*Math.PI/180)

export type Place={lat:number,lng:number,name:string}
const num='(-?\\d{1,3}(?:\\.\\d+)?)'
export function parseLocation(input:string):Place|null{
 let s=input.trim().replace(/\+/g,' ')
 try{s=decodeURIComponent(s)}catch{}
 const name=s.match(/\/place\/([^/@]+)/)?.[1]?.replace(/_/g,' ')||''
 const hit=s.match(new RegExp('!3d'+num+'!4d'+num))||s.match(new RegExp('@'+num+',\\s*'+num))||s.match(new RegExp('[?&](?:q|ll|query|center|destination)='+num+',\\s*'+num))||s.match(new RegExp('^'+num+'\\s*[, ]\\s*'+num+'$'))
 if(!hit)return null
 const lat=+hit[1],lng=+hit[2]
 return Math.abs(lat)<=90&&Math.abs(lng)<=180?{lat,lng,name:name||lat.toFixed(4)+', '+lng.toFixed(4)}:null
}
export async function resolve(input:string):Promise<Place>{
 const q=input.trim()
 if(!q)throw new Error('Type a place, paste a Google Maps link, or enter lat, lng.')
 if(/^https?:\/\/(maps\.app\.goo\.gl|goo\.gl|g\.co)\//i.test(q))throw new Error('Short Google links cannot be read in the browser. Open it in Maps and paste the full address-bar URL instead.')
 const direct=parseLocation(q)
 if(direct)return direct
 if(/^https?:\/\//i.test(q))throw new Error('No coordinates found in that link. Use a link that contains “@lat,lng”.')
 const r=await fetch('https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&q='+encodeURIComponent(q))
 if(!r.ok)throw new Error('Place search failed ('+r.status+').')
 const j=await r.json() as {lat:string,lon:string,display_name:string}[]
 if(!j.length)throw new Error('Could not find “'+q+'”.')
 return {lat:+j[0].lat,lng:+j[0].lon,name:j[0].display_name.split(',').slice(0,2).join(',').trim()}
}
const servers=['https://overpass-api.de/api/interpreter','https://lz4.overpass-api.de/api/interpreter','https://z.overpass-api.de/api/interpreter','https://overpass.kumi.systems/api/interpreter','https://overpass.private.coffee/api/interpreter','https://overpass.openstreetmap.ru/api/interpreter','https://overpass.nchc.org.tw/api/interpreter','https://overpass.osm.jp/api/interpreter']
type Way={type:string,tags?:Record<string,string>,geometry?:{lat:number,lon:number}[]}
async function fromOverpass(place:Place,radius:number):Promise<RealMap>{
 const {lat,lng}=place,a=`(around:${Math.round(radius)},${lat},${lng})`
 const q=`[out:json][timeout:30];(way["highway"]${a};way["building"]${a};way["leisure"~"^(park|garden|pitch)$"]${a};way["natural"="water"]${a};way["waterway"="riverbank"]${a};);out tags geom;`
 // Public Overpass mirrors are flaky, so ask them all at once and take the first valid answer.
 const stop=new AbortController(),why:string[]=[]
 const ask=async(url:string)=>{
 const r=await fetch(url,{method:'POST',body:'data='+encodeURIComponent(q),headers:{'Content-Type':'application/x-www-form-urlencoded'},signal:AbortSignal.any([stop.signal,AbortSignal.timeout(45000)])})
 if(!r.ok)throw new Error(new URL(url).hostname+' '+r.status)
 const j=await r.json() // a mirror with a broken database answers 200 with HTML, which throws here
 if(!Array.isArray(j.elements))throw new Error(new URL(url).hostname+' sent no data')
 return j.elements as Way[]
 }
 let ways:Way[]
 try{ways=await Promise.any(servers.map(u=>ask(u).catch(e=>{why.push(e instanceof Error?e.message:String(e));throw e})))}
 catch{throw new Error('No map server answered ('+why.slice(0,3).join(', ')+'). The free OpenStreetMap servers are often busy; try again or pick another spot.')}
 stop.abort()
 const kx=mLng(lat)
 const conv=(g:{lat:number,lon:number}[]):Point[]=>g.map(p=>({x:(p.lon-lng)*kx,z:-(p.lat-lat)*M_LAT}))
 const map:RealMap={name:place.name,lat,lng,radius,start:{x:0,z:0},dest:null,destName:'',roads:[],buildings:[],areas:[]}
 let seed=7;const rand=()=>(seed=seed*16807%2147483647)/2147483647
 for(const w of ways){
 if(w.type!=='way'||!w.geometry||w.geometry.length<2||!w.tags)continue
 const t=w.tags,pts=conv(w.geometry)
 if(t.highway){
 const [width,rank]=widths[t.highway]||[6,0]
 map.roads.push({pts,width:Math.max(width,(parseInt(t.lanes,10)||0)*3.2),rank,drive:drivable(t.highway,t)})
 }else if(t.building&&pts.length>=4){
 const h=parseFloat(t.height)||(+t['building:levels']||0)*3.3||(t.building==='house'||t.building==='residential'?6:7+rand()*rand()*30)
 map.buildings.push({pts:pts.slice(0,-1),h})
 }else if(pts.length>=4){
 map.areas.push({pts:pts.slice(0,-1),kind:t.natural==='water'||t.waterway?'water':'park'})
 }
 }
 return map
}

// Primary source: OpenFreeMap vector tiles (OpenStreetMap data, no key, CORS enabled, one CDN so it works where Overpass does not).
const Z=14
async function fromTiles(place:Place,radius:number):Promise<RealMap>{
 const {lat,lng}=place,kx=mLng(lat),n=2**Z
 const tx=(lo:number)=>Math.floor((lo+180)/360*n)
 const ty=(la:number)=>{const r=la*Math.PI/180;return Math.floor((1-Math.log(Math.tan(r)+1/Math.cos(r))/Math.PI)/2*n)}
 const dLat=radius/M_LAT,dLng=radius/kx
 const xs:number[]=[],ys:number[]=[]
 for(let x=tx(lng-dLng);x<=tx(lng+dLng);x++)xs.push(x)
 for(let y=ty(lat+dLat);y<=ty(lat-dLat);y++)ys.push(y)
 const meta=await (await fetch('https://tiles.openfreemap.org/planet')).json() as {tiles:string[]}
 const map:RealMap={name:place.name,lat,lng,radius,start:{x:0,z:0},dest:null,destName:'',roads:[],buildings:[],areas:[]}
 const conv=(c:number[][]):Point[]=>c.map(([lo,la])=>({x:(lo-lng)*kx,z:-(la-lat)*M_LAT}))
 const near=(pts:Point[])=>pts.some(p=>Math.hypot(p.x,p.z)<radius+60)
 const cls:Record<string,string>={motorway:'motorway',trunk:'trunk',primary:'primary',secondary:'secondary',tertiary:'tertiary',minor:'residential',service:'service',track:'track',path:'footway'}
 for(const x of xs)for(const y of ys){
 const r=await fetch(meta.tiles[0].replace('{z}',String(Z)).replace('{x}',String(x)).replace('{y}',String(y)))
 if(r.status===404)continue
 if(!r.ok)throw new Error('tiles '+r.status)
 const tile=new VectorTile(new PbfReader(new Uint8Array(await r.arrayBuffer())))
 const each=(name:string,f:(p:Record<string,any>,g:any)=>void)=>{const l=tile.layers[name];if(l)for(let i=0;i<l.length;i++){const ft=l.feature(i);f(ft.properties,ft.toGeoJSON(x,y,Z).geometry)}}
 const rings=(g:any):number[][][]=>g.type==='Polygon'?[g.coordinates[0]]:g.type==='MultiPolygon'?g.coordinates.map((c:number[][][])=>c[0]):[]
 const lines=(g:any):number[][][]=>g.type==='LineString'?[g.coordinates]:g.type==='MultiLineString'?g.coordinates:[]
 each('transportation',(p,g)=>{
 const k=cls[p.class];if(!k)return
 const [width,rank]=widths[k]
 for(const l of lines(g)){const pts=conv(l);if(near(pts))map.roads.push({pts,width:p.class==='minor'&&p.service?5:width,rank,drive:drivable(k,p)})}
 })
 each('building',(p,g)=>{
 for(const rg of rings(g)){
 const pts=conv(rg).slice(0,-1);if(pts.length<3||!near(pts))continue
 // Buildings are clipped per tile, so keep each only in the tile that holds its centre.
 const cx=pts.reduce((a,q)=>a+q.x,0)/pts.length/kx+lng,cz=lat-pts.reduce((a,q)=>a+q.z,0)/pts.length/M_LAT
 if(tx(cx)!==x||ty(cz)!==y)continue
 map.buildings.push({pts,h:Math.max(3,+p.render_height||8)})
 }
 })
 each('water',(p,g)=>{for(const rg of rings(g)){const pts=conv(rg).slice(0,-1);if(near(pts))map.areas.push({pts,kind:'water'})}})
 each('park',(p,g)=>{for(const rg of rings(g)){const pts=conv(rg).slice(0,-1);if(near(pts))map.areas.push({pts,kind:'park'})}})
 each('landcover',(p,g)=>{if(p.class==='grass'||p.class==='wood')for(const rg of rings(g)){const pts=conv(rg).slice(0,-1);if(near(pts))map.areas.push({pts,kind:'park'})}})
 }
 return map
}
export async function load(start:Place,dest?:Place):Promise<RealMap>{
 // Local origin = start, or the midpoint when navigating, with an area big enough to hold both ends.
 const o=dest?{lat:(start.lat+dest.lat)/2,lng:(start.lng+dest.lng)/2,name:start.name}:start
 const to=(p:Place):Point=>({x:(p.lng-o.lng)*mLng(o.lat),z:-(p.lat-o.lat)*M_LAT})
 const s0=to(start),d0=dest?to(dest):null
 const radius=d0?Math.max(RADIUS,Math.hypot(s0.x-d0.x,s0.z-d0.z)/2+300):RADIUS
 if(radius>MAX_RADIUS)throw new Error('That destination is too far. Pick one within about '+((MAX_RADIUS-300)*2/1000).toFixed(1)+' km of the start.')
 let map:RealMap|null=null,why=''
 try{map=await fromTiles(o,radius);if(!map.roads.some(r=>r.drive))map=null}catch(e){why=e instanceof Error?e.message:String(e)}
 if(!map)try{map=await fromOverpass(o,radius)}catch(e){if(!why)throw e;throw new Error('Map data unavailable ('+why+'; '+(e instanceof Error?e.message:String(e))+')')}
 if(!map.roads.some(r=>r.drive))throw new Error('No drivable roads found there. Try a spot inside a town or city.')
 map.start=s0;map.dest=d0;map.destName=dest?.name||''
 installMap(map)
 return map
}

/** Validate a destination before leaving the menu or replacing a paused race. */
export function installMap(map:RealMap){
 const previous=current
 index(map)
 current=map
 if(!map.dest)return
 const path=route(nearestRoad(map.start),nearestRoad(map.dest))
 if(path&&length(path)>=80){map.path=path;return}
 current=previous
 if(previous)index(previous)
 throw new Error(path?'Choose a destination at least 80 m away by road.':'No clear road connects these locations inside the playable area.')
}

// Spatial lookup (32 m cells) for building collision.
const cell=32
let grid=new Map<number,Building[]>()
const ck=(cx:number,cz:number)=>cx*100003+cz
type Stretch={a:Point,b:Point,half:number}
let lanes=new Map<number,Stretch[]>()
function indexRoads(map:RealMap){
 lanes=new Map()
 for(const r of map.roads){
  if(!r.drive)continue
  for(let i=1;i<r.pts.length;i++){
   const s={a:r.pts[i-1],b:r.pts[i],half:r.width/2},pad=s.half+8
   for(let cx=Math.floor((Math.min(s.a.x,s.b.x)-pad)/cell);cx<=Math.floor((Math.max(s.a.x,s.b.x)+pad)/cell);cx++)
    for(let cz=Math.floor((Math.min(s.a.z,s.b.z)-pad)/cell);cz<=Math.floor((Math.max(s.a.z,s.b.z)+pad)/cell);cz++){
     const k=ck(cx,cz);if(!lanes.has(k))lanes.set(k,[]);lanes.get(k)!.push(s)
    }
  }
 }
}
/** If p has left every drivable road, the nearest point back on one, with the direction pointing inwards. */
export function confine(p:Point){
 let best={over:Infinity,x:0,z:0,nx:0,nz:0}
 for(const {a,b,half} of lanes.get(ck(Math.floor(p.x/cell),Math.floor(p.z/cell)))||[]){
  const dx=b.x-a.x,dz=b.z-a.z
  const t=Math.max(0,Math.min(1,((p.x-a.x)*dx+(p.z-a.z)*dz)/(dx*dx+dz*dz||1)))
  const x=a.x+t*dx,z=a.z+t*dz,d=Math.hypot(p.x-x,p.z-z),over=d-half
  if(over<=0)return null
  if(over<best.over){const nx=(x-p.x)/d,nz=(z-p.z)/d;best={over,x:p.x+nx*over,z:p.z+nz*over,nx,nz}}
 }
 if(best.over<Infinity)return best
 // Far from every road (should not happen in play): snap to the closest one.
 const r=nearestRoad(p),d=Math.hypot(r.x-p.x,r.z-p.z)||1
 return current?{over:d,x:r.x,z:r.z,nx:(r.x-p.x)/d,nz:(r.z-p.z)/d}:null
}
function index(map:RealMap){
 graph(map)
 indexRoads(map)
 grid=new Map()
 for(const b of map.buildings){
 let x0=Infinity,x1=-Infinity,z0=Infinity,z1=-Infinity
 for(const p of b.pts){x0=Math.min(x0,p.x);x1=Math.max(x1,p.x);z0=Math.min(z0,p.z);z1=Math.max(z1,p.z)}
 for(let cx=Math.floor(x0/cell);cx<=Math.floor(x1/cell);cx++)for(let cz=Math.floor(z0/cell);cz<=Math.floor(z1/cell);cz++){
 const k=ck(cx,cz);if(!grid.has(k))grid.set(k,[]);grid.get(k)!.push(b)
 }
 }
}
function inside(p:Point,poly:Point[]){
 let c=false
 for(let i=0,j=poly.length-1;i<poly.length;j=i++){
 const a=poly[i],b=poly[j]
 if((a.z>p.z)!==(b.z>p.z)&&p.x<(b.x-a.x)*(p.z-a.z)/(b.z-a.z)+a.x)c=!c
 }
 return c
}
function closest(p:Point,poly:Point[]){
 let best={x:0,z:0,d:Infinity}
 for(let i=0;i<poly.length;i++){
 const a=poly[i],b=poly[(i+1)%poly.length],dx=b.x-a.x,dz=b.z-a.z,l=dx*dx+dz*dz||1
 const t=Math.max(0,Math.min(1,((p.x-a.x)*dx+(p.z-a.z)*dz)/l))
 const x=a.x+t*dx,z=a.z+t*dz,d=Math.hypot(p.x-x,p.z-z)
 if(d<best.d)best={x,z,d}
 }
 return best
}
/** Push a car (radius r) out of any building; returns the corrected position and contact normal, or null. */
export function collide(p:Point,r:number){
 const seen=new Set<Building>()
 for(let cx=Math.floor((p.x-r)/cell);cx<=Math.floor((p.x+r)/cell);cx++)for(let cz=Math.floor((p.z-r)/cell);cz<=Math.floor((p.z+r)/cell);cz++){
 for(const b of grid.get(ck(cx,cz))||[]){
 if(seen.has(b))continue;seen.add(b)
 const c=closest(p,b.pts),hit=inside(p,b.pts)
 if(!hit&&c.d>=r)continue
 let nx=p.x-c.x,nz=p.z-c.z;const l=Math.hypot(nx,nz)||1
 nx/=l;nz/=l
 if(hit){nx=-nx;nz=-nz}
 const push=hit?c.d+r:r-c.d
 return {x:p.x+nx*push,z:p.z+nz*push,nx,nz}
 }
 }
 return null
}
/** Closest point on a drivable road, with its heading. */
export function nearestRoad(p:Point){
 let best={x:0,z:0,yaw:0,d:Infinity}
 if(!current)return best
 for(const r of current.roads){
 if(!r.drive)continue
 for(let i=0;i<r.pts.length-1;i++){
 const a=r.pts[i],b=r.pts[i+1],dx=b.x-a.x,dz=b.z-a.z,l=dx*dx+dz*dz
 if(!l)continue
 const t=Math.max(0,Math.min(1,((p.x-a.x)*dx+(p.z-a.z)*dz)/l))
 const x=a.x+t*dx,z=a.z+t*dz,d=Math.hypot(p.x-x,p.z-z)
 if(d<best.d)best={x,z,d,yaw:Math.atan2(dx,-dz)}
 }
 }
 return best
}
export function toLatLng(x:number,z:number){
 if(!current)return {lat:0,lng:0}
 return {lat:current.lat-z/M_LAT,lng:current.lng+x/mLng(current.lat)}
}

// Road graph for routing. Roads are densified to ~8 m so a start or end point always sits on a node.
type Node={x:number,z:number,edges:{to:number,d:number,clear?:boolean}[]}
let nodes:Node[]=[]
const localNodes=new Map<number,number[]>()
function graph(map:RealMap){
 localNodes.clear()
 nodes=[];const ids=new Map<string,number>()
 const node=(p:Point)=>{
 const k=Math.round(p.x*2)+','+Math.round(p.z*2)
 let i=ids.get(k);if(i===undefined){i=nodes.length;ids.set(k,i);nodes.push({x:p.x,z:p.z,edges:[]})}
 return i
 }
 for(const r of map.roads){
 if(!r.drive)continue
 let prev=-1
 const dense:Point[]=[]
 for(let i=0;i<r.pts.length;i++){
 dense.push(r.pts[i])
 if(i<r.pts.length-1){const a=r.pts[i],b=r.pts[i+1],k=Math.floor(Math.hypot(b.x-a.x,b.z-a.z)/8);for(let j=1;j<=k;j++)dense.push({x:a.x+(b.x-a.x)*j/(k+1),z:a.z+(b.z-a.z)*j/(k+1)})}
 }
 for(const p of dense){
 const n=node(p)
 if(prev>=0&&prev!==n){const d=Math.hypot(nodes[n].x-nodes[prev].x,nodes[n].z-nodes[prev].z);nodes[prev].edges.push({to:n,d});nodes[n].edges.push({to:prev,d})}
 prev=n
 }
 }
 // Tile seams and T-junctions rarely share exact vertices, so join nodes of different roads that nearly touch.
 const L=4.5,cells=new Map<string,number[]>()
 nodes.forEach((n,i)=>{
 const key=ck(Math.floor(n.x/cell),Math.floor(n.z/cell))
 if(!localNodes.has(key))localNodes.set(key,[])
 localNodes.get(key)!.push(i)
 const cx=Math.floor(n.x/L),cz=Math.floor(n.z/L)
 for(let dx=-1;dx<=1;dx++)for(let dz=-1;dz<=1;dz++)for(const j of cells.get((cx+dx)+','+(cz+dz))||[]){
 const d=Math.hypot(n.x-nodes[j].x,n.z-nodes[j].z)
 if(d<L&&!n.edges.some(e=>e.to===j)){n.edges.push({to:j,d:d+1});nodes[j].edges.push({to:i,d:d+1})}
 }
 const k=cx+','+cz;if(!cells.has(k))cells.set(k,[]);cells.get(k)!.push(i)
 })
}
// Check tile seams, junction links and endpoint connectors against the same
// road and building geometry as Drive. Allow clearance for the car's body.
function clearSegment(a:Point,b:Point){
 const steps=Math.max(1,Math.ceil(Math.hypot(b.x-a.x,b.z-a.z)))
 for(let i=0;i<=steps;i++){
  const p={x:a.x+(b.x-a.x)*i/steps,z:a.z+(b.z-a.z)*i/steps}
  if(Math.hypot(p.x,p.z)>current!.radius-25||confine(p)||collide(p,1.25))return false
 }
 return true
}
/** In free drive there is no destination. Follow the forward continuation of
 * the current street, stopping at a junction that requires a turn choice. */
export function roadAhead(car:Point&{yaw:number},range=110):Point[]{
 if(!current)return []
 const cx=Math.floor(car.x/cell),cz=Math.floor(car.z/cell)
 const sin=Math.sin(car.yaw),cos=Math.cos(car.yaw)
 let score=Infinity,start:Point|null=null,from=-1,to=-1
 for(let x=cx-1;x<=cx+1;x++)for(let z=cz-1;z<=cz+1;z++){
  for(const i of localNodes.get(ck(x,z))??[]){
   const a=nodes[i]
   if(Math.abs(a.x-car.x)>19||Math.abs(a.z-car.z)>19)continue
   for(const e of a.edges){
    const b=nodes[e.to],dx=b.x-a.x,dz=b.z-a.z,d=Math.hypot(dx,dz)
    const alignment=(dx*sin-dz*cos)/d
    if(alignment<.35)continue
    const t=Math.max(0,Math.min(1,((car.x-a.x)*dx+(car.z-a.z)*dz)/(d*d)))
    const p={x:a.x+dx*t,z:a.z+dz*t},gap=Math.hypot(car.x-p.x,car.z-p.z)
    const cost=gap+5*(1-alignment)
    if(gap>10||cost>=score||!(e.clear??=clearSegment(a,b))||!clearSegment(car,p))continue
    score=cost;start=p;from=i;to=e.to
   }
  }
 }
 if(!start)return []
 const line=[start],seen=new Set([from])
 let remaining=range
 while(to>=0&&!seen.has(to)&&remaining>0&&line.length<80){
  const a=nodes[from],b=nodes[to],p=line[line.length-1]
  seen.add(to)
  const d=Math.hypot(b.x-p.x,b.z-p.z)
  if(d>.01){
   const k=Math.min(1,remaining/d)
   line.push({x:p.x+(b.x-p.x)*k,z:p.z+(b.z-p.z)*k})
   remaining-=d
  }
  const heading=Math.atan2(b.x-a.x,a.z-b.z)
  from=to;to=-1
  let best=.67
  for(const e of b.edges){
   if(seen.has(e.to))continue
   const v=nodes[e.to],cos=Math.cos(Math.atan2(v.x-b.x,b.z-v.z)-heading)
   if(cos>best&&(e.clear??=clearSegment(b,v))){best=cos;to=e.to}
  }
 }
 return line
}
function snap(p:Point){
 let best=-1,bd=12**2
 for(let i=0;i<nodes.length;i++){const d=(nodes[i].x-p.x)**2+(nodes[i].z-p.z)**2;if(d<bd&&clearSegment(p,nodes[i])){bd=d;best=i}}
 return best
}
/** Shortest drivable route between two points as a polyline, or null if they are not connected. */
export function route(from:Point,to:Point):Point[]|null{
 if(!current)return null
 const a=snap(from),b=snap(to)
 if(a<0||b<0)return null
 const dist=new Float64Array(nodes.length).fill(Infinity),prev=new Int32Array(nodes.length).fill(-1),done=new Uint8Array(nodes.length)
 dist[a]=0
 const heap:[number,number][]=[[0,a]]
 const push=(it:[number,number])=>{heap.push(it);let i=heap.length-1;while(i>0){const p=(i-1)>>1;if(heap[p][0]<=heap[i][0])break;[heap[p],heap[i]]=[heap[i],heap[p]];i=p}}
 const pop=()=>{const top=heap[0],last=heap.pop()!;if(heap.length){heap[0]=last;let i=0;for(;;){const l=2*i+1,r=l+1;let m=i;if(l<heap.length&&heap[l][0]<heap[m][0])m=l;if(r<heap.length&&heap[r][0]<heap[m][0])m=r;if(m===i)break;[heap[m],heap[i]]=[heap[i],heap[m]];i=m}}return top}
 while(heap.length){
 const [d,u]=pop()
 if(done[u])continue
 done[u]=1
 if(u===b)break
 for(const e of nodes[u].edges){
  const nd=d+e.d
  if(nd>=dist[e.to])continue
  e.clear??=clearSegment(nodes[u],nodes[e.to])
  if(e.clear){dist[e.to]=nd;prev[e.to]=u;push([nd,e.to])}
 }
 }
 if(!isFinite(dist[b]))return null
 const out:Point[]=[]
 for(let i=b;i>=0;i=prev[i])out.push({x:nodes[i].x,z:nodes[i].z})
 out.reverse()
 // Avoid a short reverse towards the nearest node when already on its outgoing edge.
 if(out.length>1&&clearSegment(from,out[1]))out.shift()
 if(out.length>1&&clearSegment(out[out.length-2],to))out.pop()
 return [{x:from.x,z:from.z},...out,{x:to.x,z:to.z}]
}
