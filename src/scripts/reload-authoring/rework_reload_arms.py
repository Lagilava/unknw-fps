"""Blender (headless): reworks the ARM motion of a reload clip on Pete so neither hand crosses the body.
  blender -b --python rework_reload_arms.py -- <base.glb> <out.glb>
The base glb comes from bank_to_glb.py. Per frame: the right (gun) hand's sideways excursion is compressed so the
gun stays in front of the chest; the left (magazine) hand follows it; targets are pushed out of the torso; each arm is
re-solved (two-bone, hand orientation kept) with the elbow swung around the shoulder-hand axis to clear the torso.
Edit the CONFIG block to tune the motion; re-run; re-import into the game with glb_to_bank.py."""
import bpy, re, sys
from mathutils import Vector, Matrix, Quaternion
args = sys.argv[sys.argv.index('--') + 1:]
src, dst = args[0], args[1]

CONFIG = dict(
    right_lateral_keep=0.0,   # fraction of the right hand's sideways excursion (beyond its hold position) that is kept
    hand_clear=0.37,           # wrist target stays this far from the spine line (m)
    elbow_clear=0.27,          # elbow / forearm-mid stay this far from the spine line (m)
    follow_range=0.40,         # left hand follows the right hand's shift when the hands are closer than this (m)
)

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
arm = next(o for o in bpy.data.objects if o.type == 'ARMATURE')
sc = bpy.context.scene
act = arm.animation_data.action
f0, f1 = int(act.frame_range[0]), int(act.frame_range[1])
BM = {re.sub(r'^mixamorig\d*:?', '', b.name): b.name for b in arm.pose.bones}
PB = lambda n: arm.pose.bones[BM[n]]
RIGHT_SIGN = -1.0   # right side is -X on this import (character faces -Y)

def smooth(t):
    t = max(0.0, min(1.0, t)); return t * t * (3 - 2 * t)

def seg_closest(p, a, b):
    ab = b - a; t = max(0.0, min(1.0, (p - a).dot(ab) / max(1e-9, ab.dot(ab)))); return a + ab * t

# ---- pass 1: record the original pose of every bone we touch --------------------------------------------------
orig = {}
for f in range(f0, f1 + 1):
    sc.frame_set(f); bpy.context.view_layer.update()
    orig[f] = {n: PB(n).matrix.copy() for n in ('Hips', 'Spine2', 'LeftArm', 'LeftForeArm', 'LeftHand', 'RightArm', 'RightForeArm', 'RightHand')}

# right hand hold position (first frame) defines "centre" for the lateral compression
hold = orig[f0]['RightHand'].translation - orig[f0]['Hips'].translation
hold_r = hold.x * RIGHT_SIGN

def clear_point(p, hips, chest, need):
    a, b = hips, chest + Vector((0, 0, .14))
    c = seg_closest(p, a, b); d = p - c
    if d.length >= need: return p
    if d.length < 1e-5: d = Vector((-RIGHT_SIGN, -1, 0))
    # push mostly FORWARD (character faces -Y), a little sideways: a sideways push is what swings the gun out to the right
    d.z = 0; d = d.normalized() * .35 + Vector((0, -1, 0)) * .65
    return c + d.normalized() * need

def rot_between(a, b):
    return a.rotation_difference(b)

def set_world(pb, M):
    pb.matrix = M; bpy.context.view_layer.update()

stats = dict(max_elbow_swing=0.0)
for f in range(f0, f1 + 1):
    sc.frame_set(f); bpy.context.view_layer.update()
    o = orig[f]; hips = o['Hips'].translation; chest = o['Spine2'].translation
    Rw0, Lw0 = o['RightHand'].translation.copy(), o['LeftHand'].translation.copy()
    # --- retarget the wrists ---
    rel = Rw0 - hips; r_lat = rel.x * RIGHT_SIGN
    new_lat = hold_r + (r_lat - hold_r) * CONFIG['right_lateral_keep']
    Rw1 = Rw0.copy(); Rw1.x = hips.x + new_lat * RIGHT_SIGN + (rel.x * 0)  # keep it relative to hips
    shift = Rw1 - Rw0
    w = 1.0 - smooth((Rw0 - Lw0).length / CONFIG['follow_range'])
    Lw1 = Lw0 + shift * w
    Rw1 = clear_point(Rw1, hips, chest, CONFIG['hand_clear'])
    Lw1 = clear_point(Lw1, hips, chest, CONFIG['hand_clear'])
    for side, W1 in (('Right', Rw1), ('Left', Lw1)):
        ua, fa, ha = PB(side + 'Arm'), PB(side + 'ForeArm'), PB(side + 'Hand')
        Mu, Mf, Mh = o[side + 'Arm'], o[side + 'ForeArm'], o[side + 'Hand']
        S, E0, W0 = Mu.translation, Mf.translation, Mh.translation
        l1, l2 = (E0 - S).length, (W0 - E0).length
        d = W1 - S; dist = d.length
        dist = max(abs(l1 - l2) + .01, min((l1 + l2) * .985, dist)); d.normalize()
        ax0 = (W0 - S).normalized()
        p0 = (E0 - S) - ax0 * (E0 - S).dot(ax0); p0 = p0.normalized() if p0.length > 1e-6 else Vector((0, 0, -1))
        p0 = rot_between(ax0, d) @ p0
        along = (l1 * l1 + dist * dist - l2 * l2) / (2 * dist); out = max(0.0, l1 * l1 - along * along) ** .5
        elbow = lambda pole: S + d * along + pole * out
        def clearance(e):
            c1 = (e - seg_closest(e, hips, chest + Vector((0, 0, .14)))).length
            m = (e + (S + d * dist)) * .5
            c2 = (m - seg_closest(m, hips, chest + Vector((0, 0, .14)))).length + .02
            return min(c1, c2)
        pole, best, best_s = p0, 0.0, clearance(elbow(p0))
        if best_s < CONFIG['elbow_clear']:
            side_v = d.cross(p0)
            import math
            done = False
            for step in range(1, 19):
                for sgn in (1, -1):
                    ang = sgn * step * math.pi / 18
                    pp = p0 * math.cos(ang) + side_v * math.sin(ang)
                    s = clearance(elbow(pp))
                    if s > best_s + 1e-4:
                        best_s, best, pole = s, ang, pp
                        if s >= CONFIG['elbow_clear']: done = True; break
                if done: break
        stats['max_elbow_swing'] = max(stats['max_elbow_swing'], abs(best))
        E1 = elbow(pole); W1s = S + d * dist
        # upper arm: rotate about the shoulder so S->E0 points at S->E1
        qd = rot_between((E0 - S).normalized(), (E1 - S).normalized())
        set_world(ua, Matrix.Translation(S) @ qd.to_matrix().to_4x4() @ Matrix.Translation(-S) @ Mu)
        # forearm: now at the solved elbow; rotate so elbow->wrist points at the target
        Ec, Wc = fa.matrix.translation.copy(), ha.matrix.translation.copy()
        qf = rot_between((Wc - Ec).normalized(), (W1s - Ec).normalized())
        set_world(fa, Matrix.Translation(Ec) @ qf.to_matrix().to_4x4() @ Matrix.Translation(-Ec) @ fa.matrix)
        # hand keeps its original world orientation, placed at the solved wrist
        Hm = Mh.to_3x3().to_4x4(); Hm.translation = fa.matrix.translation + (fa.matrix.to_3x3() @ Vector((0, 0, 0)))
        Hm.translation = ha.matrix.translation
        set_world(ha, Matrix.Translation(ha.matrix.translation) @ Mh.to_3x3().to_4x4())
        for pbn in (ua, fa, ha):
            pbn.keyframe_insert('rotation_quaternion', frame=f)
print('REWORK frames', f0, f1, 'max elbow swing rad %.2f' % stats['max_elbow_swing'])
bpy.ops.export_scene.gltf(filepath=dst, export_format='GLB', export_animations=True, export_apply=False)
print('REWORK wrote', dst)
