import * as T from 'three'
import {mergeGeometries} from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import type {Point} from '../world/roads'
import type {RealMap} from '../world/realmap'

const walls=['#d8c7a8','#c9b8a0','#e4dccb','#b9a58a','#d1a98c','#bfc6c9','#e0c9a2','#a9b3b8']
function colored(g:T.BufferGeometry,col:(ny:number)=>T.Color){
 g.deleteAttribute('uv')
 const n=g.getAttribute('normal'),c=new Float32Array(n.count*3)
 for(let i=0;i<n.count;i++){const k=col(n.getY(i));c[i*3]=k.r;c[i*3+1]=k.g;c[i*3+2]=k.b}
 g.setAttribute('color',new T.BufferAttribute(c,3))
 return g
}
function ribbon(pts:Point[],w:number,y:number){
 const pos:number[]=[],idx:number[]=[]
 for(let i=0;i<pts.length;i++){
 const a=pts[Math.max(0,i-1)],b=pts[Math.min(pts.length-1,i+1)]
 let dx=b.x-a.x,dz=b.z-a.z;const l=Math.hypot(dx,dz)||1;dx/=l;dz/=l
 pos.push(pts[i].x-dz*w/2,y,pts[i].z+dx*w/2,pts[i].x+dz*w/2,y,pts[i].z-dx*w/2)
 if(i){const k=i*2;idx.push(k-2,k+1,k-1,k-2,k,k+1)}
 }
 const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(pos,3));g.setIndex(idx)
 g.computeVertexNormals();return g
}
function dashes(pts:Point[],len:number){
 const out:Point[][]=[];let n=0
 for(let i=0;i<pts.length-1;i++){
 const a=pts[i],b=pts[i+1],d=Math.hypot(b.x-a.x,b.z-a.z),k=Math.max(1,Math.round(d/len))
 for(let j=0;j<k;j++,n++)if(n%2===0)out.push([{x:a.x+(b.x-a.x)*j/k,z:a.z+(b.z-a.z)*j/k},{x:a.x+(b.x-a.x)*(j+1)/k,z:a.z+(b.z-a.z)*(j+1)/k}])
 }
 return out
}
export function realCity(map:RealMap){
 const scene=new T.Group()
 const flat=new T.MeshBasicMaterial({vertexColors:true,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1})
 const ground=new T.Mesh(new T.PlaneGeometry(1,1),new T.MeshBasicMaterial({color:'#9a9c84'}))
 ground.rotation.x=-Math.PI/2;ground.scale.setScalar(6000);scene.add(ground)

 // Roads, lowest class first so bigger roads draw over junctions.
 const asphalt=new T.Color('#4b4b50'),paint=new T.Color('#e9e6d8'),walk=new T.Color('#a8a396')
 // Spatial batches allow distant geometry to be culled by the camera.
 const chunks:T.Mesh[]=[]
 const cells=new Map<string,T.BufferGeometry[]>()
 function add(geometry:T.BufferGeometry){
  geometry.computeBoundingBox()
  const box=geometry.boundingBox!
  const key=Math.floor((box.min.x+box.max.x)/400)+','+Math.floor((box.min.z+box.max.z)/400)
  if(!cells.has(key))cells.set(key,[])
  cells.get(key)!.push(geometry)
 }
 function flush(material:T.Material,shadow=false){
  for(const batch of cells.values()){
   const mesh=new T.Mesh(mergeGeometries(batch,false)!,material)
   mesh.castShadow=shadow;mesh.matrixAutoUpdate=false
   mesh.geometry.computeBoundingSphere()
   chunks.push(mesh);scene.add(mesh)
  }
  cells.clear()
 }
 const solid=(g:T.BufferGeometry,c:T.Color)=>{
 const n=g.getAttribute('position').count,col=new Float32Array(n*3)
 for(let i=0;i<n;i++){col[i*3]=c.r;col[i*3+1]=c.g;col[i*3+2]=c.b}
 g.setAttribute('color',new T.BufferAttribute(col,3));g.deleteAttribute('normal');g.deleteAttribute('uv');return g
 }
 for(const a of map.areas){
 try{
 const sh=new T.Shape(a.pts.map(p=>new T.Vector2(p.x,-p.z)))
 const g=new T.ShapeGeometry(sh);g.rotateX(-Math.PI/2);g.translate(0,a.kind==='water'?.03:.02,0)
 add(solid(g,new T.Color(a.kind==='water'?'#5b93b8':'#7ea563')))
 }catch{}
 }
 const roads=[...map.roads].sort((a,b)=>a.rank-b.rank)
 roads.forEach((r,i)=>{
 const y=.05+r.rank*.012+(i%7)*.001
 add(solid(ribbon(r.pts,r.width,y),r.drive?asphalt:walk))
 if(r.drive&&r.width>=8)for(const seg of dashes(r.pts,5))add(solid(ribbon(seg,.22,y+.06),paint))
 })
 flush(flat)

 // Buildings extruded from real footprints.
 let seed=5;const rand=()=>(seed=seed*16807%2147483647)/2147483647

 for(const b of map.buildings){
 try{
 const sh=new T.Shape(b.pts.map(p=>new T.Vector2(p.x,-p.z)))
 const g=new T.ExtrudeGeometry(sh,{depth:b.h,bevelEnabled:false});g.rotateX(-Math.PI/2)
 const wall=new T.Color(walls[Math.floor(rand()*walls.length)]),roof=wall.clone().multiplyScalar(.62)
 add(colored(g,ny=>ny>.5?roof:wall))
 }catch{}
 }
 flush(new T.MeshLambertMaterial({vertexColors:true}),true)

 const el=document.createElement('canvas');el.width=el.height=128
 const c=el.getContext('2d')!,gr=c.createRadialGradient(64,64,0,64,64,64)
 gr.addColorStop(0,'white');gr.addColorStop(.28,'#ffffff88');gr.addColorStop(1,'#ffffff00');c.fillStyle=gr;c.fillRect(0,0,128,128)
 const shadow=new T.Mesh(new T.PlaneGeometry(),new T.MeshBasicMaterial({color:0,map:new T.CanvasTexture(el),transparent:true,opacity:.9,depthWrite:false}))
 shadow.rotation.x=-Math.PI/2;shadow.scale.set(5,8,1);scene.add(shadow)
 const sky=new T.Mesh(new T.SphereGeometry(380,32,32),new T.ShaderMaterial({
 side:T.BackSide,depthWrite:false,fog:false,uniforms:{storm:{value:0},flash:{value:0}},
 vertexShader:'varying vec3 p; void main(){p=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
 fragmentShader:`varying vec3 p;uniform float storm,flash;void main(){
 vec3 d=normalize(p);float h=max(0.,d.y);
 vec3 col=mix(vec3(.86,.9,.95),vec3(.3,.58,.92),smoothstep(0.,.55,h));
 float r=length(d-normalize(vec3(.3,.5,-1.)));
 col+=vec3(.4,.3,.1)*smoothstep(.4,0.,r);if(r<.04)col=vec3(1.,.98,.85);
 col=mix(col,mix(vec3(.52,.55,.6),vec3(.2,.23,.29),smoothstep(0.,.5,h))*(storm>1.5?.7:1.),min(storm,1.))+flash*.6;
 gl_FragColor=vec4(col,1.);}`
 }));scene.add(sky)
 // Navigation: glowing route line and a destination beacon.
 const routeMesh=new T.Mesh(new T.BufferGeometry(),new T.MeshBasicMaterial({color:'#19c8ff',transparent:true,opacity:.85,depthWrite:false,side:T.DoubleSide,polygonOffset:true,polygonOffsetFactor:-3,polygonOffsetUnits:-3}))
 routeMesh.frustumCulled=false;scene.add(routeMesh)
 function setRoute(pts:Point[]|null){routeMesh.geometry.dispose();routeMesh.geometry=pts&&pts.length>1?ribbon(pts,3,.3):new T.BufferGeometry()}
 if(map.dest){
 const beam=new T.Mesh(new T.CylinderGeometry(5,5,160,24,1,true),new T.MeshBasicMaterial({color:'#ff4d2e',transparent:true,opacity:.35,depthWrite:false,side:T.DoubleSide}))
 beam.position.set(map.dest.x,80,map.dest.z);scene.add(beam)
 const ring=new T.Mesh(new T.RingGeometry(7,9,40),new T.MeshBasicMaterial({color:'#ff4d2e',side:T.DoubleSide}))
 ring.rotation.x=-Math.PI/2;ring.position.set(map.dest.x,.4,map.dest.z);scene.add(ring)
 }
 function update(x:number,z:number,weather=0,flash=0,quality=1){
 for(const mesh of chunks){
  const {center,radius}=mesh.geometry.boundingSphere!
  const reach=radius+[155,235,520][quality]
  mesh.visible=(center.x-x)**2+(center.z-z)**2<=reach*reach
 }
 shadow.position.set(x,.2,z);sky.position.set(x,0,z)
 sky.material.uniforms.storm.value=weather;sky.material.uniforms.flash.value=flash
 }
 return {scene,update,shadow,setRoute}
}
