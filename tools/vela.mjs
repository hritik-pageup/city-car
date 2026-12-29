// Original Vela GT. Dimensions in metres, nose along -Z. Run node tools/vela.mjs.
import * as T from 'three'
import {mergeGeometries} from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import {GLTFExporter} from 'three/examples/jsm/exporters/GLTFExporter.js'
import {writeFileSync} from 'node:fs'
globalThis.FileReader=class {
 async readAsArrayBuffer(blob){this.result=await blob.arrayBuffer();this.onloadend()}
}
const {sin,cos,abs,sqrt,exp,PI}=Math, tau=2*PI
const mix=(a,b,t)=>a+(b-a)*t
const bell=(x,r)=>exp(-((x/r)**2))
const surface=new Map()
function finish(name,color,metalness=0,roughness=.45,lit=false){
 const m=new T.MeshStandardMaterial({name,color,metalness,roughness,side:T.DoubleSide})
 if(lit)m.emissive.set(color)
 surface.set(name,m)
 return m
}
surface.set('Paint',new T.MeshPhysicalMaterial({name:'Paint',color:0xdb273a,metalness:.62,roughness:.24,clearcoat:1,clearcoatRoughness:.08,side:T.DoubleSide}))
finish('Carbon',0x191d24,.35,.38)
finish('Well',0x08090b,0,.86)
finish('Instrument',0x0a111b,.16,.2)
finish('Leather',0x472a24,0,.64)
finish('Inlay',0xc16038,0,.55)
finish('Alloy',0xcbd1da,.9,.22)
finish('Graphite',0x464953,.78,.32)
finish('Disc',0x898881,.8,.43)
finish('Caliper',0xffad0d,.34,.23)
finish('Rubber',0x232427,0,.76)
finish('Tread',0x101115,0,.85)
Object.assign(finish('Glass',0x213646,.25,.08),{transparent:true,opacity:.5,depthWrite:false})
for(const [name,col] of Object.entries({LED:0xdaefff,Brake:0xff0920,Reverse:0xffffff,Left:0xff8000,Right:0xff8000}))finish(name,col,.15,.18,true)
// Approximate ambient visibility from a hemisphere of orthographic depth maps.
// Bake it into vertex colour once, avoiding a screen-space pass during the race.
function bakeVisibility(lod){
 lod.updateMatrixWorld()
 const points=[],meshes=[]
 const a=new T.Vector3(),b=a.clone(),c=a.clone()
 lod.traverse(mesh=>{
  if(!mesh.isMesh||mesh.material.transparent||mesh.material.emissive.getHex())return
  const g=mesh.geometry,vertices=g.attributes.position,indices=g.index.array
  const pos=vertices.clone().applyMatrix4(mesh.matrixWorld)
  meshes.push({pos,colors:g.attributes.color,visible:new Uint8Array(pos.count)})
  for(let i=0;i<indices.length;i+=3){
   a.fromBufferAttribute(pos,indices[i]);b.fromBufferAttribute(pos,indices[i+1]);c.fromBufferAttribute(pos,indices[i+2])
   const n=Math.ceil(Math.max(a.distanceTo(b),a.distanceTo(c),b.distanceTo(c))/.023)||1
   for(let j=0;j<=n;j++)for(let k=0;k<=n-j;k++){
    const u=j/n,v=k/n,w=1-u-v
    points.push(a.x*u+b.x*v+c.x*w,a.y*u+b.y*v+c.y*w,a.z*u+b.z*v+c.z*w)
   }
  }
 })
 const count=20,size=256,depth=new Float32Array(size*size)
 for(let i=0;i<count;i++){
  const azimuth=i*2.39996,sy=(i+.5)/count,cy=sqrt(1-sy*sy),sx=sin(azimuth),cx=cos(azimuth)
  const pixel=(x,y,z)=>Math.floor(128+39*(x*cx-z*sx))+size*Math.floor(128+39*(y*cy-(x*sx+z*cx)*sy))
  const distance=(x,y,z)=>y*sy+(x*sx+z*cx)*cy
  depth.fill(-Infinity)
  for(let k=0;k<points.length;k+=3){
   const x=points[k],y=points[k+1],z=points[k+2],p=pixel(x,y,z)
   depth[p]=Math.max(depth[p],distance(x,y,z))
  }
  for(const {pos,visible} of meshes)for(let k=0;k<pos.count;k++){
   const x=pos.getX(k),y=pos.getY(k),z=pos.getZ(k)
   if(depth[pixel(x,y,z)]<distance(x,y,z)+.044)visible[k]++
  }
 }
 for(const {colors,visible} of meshes)for(let i=0;i<visible.length;i++){
  const shade=colors.getX(i)*(.54+.46*Math.min(1,visible[i]/11))
  colors.setXYZ(i,shade,shade,shade)
 }
}
const root=new T.Group()
function group(name,parent=root,x=0,y=0,z=0){
 const obj=new T.Group();obj.name=name;obj.position.set(x,y,z);parent.add(obj);return obj
}
for(const high of [true,false]){
 const lod=group(high?'Detail':'Distance'),body=group('Coachwork',lod)
 let parent=body
 const batches=new Map()
 // Stitch indexed parametric patches and batch by articulated part and finish.
 function patch(mat,n,m,fn){
  const id=parent.uuid+mat
  if(!batches.has(id))batches.set(id,{parent,mat,pos:[],index:[],uv:[],colors:[]})
  const {pos,index,uv,colors}=batches.get(id)
  for(let i=0;i<=n;i++)for(let j=0;j<=m;j++){
   const a=pos.length/3,b=a+m+1,[x,y,z,ao=1]=fn(i/n,j/m)
   pos.push(x,y,z);uv.push(i/n,j/m);colors.push(ao,ao,ao)
   if(i<n&&j<m)index.push(a,b,b+1,a,b+1,a+1)
  }
 }
 function sweep(mat,pts,r,ry=r,closed=false){
  const curve=new T.CatmullRomCurve3(pts.map(p=>new T.Vector3(...p)),closed)
  const n=Math.max(2,(pts.length-1)*(high?5:mat==='Brake'||mat==='LED'?4:1))
  const frame=curve.computeFrenetFrames(n,closed)
  patch(mat,n,high?8:4,(t,v)=>{
   const i=Math.round(n*t)
   return curve.getPointAt(t).addScaledVector(frame.normals[i],cos(v*tau)*r).addScaledVector(frame.binormals[i],sin(v*tau)*ry).toArray()
  })
 }
 function cushion(mat,x,y,z,w,h,d,p=.7,tilt=0){
  const f=t=>Math.sign(t)*abs(t)**p
  patch(mat,high?24:10,high?12:5,(u,v)=>{
   const a=tau*u,b=PI*(v-.5),j=f(sin(b))
   return [x+w*f(cos(a)*cos(b)),y+h*j,z+d*f(sin(a)*cos(b))+tilt*j,.75+.25*v]
  })
 }
 const samples=(n,fn)=>Array.from({length:n+1},(_,i)=>fn(i/n))
 // Width, centreline and fender heights interpolated along the wheelbase.
 const stations=[[-2.32,.79,.55,.56],[-2.23,.908,.637,.665],[-1.94,.98,.705,.803],[-1.38,1,.78,.925],[-.92,.965,.835,.897],[-.49,.944,.85,.884],[.25,.947,.844,.903],[.84,.99,.864,.96],[1.38,1.034,.897,1.009],[1.9,1.012,.933,.979],[2.21,.96,.944,.935],[2.31,.895,.897,.86]]
 function loft(z,k){
  let i=0;while(i<stations.length-2&&stations[i+1][0]<z)i++
  const a=stations[i],b=stations[i+1],d=b[0]-a[0],t=(z-a[0])/d
  const slope=i=>{const l=stations[Math.max(0,i-1)],r=stations[Math.min(stations.length-1,i+1)];return (r[k]-l[k])/(r[0]-l[0])}
  return mix(a[k],b[k],t*t*(3-2*t))+d*t*(1-t)*((1-t)*slope(i)-t*slope(i+1))
 }
 const width=z=>loft(z,1),arch=z=>abs(abs(z)-1.38)
 function deck(z,u){
  const q=abs(u),h=loft(z,2),f=loft(z,3)
  return [width(z)*u,h+(f-h)*q*q*(3-2*q)-.072*q**22+.017*bell(q-.71,.077)*bell(z+1.35,.69),z,1-.2*q**12]
 }
 function flank(s,z,t){
  const a=arch(z),bottom=.158+(.202+sqrt(Math.max(0,.412**2-a*a)))*Math.min(1,Math.max(0,(.45-a)/.038))
  const inset=.042*t+.047*sin(t*PI)**2*bell(z,.83)+.054*bell(t-.65,.23)*bell(z-.72,.41)
  return [s*(width(z)-inset+.013*sin(t*PI*2)),mix(deck(z,1)[1],bottom,t),z,1-.44*t-.18*bell(t-.65,.17)]
 }
 const N=high?200:90
 patch('Paint',N,high?52:18,(t,v)=>{
  const p=deck(mix(-2.32,2.31,t),2*v-1)
  const lip=T.MathUtils.smoothstep(p[2],-.9,-.58)*(1-T.MathUtils.smoothstep(p[2],.87,1.25))
  p[1]-=.52*lip*(1-T.MathUtils.smoothstep(abs(p[0]),.73,.82))
  return p
 })
 for(const s of [-1,1]){
  const signal=s===1?'Right':'Left'
  patch('Paint',N,high?18:6,(t,v)=>flank(s,mix(-2.32,2.31,t),v))
  patch('Well',N,2,(t,v)=>{const [x,y,z]=flank(s,mix(-2.32,2.31,t),1);return [x*(1-.55*v),y-.035*v,z]})
  for(const z of [-1.38,1.38]){
   patch('Well',high?48:20,2,(t,v)=>[s*mix(.64,.94,v),.36+.41*sin(t*PI),z+.41*cos(t*PI)])
   sweep('Paint',samples(24,t=>flank(s,z+.45*cos(t*PI),1)),.012)
  }
  sweep('Carbon',[[s*.92,.16,-.97],[s*.976,.119,-.79],[s*.975,.119,.76],[s*.96,.18,.96]],.038,.054)
  const seam=(z,t)=>{const p=flank(s,z,t);p[0]+=s*.004;return p}
  sweep('Well',[seam(-.81,.01),seam(-.79,.57),seam(-.63,.86),seam(.34,.87),seam(.66,.65),seam(.79,.02)],.005)
  cushion('Graphite',s*.968,.778,.535,.014,.016,.094)
  sweep('Carbon',[seam(.51,.69),seam(.79,.49),seam(.915,.3),seam(.84,.68),seam(.51,.69)],.023)
  sweep('Well',samples(10,t=>deck(-2.25+t*1.29,s*(.49+.21*t))),.005)
  // Mirror stalk, sculpted cap, glass and repeater.
  sweep('Carbon',[[s*.805,.893,-.676],[s*.953,.97,-.68],[s*1.07,1.006,-.648]],.026)
  cushion('Paint',s*1.055,1.022,-.653,.126,.059,.093)
  cushion('Alloy',s*1.055,1.022,-.563,.101,.044,.019)
  cushion(signal,s*1.09,1.022,-.737,.072,.007,.01)
 }
 // Windscreen, roof and fastback share a continuous cambered crown.
 const cabin=t=>[-1.048+2.64*t,.876+.49*Math.pow(Math.max(0,sin(t*PI)),1.17)+.045*sin(t*tau),.842-.207*sin(PI*t)]
 const crown=(t,u)=>{const [z,h,w]=cabin(t);return [u*w,h-.042*u*u,z+.092*u*u*cos(t*PI)]}
 for(const [a,b,mat] of [[0,.31,'Glass'],[.31,.624,'Paint'],[.624,1,'Glass']]){
  patch(mat,high?30:12,high?34:14,(t,v)=>crown(mix(a,b,t),2*v-1))
  sweep('Carbon',samples(12,u=>crown(a,2*u-1)),.012)
 }
 for(const s of [-1,1]){
  const side=(t,v)=>{const [x,y,z]=crown(t,s);return [mix(x,s*(.854+.039*t),v)+s*.022*sin(v*PI),mix(y,deck(z,.88)[1]-.012,v),z]}
  for(const [a,b,mat] of [[0,.099,'Paint'],[.099,.568,'Glass'],[.568,.6,'Carbon'],[.6,.762,'Glass'],[.762,1,'Paint']])
   patch(mat,high?23:10,8,(t,v)=>side(mix(a,b,t),v))
  sweep('Paint',samples(22,t=>crown(t,s)),.031)
  sweep('Carbon',samples(22,t=>{const [x,y,z]=crown(t,s);return [x-.019*s,y-.018,z]}),.03)
  sweep('Carbon',samples(20,t=>side(t,1)),.017)
  sweep('Carbon',samples(15,t=>side(.1+t*.655,.076)),.009)
  // Bolstered bucket seats with shoulder inserts and piping.
  const x=s*.396
  cushion('Leather',x,.947,.415,.274,.306,.091,.58,.088)
  cushion('Inlay',x,.937,.33,.171,.217,.032,.58,.068)
  cushion('Carbon',x,1.144,.397,.114,.033,.031)
  for(const q of [-1,1])sweep('Leather',[[x+q*.218,.805,.18],[x+q*.226,.987,.233],[x+q*.181,1.138,.374]],.061)
  if(high)for(let i=0;i<6;i++)sweep('Leather',[[x-.142,.89+i*.036,.27+i*.011],[x+.142,.89+i*.036,.27+i*.011]],.004)
 }
 // Headliner and leather dash extend to the bases of the pillars.
 patch('Well',high?28:10,high?20:8,(t,v)=>{const [x,y,z]=crown(.31+t*.314,2*v-1);return [x,y-.008,z]})
 patch('Well',high?30:8,high?22:8,(t,v)=>{
  const z=-.94+.457*t,x=(2*v-1)*.843
  return [x,Math.max(.867,deck(z,x/width(z))[1]+.009),z]
 })
 cushion('Well',0,.696,-.621,.779,.157,.166,.52)
 for(const side of [-1,1]){
  cushion('Well',side*.79,.649,-.029,.066,.247,.675,.42)
  sweep('Leather',[[side*.75,.89,-.661],[side*.756,.889,-.3],[side*.762,.884,.403]],.018)
  sweep('Alloy',[[side*.734,.797,-.37],[side*.722,.762,-.31],[side*.726,.762,-.152]],.009)
 }
 // Dashboard with recessed digital binnacle and a stitched brow.
 cushion('Well',0,.862,-.72,.766,.090,.237,.52)
 cushion('Carbon',-.396,.943,-.68,.199,.084,.135,.5)
 sweep('Leather',[[-.723,.92,-.52],[-.61,.95,-.54],[-.545,1.018,-.596],[-.396,1.035,-.61],[-.247,1.018,-.596],[-.156,.941,-.5],[.59,.926,-.532]],.009)
 patch('Instrument',20,2,(u,v)=>[-.396+.306*(u-.5),1.008-.078*v,-.53+.018*(2*u-1)**2+.022*v])
 // Passenger air outlets, console, switch rail and aluminium paddle shifters.
 for(const x of [-.661,.02,.606]){
  cushion('Graphite',x,.904,-.499,.077,.03,.014,.5)
  for(const y of [.895,.905,.915])sweep('Well',[[x-.066,y,-.481],[x+.066,y,-.481]],.0035)
 }
 for(let j=0;j<5;j++)cushion('Alloy',-.083+.041*j,.868,-.473,.014,.006,.008)
 for(const s of [-1,1])sweep('Graphite',[[-.396+s*.097,.811,-.427],[-.396+s*.115,.882,-.448],[-.396+s*.091,.924,-.459]],.011)
 parent=group('Steering',body,-.396,.814,-.343)
 sweep('Well',samples(36,t=>[.159*cos(t*tau),Math.min(.131,Math.max(-.127,.152*sin(t*tau))),0]),.018,.019,true)
 sweep('Inlay',[[0,.113,0],[0,.131,.018],[0,.148,0]],.005)
 cushion('Carbon',0,0,.003,.063,.047,.032)
 for(const s of [-1,1]){
  sweep('Graphite',[[s*.154,.022,0],[s*.087,.009,.008],[s*.049,0,.008]],.017)
  sweep('Alloy',[[s*.114,.022,.016],[s*.067,.01,.024],[s*.048,.005,.026]],.003)
  sweep('Graphite',[[s*.029,-.031,0],[s*.056,-.117,0]],.011)
  cushion('Well',s*.084,.008,.022,.017,.009,.003)
  cushion('Alloy',s*.084,.008,.026,.005,.004,.002)
 }
 sweep('Alloy',[[-.019,.011,.036],[0,-.012,.037],[.019,.011,.036]],.003)
 parent=body
 for(const s of [-1,1]){
  const pivot=[s<0?-.66:.035,.921,-1.012]
  parent=group('Wiper',body,...pivot)
  sweep('Carbon',[[0,.018,-.007],[.21,.017,.006],[.36,.02,.009]],.009)
  sweep('Well',[[.074,.019,.003],[.34,.025,.006],[.64,.019,.009]],.012)
 }
 parent=body
 // Recessed fascias, splitters, lamp signatures and diffuser.
 for(const dir of [-1,1]){
  const z=dir===1?2.31:-2.32
  patch('Paint',high?56:24,high?18:7,(t,v)=>{
   const [x,y]=deck(z,2*t-1)
   return [x*(1-.042/width(z)*v),mix(y,.158,v),z-dir*(.038*sin(v*PI)+.066*v)*(1-(2*t-1)**6),1-.5*v]
  })
  sweep('Carbon',samples(16,t=>[(2*t-1)*(width(z)+.044),.151,z+dir*(.052-.121*(2*t-1)**6)]),.033,.058)
 }
 cushion('Well',0,.356,-2.284,.48,.143,.085,.42)
 cushion('Carbon',0,.342,2.291,.857,.163,.062,.47)
 cushion('Well',0,.707,2.302,.897,.113,.066,.48)
 if(high)for(let i=-12;i<=12;i++)sweep('Graphite',[[i*.033,.253,-2.369],[i*.036,.446,-2.369]],.004)
 for(const s of [-1,1]){
  const signal=s===1?'Right':'Left'
  cushion('Well',s*.665,.353,-2.29,.136,.145,.065,.48)
  for(let j=0;j<3;j++)sweep('Graphite',[[s*.55,.29+j*.061,-2.351],[s*.765,.304+j*.063,-2.353]],.011)
  const head=[[s*.393,.554,-2.33],[s*.661,.568,-2.35],[s*.789,.612,-2.27],[s*.885,.709,-2.086]]
  sweep('Carbon',head,.06)
  sweep('LED',head.map(([x,y,z])=>[x,y+.028,z-.052]),.014)
  for(let j=0;j<4;j++)cushion('LED',s*(.48+.062*j),.552,-2.409,.019,.014,.011)
  sweep(signal,[[s*.724,.539,-2.371],[s*.804,.598,-2.313]],.012)
  const tail=[[s*.018,.771,2.37],[s*.491,.77,2.37],[s*.816,.777,2.36],[s*.875,.728,2.332],[s*.827,.677,2.358],[s*.437,.678,2.371]]
  sweep('Brake',tail,high?.016:.019)
  sweep(signal,[[s*.625,.717,2.372],[s*.816,.717,2.366]],.012)
  sweep('Reverse',[[s*.345,.715,2.371],[s*.458,.715,2.371]],.011)
  sweep('Carbon',[[s*.511,.937,1.89],[s*.517,1.048,2.088],[s*.514,1.11,2.075]],.031,.042)
  for(const offset of [0,.167]){
   const x=s*(.585+offset)
   patch('Alloy',high?40:18,high?8:4,(u,v)=>[x+(.078-.008*v)*sin(tau*u),.345+(.068-.008*v)*cos(tau*u),2.333+.089*sin(v*PI)])
   patch('Well',high?40:18,2,(u,v)=>[x+.068*v*sin(tau*u),.345+.058*v*cos(tau*u),2.393])
  }
  for(let k=0;k<3;k++)sweep('Graphite',[[s*(.14+k*.147),.128,2.04],[s*(.14+k*.147),.171,2.361],[s*(.14+k*.147),.289,2.366]],.014)
 }
 // Aerofoil and rear script.
 patch('Carbon',high?48:16,high?20:8,(t,u)=>{const x=t*2-1;return [.925*x,1.113+.042*x*x+.019*sin(u*tau)+.022*cos(u*tau),2.055+.147*cos(u*tau)-.105*x*x]})
 for(const s of [-1,1])cushion('Carbon',s*.921,1.156,1.96,.014,.069,.174,.55)
 sweep('Brake',[[-.258,1.105,2.199],[0,1.108,2.209],[.258,1.105,2.199]],.009)
 parent=group('Script',body)
 const letters=[[[0,1],[.5,0],[1,1]],[[1,1],[0,1],[0,0],[1,0]],[[0,1],[0,0],[1,0]],[[0,0],[.5,1],[1,0]]]
 letters.forEach((l,i)=>{for(let k=1;k<l.length;k++)sweep('Alloy',l.slice(k-1,k+1).map(([x,y])=>[(i-1.5)*.115+(x-.5)*.067,.534+y*.051,2.296]),.005)})
 sweep('Alloy',[[-.084,.56,2.296],[-.042,.56,2.296]],.005)
 sweep('Alloy',[[.154,.554,2.296],[.19,.554,2.296]],.005)
 // Shared wheel tooling. Uprights steer, calipers stay on the upright.
 for(const s of [-1,1])for(const end of [-1,1]){
  const hub=group('Upright',lod,s*.857,.36,end*1.38)
  parent=hub
  cushion('Caliper',s*.078,.012,end*.181,.037,.111,.049,.51)
  parent=group('Spinner',hub)
  function lathe(mat,profile){
   patch(mat,high?72:24,profile.length-1,(u,v)=>{
    const [x,r]=profile[Math.round(v*(profile.length-1))]
    return [s*x,r*sin(tau*u),r*cos(tau*u)]
   })
  }
  lathe('Rubber',[[-.13,.235],[-.144,.294],[-.134,.335],[-.117,.353],[-.099,.358],[.099,.358],[.118,.353],[.133,.339],[.14,.312],[.139,.286],[.126,.248]])
  lathe('Alloy',[[.101,.226],[.148,.242],[.146,.256],[.121,.261]])
  lathe('Graphite',[[.105,0],[.105,.061],[.064,.086],[.067,.228],[.124,.236]])
  lathe('Disc',[[.071,.077],[.071,.214]])
  lathe('Alloy',[[.151,0],[.151,.034],[.139,.042]])
  if(high){
   for(const x of [-.085,-.031,.031,.085])lathe('Tread',[[x-.004,.359],[x+.004,.359]])
   for(let j=0;j<52;j++)for(const q of [-1,1]){
    patch('Tread',4,1,(u,v)=>{const a=(j+.61*u+.17*v)*tau/52;return [q*(.01+.104*u),.359*sin(a),.359*cos(a)]})
    const a=(j+.2*q)*tau/52,r=.172+.016*q
    patch('Well',7,1,(u,v)=>[s*.072,r*sin(a)+.005*v*sin(u*tau),r*cos(a)+.005*v*cos(u*tau)])
   }
  }
  for(let j=0;j<5;j++){
   const a=j*tau/5
   cushion('Alloy',s*.148,.049*sin(a),.049*cos(a),.009,.009,.009)
   for(const q of [-1,1])patch('Alloy',high?12:3,high?10:4,(t,v)=>{
    const r=.031+.212*t,angle=a+.18*t+q*(.096+.134*t*t),w=(.016-.008*t)*cos(v*tau)
    return [s*(.134-.028*sin(t*PI)+.011*sin(v*tau)),r*sin(angle)+w*cos(angle),r*cos(angle)-w*sin(angle)]
   })
  }
 }
 let count=0
 for(const {mat,parent,pos,index,uv,colors} of batches.values()){
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(pos,3))
  if(mat==='Instrument')g.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  g.setAttribute('color',new T.Float32BufferAttribute(colors,3))
  g.setIndex(index);g.computeVertexNormals()
  const normals=g.attributes.normal
  for(let i=0;i<normals.count;i++)if(!normals.getX(i)&&!normals.getY(i)&&!normals.getZ(i))normals.setXYZ(i,0,1,0)
  const m=surface.get(mat);m.vertexColors=true
  const obj=new T.Mesh(g,m);obj.name=mat;parent.add(obj);count+=index.length/3
 }
 bakeVisibility(lod)
 lod.traverse(mesh=>{
  if(!mesh.isMesh)return
  const g=mesh.geometry,rgb=g.attributes.color
  const bytes=new Uint8Array(rgb.count*4).fill(255)
  for(let i=0;i<rgb.count;i++)bytes.fill(Math.round(rgb.getX(i)*255),4*i,4*i+3)
  g.setAttribute('color',new T.Uint8BufferAttribute(bytes,4,true))
 })
 console.log(lod.name,count,'triangles')
}
const bytes=await new GLTFExporter().parseAsync(root,{binary:true})
writeFileSync(new URL('../public/cars/vela-gt.glb',import.meta.url),new Uint8Array(bytes))
 // The race can fetch only the driving LOD on lower graphics settings.
 const driving=root.getObjectByName('Distance')
 // Bake the fixed trim colours into the driving mesh. Keep independent
 // transforms, wet rubber, paint, glass and functional lights intact.
 const trim=finish('Trim',0xffffff,.32,.44)
 trim.vertexColors=true
 const fixed=new Set(['Leather','Inlay','Carbon','Well','Graphite','Alloy','Disc'])
 const groups=[]
 driving.traverse(obj=>{if(obj.isGroup)groups.push(obj)})
 for(const group of groups){
  const parts=group.children.filter(m=>m.isMesh&&fixed.has(m.name))
  if(parts.length<2)continue
  for(const part of parts){
   const rgb=part.geometry.attributes.color,c=part.material.color
   for(let i=0;i<rgb.count;i++){
    const ao=rgb.getX(i)
    rgb.setXYZ(i,c.r*ao,c.g*ao,c.b*ao)
   }
   group.remove(part)
  }
  const merged=new T.Mesh(mergeGeometries(parts.map(p=>p.geometry),false),trim)
  merged.name='Trim';group.add(merged)
 }
 const lite=await new GLTFExporter().parseAsync(driving,{binary:true})
 writeFileSync(new URL('../public/cars/vela-drive.glb',import.meta.url),new Uint8Array(lite))
