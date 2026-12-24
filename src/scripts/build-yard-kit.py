"""Run from the repo root in Blender 5.3. Local Y is height, +Z faces the player."""
import sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parent))
from yard_kit import *
from math import sin, cos, tau

def disc(x,y,z,r,d,c,n=24):
    rod((x,y,z-d/2),(x,y,z+d/2),r,c,n)

def band(y,r,h,c,n=24):
    rod((0,y-h/2,0),(0,y+h/2,0),r,c,n)

def blade(profile,z,d,c):
    # Closed, chamfered plates for the carved flight feathers.
    v = [[bm.verts.new(pos(x,y,t)) for x,y in profile] for t in (z-d/2,z+d/2)]
    faces = [bm.faces.new(v[0]),bm.faces.new(v[1])]
    for j in range(len(profile)):
        faces.append(bm.faces.new((v[0][j-1],v[0][j],v[1][j],v[1][j-1])))
    bmesh.ops.recalc_face_normals(bm,faces=faces)
    finish_part(v[0]+v[1],c,min(.008,d*.19))

# Union salvage trunk: hollow interior, pressed ribs, twin toggle catches and folding handles.
palette[:] = [0x151e23,0x215253,0x457573,0xce8a37,0xe5d5ac,0xb94320,0x88969c,0xffdf97]
box(0,.083,0,1.82,.155,1.04,ink,.03)
for s in (-1,1):
    box(0,.426,s*.465,1.76,.655,.095,teal,.022)
    box(s*.845,.435,0,.1,.65,.98,teal,.02)
    for y in (.14,.716):
        box(0,y,s*.506,1.77,.063,.045,brass,.01)
        box(s*.887,y,0,.052,.063,1.02,brass,.008)
    for j in (-3,-2,-1,1,2,3):
        box(j*.212,.42,s*.514,.154,.435,.032,mint,.014)
    for x in (-.815,-.524,.524,.815):
        box(x,.42,s*.532,.098,.695,.053,ink,.02)
        box(x,.42,s*.56,.075,.666,.014,brass,.005)
        for y in (.155,.69):
            disc(x,y,s*.575,.024,.018,steel,6)
    for z in (-.23,.23):
        box(s*.913,.45,z,.06,.17,.102,brass,.012)
        rod((s*.947,.45,z),(s*.947,.304,z),.025,steel)
    rod((s*.947,.304,-.23),(s*.947,.304,.23),.04,ink)
    x = s*.524
    box(x,.68,.579,.145,.16,.052,steel,.013)
    box(x,.692,.611,.085,.097,.016,ink,.005)
    rod((x-.069,.719,.632),(x+.069,.719,.632),.019,brass)
    box(x,.678,.63,.058,.105,.017,brass,.005)

box(0,.43,0,1.55,.045,.82,ink)
for j in range(11):
    box((j-5)*.135,.458,0,.09,.016,.77,steel)
for r,z,c in [(.309,.55,ink),(.283,.572,brass),(.246,.595,ink)]:
    disc(0,.415,z,r,.028,c,32)
for j in range(12):
    a=j*tau/12
    disc(.265*sin(a),.415+.265*cos(a),.594,.013,.016,ivory,6)
body=export('Salvage',False)

# Pivot is on the rear lower lip, not the centre.
box(0,.083,.51,1.81,.154,1.056,teal,.036)
for z in (.026,.994):
    box(0,.143,z,1.795,.052,.078,brass,.013)
for x in (-.815,-.524,.524,.815):
    box(x,.1,.51,.106,.19,1.082,brass,.022)
    box(x,.196,.51,.055,.012,.91,ink,.005)
for j in range(7):
    box(0,.166,.51+(j-3)*.114,.872,.037,.066,mint,.013)
for x in (-.524,.524):
    rod((x-.12,.013,.01),(x+.12,.013,.01),.048,steel)
lid=export('Hatch',False)
# Arc and round dot, centred on the pivot even while the latch rocks.
path=[(.099*cos(tau*j/24),.073+.097*sin(tau*j/24)) for j in range(12,-1,-1)]
path.extend([(.083,.025),(.02,-.018),(0,-.052),(0,-.071)])
for (x,y),(xx,yy) in zip(path,path[1:]):
    rod((x,y,0),(xx,yy,0),.023,lamp,10)
    disc(x,y,0,.023,.03,lamp,10)
disc(0,-.144,0,.031,.035,lamp)
mark=export('Medallion',False)

# Flush segmented antenna with twelve radial bus bars, below the animated rings.
band(-.133,.87,.086,ink,36)
band(-.079,.724,.034,steel,36)
band(-.044,.58,.05,teal,36)
band(-.016,.39,.046,ink,36)
for j in range(12):
    a=tau*j/12
    for r,y,w,h,d,c in [(.741,-.052,.31,.09,.203,brass),(.74,-.006,.22,.012,.139,ink),
                         (.737,.004,.124,.012,.036,lamp),(.496,-.009,.068,.06,.234,steel)]:
        box(r*sin(a),y,r*cos(a),w,h,d,c,min(h*.16,.009),yaw=a)
relay=export('Antenna',False)
# Rig space on Pete's back. A short aerial clears the helmet as he aims.
box(0,1.333,-.111,.179,.202,.046,ink,.018)
box(0,1.343,-.14,.164,.171,.034,teal,.012)
box(0,1.29,-.157,.168,.072,.009,ink,.004)
for j in range(5):
    box(-.033,1.266+j*.012,-.163,.073,.005,.006,steel,.001)
for s in (-1,1):
    box(s*.082,1.339,-.142,.018,.19,.037,ink,.006)
    box(s*.082,1.385,-.164,.018,.041,.01,brass,.003)
    rod((s*.051,1.424,-.131),(s*.051,1.45,-.131),.013,ink,12)
    rod((s*.051,1.445,-.131),(s*.051,1.45,-.131),.0135,red,12)
box(0,1.377,-.161,.13,.058,.016,ink,.006)
for j in range(8):
    box(.048-j*.014,1.378,-.171,.009,.012+j*.003,.004,lamp if j<5 else mint)
disc(.043,1.294,-.166,.022,.012,brass)
disc(.043,1.294,-.173,.015,.008,ink)
rod((.051,1.448,-.131),(.072,1.537,-.13),.004,ink)
# Radio cradle with webbing, adjusters and lower tie downs
for s in [-1,1]:
    box(s*.082,1.447,-.103,.032,.144,.026,ink,.005,s*.32)
    box(s*.082,1.447,-.118,.019,.132,.006,teal,.002,s*.32)
    box(s*.087,1.462,-.123,.038,.024,.009,steel,.003,s*.32)
    box(s*.087,1.462,-.128,.026,.013,.004,ink,.001,s*.32)
    box(s*.065,1.226,-.108,.029,.099,.023,ink,.004,-s*.39)
    box(s*.076,1.199,-.122,.035,.018,.01,brass,.003,-s*.39)
radio=export('ReceiverPack',False)
bpy.ops.object.select_all(action='SELECT')
bpy.ops.export_scene.gltf(filepath=str(ROOT/'assets/world/yard-kit.glb'),use_selection=True,export_animations=False,
                          export_vertex_color='MATERIAL',export_texcoords=False)
radio.location=pos(-1.6,0,0)
lid.location=pos(0,.79,-.51)
mark.location=pos(0,.42,.619)
relay.location=pos(3,.18,0)

# Ferry memorial: cast bronze guardian above a stepped stone quay.
palette[:] = [0x172630,0x305655,0x497570,0xb98c48,0xd2c6aa,0x934e31,0x647177,0xffdc93]
for y,r,h,c in [(.021,.333,.042,steel),(.059,.299,.034,ink),(.088,.285,.028,brass),
                (.166,.245,.132,teal),(.237,.272,.027,brass),(.262,.253,.024,ink)]:
    band(y,r,h,c,12)
for j in range(12):
    a=tau*j/12
    rod((.243*sin(a),.106,.243*cos(a)),(.243*sin(a),.226,.243*cos(a)),.012,brass,6)
# Raised neck and faceted collar connect the mask to the mantle.
band(.742,.063,.132,ink,8)
band(.742,.086,.026,brass,8)
for s in (-1,1):
    for j in range(6):
        x=.13+j*.039
        top=1.04-j*.084
        blade([(s*.068,.524-j*.019),(s*(x-.029),top-.137),(s*(x+.056),top),
               (s*(x+.037),top-.211),(s*.119,.4-j*.015)],-.052-j*.009,.054,teal if j%2 else mint)
        rod((s*.103,.472-j*.02,-.023-j*.009),(s*(x+.047),top-.042,-.023-j*.009),.007,brass,5)
    blade([(0,.285),(s*.17,.292),(s*.081,.574),(s*.177,.735),(0,.67)],.018,.153,teal)
    for j in range(3):
        blade([(s*(.015+j*.05),.308),(s*(.052+j*.05),.308),(s*(.014+j*.027),.568)],.099,.018,mint)
    blade([(s*.035,.715),(s*.19,.76),(s*.169,.644),(s*.068,.55)],.086,.084,brass)
    blade([(s*.059,.698),(s*.168,.731),(s*.151,.654),(s*.076,.594)],.133,.019,ink)
    rod((s*.154,.65,.121),(s*.043,.56,.172),.029,teal)
    rod((s*.07,.558,.177),(s*.03,.565,.18),.022,brass)
    blade([(0,.755),(s*.07,.808),(s*.047,.895),(0,.93)],.045,.124,ink)
    blade([(0,.821),(s*.09,.881),(s*.055,.816),(0,.772)],.118,.018,brass)
    rod((s*.012,.81,.131),(s*.048,.833,.131),.006,lamp)
for j in range(32):
    a,b=tau*j/32,tau*(j+1)/32
    rod((.142*sin(a),.856+.142*cos(a),-.096),(.142*sin(b),.856+.142*cos(b),-.096),.009,brass,6)
for y,r,z in [(.638,.059,.156),(.167,.051,.248)]:
    disc(0,y,z,r,.031,ink)
    disc(0,y,z+.021,r*.78,.025,brass)
    disc(0,y,z+.04,r*.53,.019,lamp)
guardian=export('quay-guardian')
guardian.location=pos(-3,0,0)
guardian.scale=(3,3,3)
bpy.ops.wm.save_as_mainfile(filepath=str(ROOT/'art/yard-kit.blend'))
