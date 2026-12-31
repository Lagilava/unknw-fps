"""The sleeves: a bent elbow (100 degrees), and the arm brought from the bind pose to the gun."""
from cloth import *
size=float(sys.argv[1]);o=dict(quality=6,spare=.05,stiff=40,pull=20,push=15,shear=5,g=.5,mass=.1);o.update(eval(sys.argv[2]));which=sys.argv[3].split(',');tag=sys.argv[4];G=Garment('Shirt',0)
sh=[];parts=[]
for s,g in(('Left',1),('Right',-1)):
    H=Garment.__new__(Garment);H.__dict__.update(G.__dict__);k=(G.Vb[G.Tb][:,:,0]*g).min(1)>.13;u,iv=np.unique(G.Tb[k],return_inverse=True);H.Vb=G.Vb[u];H.Wb=G.Wb[u];H.Tb=iv.reshape(-1,3)
    V,T=proxy(H,size,(1,2),H.Vb.min(0),H.Vb.max(0),blur=1.2*.011/size,relax=20);x=V[:,0]*g;lo,hi=x.min(),x.max();q=sheet(V,T,lambda c,n:(c[:,0]*g>lo+.02)&(c[:,0]*g<hi-.03)|(abs(n[:,0])<.5),H)
    el=REST[B[s+'ForeArm'],0,3];sho=REST[B[s+'Arm'],0,3];parts+=[limb(q,s+'Arm',sho+.02*g,el,0,.72),limb(q,s+'ForeArm',el,g*.545,0,.66)];sh.append(q)
s=Sheet();n=len(sh[0].V);s.V=np.r_[sh[0].V,sh[1].V];s.T=np.r_[sh[0].T,sh[1].T+n];s.W=np.r_[sh[0].W,sh[1].W];core=join(parts);print(len(s.V),flush=True)
x=abs(s.V[:,0]);pins=np.clip(np.maximum((.21-x)/.04,(x-.53)/.04),0,1);np.savez(WORK+'shirt_sheet.npz',V=s.V,T=s.T,W=s.W)
for n,f in dict(rest=None,elbow=E,arm=U,both=lambda t:{**E(t),**U(t)}).items():
    if n not in which: continue
    out,back,S=fold(s,f,pins,core,o);np.save(WORK+'s_%s%s.npy'%(n,tag),back);show=smooth(out,s.T,3)
    look([(dqs(S,core[2],core[0]),core[1]),(show,s.T)],WORK+'s_%s%s.jpg'%(n,tag),[(0,(.3,1.4,.1),.9),(180,(.3,1.4,.1),.9)],(700,700))
