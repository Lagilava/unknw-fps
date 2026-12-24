"""Run in Blender from the repo root. All profiles are in bone-local metres."""
import bpy, bmesh, json, math
from pathlib import Path
bpy.ops.wm.read_factory_settings(use_empty=True)
out={}
reference=Path('celestial-reference.json')
for k,name in enumerate(['Storm Warden','Blink Seraph','Null Cherub']):
    parts=out[name]=[]
    col=bpy.data.collections.new(name)
    bpy.context.scene.collection.children.link(col)
    mats=[]
    for label,rgb in zip(['Obsidian','Silver','Patina','Electrum','Lumen'],
        [(0.06,.09,.14),(.42,.5,.61),(.03,.04,.06),(.84,.46,.12),[(.1,.62,1),(.65,.19,1),(.1,1,.66)][k]]):
        m=bpy.data.materials.new(label)
        m.diffuse_color=(*rgb,1)
        m.metallic=.72 if label!='Lumen' else 0
        m.roughness=.32
        mats.append(m)
    if reference.exists():
        base=bpy.data.collections.new(name+' | Original rig reference')
        col.children.link(base)
        base.hide_select=True
        for mat,verts in json.loads(reference.read_text()):
            mesh=bpy.data.meshes.new('Bind pose')
            mesh.from_pydata(verts,[],[(i,i+1,i+2) for i in range(0,len(verts),3)])
            obj=bpy.data.objects.new('Reference',mesh)
            obj.location.x=(k-1)*3.5
            mesh.materials.append(mats[mat])
            base.objects.link(obj)
    def finish(mesh,bone,mat,d):
        bm=bmesh.new()
        bm.from_mesh(mesh)
        bmesh.ops.recalc_face_normals(bm,faces=list(bm.faces))
        if d>.01:
            bmesh.ops.bevel(bm,geom=list(bm.edges),offset=.004,segments=1,affect='EDGES')
        bm.to_mesh(mesh)
        bm.free()
        obj=bpy.data.objects.new(bone+' '+mats[mat].name,mesh)
        col.objects.link(obj)
        x,h={'head':(0,.62),'pelvis':(0,-.64),'forearmL':(.42,-.136),
             'forearmR':(-.5,-.06),'upperArmL':(.42,.36),'upperArmR':(-.5,.36)}.get(bone,(0,0))
        obj.location=((k-1)*3.5+x,0,h)
        obj['joint']=bone
        mesh.materials.append(mats[mat])
        mesh.calc_loop_triangles()
        parts.append([bone,mat,[round(c,5) for x,y,h in (v.co for v in mesh.vertices) for c in (x,h,-y)],
                      [i for t in mesh.loop_triangles for i in t.vertices]])
    def plate(bone,mat,xy,z,d=.018):
        mesh=bpy.data.meshes.new(bone)
        n=len(xy)
        mesh.from_pydata([(x,-a,y) for a in (z-d,z) for x,y in xy],[],
            [list(range(n)),list(range(n,2*n))]+[(i,(i+1)%n,(i+1)%n+n,i+n) for i in range(n)])
        finish(mesh,bone,mat,d)

    # Tapered, ridged shells. Each cross section gives height, width and depth.
    def shell(bone,mat,cx,sections,n=12):
        mesh=bpy.data.meshes.new(bone)
        verts=[]
        for y,w,r in sections:
            for j in range(n):
                a=math.tau*j/n
                verts.append((cx+w*math.sin(a),-r*math.cos(a),y))
        faces=[(i*n+j,i*n+(j+1)%n,(i+1)*n+(j+1)%n,(i+1)*n+j)
               for i in range(len(sections)-1) for j in range(n)]
        mesh.from_pydata(verts,[],faces+[list(range(n)),list(range(len(verts)-n,len(verts)))])
        finish(mesh,bone,mat,.02)

    width=[1.14,.86,1][k]
    shell('head',0,0,[(-.04,.08,.1),(.09,.176,.155),(.19,.17,.16),(.27,.08,.09)])
    shell('pelvis',0,0,[(-.23,.21,.17),(.04,.32,.22),(.17,.27,.21)],10)
    for j in range(3):
        y=-.13-j*.104
        r=.302-j*.024
        shell('chest',0,0,[(y-.105,r-.045,.21),(y-.02,r,.25),(y,r,.245)])
        shell('chest',3,0,[(y-.025,r+.003,.255),(y-.008,r+.003,.255)])
    for side in [-1,1]:
        def mirror(points):
            return [(side*x,y) for x,y in points]
        arm='L' if side>0 else 'R'
        w=width*(1 if side>0 else 1.13)
        for j in range(2):
            y=.23+j*.135
            radius=(.245+j*.05)*w
            shell('chest',0 if j==0 else 1,side*.51,[(y,radius,.277),(y+.055,radius+.018,.29),
                  (y+.19,radius*.69,.205),(y+.245,.083,.1)],10)
            shell('chest',3,side*.51,[(y-.012,radius,.279),(y+.018,radius+.016,.292)],10)
        shell('upperArm'+arm,0,0,[(-.36,.095,.1),(-.26,.135,.14),(-.09,.125,.12)],8)
        shell('forearm'+arm,1,0,[(-.395,.1,.115),(-.29,.149*w,.144),(-.09,.15*w,.156),(.035,.098,.113)],10)
        for y in [-.32,-.14]:
            shell('forearm'+arm,3,0,[(y,.155*w,.16),(y+.025,.155*w,.16)],10)
        plate('forearm'+arm,0,[(-.08,-.05),(0,.04),(.08,-.05),(.055,-.31),(0,-.39),(-.055,-.31)],.173,.055)
        plate('forearm'+arm,4,[(-.022,-.08),(0,-.04),(.022,-.08),(0,-.32)],.179,.006)
        drop=[.37,.52,.29][k]
        for j in range(2):
            x=.13+j*.161
            h=drop-.08*j
            plate('pelvis',3,mirror([(x-.118,.09),(x+.075,.06),(x+.121,-h*.74),(x-.02,-h),(x-.1,-h*.67)]),.239-j*.035,.094)
            plate('pelvis',0,mirror([(x-.102,.07),(x+.062,.04),(x+.1,-h*.73),(x-.02,-h+.035),(x-.081,-h*.65)]),.248-j*.035)
            plate('pelvis',4,mirror([(x-.04,.025),(x+.01,-.015),(x-.017,-h+.098)]),.253-j*.035,.005)
        crest=[[(.10,.17),(.23,.36),(.21,.1),(.14,.02)],
               [(.09,.14),(.33,.42),(.2,.12),(.12,.055)],
               [(.1,.15),(.21,.24),(.245,.14),(.17,.015)]][k]
        plate('head',3,mirror(crest),.065,.14)
        # Raised rear spinal vanes framing the floating conductor array.
        for j in range(3):
            y=.36-j*.136
            plate('chest',1,mirror([(.022,y),(.32,y+.082),(.24,y-.04),(.052,y-.082)]),-.235,.108)
            plate('chest',4,mirror([(.052,y-.016),(.263,y+.04),(.071,y-.047)]),-.344,.006)
        if k==0:
            for j in range(3):
                x=.48+.085*j
                plate('chest',3,mirror([(x-.04,.51),(x,.69+.044*j),(x+.04,.51),(x,.427)]),.257,.102)
                plate('chest',4,mirror([(x-.011,.506),(x,.61),(x+.011,.506)]),.263,.006)
        elif k==1:
            for j in range(2):
                x=.53+j*.088
                plate('chest',3,mirror([(x-.103,.42),(x+.255,.799-j*.14),(x+.059,.438)]),.251,.092)
        else:
            for j in range(7):
                a=math.tau*j/7
                plate('chest',4,mirror([(.52+r*math.cos(t),.455+r*math.sin(t)) for r,t in
                      [(.089,a),(.128,a),(.128,a+.63),(.089,a+.63)]]),.311,.009)
        # Layered breastplate and split cheek guards
        plate('head',3,mirror([(.006,.147),(.18,.23),(.156,.14),(.02,.112)]),.18)
        plate('head',1,mirror([(.085,.074),(.161,.115),(.135,.012),(.034,-.057)]),.165)
        plate('head',4,mirror([(.092,.06),(.137,.087),(.05,-.018)]),.169,.004)
        for j in range(3):
            h=.46-j*.123
            plate('chest',3,mirror([(.15,h-.09),(.44,h+.05),(.36,h-.1),(.18,h-.15)]),.266-j*.004)
            plate('chest',0 if j%2 else 1,mirror([(.16,h-.088),(.42,h+.03),(.35,h-.086),(.184,h-.133)]),.274-j*.004)
        # Inlay the existing crest, following its silhouette on each rig.
        cx,cy=[sum(v)/len(crest) for v in zip(*crest)]
        plate('head',0,mirror([(cx+.7*(x-cx),cy+.74*(y-cy)) for x,y in crest]),.071,.006)
        plate('head',4,mirror([(cx-.012,cy),(cx,cy+.04),(cx+.012,cy),(cx,cy-.034)]),.078,.006)
        for j in range(3):
            x=.36+.069*j
            plate('chest',3,mirror([(x,.402),(x+.046,.428),(x+.053,.354),(x+.018,.321)]),.303,.014)
        # Stepped battlements, swept pinions, or a broken circular shield
        for j in range(4):
            a=.19+j*.37
            if k==2:
                profile=[(r*math.cos(t),.21+r*math.sin(t)) for r,t in [(.82,a-.17),(1.04,a-.17),(1.09,a),(1.04,a+.17),(.82,a+.17)]]
            else:
                x=.49+j*(.17 if k==0 else .213)
                y=(1.01-.12*j if k==0 else 1.40-.195*j)
                profile=[(x-.14,.32-j*.09),(x+.03,y-.11),(x+(.11 if k==0 else .32),y),(x+.16,y-.31),(x,.19-j*.09)]
            cx,cy=[sum(v)/len(profile) for v in zip(*profile)]
            for mat,w,h,z in [(3,1,1,-.29),(0,.87,.91,-.278),(1,.56,.78,-.266),(4,.16,.63,-.26),
                              (0,.87,.91,-.307),(4,.18,.76,-.331)]:
                plate(f'wing{side}:{j}',mat,mirror([(cx+(x-cx)*w,cy+(y-cy)*h) for x,y in profile]),z,.006 if mat==4 else .024)
            # Secondary flight vanes rotate with each primary, leaving the centre clear.
            joint=f'wing{side}:{j}'
            if k==0:
                px=.52+j*.17
                vane=[(px-.092,.18-j*.09),(px+.065,.16-j*.09),(px+.11,-.24-j*.072),(px+.012,-.13-j*.085)]
            elif k==1:
                px=.47+j*.215
                vane=[(px-.06,.27-j*.1),(px+.108,.18-j*.1),(px+.43,-.48-j*.096),(px+.114,-.16-j*.09)]
            else:
                vane=[(r*math.cos(t),.21-r*math.sin(t)) for r,t in [(.82,a-.14),(1.04,a-.14),(1.09,a),(1.04,a+.14),(.82,a+.14)]]
            cx,cy=[sum(v)/len(vane) for v in zip(*vane)]
            for slot,scale,z in [(3,1,-.32),(0,.84,-.306),(4,.41,-.294)]:
                plate(joint,slot,mirror([(cx+(x-cx)*scale,cy+(y-cy)*scale) for x,y in vane]),z,.009)
    for j in range(12):
        a=j*math.pi/6
        plate('chest',4,[(r*math.cos(t),.18+r*math.sin(t)) for r,t in [(.17,a-.05),(.22 if j%3==0 else .19,a),(.17,a+.05)]],.376,.006)
for area in bpy.context.screen.areas:
    if area.type=='VIEW_3D':
        view=area.spaces.active
        view.shading.color_type='MATERIAL'
        view.shading.show_cavity=True
        view.overlay.show_overlays=False
        view.region_3d.view_rotation=(.707107,.707107,0,0)
        view.region_3d.view_perspective='ORTHO'
        view.region_3d.view_distance=9
bpy.context.preferences.filepaths.save_version=0
Path('src/modules/celestial_plates.ts').write_text('// Generated by blender-celestial.py\nexport const celestialPlates: Record<string, [string,number,number[],number[]][]> = '+json.dumps(out,separators=(',',':'))+';\n')
Path('art').mkdir(exist_ok=True)
bpy.ops.wm.save_as_mainfile(filepath=str(Path('art/celestial.blend').resolve()))
