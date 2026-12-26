"""The player's reach for the device on their back (the ability on G), animated in Blender.

The player is exported from the running game holding a gun (src/scripts/export-player-hold.cjs), so the pose, the
clothes and the device are the real ones. The arm's path is a recording of a person (ARCHER below), fitted to the
player's shoulder and to the grip; the body, the hand and the way back to the gun are keyed around it. Every bone is
then baked to src/modules/time_gesture_clip.ts.

    node src/scripts/export-player-hold.cjs /tmp            # writes /tmp/hold-rifle.glb
    python src/scripts/animate-slow-reach.py /tmp bake      # needs: pip install bpy==5.3.1 pillow
    python src/scripts/animate-slow-reach.py /tmp film back,left,near,nearfront 0,10,16,20,28,33,40,48 out.jpg
    python src/scripts/animate-slow-reach.py /tmp blend out.blend

The grip's place and its pull (GRIP, PULLED, PULL, FREE) are the same numbers as in time_pack.ts.
Motion data: mocap.cs.cmu.edu, created with funding from NSF EIA-0196217. Free for any use.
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
    V={'game':((.62,-1.95,1.93),(.10,1.5,1.30),40,1.25),'left':((-1.75,-.35,1.55),(-.1,.05,1.3),40,1),'near':((-1.0,-.95,1.75),(-.12,.1,1.42),33,1),'nearfront':((-1.35,.9,1.65),(-.1,.12,1.4),33,1),'back':((-.25,-1.5,1.7),(-.12,0,1.28),40,1),'front':((-.9,1.5,1.5),(-.1,0,1.3),40,1)}[name]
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
def handle(tp,f):
    m=bpy.data.objects.get('grip')
    if not m:
        bpy.ops.mesh.primitive_cube_add(size=1); m=bpy.context.object; m.name='grip'; m.scale=(.085,.02,.02); m.parent=tp; m.matrix_parent_inverse=Matrix.Identity(4)
        mt=bpy.data.materials.new('g'); mt.use_nodes=True; mt.node_tree.nodes['Principled BSDF'].inputs[0].default_value=(.62,.25,.04,1); m.data.materials.append(mt)
    x,y,z=grip(f); m.location=(x,-z,y)
# The rule for this move: a real arm must be able to do it. So the arm's path is a recording of a person,
# an archer taking an arrow from the quiver over the shoulder of the same arm (CMU motion capture, subject 79 trial 86,
# mirrored). Each row: seconds, where the wrist is from the shoulder and which way the elbow points, both as
# (out, ahead, up) in the chest and in arm lengths.
ARCHER=[
 (1.08,(0.04,0.05,-0.77),(-0.02,-0.28,-0.47)),
 (1.10,(0.07,0.1,-0.7),(-0.01,-0.28,-0.47)),
 (1.12,(0.1,0.15,-0.62),(0.02,-0.27,-0.48)),
 (1.14,(0.13,0.23,-0.46),(0.07,-0.21,-0.5)),
 (1.16,(0.14,0.28,-0.35),(0.13,-0.14,-0.51)),
 (1.18,(0.16,0.31,-0.17),(0.22,0.01,-0.5)),
 (1.20,(0.16,0.31,-0.07),(0.28,0.11,-0.46)),
 (1.22,(0.16,0.3,0.01),(0.33,0.2,-0.39)),
 (1.24,(0.14,0.26,0.11),(0.37,0.29,-0.28)),
 (1.26,(0.13,0.23,0.15),(0.39,0.32,-0.21)),
 (1.28,(0.12,0.2,0.19),(0.42,0.34,-0.12)),
 (1.30,(0.12,0.18,0.21),(0.43,0.33,-0.08)),
 (1.32,(0.12,0.18,0.23),(0.43,0.33,-0.06)),
 (1.34,(0.12,0.16,0.25),(0.44,0.33,-0.02)),
 (1.36,(0.11,0.16,0.25),(0.44,0.32,-0.01)),
 (1.38,(0.11,0.15,0.26),(0.45,0.32,-0)),
 (1.40,(0.11,0.15,0.26),(0.45,0.31,0)),
 (1.42,(0.11,0.14,0.26),(0.45,0.31,0.01))
]
# The grip on the shoulder strap, and where the cord ends when it is pulled (rig space: x left, y up, z ahead).
GRIP=(.118,1.556,-.088); PULLED=(.15,1.54,.075)
STRIKE,PULL,FREE,FRAMES,STEP=20,12,34,58,2
def smooth(x): x=min(1,max(0,x)); return x*x*(3-2*x)
def pulled(f): return smooth((f-STRIKE)/PULL) if f<FREE else math.exp(-9*(f-FREE)/60)
def grip(f): return tuple(a+(b-a)*pulled(f) for a,b in zip(GRIP,PULLED))
def archer(t):
    for a,b in zip(ARCHER,ARCHER[1:]):
        if t<=b[0]: break
    k=min(1,max(0,(t-a[0])/(b[0]-a[0]))); return [Vector(a[i])*(1-k)+Vector(b[i])*k for i in (1,2)]
def track(keys,f):
    for a,b in zip(keys,keys[1:]):
        if f<=b[0]: break
    k=smooth((f-a[0])/(b[0]-a[0])); return tuple(x+(y-x)*k for x,y in zip(a[1:],b[1:]))
def limit(v,most):
    """a wrist gives way softly and stops: about 60 degrees up or down, 30 to the sides"""
    return most*math.tanh(v/most)
def aim(r,k,H):
    """roll, flex and dev that turn the hand to H (chest space)"""
    k=dict(k,roll=0,flex=0,dev=0); r.pose(k); g=lambda n:(r.W@r.pb[P+n].matrix); C3=(g('Spine2')@r.live[P+'Spine2'].inverted()).to_3x3().normalized()
    S,E,T=(g(n).translation for n in ('LeftArm','LeftForeArm','LeftHand')); u=(E-S).normalized(); f=(T-E).normalized()
    e=(ax(f,u.cross(f)).transposed()@C3@H).to_euler('ZYX'); return dict(k,roll=math.degrees(e.x),flex=limit(-math.degrees(e.y),50),dev=limit(math.degrees(e.z),24))
# frame, then: lean ahead, twist left, tilt left | nod, turn left, tilt left | shoulder up, back
BODY=[(0,0,0,0,0,0,0,0,0),(10,-1,5,1,1,4,2,3,5),(20,-3,11,4,4,11,8,11,12),(32,6,-1,1,6,1,3,3,3),(42,2,-1,0,2,0,1,0,1),(58,0,0,0,0,0,0,0,0)]
# frame, then which way the fingers and the palm point, as (left, ahead, up) in the chest
HAND=[(5,-.45,.6,.6,-.4,-.7,.5),(11,-.3,-.3,.9,-.3,-.9,-.35),(15,-.15,-.85,.45,-.1,-.45,-.88),(20,-.12,-.93,-.3,-.05,.3,-.95),(26,-.1,-.93,-.3,-.05,.3,-.95),(33,-.25,-.8,.45,-.1,-.45,-.86),(40,-.75,-.1,.6,-.3,-.75,-.5),(48,-.6,.6,.5,-.4,-.6,.6)]
CURL=[(0,25),(5,28),(12,34),(16,24),(20,58),(32,66),(36,44),(44,38),(53,26),(58,25)]
def frames(r):
    tp=bpy.data.objects['Time pack']; r.reset(); lp=lambda p: tp.matrix_world@Vector((p[0],-p[2],p[1]))
    B=tp.matrix_world.to_3x3().normalized(); out=lambda v: B@Vector((v[0],-v[1],v[2]))
    h=r.holdkey(); L=r.Lu+r.Lf; Hh=r.live[P+'LeftHand'].to_3x3().normalized()@r.R['LeftHand'].transposed()@r.Fh
    S0=r.live[P+'LeftArm'].translation
    def body(f):
        b=track(BODY,f); return dict(h,spine=b[:3],head=b[3:6],clav=b[6:],curl=track(CURL,f)[0])
    def shoulder(k):
        r.pose(k); C=(r.W@r.pb[P+'Spine2'].matrix)@r.live[P+'Spine2'].inverted(); return C.inverted()@(r.W@r.pb[P+'LeftArm'].matrix).translation
    def hand(f):
        a=track(HAND,f); return ax(out(a[:3]),out(a[3:]))
    def gripped(f):
        """the wrist that puts the palm on the grip, with the hand as far round as a wrist lets it"""
        k=body(f); H=hand(f); e=out(archer(path(f))[1]); W=lp(grip(f))-H.col[0]*.088-H.col[2]*.028
        for _ in range(6):
            k=aim(r,dict(k,wrist=tuple(W),elbow=tuple(e)),H); r.pose(k); g=lambda n:(r.W@r.pb[P+n].matrix)
            C=g('Spine2')@r.live[P+'Spine2'].inverted(); h3=C.to_3x3().normalized().transposed()@g('LeftHand').to_3x3().normalized()@r.R['LeftHand'].transposed()@r.Fh
            W=lp(grip(f))-h3.col[0]*.088-h3.col[2]*.028
        return W
    def path(f):
        """the recording's second for this frame: in, a hold on the grip, and the way back out"""
        return 1.10+.32*(f/STRIKE) if f<STRIKE else 1.42-.05*smooth((f-STRIKE)/(FREE-STRIKE)) if f<FREE else 1.37-.27*smooth((f-FREE)/(FRAMES-FREE))**.8
    k0=body(STRIKE); miss=gripped(STRIKE)-(shoulder(k0)+out(archer(path(STRIKE))[0])*L)
    ks=[]; k1=body(FREE); miss1=gripped(FREE)-(shoulder(k1)+out(archer(path(FREE))[0])*L)
    for f in range(FRAMES+1):
        k=body(f); w,e=archer(path(f)); S=shoulder(k)
        if STRIKE<=f<=FREE: W=gripped(f)
        else: W=S+out(w)*L+(miss*smooth(f/STRIKE) if f<STRIKE else miss1*(1-smooth((f-FREE)/14)))
        d=W-S; W=S+d*max(1,.146/d.length)   # an elbow folds no further than this
        live=1-smooth(f/11) if f<STRIKE else smooth((f-FREE-4)/(FRAMES-FREE-5))
        W=W*(1-live)+Vector(h['wrist'])*live
        k.update(wrist=tuple(W),elbow=tuple((out(e).normalized()*(1-live)+Vector(h['elbow'])*live).normalized()))
        q=hand(f).to_quaternion().slerp(Hh.to_quaternion(),live)
        k=aim(r,k,q.to_matrix()); ks.append(k)
    return ks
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
        k=at[f]; r.pose(k); w={n:(r.W@r.pb[P+n].matrix).to_3x3().normalized()@Kb[n] for n in Kb}; row=[]
        for n in BONES:
            par='Spine2' if n=='LeftShoulder' else {'LeftArm':'LeftShoulder','LeftForeArm':'LeftArm','LeftHand':'LeftForeArm'}.get(n) or ('LeftHand' if n[-1]=='1' else n[:-1]+str(int(n[-1])-1))
            q=(w[par].transposed()@w[n]).to_quaternion()
            if n in last and q.dot(last[n])<0: q.negate()
            last[n]=q; row+=[q.x,q.y,q.z,q.w]
        rows.append([round(v,4) for v in row]+[round(v,2) for v in (*k['spine'],*k['head'])])
    o='// Baked by src/scripts/animate-slow-reach.py. Do not edit by hand.\n'
    o+='/** Frames a second, and the frame the hand closes on the handle. */\nexport const CLIP_FPS = %d, CLIP_STRIKE = %d;\n'%(60//STEP,STRIKE//STEP)
    o+='export const CLIP_BONES = '+str(BONES).replace("'",'"')+';\n'
    o+='/** Per frame: x, y, z, w for each bone in its parent, then the lean, twist and tilt of the torso and of the head in degrees. */\nexport const CLIP_FRAMES = [\n'
    o+=''.join('  ['+','.join(('%g'%v).replace('0.','.',1) if abs(v)<1 else '%g'%v for v in row)+'],\n' for row in rows)+'];\n'
    open(out,'w').write(o)
if __name__=='__main__':
    src,what,*rest=sys.argv[1:]; r=Rig(src+'/hold-rifle.glb'); at=frames(r); tp=bpy.data.objects['Time pack']
    if what=='bake': bake(r,at,src+'/hold-rifle.glb','src/modules/time_gesture_clip.ts')
    elif what=='film':
        fs=[]
        for v in rest[0].split(','):
            for f in map(int,rest[1].split(',')): r.pose(at[f]); handle(tp,f); view(v); q=f'/tmp/reach_{v}_{f}.jpg'; shoot(q); fs.append(q)
        sheet(fs,rest[2],6)
    else:
        for f in range(0,FRAMES+1):
            r.pose(at[f]); handle(tp,f); bpy.data.objects['grip'].keyframe_insert('location',frame=f)
            for n in ['Spine','Spine1','Spine2','Neck','Head']+BONES:
                b=r.pb[P+n]; b.rotation_mode='QUATERNION'; b.keyframe_insert('rotation_quaternion',frame=f)
        view('back'); sc=bpy.context.scene; sc.frame_start=0; sc.frame_end=FRAMES; sc.render.fps=60; bpy.ops.wm.save_as_mainfile(filepath=rest[0],compress=True)
