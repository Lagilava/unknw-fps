from pathlib import Path
import bpy, math
root=Path.cwd()
for path in ['choreography/Pete-Motion.blend','choreography/Parasite-Motion.blend','choreography/Celestial-Motion.blend','assets/models/weapons/pistol-reload.blend','assets/models/weapons/akimbo-reload.blend']:
    bpy.ops.wm.open_mainfile(filepath=str(root/path))
    actions=list(bpy.data.actions)
    assert actions
    if 'Pete-' in path:assert len([a for a in actions if a.name.startswith('Reload |')])==9
    if 'Parasite-' in path:assert len(actions)==12
    for f in (1,18,36):
        bpy.context.scene.frame_set(f)
        for o in bpy.context.scene.objects:
            assert all(math.isfinite(x) for row in o.matrix_world for x in row)
            if o.type=='ARMATURE':
                assert all(math.isfinite(x) for b in o.pose.bones for row in b.matrix for x in row)
    print('VERIFIED',path,len(actions),flush=True)
