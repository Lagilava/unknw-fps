"""What enemies sound like: bullets landing on them, the three drones' voices and the five zombies'.

  python3 src/scripts/audio/build-foes.py <src> <out> [group ...]      (needs numpy, scipy, pedalboard, pyworld, ffmpeg)

Every sound is finished twice, with the place already in it: <name>_in_<take>.ogg for the building and <name>_out_<take>.ogg
for the street. Nothing is added in the game (room: 0). Copy <out>/*.ogg into assets/audio/bank.

<src>/voices/NNNN.wav  people performing zombies and pain: NCSOFT's Designed Vocalizations Dataset, by its row number
<src>/clips/ID.wav     machinery, metal, glass, bones: FSD50K, by its Freesound number
Both are listed in assets/audio/CREDITS.md. A copy is kept in the project's files (audio/enemy-sounds).

The zombies are people, never animals: one performer each, little processing. The drones are machines: no voice, no choir.
A blow's file starts when the blow starts, and its efforts land on the seconds in assets/zombies/motion.json.gz.
"""
import gzip, json, os, sys
from concurrent.futures import ProcessPoolExecutor
from functools import lru_cache
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
from audiolib import *
import audiolib
from scipy.ndimage import uniform_filter1d
from scipy.signal import istft, stft
ROOT=Path(__file__).resolve().parents[3]; SRC=Path(sys.argv[1]); OUT=Path(sys.argv[2]); NC=f'{SRC}/voices/'; FS=f'{SRC}/clips/'
HITS={k:m['hits'] for k,m in json.load(gzip.open(ROOT/'assets/zombies/motion.json.gz'))['moves'].items() if m.get('hits')}
_room=audiolib.room
@lru_cache(None)
def room(k):
  f=OUT/f'ir_{k}.npy'
  if not f.exists(): np.save(f,_room(k))
  return np.load(f)
rng=np.random.default_rng(5)
G={}
def g(f): G[f.__name__]=f; return f
@lru_cache(None)
def clean(p,low=70):
  x=hp(load(p),low,4); n=2048; f,t,z=stft(x,SR,nperseg=n,noverlap=n*3//4,axis=0); m=abs(z)
  k=np.clip(1-2*np.percentile(m,10,axis=2,keepdims=True)/np.maximum(m,1e-9),.08,1); k=uniform_filter1d(k,3,axis=2)
  return np.stack([istft((z*k)[:,c],SR,nperseg=n,noverlap=n*3//4)[1][:len(x)] for c in range(2)],1).astype(np.float32)
def v(n,a=0,b=None,fi=.006,fo=.05): return level(fade(mono(clean(f'{NC}{n:04d}.wav')[int(a*SR):None if b is None else int(b*SR)]),fi,fo),-14)
def m(n,a=0,b=None,fi=.001,fo=.05,low=35): return level(fade(mono(clean(f'{FS}{n}.wav',low)[int(a*SR):None if b is None else int(b*SR)]),fi,fo),-14)
def at(n,t,L,low=35):
  """A cut that starts on the transient near `t`."""
  x=mono(clean(f'{FS}{n}.wav',low))[int(max(0,t-.05)*SR):int((t+L+.1)*SR)]; e=abs(x).max(1); w=e[:int(.12*SR)]; i=np.flatnonzero(w>w.max()*.25)[0]
  return level(fade(x[max(0,i-48):][:int(L*SR)],.0005,min(.1,L*.4)),-14)
# How much of the place each kind of sound carries: a voice wakes a room more than a hit does.
WET={'voice':(-15,-20,1.1),'hit':(-19,-24,.55),'big':(-12,-16,1.6)}
def out(name,x,target=-15,kind='voice',squash=8,window=.1):
  x=level(fade(x,.0008,.03),target,window=window,squash=squash); h,s,tail=WET[kind]
  for suffix,r,w in(('in','hall',h),('out','street',s)):
    y=convolve(x,room(r),w,0); n=min(len(y),len(x)+int(tail*SR)); y=fade(mono(y[:n]),0,tail*.8)
    if suffix=='in': y=fx(y,pb.LowShelfFilter(260,1.5))
    else: y=hp(y,70)
    e=abs(y).max(1); e=np.flatnonzero(e>e.max()*.0016); y=fade(y[:e[-1]+1],0,.08)
    base,_,take=name.rpartition('_'); save(OUT/f'{base}_{suffix}_{take}.ogg',level(y,target,window=window,squash=squash),1,6)
def place(L,*items):
  """Things at their seconds on a silent take."""
  return mix((silence(L),0,0),*[(x,gain,max(0,t)) for x,gain,t in items])[:int(L*SR)]
def peak(x):
  e=uniform_filter1d((x**2).sum(1),int(.02*SR)); return e.argmax()/SR
def onto(x,t): return t-peak(x)

# --- One young person, out of breath -------------------------------------------------
def rough(x,rate,depth):
  """The rattle that makes a scream alarming: the folds beating against each other, never quite even."""
  t=np.arange(len(x))/SR; j=np.interp(t,np.arange(0,t[-1]+.1,.04),rng.normal(1,.16,int((t[-1]+.1)/.04)+1)[:len(np.arange(0,t[-1]+.1,.04))])
  p=2*np.pi*np.cumsum(rate*j)/SR
  return (x*(1-depth*(.5+.5*np.sin(p)))[:,None]).astype(np.float32)
def throat(x,semis=0,rasp=.45,rate=74,dirt=7,body=-13):
  y=pitch(x,semis) if semis else x
  y=mix((rough(y,rate,rasp),0),(lp(hp(shift(y,-12),90),650),body))
  return fx(level(y,-14),pb.HighpassFilter(150),pb.PeakFilter(520,1.5,.9),pb.PeakFilter(2900,3.5,.8),pb.Distortion(dirt),pb.PeakFilter(7500,2,.7),pb.LowpassFilter(13500),pb.Compressor(-18,2.4,4,70))
def breath(n,a=0,b=None,semis=0,wet=0):
  y=pitch(v(n,a,b,.02,.06),semis); y=fx(y,pb.HighpassFilter(320),pb.PeakFilter(1500,3,.8),pb.PeakFilter(3400,3,1))
  return level(y,-14)
@g
def sprinter():
  """One performer throughout (freesound 520261 to 520286, CC0), and one runner's breathing under them (n0157)."""
  T=lambda n,a=0,b=None,s=-1,r=.35,d=6: throat(v(n,a,b,.005,.05),s,rasp=r,dirt=d)
  B=[(157,.05,.38),(157,.86,1.2),(157,1.66,2.0),(157,2.48,2.78),(157,3.34,3.78)]
  half=.383/1.12
  def ex(i,s=1.5): return breath(*B[i%5],semis=s)
  def inh(i,s=3): x=reverse(breath(*B[(i+2)%5],semis=s)); return fade(hp(x,900),.05,.03)
  # Running: in, out, in, out with the strides; the voice drags through every way out and never lets go of it.
  drag=[(660,.05,.85),(218,.1,.72),(396,.3,1.25),(218,1.7,2.0),(142,.85,1.55)]
  for i in range(5):
    it=[]; bed=T(*drag[i],s=-1,r=.6,d=8); bed=np.tile(bed,(7,1))
    for k in range(4):
      t=k*half; it.append((ex(i+k,1.5+.4*(k%2))[:int(half*1.05*SR)],-2,t+.02) if k%2 else (inh(i+k)[:int(half*SR)],-8,t+.02))
    n=int(1.45*SR); u=np.arange(n)/SR; swell=(.25+.75*np.clip(np.sin(np.pi*(u/half-1)),0,1))[:,None].astype(np.float32)
    it.append((fade(bed[:n]*swell,.05,.25),0,.03)); out(f'sprinter_chase_{i+1}',place(1.75,*it),-17,window=.3)
  for i,(n,a,b,s) in enumerate(((396,.3,1.65,0),(175,0,.95,0),(726,0,1.25,0),(506,.05,1.4,0))):
    pre=[] if n==396 else [(inh(i,2),-7,0),(T(660,.1,.5,-1,.6),-9,.02)]
    out(f'sprinter_scream_{i+1}',place(1.9,*pre,(T(n,a,b,s,.3,6),0,0 if n==396 else .3)),-11,window=.2)
  def eff(t,n,a=0,b=None,s=0,gain=0): x=T(n,a,b,s,.35,7); return (x,gain,onto(x,t))
  def draw(t,i=0): x=inh(i,3)[:int(.26*SR)]; return (x,-10,t-.26)
  out('sprinter_rake_1',place(1.3,eff(.62,817,s=0),(ex(1,0),-12,.95)),-12)
  out('sprinter_rake_2',place(1.3,draw(.42,1),eff(.62,175,0,.55,1),(ex(2,0),-12,1.0)),-12)
  out('sprinter_backhand_1',place(1.2,draw(.4),eff(.54,885,.0,.32,1),(T(660,.4,.95),-8,.72)),-12)
  out('sprinter_backhand_2',place(1.2,draw(.36,2),eff(.54,272,s=1),(T(218,.1,.6),-9,.75)),-12)
  L=HITS['latch']
  out('sprinter_latch_1',place(2.3,draw(.34),eff(.44,272,0,.3,0,-4),eff(L[0],885,0,.32,0,-1),(T(660,.3,.9,-1,.6),-6,.86),eff(L[1],885,.36,.9,1),(ex(3,0),-11,1.9)),-12)
  out('sprinter_latch_2',place(2.3,draw(.34,1),eff(.44,62,0,.3,0,-4),eff(L[0],817,.3,None,1,-1),(T(142,.85,1.3,-1,.6),-6,.86),eff(L[1],816,0,.8,0),(ex(4,0),-11,1.95)),-12)
  # Nobody there: the push runs on into nothing and the breath falls out of it. It starts as the claw goes past.
  for i,(n,a,b) in enumerate(((816,.1,.6),(175,0,.45),(142,.85,1.4))):
    out(f'sprinter_miss_{i+1}',place(1.4,(pitch(fade(T(n,a,b,-1,.4,4),.02,.25),-1.5),-5,0),(T(218,.1,.7,-2,.4,4),-3,.3),(ex(4-i,-1),-4,.62)),-14)
  F=HITS['frenzy']
  for j,ks in enumerate(([(62,),(272,),(885,0,.26),(126,),(175,0,.75)],[(126,),(817,.35,None),(62,),(885,.36,.62),(506,.1,.85)])):
    it=[draw(.24,j)]
    for q,(t,k) in enumerate(zip(F,ks)): x=T(*k,**{'s':.3*q,'r':.35,'d':7}); x=x if q==4 else fade(x[:int(.24*SR)],.003,.07); it.append((x,-1.5 if q<4 else 0,onto(x,t)))
    bed=np.tile(T((218,660)[j],(.1,.05)[j],(.7,.85)[j],-2,.6,9),(4,1))[:int(1.15*SR)]; it.append((fade(bed,.12,.2),-6,.22))
    out(f'sprinter_frenzy_{j+1}',place(2.6,*it,(inh(j,1),-4,1.72),(ex(j,0),-5,2.02)),-12)
  for i,(n,a,b) in enumerate(((108,.1,1.15),(175,0,.95))): out(f'sprinter_leap_{i+1}',place(2.75,(inh(i,2),-6,.14),(T(n,a,b,1,.3,6),0,.42),(T(660,.2,.8,-1,.6,8),-6,1.32),*[eff(t,*k) for t,k in zip(HITS['pounce'][1:],((885,0,.32,0,-2),(817,.3,None,1,-1)))]),-11,window=.2)
  for i,(n,a,b,s) in enumerate(((126,0,None,0),(62,0,None,1),(272,0,.36,2),(885,.36,.7,1))): out(f'sprinter_hurt_{i+1}',place(.65,(T(n,a,b,s,.3,5),0,0),(ex(i,2),-12,.22)),-15)
  for i,(n,a,b,s) in enumerate(((142,.05,.8,-1),(272,0,None,-2),(816,0,.7,-1))): out(f'sprinter_hurtHeavy_{i+1}',place(1.25,(ex(i,-3),-1,0),(T(n,a,b,s,.5,8),0,.06),(T(218,2.55,3.1,-1,.5),-7,.72)),-13)
  for i,(n,a,b,s) in enumerate(((142,.05,1.2,-2),(108,.15,.85,-3),(536,.2,1.3,-3))):
    out(f'sprinter_death_{i+1}',place(3.1,(T(n,a,b,s,.5,7),0,0),(T(218,(1.3,.4,1.7)[i],3.3,-2-i*.5,.55,6),-2,(1.0,.65,1.0)[i])),-13)
  for i,(n,a,b,s) in enumerate(((218,.08,1.6,-1),(660,0,.95,-2),(218,1.6,3.3,-1),(537,.1,1.25,-3))): out(f'sprinter_idle_{i+1}',place(2.3,(inh(i,1),-9,0),(T(n,a,b,s,.55,6),0,.22),(ex(i,-1),-9,.3+(b-a)*1.1)),-17,window=.3)
  for i,(n,a,b,c) in enumerate(((537,.1,1.25,175),(660,0,.95,506))): out(f'sprinter_rise_{i+1}',place(2.3,(T(n,a,b,-3,.55,6),-3,0),(inh(i,1),-6,1.0),(T(c,.05,.8,0,.35,6),0,1.32)),-14,window=.3)
  out('sprinter_sniff_1',place(1.3,*[(inh(q,2+q)[:int(.2*SR)],-2*(q==1),t) for q,t in enumerate((0,.24,.62))]),-19)
  for i,(n,a,b,m_) in enumerate(((726,0,1.25,272),(396,.3,1.65,885))): out(f'sprinter_burn_{i+1}',place(2.1,(T(n,a,b,1,.35,7),0,0),(T(m_,0,.4,2,.4,7),-3,1.4)),-12.5,window=.2)

# --- Flesh and plate -------------------------------------------------------------------
def shape(x,T,hold=0.0):
  n=len(x); t=np.arange(n)/SR; return (x*np.exp(-np.maximum(0,t-hold)/T)[:,None]).astype(np.float32)
@g
def flesh():
  meat=[(101733,.29),(101733,1.42),(101733,1.8),(101733,2.77),(101733,3.41)]; wet=[(360796,2.27),(360796,4.11),(234237,.8),(159663,.13),(360796,.67)]
  bone=[(403645,.05),(403644,.09),(403642,.05),(145362,.08),(264480,1.64)]
  cloth=[load(f'{ROOT}/assets/audio/bank/cloth{s}.ogg',0,.14) for s in ('','_1','_2') if os.path.exists(f'{ROOT}/assets/audio/bank/cloth{s}.ogg')]
  for i in range(5):
    thud=shape(pitch(at(*meat[i],.3),-1-i%3),.055); slap=lp(shape(at(*wet[i],.22),.05),7000)
    rag=level(shape(mono(cloth[i%len(cloth)]),.03),-14) if cloth else silence(.05)
    body=sweep(190-8*i,82,.16,.05)
    small=mix((fx(thud,pb.PeakFilter(420,3,.8)),-1),(slap,1,.003),(rag,-6),(level(body,-14),-15))
    out(f'struck_zombie_{i+1}',lp(small,6500),-14,'hit')
    big=mix((fx(pitch(thud,-3),pb.PeakFilter(260,3,.7)),-1),(pitch(slap,-3),2,.005),(level(sweep(170,64,.2,.05),-14),-13),(hp(at(*bone[i],.25),500),-9,.012),(pitch(at(*wet[(i+2)%5],.35),-4),-6,.045))
    out(f'struck_zombieHeavy_{i+1}',lp(big,7500),-11.5,'hit')
    torn=mix((small,0),(hp(at(*bone[(i+1)%5],.25),700),-5,.006),(slap,-3,.03)); out(f'struck_zombieTorn_{i+1}',torn,-13.5,'hit')
  for i in range(4):
    x=mix((lp(shape(at(*bone[i],.18),.03),9000),-3),(shape(pitch(at(*bone[(i+1)%5],.2),-5),.05),0,.003),(shape(pitch(at(159663,.13,.35),-2-i),.09),-3,.035),(level(sweep(260,110,.14,.04),-14),-16))
    out(f'struck_zombieHead_{i+1}',x,-12,'hit')
@g
def plate():
  slab=[(386108,0),(386113,0),(386129,0),(386109,0),(386130,0)]; door=[(48980,.05),(406197,.31),(414848,.04),(48980,.51),(369924,.07)]
  def big_plate(i,semis,ring): return shape(pitch(at(*slab[i%5],.8,60),semis),ring)
  for i in range(5):
    s=-13-i%3
    rifle=mix((big_plate(i,s,.06),3),(shape(pitch(at(*door[i],.35),2),.05),-2),(lp(shape(at(386196,.18,.2),.012),6500),-10),(level(sweep(230,110,.15,.05),-14),-17),(shape(at(*slab[(i+1)%5],.3,60)[:],.02),-8))
    out(f'struck_warden_{i+1}',lp(rifle,7000),-14,'hit')
    heavy=mix((big_plate(i+1,s-4,.12),-1),(shape(pitch(at(*door[i],.6),-3),.11),0),(level(sweep(150,58,.3,.07),-14),-15),(shape(pitch(at(*slab[i%5],.6,60),-9),.07),0),(shape(at(386196,.18,.2),.014),-8))
    out(f'struck_wardenHeavy_{i+1}',lp(heavy,7500),-11.5,'hit')
    loose=[(386214,0),(386215,0),(386218,0),(400784,.57),(400784,1.89)][i]; zap=[(396240,.31),(396240,.95),(396240,1.57),(396240,2.0),(396240,2.53)][i]
    sag=mix((rifle,0),(shape(pitch(at(*loose,.45),-5),.13),-5,.02),(lp(shape(at(*zap,.35),.09),8500),-7,.05))
    out(f'struck_wardenTorn_{i+1}',sag,-13.5,'hit')
  for i in range(4):
    bell=pitch(at((386102,386105,386103,386106)[i],0,.8,60),-9-i); L=.17
    bell=bell[:int(.34*SR)]*env(.34,(0,1),(L,.55),(L+.025,.04),(.34,0))[:int(.34*SR)]
    out(f'struck_wardenHead_{i+1}',mix((bell,0),(pitch(bell,-10),-1),(shape(at(386196,.18,.15),.01),-7),(level(sweep(300,180,.1,.03),-14),-8)),-12,'hit')
  for i in range(2):
    give=mix((shape(pitch(at(369924,.07,1.2),-4-i),.3),0),(pitch(m(429130,2.9+.4*i,3.6+.4*i),-7),-5,.05),(shape(pitch(at(386215,0,.8),-6),.3),-4,.22),(level(sweep(120,40,.7,.18),-14),-8))
    out(f'warden_break_{i+1}',give,-10.5,'big',window=.2)

@g
def vest():
  """A clone: a person in a work vest, a hard hat, and pockets full of kit."""
  blow=[(209392,.33),(209490,.33),(209627,.33),(210897,.33),(209393,.26)]; rag=[(208689,3.12),(208689,3.34),(208689,11.34),(208689,11.67),(208689,12.58)]
  tap=[(217389,.12),(217390,.18),(217393,.07),(175415,.28)]; kit=[(336574,.31),(336574,.59),(336578,.05),(336578,.3),(336574,.13)]
  for i in range(5):
    body=shape(pitch(at(*blow[i],.3),-2-i%2),.05); cloth=shape(pitch(at(*rag[i],.2),-3),.04); push=level(sweep(170-6*i,80,.16,.045),-14)
    small=mix((fx(body,pb.PeakFilter(380,4,.8)),0),(cloth,-3,.002),(push,-14)); out(f'struck_clone_{i+1}',lp(small,4800),-14,'hit')
    big=mix((fx(pitch(body,-3),pb.PeakFilter(230,3,.7)),0),(shape(pitch(at(332668,.04,.4),3),.09),-4),(pitch(cloth,-3),-3,.004),(shape(pitch(at(*blow[(i+2)%5],.3),-6),.09),-5,.03))
    out(f'struck_cloneHeavy_{i+1}',lp(big,5500),-11.5,'hit')
    out(f'struck_cloneTorn_{i+1}',mix((small,0),(shape(pitch(at(*kit[i],.35),-9),.09),-9,.05),(shape(pitch(at(*kit[(i+2)%5],.3),-12),.08),-11,.13)),-13.5,'hit')
  for i in range(4):
    shell_=shape(pitch(at(*tap[i],.3),(-1,-3,2,-5)[i]),.045); out(f'struck_cloneHead_{i+1}',mix((shell_,0),(shape(pitch(at(*tap[(i+1)%4],.25),-8),.05),-3,.004),(shape(pitch(at(*blow[i],.25),-1),.04),-5,.006)),-12,'hit')
@g
def shard():
  """The Seraph: a thin hard shell. A tight high crack, glass and steel splitting, air getting out."""
  tick_=[(127543,.06),(162865,2.0),(257350,.09),(162865,3.74),(257350,1.18)]; steel=[326782,326795,326800,326838,326841]; split=[(203368,.01),(203372,.01),(203375,.01),(203377,.01),(203373,.27)]
  for i in range(5):
    crack=mix((shape(pitch(at(*tick_[i],.25),-7-i%3),.028),0),(shape(pitch(at(369910,.03,.2),-9+i%3),.022),0),(shape(pitch(at(steel[i],.0,.4),-10),.03),-5),(level(sweep(420,210,.1,.03),-14),-13))
    out(f'struck_seraph_{i+1}',lp(crack,10500),-14,'hit')
    big=mix((pitch(crack,-4),0),(shape(pitch(at(*split[i],.5),-7),.08),-2,.004),(shape(pitch(at(steel[(i+2)%5],0,.6),-12),.09),-3,.002),(level(sweep(260,95,.2,.05),-14),-12))
    out(f'struck_seraphHeavy_{i+1}',lp(big,10500),-11.5,'hit')
    n=int(.34*SR); w=pitch(m(186933,.03+.12*i,1.2,.001,.05),-6)[:n]; w=w*np.linspace(1,0,len(w))[:,None].astype(np.float32)**1.6
    out(f'struck_seraphTorn_{i+1}',mix((crack,0),(shape(pitch(at(*split[(i+1)%5],.4),-3),.07),-5,.012),(w,-13,.04)),-13.5,'hit')
  for i in range(4): out(f'struck_seraphHead_{i+1}',mix((shape(pitch(at(*split[i],.5),-5),.06),0),(shape(pitch(at(steel[i],0,.6),-5-i),.1),-2),(shape(pitch(at(*tick_[i],.2),-3),.02),-2)),-12,'hit')
  for i in range(2):
    x=mix((shape(pitch(at(*((141563,.2),(171994,.24))[i],1.2),-5),.3),0),(shape(pitch(at(*((154466,1.03),(172000,.6))[i],1.4),-3),.4),-2,.05),(shape(pitch(at(steel[i],0,.9),-14),.2),-2),(level(sweep(200,60,.4,.1),-14),-11))
    x=x[:int(.95*SR)]*env(.95,(0,1),(.86,.8),(.9,0),(.95,0))[:min(len(x),int(.95*SR))]; out(f'seraph_break_{i+1}',x,-11,'big',window=.2)
def buzz(L,hz=112,semis=0.,k=0):
  """Mains current with something wrong in it."""
  x=m(*((253580,1.0,6.0),(253580,2.2,6.4))[k%2],.01,.05); x=pitch(x,12*np.log2(hz/221)+semis); x=np.tile(x,(int(L*SR)//len(x)+1,1))[:int(L*SR)]
  t=np.arange(len(x))/SR; return level(fx(x*(.72+.28*np.sign(np.sin(2*np.pi*50*t)))[:,None].astype(np.float32),pb.Distortion(12),pb.LowpassFilter(6500)),-14)
@g
def crock():
  """The Cherub: hollow ceramic, a dull knock, and the current inside it that every hit upsets."""
  pot=[(33932,.0),(33934,.0),(202015,.17),(33931,.0),(202016,.27)]; clay=[(353793,.08),(202016,.27),(369910,.03),(202015,.17),(353793,.08)]; zap=[(396240,.31),(396240,.95),(396240,1.57),(396240,2.0),(396240,2.53)]
  knock=lambda i,s=0,T=.055: mix((shape(pitch(at(*pot[i],.4),s-(0,2,9,1,12)[i]),T),0),(shape(pitch(at(*clay[i],.2),s-7-i%2),.02),-1),(level(sweep(240,120,.12,.04),-14),-14))
  cut=lambda L,k,hz=112: shape(fade(buzz(L,hz,0,k),.002,.03),L*.7)
  for i in range(5):
    out(f'struck_cherub_{i+1}',lp(mix((knock(i),0),(cut(.13,i),-8,.004)),7000),-14,'hit')
    big=mix((knock(i,-5,.1),0),(shape(pitch(at(*pot[(i+1)%5],.4),-14),.12),-2,.004),(cut(.24,i,96),-6,.006),(shape(pitch(at(*zap[i],.3),-3),.08),-7,.03)); out(f'struck_cherubHeavy_{i+1}',lp(big,7500),-11.5,'hit')
    b=cut(.4,i,118); t=np.arange(len(b))/SR; b=b*uniform_filter1d((np.sin(2*np.pi*np.cumsum(17+9*np.sin(9*t+i))/SR)>-.1).astype(np.float32),90)[:,None]
    out(f'struck_cherubTorn_{i+1}',lp(mix((knock(i),0),(b,-5,.02),(shape(at(*zap[(i+1)%5],.4),.1),-6,.05)),8500),-13.5,'hit')
  for i in range(4): out(f'struck_cherubHead_{i+1}',mix((knock(i,3,.05),0),(shape(pitch(at(*clay[i],.3),-3),.04),0),(cut(.05,i,130),-7,.0),(cut(.12,i+1,104),-7,.17)),-12,'hit')
  for i in range(2):
    n=int(.9*SR); u=np.arange(n)/SR; src=buzz(2.4,150,0,i); p=np.cumsum(2**(-(u/.9)**1.3*28/12)); x=np.stack([np.interp(p,np.arange(len(src)),src[:,0])]*2,1).astype(np.float32); x*=(1-.8*(np.sin(2*np.pi*np.cumsum(28*(1-u/.9)+5)/SR)>.2)*(u>.12))[:,None]
    out(f'cherub_break_{i+1}',mix((knock(i,-4,.16),0),(shape(pitch(at(203377,.01,.6),-10),.1),-4,.01),(fade(x,.002,.2),-2,.03),(shape(at(*zap[i],.9),.25),-5,.05)),-11,'big',window=.2)

# --- A machine that speaks through pipes ---------------------------------------------------
@lru_cache(None)
def shell():
  """What a hollow steel body adds to anything blown through it."""
  x=pitch(at(386113,0,.8,60),-17); x=shape(x,.12)[:int(.5*SR)]; return (x/np.sqrt((x**2).sum()/2)).astype(np.float32)
def f0of(x):
  import pyworld as pw
  y=x.mean(1).astype(float)[::3]; f,_=pw.harvest(np.ascontiguousarray(y),SR/3,f0_floor=45,f0_ceil=500); f=f[f>0]; return float(np.median(f)) if len(f) else 110.
@lru_cache(None)
def f0at(n,a,b): return f0of(m(n,a,b,.05,.1))
def note(n,a,b,hz,L,sag=0.,beat=.0):
  """A real ship's horn brought to one pitch, breath and all."""
  x=m(n,a,b,.05,.1); s=12*np.log2(hz/f0at(n,a,b)); 
  while s>7: s-=12
  while s<-19: s+=12
  need=int(L*SR*2**(s/12))+2; x=np.tile(x,(need//len(x)+1,1))[:need] if len(x)<need else x[:need]
  t=np.arange(int(L*SR))/SR; r=2**((s+sag*(t/L)**2*-1)/12)*(1+beat*np.sin(2*np.pi*5.1*t)); p=np.cumsum(r); p=np.clip(p,0,len(x)-1)
  y=np.interp(p,np.arange(len(x)),x[:,0]); return np.stack([y,y],1).astype(np.float32)
def pipe(x,grit=9,air=-15,atk=.09,rel=.25):
  L=len(x)/SR; x=x*env(L,(0,0),(atk,1),(max(atk,L-rel),.86),(L,0))[:len(x)]; x=level(x,-14)
  w=convolve(x,shell(),-7,-3)[:len(x)+int(.3*SR)]
  hiss=m(398077,.3,3.3,.05,.2); hiss=np.tile(hiss,(3,1))[:len(x)]*np.abs(uniform_filter1d(np.abs(x).max(1),2400))[:,None]*3
  y=mix((w,0),(level(bp(hiss,700,6500),-14),air))
  return level(fx(y,pb.HighpassFilter(45),pb.PeakFilter(240,3,.7),pb.PeakFilter(900,4,.8),pb.Distortion(grit),pb.LowShelfFilter(110,-4),pb.HighShelfFilter(1500,9),pb.LowpassFilter(7500)),-14)
H=[(328541,.6,6),(420716,.6,4.5),(346108,.6,3.2)]
def horn(hz,L,sag=0.,k=0,**o):
  a=note(*H[k%3],hz,L,sag); b=note(*H[(k+1)%3],hz*1.006,L,sag); c=note(*H[(k+2)%3],hz*2.997,L,sag)
  return pipe(mix((a,0),(b,-3),(c,-12)),**o)
creak=lambda i,s=-9: level(fx(pitch(m(429130,*[(2.95,3.75),(6.6,7.4),(3.3,4.3)][i%3],.05,.25),s),pb.PeakFilter(700,4,.7),pb.LowpassFilter(5000)),-14)
clamp=lambda s=-4,i=0: shape(pitch(at((386196,386195)[i%2],(.18,.09)[i%2],.3),s),.07)
@g
def warden():
  D,A=73.4,55.0 # its two notes
  for i,(p,q) in enumerate(((D,A),(D,A),(D,A),(A,D*.75))):
    out(f'warden_idle_{i+1}',place(3.0,(clamp(-6,i),-13,0),(horn(p,(1.0,.8,1.1,.95)[i],k=i),0,.05),(horn(q,(1.35,1.6,1.2,1.5)[i],sag=.3,k=i+1,rel=.6),-1,1.2),(creak(i,-12),-15,.5)),-14,window=.3)
  # Hurt badly, the second note will not hold.
  for i in range(3):
    b=horn(A,1.5,sag=3.5+i,k=i,rel=.7,grit=14); t=np.arange(len(b))/SR; g_=1-.85*((np.sin(2*np.pi*np.cumsum(5+9*t/1.5)/SR)>.35)*(t>.35)); g_=uniform_filter1d(g_,500)
    out(f'warden_idleHurt_{i+1}',place(3.1,(horn(D,.85,k=i+1,grit=12),0,.03),(b*g_[:,None].astype(np.float32),0,1.05),(lp(m(396240,1.5,2.8),7000),-12,1.35),(m(90143,0,1.1),-11,1.9)),-14,window=.3)
  for i in range(2): out(f'warden_notice_{i+1}',place(2.3,(clamp(-5),-6,0),(clamp(-8,1),-8,.12),(horn(A,.6,k=i,rel=.12),-2,.2),(horn(D*(1,1.0)[i],1.05,k=i+1,grit=13,rel=.4),1,.88)),-11.5,window=.3)
  # Pressure: it rises to the very edge, then everything stops, and then the shot.
  L=.85; gap=.09; n=int((L-gap)*SR); t=np.arange(n)/SR; u=t/(L-gap)
  air=np.tile(m(398077,.2,3.4),(2,1))[:n]; lo,hi=bp(air,250,1400),bp(air,1200,8000); air=lo*(1-u[:,None])+hi*u[:,None]
  ph=2*np.pi*np.cumsum(48*(190/48)**(u**1.4))/SR; turb=sum(np.sin(k*ph)/k**.8 for k in range(1,7)); turb=np.stack([turb]*2,1).astype(np.float32)
  strain=note(*H[1],A,L-gap,sag=-9)[:n]; ramp=(.12+.88*u**1.6)[:,None].astype(np.float32)
  ticks=[(shape(pitch(at(386331,.17,.12),-3),.02),-9+3*k/6,s) for k,s in enumerate((.02,.2,.35,.47,.57,.645,.705))]
  x=place(L,(level(air*ramp,-14),0,0),(level(turb*ramp,-14),-5,0),(pipe(strain*ramp,grit=12,atk=.01,rel=.02),-1,0),*ticks); x[n-int(.004*SR):]*=0
  out('warden_charge_1',x,-13,'hit',window=.2)
  for i in range(3):
    ram=[(386306,.05),(386309,.04),(386238,.05)][i]
    x=mix((shape(pitch(at(*ram,.35),-4),.1),0),(shape(pitch(at(406197,.31,1.2),-2-i),.28),0),(shape(pitch(at(48980,.05,.45),-5),.16),-2),(level(sweep(140,44,.6,.16),-14),-8),(shape(horn(A,.5,sag=5,k=i,atk=.01),.12),-4),(shape(m(90143,0,1.1),.25),-7,.06))
    out(f'warden_fire_{i+1}',x,-10.5,'big',window=.15)
  for i in range(4): out(f'warden_hurt_{i+1}',place(.9,(creak(i,-6-i),0,0),(shape(m(90143,.05,.6),.12),-7,.03),(horn(A*1.06,.42,sag=2,k=i,atk=.02,rel=.2),-4,.05)),-15)
  for i in range(2): out(f'warden_reel_{i+1}',place(1.6,(horn(D*1.33,1.0,sag=7,k=i,grit=15,atk=.02,rel=.4),0,.02),(creak(i,-8),-3,.12),(clamp(-7,1),-6,.7),(m(90143,0,1.2),-7,.25)),-12.5,window=.2)
  for i in range(2):
    a=horn(D,.8,k=i,grit=13,sag=.5); b=horn(A,2.0,sag=11,k=i+1,grit=15,rel=1.3)
    out(f'warden_death_{i+1}',place(3.4,(a,0,0),(b,1,.8),(shape(np.tile(m(398077,.2,3.4),(1,1)),1.0),-10,.75),(creak(i,-13),-6,1.2),(lp(m(396240,.9,2.6),7000),-14,.3)),-11.5,window=.3)
  # It arrives by dropping in: a long bore opening, the clamps, then who it is.
  fall=np.tile(m(398077,.2,3.4),(2,1))[:int(1.5*SR)]; u=np.linspace(0,1,len(fall))[:,None].astype(np.float32); fall=bp(fall,120,900)*(1-u)+bp(fall,400,3000)*u
  out('warden_enter_1',place(3.4,(level(fall*u**1.5,-14),-6,0),(shape(pitch(at(406197,.31,1.2),-6),.3),-1,1.45),(creak(0,-12),-6,1.55),(horn(A,1.5,sag=.3,k=1,rel=.6),0,1.75)),-13,'big',window=.3)
  for i in range(2): out(f'warden_guard_{i+1}',place(1.1,(shape(pitch(at(*((406197,.31),(48980,.05))[i],.8),-7),.16),0,0),(clamp(-9,i),-3,.13),(shape(pitch(at(386129,0,.7,60),-19),.2),-5,.02)),-13)
  for i in range(3):
    n=int(.7*SR); a_=np.tile(m(398077,.3+.6*i,2.4+.6*i),(1,1))[:n]; a_=bp(a_,180,2600)*np.sin(np.linspace(0,np.pi,n)**.8)[:,None].astype(np.float32)**1.5
    out(f'warden_move_{i+1}',place(1.0,(level(a_,-14),0,0),(creak(i,-14),-9,.08),(clamp(-10,i),-10,.02)),-16)
  for i in range(3): out(f'warden_attack_{i+1}',place(1.2,(clamp(-6,i),-4,0),(horn((A,D,A)[i],.55,sag=(-1.5,1,-2)[i],k=i,grit=14,atk=.03,rel=.2),0,.03),(creak(i,-10),-9,.1)),-13)
  # A slow engine turning over.
  eng=m(386241,.02,1.4,.02,.02); eng=lp(pitch(eng,-20),900); hum=lp(pitch(m(200978,9,20,.05,.1),-7),700)
  turn('warden',7.0,(level(np.tile(eng,(3,1)),-20),0),(level(hum,-20),-1),(level(bp(np.tile(m(398077,.3,3.3,.1,.3),(6,1)),300,2200),-20),-9))

# --- A hunter made of ratchets, blades and bowed glass, and something wrong with the current ------------
def turn(kind,L,*layers):
  """A body's own running noise, looped without a seam, in both places."""
  n=int((L+1.2)*SR); x=mix((silence(L+1.2),0),*[(np.tile(a,(n//len(a)+1,1))[:n],g_) for a,g_ in layers]); x=audiolib.loop(x,L,1.0)
  for suffix,r,w in(('in','hall',-17),('out','street',-22)):
    y=convolve(np.tile(x,(3,1)),room(r),w,0)[2*len(x):3*len(x)]; save(OUT/f'{kind}_loop_{suffix}.ogg',level(mono(y),-20,window=1.),1,5)
def bend(x,semis,L,start=0.):
  """`x` replayed with its pitch following `semis` (points of seconds and semitones): a finger along glass, a tape stopping."""
  t=np.arange(int(L*SR))/SR; r=2**(np.interp(t,[p[0] for p in semis],[p[1] for p in semis])/12); p=start*SR+np.cumsum(r); need=int(p[-1])+2
  c=int(.05*SR); y=x
  while need>len(x): x=np.concatenate([x[:-c],x[-c:]*np.linspace(1,0,c)[:,None]+y[c:2*c]*np.linspace(0,1,c)[:,None],y[2*c:]]).astype(np.float32)
  return np.stack([np.interp(p,np.arange(len(x)),x[:,0])]*2,1).astype(np.float32)
CLICK=[(319996,.17),(319996,.31),(319996,.4),(319996,.49),(319996,.65),(340577,.13),(340577,.28),(340577,.44),(193058,.08),(193058,.17)]
def click(i,s=-7,T=.018): return mix((shape(pitch(at(*CLICK[i%10],.09),s),T),0),(shape(pitch(at(369910,.03,.1),s-10),.012),-4))
def bowed(L,*semis,k=0,grit=7,atk=.04,rel=.12):
  semis=[(t,s*.45-2) for t,s in semis]
  """Bowed glass: one thin, exact voice with an edge on it."""
  x=np.concatenate([fade(m(198403,.1,3.0,.0,.0),.05,.05)]*2); a=bend(x,semis,L,.1+.3*k); b=bend(x,[(t,s+7.02) for t,s in semis],L,.4)
  edge=np.tile(m(336587,.3,1.7,.05,.05),(2,1)); edge=bend(edge,[(t,s-9) for t,s in semis],L) # steel on steel over it, or it is a slide whistle
  low=bend(x,[(t,s-12) for t,s in semis],L,.7); t=np.arange(len(a))/SR; low=low*(1-.7*(np.sin(2*np.pi*67*t+2*np.sin(2*np.pi*9*t))>0))[:,None].astype(np.float32)
  y=mix((a,-9),(b,-13),(level(low,-14),0),(level(edge,-14),1)); y=y*env(L,(0,0),(atk,1),(L-rel,.9),(L,0))[:len(y)]
  return level(fx(y,pb.HighpassFilter(300),pb.Distortion(grit),pb.PeakFilter(2300,4,.8),pb.LowpassFilter(9000)),-14)
def servo(i,L,s=-5): x=pitch(m(116608,*[(2.75,3.6),(4.7,5.5),(10.4,11.2),(12.3,13.1)][i%4],.01,.06),s)[:int(L*SR)]; return level(fx(fade(x,.01,.08),pb.PeakFilter(1500,3,.8),pb.LowpassFilter(9000)),-14)
def blade(i,s=-4,L=.6): return level(shape(pitch(m(*[(336586,.1),(336590,.05),(336592,.03),(336591,.02)][i%4],None,.004,.1),s)[:int(L*SR)],.22),-14)
@g
def seraph():
  three=lambda t0=0,gap=.085,miss=-1: [(click(k,-7+k),(-3,-2,0)[k],t0+k*gap*(1.6 if k>miss>=0 else 1)) for k in range(3) if k!=miss]
  for i in range(4):
    up=(5,7,4,9)[i]; out(f'seraph_idle_{i+1}',place(1.7,*three(gap=(.085,.075,.095,.08)[i]),(bowed((.6,.5,.7,.55)[i],(0,-3),(.18,-3),(.5,-3+up),(.8,-3+up),k=i),-2,.29),(servo(i,.3),-13,.05)),-16)
  # Damaged, it loses a beat and the slide does not arrive.
  for i in range(3): out(f'seraph_idleHurt_{i+1}',place(1.9,*three(miss=1 if i<2 else 0),(bowed(.75,(0,-3),(.3,1),(.42,-2),(.5,2.5),(.75,-6-i),k=i,grit=13),-2,.4),(click(4+i,-9),-6,.98),(shape(m(186933,.1,1.2),.2),-15,.5)),-16)
  for i in range(2):
    t,it,gap=0.,[],.13
    for k in range(9+i): it.append((click(k,-8+k*.6),-7+k*.8,t)); t+=gap; gap*=.8
    out(f'seraph_notice_{i+1}',place(2.0,*it,(bowed(.72,(0,-5),(.4,7+2*i),(.72,8+2*i),k=i,grit=11,rel=.2),0,t),(blade(i),-9,t+.02)),-12.5,window=.2)
  # Everything stops for a moment; then it is beside you.
  L=.45; stop=.36; it=[]; t=0.; gap=.075
  while t<stop-.03: it.append((click(len(it),-6+len(it)*.8,.01),-7+t*14,t)); t+=gap; gap=max(.018,gap*.8)
  out('seraph_charge_1',place(L,*it,(fade(reverse(blade(1,-6,.8))[-int(stop*SR):],.05,.004),0,0),(fade(reverse(blade(0,-13,.9))[-int(stop*SR):],.05,.004),-3,0),(servo(1,stop,-7),-5,0)),-13,'hit',window=.15)
  for i in range(3): out(f'seraph_fire_{i+1}',mix((blade(i,-6,.7),0),(shape(pitch(at(326782+(0,13,18)[i],0,.6),-7),.1),-2),(shape(pitch(at(*((203368,.01),(203372,.01),(203375,.01))[i],.4),-6),.06),-3),(bowed(.3,(0,10),(.3,-6),k=i,atk=.004,grit=12),-5),(level(sweep(210,60,.25,.06),-14),-9)),-11.5,'big',window=.12)
  for i in range(3): out(f'seraph_attack_{i+1}',place(.9,(blade(i+1,-3,.5),-2,0),(bowed(.3,(0,2),(.3,(9,-4,12)[i]),k=i,atk=.01,grit=11),0,.02),(click(i),-4,0)),-13)
  for i in range(4): out(f'seraph_hurt_{i+1}',place(.7,*[(click(i+k,-5-k*1.5),-2-k*2,k*.032) for k in range(4)],(bowed(.24,(0,6-i),(.09,10-i),(.24,1),k=i,atk=.006,grit=15),-2,.02)),-14.5)
  for i in range(2): out(f'seraph_reel_{i+1}',place(1.4,*[(click(k,-6-k*.5),-1-k*.7,.05*k**1.22) for k in range(12)],(bowed(.95,(0,8),(.12,3),(.25,6),(.95,-13),k=i,grit=15,rel=.3),0,.03),(servo(i,.6,-9),-6,.3)),-12.5,window=.2)
  # Down, down, and then nothing at all.
  for i in range(2): out(f'seraph_death_{i+1}',place(2.0,(bowed(1.25,(0,9),(.2,11),(1.25,-15),k=i,grit=16,rel=.01),0,0),*[(click(k,-4-k),-5,.5+.09*k) for k in range(7)],(servo(i,.8,-12),-6,.35),(shape(m(186933,.1,1.2),.4),-10,.2)),-12,'hit',window=.2)
  for i in range(3): out(f'seraph_move_{i+1}',place(.6,(servo(i,.42,-2),0,0),(blade(i+1,-9,.35),-7,.05)),-17,'hit')
  for i in range(2): out(f'seraph_guard_{i+1}',place(.8,(blade(i,-7),0,0),(blade(i+2,-10),-2,.07),(click(i,-9),-2,.14)),-14)
  out('seraph_enter_1',place(2.4,(bowed(1.2,(0,14),(1.2,-8),grit=8,atk=.4),-3,0),(blade(0,-8),0,1.15),*three(1.4),(bowed(.6,(0,-3),(.35,6),(.6,6)),0,1.69)),-13.5,window=.3)
  air=np.tile(m(367125,.2,2.0,.1,.1),(6,1)); w=np.tile(m(116608,2.75,3.6,.05,.05),(9,1))
  turn('seraph',6.0,(level(hp(air,500),-20),-2),(level(bp(pitch(w,-12),150,2500),-20),-3),(level(place(6.0,*[(click(k),0,t) for k,t in enumerate((.6,.72,3.1,4.4,4.5,4.61))]),-20),-14))

def sick(L,*semis,k=0,grit=8,atk=.05,rel=.15,crack=0.):
  semis=[(t,(s*.4 if s>-12 else s*.7)-4) for t,s in semis] # small bends: a wide one is a cartoon
  """The Cherub's one note: a cracked bowl and mains current that cannot agree."""
  bowl=pitch(m(*((202003,.4,6.0),(170671,3.0,9.0))[k%2],.02,.1),(-6.2,-11.2)[k%2]); a=bend(bowl,semis,L); b=bend(buzz(4.0,223,0,k),[(t,s*1.12+.35) for t,s in semis],L); c=bend(buzz(4.0,111.5,0,k+1),[(t,s*.9-.2) for t,s in semis],L)
  y=mix((level(a,-14),-4),(level(b,-14),-1),(level(c,-14),-1),(level(lp(np.tile(m(396240,.9,2.9,.05,.05),(4,1))[:len(a)],7000),-14),-7)); t=np.arange(len(y))/SR
  if crack: g_=(np.sin(2*np.pi*np.cumsum(crack*(1+.6*np.sin(5.3*t+k)))/SR)>-.25).astype(np.float32); y=y*uniform_filter1d(g_,120)[:,None]
  y=y*env(L,(0,0),(atk,1),(L-rel,.9),(L,0))[:len(y)]; return level(fx(y,pb.HighpassFilter(80),pb.Distortion(grit),pb.PeakFilter(700,3,.8),pb.LowpassFilter(7000)),-14)
data=lambda i,L=.25,s=-5: level(fade(lp(pitch(m(188828,9.4+1.1*i,9.4+1.1*i+L*1.6,.002,.02),s),6000)[:int(L*SR)],.002,.02),-14)
spark=lambda i,s=0,T=.1: shape(pitch(at(*[(396240,.31),(396240,.95),(396240,1.57),(396240,2.0),(396240,2.53)][i%5],.4),s),T)
@g
def cherub():
  for i in range(4): out(f'cherub_idle_{i+1}',place(2.1,(sick((1.5,1.3,1.6,1.4)[i],(0,0),(.5,0),(.95,(-1.4,1.1,-2.1,1.7)[i]),(1.6,(-2.2,.4,-.6,2.6)[i]),k=i,rel=.4),0,0),(data(i,.12),-13,.62)),-16,window=.3)
  for i in range(3): out(f'cherub_idleHurt_{i+1}',place(2.0,(sick(1.4,(0,0),(.4,-1),(.8,2),(1.4,-5),k=i,rel=.3,grit=13,crack=6+i),0,0),(spark(i),-7,.38),(spark(i+2,-3),-9,1.0),(data(i,.18),-11,.7)),-16,window=.3)
  # The wandering hum finds you and locks.
  for i in range(2): out(f'cherub_notice_{i+1}',place(2.1,(sick(1.7,(0,-3),(.2,2.5),(.38,-2),(.54,1.6),(.68,.1),(1.7,.1),k=i,grit=12,rel=.35),0,0),(data(i,.2),-7,.58),(spark(i),-8,.7)),-12.5,window=.3)
  L=.34; n=int(L*SR); u=np.linspace(0,1,n)[:,None].astype(np.float32); thin=mix((hp(reverse(level(shape(m(202003,.18,1.0),.12),-14)),700),0),(reverse(shape(hp(buzz(L,223),600),.12)),-3))[-n:]
  out('cherub_charge_1',place(L,(level(thin*u**2,-14),0,0),*[(spark(k,2,.02),-14+3*k,t) for k,t in enumerate((.04,.14,.21,.26))]),-14,'hit',window=.12)
  for i in range(3): out(f'cherub_fire_{i+1}',mix((spark(i,-6,.16),0),(shape(sick(.8,(0,3),(.1,-2),(.8,-4),k=i,atk=.004,grit=13),.2),0),(shape(pitch(at(*((33932,.0),(33934,.0),(202015,.17))[i],.5),-10),.1),-2),(data(i,.1),-7,.02),(level(sweep(170,52,.35,.08),-14),-9)),-11.5,'big',window=.12)
  for i in range(3): out(f'cherub_attack_{i+1}',place(.9,(spark(i+1,-4,.08),-2,0),(data(1,.12,-10),-9,.04),(sick(.5,(0,-3),(.5,(4,-7,6)[i]),k=i,atk=.02,grit=12),0,.05)),-13.5)
  for i in range(4): out(f'cherub_hurt_{i+1}',place(.7,(sick(.34,(0,1),(.34,-3),k=i,atk=.004,grit=14,crack=15+2*i),-4,0),(spark(i,-4,.09),0,0),(shape(pitch(at(*((33932,.0),(33934,.0),(202015,.17),(33931,.0))[i],.4),-9),.06),-3,.004)),-14.5)
  for i in range(2): out(f'cherub_reel_{i+1}',place(1.6,(sick(1.2,(0,3),(.15,-9),(.35,4),(.6,-7),(.8,0),(1.2,-11),k=i,atk=.004,grit=15,rel=.25,crack=5),0,0),(spark(i,-3,.2),-4,0),(spark(i+3,-5,.2),-7,.55),(data(i,.3),-8,.2)),-12.5,window=.2)
  for i in range(2): out(f'cherub_death_{i+1}',place(2.6,(sick(2.0,(0,2),(.3,1),(2.0,-30),k=i,atk=.004,grit=15,rel=.3,crack=11),0,0),(data(i,.4,-10),-8,.1),(spark(i,-5,.3),-5,0),(spark(i+2,-8,.3),-9,.9)),-12,window=.3)
  for i in range(3): out(f'cherub_move_{i+1}',place(.8,(buzz(.6,(98,105,92)[i],0,i)*env(.6,(0,0),(.22,1),(.6,0))[:int(.6*SR)],0,0),(spark(i,-5,.05),-8,.2)),-17.5,'hit')
  for i in range(2): out(f'cherub_guard_{i+1}',place(1.0,(shape(pitch(at(*((202016,.27),(202015,.17))[i],.6),-10),.12),0,0),(spark(i+1,-6,.12),-5,.01),(buzz(.45,96,0,i)*env(.45,(0,1),(.45,0))[:int(.45*SR)],-6,.03)),-14)
  out('cherub_enter_1',place(2.7,(level(reverse(shape(m(202003,.18,2.0),.6)),-14),-3,0),(spark(2),-5,1.45),(sick(1.1,(0,4),(.25,-2),(.45,.2),(1.1,0),atk=.01,grit=11,rel=.4),0,1.47)),-13.5,window=.3)
  wander=[(0,0),(1.1,.7),(2.3,-.5),(3.6,.9),(5.0,-.8),(6.4,.3),(7.4,0),(8.4,.7)]
  turn('cherub',7.0,(level(lp(bend(buzz(4.,111,0,0),wander,8.2),1800),-20),0),(level(bend(pitch(m(202003,1.0,7.0,.1,.1),-18.2),[(t,-s) for t,s in wander],8.2),-20),-5))

@g
def hunt():
  """The Seraph's teleport. `stare`: it is simply there, one cold note held dead still, and then a single click. `stalk`: it is gone, and
  its beat comes round behind you, quicker and nearer, over a breath of steel drawn in, and stops just before it does."""
  for i in range(2):
    out(f'seraph_stare_{i+1}',place(1.1,(blade(i+1,-5,.3),-9,0),(bowed(.5,(0,(7,9)[i]),(.5,(7,9)[i]),k=i,atk=.02,grit=9,rel=.06),-3,.02),(click(i,-4),0,.54)),-15,window=.2)
    L=.8; stop=.68; it=[]; t=.02; gap=(.15,.17)[i]
    while t<stop-.02: it.append((click(len(it),-9+len(it)*.5,.012),-10+10*t/stop,t)); t+=gap; gap=max(.03,gap*.84)
    swell=fade(reverse(blade(i,-9,1.1))[-int(stop*SR):],.25,.004)
    out(f'seraph_stalk_{i+1}',place(L,*it,(swell,-4,0),(bowed(stop,(0,-9),(stop,-4+2*i),k=i,atk=.5,grit=10,rel=.006),-7,0)),-13,'hit',window=.15)

@g
def drop():
  """The Warden's drop, on the seconds of src/modules/ai/warden_drop.ts: folds up 0, tears itself off the ground .5, hangs over you, the mark
  stops 2.0 and everything it has goes up into its fists; it lets go 2.45, and there is nothing but air until it lands 2.65."""
  D,A=73.4,55.0; L=2.65
  def air(a,b,lo,hi,k=0):
    n=int((b-a)*SR); u=np.linspace(0,1,n)[:,None].astype(np.float32); x=np.tile(m(398077,.2+.3*k,3.2),(2,1))[:n]; return bp(x,*lo)*(1-u)+bp(x,*hi)*u,u
  for i in range(2):
    up,u=air(0,.95,(200,1100),(700,5000),i); up=level(up*(u**.6)*(1-u)**.8,-14)
    hang,u=air(0,1.5,(140,800),(260,1500),i); hang=level(hang*(.3+.7*u),-14)
    n=int(.45*SR); t=np.arange(n)/SR; ph=2*np.pi*np.cumsum(60*(210/60)**(t/.45))/SR; wind=np.stack([sum(np.sin(k*ph)/k**.8 for k in range(1,7))]*2,1).astype(np.float32)*((t/.45)**1.3)[:,None].astype(np.float32)
    fall,u=air(0,.2,(300,1500),(1500,9000),i); fall=level(fall*u,-14)
    out(f'warden_soar_{i+1}',place(L,(clamp(-9,i),-3,0),(creak(i,-12),-6,.12),(shape(pitch(at(406197,.31,1.2),-4-i),.3),-2,.48),(up,-1,.45),(horn(A,.9,sag=-4,k=i,grit=13,atk=.03,rel=.2),0,.5),
      (hang,-10,.95),(horn(D*(1,.75)[i],1.0,k=i+1,sag=-.6,grit=11,atk=.25,rel=.15),-4,1.2),(clamp(-7,1),-6,2.0),(fade(level(wind,-14),.02,.01),-4,2.0),(fade(fall,.01,.004),-1,2.45)),-12.5,'hit',window=.25)
    rush=np.tile(m(398077,.5+.4*i,3.2),(1,1))[:int(.9*SR)]; u=np.linspace(0,1,len(rush))[:,None].astype(np.float32); rush=level((bp(rush,120,700)*(1-u)+bp(rush,500,3500)*u)*(1-u)**1.4,-14)
    out(f'warden_crash_{i+1}',mix((shape(pitch(at(406197,.31,1.2),-9-i),.4),0),(shape(pitch(at(48980,.05,.8),-9),.25),-2),(shape(pitch(at(*((386306,.05),(386238,.05))[i],.5),-8),.2),-2),
      (level(sweep(120,30,.9,.28),-14),-3),(rush,-7,.03),(lp(m(396240,.9,2.6),7000),-11,.25),(creak(i,-13),-9,.7)),-9.5,'big',window=.15)

@g
def fallen():
  """The Warden's link is cut. The Seraph: one string snaps, the note slides off its pitch, and its beat comes apart."""
  out('seraph_lost_1',place(2.3,(blade(1,3,.22),-1,0),(click(1,2),0,0),(bowed(1.3,(0,12),(.1,4),(.35,5),(1.3,-9),k=1,grit=12,rel=.45),-1,.05),
    *[(click(k,-6-k*1.3),-4-k*1.1,t) for k,t in enumerate((.34,.47,.68,.98,1.42))],(servo(1,.7,-12),-8,.75)),-12.5,window=.25)
  # The Cherub: a yank, a spark, the hum falls over, and what is left of it trembles.
  out('cherub_lost_1',place(2.5,(spark(1,-2,.18),-2,0),(shape(pitch(at(202015,.17,.5),-8),.1),-3,0),(sick(1.0,(0,8),(.12,-4),(.3,1),(1.0,-14),k=1,atk=.004,grit=14,rel=.3,crack=7),0,.03),
    *[(sick(.2,(0,2.5-k),(.2,1-k),k=k,atk=.02,rel=.12,grit=11),-7-k*1.5,t) for k,t in enumerate((1.12,1.42,1.7))],(spark(3,-6,.12),-10,.8)),-12.5,window=.25)

# --- The other four: each a person of their own, with their own breath --------------------------------
WIND=[(157,.05,.38),(157,.86,1.2),(157,1.66,2.0),(157,2.48,2.78),(157,3.34,3.78)]
def fold(x,semis=0,rasp=.4,rate=70,dirt=6,body=-13,low=150,bright=3.,top=12000):
  """As throat(), with a chest of a chosen size under it."""
  y=pitch(x,semis) if semis else x; y=mix((rough(y,rate,rasp),0),(lp(hp(shift(y,-12),55),600),body))
  return fx(level(y,-14),pb.HighpassFilter(low),pb.PeakFilter(480,1.5,.9),pb.PeakFilter(2700,bright,.8),pb.Distortion(dirt),pb.LowpassFilter(top),pb.Compressor(-18,2.4,4,70))
def rise(x,*semis):
  """The pitch pushed along (seconds, semitones), for a moan that climbs or gives way."""
  return bend(x,semis,min(len(x)/SR*.98,semis[-1][0]))
def person(name,voice,air,chase,idle,scream,effort,heave,hurt,winded,death,blows,leap=(),under=None):
  """Everything one zombie says. Each entry is a cut (clip, from, to, semitones) of this person's own recordings."""
  T=lambda c,**o: voice(*c,**o)
  ex=lambda i,s=0: breath(*WIND[i%5],semis=air+s); inh=lambda i,s=0: fade(hp(reverse(breath(*WIND[(i+2)%5],semis=air+s+1.5)),500),.05,.03)
  wet=(lambda L,i: [(fade(under(i,L),.03,.12),-9,0)]) if under else (lambda L,i: [])
  growl=lambda i,L: fade(T(idle[i%len(idle)],dirt=9)[int(.25*SR):int((.25+L)*SR)],.02,L*.6)
  E=lambda i: mix((T(effort[i%len(effort)]),0),(growl(i,.55),-5,.03)) # a shout alone is a cartoon: the growl never lets go of it
  hit=lambda x,t,g_=0: (x,g_,onto(x,t))
  for i,x in enumerate(chase()): out(f'{name}_chase_{i+1}',x,-17,window=.3)
  for i,c in enumerate(idle): x=T(c); out(f'{name}_idle_{i+1}',place(len(x)/SR+.75,(inh(i),-10,0),(x,0,.24),(ex(i,-1),-10,.2+len(x)/SR),*wet(len(x)/SR,i)),-17,window=.3)
  for i,c in enumerate(scream): x=T(c); out(f'{name}_scream_{i+1}',place(len(x)/SR+.5,(inh(i),-7,0),(x,0,.26)),-11,window=.2)
  q=0
  for b in blows:
    H_=HITS[b]
    for take in (1,2):
      it=[(inh(q)[:int(.26*SR)],-9,max(0,H_[0]-.36))] if len(H_)<5 else []
      for k,t in enumerate(H_):
        if t>.9 and k==0: # two fists overhead: the strain of lifting, then everything at once
          x=T(heave[q%len(heave)]); need=t-.22; x=fade(x[:int(need*SR)],.12,.06); it+=[(x*np.linspace(.25,1,len(x))[:,None].astype(np.float32),-4,.18),hit(E(q),t,1)]
        else:
          x=E(q); x=fade(x[:int(min(H_[k+1]-t-.01,.3)*SR)],.003,.06) if k+1<len(H_) and H_[k+1]-t<.4 else x; it.append(hit(x,t,(-2 if k+1<len(H_) else 0)))
        q+=1
      if len(H_)>=5: it+=[(inh(q),-4,H_[-1]+.5),(ex(q),-5,H_[-1]+.82)]
      else: it.append((ex(q,-1),-11,H_[-1]+.38))
      out(f'{name}_{b}_{take}',place(H_[-1]+(1.3 if len(H_)>=5 else .85),*it),-12)
  for i in range(2): x=E(i+1); out(f'{name}_miss_{i+1}',place(1.3,(pitch(fade(x[:int(.4*SR)],.02,.25),-2),-5,0),(T(idle[i%len(idle)])[:int(.7*SR)],-5,.26),(ex(i,-2),-5,.6)),-14)
  for i,c in enumerate(leap): out(f'{name}_leap_{i+1}',place(2.8,(inh(i),-6,.14),(T(c),0,.42),(growl(i,.6),-5,1.3),*[hit(E(i+k),t,-1.5) for k,t in enumerate(HITS['pounce'][1:])]),-11,window=.2)   # the scream in the air, then its teeth
  for i,c in enumerate(hurt): x=T(c); out(f'{name}_hurt_{i+1}',place(len(x)/SR+.3,(x,0,0),(ex(i,1),-13,len(x)/SR*.8)),-15)
  for i,c in enumerate(winded): out(f'{name}_hurtHeavy_{i+1}',place(1.4,(ex(i,-3),-1,0),(T(c,dirt=9),0,.06),*[(a,g_-3,.5) for a,g_,_ in wet(.8,i)]),-13)
  for i,c in enumerate(death): x=T(c); y=T(idle[(i+1)%len(idle)]); y=rise(y,(0,-2),(len(y)/SR*.9,-7)); out(f'{name}_death_{i+1}',place(3.0,(x,0,0),(fade(y,.05,.5),-3,len(x)/SR*.8),*[(a,g_+2,len(x)/SR) for a,g_,_ in wet(1.4,i)]),-13)
  for i in range(2): x=T(heave[i%len(heave)]); out(f'{name}_rise_{i+1}',place(2.4,(fade(pitch(x,-2)[:int(1.1*SR)],.2,.2),-3,0),(inh(i,1),-6,1.05),(T(idle[i]),-1,1.35)),-14,window=.3)
  out(f'{name}_sniff_1',place(1.7,(hp(inh(1,1),1200),-3,0),(inh(3),0,.5),(T(idle[0])[:int(.6*SR)],-9,.95)),-19)
  out(f'{name}_burn_1',place(2.4,(T(scream[-1]),0,0),(T(scream[0]),-2,min(1.2,len(T(scream[-1]))/SR*.85))),-12.5,window=.2)
@g
def reacher():
  """A tired man, half awake: long broken moans (SZ_Zombies and Voice_AdultMale, both CC0)."""
  V=lambda n,a,b,s=0,**o: fold(v(n,a,b,.02,.08),s,**{**dict(rasp=.35,rate=61,dirt=5,body=-12,low=120,bright=2.5),**o})
  def chase():
    for n,a,b,s,p in ((1264,.6,3.0,-3,((0,-2),(1.0,0),(1.05,-2),(2.3,3))),(1064,.15,1.8,1,((0,-2),(.9,1),(.96,3),(1.7,4))),(1139,.4,3.0,1,((0,-1),(.7,0),(1.5,2),(2.4,4))),(1264,1.0,3.1,-4,((0,-1),(.6,1),(.66,-1),(2.0,4)))): yield rise(V(n,a,b,s),*p)
  person('reacher',V,-2,chase,idle=[(1064,.1,1.9,-1),(1139,1.3,3.3,-1),(1264,.1,1.5,-5),(1139,.3,1.5,-2)],scream=[(1180,1.4,2.05,2),(1264,1.2,2.9,1),(1708,.4,1.35,3)],
    effort=[(1214,0,.75,0),(1708,.35,.85,-1),(988,0,.8,1),(1180,1.4,1.95,0),(1397,0,None,0),(1674,0,None,1)],heave=[(1139,.4,1.5,1),(1264,.7,1.8,-2)],
    hurt=[(965,0,None,0),(1459,0,None,-2),(1674,0,None,1),(1119,0,None,-3)],winded=[(988,.1,1.0,-2),(1180,0,.9,-2)],death=[(1721,0,None,-3),(1180,.25,1.9,-2),(1708,.3,1.35,-4)],blows=['latch','chop','rake','frenzy'],leap=[(1180,1.3,2.05,1),(1264,1.3,2.4,0)])
@g
def stooper():
  """Old, with water on the lungs (jessepash's creatures and l4red0's wet ones, CC BY)."""
  V=lambda n,a,b,s=0,**o: fold(v(n,a,b,.01,.08),s,**{**dict(rasp=.6,rate=33,dirt=6,body=-11,low=95,bright=2,top=9000),**o})
  bubble=lambda i,L: level(np.tile(fx(v(*((67,.3,2.3),(22,.2,1.2))[i%2],.03,.05),pb.PeakFilter(1200,4,.8),pb.HighpassFilter(200)),(3,1))[:int(L*SR)],-14)
  def chase():
    for i,(n,a,b) in enumerate(((6,.2,1.9),(515,.1,1.8),(7,.4,2.1),(402,.05,1.55))):
      x=V(n,a,b,1); t=np.arange(len(x))/SR; stops=((.52,.61),(1.02,.94+.2)); g_=np.ones(len(x),np.float32)
      for p,r in stops: g_[(t>p)&(t<r)]=.06 # the breath catches
      yield mix((x*uniform_filter1d(g_,300)[:,None],0),(fade(bubble(i,len(x)/SR),.05,.2),-5))
  person('stooper',V,-3,chase,idle=[(402,.05,1.5,-1),(145,.3,1.9,0),(701,.2,2.0,-1),(6,1.6,3.2,-1)],scream=[(515,.1,1.5,4),(7,.4,1.9,4),(6,.3,1.7,5)],
    effort=[(212,0,.8,2),(634,.05,.8,-1),(460,0,.8,3),(600,.1,.8,-1),(212,.6,1.35,3),(634,.5,1.25,0)],heave=[(701,.2,1.3,0),(515,.4,1.5,0)],
    hurt=[(634,.05,.45,0),(460,.05,.45,2),(600,.1,.5,0),(212,.1,.5,2)],winded=[(460,0,1.0,-1),(212,.1,1.1,-2)],death=[(7,.3,2.0,-3),(515,.2,1.8,-4),(145,.1,1.6,-3)],blows=['rakeTwo','backhand','chop','latch'],leap=[(515,.1,1.2,5),(634,0,1.2,2)],under=bubble)
@g
def scuttler():
  """Thin and quick, on all fours: hissing through the teeth, clicks in the throat (CK's voice and one snarl, CC0)."""
  V=lambda n,a,b,s=0,**o: fold(v(n,a,b,.004,.06),s,**{**dict(rasp=.5,rate=88,dirt=8,body=-16,low=230,bright=5,top=14000),**o})
  hiss=lambda i,L: level(fade(hp(breath(*WIND[i%5],semis=5),1800)[:int(L*SR)],.02,.08),-14)
  snarl=lambda i,L,p: level(V(276,.08+.13*(i%7),min(1.5,.08+.13*(i%7)+L*2**(p/12)),p),-14)
  def rattle(L,i,p=5):
    """A snarl cut up by the throat closing, too fast to be a laugh."""
    x=snarl(i,L,p); t=np.arange(len(x))/SR; return x*uniform_filter1d((np.sin(2*np.pi*np.cumsum(47+14*np.sin(7*t+i))/SR)>.35).astype(np.float32),60)[:,None]
  def chase():
    for i in range(4): yield place(1.6,(rattle(.5,i,5+i%2),0,0),(hiss(i,.4),-3,.36),(rattle(.62,i+3,6-i%2),0,.7),(hiss(i+1,.36),-3,1.2))
  person('scuttler',V,4,chase,idle=[(276,.1,1.1,3),(276,.05,1.45,5),(276,.5,1.45,2),(369,.3,1.4,0)],scream=[(803,.05,1.0,2),(642,.05,1.0,1),(803,.3,1.35,0)],
    effort=[(276,.05,.5,5),(803,.2,.75,1),(276,.6,1.1,6),(803,.05,.5,0),(276,.3,.8,7),(642,.35,.75,0)],heave=[(276,.1,1.2,3),(867,.2,1.1,2)],
    hurt=[(276,.05,.35,6),(205,0,None,0),(276,.7,1.05,7),(803,.25,.6,0)],winded=[(369,.2,1.1,0),(276,.3,1.2,1)],death=[(707,.05,1.8,1),(642,.05,1.7,0),(867,.05,1.6,0)],blows=['lowClaw','climb'],leap=[(803,.05,1.1,3),(276,.05,1.0,6)])
@g
def brute():
  """A very big chest: slow heavy breath, then one short bark (enochrooted's growls, CC BY; Voice_AdultMale, CC0)."""
  V=lambda n,a,b,s=0,**o: fold(v(n,a,b,.006,.08),s,**{**dict(rasp=.45,rate=42,dirt=8,body=-5,low=62,bright=1.5,top=7500),**o})
  def chase():
    for i in range(4):
      a,b=breath(*WIND[i%5],semis=-7),fade(reverse(breath(*WIND[(i+2)%5],semis=-5)),.08,.05); r=V(*((1305,.3,1.0),(1250,.5,1.2),(1305,1.2,1.9),(1250,1.3,2.0))[i],-4)
      yield place(2.0,(b,-5,0),(a,0,.55),(fade(r,.1,.3),-3,.58),(fade(pitch(b,-1),.08,.1),-6,1.3))
  person('brute',V,-7,chase,idle=[(1305,.2,1.8,-3),(1250,.3,1.9,-3),(1305,1.0,2.6,-4),(1174,.2,1.4,-6)],scream=[(616,.05,.85,-2),(1627,.05,.9,-7),(1721,.1,.9,-6)],
    effort=[(988,0,.8,-3),(1080,0,.8,-8),(1611,0,.7,-3),(922,0,.8,-7),(616,.05,.6,-3),(1343,0,.8,-7)],heave=[(1305,.6,1.8,-2),(1174,.2,1.4,-5)],
    hurt=[(1441,0,None,-4),(1354,0,None,-4),(900,0,None,-4),(1596,0,None,-5)],winded=[(1288,0,None,-4),(988,.1,1.0,-5)],death=[(1627,.05,1.4,-8),(1343,0,None,-8),(1174,.1,2.0,-8)],blows=['hammer','chop','thrash','backhand'])

@g
def tick():
  # The same small dry click whatever was hit, up where no gun covers it for long. It has no place: it is in your hands.
  x=mix((shape(hp(at(403644,.09,.05),2500),.006),0),(shape(hp(at(386130,0,.06,60),3000),.007),-5)); save(OUT/'hit_tick.ogg',level(fx(x,pb.PeakFilter(5200,5,1)),-16,window=.03,squash=8),1,6)
def run(k): G[k](); return k
if __name__=='__main__':
  OUT.mkdir(parents=True,exist_ok=True); room('hall'); room('street')
  with ProcessPoolExecutor(4) as p:
    for k in p.map(run,sys.argv[3:] or G): print(k,'ok')
