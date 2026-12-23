"""Build the eight non-rifle UNKNW weapons as editable Blender scenes and GLBs.

Run with Blender 5.3: blender --background --factory-startup --python src/scripts/blender-arsenal.py
The rifle remains authored by blender-rifle.py. X points to the muzzle, Y up.
"""
import bpy
from math import pi
from pathlib import Path

OUT = Path(__file__).resolve().parents[2] / 'assets' / 'models' / 'weapons'
OUT.mkdir(parents=True, exist_ok=True)

def xyz(x, y, z):
    return x, -z, y  # Blender Z-up to glTF Y-up

def mat(name, color, metal, rough):
    m = bpy.data.materials.new(name)
    m.diffuse_color = (*color, 1)
    m.use_nodes = True
    shader = m.node_tree.nodes.get('Principled BSDF')
    shader.inputs['Base Color'].default_value = (*color, 1)
    shader.inputs['Metallic'].default_value = metal
    shader.inputs['Roughness'].default_value = rough
    return m

def begin(kind):
    bpy.ops.object.select_all(action='SELECT')
    bpy.ops.object.delete(use_global=False)
    bpy.context.scene.render.fps = 60
    bpy.context.scene.frame_start, bpy.context.scene.frame_end = 1, 100
    palettes = {
        'pistol': (.15,.17,.19), 'smg': (.11,.14,.16), 'lmg': (.17,.18,.18),
        'dmr': (.16,.17,.16), 'akimbo': (.12,.14,.16), 'flak': (.18,.17,.15),
        'shotgun': (.14,.16,.17), 'sniper': (.15,.16,.17),
    }
    return (mat('Ceramic finished receiver', palettes[kind], .42, .59),
            mat('Black phosphate steel', (.037,.043,.048), .72, .41),
            mat('Milled steel edge', (.29,.32,.33), .66, .39),
            mat('Knurled polymer', (.056,.064,.068), .08, .84),
            mat('Optic glass', (.021,.073,.091), .25, .15))

def box(name, size, pos, material, parent=None, bevel=.006):
    bpy.ops.mesh.primitive_cube_add(size=1, location=xyz(*pos))
    o = bpy.context.object
    o.name = name
    o.dimensions = (size[0],size[2],size[1])
    bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
    o.data.materials.append(material)
    if bevel:
        b = o.modifiers.new('Machined bevel','BEVEL')
        b.width = bevel
        b.segments = 2
        o.modifiers.new('Weighted normals','WEIGHTED_NORMAL')
    if parent:
        o.parent = parent
        o.matrix_parent_inverse = parent.matrix_world.inverted()
    return o

def cylinder(name, radius, length, pos, material, parent=None, axis='x', verts=16):
    rotations = {'x': (0,pi/2,0), 'y': (0,0,0), 'z': (pi/2,0,0)}
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts,radius=radius,depth=length,
                                        location=xyz(*pos),rotation=rotations[axis])
    o = bpy.context.object
    o.name = name
    o.data.materials.append(material)
    o.modifiers.new('Weighted normals','WEIGHTED_NORMAL')
    if parent:
        o.parent = parent
        o.matrix_parent_inverse = parent.matrix_world.inverted()
    return o

def pivot(name, position):
    o = bpy.data.objects.new(name,None)
    bpy.context.collection.objects.link(o)
    o.location = xyz(*position)
    return o

def key(o, frame, position, scale=None):
    o.location = xyz(*position)
    o.keyframe_insert(data_path='location',frame=frame,group='Reload')
    if scale is not None:
        o.scale = (scale,)*3
        o.keyframe_insert(data_path='scale',frame=frame,group='Reload')

def rail(a,b,material,back,front,y=.11):
    box('Machined upper rail',(front-back,.022,.075),((front+back)/2,y,0),b)
    count = max(3,int((front-back)/.046))
    for i in range(count):
        box('Rail tooth',(.021,.015,.085),(back+.025+i*(front-back-.05)/max(count-1,1),y+.018,0),material,None,.002)

def optic(body,metal,glass,x,y=.18,length=.15,r=.034):
    box('Optic foot',(.10,.045,.055),(x,y-.044,0),metal)
    cylinder('Optic housing',r,length,(x,y,0),body)
    cylinder('Front lens',r*.77,.005,(x+length/2,y,0),glass)
    cylinder('Rear lens',r*.77,.005,(x-length/2,y,0),glass)

def magazine(base,material,polymer,edge,width=.09,height=.25,drum=False,axis='y'):
    m=pivot('ReloadMagazine',base)
    if drum:
        cylinder('Ribbed drum',width,height,base,material,m,'z',20)
        for side in (-1,1):
            cylinder('Drum cover',width*.77,.005,(base[0],base[1],base[2]+side*height*.52),polymer,m,'z',20)
        box('Drum locking neck',(.085,.075,.075),(base[0],base[1]+width*.92,base[2]),edge,m)
    else:
        size=(width,height,.075) if axis=='y' else (height,.075,width)
        box('Detachable magazine shell',size,base,material,m,.009)
        if axis=='y':
            box('Impact resistant base plate',(width+.02,.026,.09),(base[0],base[1]-height*.52,base[2]),polymer,m)
            for i in range(3):
                box('Magazine grip rib',(.008,height*.68,.079),(base[0]-width*.3+i*width*.3,base[1],base[2]),edge,m,.002)
        else:
            box('Top magazine end cap',(.028,.09,width+.01),(base[0]-height*.52,base[1],base[2]),polymer,m)
    return m

def motion(m,base,style):
    x,y,z=base
    if style=='top':
        poses=[(1,x,y,z),(16,x,y,z),(39,x,y+.12,z-.09),(53,x,y+.12,z-.16),
               (59,x,y+.12,z-.16),(80,x,y,z),(100,x,y,z)]
    elif style=='side':
        # Stage the drum near the support palm instead of outside arm reach.
        side_x = -.02 if x > 0 else .26
        poses=[(1,x,y,z),(13,x,y,z),(39,x+side_x*.65,y-.12,z-.10),(51,x+side_x,y-.18,z-.20),
               (58,x+side_x,y-.18,z-.20),(80,x,y,z),(100,x,y,z)]
    else:
        poses=[(1,x,y,z),(15,x,y,z),(39,x+.06,y-.25,z-.08),(51,x+.12,y-.30,z-.16),
               (59,x+.12,y-.30,z-.16),(80,x,y,z),(100,x,y,z)]
    # Let the prop cast out, coast through the turn and settle back into the palm.
    poses.insert(-2,(71,x+.18*(poses[-3][1]-x),y+.34*(poses[-3][2]-y),z-.024))
    for f,px,py,pz in poses:
        key(m,f,(px,py,pz))
        m.rotation_euler.y={39:.075,51:.14,53:.14,58:.11,59:.11,71:.035,80:-.012}.get(f,0)
        m.keyframe_insert(data_path='rotation_euler',frame=f)
    m.rotation_euler.y=0
    m.keyframe_insert(data_path='rotation_euler',frame=85)

def action(name,base,travel,first=74,peak=84,last=94):
    o=pivot(name,base)
    for f,delta in [(1,0),(first,0),(peak,travel),(last,0),(100,0)]:
        key(o,f,(base[0]+delta,base[1],base[2]))
    return o

def finish(kind):
    bpy.context.scene.frame_set(1)
    bpy.ops.object.select_all(action='SELECT')
    bpy.ops.export_scene.gltf(filepath=str(OUT/f'{kind}-reload.glb'),export_format='GLB',
                              use_selection=True,export_animations=True,export_apply=True)
    bpy.ops.object.select_all(action='DESELECT')
    m=bpy.data.objects.get('ReloadMagazine')
    if m:
        m.select_set(True)
        bpy.context.view_layer.objects.active=m
    for screen in bpy.data.screens:
        for area in screen.areas:
            if area.type=='VIEW_3D':
                area.spaces.active.region_3d.view_location=(0,0,0)
                area.spaces.active.region_3d.view_distance=2.8
    bpy.ops.wm.save_as_mainfile(filepath=str(OUT/f'{kind}-reload.blend'))
    from mathutils import Vector
    if bpy.app.background: return
    previews = Path(__file__).resolve().parents[2] / 'test-artifacts' / 'arsenal-preview'
    previews.mkdir(parents=True, exist_ok=True)
    bpy.ops.object.camera_add(location=(2.3,-3.0,1.65))
    cam=bpy.context.object
    cam.rotation_euler=(Vector((0,0,0))-cam.location).to_track_quat('-Z','Y').to_euler()
    cam.data.type='ORTHO'
    cam.data.ortho_scale=2.6 if kind not in ('sniper','lmg') else 3.1
    scene=bpy.context.scene
    scene.camera=cam
    scene.render.engine='BLENDER_WORKBENCH'
    scene.display.shading.color_type='MATERIAL'
    scene.render.resolution_x=480
    scene.render.resolution_y=300
    scene.render.resolution_percentage=100
    for frame,label in [(1,'idle'),(50,'out'),(90,'seated')]:
        scene.frame_set(frame)
        scene.render.filepath=str(previews/f'{kind}-{label}.png')
        bpy.ops.render.render(write_still=True)
    print('Exported',kind)

def finishing_details(kind, body, metal, edge, poly):
    # Raised side furniture and controls remain readable in the game's
    # shoulder camera without relying on large texture files.
    layouts = {
        'pistol': (0.0,.065,.058,.26), 'smg': (.035,.055,.087,.34),
        'akimbo': (.04,.04,.19,.29), 'shotgun': (-.07,.045,.105,.42),
        'sniper': (-.12,.045,.079,.50), 'dmr': (-.10,.045,.087,.43),
        'lmg': (-.10,.045,.112,.57), 'flak': (-.17,.045,.118,.51),
    }
    x,y,z,length=layouts[kind]
    sides=(-1,1) if kind=='akimbo' else (1,)
    enamel=mat('Squad enamel',(.78,.26,.055),.24,.34)
    for side in sides:
        for i in range(3):
            box('Unit insignia',(.009,.022-i*.004,.003),(x-length*.10+i*.014,y,z*side+side*.006),enamel,None,.001)
        depth=z*side
        box('Inset receiver side panel',(length*.69,.055,.008),(x,y,depth),poly,None,.005)
        box('Machined receiver seam',(length*.82,.009,.011),(x,y+.047,depth+side*.008),edge,None,.002)
        box('Ejection port',(.087,.032,.012),(x+length*.15,y+.045,depth+side*.016),metal,None,.002)
        box('Safety selector',(.035,.011,.019),(x-length*.20,y-.027,depth+side*.017),edge,None,.003)
        for delta in (-length*.29,length*.28):
            cylinder('Panel fastener',.008,.006,(x+delta,y+.015,depth+side*.016),edge,None,'z',10)
        box('Receiver accent stripe',(length*.31,.011,.008),(x-length*.13,y-.047,depth+side*.017),edge,None,.002)
    if kind in ('smg','shotgun','sniper','dmr','lmg','flak'):
        for i in range(4):
            box('Textured grip ridge',(.009,.007,.104),(-.17+i*.014,-.25,-.057),edge,None,.002)

def sidearm(kind):
    dual=kind=='akimbo'
    begin(kind)
    steel=mat('Blued steel',(.036,.049,.064),.61,.35)
    body=mat('Satin graphite' if dual else 'Smoked bronze',(.073,.094,.118) if dual else (.195,.142,.091),.54,.36)
    black=mat('Carbon black',(.009,.013,.018),.2,.64)
    grip=mat('Grip rubber',(.024,.031,.035),.05,.83)
    trim=mat('Burnished edges',(.215,.238,.245),.78,.28)
    accent=mat('Identification',(.021,.48,.62) if dual else (.96,.34,.034),.27,.41)
    for side in ([-1,1] if dual else [0]):
        z=.285*side
        label='Left' if side<0 else 'Right'
        frame=pivot('Akimbo'+label+'Gun' if dual else 'Receiver',(0,0,z))
        def mount(name,parent,loc):
            o=pivot(name,(0,0,0));o.parent=parent;o.location=xyz(*loc)
            return o
        slide=mount(('ChargingHandle' if side<=0 else 'RightSlide'),frame,(0,0,0))
        if dual:mount('Akimbo'+label+'Grip',frame,(-.174,-.144,side*.047))
        # Local coordinates along the barrel, vertical, and transverse.
        def plate(name,profile,depth,m,parent=frame,off=0,edge=.003):
            n=len(profile)
            vs=[xyz(x,y,u+off) for u in (-depth/2,depth/2) for x,y in profile]
            faces=[tuple(reversed(range(n))),tuple(range(n,2*n))]+[(i,(i+1)%n,n+(i+1)%n,n+i) for i in range(n)]
            mesh=bpy.data.meshes.new(name);mesh.from_pydata(vs,[],faces);mesh.update()
            o=bpy.data.objects.new(name,mesh);bpy.context.collection.objects.link(o);o.parent=parent
            import bmesh
            bm=bmesh.new();bm.from_mesh(mesh);bmesh.ops.recalc_face_normals(bm,faces=list(bm.faces));bm.to_mesh(mesh);bm.free()
            mesh.materials.append(m)
            if edge:
                b=o.modifiers.new('Edge radius','BEVEL');b.width=edge;b.segments=2
                o.modifiers.new('Normals','WEIGHTED_NORMAL')
            return o
        def bar(n,x,y,w,h,d,m,p=frame,u=0,e=.002):
            return plate(n,[(x-w/2,y-h/2),(x+w/2,y-h/2),(x+w/2,y+h/2),(x-w/2,y+h/2)],d,m,p,u,e)
        def roundpart(n,r,l,x,y,u,m,p=frame,ax='x'):
            o=cylinder(n,r,l,(x,y,u),m,None,ax);o.parent=p;return o
        end=.288 if dual else .267
        plate('Lower frame',[(-.202,.002),(-.18,-.039),(-.151,-.052),(-.042,-.062),(.109,-.058),(.148,-.037),(.23,-.033),(.249,.007)],.082,steel,edge=.006)
        plate('Backstrap',[(-.171,-.016),(-.14,-.089),(-.185,-.273),(-.175,-.286),(-.065,-.286),(-.025,-.087),(-.012,-.045)],.081,grip,edge=.009)
        plate('Trigger guard',[(.086,-.043),(.111,-.042),(.084,-.125),(.057,-.139),(-.055,-.139),(-.052,-.121),(.052,-.12),(.067,-.11)],.039,steel)
        plate('Curved trigger',[(.002,-.043),(.027,-.042),(.011,-.085),(.022,-.107),(.003,-.101),(-.004,-.08)],.02,trim)
        plate('Slide',[(-.181,.01),(-.181,.068),(-.16,.093),(end-.035,.093),(end,.069),(end,.019),(end-.012,.009)],.086,body,slide,edge=.006)
        bar('Slide runners',.032,.006,.446,.009,.079,black,slide)
        bar('Upper rib',.036,.094,.342,.009,.051,steel,slide)
        bar('Rear sight',-.134,.109,.041,.03,.065,black,slide)
        bar('Front sight',end-.047,.105,.021,.022,.021,black,slide)
        bar('Sight insert',end-.049,.113,.013,.012,.022,accent,slide)
        roundpart('Barrel',.027,.178,end-.0525,.051,0,steel)
        roundpart('Guide rod',.011,.129,end-.057,.016,0,black)
        roundpart('Crown',.021,.004,end+.037,.051,0,trim)
        roundpart('Bore',.016,.005,end+.038,.051,0,black)
        for s in (-1,1):
            plate('Palm swell',[(-.123,-.102),(-.158,-.25),(-.149,-.261),(-.079,-.261),(-.05,-.114),(-.068,-.098)],.009,black,frame,s*.041)
            for i in range(9):
                y=-.117-i*.015;x=-.122-i*.003
                plate('Grip grooves',[(x,y),(x+.063,y-.007),(x+.063,y-.013),(x,y-.006)],.003,grip,frame,s*.047,.0006)
            for i in range(7):
                x=-.165+i*.013
                plate('Raking cut',[(x,.02),(x+.006,.02),(x+.023,.078),(x+.017,.078)],.003,black,slide,s*.043,.0004)
            for i in range(4):
                x=end-.095+i*.017
                plate('Nose flutes',[(x,.02),(x+.009,.02),(x+.021,.062),(x+.012,.062)],.003,steel,slide,s*.043,.0005)
            bar('Ejection inset',.057,.068,.107,.052,.004,black,slide,s*.043)
            bar('Chamber hood',.054,.073,.092,.037,.005,steel,slide,s*.045)
            bar('Witness line',.054,.087,.087,.004,.006,trim,slide,s*.046,.0004)
            for i in range(3):bar('Unit mark',-.053+i*.012,.048,.006,.019,.003,accent,slide,s*.044,.0004)
            bar('Slide release',-.06,-.017,.082,.017,.007,black,frame,s*.043)
            for x,y in [(-.12,-.047),(-.043,-.018),(.061,-.025),(-.122,-.24)]:
                roundpart('Fastener',.008,.004,x,y,s*.046,trim,frame,'z')
                roundpart('Socket',.004,.005,x,y,s*.047,black,frame,'z')
            if dual:
                bar('Shroud',.213,-.021,.154,.051,.016,body,frame,s*.043)
                for i in range(5):bar('Vent',.17+.02*i,-.021,.011,.029,.006,black,frame,s*.052)
                bar('Stripe',.079,.023,.061,.006,.003,accent,slide,s*.044)
        if dual:
            bar('Compensator',.313,.043,.067,.086,.085,steel)
            for i in range(3):bar('Port',.294+.017*i,.061,.009,.033,.089,black)
            roundpart('Muzzle rim',.024,.005,.347,.051,0,trim)
            roundpart('Opening',.018,.005,.348,.051,0,black)
        bar('Magwell',-.125,-.28,.129,.025,.092,steel)
        mag=mount('ReloadMagazine'+(label if dual else ''),frame,(-.123,-.268,0))
        plate('Magazine body',[(-.043,-.03),(.046,-.03),(.087,.178),(.011,.178)],.057,steel,mag)
        bar('Floor plate',0,-.035,.116,.025,.081,black,mag)
        bar('Base marking',0,-.035,.091,.005,.082,accent,mag)
        for i in range(4):roundpart('Inspection port',.006,.059,.011+i*.007,.012+i*.035,0,black,mag,'z')
        start=14 if side<=0 else 47
        span=44 if dual else 55
        travel=[(0,0,0,1),(.24,-.123,0,1),(.39,-.26,-.021,1),(.43,-.296,-.038,.01),(.47,-.293,-.096,.01),(.51,-.28,-.089,1),(.7,-.211,-.041,1),(.85,-.116,-.007,1),(1,0,0,1)]
        if dual:
            # Alternating captive cassettes remain engaged with the grip.
            travel=[(0,0,0,1),(.22,-.036,0,1),(.40,-.117,0,1),(.62,-.121,0,1),(.86,-.073,0,1),(.95,0,0,1),(1,-.003,0,1)]
            for i in range(4):
                bar('Cell indicator',.008+i*.005,.014+i*.021,.067,.007,.061,accent,mag)
        for t,dy,dz,scale in travel:
            if t==0:key(mag,1,(-.123,-.268,0),1)
            key(mag,round(start+t*span),(-.123+dy*.204,-.268+dy,dz),scale)
        key(mag,100,(-.123,-.268,0),1)
        rack=start+span
        for f,x in [(1,0),(rack+1,0),(rack+(4 if dual else 11),-.074),(rack+(8 if dual else 17),0),(100,0)]:key(slide,f,(x,0,0))
        if dual:
            for f,drop,roll in [(1,0,0),(start,0,0),(start+18,-.111,.13),(start+29,-.099,.145),(start+44,.015,-.017),(start+51,0,0),(100,0,0)]:
                key(frame,f,(drop*.35,drop,z))
                frame.rotation_euler.x=roll*side;frame.keyframe_insert(data_path='rotation_euler',frame=f)
    # Batch rigid details per pivot and material, never across moving parts.
    bpy.context.scene.frame_set(1)
    groups={}
    for o in bpy.context.scene.objects:
        if o.type=='MESH':
            groups.setdefault((o.parent,o.data.materials[0]),[]).append(o)
    bpy.ops.object.select_all(action='DESELECT')
    for (parent,material),group in groups.items():
        if len(group)<2:continue
        for o in group:o.select_set(True)
        bpy.context.view_layer.objects.active=group[0]
        bpy.ops.object.convert(target='MESH')
        bpy.ops.object.join()
        bpy.context.object.name=parent.name+' '+material.name
        bpy.ops.object.select_all(action='DESELECT')
    finish(kind)

def build(kind):
    if kind in ("pistol","akimbo"): return sidearm(kind)
    body,metal,edge,poly,glass=begin(kind)
    if kind=='smg':
        box('Compact receiver',(.46,.18,.16),(.04,.02,0),body)
        box('Polymer upper shell',(.38,.045,.17),(.01,.13,0),poly)
        box('Integrated front grip',(.08,.18,.11),(.25,-.13,0),poly)
        box('Rear stock',(.24,.095,.13),(-.31,.04,0),poly)
        box('Grip',(.085,.27,.10),(-.12,-.22,0),poly)
        cylinder('Short shrouded barrel',.047,.26,(.38,.015,0),metal)
        cylinder('Muzzle cap',.055,.05,(.54,.015,0),edge)
        rail(body,metal,edge,-.17,.28,.17)
        optic(body,metal,glass,.02,.23,.10,.034)
        m=magazine((.03,-.22,0),metal,poly,edge,.105,.29)
        motion(m,(.03,-.22,0),'down')
        handle=action('ChargingHandle',(-.12,.14,-.09),-.11)
        box('Charging tab',(.06,.035,.065),(-.12,.14,-.09),edge,handle)
    elif kind=='shotgun':
        box('Pump shotgun receiver',(.56,.18,.19),(-.03,.02,0),body)
        box('Stock spine',(.43,.085,.14),(-.48,.035,0),poly)
        box('Recoil pad',(.045,.19,.15),(-.69,-.01,0),poly)
        box('Pistol grip',(.105,.24,.13),(-.13,-.20,0),poly)
        for z in (-.055,.055):cylinder('Twin barrel',.041,.65,(.57,.035,z),metal)
        cylinder('Underbarrel tube',.051,.53,(.45,-.065,0),edge)
        pump=action('ChargingHandle',(.37,-.07,0),-.18,67,77,87)
        box('Grooved pump',(.27,.105,.19),(.37,-.07,0),poly,pump)
        for i in range(4):box('Pump groove',(.012,.108,.195),(.275+i*.055,-.07,0),edge,pump,.002)
        box('Shell loading gate',(.16,.012,.095),(-.005,-.078,0),metal)
        # Three shell inserts share the reload interval and disappear into
        # the receiver one at a time. No detachable box magazine on this gun.
        shell=pivot('ReloadMagazine',(-.14,-.28,.16))
        cylinder('Brass shotgun shell',.023,.09,(-.14,-.28,.16),edge,shell,'x',12)
        for f,p,s in [(1,(-.14,-.28,.16),.01),(16,(-.14,-.28,.16),1),
                      (30,(-.005,-.09,.04),1),(36,(-.005,-.09,.04),.01),
                      (40,(-.14,-.28,.16),1),(52,(-.005,-.09,.04),1),
                      (58,(-.005,-.09,.04),.01),(62,(-.14,-.28,.16),1),
                      (74,(-.005,-.09,.04),1),(80,(-.005,-.09,.04),.01),(100,(-.14,-.28,.16),.01)]:key(shell,f,p,s)
    elif kind=='sniper':
        box('Precision receiver',(.69,.16,.14),(-.08,.02,0),body)
        box('Extended precision stock',(.46,.11,.13),(-.58,.025,0),poly)
        box('Cheek rest',(.25,.07,.13),(-.56,.12,0),body)
        box('Shoulder pad',(.05,.2,.14),(-.83,-.01,0),poly)
        box('Grip',(.09,.25,.10),(-.19,-.21,0),poly)
        cylinder('Long free floated barrel',.031,.96,(.69,.035,0),metal)
        cylinder('Suppressor',.053,.27,(1.15,.035,0),metal)
        box('Floating handguard',(.43,.12,.14),(.39,.005,0),poly)
        for i in range(6):box('Handguard vent',(.025,.042,.006),(.22+i*.06,.025,-.075),metal,None,.002)
        rail(body,metal,edge,-.34,.43,.13)
        optic(body,metal,glass,.08,.235,.32,.051)
        m=magazine((.045,-.22,0),metal,poly,edge,.10,.22)
        motion(m,(.045,-.22,0),'top')
        bolt=action('ChargingHandle',(-.17,.11,-.08),-.27,72,82,94)
        box('Bolt handle',(.12,.035,.08),(-.17,.11,-.08),edge,bolt)
        cylinder('Bolt knob',.028,.045,(-.21,.12,-.13),poly,bolt,'y',12)
    elif kind=='dmr':
        box('Marksman receiver',(.58,.165,.155),(-.07,.025,0),body)
        box('Stock',(.39,.09,.13),(-.50,.03,0),poly)
        box('Butt pad',(.055,.19,.14),(-.69,-.02,0),poly)
        box('Contoured grip',(.09,.25,.10),(-.21,-.20,0),poly)
        box('Slotted handguard',(.44,.135,.15),(.38,.005,0),body)
        for i in range(6):box('Handguard slot',(.035,.05,.006),(.19+i*.064,.01,-.079),metal,None,.002)
        cylinder('Match barrel',.029,.65,(.72,.025,0),metal)
        cylinder('Ported brake',.046,.095,(1.04,.025,0),edge)
        rail(body,metal,edge,-.28,.54,.12)
        optic(body,metal,glass,.07,.22,.23,.041)
        m=magazine((.04,-.21,0),metal,poly,edge,.09,.24)
        motion(m,(.04,-.21,0),'down')
        bolt=action('ChargingHandle',(-.13,.095,-.085),-.17)
        box('Side bolt',(.085,.035,.06),(-.13,.095,-.085),edge,bolt)
    elif kind=='lmg':
        box('Heavy receiver',(.75,.22,.20),(-.07,.025,0),body)
        box('Riveted stock',(.41,.13,.16),(-.56,.025,0),poly)
        box('Shoulder plate',(.055,.20,.17),(-.79,-.02,0),poly)
        box('Forward heat shroud',(.53,.15,.19),(.43,.035,0),metal)
        for i in range(6):box('Cooling vent',(.03,.047,.008),(.22+i*.07,.035,-.10),edge,None,.002)
        cylinder('Heavy barrel',.045,.81,(.77,.045,0),metal)
        cylinder('Flash hider',.065,.12,(1.18,.045,0),edge)
        box('Carry handle',(.35,.025,.08),(-.05,.23,0),poly)
        for x in (-.19,.09):box('Handle post',(.03,.15,.07),(x,.17,0),edge)
        box('Vertical grip',(.10,.27,.12),(-.23,-.22,0),poly)
        rail(body,metal,edge,-.30,.58,.16)
        m=magazine((.02,-.20,0),metal,poly,edge,.16,.10,True)
        motion(m,(.02,-.20,0),'side')
        handle=action('ChargingHandle',(-.16,.13,-.11),-.15)
        box('Charging handle',(.10,.045,.07),(-.16,.13,-.11),edge,handle)
    elif kind=='flak':
        box('Bullpup scattergun receiver',(.72,.22,.21),(-.12,.02,0),body)
        box('Armoured butt pad',(.09,.21,.20),(-.55,.0,0),poly)
        box('Forward grip',(.105,.25,.13),(.20,-.21,0),poly)
        box('Perforated heat shield',(.46,.17,.20),(.41,.04,0),metal)
        for i in range(5):box('Top vent',(.035,.009,.15),(.23+i*.08,.132,0),edge,None,.002)
        cylinder('Large bore barrel',.052,.63,(.69,.035,0),metal)
        cylinder('Muzzle bell',.083,.10,(1.02,.035,0),edge)
        box('Compact optic',(.13,.09,.09),(-.03,.21,0),metal)
        cylinder('Sight glass',.038,.01,(.045,.21,0),glass)
        m=magazine((-.13,-.19,0),metal,poly,edge,.145,.11,True)
        motion(m,(-.13,-.19,0),'side')
        slide=action('ChargingHandle',(.10,.10,-.12),-.13)
        box('Action lever',(.10,.035,.08),(.10,.10,-.12),edge,slide)
    finishing_details(kind,body,metal,edge,poly)
    finish(kind)

for weapon in ('pistol','smg','akimbo','shotgun','sniper','dmr','lmg','flak'):
    if '--sidearms' not in __import__('sys').argv or weapon in ('pistol','akimbo'): build(weapon)
