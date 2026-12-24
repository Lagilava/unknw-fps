"""Blender 5.3 background build. Coordinates are metres, Y up, +Z towards spawn."""
import bpy, bmesh, math
from mathutils import Vector, Matrix
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
(ROOT/'art').mkdir(exist_ok=True)
(ROOT/'assets/world').mkdir(parents=True,exist_ok=True)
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

def box(x,y,z,w,h,d,c,bevel=0,angle=0,yaw=0):
    transform = Matrix.Translation(pos(x,y,z)) @ Matrix.Rotation(yaw,4,'Z') @ Matrix.Rotation(angle,4,'Y') @ Matrix.Diagonal((w,d,h,1))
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

def export(name, write=True):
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
    if write: bpy.ops.export_scene.gltf(filepath=str(ROOT/'assets/world'/f'{name}.glb'),use_selection=True,
        export_animations=False,export_vertex_color='MATERIAL',export_texcoords=False)
    return obj
