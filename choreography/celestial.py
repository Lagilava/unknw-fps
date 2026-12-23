import bpy,json
from pathlib import Path
root=Path.cwd()
bpy.ops.wm.open_mainfile(filepath=str(root/'assets/models/celestial.blend'))
sc=bpy.context.scene
sc.render.fps=60;sc.frame_start=1;sc.frame_end=43
profiles={
'Storm Warden':[(0,0,0,0),(4,-.22,.052,.082),(10,-.135,-.025,.06),(21,.072,-.045,-.05),(33,-.018,.01,.015),(42,0,0,0)],
'Blink Seraph':[(0,0,0,0),(3,-.125,.24,.085),(8,-.08,.087,.02),(14,.045,-.105,-.035),(22,-.014,.035,.01),(31,0,0,0),(42,0,0,0)],
'Null Cherub':[(0,0,0,0),(5,.09,-.026,-.08),(12,-.19,.02,.13),(20,-.12,.046,.055),(32,.04,-.02,-.045),(42,0,0,0)]}
data=[]
for index,(label,keys) in enumerate(profiles.items()):
    col=bpy.data.collections[label]
    parts=list(col.objects)
    ctrls=[]
    for i,part in enumerate(['Spine','Bank','Head']):
        ctrl=bpy.data.objects.new(label+' | '+part,None);col.objects.link(ctrl)
        ctrl.empty_display_size=.12;ctrl.location=((index-1)*3.5,0,.62 if i==2 else 0)
        if i:
            ctrl.parent=ctrls[-1];ctrl.location.x=0
        ctrls.append(ctrl)
        for key in keys:
            axis=1 if i==1 else 0
            ctrl.rotation_euler[axis]=key[i+1]
            ctrl.keyframe_insert(data_path='rotation_euler',index=axis,frame=1+key[0])
        fc=ctrl.animation_data.action.layers[0].strips[0].channelbags[0].fcurves[0]
        for k in fc.keyframe_points:k.handle_left_type=k.handle_right_type='AUTO_CLAMPED'
        fc.update()
    sc.frame_set(1)
    for part in parts:
        if 'joint' not in part:continue
        parent=ctrls[2 if part['joint']=='head' else 1]
        part.parent=parent;part.matrix_parent_inverse=parent.matrix_world.inverted()
    frames=[]
    for f in range(1,44):
        sc.frame_set(f)
        frames.extend(round(ctrl.rotation_euler[1 if i==1 else 0],5) for i,ctrl in enumerate(ctrls))
    data.append(frames)
sc.frame_set(1)
bpy.ops.wm.save_as_mainfile(filepath=str(root/'choreography/Celestial-Motion.blend'),compress=True)
(root/'src/modules/celestial_motion.ts').write_text('// Sampled at 60 Hz from Celestial-Motion.blend. Pitch, bank, head recoil.\nexport const celestialMotion = '+json.dumps(data)+';\n')
