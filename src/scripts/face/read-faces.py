#!/usr/bin/env python3
"""Reads real faces off film and writes the expressions the game plays (src/modules/face_clips.ts).

  python3 src/scripts/face/read-faces.py folder-of-clips face_landmarker.task

Needs `pip install mediapipe opencv-python-headless scipy`, MediaPipe's face_landmarker.task, and these CREMA-D clips (VideoFlash/<name>.flv,
github.com/CheyneyComputerScience/CREMA-D, Open Database License): the ones named at the bottom, and <actor>_IEO_NEU_XX for each actor in them.
The film itself is not in the repository."""
import sys,glob,os,json,numpy as np,cv2,mediapipe as mp
from mediapipe.tasks.python import vision, BaseOptions
from multiprocessing import get_context
MODEL=sys.argv[2] if len(sys.argv)>2 else 'face_landmarker.task'
OUT=os.path.join(os.path.dirname(os.path.abspath(__file__)),'../../modules/face_clips.ts')
def go(f):
    cv2.setNumThreads(1)
    o=vision.FaceLandmarkerOptions(base_options=BaseOptions(model_asset_path=MODEL),running_mode=vision.RunningMode.VIDEO,output_face_blendshapes=True,output_facial_transformation_matrixes=True,num_faces=1)
    out=[];names=None
    with vision.FaceLandmarker.create_from_options(o) as d:
        c=cv2.VideoCapture(f);i=0
        while True:
            ok,fr=c.read()
            if not ok: break
            r=d.detect_for_video(mp.Image(image_format=mp.ImageFormat.SRGB,data=cv2.cvtColor(fr,cv2.COLOR_BGR2RGB)),int(i*1000/29.97)+1);i+=1
            if r.face_blendshapes:
                names=[b.category_name for b in r.face_blendshapes[0]]
                out.append([b.score for b in r.face_blendshapes[0]]+list(np.array(r.facial_transformation_matrixes[0]).ravel()))
            else: out.append([np.nan]*68)
    return os.path.basename(f)[:-4],np.array(out,np.float32),names

SHAPES=['blinkL','blinkR','squint','wide','browDownL','browDownR','browInUp','browOutL','browOutR','sneer','cheeks','jawOpen','upperUp','lowerDown','smile','frown','stretch','funnel','pucker','press','lipsIn','lookDown','lookLeft']
PAIR={'squint':'eyeSquint','wide':'eyeWide','cheeks':'cheekSquint','upperUp':'mouthUpperUp','lowerDown':'mouthLowerDown','smile':'mouthSmile','frown':'mouthFrown','stretch':'mouthStretch','press':'mouthPress'}
# the person's own left is on the +x side of the model, as in the recordings' naming
ONE={'blinkL':'eyeBlinkLeft','blinkR':'eyeBlinkRight','browDownL':'browDownLeft','browDownR':'browDownRight','browInUp':'browInnerUp','browOutL':'browOuterUpLeft','browOutR':'browOuterUpRight','jawOpen':'jawOpen','funnel':'mouthFunnel','pucker':'mouthPucker'}
GAIN={'jawOpen':.85,'blinkL':1.15,'blinkR':1.15,'squint':1.15,'stretch':1.3,'pucker':.6,'press':.8,'smile':.35}
def shapes(a):
    g=lambda n:a[:,N.index(n)]
    r={k:g(v) for k,v in ONE.items()};r|={k:(g(v+'Left')+g(v+'Right'))/2 for k,v in PAIR.items()}
    r['lipsIn']=(g('mouthRollLower')+g('mouthRollUpper'))/2;r['lookDown']=r['lookLeft']=r['sneer']=np.zeros(len(a))
    return np.stack([r[k] for k in SHAPES],1)
from scipy.ndimage import gaussian_filter1d
def clip(c,a,b,rest=True,gain={}):
    act=c[:4];x=shapes(np.nan_to_num(z[c][:,:52]));calm=np.quantile(shapes(np.nan_to_num(z[act+'_IEO_NEU_XX'][:,:52])),.2,axis=0);calm[4:6]=np.minimum(calm[4:6],.3)   # but a heavy brow may still frown
    # what a face reads as at rest is that person's features, not an expression
    x=np.clip((x-calm)/np.maximum(1-calm,.3),0,1)
    x=gaussian_filter1d(x,.7,axis=0)*[GAIN.get(k,1)*gain.get(k,1) for k in SHAPES];i=SHAPES.index
    x[:,i('sneer')]=.6*np.minimum(x[:,i('upperUp')],np.maximum(x[:,i('browDownL')],x[:,i('browDownR')]))   # MediaPipe never reports the nose
    return np.clip(x[a:b],0,1)
def look(c,a,b,gain={}):
    # An expression without its words: the brow and eyes as they were acted, the mouth only as open as the feeling makes it.
    x=clip(c,a,b,gain=gain);mouth=[SHAPES.index(k) for k in ('jawOpen','upperUp','lowerDown','stretch','funnel','pucker','press','lipsIn','smile','frown','cheeks','sneer')]
    x[:,mouth]=gaussian_filter1d(x[:,mouth],7,axis=0);x[:,SHAPES.index('smile')]=0
    return np.clip(x,0,1)
def blink(cs):
    o=[]
    for c,p in cs:
        b=clip(c,0,None)[p-5:p+12];lids=[0,1];v=b[:,lids].mean(1);v=v-np.minimum(v[0],v[-1]);o.append(np.clip(v/v.max(),0,1))
    v=np.mean(o,0);v/=v.max();x=np.zeros((len(v),len(SHAPES)));x[:,0]=v;x[:,1]=v;x[:,2]=v*.12;return x
with get_context('fork').Pool(4) as p:films=p.map(go,sorted(glob.glob(sys.argv[1]+'/*.flv')))
N=next(n for _,_,n in films if n);z={a:b for a,b,_ in films if len(b)}
S={'blink':[blink([('1004_IEO_NEU_XX',11)]),blink([('1089_IEO_NEU_XX',10)]),blink([('1072_IEO_NEU_XX',50)])],
 'shout':[clip('1042_IEO_ANG_HI',10,62),clip('1064_IEO_ANG_HI',46,82),clip('1011_IEO_ANG_HI',12,64)],
 'pain':[clip('1026_IEO_DIS_HI',0,45,gain={'blinkL':1.5,'blinkR':1.5}),clip('1042_IEO_DIS_HI',10,50,gain={'blinkL':1.5,'blinkR':1.5}),clip('1027_IEO_DIS_HI',5,50,gain={'blinkL':1.5,'blinkR':1.5})],
 'aim':[clip('1042_IEO_ANG_HI',58,74,gain={'jawOpen':0,'smile':0,'upperUp':0,'lowerDown':0})],
 # for the cutscenes (player_acting.ts)
 'dread':[look('1061_IEO_FEA_HI',2,66,gain={'wide':9,'browInUp':1.1,'jawOpen':1})],
 'alarm':[look('1047_IEO_FEA_HI',2,46,gain={'wide':3,'browInUp':1.15,'jawOpen':.7})],
 'resolve':[clip('1042_IEO_ANG_HI',54,76,gain={'jawOpen':0,'smile':0,'upperUp':.3,'lowerDown':0,'press':2.2,'squint':1.9,'browDownL':1.3,'browDownR':1.3})]}
lines=[]
for k,v in S.items():
    lines.append(f'  {k}: [')
    for x in v:
        q=np.round(x*89).astype(int);lines.append('    "'+''.join(chr(c+35) if c+35!=92 else chr(125) for c in q.ravel())+'",');print(k,len(x),{s:round(float(m),2) for s,m in zip(SHAPES,x.max(0)) if m>.2})
    lines.append('  ],')
open(OUT,'w').write('''// Real faces: movements read off film of actors (CREMA-D, see docs/faces.md) by src/scripts/face/read-faces.py.
// GENERATED, never edit by hand. Thirty frames a second; each frame is one character per shape, "#" for 0 up to "|" for 1
// ("}" stands in for the backslash).
export const FACE_SHAPES = ['''+', '.join(f'"{s}"' for s in SHAPES)+'''] as const;
export const FACE_CLIPS: Record<"blink" | "shout" | "pain" | "aim" | "dread" | "alarm" | "resolve", string[]> = {
'''+'\n'.join(lines)+'\n};\n')
