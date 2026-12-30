"""Two bodies in one scene: the zombie's poses worked out against the player's real skin, the way an animator would pin them.

Teeth on the neck, palms on what they hold, feet on the floor, no joint past what a joint does, and nothing through anything.
What is pinned, where and when is written in zombie_holds.py; the recording gives the way it moves. All frames are solved
together, so a hand that is held in one second shows in the second before it. Needs `pip install jax scipy numba`.

The player is `held-player.npz`: as they stand in the game with the rifle, struggling (made by held_player.py). Scene: metres of the zombie's own file (the game draws it at S), the
player faces +z, +x is the player's left.
"""
import struct, sys
from pathlib import Path
import numpy as np
sys.path.insert(0, str(Path(__file__).resolve().parent))
import zombie_rig as R

HERE = Path(__file__).resolve().parent; PLAYER = HERE / "held-player.npz"
FING = [f"{s}Hand{f}{i}" for s in ("Left", "Right") for f in ("Thumb", "Index", "Middle", "Ring", "Pinky") for i in (1, 2, 3)]
ALL = [*R.BONES, *FING, "JawDowm", "JawUp"]; IX = {b: i for i, b in enumerate(ALL)}
UPS = [-1 if b == "Hips" else IX[R.SKELETON[b][2]] for b in ALL]
REST = np.array([R.P0[b] for b in ALL]); OFF = np.array([REST[i] - REST[u] if u >= 0 else REST[i] * 0 for i, u in enumerate(UPS)])
def skin():
    path=R.ROOT/"assets/zombies/parasite_zombie.glb"; g,_=R.glb(path); raw=open(path,'rb').read(); data=raw[28+struct.unpack("<I",raw[12:16])[0]:]
    prim=max((p for m in g["meshes"] for p in m["primitives"]),key=lambda p:g["accessors"][p["attributes"]["POSITION"]]["count"])
    def read(i):
        a=g["accessors"][i];b=g["bufferViews"][a["bufferView"]];w={"SCALAR":1,"VEC3":3,"VEC4":4}[a["type"]];t=np.dtype({5121:"u1",5123:"<u2",5125:"<u4",5126:"<f4"}[a["componentType"]])
        return np.ndarray((a["count"],w),t,data,b.get("byteOffset",0)+a.get("byteOffset",0),(b.get("byteStride") or w*t.itemsize,t.itemsize)).astype(float if t.kind=="f" else int)
    a=prim["attributes"];v,w,j=read(a["POSITION"]),read(a["WEIGHTS_0"]),read(a["JOINTS_0"]);tri=read(prim["indices"]).reshape(-1,3)
    names=[R.plain(g["nodes"][i]["name"]) for i in g["skins"][0]["joints"]]
    def car(b):
        while b not in IX: b=R.SKELETON[b][2]
        return b
    own=np.array([IX[car(n)] for n in names]);W=np.zeros((len(v),len(ALL)))
    for k in range(4): np.add.at(W,(np.arange(len(v)),own[j[:,k]]),w[:,k])
    return v,W/W.sum(1,keepdims=True),tri.astype('i4')
def fk(p,D):  # D (n,3,3) global turns, p hips
    at=np.zeros((len(ALL),3)); at[0]=p
    for i in range(1,len(ALL)): at[i]=at[UPS[i]]+D[UPS[i]]@OFF[i]
    return at
def pose(v,W,at,D): t=at-np.einsum('bkl,bl->bk',D,REST); return np.einsum('vkl,vl->vk',np.tensordot(W,D,1),v)+W@t
import jax, jax.numpy as jnp
from scipy.spatial import cKDTree
S=.95983                                                    # the zombie in the game against its own file
N=len(ALL); UPA=UPS; UP3=jnp.array(OFF)
hat=lambda w: jnp.stack([jnp.stack([0*w[...,0],-w[...,2],w[...,1]],-1),jnp.stack([w[...,2],0*w[...,0],-w[...,0]],-1),jnp.stack([-w[...,1],w[...,0],0*w[...,0]],-1)],-2)
def Exp(w):
    a2=(w*w).sum(-1)[...,None,None]+1e-12;a=jnp.sqrt(a2);K=hat(w);return jnp.eye(3)+jnp.sin(a)/a*K+(1-jnp.cos(a))/a2*(K@K)
def forward(p,w0,L0):
    L=L0@Exp(w0);D=[None]*N;P=[None]*N;D[0],P[0]=L[:,0],p
    for i in range(1,N): u=UPA[i];D[i]=D[u]@L[:,i];P[i]=P[u]+(D[u]@UP3[i])
    return jnp.stack(P,1),jnp.stack(D,1),L
I=lambda *b:np.array([IX[x] for x in b])
# ── the skin ──
V0,W0,T0=skin(); MAIN=np.array(ALL)[W0.argmax(1)]
def pick(names,n,seed=0,cond=None):
    i=np.flatnonzero(np.isin(MAIN,names)&(True if cond is None else cond));r=np.random.default_rng(seed);out=[i[r.integers(len(i))]];d=np.linalg.norm(V0[i]-V0[out[0]],axis=1)
    while len(out)<min(n,len(i)): k=d.argmax();out.append(i[k]);d=np.minimum(d,np.linalg.norm(V0[i]-V0[i[k]],axis=1))     # evenly over it
    return np.array(out)
HANDS={s:[s+'Hand']+[b for b in FING if b.startswith(s)] for s in('Left','Right')}
sam=[pick(HANDS['Left'],170),pick(HANDS['Right'],170),pick(['LeftForeArm','LeftArm'],120),pick(['RightForeArm','RightArm'],120),pick(['Head','Neck'],150),pick(['JawDowm','JawUp'],110),pick(['Spine','Spine1','Spine2','LeftShoulder','RightShoulder','Hips'],300),pick(['LeftUpLeg','LeftLeg','RightUpLeg','RightLeg'],160),pick(['LeftFoot','RightFoot','LeftToeBase','RightToeBase'],50)]
KIND=np.concatenate([[k]*len(x) for k,x in enumerate(sam)]);SAM=np.concatenate(sam)
top=np.argsort(-W0[SAM],1)[:,:4];tw=np.take_along_axis(W0[SAM],top,1);tw/=tw.sum(1,keepdims=True);LOC=V0[SAM][:,None]-REST[top]       # each sample seen from its joints
def skinned(P,D): return ((P[:,top]+jnp.einsum('fvkij,vkj->fvki',D[:,top],LOC))*tw[None,:,:,None]).sum(2)
UPT,LOT=np.array([0,1.835,.235]),np.array([0,1.775,.2])      # rows of front teeth, upper and lower
def bone_point(P,D,b,q): i=IX[b];return P[:,i]+jnp.einsum('fij,j->fi',D[:,i],jnp.array(q-REST[i]))
def mouth(P,D): return bone_point(P,D,'JawUp',UPT),bone_point(P,D,'JawDowm',LOT)
PALM={s:REST[IX[s+'Hand']]*.42+REST[IX[s+'HandMiddle1']]*.58-np.array([0,.03,0]) for s in('Left','Right')}
CAPS=[('Hips','Spine1',.12),('Spine1','Neck',.14),('Neck','Head',.06),('LeftArm','LeftForeArm',.05),('RightArm','RightForeArm',.05),('LeftForeArm','LeftHand',.045),('RightForeArm','RightHand',.045),('LeftUpLeg','LeftLeg',.075),('RightUpLeg','RightLeg',.075),('LeftLeg','LeftFoot',.05),('RightLeg','RightFoot',.05)]
def seg(q,a,b): # q (f,n,3), a,b (f,3)
    ab=(b-a)[:,None];t=jnp.clip(((q-a[:,None])*ab).sum(-1)/((ab*ab).sum(-1)+1e-9),0,1);return jnp.sqrt(((q-a[:,None]-ab*t[...,None])**2).sum(-1)+1e-9)
# ── what joints do, in degrees ──
rad=np.pi/180; over=lambda x,m: jnp.maximum(0,x-m)
def twistx(L): return jnp.arctan2(L[...,2,1]-L[...,1,2],L[...,1,1]+L[...,2,2])                            # about the bone, which lies along x
def limits(L):
    c=0.;m={'Left':1.,'Right':-1.}
    for s in('Left','Right'):
        F,H,A,C=(L[:,IX[s+b]] for b in('ForeArm','Hand','Arm','Shoulder'))
        d=F[...,:,0]*m[s]; fl=jnp.arctan2(d[...,2],d[...,0]*m[s]);c+=8*(d[...,1]**2).mean()+10*(over(14*rad-fl,0)**2).mean()+4*(over(fl,142*rad)**2).mean()     # an elbow is a hinge
        t=twistx(F);c+=4*(over(t,10*rad)**2+over(-t,115*rad)**2).mean()+.03*((t+55*rad)**2).mean()
        c+=8*(over(jnp.abs(t[1:]-t[:-1]),20*rad)**2).mean()                                               # a forearm turns back the way it came, never on through what it cannot do
        d=H[...,:,0]*m[s];up=jnp.arcsin(jnp.clip(d[...,1],-.999,.999));side=jnp.arctan2(d[...,2],d[...,0]*m[s]);t=twistx(H)
        c+=9*(over(up,55*rad)**2+over(-up,60*rad)**2+over(side,22*rad)**2+over(-side,28*rad)**2+over(jnp.abs(t),32*rad)**2).mean()+.05*(up**2+side**2+t**2).mean()
        d=A[...,:,0]*m[s];t=twistx(A);c+=4*(over(-d[...,2],.45)**2).mean()+4*(over(jnp.abs(t),75*rad)**2).mean()+.02*(t**2).mean()
        c+=4*(over(jnp.sqrt(((C-jnp.eye(3))**2).sum((-1,-2))+1e-9),.62)**2).mean()
    for b,f,sd,tt in(('Spine',26,14,12),('Spine1',24,14,14),('Spine2',24,14,14),('Neck',34,24,34),('Head',34,24,38)):
        R_=L[:,IX[b]];y=R_[...,:,1];fx=jnp.arctan2(y[...,2],y[...,1]);sx=jnp.arcsin(jnp.clip(y[...,0],-.999,.999));t=jnp.arctan2(R_[...,0,2]-R_[...,2,0],R_[...,0,0]+R_[...,2,2])
        c+=6*(over(jnp.abs(fx),f*rad)**2+over(jnp.abs(sx),sd*rad)**2+over(jnp.abs(t),tt*rad)**2).mean()
    for s in('Left','Right'):                                                                             # knees bend one way
        d=-L[:,IX[s+'Leg']][...,:,1];kn=jnp.arctan2(-d[...,2],-d[...,1]);c+=6*(over(-kn,-2*rad)**2+over(kn,140*rad)**2+d[...,0]**2).mean()
        U=L[:,IX[s+'UpLeg']];c+=2*(over(jnp.abs(jnp.arctan2(U[...,0,2]-U[...,2,0],U[...,0,0]+U[...,2,2])),35*rad)**2).mean()
        d=L[:,IX[s+'Foot']];c+=2*(over(jnp.sqrt(((d-jnp.eye(3))**2).sum((-1,-2))+1e-9),1.)**2).mean()
    return c
FI=np.array([IX[b] for b in FING]);FM=np.array([1. if b.startswith('Left') else -1. for b in FING]);FT=np.array(['Thumb' in b for b in FING]);F1=np.array([b.endswith('1') for b in FING])
def fingers(L):
    M_=L[:,FI];d=M_[...,:,0]*FM[:,None];curl=-jnp.arctan2(d[...,1],d[...,0]*FM);side=jnp.arcsin(jnp.clip(d[...,2],-.999,.999))
    hi=np.where(FT,55,np.where(F1,85,95))*rad;lo=np.where(FT,-25,np.where(F1,-15,0))*rad;sp=np.where(FT,np.where(F1,40,8),np.where(F1,16,2))*rad
    t=twistx(M_);return 5*(over(curl,hi)**2+over(-curl,-lo)**2+over(jnp.abs(side),sp)**2+over(jnp.abs(t),4*rad)**2).mean()
class Victim:
    def __init__(s,path=PLAYER):
        z=np.load(path);s.P=z['P']/1e4;s.N=z['N']/120.;s.F=z['F'].astype('i4');s.C=z['C'];s.outer=z['outer']&~z['grip'];s.gun=z['gun'];s.bones=list(z['bones']);s.BP=z['BP'];s.BR=z['BR'];s.i0=int(np.flatnonzero(z['held'])[0])
        s.P=(s.P-[0,.016,0])/S;s.BP=(s.BP-[0,.016,0])/S
    def at(s,times,grab,letgo):
        """The player at these seconds of the blow: calm, held from `grab`, and calm again."""
        ix=np.clip(s.i0+np.round((times-grab)*30).astype(int),0,len(s.P)-1);ix[times<grab]=0;k=np.clip((times-letgo)/.35,0,1);k=(k*k*(3-2*k))[:,None,None]
        g=lambda a:a[ix]*(1-k)+a[:1]*k
        BR=s.BR[ix].copy();done=times>letgo+.18;BR[done]=s.BR[0];return dict(P=g(s.P),N=g(s.N),BP=g(s.BP),BR=BR)
    def spot(s,bone,place,way,own=.3):
        """The skin nearest to a place in the calm player's frame, metres: (bone, place and outward normal in the bone's own frame). `way` is roughly outward."""
        b=s.bones.index(bone);way=R.unit(np.array(way,float));q=s.P[0]*S+[0,.016,0];ok=s.outer&~s.gun&(s.N[0]@way>.2);i=np.flatnonzero(ok)[np.linalg.norm(q[ok]-place,axis=1).argmin()]
        near=ok&(np.linalg.norm(q-q[i],axis=1)<.05);m=R.unit(s.N[0][near].sum(0)+way*own);R0=s.BR[0][b];print(bone,'spot',q[i].round(3),'normal',m.round(2));return bone,R0.T@(s.P[0][i]-s.BP[0][b]),R0.T@m
def begin(poses,spec,vic):
    """The arms laid roughly on what they are to hold, elbows as elbows bend, before anything is worked out."""
    t=np.arange(len(poses))/R.FPS;v=vic.at(t,spec['grab'],spec['letgo'])
    for h in spec['hands']:
        b=vic.bones.index(h['spot'][0]);s=h['side'];m=1 if s=='Left' else -1
        for i,p in enumerate(poses):
            e=R.smooth((t[i]-h['from']+.14)/.14)*(1-R.smooth((t[i]-h['to'])/.1))
            if e<=0: continue
            n=v['BR'][i,b]@h['spot'][2];q=v['BP'][i,b]+v['BR'][i,b]@h['spot'][1]+n*.08-v['BR'][i,b]@vic.BR[0][b].T@R.unit(np.array(h['fingers'],float))*.1
            c=p.copy();R.arm(c,s,q,c.D['Hips']@np.array([m*.8,-.5,-.1]));R.elbows(c);k=R.blend(p,c,e)
            for x in('Arm','ForeArm','Hand'): p.D[s+x]=k.D[s+x]
def solve(base,spec,victim,iters=(500,400),log=True,start=None):
    """base: dict(p (F,3), D (F,N,3,3)) in the scene; spec: what is pinned, where and when. Gives p, D."""
    F=len(base['p']);t=np.arange(F)/R.FPS;v=victim.at(t,spec['grab'],spec['letgo']);out=victim.outer
    L0=np.array([[base['D'][f][UPA[i]].T@base['D'][f][i] if i else base['D'][f][0] for i in range(N)] for f in range(F)])
    env=lambda a,b,up=.12,dn=.1:np.array([R.smooth((x-a+up)/up)*(1-R.smooth((x-b)/dn)) for x in t])
    trees=[cKDTree(v['P'][f][out]) for f in range(F)];vp,vn=v['P'][:,out],v['N'][:,out]
    gunp=np.concatenate([v['P'][:,victim.gun&out][:,::3]],1)
    H=[]
    for h in spec['hands']:                                                                               # side, from, to, spot, way the fingers point (player's frame, calm)
        b=victim.bones.index(h['spot'][0]);q=v['BP'][:,b]+np.einsum('fij,j->fi',v['BR'][:,b],h['spot'][1]);n=np.einsum('fij,j->fi',v['BR'][:,b],h['spot'][2]);fd=np.einsum('fij,j->fi',v['BR'][:,b],victim.BR[0][b].T@R.unit(np.array(h['fingers'],float)));e=env(h['from'],h['to'],h.get('up',.14))
        H.append((h['side'],jnp.array(q),jnp.array(n),jnp.array(fd),jnp.array(e),jnp.array(v['BR'][:,b]),jnp.array((t>=h['from'])&(t<=h['to']))*1.,h.get('grip',1.)))
    TE=[]
    for m in spec['mouth']:
        b=victim.bones.index(m['spot'][0]);q=v['BP'][:,b]+np.einsum('fij,j->fi',v['BR'][:,b],m['spot'][1]);n=np.einsum('fij,j->fi',v['BR'][:,b],m['spot'][2]);up=np.einsum('fij,j->fi',v['BR'][:,b],victim.BR[0][b].T@R.unit(np.array(m['up'],float)))
        off=R.curve(m['off'],t);face=n.copy()
        for at,secs,deg,hz in m.get('shake',[]):
            for f in range(F):
                k=R.smooth((t[f]-at)/.07)*R.smooth((at+secs-t[f])/.1)
                if k: up[f]=R.about(R.unit(n[f]),deg*k*np.sin(2*np.pi*hz*(t[f]-at)))@up[f];face[f]=R.about(R.unit(up[f]),.6*deg*k*np.sin(2*np.pi*hz*(t[f]-at)+.9))@face[f]
        TE.append((jnp.array(q+n*off[:,None]),jnp.array(face),jnp.array(up),jnp.array(np.interp(t,*zip(*m['w'])))))
    jawset=jnp.array(R.curve(spec['jaw'],t))
    feet={s:np.array([R.curve([(k[0],k[j]) for k in spec['feet'][s]],t) for j in range(1,6)]).T for s in('Left','Right')}
    keep=jnp.array(R.curve(spec.get('keep',[(0,0)]),t));prior=jnp.array(R.curve(spec.get('prior',[(0,1)]),t));hipk=jnp.array(np.array([R.curve([(k[0],k[j]) for k in spec['hips']],t) for j in range(1,5)]).T);armk=jnp.array(1-np.maximum.reduce([np.zeros(F)]+[np.array(h[4]) for h in H]))
    armoff={s:jnp.array(1-np.clip(sum([np.array(h[4]) for h in H if h[0]==s],np.zeros(F)),0,1)) for s in('Left','Right')}
    P0,D0,_=forward(jnp.array(base['p']),jnp.zeros((F,N,3)),jnp.array(L0))
    fing=np.zeros(N);fing[FI]=1;TORSO=I('Spine','Spine1','Spine2','Neck','Head');LEGS=I('LeftLeg','RightLeg');J=IX
    hk={s:spec.get('hand'+s[0]) for s in('Left','Right')}
    hk={s:None if k is None else jnp.array(np.array([R.curve([(q[0],q[j]) for q in k],t) for j in range(1,5)]).T) for s,k in hk.items()}
    margin=jnp.array(np.select([KIND==5,KIND==4,KIND<=1],[-.012,-.002,-.001],.0));idx0=np.zeros((F,len(SAM)),int)
    def loss(x,near,hard,parts=False):
        P,D,L=forward(x['p'],x['w'],jnp.array(L0));Q=skinned(P,D);q,n=near;d=Q-q;sd=(d*n).sum(-1);ok=(d*d).sum(-1)<.03
        c={}
        c['through']=hard*900*(jnp.where(ok,jnp.maximum(0,margin-sd),0)**2).sum(-1).mean()
        c['gun']=hard*300*sum((jnp.maximum(0,r-seg(jnp.array(gunp),P[:,J[a]],P[:,J[b]]))**2).sum(-1).mean() for a,b,r in CAPS)
        own=0.
        for k,s in((0,'Left'),(1,'Right'),(2,'Left'),(3,'Right')):
            m=KIND==k
            for a,b,r in(('Hips','Spine1',.12),('Spine1','Neck',.13),('Head','JawUp',.08)):
                if k>1 and a!='Hips': continue
                own+=(jnp.maximum(0,r-seg(Q[:,m],P[:,J[a]],P[:,J[b]]))**2).sum(-1).mean()
        c['own']=200*own
        c['floor']=600*(jnp.maximum(0,.004-Q[...,1])**2).sum(-1).mean()
        ch=0.
        for s,tp,tn,fd,e,BR,on,g in H:
            pal=bone_point(P,D,s+'Hand',PALM[s]);h=D[:,J[s+'Hand']];pn=-h[...,:,1];fw=h[...,:,0]*(1 if s=='Left' else -1)
            dq=((pal-tp-tn*.012)**2).sum(-1);ch+=(e*(140*dq+3*jnp.sqrt(dq+1e-5)+2.5*(1+(pn*tn).sum(-1))+1.1*(1-(fw*fd).sum(-1)))).mean()
            rel=jnp.einsum('fji,fjk->fik',BR,h);ch+=30*((rel[1:]-rel[:-1])**2*(on[1:]*on[:-1])[:,None,None]).mean()                        # it does not slip
            k=KIND==(0 if s=='Left' else 1);ch+=g*70*(on[:,None]*jnp.where(ok[:,k],jnp.minimum(jnp.maximum(0,sd[:,k]),.06)*pads[k],0)).sum(-1).mean()/ (pads[k].sum()+1e-6)       # the fingers close
        c['hands']=ch
        cm=0.;U,B=mouth(P,D);mid=(U+B)/2;hd=D[:,J['Head']]
        for tp,tn,up,e in TE: dq=((mid-tp)**2).sum(-1);cm+=(e*(400*dq+8*jnp.sqrt(dq+1e-5)+1.5*(1+(hd[...,:,2]*tn).sum(-1))+1.2*(1-(hd[...,:,1]*up).sum(-1)))).mean()
        c['mouth']=cm
        c['limits']=45*limits(L)+4*fingers(L)
        jd=L[:,J['JawDowm']];ju=L[:,J['JawUp']];c['jaw']=60*(((jd-Exp(jnp.stack([jawset*34*rad,0*jawset,0*jawset],-1)))**2).mean()+((ju-Exp(jnp.stack([-jawset*9*rad,0*jawset,0*jawset],-1)))**2).mean())
        cf=0.
        for s in('Left','Right'):
            k=jnp.array(feet[s]);f=P[:,J[s+'Foot']];fd=D[:,J[s+'Foot']];cf+=(k[:,4]*(160*(f[:,0]-k[:,0])**2+160*(f[:,2]-k[:,2])**2+260*(f[:,1]-(.1+k[:,1]))**2)).mean();a=k[:,3]*rad;y=Exp(jnp.stack([0*a,a,0*a],-1));pitch=Exp(jnp.stack([k[:,1]*2.2,0*a,0*a],-1));y=y@pitch;cf+=(k[:,4]*2.5*((fd-y)**2).sum((-1,-2))).mean()
            cf+=(k[:,4]*2.5*((D[:,J[s+'ToeBase']]-y)**2).sum((-1,-2))).mean()
        c['feet']=cf
        c['hips']=(40*(x['p'][:,0]-hipk[:,0])**2+40*(x['p'][:,2]-hipk[:,2])**2+30*(x['p'][:,1]-hipk[:,1])**2).mean()+2.*((D[:,0]-D0[:,0])**2).sum((-1,-2)).mean()
        w=x['w'];ar=0.
        for s in('Left','Right'):
            if hk[s] is not None: k=hk[s];ar+=(k[:,3]*armoff[s]*40*((P[:,J[s+'Hand']]-k[:,:3])**2).sum(-1)).mean()
        c['keys']=ar
        c['prior']=(prior[:,None]*(w[:,TORSO]**2).sum(-1)).mean()*.5+(w[:,LEGS]**2).mean()*.2+.02*(w[:,FI]**2).mean()*len(FI)/10+.02*(w**2).sum(-1).mean()+(keep*(w**2).sum((-1,-2))).mean()
        ac=P[2:]-2*P[1:-1]+P[:-2];aw=L[2:]-2*L[1:-1]+L[:-2];soft=jnp.array(spec['soft'](t[1:-1]) if 'soft' in spec else np.ones(F-2))
        c['smooth']=(soft*(900*(ac**2).sum((-1,-2))/N*6+14*(aw**2).sum((-1,-2,-3))/N*3)).mean()
        return (sum(c.values()),c) if parts else sum(c.values())
    pads=jnp.array([(MAIN[i] in FING or MAIN[i].endswith('Hand')) and V0[i][1]<REST[IX['LeftHand']][1]-.012 for i in SAM])*1.
    def nearest(x):
        P,D,_=fwd(x['p'],x['w']);Q=np.asarray(skj(P,D));ii=np.array([trees[f].query(Q[f],workers=4)[1] for f in range(F)]);r=np.arange(F)[:,None];return jnp.array(vp[r,ii]),jnp.array(vn[r,ii])
    fwd=jax.jit(lambda p,w:forward(p,w,jnp.array(L0)));skj=jax.jit(skinned);vg=jax.jit(jax.value_and_grad(loss))
    x=dict(p=jnp.array(hipk[:,:3]) if start is None else jnp.array(start['p']),w=jnp.zeros((F,N,3)) if start is None else jnp.array(start['w']));m=jax.tree.map(jnp.zeros_like,x);u=jax.tree.map(jnp.zeros_like,x);k=0
    @jax.jit
    def step(x,m,u,g,k,lr):
        m=jax.tree.map(lambda a,b:.9*a+.1*b,m,g);u=jax.tree.map(lambda a,b:.99*a+.01*b*b,u,g);sc=dict(p=.4,w=1.)
        return {q:x[q]-lr*sc[q]*(m[q]/(1-.9**k))/(jnp.sqrt(u[q]/(1-.99**k))+1e-7) for q in x},m,u
    for stage,n in enumerate(iters):
        for i in range(n):
            if i%12==0: near=nearest(x)
            hard=(max(0,i/n-.3)/.7)**2 if stage==0 else 1.5+4*i/n;c,g=vg(x,near,hard);k+=1;x,m,u=step(x,m,u,g,k,(.03 if stage==0 else .012)*(.5+.5*np.cos(np.pi*i/n))+.0008)
    near=nearest(x);c,parts=loss(x,near,1.,True);P,D,L=fwd(x['p'],x['w'])
    if log:
        print('loss',{a:round(float(b),3) for a,b in parts.items()})
        for s,tp,tn,fd,e,BR,on,g in H:
            pal=np.asarray(bone_point(P,D,s+'Hand',PALM[s]));h=np.asarray(D[:,J[s+'Hand']]);m=np.asarray(on)>0;dd=np.linalg.norm(pal-np.asarray(tp)-np.asarray(tn)*.012,axis=1)[m]*100*S;an=np.degrees(np.arccos(np.clip((-h[:,:,1]*-np.asarray(tn)).sum(1),-1,1)))[m];af=np.degrees(np.arccos(np.clip((h[:,:,0]*(1 if s=='Left' else -1)*np.asarray(fd)).sum(1),-1,1)))[m]
            print(s,'palm cm',dd[::4].round(0).astype(int).tolist(),'palm off deg',an[::4].round(0).astype(int).tolist(),'fingers off',af[::4].round(0).astype(int).tolist())
    return dict(p=np.asarray(x['p']),w=np.asarray(x['w']),D=np.asarray(D),P=np.asarray(P),L=np.asarray(L),v=v,t=t)
import numba as nb
@nb.njit(parallel=True,fastmath=True,cache=True)
def wind(q,V,F):
    out=np.zeros(len(q),np.float32)
    for i in nb.prange(len(q)):
        s=0.0; x,y,z=q[i]
        for t in range(len(F)):
            a,b,c=F[t]
            ax,ay,az=V[a,0]-x,V[a,1]-y,V[a,2]-z; bx,by,bz=V[b,0]-x,V[b,1]-y,V[b,2]-z; cx,cy,cz=V[c,0]-x,V[c,1]-y,V[c,2]-z
            la=(ax*ax+ay*ay+az*az)**.5; lb=(bx*bx+by*by+bz*bz)**.5; lc=(cx*cx+cy*cy+cz*cz)**.5
            d=ax*(by*cz-bz*cy)+ay*(bz*cx-bx*cz)+az*(bx*cy-by*cx)
            s+=np.arctan2(d,la*lb*lc+(ax*bx+ay*by+az*bz)*lc+(bx*cx+by*cy+bz*cz)*la+(cx*ax+cy*ay+cz*az)*lb)
        out[i]=s/(2*np.pi)
    return out
def report(r,victim,every=3):
    v=r['v'];deg=lambda x:np.degrees(np.asarray(x))
    print('  t  deep(cm) where n   gun | teeth-gap | palmL palmR(no) | wrist up/side/twist L ; R | forearm twist L R | elbow L R')
    for f in range(0,len(r['t']),every):
        Q=pose(V0,W0,r['P'][f],r['D'][f]);dv=[];who='-'
        for g in(False,True):
            fc=victim.F[(victim.gun[victim.F]==g).all(1)];pp=v['P'][f];s=np.unique(fc);ii=np.flatnonzero(((Q>pp[s].min(0))&(Q<pp[s].max(0))).all(1));q=Q[ii]
            if not len(q): dv+=[0,0];continue
            keep=np.abs(wind(q.astype('f4'),pp.astype('f4'),fc))>.5;q=q[keep];ii=ii[keep];d=cKDTree(pp[s]).query(q)[0] if len(q) else np.zeros(1);dv+=[d.max()*100*S,int((d>.02).sum())];who=MAIN[ii[d.argmax()]] if len(q) and not g else who
        L=r['L'][f];w=[]
        for s,m in(('Left',1),('Right',-1)):
            H=L[IX[s+'Hand']];d=H[:,0]*m;w+=[deg(np.arcsin(d[1])),deg(np.arctan2(d[2],d[0]*m)),deg(np.arctan2(H[2,1]-H[1,2],H[1,1]+H[2,2]))]
        fa=[deg(np.arctan2(L[IX[s]][2,1]-L[IX[s]][1,2],L[IX[s]][1,1]+L[IX[s]][2,2])) for s in('LeftForeArm','RightForeArm')];el=[deg(np.arccos(np.clip(L[IX[s]][0,0],-1,1))) for s in('LeftForeArm','RightForeArm')]
        D,P=r['D'][f],r['P'][f];U=P[IX['JawUp']]+D[IX['JawUp']]@(UPT-REST[IX['JawUp']]);B=P[IX['JawDowm']]+D[IX['JawDowm']]@(LOT-REST[IX['JawDowm']]);tr=cKDTree(v['P'][f][victim.outer&~victim.gun]);gap=max(tr.query(U)[0],tr.query(B)[0])*100*S
        print(f"{r['t'][f]:.2f} {dv[0]:5.1f} {who[:14]:14s} {dv[1]:4d} {dv[2]:5.1f} | {gap:5.1f} | "+' '.join(f'{a:4.0f}' for a in w)+' | '+' '.join(f'{a:4.0f}' for a in fa)+' | '+' '.join(f'{a:4.0f}' for a in el))
"""A small painter: meshes (V,F,rgb) from a camera, flat light, numba."""
from PIL import Image, ImageDraw
@nb.njit(fastmath=True,cache=True)
def fill(P,F,C,z,img):
    h,w=z.shape
    for t in range(len(F)):
        a,b,c=P[F[t,0]],P[F[t,1]],P[F[t,2]]
        if a[2]<.05 or b[2]<.05 or c[2]<.05: continue
        x0=max(0,int(min(a[0],b[0],c[0])));x1=min(w-1,int(max(a[0],b[0],c[0]))+1);y0=max(0,int(min(a[1],b[1],c[1])));y1=min(h-1,int(max(a[1],b[1],c[1]))+1)
        d=(b[1]-c[1])*(a[0]-c[0])+(c[0]-b[0])*(a[1]-c[1])
        if abs(d)<1e-9: continue
        for y in range(y0,y1+1):
            for x in range(x0,x1+1):
                u=((b[1]-c[1])*(x+.5-c[0])+(c[0]-b[0])*(y+.5-c[1]))/d;v=((c[1]-a[1])*(x+.5-c[0])+(a[0]-c[0])*(y+.5-c[1]))/d;s=1-u-v
                if u<-1e-4 or v<-1e-4 or s<-1e-4: continue
                q=1/(u/a[2]+v/b[2]+s/c[2])
                if q<z[y,x]:
                    z[y,x]=q
                    img[y,x,0]=C[t,0];img[y,x,1]=C[t,1];img[y,x,2]=C[t,2]
def view(meshes,eye,at,w=420,h=420,fov=32,bg=(70,76,84)):
    eye,at=np.array(eye,float),np.array(at,float); f=at-eye;f/=np.linalg.norm(f);r=np.cross(f,[0,1,0]);r/=np.linalg.norm(r);u=np.cross(r,f);k=h/2/np.tan(np.radians(fov/2))
    z=np.full((h,w),1e9);img=np.zeros((h,w,3));img[:]=bg; key=np.array([.45,.75,.5]);key/=np.linalg.norm(key)
    for V,F,c in meshes:
        d=V-eye; zz=d@f; P=np.stack([w/2+k*(d@r)/np.maximum(zz,.01),h/2-k*(d@u)/np.maximum(zz,.01),zz],1)
        n=np.cross(V[F[:,1]]-V[F[:,0]],V[F[:,2]]-V[F[:,0]]);n/=np.maximum(np.linalg.norm(n,axis=1,keepdims=True),1e-12)
        mid=V[F].mean(1)-eye; flip=np.sign(-(n*mid).sum(1))[:,None]; n=n*np.where(flip==0,1,flip); l=.32+.5*np.maximum(0,n@key)+.3*np.maximum(0,-(n@f))
        fill(P,F.astype(np.int64),(np.array(c)*l[:,None]).astype(float),z,img)
    return Image.fromarray(np.clip(img,0,255).astype('u1'))
def sheet(rows,labels=None):
    w,h=rows[0][0].size; S=Image.new('RGB',(w*max(map(len,rows)),h*len(rows)))
    for y,r in enumerate(rows):
        for x,im in enumerate(r): S.paste(im,(x*w,y*h)); labels and ImageDraw.Draw(S).text((x*w+6,y*h+5),labels[y][x],fill=(255,255,255))
    return S
def film(r,victim,path,times,cams=None,size=330,look=(.1,1.15,.12),dist=3.0,fov=34):
    v=r['v'];rows=[];cams=cams or [(0,1.6),(60,1.5),(120,1.5),(180,1.8),(270,1.5),('top',0)]
    for f in [int(round(x*R.FPS)) for x in times]:
        f=min(f,len(r['t'])-1);Q=pose(V0,W0,r['P'][f],r['D'][f]);cf=victim.C[victim.F].mean(1);ms=[(v['P'][f],victim.F,cf),(Q,T0,(165,185,150))];lk=np.array(look)
        rows.append([view(ms,lk+[.01,dist*1.15,0] if a=='top' else lk+[np.sin(np.radians(a))*dist,h-lk[1],np.cos(np.radians(a))*dist],lk,size,size,fov) for a,h in cams])
    n=len(cams);cols=list(zip(*rows));sheet([list(c) for c in cols],[[f'{x:.2f}' for x in times]]*n).save(path)
