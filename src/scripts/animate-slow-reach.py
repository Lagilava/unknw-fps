"""The player's reach for the device on their back (the ability on G), animated in Blender.

The player is exported from the running game holding a gun (src/scripts/export-player-hold.cjs), so the pose, the
clothes and the device are the real ones. The controls below are keyed on Bezier curves in chest space; the arm is
solved from them and every bone is keyed, then baked to src/modules/time_gesture_clip.ts.

    node src/scripts/export-player-hold.cjs /tmp            # writes /tmp/hold-rifle.glb
    python src/scripts/animate-slow-reach.py /tmp bake      # needs: pip install bpy==5.3.1 pillow
    python src/scripts/animate-slow-reach.py /tmp film back,left 0,8,14,20,25,35,43 out.jpg
    python src/scripts/animate-slow-reach.py /tmp blend out.blend

Move the handle (HX, HY, HZ, DROP) here and in time_pack.ts together.
"""
import bpy, sys, math, time
from mathutils import Vector, Matrix, Quaternion
def load(path):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=path, bone_heuristic='TEMPERANCE')
    arm=[o for o in bpy.data.objects if o.type=='ARMATURE'][0]
    r=bpy.data.objects['Third person player']; r.location=(0,0,0); r.rotation_mode='QUATERNION'; r.rotation_quaternion=(1,0,0,0); bpy.context.view_layer.update()
    return arm
def view(name,W=360,H=270):
    sc=bpy.context.scene
    # body: glTF x right,y up,-z ahead -> blender x right, y ahead, z up
    V={'game':((.62,-1.95,1.93),(.10,1.5,1.30),40,1.25),'left':((-1.75,-.35,1.55),(-.1,.05,1.3),40,1),'near':((-.75,-.75,1.45),(-.17,-.03,1.27),40,1),'back':((-.25,-1.5,1.7),(-.12,0,1.28),40,1),'front':((-.9,1.5,1.5),(-.1,0,1.3),40,1)}[name]
    cam=bpy.data.objects.get('cam')
    if not cam:
        cam=bpy.data.objects.new('cam',bpy.data.cameras.new('cam')); sc.collection.objects.link(cam); sc.camera=cam
        sun=bpy.data.objects.new('sun',bpy.data.lights.new('sun','SUN')); sun.data.energy=3; sun.data.angle=.1; sun.rotation_euler=(.7,-.5,.3); sc.collection.objects.link(sun)
        w=bpy.data.worlds.new('w'); sc.world=w; w.use_nodes=True; w.node_tree.nodes['Background'].inputs[0].default_value=(.5,.55,.62,1); w.node_tree.nodes['Background'].inputs[1].default_value=.9
        sc.render.engine='CYCLES'; sc.cycles.samples=6; sc.cycles.use_denoising=False; sc.cycles.max_bounces=2; sc.view_settings.view_transform='Standard'
        sc.render.use_persistent_data=True
    cam.location=V[0]; d=Vector(V[1])-Vector(V[0]); cam.rotation_euler=d.to_track_quat('-Z','Y').to_euler()
    cam.data.sensor_fit='VERTICAL'; cam.data.angle=math.radians(V[2])
    sc.render.resolution_x=W; sc.render.resolution_y=H; sc.render.image_settings.file_format='JPEG'
def shoot(path):
    bpy.context.scene.render.filepath=path; bpy.ops.render.render(write_still=True)
P='mixamorig'
def ax(d,h):
    """frame: x along limb, z hinge/palm normal"""
    x=d.normalized(); z=(h-x*h.dot(x)).normalized(); y=z.cross(x); return Matrix((x,y,z)).transposed()
class Rig:
    def __init__(s,path):
        s.arm=load(path); A=s.arm; s.W=A.matrix_world.copy(); s.Wi=s.W.inverted()
        pb=A.pose.bones; s.pb=pb
        s.live={b.name:(s.W@b.matrix).copy() for b in pb}
        s.basis0={b.name:b.matrix_basis.copy() for b in pb}
        s.rest={b.name:(s.W@b.bone.matrix_local).copy() for b in pb}
        r=lambda n:s.rest[P+n].translation
        s.scale=s.W.to_scale().x
        u=(r('LeftForeArm')-r('LeftArm')); f=(r('LeftHand')-r('LeftForeArm')); m=(r('LeftHandMiddle1')-r('LeftHand'))
        s.Lu=(s.live[P+'LeftForeArm'].translation-s.live[P+'LeftArm'].translation).length; s.Lf=(s.live[P+'LeftHand'].translation-s.live[P+'LeftForeArm'].translation).length
        dn=Vector((0,0,-1)); s.restdirs=(u,f,m)
        s.Fu=ax(u,dn); s.Ff=ax(f,dn); s.Fh=ax(m,dn)
        s.R={n:s.rest[P+n].to_3x3().normalized() for n in ['LeftArm','LeftForeArm','LeftHand']}
    def setw(s,name,R3,loc=None):
        """world rotation for a bone, keeping its place"""
        b=s.pb[P+name]; bpy.context.view_layer.update()
        cur=s.W@b.matrix; q=(R3).to_quaternion()
        M=Matrix.LocRotScale(cur.translation,q,cur.to_scale()); b.matrix=s.Wi@M
        bpy.context.view_layer.update()
    def turn(s,name,q):
        b=s.pb[P+name]; cur=(s.W@b.matrix); s.setw(name,(q.to_matrix()@cur.to_3x3().normalized()))
    def reset(s):
        for b in s.pb: b.matrix_basis=s.basis0[b.name]
        bpy.context.view_layer.update()
    def pose(s,k):
        """k: spine(lean fwd,twist left,side left) deg, head(nod,turn left,tilt left), clav(up,back), wrist xyz in chest space, elbow dir in chest space, roll, flex, dev, curl, thumb"""
        s.reset(); rad=math.radians
        def E(a): return Quaternion((1,0,0),-rad(a[0]))@Quaternion((0,0,1),rad(a[1]))@Quaternion((0,1,0),-rad(a[2]))
        ref=s.live[P+'Spine2']
        sp=k['spine']
        for n,w in (('Spine',.25),('Spine1',.35),('Spine2',.4)): s.turn(n,E([v*w for v in sp]))
        now=s.W@s.pb[P+'Spine2'].matrix; C=now@ref.inverted()   # chest space -> world
        C3=C.to_3x3().normalized()
        for n,w in (('Neck',.45),('Head',.55)): s.turn(n,E([v*w for v in k['head']]))
        up,back=k['clav']; s.turn('LeftShoulder',C3.to_quaternion()@(Quaternion((0,1,0),rad(up))@Quaternion((0,0,1),rad(back)))@C3.to_quaternion().inverted())
        S=(s.W@s.pb[P+'LeftArm'].matrix).translation
        T=C@Vector(k['wrist']); d=T-S; L=min(d.length,(s.Lu+s.Lf)*.995); d.normalize(); T=S+d*L
        e=C3@Vector(k['elbow']); e=(e-d*e.dot(d)).normalized()
        a=(s.Lu**2-s.Lf**2+L*L)/(2*L); Epos=S+d*a+e*math.sqrt(max(0,s.Lu**2-a*a))
        u=(Epos-S).normalized(); f=(T-Epos).normalized(); h=u.cross(f).normalized()
        s.setw('LeftArm',ax(u,h)@s.Fu.transposed()@s.R['LeftArm'])
        roll=rad(k['roll']); F=ax(f,h)
        s.setw('LeftForeArm',F@Matrix.Rotation(roll*.6,3,'X')@s.Ff.transposed()@s.R['LeftForeArm'])
        H=F@Matrix.Rotation(roll,3,'X')@Matrix.Rotation(rad(-k['flex']),3,'Y')@Matrix.Rotation(rad(k['dev']),3,'Z')
        s.setw('LeftHand',H@s.Fh.transposed()@s.R['LeftHand'])
        c=k['curl']
        for i,n in enumerate(['Index','Middle','Ring','Pinky']):
            for j in (1,2,3):
                b=s.pb[P+'LeftHand'+n+str(j)]; b.matrix_basis=Matrix.Identity(4); 
                bpy.context.view_layer.update(); hh=(s.W@s.pb[P+'LeftHand'].matrix).to_3x3().normalized()@s.R['LeftHand'].transposed()@s.Fh
                s.turn('LeftHand'+n+str(j),Quaternion(hh.col[1],rad(-c*(.9 if j==1 else 1.05))*1)@Quaternion(hh.col[2],rad([6,1,-4,-9][i]*(1-c/90) if j==1 else 0)))
        for j in (1,2,3): s.pb[P+'LeftHandThumb'+str(j)].matrix_basis=Matrix.Identity(4)
        bpy.context.view_layer.update()
        return Epos
    def holdkey(s):
        """the live hold read back as numbers"""
        g=lambda n:s.live[P+n]; S,E,T=g('LeftArm').translation,g('LeftForeArm').translation,g('LeftHand').translation
        u=(E-S).normalized(); f=(T-E).normalized(); h=u.cross(f).normalized(); d=(T-S).normalized(); e=(E-S); e=(e-d*e.dot(d)).normalized()
        H=g('LeftHand').to_3x3().normalized()@s.R['LeftHand'].transposed()@s.Fh; Q=ax(f,h).transposed()@H
        # Q = Rx(roll) Ry(-flex) Rz(dev)
        eu=Q.to_euler('ZYX')
        return dict(wrist=tuple(T),elbow=tuple(e),roll=math.degrees(eu.x),flex=-math.degrees(eu.y),dev=math.degrees(eu.z),spine=(0,0,0),head=(0,0,0),clav=(0,0),curl=25)
def sheet(files,out,cols):
    import subprocess
    n=len(files); inp=sum((['-i',f] for f in files),[]); w=360;h=270
    from PIL import Image
    im=Image.new('RGB',(w*cols,h*math.ceil(n/cols)))
    for i,f in enumerate(files): im.paste(Image.open(f),((i%cols)*w,(i//cols)*h))
    im.save(out,quality=88)
def handle(tp,drop=0):
    m=bpy.data.objects.get('grip')
    if not m:
        bpy.ops.mesh.primitive_cube_add(size=1); m=bpy.context.object; m.name='grip'; m.scale=(.018,.02,.085); m.parent=tp; m.matrix_parent_inverse=Matrix.Identity(4)
        mt=bpy.data.materials.new('g'); mt.use_nodes=True; mt.node_tree.nodes['Principled BSDF'].inputs[0].default_value=(.62,.25,.04,1); m.data.materials.append(mt)
    m.location=(HX,-HZ,HY-drop)
HX,HY,HZ=.094,1.268,-.186; DROP=.055
def reach(r,k,c,off=(.082,.028)):
    k=dict(k,wrist=tuple(c))
    for _ in range(4):
        r.pose(k); g=lambda n:(r.W@r.pb[P+n].matrix)
        C=(g('Spine2')@r.live[P+'Spine2'].inverted()); H=g('LeftHand').to_3x3().normalized()@r.R['LeftHand'].transposed()@r.Fh; Hc=C.to_3x3().normalized().transposed()@H
        k['wrist']=tuple(Vector(c)-Hc.col[0]*off[0]-Hc.col[2]*off[1])
    return k
def keys(r):
    tp=bpy.data.objects['Time pack']; r.reset(); lp=lambda x,y,z: tp.matrix_world@Vector((x,-z,y))
    c0,c1=lp(HX,HY,HZ),lp(HX,HY-DROP,HZ); out=(lp(HX,HY,HZ-.1)-c0)   # away from the back
    h=r.holdkey()
    grab=dict(spine=(5,20,5),head=(6,24,7),clav=(3,26),elbow=(-.75,-.15,-.38),roll=-138,flex=-6,dev=12,curl=38)
    A=reach(r,grab,c0)
    pre=reach(r,dict(grab,curl=8,flex=-16,spine=(3,17,3),head=(4,20,5),clav=(4,24)),c0+out*.6+Vector((-.045,0,-.02)))
    pull=reach(r,dict(grab,spine=(12,14,11),head=(12,18,2),clav=(-7,20),curl=52,dev=2),c1)
    settle=reach(r,dict(grab,spine=(9,15,8),head=(9,17,3),clav=(-3,20),curl=48,dev=4),c1+Vector((0,0,.006)))
    W=h['wrist']
    return [
     (0,  h),
     (4,  dict(h,wrist=(W[0]-.10,W[1]-.10,W[2]-.09),spine=(1,4,0),head=(1,3,1),clav=(2,3),curl=14,flex=-10,dev=8,elbow=(-.6,.1,-.75))),
     (11, dict(h,wrist=(-.33,.18,1.165),spine=(3,12,2),head=(3,14,4),clav=(3,15),curl=16,roll=-130,flex=6,dev=0,elbow=(-.6,-.65,-.45))),
     (17, pre),
     (20, A),
     (25, pull),
     (30, settle),
     (35, dict(pre,wrist=(-.36,.02,1.17),spine=(6,11,5),head=(6,11,2),clav=(1,17),curl=16,flex=8,dev=0,elbow=(-.45,-.85,-.35))),
     (43, dict(h,wrist=(-.24,.33,1.13),spine=(3,5,2),head=(3,4,0),clav=(1,7),curl=14,roll=-126,flex=4,dev=6,elbow=(-.7,-.2,-.55))),
     (52, dict(h,wrist=(W[0]-.05,W[1]-.05,W[2]-.07),spine=(0,0,-1),head=(0,-1,0),clav=(0,1),curl=10,flex=-20,dev=18)),
     (57, dict(h,curl=30)),
     (60, h)]
CH=dict(wrist=3,elbow=3,spine=3,head=3,clav=2,roll=1,flex=1,dev=1,curl=1)
def curves(r):
    K=keys(r); e=bpy.data.objects.new('Reach controls',None); bpy.context.scene.collection.objects.link(e)
    for c,n in CH.items(): e[c]=[0.0]*n if n>1 else 0.0
    for f,k in K:
        for c,n in CH.items(): e[c]=[float(v) for v in k[c]] if n>1 else float(k[c]); e.keyframe_insert(f'["{c}"]',frame=f)
    act=e.animation_data.action
    fcs=act.layers[0].strips[0].channelbags[0].fcurves
    for fc in fcs:
        for kp in fc.keyframe_points: kp.interpolation='BEZIER'; kp.handle_left_type=kp.handle_right_type='AUTO_CLAMPED'
        fc.update()
    T={(fc.data_path[2:-2],fc.array_index):fc for fc in fcs}
    def at(f): return {c:(tuple(T[c,i].evaluate(f) for i in range(n)) if n>1 else T[c,0].evaluate(f)) for c,n in CH.items()}
    return at
def drop(f): return 0 if f<20 else min(1,(f-20)/5)**1.5*DROP if f<30 else DROP

FRAMES=60; STEP=2
BONES=['LeftShoulder','LeftArm','LeftForeArm','LeftHand']+['LeftHand'+n+str(j) for n in ['Thumb','Index','Middle','Ring','Pinky'] for j in (1,2,3)]
def gltf_nodes(path):
    import json,struct
    d=open(path,'rb').read(); n=struct.unpack('<I',d[12:16])[0]; j=json.loads(d[20:20+n]); N=j['nodes']; W={}
    def walk(i,M):
        o=N[i]
        if 'matrix' in o: m=Matrix([o['matrix'][c::4] for c in range(4)])
        else:
            q=o.get('rotation',[0,0,0,1]); m=Matrix.LocRotScale(Vector(o.get('translation',[0,0,0])),Quaternion((q[3],*q[:3])),Vector(o.get('scale',[1,1,1])))
        M=M@m; W[o.get('name','')]=M.to_3x3().normalized()
        for c in o.get('children',[]): walk(c,M)
    for i in j['scenes'][0]['nodes']:
        N[i].pop('matrix',None); [N[i].pop(k,None) for k in ('translation','rotation')]; walk(i,Matrix.Identity(4))
    return W
def bake(r,at,path,out):
    """Blender turns bones to suit itself; the live pose, known in both, gives the turn back."""
    Z=Matrix(((1,0,0),(0,0,-1),(0,1,0))); G=gltf_nodes(path)
    Kb={n:r.live[P+n].to_3x3().normalized().transposed()@Z@G[P+n] for n in ['Spine2']+BONES}
    rows=[];last={}
    for f in range(0,FRAMES+1,STEP):
        k=at(f); r.pose(k); w={n:(r.W@r.pb[P+n].matrix).to_3x3().normalized()@Kb[n] for n in Kb}; row=[]
        for n in BONES:
            par='Spine2' if n=='LeftShoulder' else {'LeftArm':'LeftShoulder','LeftForeArm':'LeftArm','LeftHand':'LeftForeArm'}.get(n) or ('LeftHand' if n[-1]=='1' else n[:-1]+str(int(n[-1])-1))
            q=(w[par].transposed()@w[n]).to_quaternion()
            if n in last and q.dot(last[n])<0: q.negate()
            last[n]=q; row+=[q.x,q.y,q.z,q.w]
        rows.append([round(v,4) for v in row]+[round(v,2) for v in (*k['spine'],*k['head'])])
    o='// Baked by src/scripts/animate-slow-reach.py. Do not edit by hand.\n'
    o+='/** Frames a second, and the frame the hand closes on the handle. */\nexport const CLIP_FPS = %d, CLIP_STRIKE = %d;\n'%(60//STEP,20//STEP)
    o+='export const CLIP_BONES = '+str(BONES).replace("'",'"')+';\n'
    o+='/** Per frame: x, y, z, w for each bone in its parent, then the lean, twist and tilt of the torso and of the head in degrees. */\nexport const CLIP_FRAMES = [\n'
    o+=''.join('  ['+','.join(('%g'%v).replace('0.','.',1) if abs(v)<1 else '%g'%v for v in row)+'],\n' for row in rows)+'];\n'
    open(out,'w').write(o)
if __name__=='__main__':
    src,what,*rest=sys.argv[1:]; r=Rig(src+'/hold-rifle.glb'); at=curves(r); tp=bpy.data.objects['Time pack']
    if what=='bake': bake(r,at,src+'/hold-rifle.glb','src/modules/time_gesture_clip.ts')
    elif what=='film':
        fs=[]
        for v in rest[0].split(','):
            for f in map(int,rest[1].split(',')): r.pose(at(f)); handle(tp,drop(f)); view(v); q=f'/tmp/reach_{v}_{f}.jpg'; shoot(q); fs.append(q)
        sheet(fs,rest[2],6)
    else:
        for f in range(0,FRAMES+1):
            r.pose(at(f)); handle(tp,drop(f)); bpy.data.objects['grip'].keyframe_insert('location',frame=f)
            for n in ['Spine','Spine1','Spine2','Neck','Head']+BONES:
                b=r.pb[P+n]; b.rotation_mode='QUATERNION'; b.keyframe_insert('rotation_quaternion',frame=f)
        view('back'); sc=bpy.context.scene; sc.frame_start=0; sc.frame_end=FRAMES; sc.render.fps=60; bpy.ops.wm.save_as_mainfile(filepath=rest[0],compress=True)
