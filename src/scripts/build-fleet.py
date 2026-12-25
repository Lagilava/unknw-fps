"""Blender 5.3. Saloon fittings in local metres, nose along +X."""
import sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parent))
from yard_kit import *
from math import sin,cos,tau
palette[:]=[0x10161a,0x30373a,0x5e676a,0xc88c30,0xe3d9bd,0x9e3421,0xa2abae,0xffdf8e]
# Slotted intake, surrounds, bumper and number plates.
box(2.215,.469,0,.043,.247,1.08,ink,.019)
for j in range(5):
    box(2.245,.371+j*.046,0,.019,.012,1.016,mint)
for s in (-1,1):
    box(2.189,.439,s*.656,.077,.15,.192,ink,.019)
    box(2.231,.455,s*.656,.014,.021,.129,ivory)
    # Twin projector wells follow the swept nose. The game keeps a thin
    # separate emissive strip per side so alarm pulses remain independent.
    box(2.179,.592,s*.58,.106,.149,.462,ink,.024,yaw=s*.22)
    for z in (.478,.636):
        x=2.222-.22*(z-.58)
        for start,end,radius,finish in ((-.025,.022,.061,steel),(.021,.028,.048,ink),(.027,.033,.032,ivory)):
            rod((x+start,.588,s*(z+start*.22)),(x+end,.588,s*(z+end*.22)),radius,finish,16)
    box(2.195,.586,s*.768,.023,.085,.042,brass,.009,yaw=s*.22)
    box(2.16,.295,s*.595,.129,.076,.447,teal,.019,yaw=s*.17)
    box(2.203,.314,0,.102,.059,1.03,teal,.012)
    # Recessed fog light and wing mirror cap.
    rod((2.194,.398,s*.694),(2.24,.398,s*.694),.042,steel,14)
    rod((2.238,.398,s*.694),(2.245,.398,s*.694),.029,ink,14)
    box(.78,.988,s*.974,.181,.119,.232,teal,.046)
    box(.847,.993,s*1.019,.026,.016,.113,ivory,.004)
    box(-2.203,.714,s*.367,.026,.109,.69,ink,.009)
    box(-2.228,.718,s*.384,.014,.04,.586,red)
    rod((-2.12,.298,s*.55),(-2.236,.298,s*.55),.048,steel,12)
    rod((-2.232,.298,s*.55),(-2.239,.298,s*.55),.039,ink,12)
    box(-.005,.34,s*.92,1.82,.042,.033,teal,.009)
    box(-.005,.347,s*.939,1.79,.009,.008,steel)
    for x in (-.28,.803,-.854):
        box(x,.602,s*.924,.012,.464,.008,ink)
    for x in (-1.32,1.32):
        # Hub caps, bolts, valve and the second bead on the sidewall.
        for r,z,c in ((.083,.933,teal),(.058,.942,steel),(.031,.951,ink)):
            rod((x,.34,s*(z-.013)),(x,.34,s*z),r,c,16)
        for i in range(5):
            a=tau*i/5
            u=x+.061*sin(a)
            y=.34+.061*cos(a)
            rod((u,y,s*.938),(u,y,s*.95),.011,ink,6)
        for i in range(24):
            a,b=tau*i/24,tau*(i+1)/24
            rod((x+.283*sin(a),.34+.283*cos(a),s*.91),(x+.283*sin(b),.34+.283*cos(b),s*.91),.006,teal,4)
    # Pinstripe, mirror glass and aperture trim.
    box(.695,.99,s*.98,.016,.078,.154,ink,.007)
    box(-.32,.911,s*.86,1.75,.018,.017,steel)
    for a,b in [((-.28,.906,.846),(-.28,1.365,.655)),((.592,.909,.846),(.255,1.348,.666)),((-1.29,.905,.828),(-.954,1.331,.655))]:
        rod((a[0],a[1],s*a[2]),(b[0],b[1],s*b[2]),.019,teal,6)
    for x,y,z in [(2.264,.428,0),(-2.228,.503,0)]:
        if s<0: continue
        box(x,y,z,.022,.115,.452,ivory,.008)
        for j in range(6):
            box(x+(.013 if x>0 else -.013),y,(j-2.5)*.055,.005,.064,.027 if j%2 else .013,ink)
body=export('SaloonTrim',False)
# Removable municipal work rack for the road crew variants only.
for x in (-.817,.145):
    for s in (-1,1):
        box(x,1.412,s*.535,.134,.122,.118,ink,.017)
    box(x,1.49,0,.094,.064,1.48,steel,.013)
    for z in (-.67,.67):
        box(x,1.49,z,.098,.083,.117,ink,.011)
for z in (-.432,.046):
    box(-.36,1.566,z,2.934,.087,.067,brass,.012)
for i in range(12):
    x=-1.702+i*.244
    rod((x,1.566,-.42),(x,1.566,.042),.025,steel,8)
for x in (-.817,.145):
    for z in (-.432,.046):
        box(x,1.565,z,.081,.108,.09,red,.009)
for z in (.294,.455):
    rod((-1.613,1.602,z),(.91,1.602,z),.074,teal,12)
    for x in (-.817,.145):
        rod((x-.027,1.602,z),(x+.027,1.602,z),.083,steel,12)
    rod((.91,1.602,z),(.924,1.602,z),.056,ink,12)
rack=export('CrewRack',False)
bpy.ops.object.select_all(action='SELECT')
bpy.ops.export_scene.gltf(filepath=str(ROOT/'assets/world/fleet.glb'),use_selection=True,export_animations=False,export_vertex_color='MATERIAL',export_texcoords=False)
bpy.ops.wm.save_as_mainfile(filepath=str(ROOT/'art/fleet.blend'))
