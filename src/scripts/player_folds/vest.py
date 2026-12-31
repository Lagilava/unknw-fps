"""The vest: the back bent forward 45 degrees, and the waist turned 40."""
from cloth import *
size=float(sys.argv[1]);o=dict(quality=6,spare=.05,stiff=60,pull=20,push=15,shear=5,g=.5,mass=.12);o.update(eval(sys.argv[2]));which=sys.argv[3].split(',');tag=sys.argv[4];G=Garment('Vest',0)
V,T=proxy(G,size,(0,2),G.Vb.min(0),G.Vb.max(0),need=.75,blur=1.3*.011/size,relax=40);y=V[:,1];lo,hi=y.min(),y.max()
s=sheet(V,T,lambda c,n:(c[:,1]>lo+.02)&(c[:,1]<hi-.03)|(abs(n[:,1])<.5)&(c[:,1]<hi-.03),G);y=s.V[:,1];print(len(s.V),flush=True)
cv=smooth(s.V,s.T,30);cv=cv-normals(cv,s.T)*np.interp(y,[.95,1.1,1.3,1.4],[.014,.022,.012,.008])[:,None];core=(cv,s.T,s.W)
pins=np.clip((y-1.33)/.08,0,1);np.savez(WORK+'vest_sheet.npz',V=s.V,T=s.T,W=s.W)
for n,f in dict(rest=None,bend=FW,twist=TW).items():
    if n not in which: continue
    out,back,S=fold(s,f,pins,core,o);np.save(WORK+'v_%s%s.npy'%(n,tag),back);show=smooth(out,s.T,3)
    look([(lbs(S,G.Wb,G.Vb),G.Tb),(show,s.T)],WORK+'v_%s%s.jpg'%(n,tag),[(20,(0,1.2,0),.8),(100,(0,1.2,0),.8)],(600,700))
