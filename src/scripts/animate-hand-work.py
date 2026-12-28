"""The player's hands at the Pack-a-Punch and the mystery box, animated in Blender.

The player is exported from the running game holding a gun (export-player-hold.cjs), so the pose and the clothes are the
real ones. How the back bends, where the hands go and which way the elbows point come from recordings of people
(hand-work-recordings.json: somebody bending to a thing and lifting it, somebody pushing a box on to a shelf). The
script fits them to the player, to the gun and to the machine, and bakes src/modules/hand_work_clip.ts.

    node src/scripts/export-player-hold.cjs /tmp            # writes /tmp/hold-rifle.glb
    python src/scripts/animate-hand-work.py /tmp bake       # needs: pip install bpy==5.3.1 pillow
    python src/scripts/animate-hand-work.py /tmp check      # joint angles, reach and wrists
    python src/scripts/animate-hand-work.py /tmp film pack right,front,back,top 0,8,16 out.jpg
    python src/scripts/animate-hand-work.py /tmp blend pack out.blend

Seconds and places here are shared with modules/hand_work.ts and the machine (build-yard-press.py): SLOT, STAND.
"""
import bpy, sys, math, json
from pathlib import Path
from mathutils import Vector, Matrix, Quaternion
HERE=Path(__file__).resolve().parent; P='mixamorig'; FPS=30
REC=json.load(open(HERE/'hand-work-recordings.json'))
# The player's own space: x right, y ahead, z up, metres, feet at 0.
STAND=1.12                     # how far from the middle of the machine or the box the player stands
BOX=1.0
SLOT=Vector((.20,STAND-.53,1.03))
RIM=.815                       # the top of the box's front rim
rad=math.radians; WRIST=56; PALM_UP,PALM_DOWN=88,82
def smooth(x): x=min(1,max(0,x)); return x*x*(3-2*x)
def lerp(a,b,k): return a+(b-a)*k
def track(keys,t,soft=True):
    if t<=keys[0][0]: return tuple(keys[0][1:])
    for a,b in zip(keys,keys[1:]):
        if t<=b[0]:
            k=(t-a[0])/(b[0]-a[0]); k=smooth(k) if soft else k; return tuple(lerp(x,y,k) for x,y in zip(a[1:],b[1:]))
    return tuple(keys[-1][1:])
def rec(name,t):
    r=REC[name]; t=min(r[-1]['t'],max(r[0]['t'],t))
    for a,b in zip(r,r[1:]):
        if t<=b['t']: break
    k=(t-a['t'])/(b['t']-a['t']); V=lambda x,y:Vector((lerp(x[0],y[0],k),lerp(x[2],y[2],k),lerp(x[1],y[1],k)))  # to right, ahead, up
    return dict(hips=V(a['hips'],b['hips']),chest=tuple(lerp(x,y,k) for x,y in zip(a['chest'],b['chest'])),head=lerp(a['head'],b['head'],k),
                l=[V(a['l'][i],b['l'][i]) for i in (0,1)],r=[V(a['r'][i],b['r'][i]) for i in (0,1)])
def ax(d,h):
    """frame: x along the limb, z its hinge or the palm's back"""
    x=d.normalized(); z=(h-x*h.dot(x)).normalized(); return Matrix((x,z.cross(x),z)).transposed()
EASY=(.14,.2,.26,.32)            # an easy open hand: each finger a little more bent than the one before
class Rig:
    def __init__(s,path):
        bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.gltf(filepath=path,bone_heuristic='TEMPERANCE')
        s.root=bpy.data.objects['Third person player']; s.root.location=(0,0,0); s.root.rotation_mode='QUATERNION'; s.root.rotation_quaternion=(1,0,0,0)
        bpy.context.view_layer.update()
        A=s.arm=[o for o in bpy.data.objects if o.type=='ARMATURE'][0]; s.W=A.matrix_world.copy(); s.Wi=s.W.inverted(); s.pb=A.pose.bones
        s.live={b.name[len(P):]:(s.W@b.matrix).copy() for b in s.pb}; s.basis={b.name:b.matrix_basis.copy() for b in s.pb}
        s.rest={b.name[len(P):]:(s.W@b.bone.matrix_local).copy() for b in s.pb}
        s.gun=next(c for c in s.root.children if any(d.name=='ReloadMagazine' for d in c.children_recursive)); s.gun0=s.gun.matrix_world.copy()
        g=s.at; s.len={}
        for S in ('Left','Right'): s.len[S]=((g(S+'ForeArm')-g(S+'Arm')).length,(g(S+'Hand')-g(S+'ForeArm')).length)
        dn=Vector((0,0,-1)); r=lambda n:s.rest[n].translation; s.F={}
        for S in ('Left','Right'):
            for a,b in (('Arm','ForeArm'),('ForeArm','Hand'),('Hand','HandMiddle1')): s.F[S+a]=ax(r(S+b)-r(S+a),dn).transposed()@s.rest[S+a].to_3x3().normalized()
        s.palm0={S:s.palm(S) for S in ('Left','Right')}
        # The gun and the hands on it, as the game holds them: everything is measured from the right palm.
        s.Q0=s.gun0.to_quaternion(); s.off=s.Q0.inverted()@(s.gun0.translation-s.palm0['Right'])
        s.leftOn=s.Q0.inverted()@(s.palm0['Left']-s.palm0['Right'])
        s.rel={S:s.Q0.inverted()@s.live[S+'Hand'].to_quaternion() for S in ('Left','Right')}
        s.palmIn={S:s.live[S+'Hand'].to_quaternion().inverted()@(s.palm0[S]-s.live[S+'Hand'].translation) for S in ('Left','Right')}
    def m(s,n): return s.W@s.pb[P+n].matrix
    def at(s,n): return s.m(n).translation.copy()
    def palm(s,S): return s.at(S+'Hand').lerp(s.at(S+'HandMiddle1'),.45)
    def setw(s,n,R,loc=None):
        b=s.pb[P+n]; cur=s.m(n); b.matrix=s.Wi@Matrix.LocRotScale(loc or cur.translation,R.to_quaternion() if hasattr(R,'to_quaternion') else R,cur.to_scale()); bpy.context.view_layer.update()
    def turn(s,n,q): s.setw(n,q.to_matrix()@s.m(n).to_3x3().normalized())
    def limb(s,a,b,c,T,e,fold=175):
        """two joints to T, the middle one towards e"""
        S=s.at(a); l1=(s.at(b)-S).length; l2=(s.at(c)-s.at(b)).length; d=T-S; L=min(max(d.length,math.sqrt(l1*l1+l2*l2-2*l1*l2*math.cos(rad(180-fold)))),(l1+l2)*.996); d.normalize(); T=S+d*L
        e=(e-d*e.dot(d)).normalized(); k=(l1*l1-l2*l2+L*L)/(2*L); return S,S+d*k+e*math.sqrt(max(0,l1*l1-k*k)),T
    def pose(s,k):
        for b in s.pb: b.matrix_basis=s.basis[b.name]
        bpy.context.view_layer.update()
        feet={S:(s.m(S+'Foot').copy(),s.at(S+'Leg')-(s.at(S+'UpLeg')+s.at(S+'Foot'))/2) for S in ('Left','Right')}
        E=lambda a:Quaternion((1,0,0),-rad(a[0]))@Quaternion((0,0,1),rad(a[1]))@Quaternion((0,1,0),-rad(a[2]))
        # The hips go back as the back goes down, and take a share of the bend, as they do in the recording.
        lean,twist,tilt=k['spine']; hip=k['pelvis']
        s.setw('Hips',E((hip,twist*.25,0)).to_matrix()@s.m('Hips').to_3x3().normalized(),s.at('Hips')+Vector(k['hips']))
        for n,w in (('Spine',.25),('Spine1',.35),('Spine2',.4)): s.turn(n,E(((lean-hip)*w,twist*.75*w,tilt*w)))
        for n,w in (('Neck',.45),('Head',.55)): s.turn(n,E([v*w for v in k['head']]))
        for S,(F,knee) in feet.items():
            a,b,c=s.limb(S+'UpLeg',S+'Leg',S+'Foot',F.translation,knee)
            for n,to in ((S+'UpLeg',b),(S+'Leg',c)):
                now=s.at({'UpLeg':S+'Leg','Leg':S+'Foot'}[n[len(S):]])-s.at(n); s.turn(n,now.rotation_difference(to-s.at(n)))
            s.setw(S+'Foot',F.to_3x3().normalized())
        gun=Matrix.LocRotScale(k['gun'],k['gunq'],s.gun0.to_scale()); s.gun.matrix_world=gun; s.gun.hide_render=k['hidden']
        for o in s.gun.children_recursive: o.hide_render=k['hidden']
        s.diag={}
        for S,sg in (('Left',1),('Right',-1)):
            h=k[S]
            for up,back in (h['clav'],): s.turn(S+'Shoulder',Quaternion((0,1,0),rad(up)*sg)@Quaternion((0,0,1),rad(back)*sg))
            H=h['hand']; inner=s.palmIn[S]
            for _ in range(8):
                A,B,T=s.limb(S+'Arm',S+'ForeArm',S+'Hand',h['palm']-H@inner,Vector(h['elbow']),146)
                f=(T-B).normalized(); x=(H.to_matrix()@s.F[S+'Hand'].transposed()).col[0]; over=x.angle(f)-rad(h.get('wrist',WRIST))
                if over<=0: break
                H=Quaternion(x.cross(f).normalized(),over)@H          # a wrist folds no further: the hand gives way, not the joint
            u=(B-A).normalized(); f=(T-B).normalized(); hinge=u.cross(f)*sg; hinge.normalize()
            Hf=H.to_matrix()@s.F[S+'Hand'].transposed(); Fr=ax(f,hinge)
            tw=(Fr.transposed()@Hf).to_quaternion(); roll=2*math.atan2(tw.x,tw.w); roll=(roll+math.pi)%(2*math.pi)-math.pi
            if h.get('human'):
                # An empty hand turns only as far as a forearm does: palm up at PALM_UP, palm down at PALM_DOWN, thumb up at 0.
                want=min(rad(h.get('up',PALM_UP)),max(-rad(PALM_DOWN),(roll*-sg+rad(130))%(2*math.pi)-rad(130))); back=(want*-sg-roll)*(1-h['hold'])
                H=Quaternion(f,back)@H; Hf=H.to_matrix()@s.F[S+'Hand'].transposed(); roll+=back
            s.setw(S+'Arm',ax(u,hinge)@s.F[S+'Arm']); s.setw(S+'ForeArm',Fr@Matrix.Rotation(roll*.6,3,'X')@s.F[S+'ForeArm']); s.setw(S+'Hand',H.to_matrix())
            o=1-h['open'];
            for i,n in enumerate(['Index','Middle','Ring','Pinky']):
                for j in (1,2,3):
                    b=s.pb[P+S+'Hand'+n+str(j)]; q=s.basis[b.name].to_quaternion(); c=EASY[i] if h.get('human') else .35
                    b.matrix_basis=Matrix.LocRotScale(s.basis[b.name].translation,Quaternion().slerp(q,c+(1-c)*o),None)
            if h.get('human'):
                for j in (1,2,3): b=s.pb[P+S+'HandThumb'+str(j)]; q=s.basis[b.name].to_quaternion(); b.matrix_basis=Matrix.LocRotScale(s.basis[b.name].translation,Quaternion().slerp(q,.1+.9*o),None)
            s.diag[S]=dict(elbow=180-math.degrees((A-B).angle(T-B)),bend=math.degrees(f.angle(Hf.col[0])),twist=(math.degrees(2*math.atan2(tw.x,tw.w))+180)%360-180,miss=(s.palm(S)-h['palm']).length,slip=math.degrees(H.rotation_difference(h['hand']).angle)*h['hold'],palm=math.degrees(roll)*-sg,hold=h['hold'],H=H.copy(),at=T.copy(),el=B.copy())
        bpy.context.view_layer.update()
def wrists(r,k):
    """shoulders of the bent body with the arms left alone"""
    for S in ('Left','Right'): k[S]=dict(clav=(0,0),hand=r.live[S+'Hand'].to_quaternion(),palm=r.palm0[S],elbow=(0,-.2,-1),open=0,hold=1)
    k.update(gun=r.gun0.translation.copy(),gunq=r.Q0,hidden=False); r.pose(k); return {S:r.at(S+'Arm') for S in ('Left','Right')}
def body(name,t,w,gain=(1,.5,.4)):
    """what the recorded back, hips and head do at second t, w of it"""
    b=rec(name,t); lean,twist,tilt=(v*g*w for v,g in zip(b['chest'],gain)); h=b['hips']*.9*w
    return dict(spine=[lean,twist,tilt],pelvis=lean*.4,hips=[h.x*.5,h.y,h.z*.5-.0009*abs(lean)],head=[-lean*.35+b['head']*.4*w,-twist*.6,-tilt*.5])
def mixed(a,b,k):
    return {n:([lerp(x,y,k) for x,y in zip(a[n],b[n])] if isinstance(a[n],list) else lerp(a[n],b[n],k)) for n in a}
ROLL=lambda a:Quaternion((0,1,0),rad(a))              # about the way ahead: + is clockwise, seen from behind
def level(r):
    """the gun pointing straight ahead and level"""
    f=r.Q0@Vector((1,0,0)); return f.rotation_difference(Vector((0,1,0)))@r.Q0

def free(S,k):
    """an empty hand, by where its fingers point and its back faces; keyed for the right, mirrored for the left"""
    m=1 if S=='Right' else -1; return ax(Vector((k[0]*m,k[1],k[2])),-Vector((k[3]*m,k[4],k[5])))
# An empty hand: hanging ready; over the thing it is about to take; flat under a lid.
IN=(-.12,.9,-.4,.95,.1,.2); FLAT=(-.12,.95,-.28,.1,.3,.95)
READY=(.02,.55,-.83,.75,.55,.3); OVER=(-.08,.86,-.5,.45,.45,.77); UNDER=(-.05,.95,.3,.25,.3,-.92); SIDE=(-.35,.93,.05,.85,.3,.42)
# Somebody taking an arrow from over the shoulder (subject 79 trial 86): seconds, wrist from the shoulder and elbow, as (out, ahead, up).
OVERHEAD=[(1.08,.04,.05,-.77,-.02,-.28,-.47),(1.14,.13,.23,-.46,.07,-.21,-.5),(1.18,.16,.31,-.17,.22,.01,-.5),(1.22,.16,.3,.01,.33,.2,-.39),(1.26,.13,.23,.15,.39,.32,-.21),(1.30,.12,.18,.21,.43,.33,-.08),(1.42,.11,.14,.26,.45,.31,.01)]

class Work:
    """One clip: a function of the second giving the body, the gun and both hands."""
    def __init__(s,r):
        s.r=r; s.L={S:sum(r.len[S]) for S in ('Left','Right')}
        gun=[r.Q0.inverted()@(o.matrix_world@v.co-r.palm0['Right']) for o in r.gun.children_recursive if o.type=='MESH' for v in o.data.vertices]
        s.nose=max(v.x for v in gun); s.tail=min(v.x for v in gun); s.flat=level(r); s.cache={}
    def shoulders(s,b):
        k=dict(b); return wrists(s.r,k)
    def raw(s,S,sh,name,t):
        """the recorded wrist and elbow, on this body: the palm sits a little past the wrist"""
        w,e=rec(name,t)[S[0].lower()]; return sh[S]+w*s.L[S]+w.normalized()*.07,e
    def fit(s,S,b,sh,keys,t):
        """the recorded path, pulled over so it passes the places the hand really has to be (seconds, recording, its second, place)"""
        for a,c in zip(keys,keys[1:]):
            if t<=c[0]: break
        k=min(1,max(0,(t-a[0])/(c[0]-a[0]))); k=smooth(k); at=lerp(a[2],c[2],k); name=a[1]
        W,e=s.raw(S,sh,name,at); miss=[]
        for q,nm in ((a,name),(c,name)):
            W0,_=s.raw(S,sh,nm,q[2]); miss.append(Vector(q[3])-W0 if q[3] is not None else Vector((0,0,0)))
        return W+miss[0].lerp(miss[1],k),e

def pack(r):
    """Feeding the gun to the press and taking it back. The press bites at .55, strikes at 1.15 and 1.5 and gives it back at 1.7."""
    w=Work(r); X=SLOT.x; touch=SLOT.y-w.nose; Z=SLOT.z
    slot=ROLL(34)@w.flat; look=Quaternion((0,0,1),rad(24))@Quaternion((1,0,0),rad(14))@ROLL(38)@w.flat
    p0=r.palm0['Right']
    def back(t):
        a=body('reach',lerp(3.0,3.42,smooth(t/.5)),smooth(t/.14))
        if t>.62: a=mixed(a,body('reach',3.24,.8),smooth((t-.62)/.36))
        if t>1.6: a=mixed(a,body('reach',3.42,1),smooth((t-1.6)/.3))
        if t>1.96: a=mixed(a,body('lift',lerp(9.4,9.8,smooth((t-1.96)/.42)),1),smooth((t-1.96)/.12))
        if t>2.4: a=mixed(a,dict(spine=[0,0,0],pelvis=0,hips=[0,0,0],head=[0,0,0]),smooth((t-2.4)/.4))
        for hit,big in ((1.15,.7),(1.5,1)):       # the blow is felt through the floor
            if t>=hit: f=math.exp(-9*(t-hit))*min(1,(t-hit)/.04)*big; a['spine'][0]-=5*f; a['head'][0]+=7*f; a['hips'][2]-=.012*f
        # The player stands side on to shoot: to push with the right hand the chest comes round and the weight goes forward.
        in_=track([(0,0),(.5,1),(.62,1),(1,.45),(1.6,.45),(1.95,1),(2.4,.3),(2.8,0)],t)[0]
        a['spine'][1]+=30*in_; a['head'][1]-=26*in_; a['hips'][1]+=.07*in_; a['head'][0]+=8*smooth(t/.4)*(1-smooth((t-2.5)/.3)); return a
    GUN=[(0,*p0),(.12,p0.x-.01,p0.y-.02,p0.z-.08),(.40,X,touch-.02,Z-.02),(.62,X,SLOT.y-.17,Z-.03)]
    def gun(t):
        if t<=.62: g=Vector(track(GUN,t)); q=r.Q0.slerp(slot,smooth((t-.03)/.36))
        elif t<1.7: k=min(1,(t-.62)/.24); g=Vector((X,lerp(SLOT.y-.17,SLOT.y+.30,k*k),Z)); q=slot
        elif t<1.95:
            k=min(1,(t-1.7)/.2); k=1-(1-k)**3; g=Vector((X,lerp(SLOT.y+.30,SLOT.y-.13,k),Z)); q=slot
        else:
            g=Vector(track([(1.95,X,SLOT.y-.13,Z),(2.18,X+.01,SLOT.y-.36,Z+.1),(2.40,.10,.33,1.13),(2.52,.105,.33,1.14),(2.8,*p0)],t))
            q=slot.slerp(look,smooth((t-2.02)/.36)) if t<2.5 else look.slerp(r.Q0,smooth((t-2.5)/.3))
        return g,q
    def at(t):
        b=back(t); sh=w.shoulders(b); g,q=gun(t); k=dict(b,gun=g+q@r.off,gunq=q,hidden=.9<t<1.68,grip=g)
        for S,off,on in (('Right',.62,1.93),('Left',.47,2.13)):
            tug=Vector((X if S=='Right' else X-.16,SLOT.y-.15,Z+.03)); m=1 if S=='Right' else -1
            held=g+(q@r.leftOn if S=='Left' else Vector((0,0,0))); hq=q@r.rel[S]
            rest=Vector((.20*m,.30,1.02)); near=Vector((X+(.0 if S=='Right' else -.24),SLOT.y-.17,Z+.02))
            hold=(1-smooth((t-off)/.1)) if t<1.2 else smooth((t-on+.12)/.12)
            leave=g if S=='Right' else (gun(off)[0]+gun(off)[1]@r.leftOn)
            leave=Vector((X,SLOT.y-.15,Z)) if S=='Right' else leave
            fp,e=w.fit(S,b,sh,[(0,'reach',3.0,None),(off,'reach',3.58,leave),(off+.42,'reach',3.2,rest),(1.58,'reach',3.2,rest),(on,'reach',3.56,near),(3,'lift',9.8,None)],t)
            if t>on: _,e=w.raw(S,sh,'lift',lerp(9.15,9.9,smooth((t-on)/.5)))
            if S=='Right': e=Vector(e).normalized().lerp(Vector((.25,-1,-.35)).normalized(),track([(0,0),(.35,1),(.5,1),(.7,0),(2.0,0),(2.15,.9),(2.35,.4),(2.6,0)],t)[0])
            fk=track([(0,*OVER),(off+.08,*OVER),(off+.4,*READY),(1.6,*READY),(on-.05,*OVER),(3,*OVER)],t)
            fq=(free(S,fk)@r.F[S+'Hand']).to_quaternion()
            live=1-smooth(t/.25) if t<1 else smooth((t-2.35)/.45)
            a=r.live; el=(a[S+'ForeArm'].translation-a[S+'Arm'].translation).normalized()
            k[S]=dict(clav=(0,0),palm=fp.lerp(held,hold),hand=fq.slerp(hq,hold),elbow=tuple(Vector(e).normalized().lerp(el,live)),open=1-hold,hold=hold)
        return k
    return at,2.8

def box(r):
    """The gun goes over the shoulder, both hands throw the lid up, and later take the new gun out of the air (3.5)."""
    w=Work(r); p0=r.palm0['Right']; LID=lambda a,m:Vector((.27*m,BOX+.51-1.10*math.cos(a),.80+1.10*math.sin(a)))
    up=Quaternion((0,0,1),rad(-15))@Quaternion((1,0,0),rad(100))@w.flat                      # the barrel to the sky, on the way over the shoulder
    offer=Quaternion((0,0,1),rad(30))@w.flat; TAKE=Vector((.15,.40,1.18))
    def back(t):
        none=dict(spine=[0,0,0],pelvis=0,hips=[0,0,0],head=[0,0,0])
        a=mixed(none,dict(none,spine=[-3,-10,-4],head=[2,6,3]),smooth(t/.35))
        a=mixed(a,body('reach',lerp(3.1,3.62,smooth((t-.4)/.42)),1),smooth((t-.4)/.25))
        if t>.9: a=mixed(a,body('lift',lerp(9.1,10.8,smooth((t-.9)/.42)),1),smooth((t-.9)/.14))
        if t>1.22: a=mixed(a,body('shelf',lerp(2.0,2.6,smooth((t-1.22)/.5)),.8),smooth((t-1.22)/.35))
        if t>1.35: b=body('reach',3.5,.85); b['spine'][0]+=1.2*math.sin(t*2.6); b['spine'][1]+=1.5*math.sin(t*2.1); b['head'][0]-=6; b['head'][1]+=3*math.sin(t*1.9); a=mixed(a,b,smooth((t-1.35)/.4))
        if t>3.1: a=mixed(a,body('shelf',lerp(1.45,1.95,smooth((t-3.1)/.4)),1),smooth((t-3.1)/.25))
        if t>3.5: a=mixed(a,none,smooth((t-3.55)/.5))
        sq=track([(0,0),(.3,0),(.62,1),(1.2,1),(1.7,.85),(3.1,.85),(3.5,.8),(4.1,0)],t)[0]
        a['spine'][1]+=(34+12*track([(0,0),(.4,0),(.75,1),(1.15,1),(1.4,0)],t)[0])*sq; a['head'][1]-=30*sq; a['hips'][1]+=.12*track([(0,0),(.3,0),(.65,1),(1.2,1),(1.7,0)],t)[0]
        # Weight on the hands: the hips come up to the box and the back goes down over it.
        on=track([(0,0),(.35,0),(.7,.85),(.95,.85),(1.24,0),(1.38,0),(1.72,.9),(2.2,.78),(3.08,.78),(3.45,0)],t)[0]; a['head'][0]-=27*track([(1.5,0),(2.1,1),(3.1,1),(3.45,0)],t)[0]     # looking up at what comes out
        a['spine'][0]+=19*on; a['head'][0]-=14*on; a['hips'][1]+=.13*on; a['hips'][2]-=.08*on; a['spine'][1]+=8*on; a['head'][1]-=7*on; return a
    def gun(t):
        if t<.6:
            return Vector(track([(0,*p0),(.14,.20,.34,1.30),(.30,.25,.20,1.52),(.42,.21,-.02,1.50),(.60,.12,-.22,1.05)],t)),r.Q0.slerp(up,smooth(t/.34))
        g=Vector(track([(3.5,*TAKE),(3.82,.12,.30,1.16),(4.1,*p0)],t)); return g,offer.slerp(r.Q0,smooth((t-3.56)/.5))
    def lid(t): return rad(27)*smooth((t-.92)/.3)**1.3 if t<1.3 else rad(27)
    def at(t):
        b=back(t); sh=w.shoulders(b); g,q=gun(t); k=dict(b,gun=g+q@r.off,gunq=q,hidden=.58<t<3.2,grip=g)
        gunq_at=lambda t,S:gun(t)[1]@r.rel[S]
        for S in ('Right','Left'):
            m=1 if S=='Right' else -1; R=S=='Right'; held=g+(q@r.leftOn if not R else Vector((0,0,0))); hq=q@r.rel[S]
            on=3.5 if R else 3.6; off=.40 if R else .06; rest=Vector((.29*m,.445,RIM+.03)); reach=.84 if R else .62
            hold=(1-smooth((t-off)/.1)) if t<2 else smooth((t-on+.12)/.12)
            edge=LID(lid(t),m); start=gun(off)[0]+(gun(off)[1]@r.leftOn if not R else Vector((0,0,0)))
            # Under the lid and up with it, then down on to the rim to lean there and look in, then out to the gun.
            down=1.72 if R else 1.66; go=3.12 if R else 3.2
            if t<.95: fp,e=w.fit(S,b,sh,[(off,'reach',3.15,start),(reach,'reach',3.6,edge),(2,'reach',3.6,edge)],max(t,off))
            elif t<go: fp,e=w.fit(S,b,sh,[(.95,'lift',9.2,edge),(1.24,'lift',10.8,edge),(down,'lift',9.4,rest),(5,'lift',9.4,rest)],t)
            else: fp,e=w.fit(S,b,sh,[(go,'lift',9.4,rest),(on,'lift',10.6,held),(5,'lift',10.6,None)],t)
            if R and t<1: fp+=Vector((.17,.03,.02))*math.sin(math.pi*min(1,max(0,(t-off)/.42)))       # round the shoulder, not through it
            fp.z+=.07*track([(1.24,0),(1.45,1),(down,0)],t)[0]           # over the rim, not through it
            # Elbows: by the ribs to lift, easy and a little out to lean, under the gun to take it.
            e=Vector(e).normalized(); out=lambda x,y,z:Vector((x*m,y,z)).normalized()
            LIFT,LEAN,GRAB=out(.5,-.6,-.62),out(.62,-.62,-.48),out(.45,-.35,-.82)
            c=track([(0,0,0,0),(off if R else reach-.3,0,0,0),(reach-(.2 if R else .05),1,0,0),(1.24,1,0,0),(down,0,1,0),(go,0,1,0),(on-.08,0,0,1),(5,0,0,1)],t)
            e=e*(1-sum(c))+LIFT*c[0]+LEAN*c[1]+GRAB*c[2]
            if R and t<.7:
                o=track(OVERHEAD,1.08+.34*smooth(t/.38)); e=e.normalized().lerp(Vector(o[3:]).normalized(),1-smooth((t-.4)/.26)); e+=out(.8,.15,-.55)*track([(.4,0),(.55,1.5),(.75,0)],t)[0]
            fk=track([(0,*(UNDER if R else IN)),(reach-.16,*(UNDER if R else IN)),(reach,*UNDER),(1.24,*UNDER),(1.44,*IN),(down,*FLAT),(go,*FLAT),(go+.2,*IN),(5,*IN)],t)
            fq=(free(S,fk)@r.F[S+'Hand']).to_quaternion(); live=1-smooth(t/.2) if t<2 else smooth((t-3.7)/.4)
            if t<1: fq=gunq_at(off,S).slerp(fq,smooth((t-off)/(.36 if R else .22)))      # off the gun, the hand turns over on its way
            turn=max(hold,smooth((t-go-.12)/(on-go-.16)) if t>go else 0)   # the open hand is already turned for the grip when it gets there
            a=r.live; el=(a[S+'ForeArm'].translation-a[S+'Arm'].translation).normalized()
            k[S]=dict(clav=(0,0),palm=fp.lerp(held,hold),hand=fq.slerp(hq,turn),elbow=tuple(e.normalized().lerp(el,live)),open=1-hold,hold=max(hold,turn),human=True)
            if t<go: k[S]['wrist']=track([(off,WRIST),(off+.1,16),(reach-.14,16),(reach,WRIST),(1.2,WRIST),(1.32,20),(down-.16,20),(down,WRIST)],t)[0]    # through the air the wrist is loose, near straight
            if R and t<.9: k[S]['up']=track([(.4,60),(.52,15),(.64,15),(reach,PALM_UP)],t)[0]        # coming off the back the palm faces the ear, not the crowd
        return k
    return at,4.1
CLIPS=dict(pack=pack,box=box)

VIEWS=dict(right=((2.6,.5,1.35),(0,.45,.95),34),left=((-2.6,.5,1.35),(0,.45,.95),34),front=((-1.9,2.0,1.9),(0,.35,1.0),34),back=((-.5,-2.6,1.6),(0,.3,1.0),34),top=((0,.35,4.0),(0,.36,.9),32),game=((1.75,-.75,1.65),(0,.5,.95),45))
def camera(name,W=300,H=300):
    sc=bpy.context.scene; cam=bpy.data.objects.get('cam')
    if not cam:
        cam=bpy.data.objects.new('cam',bpy.data.cameras.new('cam')); sc.collection.objects.link(cam); sc.camera=cam
        sun=bpy.data.objects.new('sun',bpy.data.lights.new('sun','SUN')); sun.data.energy=3; sun.rotation_euler=(.6,.5,.3); sc.collection.objects.link(sun)
        w=bpy.data.worlds.new('w'); sc.world=w; w.use_nodes=True; w.node_tree.nodes['Background'].inputs[0].default_value=(.5,.55,.62,1); w.node_tree.nodes['Background'].inputs[1].default_value=.9
        sc.render.engine='CYCLES'; sc.cycles.samples=5; sc.cycles.use_denoising=False; sc.cycles.max_bounces=1; sc.view_settings.view_transform='Standard'; sc.render.use_persistent_data=True
        sc.render.image_settings.file_format='JPEG'
    a,b,f=VIEWS[name]; cam.location=a; cam.rotation_euler=(Vector(b)-Vector(a)).to_track_quat('-Z','Y').to_euler(); cam.data.angle=rad(f); sc.render.resolution_x=W; sc.render.resolution_y=H
def stage(clip):
    """the machine or the box, as far as the hands need it"""
    def cube(at,size,c):
        bpy.ops.mesh.primitive_cube_add(size=1,location=at); o=bpy.context.object; o.scale=size; m=bpy.data.materials.new('c'); m.use_nodes=True; m.node_tree.nodes['Principled BSDF'].inputs[0].default_value=(*c,1); o.data.materials.append(m); return o
    if clip=='pack': cube((0,STAND,1.45),(1.35,.96,.52),(.05,.25,.22)); cube((0,STAND,.44),(1.35,.96,.88),(.05,.25,.22)); cube((0,STAND,SLOT.z),(1.02,1.0,.3),(.005,.005,.005))
    else: cube((0,BOX,.4),(1.78,1.02,.78),(.2,.12,.05)); return lid_plate(cube)
def lid_plate(cube):
    h=bpy.data.objects.new('hinge',None); bpy.context.scene.collection.objects.link(h); h.location=(0,BOX+.51,.80); o=cube((0,-.52,.08),(1.8,1.04,.14),(.05,.25,.22)); o.parent=h; return h
def LIFTED(t): return rad(27)*smooth((t-.92)/.3)**1.3 if t<1.22 else rad(min(115,27+(t-1.22)*300))

def gltf_nodes(path):
    import struct
    d=open(path,'rb').read(); n=struct.unpack('<I',d[12:16])[0]; N=json.loads(d[20:20+n]); W={}
    def walk(i,M):
        o=N['nodes'][i]
        if 'matrix' in o: m=Matrix([o['matrix'][c::4] for c in range(4)])
        else: q=o.get('rotation',[0,0,0,1]); m=Matrix.LocRotScale(Vector(o.get('translation',[0,0,0])),Quaternion((q[3],*q[:3])),Vector(o.get('scale',[1,1,1])))
        M=M@m; W[o.get('name','').replace(P,'')]=M.to_3x3().normalized()
        for c in o.get('children',[]): walk(c,M)
    for i in N['scenes'][N.get('scene',0)]['nodes']:
        for k in ('matrix','translation','rotation'): N['nodes'][i].pop(k,None)
        walk(i,Matrix.Identity(4))
    return W
ARMS=[S+n for S in ('Right','Left') for n in ('Shoulder','Arm','ForeArm','Hand')]
FINGERS=[S+'Hand'+n+str(j) for S in ('Right','Left') for n in ('Index','Middle','Ring','Pinky') for j in (1,2,3)]
THUMBS=[S+'HandThumb'+str(j) for S in ('Right','Left') for j in (1,2,3)]
def bake(r,path,out):
    """Blender turns bones to suit itself; the live pose, known in both, gives the turn back."""
    Z=Matrix(((1,0,0),(0,0,-1),(0,1,0))); G=gltf_nodes(path); Kb={n:r.live[n].to_3x3().normalized().transposed()@Z@G[n] for n in ['Spine2']+ARMS+FINGERS+THUMBS}
    parent=lambda n:'Spine2' if n.endswith('Shoulder') else r.pb[P+n].parent.name[len(P):]
    game=lambda q:(q.x,q.z,-q.y,q.w)            # a turn, from Blender's axes to the game's
    o='// Baked by src/scripts/animate-hand-work.py. Do not edit by hand.\n'
    o+='export const WORK_FPS = %d;\nexport const WORK_ARMS = %s;\nexport const WORK_FINGERS = %s;\n'%(FPS,json.dumps(ARMS),json.dumps(FINGERS+THUMBS))
    def quats(names,last):
        w={n:r.m(n).to_3x3().normalized()@Kb[n] for n in Kb}; row=[]
        for n in names:
            q=(w[parent(n)].transposed()@w[n]).to_quaternion()
            if n in last and q.dot(last[n])<0: q.negate()
            last[n]=q; row+=[q.x,q.y,q.z,q.w]
        return row
    fmt=lambda row:'['+','.join(('%g'%round(v,4)).replace('0.','.',1) if abs(v)<1 else '%g'%round(v,4) for v in row)+']'
    o+='/** Finger turns of the open hand, per job. At the press the thumbs stay as they hold the gun. */\nexport const WORK_OPEN = {\n'
    r.pose(pack(r)[0](1.3)); o+='  pack: '+fmt(quats(FINGERS,{}))+',\n'
    r.pose(box(r)[0](2.4)); o+='  box: '+fmt(quats(FINGERS+THUMBS,{}))+',\n};\n'
    o+='/** Per frame: hips right, up, back (m), their bend; torso lean, twist, tilt; head nod, turn, tilt (degrees); the right palm (right, up, back) and the gun\'s turn from how it is held level ahead; how far right and left hand hold it; then x, y, z, w for each arm bone in its parent. */\n'
    o+='export const WORK_CLIPS = {\n'
    for name,make in CLIPS.items():
        at,T=make(r); last={}; rows=[]; q0=None
        for f in range(round(T*FPS)+1):
            k=at(f/FPS); r.pose(k); q=k['gunq']@level(r).inverted()
            if q0 and q.dot(q0)<0: q.negate()
            q0=q; h,g=k['hips'],k['grip']
            rows.append([h[0],h[2],-h[1],k['pelvis'],*k['spine'],*k['head'],g.x,g.z,-g.y,*game(q),k['Right']['hold'],k['Left']['hold'],*quats(ARMS,last)])
        o+='  %s: [\n'%name+''.join('    '+fmt(x)+',\n' for x in rows)+'  ],\n'
    open(out,'w').write(o+'};\n')
def main(r,src,what,rest):
    if what=='bake': bake(r,src+'/hold-rifle.glb','src/modules/hand_work_clip.ts')
    elif what=='check':
        for name,make in CLIPS.items():
            at,T=make(r); print(name); was={}
            for f in range(round(T*FPS)+1):
                r.pose(at(f/FPS)); bad=[]
                for S in ('Right','Left'):
                    d=r.diag[S]
                    p=was.get(S,d); was[S]=d; spin=math.degrees(p['H'].rotation_difference(d['H']).angle)*FPS; fast=(d['at']-p['at']).length*FPS; el=(d['el']-p['el']).length*FPS
                    if d['miss']>.012 or d['elbow']>146 or d['slip']>25 or d['hold']<.5 and not -84<d['palm']<90 or spin>900 or el>4 or 'all' in rest:
                        bad.append(S[0]+' elbow %3d bend %3d palm %4d miss %.3f slip %3d'%tuple(d[x] for x in ('elbow','bend','palm','miss','slip'))+' spin %4d hand %.1f elbow %.1f m/s'%(spin,fast,el))
                if bad: print('%.2f'%(f/FPS),*bad)
    elif what=='film':
        from PIL import Image
        name,views,frames,out=rest; at,T=CLIPS[name](r); cover=stage(name); V=views.split(','); F=[int(x) for x in frames.split(',')]; im=Image.new('RGB',(300*len(F),300*len(V)))
        for j,f in enumerate(F):
            r.pose(at(f/FPS))
            if name=='box': cover.rotation_euler.x=-LIFTED(f/FPS)
            for i,v in enumerate(V): camera(v); bpy.context.scene.render.filepath='/tmp/hw.jpg'; bpy.ops.render.render(write_still=True); im.paste(Image.open('/tmp/hw.jpg'),(300*j,300*i))
        im.save(out,quality=88)
    else:
        name,out=rest; at,T=CLIPS[name](r); stage(name); r.gun.rotation_mode='QUATERNION'
        for f in range(round(T*FPS)+1):
            r.pose(at(f/FPS)); r.gun.keyframe_insert('location',frame=f); r.gun.keyframe_insert('rotation_quaternion',frame=f)
            for b in r.pb: b.rotation_mode='QUATERNION'; b.keyframe_insert('rotation_quaternion',frame=f)
            r.pb[P+'Hips'].keyframe_insert('location',frame=f)
        camera('right'); sc=bpy.context.scene; sc.frame_end=round(T*FPS); sc.render.fps=FPS; bpy.ops.wm.save_as_mainfile(filepath=out,compress=True)
if __name__=='__main__':
    src,what,*rest=sys.argv[1:]; r=Rig(src+'/hold-rifle.glb')
    main(r,src,what,rest)
