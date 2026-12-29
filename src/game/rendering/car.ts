import * as T from 'three'
function profile(pts:number[][],width:number,bevel:number){
 const sh=new T.Shape();pts.forEach(([u,y],i)=>i?sh.lineTo(u,y):sh.moveTo(u,y));sh.closePath()
 const g=new T.ExtrudeGeometry(sh,{depth:width-bevel*2,bevelEnabled:true,bevelSize:bevel,bevelThickness:bevel,bevelSegments:4,curveSegments:8})
 g.translate(0,0,-(width-bevel*2)/2);return g
}
export function carMesh(color:string){
 const g=new T.Group()
 const paintMat=new T.MeshPhysicalMaterial({color,metalness:.55,roughness:.28,clearcoat:1,clearcoatRoughness:.08})
 const glass=new T.MeshPhysicalMaterial({color:'#0b1226',metalness:.9,roughness:.05,clearcoat:1})
 const dark=new T.MeshStandardMaterial({color:'#07070d',roughness:.8})
 const body=new T.Mesh(profile([[-2.2,.32],[-2.28,.74],[-1.9,.96],[-1,1.02],[.5,.98],[1.5,.82],[2.15,.68],[2.28,.5],[2.2,.32]],1.9,.08),paintMat)
 body.rotation.y=Math.PI/2;g.add(body)
 const cabin=new T.Mesh(profile([[-1.25,.98],[-.75,1.48],[.25,1.5],[.95,1.02]],1.52,.07),glass)
 cabin.rotation.y=Math.PI/2;g.add(cabin)
 const roof=new T.Mesh(profile([[-.8,1.47],[-.7,1.52],[.2,1.54],[.3,1.47]],1.4,.05),paintMat)
 roof.rotation.y=Math.PI/2;g.add(roof)
 const under=new T.Mesh(new T.BoxGeometry(1.8,.18,4.3),dark);under.position.y=.3;g.add(under)
 for(const s of [-1,1]){
 const win=new T.Mesh(new T.BoxGeometry(.05,.08,1.9),paintMat);win.position.set(s*.93,.98,0);g.add(win)
 const mirror=new T.Mesh(new T.BoxGeometry(.22,.14,.12),paintMat);mirror.position.set(s*1.0,1.1,-.75);g.add(mirror)
 const head=new T.Mesh(new T.BoxGeometry(.5,.12,.06),new T.MeshBasicMaterial({color:'#fff6d0'}));head.position.set(s*.65,.66,-2.26);g.add(head)
 const tail=new T.Mesh(new T.BoxGeometry(.55,.1,.06),new T.MeshBasicMaterial({color:'#ff1b3a'}));tail.position.set(s*.62,.76,2.28);g.add(tail)
 for(const z of [-1.4,1.4]){
 const w=new T.Group();w.position.set(s*.92,.37,z);w.userData.wheel=true
 const tire=new T.Mesh(new T.CylinderGeometry(.37,.37,.28,28),new T.MeshStandardMaterial({color:'#0c0c10',roughness:.9}));tire.rotation.z=Math.PI/2;w.add(tire)
 const rim=new T.Mesh(new T.CylinderGeometry(.24,.24,.3,12),new T.MeshStandardMaterial({color:'#c9cfe0',metalness:.9,roughness:.25}));rim.rotation.z=Math.PI/2;w.add(rim)
 const spoke=new T.Mesh(new T.BoxGeometry(.32,.4,.07),dark);w.add(spoke)
 g.add(w)
 }
 }
 const strip=new T.Mesh(new T.BoxGeometry(1.4,.04,.06),new T.MeshBasicMaterial({color:'#ff1b3a'}));strip.position.set(0,.8,2.29);g.add(strip)
 const wing=new T.Mesh(new T.BoxGeometry(1.7,.06,.38),paintMat);wing.position.set(0,1.18,2.05);g.add(wing)
 for(const s of [-1,1]){const st=new T.Mesh(new T.BoxGeometry(.06,.2,.1),dark);st.position.set(s*.6,1.08,2.05);g.add(st)}
 const splitter=new T.Mesh(new T.BoxGeometry(1.95,.05,.3),dark);splitter.position.set(0,.3,-2.3);g.add(splitter)
 return g
}
