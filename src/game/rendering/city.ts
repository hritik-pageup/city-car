import * as T from 'three'
import {roads,nearest,colors,pose,gates,width} from '../world/roads'
function texture(w:number,h:number,draw:(c:CanvasRenderingContext2D)=>void){
 const el=document.createElement('canvas');el.width=w;el.height=h
 draw(el.getContext('2d')!)
 const t=new T.CanvasTexture(el);t.colorSpace=T.SRGBColorSpace;return t
}
function district(x:number){return x < -300?1:x>300?2:0}
export function city(route:number){
 const scene=new T.Group()
 let seed=12
 const rand=()=> (seed=seed*16807%2147483647)/2147483647
 const cube=new T.BoxGeometry(),plane=new T.PlaneGeometry()
 const solid=new T.MeshBasicMaterial()
 const asphalt=texture(512,512,c=>{
 c.fillStyle='#4a4a4f';c.fillRect(0,0,512,512)
 for(let i=0;i<26000;i++){
 const v=40+Math.floor(rand()*75);c.fillStyle='rgb('+v+','+v+','+(v+4)+')';c.fillRect(rand()*512,rand()*512,rand()*2.5+1,rand()*2.5+1)}
 c.strokeStyle='#00000055';c.lineWidth=1.2
 for(let i=0;i<14;i++){let x=rand()*512,y=rand()*512;c.beginPath();c.moveTo(x,y);for(let k=0;k<7;k++){x+=rand()*30-15;y+=rand()*22;c.lineTo(x,y)}c.stroke()}
 })
 asphalt.wrapS=asphalt.wrapT=T.RepeatWrapping;asphalt.repeat.set(300,300);asphalt.anisotropy=2
 const ground=new T.Mesh(plane,new T.MeshBasicMaterial({map:asphalt}))
 ground.rotation.x=-Math.PI/2;ground.scale.setScalar(2500);scene.add(ground)
 const light=texture(128,128,c=>{
 const g=c.createRadialGradient(64,64,0,64,64,64)
 g.addColorStop(0,'white');g.addColorStop(.28,'#ffffff88');g.addColorStop(1,'#ffffff00')
 c.fillStyle=g;c.fillRect(0,0,128,128)
 })
 const wet=new T.MeshBasicMaterial({map:light,transparent:true,depthWrite:false,blending:T.AdditiveBlending,opacity:.06})
 const signs=['हृतिक स्वीट्स','RAAJ STORE','अभिनव मेडिकल','RATNESH CLOTH','OM मिष्ठान','JABALPUR CHAAT','नर्मदा होटल','SADAR BAZAAR','पान भंडार','HRITIK AUTO','रत्नेश टेलर्स','ABHINAV CYCLES']

 const walls=['#d9a77a','#ecdcb4','#c96b4c','#e6bd54','#8fb7b0','#dc92a4','#f2ecdf','#b9855e']
 const accent=['#d94a38','#1f6f4a','#ff7a1a','#2457a6']
 const font='"Nirmala UI","Segoe UI",Arial'
 const floors=walls.map((wall,i)=>new T.MeshBasicMaterial({map:texture(256,256,c=>{
 c.fillStyle=wall;c.fillRect(0,0,256,256)
 for(let k=0;k<1800;k++){c.fillStyle=rand()<.5?'#ffffff14':'#00000014';c.fillRect(rand()*256,rand()*256,rand()*4+1,rand()*4+1)}
 const g=c.createLinearGradient(0,0,0,256);g.addColorStop(0,'#00000030');g.addColorStop(.25,'#00000000');g.addColorStop(1,'#00000022');c.fillStyle=g;c.fillRect(0,0,256,256)
 c.fillStyle='#00000040';c.fillRect(0,246,256,10);c.fillStyle='#ffffff30';c.fillRect(0,244,256,3)
 const wx=70,wy=40,ww=116,wh=140
 c.fillStyle='#00000030';c.fillRect(wx-8,wy-6,ww+16,wh+20)
 c.fillStyle=i%2?'#f4eee2':'#4a3426';c.fillRect(wx-6,wy-6,ww+12,wh+8)
 const gl=c.createLinearGradient(0,wy,0,wy+wh);gl.addColorStop(0,'#8fb1cc');gl.addColorStop(.5,'#3c4f68');gl.addColorStop(1,'#1f2736')
 c.fillStyle=gl;c.fillRect(wx,wy,ww,wh)
 c.fillStyle='#ffffff22';c.beginPath();c.moveTo(wx,wy+wh*.5);c.lineTo(wx+ww*.6,wy);c.lineTo(wx+ww,wy);c.lineTo(wx,wy+wh*.85);c.fill()
 c.fillStyle=i%2?'#f4eee2':'#4a3426';c.fillRect(wx+ww/2-2,wy,4,wh);c.fillRect(wx,wy+wh*.45,ww,4)
 if(i%3===0){c.fillStyle=['#e8d5a0','#d98c8c','#9bb7d4'][i%3+Math.floor(rand()*2)];c.fillRect(wx,wy,ww/2-2,wh*.7)}
 c.fillStyle='#e9e2d4';c.fillRect(wx-12,wy+wh+2,ww+24,8)
 c.fillStyle='#00000035';c.fillRect(wx-12,wy+wh+10,ww+24,4)
 c.fillStyle='#0000001c';c.fillRect(wx+10,wy+wh+14,10,80);c.fillRect(wx+ww-26,wy+wh+14,6,60)
 if(rand()<.5){c.fillStyle='#d8d8d6';c.fillRect(8,150,46,34);c.fillStyle='#8a8a88';c.fillRect(12,156,38,3);c.fillRect(12,164,38,3);c.fillRect(12,172,38,3)}
 if(rand()<.4){c.strokeStyle='#2c2c2c';c.lineWidth=3;c.beginPath();c.moveTo(wx-14,wy+wh+30);c.lineTo(wx+ww+14,wy+wh+30);c.stroke();for(let x=wx-12;x<=wx+ww+12;x+=14){c.beginPath();c.moveTo(x,wy+wh+30);c.lineTo(x,wy+wh+8);c.stroke()}}
 })}))
 const shops=[0,1,2,3,4,5].map(i=>new T.MeshBasicMaterial({map:texture(256,256,c=>{
 c.fillStyle=walls[(i*2+1)%walls.length];c.fillRect(0,0,256,256)
 c.fillStyle='#00000030';c.fillRect(0,0,256,10)
 c.fillStyle='#4a4742';c.fillRect(0,236,256,20)
 c.fillStyle='#00000055';c.fillRect(14,44,228,194)
 if(i%3===0){ // rolled shutter
 c.fillStyle='#8d9096';c.fillRect(20,50,216,184)
 for(let y=54;y<232;y+=7){c.fillStyle='#00000030';c.fillRect(20,y,216,2);c.fillStyle='#ffffff25';c.fillRect(20,y+2,216,1)}
 c.fillStyle='#555';c.fillRect(110,216,36,8)
 }else{ // open shop with goods
 c.fillStyle='#17140f';c.fillRect(20,50,216,184)
 const cols=['#b5483f','#c9a43a','#5f8f4e','#c9792f','#7d5a8c','#4f7fae']
 for(let r=0;r<4;r++){const y=62+r*34;c.fillStyle='#5a4631';c.fillRect(22,y+26,212,4)
 let x=24;while(x<226){const bw=10+Math.floor(rand()*18);c.fillStyle=cols[Math.floor(rand()*6)];c.fillRect(x,y+4+Math.floor(rand()*6),bw-2,22-Math.floor(rand()*6));x+=bw}}
 c.fillStyle='#6d4c2f';c.fillRect(14,200,228,36);c.fillStyle='#00000030';c.fillRect(14,200,228,4)
 c.fillStyle='#ffd98a55';c.fillRect(20,50,216,12)
 if(i%3===1){c.fillStyle='#cfcfcf';c.beginPath();c.arc(128,150,20,0,7);c.fill()}
 }
 c.fillStyle='#f4eee2';c.fillRect(8,44,12,194);c.fillRect(236,44,12,194);c.fillRect(8,40,240,8)
 })}))
 const boards=signs.map((label,i)=>new T.MeshBasicMaterial({map:texture(512,100,c=>{
 const t=accent[i%4]
 c.fillStyle=t;c.fillRect(0,0,512,100);c.fillStyle='#ffffff';c.fillRect(0,0,512,6);c.fillRect(0,94,512,6)
 c.fillStyle='#00000030';c.fillRect(0,6,512,10)
 c.font='900 58px '+font;c.textAlign='center';c.textBaseline='middle';c.fillStyle='#fff6dc'
 c.shadowColor='#00000080';c.shadowBlur=4;c.shadowOffsetY=3
 c.fillText(label,256,54,480)
 c.shadowBlur=0;c.fillStyle='#ffe9a0'
 for(let x=12;x<512;x+=32){c.beginPath();c.arc(x,12,2.6,0,7);c.fill()}
 })}))
 // Pack all wall, storefront and sign artwork into two textures. The
 // instance colour carries the tile number, keeping each cell to four draws.
 const tiles=new Map<T.Material,{material:T.Material,tile:number}>()
 function atlas(entries:T.MeshBasicMaterial[],columns:number,rows:number,repeat:boolean){
  const {width:w,height:h}=entries[0].map!.image as HTMLCanvasElement
  const map=texture(columns*w,rows*h,c=>entries.forEach((m,i)=>{
   c.drawImage(m.map!.image as HTMLCanvasElement,(i%columns)*w,(rows-1-Math.floor(i/columns))*h)
  }))
  map.anisotropy=2
  const material=new T.MeshBasicMaterial({map})
  material.customProgramCacheKey=()=>repeat?'facades':'signs'
  material.onBeforeCompile=sh=>{
   sh.vertexShader='varying vec2 tile;varying float shade;\n'+sh.vertexShader.replace('#include <color_vertex>',`
    vColor=vec4(1.);
    tile=vec2(mod(instanceColor.r,${columns}.),floor(instanceColor.r/${columns}.));
    shade=1.;
    ${repeat?`vec3 sc=vec3(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz),length(instanceMatrix[2].xyz));
    float hs=abs(normal.x)>.5?sc.z:sc.x;
    vMapUv*=abs(normal.y)>.5?vec2(sc.x,sc.z)/5.5:vec2(hs/5.5,sc.y/3.4);
    shade=mix(.55,1.,smoothstep(0.,6.,(instanceMatrix*vec4(position,1.)).y));`:''}
   `)
   sh.fragmentShader='varying vec2 tile;varying float shade;\n'+sh.fragmentShader.replace('#include <map_fragment>',`
    vec2 cellSize=1./vec2(${columns}.,${rows}.);
    vec2 local=clamp(fract(vMapUv),.008,.992);
    diffuseColor*=textureGrad(map,(tile+local)*cellSize,dFdx(vMapUv)*cellSize,dFdy(vMapUv)*cellSize);
    diffuseColor.rgb*=shade;
   `)
  }
  entries.forEach((m,i)=>tiles.set(m,{material,tile:i}))
 }
 atlas([...floors,...shops],4,4,true)
 atlas(boards,3,4,false)
 const span=120
 const cells=new Map<number,T.Group>()
 const batches=new Map<string,{group:T.Group,geo:T.BufferGeometry,mat:T.Material,items:[T.Matrix4,string|number][]}>()
 const obj=new T.Object3D()
 function add(x:number,y:number,z:number,w:number,h:number,d:number,color:string,yaw=0,mat:T.Material=solid,flat=false){
 const entry=tiles.get(mat)
 if(entry)mat=entry.material
 const cx=Math.floor(x/span),cz=Math.floor(z/span),id=cx*100+cz
 if(!cells.has(id)){const g=new T.Group();cells.set(id,g);scene.add(g);g.userData={x:(cx+.5)*span,z:(cz+.5)*span}}
 const key=id+'-'+mat.id+'-'+flat
 if(!batches.has(key))batches.set(key,{group:cells.get(id)!,geo:flat?plane:cube,mat,items:[]})
 obj.position.set(x,y,z);obj.rotation.set(flat?-Math.PI/2:0,-yaw,0,'YXZ');obj.scale.set(w,flat?d:h,flat?1:d);obj.updateMatrix()
 batches.get(key)!.items.push([obj.matrix.clone(),entry?.tile??color])
 }
 for(let x=-888;x<=888;x+=24)for(let z=-888;z<=888;z+=24){
 const dist=nearest({x,z}).d
 if(dist<30|| (x< -510&&x> -660&&Math.abs(z)<420))continue
 const id=district(x),floorsN=Math.max(3,Math.round((16+rand()**2*[130,78,36][id])/3.4))
 const height=floorsN*3.4,w=17+rand()*5,d=17+rand()*5
 const part=Math.floor(rand()*walls.length),shop=Math.floor(rand()*6),sign=id*4+Math.floor(rand()*4)
 const tier=height>45
 const mainH=tier?Math.round(height*.62/3.4)*3.4:height
 add(x,1.7,z,w,3.4,d,'white',0,shops[shop])
 add(x,3.4+(mainH-3.4)/2,z,w,mainH-3.4,d,'white',0,floors[part])
 let top=mainH
 if(tier){
 add(x,mainH+.15,z,w+.6,.3,d+.6,'#d9d2c4')
 const w2=w*.72,d2=d*.72,h2=height-mainH
 add(x,mainH+.3+h2/2,z,w2,h2,d2,'white',0,floors[(part+3)%walls.length]);top=mainH+.3+h2
 add(x,top+.3,z,w2+.5,.6,d2+.5,'#8a8379')
 }else add(x,top+.3,z,w+.6,.6,d+.6,'#8a8379')
 for(let b=0;b<4;b++){
 const nx=b===2?1:b===3?-1:0,nz=b===0?1:b===1?-1:0
 const yaw=b===0?0:b===1?Math.PI:b===2?-Math.PI/2:Math.PI/2,len=nx?d:w,off=(nx?w:d)/2
 add(x+nx*(off+.12),3.7,z+nz*(off+.12),len*.92,1.05,.18,'white',yaw,boards[(sign+b)%boards.length])
 add(x+nx*(off+.9),2.9,z+nz*(off+.9),nx?1.8:len*.9,.14,nx?len*.9:1.8,['#d94a38','#1f6f4a','#e6b800','#2457a6'][(shop+b)%4])
 }
 if(rand()<.6)add(x+w*.25,top+2.2,z-d*.2,4,3.6,4,'#1d1d1d')
 if(rand()<.5)add(x-w*.25,top+1.6,z+d*.2,3,2.4,3,'#b8b2a4')
 if(rand()<.2){add(x,top+6,z,.4,12,.4,'#555');add(x,top+12,z,.8,.8,.8,'#ff7a1a')}
 }
 for(const [line,r] of roads.entries())for(let i=0;i<r.length-1;i++){
 const {x,z,yaw}=pose(r,i+.5),tint=colors[district(x)]
 function place(offset:number,y:number,w:number,h:number,d:number,col:string,angle=0,mat=solid,flat=false){
 const u=x+offset*Math.cos(yaw),v=z+offset*Math.sin(yaw)
 add(u,y,v,w,h,d,col,yaw+angle,mat,flat)
 }
 if(i%2===0)place(0,.018,.16,.01,3,'#f4f1e6')
 if(line===route&&i%4===0)for(const s of [-1,1])place(s*.68,.036,.34,.02,2.1,'#ffb02e',-s*.77)
 for(const s of [-1,1]){
 const u=x+s*14*Math.cos(yaw),v=z+s*14*Math.sin(yaw)
 if(nearest({x:u,z:v}).d<12)continue
 place(s*11.8,.018,.19,.02,5.2,'#f4f1e6')
 place(s*14.5,.12,3,.24,5.8,'#b9a58a')
 place(s*13,.26,.22,.15,5.3,i%2?'#d94a38':'#f2eee6')
 if(i%5===0){
 const lamp='#ffd9a0'
 place(s*13.2,4,.16,8,.16,'#4a4a4a')
 place(s*11.7,8,3.2,.19,.28,'#4a4a4a')
 place(s*10.9,7.87,1.8,.12,.42,lamp)
 place(s*10,.047,12,1,24,lamp,0,wet,true)
 for(let j=0;j<6;j++)place(s*(6+rand()*5),.048,.18+rand(),1,4+rand()*13,lamp,0,wet,true)
 }else if(i%7===0){
 place(s*15,1.6,.38,3,.39,'#444');place(s*15,4,2.5,3.4,2.6,'#2e7d4f')
 }
 if(i%22===6)for(let k=0;k<8;k++)place(s*(1+k*1.43),.02,.75,.01,3,'#e8e4da')
 }
 }
 // Quay water, bridge pylons and cable stays.
 add(-585,.012,0,95,.01,835,'#4a8791')
 for(let z=-404;z<405;z+=7)add(-586,.021,z,rand()*86,.01,.36,'#a9dbe0')
 add(-597,.028,0,159,.01,26,'#6b6660')
 add(-600,.029,0,26,.01,840,'#6b6660')
 for(let k=0;k<16;k++)add(-585+rand()*70-35,5,-380+rand()*760,5+rand()*5,10+rand()*6,6+rand()*5,'#f4f1ea')
 for(const x of [-627,-553])for(const s of [-1,1]){
 add(x,18,13*s,2,36,2,'#f2eee6')
 add(x,32,0,1,2,26,'#e5ddd0')
 for(let k=-32;k<=32;k+=2)add(x+k,17-.41*Math.abs(k),13*s,.11,33-.82*Math.abs(k),.11,'#ffb02e')
 }
 for(let i=0;i<30;i++)add(-552,13,140+i,.6,26,1,i%2?'#ff9f2e':'#ffd27a')
 // Barricades close every side road, so the circuit is the only way through.
 const circuit=roads[route]
 for(let i=0;i<circuit.length-1;i++){
  const p=pose(circuit,i+.5)
  for(const s of [-1,1]){
   const u=p.x+s*(width-.3)*Math.cos(p.yaw),v=p.z+s*(width-.3)*Math.sin(p.yaw)
   if(!roads.some((_,k)=>k!==route&&nearest({x:u,z:v},k).d<width+1))continue
   add(u,.55,v,.45,.8,4.6,i%2?'#d94a38':'#f2eee6',p.yaw)
   add(u,1.05,v,.14,.2,4.6,'#ffb02e',p.yaw)
  }
 }
 for(const {group,geo,mat,items} of batches.values()){
 const mesh=new T.InstancedMesh(geo,mat,items.length)
 items.forEach(([m,col],i)=>{mesh.setMatrixAt(i,m);mesh.setColorAt(i,typeof col==='number'?new T.Color(col,0,0):new T.Color(col))})
 mesh.castShadow=geo===cube
 mesh.computeBoundingSphere()
 mesh.matrixAutoUpdate=false
 group.add(mesh)
 }
 const arches=gates(route).map(({x,z,yaw},i)=>{
 const g=new T.Group();g.position.set(x,0,z);g.rotation.y=-yaw;scene.add(g)
 const mat=new T.MeshBasicMaterial({color:'#ff7a1a'})
 for(const s of [-1,1]){
 const post=new T.Mesh(cube,mat);post.position.set(s*13,3.5,0);post.scale.set(.42,7,.5);g.add(post)
 }
 const bar=new T.Mesh(cube,mat);bar.position.y=7;bar.scale.set(26.4,1.8,.5);g.add(bar)
 const label=new T.Mesh(plane,new T.MeshBasicMaterial({map:texture(1024,128,c=>{
 c.fillStyle='#1a1410';c.fillRect(0,0,1024,128);c.font='italic 1000 80px Arial';c.fillStyle='white';c.textAlign='center'
 c.fillText(['START / FINISH · HRITIK MARG','CHECKPOINT 1 · RAAJ MARG','CHECKPOINT 2 · ABHINAV MARG','CHECKPOINT 3 · HRITIK MARG'][i],512,92,980)
 })}))
 label.position.set(0,7,.27);label.scale.set(18,1.55,1);g.add(label)
 const stripe=new T.Mesh(cube,mat);stripe.position.y=.054;stripe.scale.set(18,.02,.36);g.add(stripe)
 return mat
 })
 const sky=new T.Mesh(new T.SphereGeometry(380,32,32),new T.ShaderMaterial({
 side:T.BackSide,depthWrite:false,uniforms:{t:{value:0},storm:{value:0},flash:{value:0}},
 vertexShader:'varying vec3 p; void main(){p=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
 fragmentShader:`varying vec3 p;uniform float t;uniform float storm,flash;void main(){
 vec3 d=normalize(p);float h=max(0.,d.y);
 float cloud=sin(d.x*6.+t*.05+sin(d.z*11.+h*15.))*sin(h*18.+d.z*9.+t*.04);
 vec3 col=mix(vec3(.98,.84,.62),vec3(.27,.56,.9),smoothstep(-.02,.55,h+.05*cloud));
 float r=length(d-normalize(vec3(.17,.34,-1.)));
 col+=vec3(.5,.35,.1)*smoothstep(.35,0.,r);
 if(r<.05)col=vec3(1.,.97,.8);
 vec3 grey=mix(vec3(.52,.55,.6),vec3(.2,.23,.29),smoothstep(0.,.5,h))+cloud*.05;
 col=mix(col,grey*(storm>1.5?.7:1.),min(storm,1.))+flash*.6;
 gl_FragColor=vec4(col,1.);}`
 }));scene.add(sky)
 const shadow=new T.Mesh(plane,new T.MeshBasicMaterial({color:0,map:light,transparent:true,opacity:.96}));shadow.rotation.x=-Math.PI/2;shadow.scale.set(5,8,1);scene.add(shadow)
 function update(x:number,z:number,t:number,next:number,weather:number,quality:number,flash=0){
 sky.material.uniforms.storm.value=weather;sky.material.uniforms.flash.value=flash
 const reach=[155,235,390][quality]+span*.72
 for(const g of cells.values())g.visible=(g.userData.x-x)**2+(g.userData.z-z)**2<reach*reach
 wet.visible=quality>0&&weather>0
 arches.forEach((m,i)=>m.color.set(i===next?'#2fd37a':'#ff7a1a'))
 shadow.position.set(x,.07,z);sky.position.set(x,0,z);sky.material.uniforms.t.value=t
 wet.opacity=weather?[.08,.14,.2][quality]:.02
 }
 return {scene,update,shadow}
}