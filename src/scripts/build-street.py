"""Blender 5.3. Detail layers for the existing street props, in metres."""
import sys
from pathlib import Path
from math import sin,cos,tau
import random
sys.path.insert(0,str(Path(__file__).resolve().parent))
from yard_kit import *

# Keep the origin on the pavement for every instance.
for side in (-1,1):
    for i in range(8):
        for y,c in ((.95,red),(.62,ivory)):
            x=-.861+i*.246
            quad=[bm.verts.new(pos(x+dx,y+dy,side*.0265)) for dx,dy in
                  ((-.109,-.109),(.003,-.109),(.109,.109),(-.003,.109))]
            bm.faces.new(quad if side>0 else quad[::-1]).material_index=c
    for x in (-.85,.85):
        box(x,.078,side*.245,.17,.115,.17,ink,.014)
        for y in (.95,.62):
            rod((x,y,side*.029),(x,y,side*.044),.024,steel,8)
        box(x,.34,0,.09,.042,.09,brass)
rod((.85,1.065,0),(.85,1.112,0),.105,ink,12)
rod((.85,1.23,0),(.85,1.254,0),.09,brass,12)
export('Barricade',False)

for s in (-1,1):
    for x in (-.69,.69):
        rod((x-.056,.098,s*.36),(x+.056,.098,s*.36),.098,ink,12)
        rod((x-.06,.098,s*.36),(x+.06,.098,s*.36),.047,steel,10)
        box(x,.185,s*.36,.147,.095,.126,steel,.009)
    box(0,1.195,s*.573,1.96,.06,.06,ink,.009)
    for x in (-.79,-.56,.56,.79):
        rod((x,.237,s*.478),(x,1.18,s*.573),.022,steel,8)
    box(0,.837,s*.55,.58,.29,.023,ivory,.008)
    for i in range(5):
        box((i-2)*.095,.837,s*.566,.046,.219,.009,teal,0,.39)
    box(s*.27,1.326,0,.046,.06,1.09,ink,.008)
    rod((s*.976,.99,-.32),(s*.976,.99,.32),.028,steel)
    for z in (-.3,.3):
        rod((s*.88,.99,z),(s*.976,.99,z),.028,ink)
export('Refuse',False)

for s in (-1,1):
    for b in (-1,1):
        box(s*.485,.397,b*.485,.066,.79,.066,steel,.006)
        for y in (.065,.735):
            box(s*.495,y,b*.495,.086,.116,.086,ink,.009)
    for y in (.1,.7):
        box(0,y,s*.506,1,.054,.023,steel)
        box(s*.506,y,0,.023,.054,1,steel)
    box(0,.4,s*.505,.23,.118,.025,ink,.008)
    box(0,.403,s*.522,.16,.024,.024,steel,.004)
    for x in (-.306,.306):
        box(x,.4,s*.505,.053,.803,.017,brass)
        box(x,.4,s*.52,.07,.087,.018,ink)
        box(x,.805,0,.053,.012,1,brass)
        box(s*.507,.4,x,.019,.8,.056,brass)
export('Freight',False)

for s in (-1,1):
    for y,r,h in (() if s<0 else ((.18,.302,.068),(.43,.28,.032),(1.26,.287,.031),(1.44,.312,.05))):
        rod((0,y-h/2,0),(0,y+h/2,0),r,ink,24)
    box(0,1.157,s*.258,.31,.109,.052,ink,.012)
    box(0,1.211,s*.29,.34,.025,.102,brass,.006)
    box(0,.85,s*.263,.258,.344,.026,steel,.007)
    box(0,.85,s*.278,.216,.301,.012,ivory)
    for j in range(5):
        box(0,.946-j*.046,s*.287,.176 if j!=4 else .084,.014,.01,ink)
rod((0,1.586,0),(0,1.641,0),.061,brass)
export('Post',False)

for s in (-1,1):
    box(0,.342,s*.56,3.22,.429,.026,teal,.006)
    for j in range(24):
        box(-1.529+j*.133,.342,s*.585,.081,.426,.031,mint if j%4 else teal)
    box(s*1.608,.34,0,.037,.43,1.11,teal)
    for x in (-1.35,1.35):
        box(x,.12,s*.565,.162,.08,.052,ink)
rng=random.Random(524)
palette.extend([0x344d26,0x627d38,0x94a848,0x245838])
for i in range(82):
    x,z=rng.uniform(-1.5,1.5),rng.choice([-1,1])*rng.uniform(.08,.53)
    for j in range(7):
        a=tau*j/7+rng.random()
        h=rng.uniform(.3,.76)
        def v(t,w,y):
            return bm.verts.new(pos(x+t*cos(a)-w*sin(a),y,z+t*sin(a)+w*cos(a)))
        base=v(0,0,.68)
        tip=v(.25,0,.68+h)
        mid=v(.08,0,.68+h*.83)
        for k in [-1,1]:
            edge=v(.103,k*.063,.68+h*.65)
            for tri in [(base,edge,mid),(mid,edge,tip)]:
                bm.faces.new(tri if k>0 else tri[::-1]).material_index=rng.choice([8,9,10,11])
export('Garden',False)
bpy.ops.object.select_all(action='SELECT')
bpy.ops.export_scene.gltf(filepath=str(ROOT/'assets/world/street.glb'),use_selection=True,export_animations=False,export_vertex_color='MATERIAL',export_texcoords=False)
for i,obj in enumerate(bpy.context.selected_objects):
    obj.location=pos(i*4,0,0)
bpy.ops.wm.save_as_mainfile(filepath=str(ROOT/'art/street.blend'))
