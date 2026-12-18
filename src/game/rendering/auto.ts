import * as T from 'three'
// Three-wheeler auto rickshaw (BS6 style): olive body, yellow trim, black canopy, single front wheel.
// Car frame: +y up, front is -z, origin on the ground between the wheels.
function slab(pts:number[][],width:number,bevel:number){
 // pts are [forward, height]; extruded across the vehicle width.
 const sh=new T.Shape();pts.forEach(([u,y],i)=>i?sh.lineTo(u,y):sh.moveTo(u,y));sh.closePath()
 const g=new T.ExtrudeGeometry(sh,{depth:width-bevel*2,bevelEnabled:true,bevelSize:bevel,bevelThickness:bevel,bevelSegments:3,curveSegments:8})
 g.translate(0,0,-(width-bevel*2)/2)
 return g
}
export function autoMesh(color:string){
 const g=new T.Group()
 const body=new T.MeshStandardMaterial({color,metalness:.25,roughness:.5})
 const yellow=new T.MeshStandardMaterial({color:'#f2b705',roughness:.45})
 const canvas=new T.MeshStandardMaterial({color:'#15150f',roughness:.95})
 const dark=new T.MeshStandardMaterial({color:'#1a1a1a',roughness:.8})
 const seat=new T.MeshStandardMaterial({color:'#2a1d16',roughness:.9})
 const glass=new T.MeshPhysicalMaterial({color:'#a9d0e6',transparent:true,opacity:.42,roughness:.05,side:T.DoubleSide})
 const chrome=new T.MeshStandardMaterial({color:'#cfd4dc',metalness:.9,roughness:.25})
 const box=(w:number,h:number,d:number,x:number,y:number,z:number,m:T.Material)=>{
 const o=new T.Mesh(new T.BoxGeometry(w,h,d),m);o.position.set(x,y,z);g.add(o);return o
 }
 // Profiles use u = distance forward; rotation.y=-PI/2 maps u -> -z.
 const prof=(pts:number[][],w:number,b:number,m:T.Material)=>{const o=new T.Mesh(slab(pts,w,b),m);o.rotation.y=-Math.PI/2;g.add(o);return o}
 box(1.0,.1,2.35,0,.38,-.1,dark)
 // Front cowl and nose around the single front wheel.
 prof([[.62,.45],[.66,1.04],[.95,1.13],[1.45,1.02],[1.62,.78],[1.56,.45]],.95,.05,body)
 box(.99,.05,.95,0,1.12,-1.02,yellow)
 box(.5,.07,.1,0,.5,-1.64,yellow) // bumper
 // Side panels, trim, rear engine cover with grille.
 for(const s of [-1,1]){
 box(.06,.42,1.35,s*.62,.6,.3,body)
 box(.075,.045,1.35,s*.62,.83,.3,yellow)
 box(.06,.3,.5,s*.62,.7,-.55,body)
 }
 box(1.3,.58,.7,0,.67,1.05,body)
 box(.74,.3,.04,0,.72,1.41,dark)
 for(let i=0;i<5;i++)box(.7,.012,.045,0,.62+i*.06,1.415,chrome)
 for(const s of [-1,1])box(.1,.18,.05,s*.5,.9,1.41,new T.MeshBasicMaterial({color:'#e01b2c'}))
 // Passenger bench.
 box(1.15,.2,.55,0,.84,.75,seat)
 box(1.15,.5,.1,0,1.12,1.04,seat)
 // Windshield, frame and pillars.
 const wind=box(.94,.62,.02,0,1.45,-.6,glass);wind.rotation.x=.16
 for(const s of [-1,1]){
 const f=box(.05,.66,.05,s*.49,1.43,-.6,yellow);f.rotation.x=.16
 box(.05,.75,.05,s*.62,1.4,.0,yellow)
 box(.05,.78,.05,s*.64,1.42,1.28,canvas)
 const stalk=box(.2,.03,.03,s*.6,1.1,-.62,dark);stalk.rotation.z=s*.3
 box(.06,.1,.03,s*.7,1.14,-.62,dark)
 }
 const top=box(.98,.06,.05,0,1.76,-.55,yellow);top.rotation.x=.12
 // Black canvas roof, sloping up from the front.
 prof([[.62,1.66],[.55,1.76],[.1,1.84],[-.7,1.86],[-1.3,1.82],[-1.46,1.64]],1.34,.04,canvas)
 // Handlebar and dash.
 box(.62,.045,.045,0,1.16,-.42,dark);box(.05,.3,.05,0,1.0,-.5,dark)
 // Headlamp.
 const lamp=new T.Mesh(new T.CylinderGeometry(.12,.12,.08,24),new T.MeshBasicMaterial({color:'#fff3c4'}))
 lamp.rotation.x=Math.PI/2;lamp.position.set(0,.84,-1.63);g.add(lamp)
 const ring=new T.Mesh(new T.TorusGeometry(.125,.018,8,24),chrome);ring.position.set(0,.84,-1.64);g.add(ring)
 // Wheels: one front, two rear.
 const wheel=(x:number,z:number)=>{
 const w=new T.Group();w.position.set(x,.27,z)
 const tire=new T.Mesh(new T.CylinderGeometry(.27,.27,.17,28),new T.MeshStandardMaterial({color:'#0e0e10',roughness:.95}));tire.rotation.z=Math.PI/2;w.add(tire)
 const rim=new T.Mesh(new T.CylinderGeometry(.16,.16,.19,12),chrome);rim.rotation.z=Math.PI/2;w.add(rim)
 g.add(w)
 }
 wheel(0,-1.35);wheel(-.64,.8);wheel(.64,.8)
 box(.05,.5,.05,0,.55,-1.33,dark) // fork
 box(.34,.05,.7,0,.66,-1.36,body) // front fender
 for(const s of [-1,1])box(.2,.04,.6,s*.64,.6,.8,dark) // rear mudguards
 return g
}
