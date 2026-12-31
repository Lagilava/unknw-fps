"""Brings the simulated folds back to the bind pose, onto a garment with four times the triangles, and writes
assets/models/player-folds.bin.gz, which src/modules/cloth_folds.ts reads."""
import struct,gzip
from cloth import *
GAIN=dict(Pants=1.,Shirt=1.,Vest=1.)
out={};blob=b''
def put(a,kind):
    global blob
    while len(blob)%4:blob+=b'\0'
    at=len(blob);blob+=a.tobytes();return [kind,at,int(a.size)]
def bake(name,sheet,rest,layers,loose):
    q=Garment(name,0);P,N,F,W=q.P0,q.N0,q.F0,q.W0;n=len(P)
    # Midpoints along the real edges, seams kept double; round between the old points (Phong), the same on both sides of a seam.
    e=np.sort(np.concatenate([F[:,[0,1]],F[:,[1,2]],F[:,[2,0]]]),1);pairs,inv=np.unique(e,axis=0,return_inverse=True);inv=inv.ravel()+n;m=len(F);a,b,c=inv[:m],inv[m:2*m],inv[2*m:]
    F2=np.concatenate([np.stack([F[:,0],a,c],1),np.stack([a,F[:,1],b],1),np.stack([c,b,F[:,2]],1),np.stack([a,b,c],1)])
    Nw=np.zeros_like(q.Vb);np.add.at(Nw,q.inv,N);Nw/=np.linalg.norm(Nw,axis=1,keepdims=True);Nw=Nw[q.inv]
    A,B_=P[pairs[:,0]],P[pairs[:,1]];mid=(A+B_)/2;pj=lambda x,o,nn:x-((x-o)*nn).sum(1,keepdims=True)*nn
    same=(Nw[pairs[:,0]]*Nw[pairs[:,1]]).sum(1,keepdims=True)>.5;lift=np.where(same,((pj(mid,A,Nw[pairs[:,0]])+pj(mid,B_,Nw[pairs[:,1]]))/2-mid)*.7,0)
    V=np.r_[P,mid+lift];w=np.r_[W,(W[pairs[:,0]]+W[pairs[:,1]])/2];s=np.load(WORK+sheet);sV,sT,sW=s['V'],s['T'],s['W']
    d,i=cKDTree(sV).query(V,4);k=1/(d+.002)**2;k/=k.sum(1,keepdims=True);near=np.clip(1-(d[:,:1]-.025)/.03,0,1);blend=lambda x:np.einsum('nk,nkj->nj',k,x[i]);mats=lambda S,W:np.einsum('nb,bij->nij',W,S[:,:3,:3])
    def shape(file,turns,soft):
        S=pose(turns(1)) if turns else pose({});back=np.load(WORK+file);Aw=np.einsum('nb,bij->nij',sW,S[:,:3,:]);posed=np.einsum('nij,nj->ni',Aw,np.c_[back,np.ones(len(back))])
        plain=lbs(S,sW,sV);off=smooth(posed-plain,sT,60) if soft>9 else smooth(posed,sT,soft)-plain;posed=plain+off
        end=smooth(np.repeat(rim(sT,len(sV))[:,None]*1.,3,1),sT,4)[:,:1]*4;off=off*(np.clip(1-end,0,1) if name!='Vest' else 1) # the open ends stay put; the vest's hem hangs free
        # The cloth also slides along the limb as a whole. Half of that is plenty: pockets and seams ride on it.
        pn=normals(plain,sT);low=smooth(off,sT,60);low-=(low*pn).sum(1,keepdims=True)*pn;off=blend(off-low*(.8 if name=='Vest' else .5));nn=blend(normals(posed,sT))
        M_=mats(S,w);back=np.linalg.inv(M_);r=np.einsum('nij,nj->ni',back,off);t=np.einsum('nij,nj->ni',back,nn);return r,t/np.linalg.norm(t,axis=1,keepdims=True)
    Nn=blend(normals(smooth(sV,sT,20),sT));Nn/=np.linalg.norm(Nn,axis=1,keepdims=True)
    Nv=np.r_[N,N[pairs[:,0]]+N[pairs[:,1]]];Nv/=np.linalg.norm(Nv,axis=1,keepdims=True).clip(1e-6)
    r0,n0=shape(rest,None,60);res=[]
    for f,t in layers:
        r1,n1=shape(f,t,SOFT);dl=(r1-r0)*GAIN[name];size=np.linalg.norm(dl,axis=1,keepdims=True);dl*=.07*np.tanh(size/.07)/np.maximum(size,1e-9);dl*=near
        # Measured against the smooth sheet, not the garment's own normal, or the turned-in hem comes apart. The shirt and
        # trousers lie right under the vest: it may stand off, hardly sink in; under it the shirt stays put.
        deep=dict(Vest=.002,Pants=.014,Shirt=.012)[name];o_=(dl*Nn).sum(1,keepdims=True);dl+=Nn*(np.where(o_<0,-deep*np.tanh(-o_/deep),o_)-o_)
        if name=='Vest':dl+=Nn*.0015*near
        if name=='Pants':dl*=np.clip((V[:,1:2]-.1)/.09,0,1) # the cuffs sit on the boots
        if name=='Shirt':dl*=np.clip((abs(V[:,:1])-.215)/.05,0,1)
        dn=(n1-n0)*NGAIN*near*np.clip((Nv*Nn).sum(1,keepdims=True)*1.5-.3,0,1);res+=[dl,dn];print(name,f,'moved mm',(size*1000).mean().round(1),(np.percentile(size,99)*1000).round(1),'normals',np.abs(dn).mean().round(3))
    i16=lambda x:np.clip(np.round(x*1e5),-32767,32767).astype(np.int16);i8=lambda x:np.clip(np.round(x/2*127),-127,127).astype(np.int8);pad=lambda x,c:np.c_[x,c]
    z=np.zeros(len(V));L=np.clip(loose(V),0,1)*1000
    out['Ch17_'+name]=dict(**{'from':n},lists=dict(pairs=put(pairs.astype(np.uint16),'u16'),index=put(F2.astype(np.uint16),'u16'),lift=put(i16(lift),'i16'),a=put(pad(i16(res[0]),L.astype(np.int16)),'i16'),b=put(pad(i16(res[2]),z.astype(np.int16)),'i16'),na=put(pad(i8(res[1]),z.astype(np.int8)),'i8'),nb=put(pad(i8(res[3]),z.astype(np.int8)),'i8')))
    return V,F2,w,res
SOFT=3;NGAIN=1.15
bell=lambda x,c,r:np.exp(-((x-c)/r)**2)
b1=bake('Pants','pants_sheet.npz','p_rest_f.npy',[('p_knee_f.npy',KNEE),('p_hip_f.npy',HIP)],lambda V:np.clip((V[:,1]-.12)/.08,0,1)*(.75*bell(V[:,1],.28,.13)+.45*bell(V[:,1],.68,.12))*np.clip(.5-V[:,2]*4,.35,1))
b2=bake('Shirt','shirt_sheet.npz','s_rest_f.npy',[('s_elbow_f.npy',E),('s_arm_f.npy',U)],lambda V:np.clip((.58-abs(V[:,0]))/.06,0,1)*np.clip((abs(V[:,0])-.2)/.1,0,1)*np.clip((1.44-V[:,1])/.06,0,1))
b3=bake('Vest','vest_sheet.npz','v_rest_f.npy',[('v_bend_f.npy',FW),('v_twist_f.npy',TW)],lambda V:np.clip((1.16-V[:,1])/.2,0,1)**1.3)
head=json.dumps(out).encode();head+=b' '*((-len(head))%4)
open(ROOT+'/assets/models/player-folds.bin.gz','wb').write(gzip.compress(struct.pack('<I',len(head))+head+blob,9,mtime=0))
print(os.path.getsize(ROOT+'/assets/models/player-folds.bin.gz')/1e6,'MB')
def show(b,turns,name,views,wts=(1,1)):
    V,F2,w,res=b;S=pose(turns)
    P=V+res[0]*wts[0]+res[2]*wts[1];look([(lbs(S,w,V),F2),(lbs(S,w,P),F2)],WORK+name,views,(560,800))
show(b1,{**KNEE(.9),**HIP(.8)},'b_pants.jpg',[(90,(0,.65,.15),1.1),(150,(0,.65,.1),1.1)],(.9,.8))
show(b2,{**E(.8),**U(1)},'b_shirt.jpg',[(0,(.3,1.4,.1),.7),(180,(.3,1.4,.1),.7)],(.8,1))
show(b3,FW(1),'b_vest.jpg',[(20,(0,1.2,0),.8),(100,(0,1.2,0),.8)],(1,0))
