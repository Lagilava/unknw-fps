"""District curbside fittings. Run in Blender with -b -P src/scripts/build-district.py."""
import sys, random
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parent))
from yard_kit import *

rng = random.Random(7807)
oak, ash, rubber, wine, leaf, chalk, shadow, navy = range(8,16)
palette.extend([0xae6537,0xd69d5c,0x21262e,0x8b3026,0x608432,0xf5efe1,0x422c22,0x213d55])

def oval(x,y,z,w,h,d,c,detail=1):
    m=Matrix.Translation(pos(x,y,z)) @ Matrix.Diagonal((w,d,h,1))
    v=bmesh.ops.create_icosphere(bm,subdivisions=detail,radius=1,matrix=m)['verts']
    finish_part(v,c,0)
    for p in v:
        for f in p.link_faces:
            f.smooth=True

def drum(x1,x2,r,c,y=.8,z=0,n=32):
    rod((x1,y,z),(x2,y,z),r,c,n)

# Spun cable layers on the wooden drums. Leave timber visible through the hardware.
for i in range(14):
    x=-.42+.06*i
    drum(x+.001,x+.059,.564,ink)
    drum(x+.01,x+.05,.576,rubber if i not in (2,11) else brass)
for s in (-1,1):
    def flange(x,d,r,c):
        drum(x*s,(x+d)*s,r,c)
    flange(.491,.012,.24,ink)
    flange(.504,.016,.20,steel)
    flange(.521,.022,.112,ink)
    flange(.544,.012,.087,rubber)
    for k in range(8):
        a=k*math.pi/4
        y,z=math.sin(a),math.cos(a)
        drum(s*.49,s*.509,.042,ink,.8+.39*y,.39*z,12)
        drum(s*.509,s*.532,.029,steel,.8+.39*y,.39*z,6)
        drum(s*.52,s*.54,.018,ivory,.8+.16*y,.16*z,6)
        box(.496*s,.8+.612*y,.612*z,.014,.092,.026,brass)
    for k in (-2,-1,0,1,2):
        z=.259*k
        box(.491*s,.8,z,.002,2*math.sqrt(.74**2-z*z),.006,shadow)
    for q in (-1,1):
        box(.448*s,.093,q*.327,.195,.11,.183,brass,.014)
        box(.448*s,.151,q*.36,.16,.03,.067,ink)
export('Spool',False)

# ATA flight cases. Dimensions relative to the existing 1 x .8 x 1 shells.
for s in (-1,1):
    for y in (.028,.598,.644,.782):
        box(0,y,.505*s,1.01,.033,.026,steel)
        box(.505*s,y,0,.026,.033,1.01,steel)
    for q in (-1,1):
        box(.494*q,.4,.494*s,.048,.795,.048,steel)
        for y in (.035,.769):
            box(.486*q,y,.486*s,.096,.084,.096,ink,.018)
        for y in (.112,.714):
            box(.493*q,y,.522*s,.018,.018,.011,ivory)
        x=.31*q
        box(x,.611,.525*s,.099,.164,.018,ink,.007)
        box(x,.616,.54*s,.064,.13,.015,steel)
        box(x,.593,.556*s,.036,.058,.024,brass,.006)
        box(.505*s,.31,.316*q,.022,.442,.065,navy)
    box(0,.306,.512*s,.284,.15,.028,steel,.012)
    box(0,.306,.532*s,.244,.115,.014,ink)
    box(0,.311,.552*s,.19,.03,.031,steel,.009)
    box(.515*s,.362,0,.036,.163,.366,ivory,.006)
    for k in range(15):
        box(.537*s,.362,-.14+.02*k,.008,.096,.005+rng.random()*.009,ink)
    box(0,.49,.509*s,.341,.043,.013,brass)
    for q in (-1,1):
        box(.377*q,-.026,.38*s,.131,.072,.116,rubber,.016)
export('Flight',False)

# Shelter local origin is the roof centre, negative X is the platform.
for s in (-1,1):
    box(.607,1.23,2.5*s,.162,2.45,.158,teal,.018)
    box(.607,.169,2.5*s,.235,.267,.26,steel,.02)
    rod((.61,1.96,s*2.5),(-.36,2.536,s*2.5),.041,steel)
    box(-.024,2.56,s*2.5,1.764,.077,.116,teal)
    box(.594,1.382,1.25*s,.058,1.97,.05,steel)
    box(.01,2.446,1.244*s,.178,.087,1.908,ink,.014)
    box(.01,2.393,1.244*s,.102,.034,1.814,lamp)
    box(.184,.288,1.511*s,.153,.511,.159,teal,.019)
    box(.184,.076,1.511*s,.395,.08,.287,steel)
    box(.447,1.346,2.45*s,.075,1.667,.049,teal)
for y in (.462,2.339):
    box(.609,y,0,.087,.083,5.026,teal)
for y in (1.238,1.302):
    box(.557,y,0,.018,.023,4.955,ivory)
for k in range(30):
    box(.551,1.392,-2.32+.16*k,.018,.049,.074,brass)
for i in range(5):
    box(.04+.092*i,.602,0,.081,.061,3.823,oak if i%2 else ash,.009)
for i in range(3):
    box(.438+.018*i,.772+.112*i,0,.063,.094,3.823,oak,.011)
for z in (-1.855,-.635,.635,1.855):
    box(.193,.505,z,.565,.092,.063,ink)
    rod((.455,.488,z),(.527,1.086,z),.031,teal)
    rod((.421,.821,z),(-.044,.821,z),.023,steel)
    rod((-.044,.821,z),(-.044,.532,z),.023,steel)
box(-.961,2.631,0,.055,.237,5.846,teal,.011)
box(-.995,2.562,0,.017,.032,5.827,brass)
box(.59,1.37,0,.069,1.93,.072,teal)
box(.59,2.23,-3.3,.137,.137,1.03,brass,.015)
box(.59,.324,-3.3,.137,.34,1.03,teal,.015)
for z in (-3.794,-2.806):
    box(.57,1.296,z,.116,1.929,.06,steel)
export('Shelter',False)

# Bistro set: bent steel frames, stained timber slats and a pedestal table.
for y,h,r,c in ((.145,.05,.247,ink),(.186,.039,.182,steel),(.486,.64,.043,ink),
                (.768,.04,.144,steel),(.81,.045,.39,teal),(.839,.018,.395,brass),(.858,.024,.382,chalk)):
    rod((0,y-h/2,0),(0,y+h/2,0),r,c,32)
for s in (-1,1):
    for q in (-1,1):
        for a in (-1,1):
            rod((q*.214,.125,s*(.68+a*.203)),(q*.173,.556,s*(.68+a*.163)),.018,ink)
            rod((q*.176,.485,s*(.68+a*.171)),(-q*.176,.485,s*(.68+a*.171)),.014,ink)
        rod((q*.173,.518,s*.847),(q*.201,1.012,s*.932),.018,teal)
        rod((q*.18,.501,s*.491),(q*.18,.501,s*.883),.02,ink)
    for i in range(5):
        box(0,.546,s*(.504+i*.089),.438,.044,.078,wine if i%2 else red,.008)
    for i in range(3):
        box(0,.744+i*.103,s*(.86+i*.018),.44,.085,.043,red if i!=1 else wine,.011)
    for q in (-1,1):
        rod((q*.179,.308,s*.49),(q*.179,.308,s*.871),.012,ink)
# Cup, saucer, espresso and loop handle.
for y,h,r,c in ((.876,.012,.092,ivory),(.926,.091,.052,chalk),(.973,.005,.044,shadow)):
    rod((.113,y-h/2,.169),(.113,y+h/2,.169),r,c,18)
for i in range(7):
    def handle(k):
        return (.158+.04*math.sin(math.pi*k/7),.926+.032*math.cos(math.pi*k/7),.169)
    rod(handle(i),handle(i+1),.007,chalk,6)
rod((-.035,.87,-.067),(-.035,.994,-.067),.053,red,12)
for k in range(9):
    a=k*2.4
    rod((-.035,.978,-.067),(-.035+.077*math.sin(a),1.028+.009*k,-.067+.077*math.cos(a)),.019,leaf if k%2 else teal,5)
export('Bistro',False)

# Vented produce boxes with corner blocks, staggered fruit and leaves.
palette.extend([0xc53a22,0xf55c28,0xe99b14,0xffc635,0x669523,0x91ae2c])
for s in (-1,1):
    box(.49*s,.531,0,.06,.174,1.495,teal)
    for z in (-.673,.673):
        box(.403*s,.366,z,.095,.486,.095,teal)
        box(.403*s,.147,z,.137,.055,.146,ink)
    box(.415*s,.261,0,.068,.08,1.393,oak)
box(-.24,.707,0,.461,.175,1.493,oak)
box(0,.592,0,.977,.057,1.493,shadow)
for z in (-.682,.682):
    box(0,.26,z,.906,.076,.081,teal)
export('Market',False)
for kind,name in enumerate(('Tomato','Lemon','Lime')):
    x=y=z=0
    box(x,y+.024,z,.449,.049,.458,shadow)
    for s in (-1,1):
        for q in (-1,1):
            box(x+s*.196,y+.079,z+q*.198,.038,.158,.038,ash)
        for level in (.048,.123):
            box(x+s*.216,y+level,z,.023,.061,.468,ash if level>.1 else oak)
            box(x,y+level,z+s*.222,.417,.061,.023,oak if level>.1 else ash)
    for k in range(13):
        n=3 if k<9 else 2
        a=k if k<9 else k-9
        px=x+(.131*(a%n-(n-1)*.5))+rng.uniform(-.009,.009)
        pz=z+(.134*(a//n-(n-1)*.5))+rng.uniform(-.009,.009)
        py=y+(.119 if k<9 else .211)+rng.uniform(-.008,.008)
        r=rng.uniform(.062,.071)
        oval(px,py,pz,r*(1.16 if kind==1 else 1),r*(.89 if kind==0 else 1),r*.96,16+kind*2+rng.randrange(2),2)
        if k>=9:
            rod((px,py+.044,pz),(px+.008,py+.081,pz),.005,shadow,5)
            oval(px+.024,py+.068,pz,.032,.008,.015,leaf)
            if kind==0:
                oval(px,py+.065,pz,.012,.009,.037,leaf)
    box(.235,.089,0,.019,.112,.33,teal,.006)
    export(name,False)

bpy.ops.object.select_all(action='SELECT')
bpy.ops.export_scene.gltf(filepath=str(ROOT/'assets/world/district.glb'),use_selection=True,
    export_animations=False,export_vertex_color='MATERIAL',export_texcoords=False)
for i,obj in enumerate(bpy.context.selected_objects):
    obj.location=pos(i*3,0,0)
bpy.ops.wm.save_as_mainfile(filepath=str(ROOT/'art/district.blend'))
