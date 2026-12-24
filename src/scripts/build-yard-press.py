"""Blender 5.3 background build. Coordinates are metres, Y up, +Z towards spawn."""
import bpy, bmesh, math
from mathutils import Vector, Matrix
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.context.preferences.filepaths.save_version = 0
bm = bmesh.new()
ink, teal, mint, brass, ivory, red, steel, lamp = range(8)
palette = [0x111b23, 0x20534e, 0x599189, 0xe09936, 0xffedbf, 0xc64424, 0x88959b, 0xffda76]

def pos(x,y,z):
    return Vector((x,-z,y))

def finish_part(v, c, bevel):
    faces = {f for p in v for f in p.link_faces}
    for f in faces:
        f.material_index = c
    if bevel:
        edges = {e for p in v for e in p.link_edges}
        bmesh.ops.bevel(bm, geom=list(edges), offset=bevel, segments=2, affect='EDGES', material=c)

def box(x,y,z,w,h,d,c,bevel=0,angle=0):
    transform = Matrix.Translation(pos(x,y,z)) @ Matrix.Rotation(angle,4,'Y') @ Matrix.Diagonal((w,d,h,1))
    finish_part(bmesh.ops.create_cube(bm,size=1,matrix=transform)['verts'],c,bevel)

def rod(a,b,r,c,n=10):
    a,b = pos(*a),pos(*b)
    m = Matrix.Translation((a+b)/2) @ (b-a).to_track_quat('Z','Y').to_matrix().to_4x4()
    finish_part(bmesh.ops.create_cone(bm,cap_ends=True,segments=n,radius1=r,radius2=r,depth=(b-a).length,matrix=m)['verts'],c,0)

def label(text,y,z,width):
    curve = bpy.data.curves.new(text,'FONT')
    curve.body, curve.align_x, curve.align_y = text,'CENTER','CENTER'
    curve.space_character,curve.extrude,curve.resolution_u = 1.09,.012,3
    obj = bpy.data.objects.new(text,curve)
    bpy.context.collection.objects.link(obj)
    bpy.context.view_layer.update()
    scale = width/obj.dimensions.x
    mesh = bpy.data.meshes.new_from_object(obj.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    mesh.transform(Matrix.Translation(pos(0,y,z)) @ Matrix.Rotation(math.pi/2,4,'X') @ Matrix.Scale(scale,4))
    for face in mesh.polygons:
        face.material_index = lamp
    bm.from_mesh(mesh)
    bpy.data.objects.remove(obj,do_unlink=True)

def export(name):
    bm.normal_update()
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.clear()
    obj = bpy.data.objects.new(name,mesh)
    bpy.context.collection.objects.link(obj)
    colors = mesh.color_attributes.new(name='Finish',type='BYTE_COLOR',domain='CORNER')
    groups = {}
    for face in mesh.polygons:
        c = face.material_index
        rgb = palette[c]
        for i in face.loop_indices:
            colors.data[i].color_srgb = tuple(((rgb >> k)&255)/255 for k in (16,8,0))+(1,)
        group = 'Pilot' if c==lamp else 'Alloy' if c in (brass,steel) else 'Enamel'
        if group not in groups:
            m = bpy.data.materials.new(group)
            m.use_nodes = True
            nodes = m.node_tree.nodes
            shader = nodes.get('Principled BSDF')
            attr = nodes.new('ShaderNodeVertexColor')
            attr.layer_name = 'Finish'
            m.node_tree.links.new(attr.outputs[0],shader.inputs['Base Color'])
            shader.inputs['Metallic'].default_value = .58 if group=='Alloy' else .12
            shader.inputs['Roughness'].default_value = .34 if group=='Alloy' else .51
            if group=='Pilot':
                shader.inputs['Emission Color'].default_value = (1,.58,.14,1)
                shader.inputs['Emission Strength'].default_value = .95
            groups[group] = len(mesh.materials)
            mesh.materials.append(m)
        face.material_index = groups[group]
    mesh.update()
    bpy.ops.object.select_all(action='DESELECT')
    obj.select_set(True)
    bpy.ops.export_scene.gltf(filepath=str(ROOT/'assets/world'/f'{name}.glb'),use_selection=True,
        export_animations=False,export_vertex_color='MATERIAL',export_texcoords=False)
    return obj

# Flared plinth, gasket, cast housing and recessed emitter collar.
for y,w,h,d,c,b in [(.09,2.08,.18,1.31,ink,.045),(.21,1.98,.09,1.23,steel,.022),
                     (.3,1.91,.12,1.18,teal,.03),(.37,1.88,.035,1.13,brass,.009),
                     (.45,1.46,.15,.95,ink,.028),(1.04,1.32,1.16,.79,teal,.075),
                     (1.61,1.44,.105,.92,brass,.03),(1.696,1.37,.09,.85,ink,.025)]:
    box(0,y,0,w,h,d,c,b)
for y,r,c in [(1.75,.39,steel),(1.785,.32,ink),(1.82,.24,brass)]:
    rod((0,y-.02,0),(0,y+.02,0),r,c,32)
for s in (-1,1):
    x = s*.79
    rod((x,.36,0),(x,1.76,0),.079,steel,16)
    for y in (.48,1.57,1.72):
        rod((x,y-.056,0),(x,y+.056,0),.113,brass,16)
    for j in range(8):
        y = .67+j*.103
        rod((x,y,0),(x,y+.045,0),.102,ink)
    rod((x,1.77,0),(x,1.84,0),.068,lamp)
    for z in (-.29,.29):
        box(s*.65,1.05,z,.07,1.07,.1,mint,.019)
    for j in range(7):
        box(s*.668,.78+j*.087,0,.041,.038,.41,ink,.007)

# Duplicate the operator face around the vertical axis, including its lettering.
start = len(bm.verts)
box(0,1.41,.41,1.21,.35,.11,ivory,.042)
box(0,1.41,.465,1.15,.29,.035,ink,.014)
label('UPGRADE',1.41,.487,.972)
box(0,1.06,.409,1.16,.29,.072,mint,.02)
for s in (-1,1):
    x = .41*s
    for z,r,c in [(.45,.122,ink),(.478,.104,brass),(.5,.086,ivory)]:
        rod((x,1.064,z-.015),(x,1.064,z+.014),r,c,24)
    for j in range(9):
        a = j*.35-1.4
        box(x+.068*math.sin(a),1.064+.068*math.cos(a),.516,.007,.017,.004,ink,angle=a)
    rod((x,1.04,.522),(x+s*.047,1.11,.522),.007,red)
    rod((x,1.04,.516),(x,1.04,.534),.014,ink)
    for y in (.57,1.17):
        rod((s*.548,y,.394),(s*.548,y,.458),.016,steel,6)
box(0,1.06,.45,.522,.19,.036,ink,.012)
for j in range(9):
    box((j-4)*.052,1.06,.473,.034,.11,.014,lamp if j<6 else teal)
box(0,.803,.443,1.135,.19,.148,brass,.029)
box(0,.803,.518,1.02,.124,.025,ink,.009)
box(0,.819,.532,.914,.021,.009,lamp)
box(0,.694,.535,1.09,.055,.23,steel,.013)
for j in range(15):
    box((j-7)*.062,.588,.406,.033,.096,.04,ink,angle=.37)
for j in range(19):
    box((j-9)*.095,.213,.621,.047,.067,.018,brass,angle=.43)
bm.verts.ensure_lookup_table()
front = list(bm.verts)[start:]
dup = bmesh.ops.duplicate(bm,geom=list({f for v in front for f in v.link_faces}))
bmesh.ops.rotate(bm,verts=[v for v in dup['geom'] if isinstance(v,bmesh.types.BMVert)],cent=(0,0,0),matrix=Matrix.Rotation(math.pi,3,'Z'))
press = export('yard-press')

# Two cantilever maintenance landings on the tower crane at world (0,2).
for s,y in [(-1,11.9),(1,20.4)]:
    x = 1.38*s
    box(x,y,2,1.24,.14,2.26,ink)
    box(x+s*.6,y+.08,2,.075,.22,2.27,brass)
    for z in (.94,3.06):
        rod((s*.8,y-1.22,z),(s*1.96,y,z),.077,brass,6)
        for xx in (s*.84,s*1.96):
            rod((xx,y,z),(xx,y+1.16,z),.037,brass,6)
        for h in (.63,1.15):
            rod((s*.84,y+h,z),(s*1.96,y+h,z),.038,brass,6)
    for h in (.63,1.15):
        rod((s*1.96,y+h,.94),(s*1.96,y+h,3.06),.038,brass,6)
    box(s*1.97,y+.87,2,.064,.65,1.2,red)
for x in (-.225,.225):
    rod((x,6,2.5),(x,26.95,2.5),.029,steel,6)
export('crane-access')
press.location = pos(0,0,22)
bpy.ops.wm.save_as_mainfile(filepath=str(ROOT/'art/yard-press.blend'))
