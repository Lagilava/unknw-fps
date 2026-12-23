"""Run from project root in Blender 5.3. Bake Pete and Parasite in original joint coordinates."""
import bpy, gzip, json, struct, re, math, copy, bisect
from pathlib import Path
from mathutils import Quaternion as Q, Vector as V, Matrix
from math import sin,cos,pi
out=Path('choreography').resolve()
bank=json.load(gzip.open(out/'base.gz'))
clips=bank['clips']
def glb(p):
    b=bytearray(Path(p).read_bytes())
    n=struct.unpack_from('<I',b,12)[0]
    return b,json.loads(b[20:20+n]),28+n
def name(s):return re.sub(r'^mixamorig\d*:?','',s.split('.')[0])
def q4(a):return Q((a[3],*a[:3])).normalized()
def xyz(q):return [round(v,7) for v in (q.x,q.y,q.z,q.w)]
def smooth(x):
    x=min(1,max(0,x));return x*x*(3-2*x)
def beat(t,a,b,c):return smooth((t-a)/(b-a))*smooth((c-t)/(c-b))
def value(track,t):
    ts=track['times'];v=track['values']
    i=max(0,bisect.bisect_right(ts,t)-1)
    q=q4(v[4*i:4*i+4])
    if i+1==len(ts): return q
    return q.slerp(q4(v[4*i+4:4*i+8]),max(0,(t-ts[i])/(ts[i+1]-ts[i])))
def rig(path):
    global arm,bones,rest,coords,nodes,sc
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc=bpy.context.scene;sc.render.fps=30;sc.frame_start=1
    bpy.ops.import_scene.gltf(filepath=str(Path(path).resolve()),bone_heuristic='BLENDER')
    arm=next(o for o in sc.objects if o.type=='ARMATURE')
    arm.animation_data_create()
    bones={name(b.name):b for b in arm.pose.bones}
    nodes=glb(path)[1]['nodes']
    rest={};coords={}
    def visit(i,r):
        n=nodes[i];k=name(n['name']);q=q4(n.get('rotation',[0,0,0,1]));r=r@q
        if k in bones:
            rest[k]=q
            coords[k]=r.inverted()@(arm.matrix_world@bones[k].bone.matrix_local).to_quaternion()
        for j in n.get('children',[]):visit(j,r)
    visit(0,Q((1,0,0),pi/2))
    print('RIG',path,len(rest),bones['Hips'].head,arm.scale,flush=True)
def local(k,q):return (coords[k].inverted()@rest[k].inverted()@q@coords[k]).normalized()
def game(k,q):return (rest[k]@coords[k]@q@coords[k].inverted()).normalized()
def action(label,tracks):
    act=bpy.data.actions.new(label);act.use_fake_user=True
    slot=act.slots.new('OBJECT',arm.name)
    bag=act.layers.new('Motion').strips.new(type='KEYFRAME').channelbag(slot,ensure=True)
    for k,(times,qs) in tracks.items():
        if k not in bones:continue
        arr=[]
        for q in qs:
            b=local(k,q)
            if arr and b.dot(arr[-1])<0:b.negate()
            arr.append(b)
        for j in range(4):
            fc=bag.fcurves.new(bones[k].path_from_id('rotation_quaternion'),index=j)
            fc.keyframe_points.add(len(arr))
            fc.keyframe_points.foreach_set('co',[v for t,b in zip(times,arr) for v in (1+t*30,b[j])])
            for key in fc.keyframe_points:key.interpolation='LINEAR'
            fc.update()
    arm.animation_data.action=act;arm.animation_data.action_slot=slot
    return act
def save(label,default):
    arm.animation_data.action=bpy.data.actions[default]
    sc.frame_end=math.ceil(arm.animation_data.action.frame_range[1])
    sc.frame_set(1)
    bpy.ops.object.select_all(action='DESELECT');arm.select_set(True);bpy.context.view_layer.objects.active=arm
    for screen in bpy.data.screens:
        for area in screen.areas:
            if area.type=='VIEW_3D':
                view=area.spaces.active.region_3d;view.view_location=(0,0,1);view.view_distance=3.1
                view.view_rotation=Q((1,0,0),1.43)@Q((0,1,0),.45)
    bpy.ops.wm.save_as_mainfile(filepath=str(out/(label+'.blend')),compress=True)
def tracks(c):return {name(t['name']):t for t in c['tracks'] if t['name'].endswith('.quaternion')}
rig('assets/Pete.glb')
# Width, height and extension at presentation, tilt, seat, rack, load depth.
profiles={
'pistol':(.064,.335,.385,.16,.69,.84,.13),
'akimbo':(.135,.325,.415,.105,.59,.91,.09),
'smg':(.075,.313,.405,.135,.79,.85,.115),
'rifle':(.098,.31,.365,.10,.76,.86,.145),
'shotgun':(.085,.29,.365,.16,.74,.88,.09),
'sniper':(.105,.30,.36,.085,.80,.89,.115),
'dmr':(.095,.32,.37,.105,.79,.86,.12),
'lmg':(.12,.275,.345,.145,.81,.9,.155),
'flak':(.11,.295,.35,.12,.79,.87,.15)}
def solve(side,goal,w,tilt):
    u,f,h=[bones[side+k] for k in ('Arm','ForeArm','Hand')]
    A,B,C=[b.head.copy() for b in (u,f,h)]
    l=(A-B).length;m=(B-C).length
    D=C.lerp(goal,w)-A
    d=min(l+m-.004,max(abs(l-m)+.004,D.length));D.normalize()
    x=(l*l-m*m+d*d)/(2*d)
    old=(B-A).normalized();p=V((-.64 if side=='Right' else .72,.18,-1))
    p=(p-D*p.dot(D)).normalized()
    base=(C-A).normalized().rotation_difference(D)@(B-A)
    base=(base-D*base.dot(D)).normalized()
    if base.length>.01:p=base.lerp(p,w).normalized()
    E=A+D*x+p*math.sqrt(max(0,l*l-x*x))
    ru=old.rotation_difference((E-A).normalized())
    rf=(C-B).normalized().rotation_difference((A+D*d-E).normalized())
    rh=Q((0,1,0),tilt*w)
    result={}
    for b,delta,parent in [(u,ru,Q()),(f,rf,ru),(h,rh,rf)]:
        k=name(b.name);rot=b.matrix.to_quaternion()
        result[k]=game(k,b.rotation_quaternion@rot.inverted()@parent.inverted()@delta@rot)
    return result
def write(c,k,times,qs):
    t=tracks(c)[k];t['times']=times;t['values']=[]
    last=None
    for q in qs:
        if last and last.dot(q)<0:q.negate()
        t['values'].extend(xyz(q));last=q
def rotations(c):
    return {k:(v['times'],[q4(v['values'][i:i+4]) for i in range(0,len(v['values']),4)]) for k,v in tracks(c).items() if k in bones}
src=copy.deepcopy(clips['reload'])
action('Source | reload',rotations(src))
sc.frame_set(1)
print('POSE',bones['Hips'].head,bones['Spine2'].head,bones['RightHand'].head,flush=True)

# The game overlays the torso on the moving pelvis. Author from the same ready stance.
ready=tracks(clips['idle'])
duration=src['duration'];N=110
times=[duration*i/N for i in range(N+1)]
reloads={}
for gun in profiles:
    key='reload_'+gun
    c=copy.deepcopy(src);c['name']=key;c.pop('uuid',None)
    if gun in ('pistol','akimbo','smg'):c=copy.deepcopy(clips[key])
    reloads[gun]=c
    clips[key]=c
    for k in ('Spine','Spine1','Spine2','Neck','Head'):
        qs=[]
        for i,ts in enumerate(times):
            t=i/N
            sweep=beat(t,0,.28,.87);seat=beat(t,profiles[gun][4]-.095,profiles[gun][4],profiles[gun][4]+.105)
            twist=(.085 if gun in ('pistol','smg') else .052)*sweep
            if gun=='akimbo':twist=.074*(beat(t,.02,.27,.59)-beat(t,.44,.71,.99))
            bow=(.074*sweep-.035*seat) if k in ('Neck','Head') else .033*sweep-.017*seat
            q=value(ready[k],0).slerp(value(tracks(src)[k],ts),.19)
            qs.append(q@Q((1,0,0),bow)@Q((0,1,0),twist*(-.8 if k in ('Neck','Head') else .67)))
        write(c,k,times,qs)
    action('Block '+gun,rotations(c))
for gun,(width,height,extension,cant,seat,rack,depth) in profiles.items():
    c=reloads[gun];act=bpy.data.actions['Block '+gun];arm.animation_data.action=act
    rows={}
    for i,ts in enumerate(times):
        sc.frame_set(i+1)
        t=i/N
        w=smooth(t/.185)*smooth((1-t)/.16)
        dip=beat(t,.09,.43,seat)
        hit=beat(t,seat-.095,seat,seat+.085)
        pull=beat(t,rack-.064,rack,rack+.087)
        cross=0
        if gun=='akimbo':
            cross=beat(t,.025,.29,.6)-beat(t,.44,.765,.985)
            hit=beat(t,.53,.61,.69)+beat(t,.85,.93,1)
        if gun=='shotgun':
            hit=sum(beat(t,s-.08,s,s+.07) for s in (.30,.52,.74))
            dip=sum(beat(t,s-.09,s,s+.08) for s in (.21,.43,.65))
        hip=bones['Hips'].head.copy()
        R=hip+V((-width+.026*dip+.035*cross,-extension+.032*dip-.022*hit+.043*pull,height-.035*dip+.024*hit-.019*pull+.028*cross))
        L=R+V((.087+.103*dip,-(.018 if gun=='pistol' else .134)+.062*pull,-.073-depth*dip+.026*hit))
        if gun=='akimbo':L=R+V((.246,-.036*cross,-.07*cross))
        if gun=='sniper':L.z+=.15*dip
        if gun in ('flak','lmg'):L.x+=.068*dip
        for side,pos,angle in [('Right',R,cant*(cross if gun=='akimbo' else 1)),('Left',L,-.09+.23*dip)]:
            for k,q in solve(side,pos,w,angle).items():rows.setdefault(k,[]).append(q)
    # Symmetric quaternion filtering preserves the strike frame and endpoint poses.
    for k,qs in rows.items():
        for _ in range(7 if k.endswith('Hand') else 4):
            qs=[qs[0]]+[q.slerp(qs[i-1].slerp(qs[i+1],.5),.5) for i,q in enumerate(qs[1:-1],1)]+[qs[-1]]
        write(c,k,times,qs)
    bpy.data.actions.remove(act,do_unlink=True)
    a=action('Reload | '+gun,rotations(c))
    for label,t in [('Present',.18),('Seat',seat),('Recover',rack)]:
        a.pose_markers.new(label).frame=1+round(t*N)
    print('BAKED',gun,flush=True)
# Secondary body motion, leaving ground contacts and authored root curves intact.
def polish(label,k,q,t,zombie=False):
    cycle=2*pi*t
    side=1 if k.startswith('Right') else -1
    x=y=z=0.
    if zombie:
        if label in ('attack','biting','biting (2)','neck bite'):
            index=['attack','biting','biting (2)','neck bite'].index(label)
            hit=[.41,.48,.36,.53][index]
            wind=beat(t,0,hit*.54,hit);strike=beat(t,hit*.62,hit,hit+.32)
            twist=[1,-1,.55,-.62][index]
            if k=='Spine2':x=.14*strike-.09*wind;y=twist*(.19*wind-.135*strike)
            if k=='Head':x=.12*wind-.09*strike;z=twist*.115*strike
            if k.endswith('Arm') and 'Fore' not in k:z=side*(.14*wind-.17*strike)*(1 if index==0 else .62)
        elif label in ('death','dying'):
            if k=='Head':z=(1 if label=='death' else -1)*.17*beat(t,.1,.39,.86)
            if k=='Spine1':y=.115*beat(t,.02,.32,.68)
        elif label=='scream':
            if k=='Head':x=-.23*beat(t,.1,.47,.99)
            if k.endswith('Shoulder'):z=side*.19*beat(t,.01,.33,.96)
        else:
            crawling='crawl' in label
            if k=='Spine1':y=.072*sin(cycle+.3);z=.042*sin(cycle)
            if k=='Head':x=.052*sin(2*cycle-.6);z=.065*cos(cycle-.3)
            if k.endswith('Shoulder'):x=side*(.044 if crawling else .082)*sin(cycle-.36)
    elif label=='idle':
        if k=='Spine2':x=.014*sin(cycle);y=.012*cos(cycle)
        if k=='Head':x=-.012*sin(cycle-.3)
    elif label=='fire':
        if k=='Spine2':x=-.058*beat(t,0,.12,.53)+.017*beat(t,.34,.56,1)
        if k=='RightShoulder':y=.07*beat(t,0,.11,.55)
    elif 'jump' in label.lower():
        if k=='Spine2':x=.058*beat(t,0,.21,.49)+.095*beat(t,.62,.84,1)
        if k=='Head':x=-.045*beat(t,.39,.69,1)
    elif label=='death':
        if k=='Neck':z=-.13*beat(t,.04,.3,.74)
    elif label not in ('fallenIdle','grabPistol'):
        gain=1 if 'sprint' in label.lower() or 'run' in label.lower() else .56
        if k=='Spine1':y=.038*gain*sin(cycle);z=.024*gain*cos(cycle)
        if k=='Spine2':x=.022*gain*sin(cycle*2-.45)
        if k=='Head':x=-.016*gain*sin(cycle*2-.82);y=-.03*gain*sin(cycle-.21)
        if k.endswith('Shoulder'):x=side*.032*gain*sin(cycle+.35)
    return (q@Q((1,0,0),x)@Q((0,1,0),y)@Q((0,0,1),z)).normalized()
for label,c in clips.items():
    if label.startswith('reload'):continue
    for k,track in tracks(c).items():
        if k not in ('Spine1','Spine2','Head','Neck','RightShoulder','LeftShoulder'):continue
        ts=track['times']
        if len(ts)<4:continue
        write(c,k,ts,[polish(label,k,value(track,t),t/c['duration']) for t in ts])
    action('Player | '+label,rotations(c))
save('Pete-Motion','Reload | pistol')
with gzip.open(out/'motion.gz','wt',compresslevel=7) as f:json.dump(bank,f,separators=(',',':'))
rig('assets/zombies/parasite_zombie.glb')
for file in out.glob('*.glb'):
    if file.stem=='parasite_zombie':continue
    label=file.stem.replace('zombie ','')
    raw,j,start=glb(file);anim=j['animations'][0];rows={}
    def acc(i):
        a=j['accessors'][i];v=j['bufferViews'][a['bufferView']]
        assert a['componentType']==5126 and 'byteStride' not in v
        return start+v.get('byteOffset',0)+a.get('byteOffset',0),a['count']
    for ch in anim['channels']:
        if ch['target']['path']!='rotation':continue
        k=name(j['nodes'][ch['target']['node']]['name'])
        s=anim['samplers'][ch['sampler']];p,n=acc(s['input']);v,m=acc(s['output']);assert n==m
        ts=struct.unpack_from('<%df'%n,raw,p);qs=[]
        for i,t in enumerate(ts):
            q=q4(struct.unpack_from('<4f',raw,v+16*i))
            r=polish(label,k,q,t/max(.001,ts[-1]),True)
            if r.dot(q)<0:r.negate()
            if abs(q.dot(r))<.9999999:struct.pack_into('<4f',raw,v+16*i,*xyz(r))
            qs.append(r)
        rows[k]=(ts,qs)
    action('Parasite | '+label,rows)
    (Path('assets/zombies')/file.name).write_bytes(raw)
save('Parasite-Motion','Parasite | attack')
print('DONE',flush=True)

