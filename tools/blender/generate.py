"""Run with python or blender -b -P tools/blender/generate.py."""
import json, math, struct, sys
from pathlib import Path

out = Path(__file__).resolve().parents[2] / 'public' / 'cars'
out.mkdir(parents=True, exist_ok=True)
manifest = {}
palette = dict(Paint='8844ff', Glass='192044', Rubber='101022', Alloy='b9bed6',
               Brake='ff124a', Lamp='cfffff', Cabin='222338', Trim='363451')

def generate(name, length, height, back, width):
    data = bytearray()
    doc = dict(asset=dict(version='2.0'), scene=0, scenes=[dict(nodes=[])],
               nodes=[], meshes=[], accessors=[], bufferViews=[], materials=[])
    for label, rgb in palette.items():
        col = [(c/255)**2.2 for c in bytes.fromhex(rgb)]
        mat = dict(name=label, doubleSided=True, pbrMetallicRoughness=dict(
            baseColorFactor=col+[.34 if label=='Glass' else 1], metallicFactor=.18, roughnessFactor=.38))
        if label=='Glass':
            mat['alphaMode']='BLEND'
        if label in ('Brake','Lamp'):
            mat['emissiveFactor']=col
        doc['materials'].append(mat)

    def part(label, mat, verts, faces, pos=(0,0,0), parent=None):
        idx=len(doc['nodes'])
        node=dict(name=label, translation=pos)
        doc['nodes'].append(node)
        if parent is None:
            doc['scenes'][0]['nodes'].append(idx)
        else:
            doc['nodes'][parent].setdefault('children',[]).append(idx)
        if not verts:
            return idx
        points=[verts[k] for face in faces for j in range(1,len(face)-1)
                for k in (face[0],face[j],face[j+1])]
        m=len(doc['meshes'])
        doc['bufferViews'].append(dict(buffer=0,byteOffset=len(data),byteLength=12*len(points)))
        doc['accessors'].append(dict(bufferView=m,componentType=5126,count=len(points),type='VEC3',
                                     min=list(map(min,zip(*points))),max=list(map(max,zip(*points)))))
        for p in points:
            data.extend(struct.pack('<fff',*p))
        doc['meshes'].append(dict(primitives=[dict(attributes=dict(POSITION=m),material=list(palette).index(mat))]))
        node['mesh']=m
        return idx

    def loft(label,mat,rings,pos=(0,0,0),parent=None):
        n=len(rings[0])
        last=(len(rings)-1)*n
        faces=[list(reversed(range(n))),list(range(last,last+n))]
        for i in range(last):
            j=i+1 if (i+1)%n else i+1-n
            faces.append((i,j,j+n,i+n))
        return part(label,mat,sum(rings,[]),faces,pos,parent)

    def box(label,mat,pos,w,h,d,parent=None):
        return loft(label,mat,[[(x*w/2,y*h/2,z*d/2) for x,y in [(-1,-1),(1,-1),(1,1),(-1,1)]] for z in (-1,1)],pos,parent)

    def ring(z,w,b,t):
        return [(-w,b,z),(w,b,z),(w,t-.1,z),(w*.87,t,z),(-w*.87,t,z),(-w,t-.1,z)]
    l=length/2
    loft('Shell','Paint',[ring(z* l,width*w,b,t) for z,w,b,t in
        [(-1,.88,.25,.62),(-.74,1,.19,.85),(-.43,.97,.17,.94),(.32,.98,.17,.92),(.74,1,.18,.95),(1,.94,.28,.88)]])
    def canopy(y,w,a,b):
        return [(-w,y,a),(-w,y,b),(w,y,b),(w,y,a)]
    loft('Windshield','Glass',[canopy(.91,.85,-1.04,l*back),canopy(height,.68,-.28,l*back-.51)])
    box('Roof','Paint',(0,height,l*back/2-.395),1.39,.065,l*back-.21)
    box('Dashboard','Cabin',(0,.955,-.83),1.54,.11,.32)
    for s in [-1,1]:
        tag='Left' if s<0 else 'Right'
        box('Seat'+tag,'Cabin',(.4*s,1.08,.46),.48,.37,.16)
        box('Mirror'+tag,'Paint',(1.015*s,1,-.65),.27,.12,.21)
        box('Sill'+tag,'Rubber',(s*width,.2,0),.1,.13,2.42)
        box('Headlight'+tag,'Lamp',(s*.57,.506,-l),.52,.094,.035)
        for i in range(3):
            box('Taillight'+tag+str(i),'Brake',(.59*s,.59+.077*i,l+.03),.56,.043,.034)
        box('Exhaust'+tag,'Alloy',(.67*s,.29,l),.24,.09,.12)
        for front in [True,False]:
            suffix=tag+('Front' if front else 'Rear')
            pivot=part('Pivot'+suffix,'',[],[],(width*.93*s,.375,l*(-.63 if front else .63)))
            rings=[[(x,.374*math.cos(i*math.pi/16),.374*math.sin(i*math.pi/16)) for i in range(32)] for x in [-.15,.15]]
            wheel=loft('Wheel'+suffix,'Rubber',rings,parent=pivot)
            for i in range(5):
                spoke=box('Spoke'+suffix+str(i),'Alloy',(s*.156,0,0),.025,.57,.035,wheel)
                doc['nodes'][spoke]['rotation']=[math.sin(i*.314),0,0,math.cos(i*.314)]
    box('RearTrim','Rubber',(0,.65,l),1.8,.31,.04)
    box('Plate','Alloy',(0,.48,l+.025),.41,.13,.05)
    box('Diffuser','Rubber',(0,.24,l-.1),1.8,.14,.21)
    if name!='kite':
        for s in [-1,1]:
            box('Strut'+str(s),'Trim',(s*.66,1,l-.25),.06,.26,.19)
        box('Spoiler','Rubber',(0,1.13,l-.25),2.07,.06,.27)
    steering=part('Steering','',[],[],(-.39,1.04,-.555))
    for i in range(16):
        a=i*math.pi/8
        j=box('Rim'+str(i),'Rubber',(.179*math.cos(a),.179*math.sin(a),0),.045,.08,.045,steering)
        doc['nodes'][j]['rotation']=[0,0,math.sin(a/2),math.cos(a/2)]
    box('Hub','Trim',(0,0,0),.32,.04,.04,steering)
    for s in [-1,1]:
        box('Glove'+str(s),'Paint',(.18*s,0,.03),.09,.13,.1,steering)
    doc['buffers']=[dict(byteLength=len(data))]
    raw=json.dumps(doc,separators=(',',':')).encode()
    raw+=b' '*(-len(raw)%4)
    path=out/(name+'.glb')
    path.write_bytes(struct.pack('<4sIII4s',b'glTF',2,28+len(raw)+len(data),len(raw),b'JSON')+raw+struct.pack('<I4s',len(data),b'BIN\0')+data)
    manifest[name]=dict(lengthMeters=length, triangles=len(data)//36,parts=len(doc['nodes']))
    if 'bpy' in sys.modules:
        import bpy
        bpy.ops.wm.read_factory_settings(use_empty=True)
        bpy.ops.import_scene.gltf(filepath=str(path))
        bpy.ops.export_scene.gltf(filepath=str(path),export_format='GLB')

generate('vela',4.6,1.39,.76,1)
generate('kite',3.9,1.55,.95,.94)
generate('orion',4.48,1.32,.71,1.04)
generate('rook',4.98,1.44,.84,1.07)
(out/'manifest.json').write_text(json.dumps(manifest,indent=2))
print(manifest)

