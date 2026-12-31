"""Shared by the scripts that fold the player's clothes: the garments, their poses, an even sheet of cloth over them,
Blender's cloth simulation on it, and pictures. See build.py."""
import json,os,sys,time,numpy as np,bpy
ROOT=os.path.abspath(os.path.join(os.path.dirname(__file__),'../../..'));WORK=os.environ.get('FOLDS_DIR','/tmp/player-folds')+'/'
sys.path.insert(0,ROOT+'/src/scripts')
from cloth_folds import split
D=json.load(open(WORK+'player.json'));M=lambda a:np.array(a).reshape(-1,4,4).transpose(0,2,1)
BONES=[n.replace('mixamorig','').lstrip('1:_') for n in D['names']];PAR=D['parent'];B={n:i for i,n in enumerate(BONES)}
REST=np.tile(np.eye(4),(len(BONES),1,1))
for q in D['parts'].values():
    for n,m in zip(q['bones'],np.linalg.inv(M(q['inv']))): REST[D['names'].index(n)]=m
def axis(v,a):
    v=np.array(v,float);v/=np.linalg.norm(v);K=np.array([[0,-v[2],v[1]],[v[2],0,-v[0]],[-v[1],v[0],0]]);return np.eye(3)+np.sin(a)*K+(1-np.cos(a))*K@K
def pose(turns):
    """turns: bone -> world 3x3 turn at rest frame, about its joint. Gives skinning matrices, parents carry children."""
    out=np.tile(np.eye(4),(len(BONES),1,1))
    for i in range(len(BONES)):
        up=out[PAR[i]] if PAR[i]>=0 else np.eye(4);t=np.eye(4)
        if BONES[i] in turns: j=REST[i,:3,3];t[:3,:3]=turns[BONES[i]];t[:3,3]=j-t[:3,:3]@j
        out[i]=up@t
    return out
def quats(R):
    q=np.empty((len(R),4))
    for i,m in enumerate(R):
        t=np.trace(m);
        if t>-.9: w=np.sqrt(max(0,1+t))/2;q[i]=[w,(m[2,1]-m[1,2])/4/w,(m[0,2]-m[2,0])/4/w,(m[1,0]-m[0,1])/4/w]
        else:
            k=np.argmax(np.diag(m));a,b,c=k,(k+1)%3,(k+2)%3;s=np.sqrt(1+m[a,a]-m[b,b]-m[c,c])/2;v=np.zeros(4);v[1+a]=s;v[0]=(m[c,b]-m[b,c])/4/s;v[1+b]=(m[a,b]+m[b,a])/4/s;v[1+c]=(m[a,c]+m[c,a])/4/s;q[i]=v
    return q
def qmul(a,b): return np.stack([a[...,0]*b[...,0]-(a[...,1:]*b[...,1:]).sum(-1),*(a[...,:1]*b[...,1:]+b[...,:1]*a[...,1:]+np.cross(a[...,1:],b[...,1:])).T],-1)
def lbs(S,W,V): return np.einsum('nb,bij,nj->ni',W,S[:,:3,:],np.c_[V,np.ones(len(V))])
def dqs(S,W,V):
    q=quats(S[:,:3,:3]);q*=np.where((q*q[B['Hips']]).sum(1)<0,-1,1)[:,None];t=np.c_[np.zeros(len(S)),S[:,:3,3]];d=.5*qmul(t,q)
    Q=W@q;L=np.linalg.norm(Q,axis=1,keepdims=True);Q/=L;E=W@d/L;c=Q.copy();c[:,1:]*=-1;T=2*qmul(E,c)[:,1:]
    v=V+2*np.cross(Q[:,1:],np.cross(Q[:,1:],V)+Q[:,:1]*V);return v+T
class Garment:
    def __init__(s,name,rounds):
        q=D['parts']['Ch17_'+name];P=np.array(q['p']).reshape(-1,3);N=np.array(q['n']).reshape(-1,3);uv=np.array(q['uv']).reshape(-1,2);F=np.array(q['f']).reshape(-1,3)
        W=np.zeros((len(P),len(BONES)));si=np.array(q['si']).reshape(-1,4).astype(int);sw=np.array(q['sw']).reshape(-1,4);idx=[D['names'].index(n) for n in q['bones']]
        for k in range(4): np.add.at(W,(np.arange(len(P)),np.array(idx)[si[:,k]]),sw[:,k])
        s.W0=W/W.sum(1,keepdims=True)
        key=np.round(P*20000).astype(int);u,first,inv=np.unique(key,axis=0,return_index=True,return_inverse=True);inv=inv.ravel()
        s.P0,s.F0,s.uv0,s.inv=P,F,uv,inv;s.N0=N
        V=P[first];Wv=np.stack([np.bincount(inv,s.W0[:,b]) for b in range(len(BONES))],1);Wv/=Wv.sum(1,keepdims=True)
        T=inv[F];ok=(T[:,0]!=T[:,1])&(T[:,1]!=T[:,2])&(T[:,0]!=T[:,2]);T=T[ok];UV=uv[F[ok]]
        s.V,s.T,s.UV=split(np.c_[V,Wv],T,UV,rounds);s.W=s.V[:,3:];s.V=s.V[:,:3];s.W/=s.W.sum(1,keepdims=True)
        s.Vb,s.Tb,s.Wb=V,T,Wv
def smooth(V,T,n,k=.5,keep=None):
    e=np.unique(np.sort(np.concatenate([T[:,[0,1]],T[:,[1,2]],T[:,[2,0]]]),1),axis=0);c=np.bincount(e.ravel(),minlength=len(V))[:,None].clip(1);V=V.copy()
    for _ in range(n):
        s=np.zeros_like(V);np.add.at(s,e[:,0],V[e[:,1]]);np.add.at(s,e[:,1],V[e[:,0]]);d=(s/c-V)*k
        V+=d if keep is None else d*keep[:,None]
    return V
def normals(V,T):
    f=np.cross(V[T[:,1]]-V[T[:,0]],V[T[:,2]]-V[T[:,0]]);n=np.zeros_like(V)
    for k in range(3): np.add.at(n,T[:,k],f)
    return n/np.linalg.norm(n,axis=1,keepdims=True).clip(1e-12)
def rim(T,n):
    e=np.sort(np.concatenate([T[:,[0,1]],T[:,[1,2]],T[:,[2,0]]]),1);u,c=np.unique(e,axis=0,return_counts=True);m=np.zeros(n,bool);m[u[c==1].ravel()]=1;return m
def drape(cloth,T,keysC,solid,Ts,pinned,o):
    """keysC / solid: lists of positions over time (base mesh first)."""
    sc=bpy.data.scenes.new('d');vl=sc.view_layers[0];bend,settle=o.get('bend',40),o.get('settle',35);n=len(keysC)
    def mk(name,keys,F):
        me=bpy.data.meshes.new(name);me.from_pydata(keys[0].tolist(),[],F.tolist());me.update();ob=bpy.data.objects.new(name,me);sc.collection.objects.link(ob)
        for i,k in enumerate(keys):
            sk=ob.shape_key_add(name='k%d'%i,from_mix=False);sk.data.foreach_set('co',k.astype(np.float32).ravel())
        K=me.shape_keys;K.use_relative=False
        for sk in K.key_blocks: sk.interpolation='KEY_LINEAR'
        fr=[b.frame for b in K.key_blocks];K.eval_time=fr[0];K.keyframe_insert('eval_time',frame=8);K.eval_time=fr[-1];K.keyframe_insert('eval_time',frame=8+bend);return ob
    so=mk('solid',solid,Ts);so.modifiers.new('hit','COLLISION');so.collision.thickness_outer=o.get('gap',.003);so.collision.cloth_friction=o.get('rub',8);so.collision.use_culling=False
    ob=mk('cloth',keysC,T);h=ob.vertex_groups.new(name='hold')
    for i,p in enumerate(pinned):
        if p>.01:h.add([i],float(p),'REPLACE')
    md=ob.modifiers.new('cloth','CLOTH');s=md.settings;s.quality=o.get('quality',8);s.mass=o.get('mass',.12);s.air_damping=1.5
    s.tension_stiffness=o.get('pull',40);s.compression_stiffness=o.get('push',30);s.shear_stiffness=o.get('shear',12);s.bending_stiffness=o.get('stiff',.6);s.bending_damping=1
    s.tension_damping=s.compression_damping=s.shear_damping=8;s.shrink_min=-o.get('spare',.02);s.vertex_group_mass='hold';s.pin_stiffness=o.get('pin',2)
    s.rest_shape_key=ob.data.shape_keys.key_blocks[0]
    c=md.collision_settings;c.collision_quality=3;c.distance_min=o.get('gap',.003);c.use_self_collision=o.get('self',True);c.self_distance_min=.003;c.self_friction=4
    end=8+bend+settle;md.point_cache.frame_end=end;sc.frame_end=end;sc.gravity=(0,-9.8*o.get('g',1),0)
    with bpy.context.temp_override(scene=sc,view_layer=vl):
        tt=time.time()
        for f in range(1,end+1):
            sc.frame_set(f)
            if o.get('talk') and f%8==0: print(f,'%.1fs'%(time.time()-tt),flush=True)
    me=ob.evaluated_get(vl.depsgraph).data;co=np.empty(len(cloth)*3);me.vertices.foreach_get('co',co);bpy.data.scenes.remove(sc);return co.reshape(-1,3)
rad=np.radians
def look(objs,path,views,res=(700,900),dark=(.32,.36,.4)):
    """objs: list of (V,T). Side by side, plain grey light."""
    sc=bpy.data.scenes.new('v');sc.render.engine='CYCLES';sc.cycles.samples=12;sc.cycles.use_denoising=True;sc.cycles.max_bounces=2
    w=bpy.data.worlds.new('w');sc.world=w;w.use_nodes=True;w.node_tree.nodes['Background'].inputs[0].default_value=(.35,.4,.47,1)
    sun=bpy.data.objects.new('s',bpy.data.lights.new('s','SUN'));sun.data.energy=3.5;sun.data.angle=.05;sc.collection.objects.link(sun)
    mt=bpy.data.materials.new('m');mt.use_nodes=True;mt.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value=(.3,.33,.36,1);mt.node_tree.nodes['Principled BSDF'].inputs['Roughness'].default_value=.9
    from mathutils import Vector
    for i,(V,T) in enumerate(objs):
        me=bpy.data.meshes.new('o');me.from_pydata((V).tolist(),[],T.tolist());me.shade_smooth();me.materials.append(mt);ob=bpy.data.objects.new('o',me);sc.collection.objects.link(ob);ob['i']=i
    cam=bpy.data.objects.new('c',bpy.data.cameras.new('c'));sc.collection.objects.link(cam);sc.camera=cam;cam.data.type='ORTHO';sc.render.resolution_x,sc.render.resolution_y=res;sc.render.film_transparent=False
    import subprocess;fs=[]
    for vi,(yaw,at,size) in enumerate(views):
        for i in range(len(objs)):
            for ob in sc.collection.objects:
                if ob.type=='MESH': ob.hide_render=ob['i']!=i
            a=rad(yaw);d=Vector((np.sin(a),.12,np.cos(a)));cam.data.ortho_scale=size;cam.location=Vector(at)+d*4;sun.rotation_euler=Vector((np.sin(a+.9),1.1,np.cos(a+.9))).to_track_quat('Z','Y').to_euler();r=Vector((0,1,0)).cross(d).normalized();u=d.normalized().cross(r);from_=__import__('mathutils').Matrix((r,u,d.normalized())).transposed();cam.rotation_euler=from_.to_euler()
            f=WORK+'_%d_%d_%d.png'%(__import__('os').getpid(),vi,i);sc.render.filepath=f;bpy.ops.render.render(write_still=True,scene=sc.name);fs.append(f)
    bpy.data.scenes.remove(sc)
    from PIL import Image
    im=[Image.open(f).convert('RGB') for f in fs];w,h=im[0].size;n=len(objs);S=Image.new('RGB',(w*len(views)*n,h))
    for k,i in enumerate(im):S.paste(i,(k*w,0))
    S.save(path)
X=(1,0,0)
KNEE=lambda t:{s+'Leg':axis(X,rad(100)*t) for s in('Left','Right')}
HIP=lambda t:{s+'UpLeg':axis(X,-rad(80)*t) for s in('Left','Right')}
from scipy.spatial import cKDTree
from scipy.ndimage import gaussian_filter,label
def inside(V,T,P,dirs,need):
    from embreex import rtcore_scene as rs;from embreex.mesh_construction import TriangleMesh
    sc=rs.EmbreeScene();TriangleMesh(sc,V[T].astype(np.float32));hit=np.zeros(len(P))
    for d in dirs: hit+=sc.run(P.astype(np.float32),np.tile(np.float32(d),(len(P),1)))>=0
    return hit/len(dirs)
def nets(f):
    """Surface nets: one point in every cell the skin passes through, a quad across every grid edge that crosses it."""
    neg=f<0;sh=np.array(f.shape)-1;tot=np.zeros((*sh,3));cnt=np.zeros(sh)
    at=lambda i,j,k:f[i:i+sh[0],j:j+sh[1],k:k+sh[2]]
    for ax in range(3):
        o=[x for x in range(3) if x!=ax]
        for u in(0,1):
            for w in(0,1):
                c=[0,0,0];c[o[0]]=u;c[o[1]]=w;p=at(*c);c[ax]=1;q=at(*c);m=(p<0)!=(q<0);t=np.where(m,p/np.where(m,p-q,1),0)
                r=np.zeros((*sh,3));r[...,ax]=t;r[...,o[0]]=u;r[...,o[1]]=w;tot+=r*m[...,None];cnt+=m
    has=cnt>0;num=-np.ones(sh,int);num[has]=np.arange(has.sum());V=tot[has]/cnt[has][:,None]+np.argwhere(has);T=[]
    for ax in range(3):
        o=[(ax+1)%3,(ax+2)%3];g=np.moveaxis(neg,(ax,o[0],o[1]),(0,1,2));N=np.moveaxis(num,(ax,o[0],o[1]),(0,1,2))
        i,j,k=np.nonzero((g[:-1]!=g[1:])[:,1:-1,1:-1]);j+=1;k+=1;q=np.stack([N[i,j-1,k-1],N[i,j,k-1],N[i,j,k],N[i,j-1,k]],1);fl=~g[i,j,k];q=np.where(fl[:,None],q,q[:,::-1])
        alt=(i+j+k)%2==0;T+=[np.where(alt[:,None],q[:,[0,1,2]],q[:,[0,1,3]]),np.where(alt[:,None],q[:,[0,2,3]],q[:,[1,2,3]])]
    return V,np.concatenate(T)
def proxy(G,size,plane,lo,hi,need=.8,blur=.8,relax=8):
    """An even sheet with the garment's outer shape: fill it, then skin the solid. plane: the two axes the rays run in."""
    a=np.arange(24)/24*2*np.pi;dirs=np.zeros((24,3));dirs[:,plane[0]]=np.cos(a);dirs[:,plane[1]]=np.sin(a)
    lo=np.array(lo)-3*size;hi=np.array(hi)+3*size;ax=[np.arange(l,h,size) for l,h in zip(lo,hi)];P=np.stack(np.meshgrid(*ax,indexing='ij'),-1);sh=P.shape[:3]
    f=inside(G.Vb,G.Tb,P.reshape(-1,3),dirs,need).reshape(sh);occ=(f>=need).astype(float);l,n=label(occ);occ=(l==np.argmax(np.bincount(l.ravel())[1:])+1).astype(float)
    V,T=nets(gaussian_filter(np.pad(occ,1),blur)-.5);V=(V-1)*size+lo
    V=smooth(V,T,relax,.5)
    # Back onto the garment where the smoothing pulled it in.
    n_=normals(V,T);c=V[T].mean(1);fn=np.cross(V[T[:,1]]-V[T[:,0]],V[T[:,2]]-V[T[:,0]])
    if (fn*n_[T[:,0]]).sum()<0 or np.einsum('ij,ij->',fn,c)<0:T=T[:,::-1]
    return V,T
def weights(V,G,k=12):
    d,i=cKDTree(G.Vb).query(V,k);w=1/(d+.004)**2;w/=w.sum(1,keepdims=True);return np.einsum('nk,nkb->nb',w,G.Wb[i])
class Sheet: pass
def sheet(V,T,keep,G):
    t=T[keep(V[T].mean(1),normals(V,T)[T].mean(1))];u,inv=np.unique(t,return_inverse=True);s=Sheet();s.V=V[u];s.T=inv.reshape(-1,3);s.W=weights(s.V,G);s.N=normals(s.V,s.T)
    W=s.W
    for _ in range(3):W=smooth(W,s.T,1)
    s.W=W/W.sum(1,keepdims=True);return s
def limb(s,bone,start,end,axis,frac,floor=.03,rows=22,around=28,side=None):
    """A rigid piece of leg or arm inside the cloth: rings along `axis` from start to end, round at both ends, `frac` of the garment's own width."""
    o=[a for a in range(3) if a!=axis];V=s.V if side is None else s.V[side(s.V)];h=.03
    def ring(x):
        q=V[abs(V[:,axis]-x)<h][:,o];c=(q.min(0)+q.max(0))/2;return c,max(floor,np.median(np.linalg.norm(q-c,axis=1))*frac)
    sg=np.sign(end-start);xs=np.linspace(start,end,rows);R=[ring(x) for x in xs];C=np.array([r[0] for r in R]);r=np.array([r[1] for r in R])
    for _ in range(6):C[1:-1]=(C[:-2]+C[2:]+2*C[1:-1])/4;r[1:-1]=(r[:-2]+r[2:]+2*r[1:-1])/4
    a=np.linspace(0,np.pi/2,7)[1:-1];X=np.r_[start-sg*r[0]*np.sin(a[::-1]),xs,end+sg*r[-1]*np.sin(a)];C=np.r_[np.repeat(C[:1],5,0),C,np.repeat(C[-1:],5,0)];r=np.r_[r[0]*np.cos(a[::-1]),r,r[-1]*np.cos(a)]
    t=np.arange(around)/around*2*np.pi;P=np.zeros((len(X),around,3));P[...,axis]=X[:,None];P[...,o[0]]=C[:,None,0]+r[:,None]*np.cos(t);P[...,o[1]]=C[:,None,1]+r[:,None]*np.sin(t)
    n=len(X);i=np.arange(n-1)[:,None]*around;j=np.arange(around);k=(j+1)%around;T=np.concatenate([np.stack([i+j,i+k,i+around+j],-1).reshape(-1,3),np.stack([i+k,i+around+k,i+around+j],-1).reshape(-1,3)])
    P=P.reshape(-1,3);fn=np.cross(P[T[:,1]]-P[T[:,0]],P[T[:,2]]-P[T[:,0]]);
    if np.einsum('ij,ij->',fn,P[T].mean(1)-P.mean(0))<0:T=T[:,::-1]
    W=np.zeros((len(P),len(BONES)));W[:,B[bone]]=1;return P,T,W
def join(parts):
    V=[];T=[];W=[];n=0
    for v,t,w in parts:V.append(v);T.append(t+n);W.append(w);n+=len(v)
    return np.concatenate(V),np.concatenate(T),np.concatenate(W)
def fold(s,turns,pins,core,o,steps=12):
    S=[pose({})]*2 if turns is None else [pose(turns(t)) for t in np.linspace(0,1,steps)];cV,cT,cW=core
    t0=time.time();out=drape(s.V,s.T,[dqs(q,s.W,s.V) for q in S],[dqs(q,cW,cV) for q in S],cT,pins,o)
    A=np.einsum('nb,bij->nij',s.W,S[-1][:,:3,:]);back=np.einsum('nij,nj->ni',np.linalg.inv(A[:,:,:3]),out-A[:,:,3]);print('sim %.0fs'%(time.time()-t0),len(s.V),flush=True)
    return out,back,S[-1]
# How far each joint is bent in the shapes that are simulated. Arms follow how the player really holds the gun.
from scipy.spatial.transform import Rotation as R_
P_=M(np.array(D['poses']['stand'][0]));rot=lambda b:P_[B[b],:3,:3]@REST[B[b],:3,:3].T
def scaled(R,deg=None):
    v=R_.from_matrix(R).as_rotvec();a=np.linalg.norm(v);return v if deg is None else v/a*rad(deg)
up={s:scaled(rot('Spine2').T@rot(s+'Arm')) for s in('Left','Right')};fo={s:scaled(rot(s+'Arm').T@rot(s+'ForeArm'),100) for s in('Left','Right')}
E=lambda t:{s+'ForeArm':R_.from_rotvec(fo[s]*t).as_matrix() for s in fo}
U=lambda t:{s+'Arm':R_.from_rotvec(up[s]*t).as_matrix() for s in up}
SP=('Spine','Spine1','Spine2')
FW=lambda t:{b:axis(X,rad(a)*t) for b,a in zip(SP,(16,16,13))}
TW=lambda t:{b:axis((0,1,0),rad(a)*t) for b,a in zip(SP,(14,14,12))}
