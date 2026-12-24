"""Build the UNKNW blackout incinerator (flamethrower) as an editable Blender scene + GLB.

Run with Blender 5.3:
  blender --background --factory-startup --python src/scripts/blender-flamethrower.py

Convention matches the other weapons: X points to the muzzle, Y is up (glTF space), the
origin sits at the grip area. The empty "FlameNozzle" marks where the fire leaves the gun;
the game moves its muzzle there while the blackout lasts. Edit this script, not the .blend.
"""
import bpy
from math import pi, cos, sin
from pathlib import Path

OUT = Path(__file__).resolve().parents[2] / 'assets' / 'models' / 'weapons'
OUT.mkdir(parents=True, exist_ok=True)


def xyz(x, y, z):
    return x, -z, y  # glTF Y-up -> Blender Z-up


def mat(name, color, metal, rough, emit=None, strength=0.0):
    m = bpy.data.materials.new(name)
    m.diffuse_color = (*color, 1)
    m.use_nodes = True
    s = m.node_tree.nodes.get('Principled BSDF')
    s.inputs['Base Color'].default_value = (*color, 1)
    s.inputs['Metallic'].default_value = metal
    s.inputs['Roughness'].default_value = rough
    if emit:
        s.inputs['Emission Color'].default_value = (*emit, 1)
        s.inputs['Emission Strength'].default_value = strength
    return m


bpy.context.preferences.filepaths.save_version = 0
bpy.ops.object.select_all(action='SELECT')
bpy.ops.object.delete(use_global=False)

steel = mat('Heat blued steel', (.085, .09, .1), .85, .38)
dark = mat('Black phosphate', (.03, .033, .037), .7, .45)
hazard = mat('Hazard yellow enamel', (.62, .42, .04), .25, .5)
rust = mat('Scorched red tank', (.34, .055, .03), .45, .55)
brass = mat('Brass fittings', (.62, .42, .14), .9, .32)
rubber = mat('Insulated grip', (.03, .032, .035), .05, .85)
glass = mat('Gauge glass', (.02, .06, .07), .2, .1)
ember = mat('Nozzle ember', (.9, .25, .03), .0, .4, emit=(1.0, .32, .05), strength=6.0)
pilot = mat('Pilot flame', (.4, .65, 1.0), .0, .3, emit=(.35, .65, 1.0), strength=7.0)
heat = mat('Gauge needle', (.9, .12, .05), .0, .5, emit=(1.0, .12, .04), strength=3.0)


def parent_to(o, parent):
    if parent:
        o.parent = parent
        o.matrix_parent_inverse = parent.matrix_world.inverted()


def box(name, size, pos, material, parent=None, bevel=.006):
    bpy.ops.mesh.primitive_cube_add(size=1, location=xyz(*pos))
    o = bpy.context.object
    o.name = name
    o.dimensions = (size[0], size[2], size[1])
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    o.data.materials.append(material)
    if bevel:
        b = o.modifiers.new('Bevel', 'BEVEL')
        b.width = bevel
        b.segments = 2
    o.modifiers.new('Weighted normals', 'WEIGHTED_NORMAL')
    parent_to(o, parent)
    return o


def cyl(name, r, length, pos, material, axis='x', verts=24, parent=None, r2=None):
    rot = {'x': (0, pi / 2, 0), 'y': (0, 0, 0), 'z': (pi / 2, 0, 0)}[axis]
    if r2 is None:
        bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=r, depth=length,
                                            location=xyz(*pos), rotation=rot)
    else:
        bpy.ops.mesh.primitive_cone_add(vertices=verts, radius1=r, radius2=r2, depth=length,
                                        location=xyz(*pos), rotation=rot)
    o = bpy.context.object
    o.name = name
    o.data.materials.append(material)
    o.modifiers.new('Weighted normals', 'WEIGHTED_NORMAL')
    for p in o.data.polygons:
        p.use_smooth = True
    parent_to(o, parent)
    return o


def sphere(name, r, pos, material, parent=None):
    bpy.ops.mesh.primitive_uv_sphere_add(radius=r, location=xyz(*pos), segments=20, ring_count=12)
    o = bpy.context.object
    o.name = name
    o.data.materials.append(material)
    for p in o.data.polygons:
        p.use_smooth = True
    parent_to(o, parent)
    return o


# ── Lance: inner fuel pipe, finned heat shroud, flared flame nozzle ────────────────────
cyl('Fuel lance', .026, .78, (.36, .05, 0), steel)
cyl('Heat shroud', .042, .5, (.3, .05, 0), dark, verts=28)
for i in range(11):  # cooling fins along the shroud
    cyl(f'Cooling fin {i}', .054, .014, (.07 + i * .045, .05, 0), steel, verts=28)
cyl('Shroud front collar', .05, .03, (.565, .05, 0), hazard, verts=28)
cyl('Nozzle flare', .02, .085, (.775, .05, 0), steel, r2=.052)
bpy.ops.mesh.primitive_torus_add(major_radius=.049,minor_radius=.005,major_segments=28,minor_segments=6,
                                 location=xyz(.822,.05,0),rotation=(0,pi/2,0))
bpy.context.object.name='Ember ring'
bpy.context.object.data.materials.append(ember)
cyl('Bore',.043,.006,(.82,.05,0),dark,verts=28)
cyl('Nozzle throat', .03, .05, (.795, .05, 0), dark, verts=24)

# Pilot light: a small feed tube that rides under the lance and burns a blue flame at the tip.
cyl('Pilot feed tube', .008, .62, (.47, -.005, .036), brass, verts=12)
sphere('Pilot flame', .013, (.795, -.002, .036), pilot)
box('Pilot bracket', (.03, .035, .02), (.76, .02, .03), brass, bevel=.003)

# ── Receiver / valve block ────────────────────────────────────────────────────────────
box('Valve block', (.26, .13, .1), (-.02, .035, 0), dark, bevel=.012)
box('Hazard stripe upper', (.26, .02, .102), (-.02, .1, 0), hazard, bevel=.003)
cyl('Pressure valve wheel', .045, .016, (-.08, .12, 0), brass, axis='y', verts=20)
for a in (0, pi / 2):
    box('Valve wheel spoke', (.085, .012, .014), (-.08, .132, 0), brass, bevel=.002).rotation_euler.y = a
cyl('Gauge housing', .04, .03, (.06, .1, .05), brass, axis='z', verts=24)
cyl('Gauge glass', .032, .006, (.06, .1, .067), glass, axis='z', verts=24)
n = box('Gauge needle', (.026, .004, .004), (.067, .104, .071), heat, bevel=0)
n.rotation_euler.y = .7

# ── Fuel tank slung under the lance, strapped, with a hose to the valve block ─────────
cyl('Fuel tank', .075, .42, (.12, -.115, 0), rust, verts=32)
cyl('Tank cap front', .075, .02, (.335, -.115, 0), steel, verts=32, r2=.05)
cyl('Tank cap rear', .075, .02, (-.095, -.115, 0), steel, verts=32, r2=.05)
for x in (.0, .12, .24):
    cyl(f'Tank strap {x}', .081, .028, (x, -.115, 0), hazard, verts=32)
cyl('Fuel filler cap', .028, .03, (.12, -.04, 0), brass, axis='y', verts=16)
cyl('Fuel hose', .011, .17, (-.09, -.035, 0), dark, axis='y', verts=12)
box('Hose clamp', (.04, .018, .04), (-.09, -.045, 0), brass, bevel=.003)

# ── Grips ──────────────────────────────────────────────────────────────────────────────
box('Pistol grip', (.075, .2, .08), (-.07, -.1, 0), rubber, bevel=.014).rotation_euler.y = .18
box('Trigger guard', (.11, .012, .05), (.02, -.065, 0), dark, bevel=.004)
box('Trigger', (.014, .045, .012), (.01, -.04, 0), steel, bevel=.003)
box('Fore grip', (.1, .13, .07), (.3, -.065, 0), rubber, bevel=.014)
box('Rear stock block', (.12, .1, .08), (-.19, .02, 0), dark, bevel=.01)
box('Shoulder pad', (.03, .13, .09), (-.265, .02, 0), rubber, bevel=.008)
box('Carry handle', (.2, .018, .05), (.1, .15, 0), steel, bevel=.006)
for x in (.0, .2):
    box('Handle post', (.02, .07, .04), (x, .115, 0), steel, bevel=.004)

# ── Muzzle marker (the game places its muzzle here) ───────────────────────────────────

# Perforated heat cage with raised flanges and a narrow view of the fins.
for s in (-1,1):
    for y in (.015,.085):
        box('Guard rail',(.385,.018,.019),(.334,y,s*.058),steel,bevel=.004)
    for j in range(8):
        box('Slant vent',(.019,.083,.015),(.166+.047*j,.05,s*.061),hazard if j==0 else steel,bevel=.003).rotation_euler.y=.29
    box('Stamped plate',(.159,.092,.014),(-.062,.028,s*.054),rust,bevel=.006)
    for j in range(5):
        box('Intake',(.009,.057,.009),(-.109+j*.021,.028,s*.061),dark,bevel=.002).rotation_euler.y=-.24
    for x in (-.134,.007):
        for y in (-.004,.058):
            cyl('Hex bolt',.006,.009,(x,y,s*.062),brass,axis='z',verts=6)
    for x in (.06,.18):
        box('Inspection plate',(.08,.052,.009),(x,-.115,s*.075),dark,bevel=.004)
        for j in range(3):
            box('Calibration stripe',(.011,.032,.004),(x+(j-1)*.019,-.115,s*.081),hazard,bevel=.001).rotation_euler.y=.34
for j in range(6):
    box('Pad tread',(.009,.012,.074),(-.281,-.026+j*.018,0),steel,bevel=.002)
for x in (.14,.531,.62,.714):
    cyl('Hex sleeve',.072 if x<.56 else .039,.021,(x,.05,0),brass if x>.56 else dark,verts=12)
for j in range(8):
    a=j*pi/4
    cyl('Nozzle rib',.005,.078,(.777,.05+.045*cos(a),.045*sin(a)),steel,verts=6)
for j in range(11):
    a=(j-5)*.36
    box('Gauge graduation',(.002,.007,.002),(.06+.026*sin(a),.1+.026*cos(a),.071),hazard,bevel=0).rotation_euler.y=a
nozzle = bpy.data.objects.new('FlameNozzle', None)
bpy.context.collection.objects.link(nozzle)
nozzle.location = xyz(.84, .05, 0)

root = bpy.data.objects.new('Incinerator', None)
bpy.context.collection.objects.link(root)
for o in list(bpy.data.objects):
    if o is not root and o.parent is None:
        o.parent = root

# Keep editable parts in the source file, batch the runtime version per finish.
bpy.ops.wm.save_as_mainfile(filepath=str(OUT / 'flamethrower.blend'))
bpy.ops.object.select_all(action='DESELECT')
for material in list(bpy.data.materials):
    parts = [o for o in bpy.context.scene.objects if o.type=='MESH' and o.active_material==material]
    if not parts: continue
    for o in parts: o.select_set(True)
    bpy.context.view_layer.objects.active=parts[0]
    bpy.ops.object.convert(target='MESH')
    if len(parts)>1: bpy.ops.object.join()
    bpy.context.active_object.name=material.name
    bpy.ops.object.select_all(action='DESELECT')
bpy.context.scene.frame_set(1)
bpy.ops.object.select_all(action='SELECT')
bpy.ops.export_scene.gltf(filepath=str(OUT / 'flamethrower.glb'), export_format='GLB',
                          use_selection=True, export_animations=False, export_apply=True,
                          export_yup=True, export_cameras=False, export_lights=False)
print('flamethrower exported', OUT / 'flamethrower.glb')
