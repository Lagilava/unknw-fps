#!/usr/bin/env python3
"""Gives a character a face that can move: 23 shapes (blinks, brows, jaw, lips, eyes), teeth, a tongue and, where it is missing, the
inside of the mouth. The movements are ICT-FaceKit's scanned expressions, fitted to this head.

  python3 src/scripts/face/build-faces.py player
  python3 src/scripts/face/build-faces.py groundworker      # any worker; run it again after build-site-crew.py + pack-weapons.mjs

Needs `pip install bpy numpy scipy pillow`, node, and ICT-FaceKit's FaceXModel folder (MIT, github.com/ICT-VGL/ICT-FaceKit) in $ICT_FACE.
How: MediaPipe marked the same 478 points on the ICT head, the player and the bare scan every worker is cut from (landmarks.npz, see
docs/faces.md). Those points lay the ICT face over this one, it is drawn onto the surface, and each vertex then takes the movement of the ICT
skin it lies on. Skin facing another way is not used, which is what keeps the lips and lids apart."""
import sys,json,os,subprocess,tempfile,numpy as np
from pathlib import Path
from scipy.spatial import cKDTree
from scipy.interpolate import RBFInterpolator
from PIL import Image
HERE=Path(__file__).resolve().parent;ROOT=HERE.parents[2];ICT=Path(os.environ.get('ICT_FACE','/tmp/ict'));W=Path(tempfile.gettempdir())/'faces'
who=sys.argv[1];name='Pete' if who=='player' else who
FILE,MESH=('assets/Pete.glb','Ch17_Body') if who=='player' else (f'assets/models/crew/{who}.glb',who)
def tool(way,file,mesh,tag):subprocess.run(['node',str(HERE/'face-mesh.mjs'),way,file,mesh,str(W/'m'/tag)],cwd=ROOT,check=True)
tool('out',FILE,MESH,name)
if who!='player':tool('out','assets/models/character.glb','MocapGuy_Body','scan')
def obj(n): return np.array([[float(x) for x in l.split()[1:4]] for l in open(ICT/f'{n}.obj') if l.startswith('v ')])*.01
def quads():
    out=[]
    for l in open(ICT/'generic_neutral_mesh.obj'):
        if l.startswith('f '):
            q=[int(x.split('/')[0])-1 for x in l.split()[1:]]; out+=[[q[0],q[k],q[k+1]] for k in range(1,len(q)-1)]
    return np.array(out)
def load(n):
    d=W/'m'/n;r=lambda f,t=np.float32:np.fromfile(d/f'{f}.bin',t)
    P=r('position').reshape(-1,3);N=r('normal').reshape(-1,3);UV=r('uv').reshape(-1,2);WT=r('weights').reshape(-1,4);J=r('joints').reshape(-1,4).astype(int);I=r('index',np.uint32).reshape(-1,3).astype(int)
    B=r('bones').reshape(-1,4,4).transpose(0,2,1);info=json.load(open(d/'mesh.json'))
    M=np.einsum('vk,vkij->vij',WT,B[J]);X=np.einsum('vij,vj->vi',M[:,:3,:3],P)+M[:,:3,3]
    return dict(P=P,N=N,UV=UV,WT=WT,J=J,I=I,M=M[:,:3,:3],X=X,info=info,d=d,B=B)
def fnorm(V,F):
    n=np.cross(V[F[:,1]]-V[F[:,0]],V[F[:,2]]-V[F[:,0]]);N=np.zeros_like(V)
    for k in range(3):np.add.at(N,F[:,k],n)
    return N/np.maximum(np.linalg.norm(N,axis=1,keepdims=True),1e-12)
def ray(V,F,xy,front=True):
    """Where a line along z through each (x,y) first meets the surface, seen from the front."""
    T=V[F];out=np.full((len(xy),3),np.nan);nz=np.zeros(len(xy))
    a,b,c=T[:,0,:2],T[:,1,:2],T[:,2,:2];den=(b[:,0]-a[:,0])*(c[:,1]-a[:,1])-(c[:,0]-a[:,0])*(b[:,1]-a[:,1])
    nn=np.cross(T[:,1]-T[:,0],T[:,2]-T[:,0]);nn/=np.maximum(np.linalg.norm(nn,axis=1,keepdims=True),1e-12)
    for i,p in enumerate(xy):
        with np.errstate(all='ignore'):
            u=((b[:,0]-p[0])*(c[:,1]-p[1])-(c[:,0]-p[0])*(b[:,1]-p[1]))/den;v=((c[:,0]-p[0])*(a[:,1]-p[1])-(a[:,0]-p[0])*(c[:,1]-p[1]))/den;w=1-u-v
        k=np.where((u>=-1e-6)&(v>=-1e-6)&(w>=-1e-6))[0]
        if len(k):
            z=u[k]*T[k,0,2]+v[k]*T[k,1,2]+w[k]*T[k,2,2];j=z.argmax();out[i]=[*p,z[j]];nz[i]=nn[k[j],2]
    return out,nz
t=load(name);X=t['X'];I=t['I'];lm=np.load(HERE/'landmarks.npz')
print(name,X.min(0).round(3),X.max(0).round(3),t['info']['own'])
# weld and split into pieces
U,first,inv=np.unique(np.round(X,5),axis=0,return_index=True,return_inverse=True);inv=inv.ravel();F=inv[I];ok=(F[:,0]!=F[:,1])&(F[:,1]!=F[:,2])&(F[:,0]!=F[:,2]);F=F[ok]
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
E=np.concatenate([F[:,[0,1]],F[:,[1,2]],F[:,[2,0]]]);lab=connected_components(coo_matrix((np.ones(len(E)),(E[:,0],E[:,1])),(len(U),len(U))))[1]
pieces=[np.where(lab==k)[0] for k in range(lab.max()+1)]
def named(cx,cy): # an eyeball: ~3 cm ball at that side
    c=[p for p in pieces if len(p)>200 and np.ptp(U[p],axis=0).max()<.036 and abs(U[p].mean(0)[0]-cx)<.012]
    return np.concatenate(c) if c else None
eyeL,eyeR=named(.032,0),named(-.032,0)   # the character's own left is +x (it faces +z)
hy=U[:,1]
biggest=max((p for p in pieces if U[p][:,1].max()>1.7 and np.ptp(U[p][:,2])>.12),key=len)
skin=np.zeros(len(U),bool);skin[biggest]=True
# beard etc. was laid over the skin as part of the same piece list
uvw=np.zeros((len(U),2));uvw[inv]=t['UV']
head_j=[i for i,n in enumerate(t['info']['joints']) if n.endswith('Head')][0]
hw=np.zeros(len(U));np.maximum.at(hw,inv,(t['WT']*(t['J']==head_j)).sum(1))
print('eyes',U[eyeL].mean(0),U[eyeR].mean(0),len(eyeL))

# ── ICT face laid over this one ─────────────────────────────────────────────
Q=quads();G=obj('generic_neutral_mesh');GF=Q[(Q.max(1)<9409)];GN=fnorm(G,Q)
wx=fnorm(U,F)
def eye_free(F_,eyes):
    bad=np.zeros(len(U),bool);bad[eyes]=True
    return F_[~bad[F_].any(1)]
SF=eye_free(F,np.concatenate([eyeL,eyeR]))
SF=SF[skin[SF].all(1)&(U[SF][:,:,1].min(1)>1.5)]
L=lm['ict'][:468];g3,gn=ray(G,GF,L)
if name=='Pete':
    t3,tn=ray(U,SF,lm['pete'][:468])
else:   # found on the bare scan, carried over by the texture: every worker is cut from it
    s=load('scan');sF=s['I'];sF=sF[(s['X'][sF][:,:,1].min(1)>1.5)];s3,tn=ray(s['X'],sF,lm['scan'][:468])
    # barycentric samples of both surfaces in the scan's texture space
    B=np.array([[a,b,8-a-b] for a in range(9) for b in range(9-a)])/8
    def dense(P,UVt,F_): return np.einsum('sk,fkd->fsd',B,P[F_]).reshape(-1,P.shape[1]),np.einsum('sk,fkd->fsd',B,UVt[F_]).reshape(-1,2)
    sp,su=dense(s['X'],s['UV'],sF)
    ff=t['I'];ff=ff[(t['UV'][ff][:,:,0].max(1)<.5)&(X[ff][:,:,1].min(1)>1.5)];tp,tu=dense(X,t['UV']*[2,1],ff)
    bad=~np.isfinite(s3[:,0]);d,k=cKDTree(sp).query(np.nan_to_num(s3));uvp=su[k]%1.;d2,k2=cKDTree(tu%1.).query(uvp);t3=tp[k2];t3[bad|(d2>.004)]=np.nan
good=np.isfinite(g3[:,0])&np.isfinite(t3[:,0])&(gn>.2)&(tn>.2)
print('landmarks used',good.sum())
D=t3[good]-g3[good]
# anything wildly off its neighbours is a ray that slipped past an edge
kd=cKDTree(g3[good]);_,nb=kd.query(g3[good],k=9);med=np.median(D[nb[:,1:]],axis=1);keep=np.linalg.norm(D-med,axis=1)<.006;print('after outliers',keep.sum())
src,dst=g3[good][keep],t3[good][keep]
src,ui=np.unique(np.round(src,5),axis=0,return_index=True);dst=dst[ui]
warp=RBFInterpolator(src,dst,kernel='thin_plate_spline',smoothing=1e-6,degree=1)
face=np.arange(9409)
V1=G.copy();V1[:]=warp(G)
S=V1-0
# then on to the surface itself, a little at a time
tN=fnorm(U,F);SV=np.unique(SF);
B2=np.array([[1,0,0],[0,1,0],[0,0,1],[.5,.5,0],[0,.5,.5],[.5,0,.5],[1/3]*3]);surf=np.einsum('sk,fkd->fsd',B2,U[SF]).reshape(-1,3);sn=np.einsum('sk,fkd->fsd',B2,tN[SF]).reshape(-1,3);sn/=np.linalg.norm(sn,axis=1,keepdims=True)
LAM=.012
for it in range(3):
    n1=fnorm(V1,Q);sel=np.arange(0,6706,3);tree=cKDTree(np.c_[surf,sn*LAM]);d,k=tree.query(np.c_[V1[sel],n1[sel]*LAM])
    off=surf[k]-V1[sel];okk=(np.linalg.norm(off,axis=1)<.009)&((n1[sel]*sn[k]).sum(1)>.6)
    print(' fit',it,np.linalg.norm(off,axis=1).mean()*1000,'mm',okk.mean())
    r=RBFInterpolator(np.round(V1[sel][okk],6),off[okk],neighbors=40,kernel='linear',smoothing=2e-3,degree=0)
    near=cKDTree(V1[sel][okk]).query(V1)[0];V1=V1+r(V1)*np.exp(-(near/.02)**2)[:,None]
scale=np.linalg.norm(np.ptp(V1[:6706],0))/np.linalg.norm(np.ptp(G[:6706],0));print('scale',scale)

# ── Shapes, carried across ──────────────────────────────────────────────────
base=G
def d(*names,k=1.): return sum(obj(n)-base for n in names)*scale*k
SH={'blinkL':d('eyeBlink_L'),'blinkR':d('eyeBlink_R'),'squint':d('eyeSquint_L','eyeSquint_R'),'wide':d('eyeWide_L','eyeWide_R'),
 'browDownL':d('browDown_L'),'browDownR':d('browDown_R'),'browInUp':d('browInnerUp_L','browInnerUp_R'),'browOutL':d('browOuterUp_L'),'browOutR':d('browOuterUp_R'),
 'sneer':d('noseSneer_L','noseSneer_R'),'cheeks':d('cheekSquint_L','cheekSquint_R'),'jawOpen':d('jawOpen'),'upperUp':d('mouthUpperUp_L','mouthUpperUp_R'),'lowerDown':d('mouthLowerDown_L','mouthLowerDown_R'),
 'smile':d('mouthSmile_L','mouthSmile_R'),'frown':d('mouthFrown_L','mouthFrown_R'),'stretch':d('mouthStretch_L','mouthStretch_R'),'funnel':d('mouthFunnel'),'pucker':d('mouthPucker'),
 'press':d('mouthPress_L','mouthPress_R'),'lipsIn':d('mouthRollLower','mouthRollUpper',k=.6),'lookDown':d('eyeLookDown_L','eyeLookDown_R'),'lookLeft':d('eyeLookOut_L','eyeLookIn_R')}
for k,v in SH.items(): print(k,(np.linalg.norm(v[:9409],axis=1).max()*1000).round(1),end='mm ')
print()
inner=V1[:13294]   # face, head and the inside of the mouth
n1=fnorm(V1,Q)[:13294]
hv=(hw>.02)&(U[:,1]>1.47)&skin
hv[np.concatenate([eyeL,eyeR])]=False
H=np.where(hv)[0]
use=np.r_[0:13294];tree=cKDTree(np.c_[inner,n1*LAM])
dd,kk=tree.query(np.c_[U[H],tN[H]*LAM],k=6);w=1/np.maximum(dd,2e-4)**2;w/=w.sum(1,keepdims=True)
print('head vertices',len(H),'distance p50/p95 mm',np.percentile(dd[:,0],[50,95])*1000)

# ── Clean up on this face ───────────────────────────────────────────────────
import bpy
used=np.zeros(len(U),bool);used[H]=True;pos=-np.ones(len(U),int);pos[H]=np.arange(len(H))
EE=np.concatenate([F[:,[0,1]],F[:,[1,2]],F[:,[2,0]]]);EE=EE[used[EE].all(1)];EE=pos[EE];A=coo_matrix((np.ones(len(EE)*2),(np.r_[EE[:,0],EE[:,1]],np.r_[EE[:,1],EE[:,0]])),(len(H),len(H))).tocsr();A.data[:]=1;deg=np.maximum(np.asarray(A.sum(1)).ravel(),1)
def soften(D,n,a=.5):
    for _ in range(n):D=D+a*(A@D/deg[:,None]-D)
    return D
out={}
for k,v in SH.items():
    D=np.einsum('hk,hkj->hj',w,v[:13294][kk]); D=soften(D,2 if 'blink' in k else 3)*({'Pete':1.06}.get(name,1.24) if 'blink' in k else 1)
    D[np.linalg.norm(D,axis=1)<.00012]=0
    full=np.zeros_like(U);full[H]=D;out[k]=full
centre={'L':U[eyeL].mean(0),'R':U[eyeR].mean(0)}
ball={s:np.linalg.norm(U[e]-centre[s],axis=1).max() for s,e in(('L',eyeL),('R',eyeR))}
def sphere(e):
    A_=np.c_[2*U[e],np.ones(len(e))];s=np.linalg.lstsq(A_,(U[e]**2).sum(1),rcond=None)[0];return s[:3],np.sqrt(s[3]+s[:3]@s[:3])
SP={'L':sphere(eyeL),'R':sphere(eyeR)};print('eyeballs',SP)
def turn(e,s,ax,deg_):
    c,_=SP[s];a=np.radians(deg_);p=U[e]-c;R=np.eye(3)
    if ax=='x':R[1:,1:]=[[np.cos(a),-np.sin(a)],[np.sin(a),np.cos(a)]]
    else:R[0,0]=R[2,2]=np.cos(a);R[0,2]=np.sin(a);R[2,0]=-np.sin(a)
    return p@R.T-p
for e,s in((eyeL,'L'),(eyeR,'R')):
    out['lookDown'][e]=turn(e,s,'x',18);out['lookLeft'][e]=turn(e,s,'y',22)

# Lids must meet, and must ride over the ball instead of through it.
UP=[246,161,160,159,158,157,173];LO=[7,163,144,145,153,154,155];UP2=[466,388,387,386,385,384,398];LO2=[249,390,373,374,380,381,382]
gl,_=ray(G,GF,lm['ict'][:468])
for s,ups,los in(('R',UP,LO),('L',UP2,LO2)):
    c,r=SP[s];k='blink'+s;near=H[np.linalg.norm(U[H]-c,axis=1)<r*1.75]
    eu=np.array([lmk for lmk in t3[ups]]);el=t3[los]
    print(k,'opening mm',np.linalg.norm(eu-el,axis=1)*1000)
    def push(P):
        q=P-c;l=np.linalg.norm(q,axis=1);m=(l<r+.0006)&(q[:,2]>r*.25);P=P.copy();P[m]=c+q[m]/l[m][:,None]*(r+.0006);return P
    out.setdefault('_near',{})[s]=near
    P=U[near]+out[k][near];out[k][near]=np.where((np.linalg.norm(out[k][near],axis=1)>1e-4)[:,None],push(P)-U[near],out[k][near])
    out.setdefault('_lid',{})[s]=(eu,el)

# ── Teeth, tongue and the inside of the mouth ───────────────────────────────
MC=(gl[0]+gl[17])/2;print("mouth at",MC)
mouth=np.array([i for i in range(6706) if abs(G[i,0])<.03 and np.linalg.norm(G[i]-MC)<.035])
a,b=G[mouth],V1[mouth];ca,cb=a.mean(0),b.mean(0);u_,s_,vt=np.linalg.svd((a-ca).T@(b-cb));R=(u_@vt).T;k_=s_.sum()/((a-ca)**2).sum();rigid=lambda P:(P-ca)@R.T*k_+cb
print('teeth scale',k_)
tq=[q for q in Q]
moves=np.linalg.norm(SH['jawOpen'],axis=1)>.004
def part(a_,b_,ratio,back,low=None):
    f=Q[(Q.min(1)>=a_)&(Q.max(1)<b_)];f=f if low is None else f[moves[f].all(1)==low];ids=np.unique(f);f=np.searchsorted(ids,f);g=G[ids].copy()
    if low and a_==14062:g[:,1]=np.where(g[:,1]>-.044,-.044+(g[:,1]+.044)*.3,g[:,1])   # the tongue lies low, or it hides the lower teeth
    g[:,0]*=.88                                                                    # clear of the cheeks
    if low:g[:,1]-=.003+.4*np.clip(.1-g[:,2],0,.02)                                # the lower lip covers most of them, the back ones above all
    P=rigid(g);P=P-np.array([0,0,back])
    bpy.ops.wm.read_factory_settings(use_empty=True)
    me=bpy.data.meshes.new('m');me.from_pydata(P.tolist(),[],f.tolist());ob=bpy.data.objects.new('m',me);bpy.context.scene.collection.objects.link(ob);m=ob.modifiers.new('d','DECIMATE');m.ratio=ratio
    ev=ob.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh();vv=np.array([v.co for v in ev.vertices]);ff=np.array([[p.vertices[0],p.vertices[i],p.vertices[i+1]] for p in ev.polygons for i in range(1,len(p.vertices)-1)])
    _,n_=cKDTree(P).query(vv);return vv,ff,ids[n_]
parts=[(tag,*part(a_,b_,r_,.0028,low)) for low in(False,True) for tag,a_,b_,r_ in(('teeth',17039,21451,.28),('gums',14062,17039,.18))]
if name!='Pete':parts.append(('bag',*part(11248,13294,.22,0)))
img=np.asarray(Image.open(t['d']/'colour.png').convert('RGBA')).astype(float);bump=np.asarray(Image.open(t['d']/'bumps.png').convert('RGB').resize((img.shape[1],img.shape[0]))).astype(float)
from scipy.ndimage import uniform_filter
mn=np.stack([uniform_filter(img[...,i],9) for i in range(4)],-1);
sq=sum(uniform_filter(img[...,i]**2,9)-mn[...,i]**2 for i in range(3));gloss=np.asarray(Image.open(t['d']/'rough.png').convert('RGB').resize((img.shape[1],img.shape[0]))).astype(float);metal=uniform_filter(gloss[...,2],9)
flat=sum((uniform_filter(bump[...,i],9)-v)**2 for i,v in((0,128),(1,128)))
def texel(rgb):
    c=6*((mn[...,:3]-rgb)**2).sum(-1)+3*sq+flat+metal**2+(mn[...,3]<250)*1e6;c[:8]=c[-8:]=1e9;c[:,:8]=c[:,-8:]=1e9;y,x=np.unravel_index(c.argmin(),c.shape);print('  texel',rgb,mn[y,x].round(),'cost',c[y,x].round());return [(x+.5)/img.shape[1],(y+.5)/img.shape[0]]
ADD=dict(position=[],normal=[],uv=[],index=[]);extra={k:[] for k in SH};extraN={k:[] for k in SH};n0=t['info']['own'][0]
head_bind=np.linalg.inv(t['B'][head_j])
for tag,vv,ff,n_ in parts:
    uv=texel({'teeth':(172,164,146),'gums':(118,58,52),'bag':(50,20,18)}[tag]);nn=fnorm(vv,ff);print(tag,len(vv),len(ff))
    ADD['position'].append(vv);ADD['normal'].append(nn);ADD['uv'].append(np.tile(uv,(len(vv),1)));ADD['index'].append(ff+n0);n0+=len(vv)
    for k in SH:
        D=(SH[k][n_]/scale*k_)
        if tag!='bag' and k!='jawOpen':D=D*0
        extra[k].append(D);extraN[k].append(fnorm(vv+D,ff)-nn)
d_=t['d'];wr=lambda f,a,ty=np.float32:np.asarray(a).astype(ty).tofile(d_/f'{f}.bin')
AP=np.concatenate(ADD['position']);AN=np.concatenate(ADD['normal']);na=len(AP);toB=lambda D:D@head_bind[:3,:3].T
nrm=lambda v:v/np.maximum(np.linalg.norm(v,axis=1,keepdims=True),1e-12)
wr('add_position',toB(AP)+head_bind[:3,3]);wr('add_normal',nrm(toB(AN)));wr('add_uv',np.concatenate(ADD['uv']));wr('add_index',np.concatenate(ADD['index']),np.uint32)
wr('add_weights',np.tile([1,0,0,0],(na,1)));wr('add_joints',np.tile([head_j,0,0,0],(na,1)))
Mi=np.linalg.inv(t['M'])
# shade with the file's own normals, turned by how much the surface under them turns
n0_=fnorm(U,F)
names=list(SH)
for k in names:
    D=out[k];moved=np.linalg.norm(D,axis=1)>0;n1_=fnorm(U+D,F);dn=n1_-n0_;touched=np.zeros(len(U),bool);touched[F[moved[F].any(1)].ravel()]=True;dn[~touched]=0
    p=np.einsum('vij,vj->vi',Mi,D[inv]);q=np.einsum('vij,vj->vi',Mi,dn[inv]);size=np.linalg.norm(Mi[:,:,0],axis=1)[:,None];q/=size
    wr(f'shape_{k}_p',np.concatenate([p,toB(np.concatenate(extra[k]))]));wr(f'shape_{k}_n',np.concatenate([q,toB(np.concatenate(extraN[k]))/np.linalg.norm(head_bind[:3,0])]))
json.dump(dict(shapes=names,own=t['info']['own']),open(d_/'face.json','w'))
tool('in',FILE,MESH,name)
sys.stdout.flush();os._exit(0)   # bpy can crash on the way out
