"""Blender background build for the two municipal vehicle shells in exterior_map."""
import sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parent))
from yard_kit import *

# Double-ended tram. Follow the corner radius of the enamel shell.
for e in (-1,1):
    def end(x,y,z,w,h,d,c,b=0):
        box(x,y,e*z,w,h,d,c,b)
    end(0,2.97,6.694,1.6,.36,.074,ink,.025)
    end(0,2.15,6.692,.065,1.15,.082,ivory,.012)
    end(0,1.38,6.701,.47,.26,.062,ink,.028)
    for i in range(4):
        end(0,1.29+.058*i,6.742,.405,.021,.032,steel)
    end(0,.48,6.71,1.54,.16,.17,steel,.035)
    end(0,.48,6.795,1.46,.078,.04,ink)
    end(0,.48,6.88,.32,.215,.24,ink,.035)
    end(0,.48,7.01,.185,.135,.05,brass,.018)
    for s in (-1,1):
        for y,h,c in ((.765,.052,brass),(1.725,.042,ink),(2.735,.055,ivory)):
            last=(0,y,e*6.706)
            for k in range(7):
                a=k*math.pi/12
                p=(s*(.45+.805*math.sin(a)),y,e*(5.9+.805*math.cos(a)))
                rod(last,p,h/2,c,8)
                last=p
        for dx,dz,c,r in ((.67,6.59,ink,.154),(.67,6.73,steel,.131),(.67,6.765,lamp if e<0 else red,.102)):
            rod((s*dx,1.1,e*dz),(s*dx,1.1,e*(dz+(.15 if c==ink else .04))),r,c,20)
        end(s*.865,2.2,6.55,.079,1.12,.105,ivory,.015)
        rod((s*.64,1.73,e*6.74),(s*.29,2.04,e*6.745),.017,ink)
        rod((s*.36,1.79,e*6.75),(s*.21,2.39,e*6.75),.021,steel)
        for i in range(3):
            end(s*.355,.952+i*.056,6.711,.225,.023,.026,ink)
        box(s*1.252,.78,0,.04,.044,11.76,brass)
        for q in (-.31,.31):
            z=e*3.66+q
            box(s*1.298,1.68,z,.045,.91,.035,steel)
            box(s*1.302,.855,z,.028,.36,.43,teal)
        box(s*1.275,.482,e*3.66,.27,.095,1.33,ink,.021)
        box(s*1.414,.49,e*3.66,.018,.048,1.26,brass)
        for q in (-.66,.66):
            box(s*1.276,1.61,e*3.66+q,.09,2.21,.068,ivory,.012)
            rod((s*1.36,.96,e*3.66+q),(s*1.36,1.86,e*3.66+q),.021,brass)
            for y in (.96,1.86):
                box(s*1.313,y,e*3.66+q,.12,.046,.052,steel)
        box(s*1.238,3.17,e*2.93,.048,.047,5.86,teal)
        for i in range(8):
            box(s*1.217,.444,e*(1.8+i*.115),.055,.21,.057,steel)
    y,z=(3.66,-3.3) if e<0 else (3.58,3.4)
    rod((0,y,z),(0,y+.04,z),.45,ink,24)
    for i in range(-4,5):
        box(0,y+.06,z+.09*i,2*math.sqrt(.45**2-(.09*i)**2),.035,.032,steel)
    rod((0,3.42,0),(0,3.42,z),.046,ink)
box(0,3.45,0,1.38,.17,.62,ink,.026)
tram=export('Tram',False)

# Outside broadcast cab, step rails, cooling and service compartments.
box(0,1.013,-4.168,1.21,.55,.09,ink,.034)
for i in range(6):
    box(0,.823+i*.077,-4.222,1.12,.03,.041,steel,.009)
box(0,1.02,-4.256,.192,.192,.04,ivory,.012,math.pi/4)
box(0,.565,-4.242,2.19,.105,.032,steel)
box(0,.585,-4.276,.52,.152,.053,ink,.012)
label("OB 04",.585,4.308,.38)
# Turn the cab plate and its lettering toward the street.
for v in bm.verts:
    if v.co.y < -4.30:
        v.co.x *= -1
        v.co.y *= -1
box(0,1.372,-4.163,2.12,.055,.064,steel)
box(0,2.428,-3.944,2.2,.094,.32,ink,.028)
box(0,2.493,-3.944,2.2,.04,.32,ivory)
for i in range(-2,3):
    box(i*.431,2.466,-4.11,.115,.05,.04,lamp)
for s in (-1,1):
    rod((s*.82,1.39,-4.22),(s*.42,1.56,-4.18),.019,ink)
    rod((s*.74,1.54,-4.186),(s*.088,1.59,-4.173),.022,ink)
    box(s*.836,.969,-4.17,.466,.373,.05,ink,.019)
    box(s*1.018,.95,-4.21,.063,.205,.053,brass)
    box(s*.802,1.15,-4.211,.34,.042,.027,steel)
    for y in (1.53,2.016):
        rod((s*1.08,y,-3.55),(s*1.36,y,-3.704),.025,steel)
    box(s*1.323,1.774,-3.768,.235,.565,.097,ink,.032)
    box(s*1.181,1.886,-3.365,.033,.85,.048,ink)
    box(s*1.18,1.304,-2.615,.06,.073,.24,steel,.012)
    box(s*1.178,1.447,-3.07,.034,.045,1.45,steel)
    for z in (-3.776,-2.364):
        box(s*1.179,1.895,z,.033,.926,.053,ink)
    box(s*1.178,2.336,-3.07,.034,.045,1.45,steel)
    box(s*1.139,1.093,-3.116,.048,.056,1.91,ivory)
    box(s*1.106,.517,-2.376,.31,.114,.436,steel,.023)
    for z in (-3.1,2.1,3):
        rod((s*1.12,.46,z),(s*1.18,.46,z),.251,steel,18)
        rod((s*1.18,.46,z),(s*1.21,.46,z),.121,ink,14)
        for i in range(6):
            a=i*math.pi/3
            box(s*1.192,.46+.187*math.sin(a),z+.187*math.cos(a),.046,.039,.039,ivory)
    box(s*1.25,3.51,1.02,.078,.082,6.21,steel)
    box(s*1.252,1.205,1,.053,.044,6.05,brass)
    for z in (-2,4.064):
        box(s*1.25,2.193,z,.076,2.704,.087,steel)
        box(s*1.277,3.448,z,.074,.09,.135,lamp)
    box(s*1.269,2.308,-1.605,.06,1.39,.575,ink)
    for i in range(13):
        box(s*1.31,1.748+i*.092,-1.605,.042,.033,.507,steel)
    for z in (-1.434,-.399,.636):
        box(s*1.128,.74,z,.23,.699,1.025,ink,.018)
        box(s*1.25,.74,z,.036,.622,.957,steel)
        box(s*1.279,.928,z,.052,.082,.22,ink)
    for z in (-1.795,1.25,3.81):
        box(s*1.282,1.007,z,.048,.069,.146,brass)
    # Rear equipment bay and lock bars
    box(s*.555,2.264,4.121,1.096,2.266,.056,ink)
    box(s*.555,2.264,4.155,1.018,2.194,.042,teal)
    box(s*.219,2.254,4.213,.046,2.18,.059,steel)
    for y in (1.29,2.123,3.205):
        box(s*.219,y,4.24,.108,.089,.084,ink)
        box(s*1.008,y,4.197,.234,.078,.056,steel)
    box(s*.346,1.809,4.267,.335,.064,.078,ivory,.012)
    box(s*.831,1.033,4.159,.106,.139,.08,brass)
    box(s*1.073,3.47,4.133,.158,.072,.084,red)
    for i in range(4):
        box(s*(.155+i*.293),.698,4.255,.132,.154,.034,red,angle=-.42)
box(0,.694,4.156,2.5,.161,.18,ivory,.017)
box(0,.465,4.13,1.239,.094,.41,steel,.014)
box(0,3.737,-.839,1.737,.376,1.504,steel,.052)
for i in range(9):
    box(0,3.755,-1.48+i*.155,1.77,.186,.073,ink)
for x in (-.6,.6):
    rod((x,3.56,.335),(x,4.398,.335),.019,ink)
    box(x,3.618,.335,.136,.138,.136,steel)
truck=export('Broadcast',False)
bpy.ops.object.select_all(action='SELECT')
bpy.ops.export_scene.gltf(filepath=str(ROOT/'assets/world/transit.glb'),use_selection=True,
    export_animations=False,export_vertex_color='MATERIAL',export_texcoords=False)
truck.location=pos(6,0,0)
bpy.ops.wm.save_as_mainfile(filepath=str(ROOT/'art/transit.blend'))
