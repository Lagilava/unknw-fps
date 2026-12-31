"""The trousers: a bent knee (100 degrees) and a lifted thigh (80), over solid legs."""
from cloth import *
size=float(sys.argv[1]);o=dict(quality=5,spare=.03,stiff=3,pull=20,push=15,shear=5,g=.35);o.update(eval(sys.argv[2]));which=sys.argv[3].split(',');tag=sys.argv[4];G=Garment('Pants',0)
V,T=proxy(G,size,(0,2),G.Vb.min(0),G.Vb.max(0),blur=1.3*.011/size,relax=25)
top,bot=V[:,1].max(),V[:,1].min();s=sheet(V,T,lambda c,n:(c[:,1]<top-.02)&(c[:,1]>bot+.02)|(abs(n[:,1])<.5),G);print(len(s.V),len(s.T),s.V.min(0),s.V.max(0),flush=True)
y=s.V[:,1];pins=np.clip(np.maximum((y-.90)/.10,(.15-y)/.05),0,1)
KN=REST[B['LeftLeg'],1,3];HP=REST[B['LeftUpLeg'],1,3];print('knee',KN,'hip',HP)
parts=[]
for sd,sg in(('Left',1),('Right',-1)):
    f=(lambda sg:lambda v:v[:,0]*np.sign(REST[B[sd+'Leg'],0,3])>0.0)(sg)
    parts+=[limb(s,sd+'UpLeg',HP-.03,KN,1,.80,side=f),limb(s,sd+'Leg',KN,.12,1,.62,side=f)]
pv=smooth(s.V,s.T,6);pv=pv-normals(pv,s.T)*.010;k=(pv[s.T][:,:,1].min(1)>HP-.10);u,iv=np.unique(s.T[k],return_inverse=True);parts.append((pv[u],iv.reshape(-1,3),s.W[u]))
core=join(parts)
np.savez(WORK+'pants_sheet.npz',V=s.V,T=s.T,W=s.W)
j=lambda t:{**KNEE(t),**HIP(t)}
for n,f in dict(rest=None,knee=KNEE,hip=HIP,both=j).items():
    if n not in which: continue
    out,back,S=fold(s,f,pins,core,o);np.save(WORK+'p_%s%s.npy'%(n,tag),back)
    look([(dqs(S,core[2],core[0]),core[1]),(out,s.T)],WORK+'p_%s%s.jpg'%(n,tag),[(90,(0,.6,0 if n!='knee' else -.1),1.1),(150,(0,.6,0),1.1)],(560,800))
