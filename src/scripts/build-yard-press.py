import sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parent))
from yard_kit import *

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
