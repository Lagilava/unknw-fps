"""Build the UNKNW Service Pistol and Gemini pair: python src/scripts/blender-arsenal.py [pistol|akimbo] [--out dir]
Runs with Blender 5.3 or the matching `bpy` wheel. Long guns live in blender-longguns.py.
"""
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
from gunsmith import *

def cylinder(name, radius, length, pos, material, parent=None, axis='x', verts=16):
    rotations = {'x': (0,pi/2,0), 'y': (0,0,0), 'z': (pi/2,0,0)}
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts,radius=radius,depth=length,
                                        location=xyz(*pos),rotation=rotations[axis])
    o = bpy.context.object
    o.name = name
    o.data.materials.append(material)
    bpy.ops.object.transform_apply(location=True,rotation=True,scale=True)
    o.data.polygons.foreach_set('use_smooth', [True]*len(o.data.polygons))
    o.data.set_sharp_from_angle(angle=.66)
    return o

def sidearm(kind):
    dual=kind=='akimbo'
    begin()
    steel=surface('steel',color=(.036,.044,.054))
    body=surface('coat',color=(.073,.090,.108)) if dual else surface('coat',color=(.150,.108,.068),wear=.8)
    black=surface('polymer',color=(.012,.014,.017))
    grip=surface('rubber',color=(.024,.028,.031))
    trim=surface('bright')
    accent=surface('accent',color=(.021,.40,.52)) if dual else surface('accent')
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
    finish(kind)
for weapon in [k for k in ('pistol','akimbo') if k in sys.argv] or ('pistol','akimbo'): sidearm(weapon)
