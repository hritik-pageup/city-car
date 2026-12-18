import type {Point} from './roads'
// Real-world map data from OpenStreetMap (the same road/building data Google Maps users see on the ground).
// Local frame: metres, origin at the chosen location, +x east, -z north (matches the game's yaw convention).
export const REAL=3
export const RADIUS=500
export type Road={pts:Point[],width:number,rank:number,drive:boolean}
export type Building={pts:Point[],h:number}
export type Area={pts:Point[],kind:'park'|'water'}
export type RealMap={name:string,lat:number,lng:number,roads:Road[],buildings:Building[],areas:Area[]}
let current:RealMap|null=null
export const getMap=()=>current
const widths:Record<string,[number,number]>={motorway:[16,5],trunk:[15,5],primary:[13,4],secondary:[11,3],tertiary:[9,2],unclassified:[8,1],residential:[8,1],living_street:[6,1],service:[5,0],track:[4,0],pedestrian:[5,0],footway:[2.5,0],path:[2,0],cycleway:[2.5,0],steps:[2,0]}
const noDrive=new Set(['footway','path','cycleway','steps','pedestrian','track'])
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
export async function load(place:Place):Promise<RealMap>{
 const {lat,lng}=place,a=`(around:${RADIUS},${lat},${lng})`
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
 const map:RealMap={name:place.name,lat,lng,roads:[],buildings:[],areas:[]}
 let seed=7;const rand=()=>(seed=seed*16807%2147483647)/2147483647
 for(const w of ways){
 if(w.type!=='way'||!w.geometry||w.geometry.length<2||!w.tags)continue
 const t=w.tags,pts=conv(w.geometry)
 if(t.highway){
 const [width,rank]=widths[t.highway]||[6,0]
 map.roads.push({pts,width:t.lanes?Math.max(width,+t.lanes*3.2):width,rank,drive:!noDrive.has(t.highway)&&t.access!=='private'})
 }else if(t.building&&pts.length>=4){
 const h=parseFloat(t.height)||(+t['building:levels']||0)*3.3||(t.building==='house'||t.building==='residential'?6:7+rand()*rand()*30)
 map.buildings.push({pts:pts.slice(0,-1),h})
 }else if(pts.length>=4){
 map.areas.push({pts:pts.slice(0,-1),kind:t.natural==='water'||t.waterway?'water':'park'})
 }
 }
 if(!map.roads.some(r=>r.drive))throw new Error('No drivable roads found there. Try a spot inside a town or city.')
 index(map)
 current=map
 return map
}

// Spatial lookup (32 m cells) for building collision.
const cell=32
let grid=new Map<number,Building[]>()
const ck=(cx:number,cz:number)=>cx*100003+cz
function index(map:RealMap){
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
