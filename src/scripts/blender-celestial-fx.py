"""From repo root run blender -b -P src/scripts/blender-celestial-fx.py.
Columns: Warden, Seraph, Cherub. Rows: windup, discharge, contact.
The engine samples the same scale, spin and emission curves as this file.
"""
import bpy, math, random, json
from pathlib import Path
from math import sin, cos, tau
from mathutils import Vector

bpy.ops.wm.read_factory_settings(use_empty=True)
scene=bpy.context.scene
scene.frame_end=31
scene.render.fps=30
scene.world=bpy.data.worlds.new("Midnight")
scene.world.color=(.006,.009,.022)
export={}
with bpy.data.libraries.load(str(Path('assets/models/celestial.blend').resolve()),link=False) as (source,target):
    target.collections=['Storm Warden','Blink Seraph','Null Cherub']
models=target.collections
rng=random.Random(69)

def polar(a,r,z=0):
    return Vector((cos(a)*r,sin(a)*r,z))

def stroke(path,width,tone=1,taper=False):
    base=len(verts)
    for j,p in enumerate(path):
        tangent=path[min(len(path)-1,j+1)]-path[max(0,j-1)]
        normal=Vector((-tangent.y,tangent.x,0)).normalized()
        f=j/(len(path)-1)
        weight=(.08+.92*sin(math.pi*f)**.6) if taper else 1
        for side in [-1,1]:
            verts.append(tuple(p+normal*width*weight*side*.5))
            levels.append(tone)
        if j:
            n=base+2*j
            faces.extend([(n-2,n-1,n),(n,n-1,n+1)])

def arc(r,start,length,w,tone=1,z=0,segments=32):
    stroke([polar(start+length*i/segments,r,z) for i in range(segments+1)],w,tone)

def bolt(a,r,span,width):
    line=[polar(a+rng.uniform(-.112,.112),r+span*i/11,rng.uniform(-.045,.045)) for i in range(12)]
    stroke(line,width*3,.18,True)
    stroke(line,width,1.8,True)
    for j in (4,7):
        branch=[line[j]]+[line[j]+polar(a+.83+rng.uniform(-.24,.24),span*k*.077) for k in range(1,5)]
        stroke(branch,width*.53,.94,True)

for col,(name,color) in enumerate([('warden',(.11,.56,1)),('seraph',(.64,.18,1)),('cherub',(.03,1,.62))]):
    group=bpy.data.collections.new(name.title())
    scene.collection.children.link(group)
    for row,phase in enumerate(['charge','release','hit']):
        verts,faces,levels=[],[],[]
        key=name+'_'+phase
        if name=='warden':
            for i in range([7,13,6][row]):
                a=tau*i/[7,13,6][row]
                bolt(a,.23 if row==0 else .034,rng.uniform(.54,1),.024 if row!=1 else .015)
            if row!=2:
                for j in range(8):
                    arc(.53,j*tau/8,.58,.021,1.1)
                    arc(.58,j*tau/8,.29,.009,.74)
        elif name=='seraph':
            # Paired split ribbons along a vertical rift and its glass splinters.
            for side in [-1,1]:
                for j in range(3):
                    curve=[Vector((side*(.035+j*.084+sin(i*math.pi/24)*(.19+j*.05))+.17*(i/12-1),
                                   (i/12-1)*(1.12-j*.09),.13*sin(i*.26))) for i in range(25)]
                    stroke(curve,.054-j*.012,1.45-j*.48,True)
            for j in range([9,24,15][row]):
                a=j*2.4
                p=polar(a,rng.uniform(.32,.84),rng.uniform(-.2,.2))
                stroke([p,p+polar(a+.19,.14),p+polar(a+.52,rng.uniform(.22,.49))],rng.uniform(.027,.094),1.3,True)
            if row==2:
                for j in range(5): bolt(j*tau/5,.02,.48,.012)
        else:
            for j in range([3,5,2][row]):
                for k in range(6):
                    arc(.32+j*.156,k*tau/6+j*.11,.94,.025 if j%2==0 else .012,1.4-j*.18,j*.033,12)
            for j in range(6):
                center=polar(j*tau/6,.69,.068)
                stroke([center+polar(i*tau/6,.192) for i in range(7)],.017,1.2)
            if row==2:
                for j in range(6):
                    stroke([polar(j*tau/6,.1),polar(j*tau/6+.18,.33),polar(j*tau/6,.62)],.02,1.8,True)
        if row==2:
            for j in range(18):
                a=j*2.39996
                r=rng.uniform(.18,.78)
                stroke([polar(a,r,.02),polar(a,r+.12,.12),polar(a,r+.24,.18)],.035,1.95,True)
        mesh=bpy.data.meshes.new(key)
        mesh.from_pydata(verts,[],faces)
        obj=bpy.data.objects.new(key,mesh)
        group.objects.link(obj)
        x,y=(col-1)*3.6,(1-row)*3.55
        body=bpy.data.objects.new(key+' | bind pose',None)
        body.instance_type='COLLECTION'
        body.instance_collection=models[col]
        body.rotation_euler.x=-tau/4
        body.location=(x-(col-1)*3.5,y-.18,-.54)
        group.objects.link(body)
        obj.location=(x-(.5 if row==2 else 0),y+(.24 if row==2 else 0),0)
        mat=bpy.data.materials.new(key)
        mat.diffuse_color=(*color,1)
        mat.use_nodes=True
        nodes=mat.node_tree.nodes
        out=nodes.get('Material Output')
        emission=nodes.new('ShaderNodeEmission')
        emission.inputs[0].default_value=(*color,1)
        mat.node_tree.links.new(emission.outputs[0],out.inputs[0])
        mesh.materials.append(mat)
        spin=[.94,.21,-1.04][col]
        keys=[[(1,1.24,.18),(19,.85,.64),(28,.58,1),(31,.48,1)],
              [(1,.12,1),(6,.52,.97),(19,.89,.55),(31,1,0)],
              [(1,.19,1),(5,.67,1),(13,.89,.63),(31,1,0)]][row]
        for frame,size,power in keys:
            preview=size*([.64 if col!=1 else 1.23,1.28,.49][row])
            obj.scale=(preview,preview,preview)
            obj.rotation_euler.z=spin*(frame-1)/30
            obj.keyframe_insert('scale',frame=frame)
            obj.keyframe_insert('rotation_euler',frame=frame)
            emission.inputs[1].default_value=power*3
            emission.inputs[1].keyframe_insert('default_value',frame=frame)
        frames=[]
        for t in range(1,32):
            scene.frame_set(t)
            frames.append([round(v,4) for v in (obj.scale.x/[.64 if col!=1 else 1.23,1.28,.49][row],obj.rotation_euler.z,emission.inputs[1].default_value/3)])
        export[key]=dict(position=[round(c,4) for v in verts for c in v],index=[i for f in faces for i in f],
                         levels=[round(v,3) for v in levels],frames=frames)
scene.frame_set(10)
camera=bpy.data.objects.new('Effects review',bpy.data.cameras.new('Orthographic'))
scene.collection.objects.link(camera)
camera.location=(0,0,15)
camera.data.type='ORTHO'
camera.data.ortho_scale=11
scene.camera=camera
scene.render.resolution_x=scene.render.resolution_y=1440
sun=bpy.data.objects.new('Key',bpy.data.lights.new('Key','SUN'))
sun.rotation_euler=(.3,-.4,0)
sun.data.energy=3
scene.collection.objects.link(sun)
for area in bpy.context.screen.areas:
    if area.type=='VIEW_3D':
        v=area.spaces.active
        v.region_3d.view_rotation=(1,0,0,0)
        v.region_3d.view_perspective='ORTHO'
        v.region_3d.view_distance=12
        v.overlay.show_overlays=False
        v.shading.color_type='MATERIAL'
        v.shading.light='FLAT'
        v.shading.background_type='VIEWPORT'
        v.shading.background_color=(.006,.009,.022)
Path('src/modules/celestial_fx_data.ts').write_text('// Generated by blender-celestial-fx.py\nexport const fxData: Record<string,{position:number[],index:number[],levels:number[],frames:number[][]}> = '+json.dumps(export,separators=(',',':'))+';\n')
bpy.context.preferences.filepaths.save_version=0
bpy.ops.wm.save_as_mainfile(filepath=str(Path('assets/models/celestial-fx.blend').resolve()))
