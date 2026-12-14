"""Blender (headless): authors a BESPOKE reload for one small gun (pistol | smg | akimbo) on Pete's rig.
  blender -b --python author_small_gun_reload.py -- <base.glb> <out.glb> <gun>
The base glb comes from bank_to_glb.py (the shared reload clip). Only the six arm tracks are replaced; spine/legs/hips keep
the base timing. Hand targets are keyed in hips space (right/up/forward, metres): the gun hand holds the gun close to the
body's centre line, in front of the chest, and the support hand works on the magazine from the LEFT of the gun, so neither
hand ever crosses the torso. Each arm is solved two-bone per frame with the elbow swung around the shoulder-wrist axis
until it clears the torso. Edit PROFILES to retune a gun; re-run; bake with glb_to_bank.py <glb> reload_<gun>."""
import bpy, re, sys, math
from mathutils import Vector, Matrix
args = sys.argv[sys.argv.index('--') + 1:]
src, dst, gun = args[0], args[1], args[2]

# (t, (right, up, forward)) in metres relative to the hips; None = keep the base clip's own pose at that end.
# 'rel' waypoints for the support hand are relative to the gun hand: (right, up, forward).
PROFILES = {
    'pistol': dict(
        R=[(0, None), (.14, (.08, .30, .42)), (.40, (.09, .29, .43)), (.62, (.09, .27, .42)), (.74, (.09, .29, .39)),
           (.82, (.09, .29, .42)), (1, None)],
        L=[(0, None), (.145, ('rel', -.07, -.10, -.01)), (.30, ('rel', -.12, -.12, -.03)), (.45, ('rel', -.07, -.10, -.01)),
           (.80, ('rel', -.07, -.10, -.01)), (1, None)]),
    'smg': dict(
        R=[(0, None), (.14, (.03, .30, .41)), (.40, (.04, .28, .42)), (.62, (.04, .27, .41)), (.72, (.04, .28, .37)),
           (.80, (.04, .29, .41)), (1, None)],
        L=[(0, None), (.145, ('rel', -.06, -.09, .07)), (.30, ('rel', -.12, -.12, .02)), (.45, ('rel', -.06, -.09, .07)),
           (.72, ('rel', -.08, -.08, .12)), (.80, ('rel', -.06, -.09, .07)), (1, None)]),
    'akimbo': dict(
        R=[(0, None), (.15, (.07, .29, .39)), (.30, (.07, .26, .39)), (.50, (.07, .29, .39)), (.85, (.07, .29, .39)), (1, None)],
        L=[(0, None), (.15, ('rel', -.17, 0, .0)), (.55, ('rel', -.17, -.03, .0)), (.75, ('rel', -.17, 0, .0)), (.85, ('rel', -.17, 0, .0)), (1, None)]),
}[gun]
CLEAR = dict(hand=.33, elbow=.27 if gun == 'pistol' else .25)

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
arm = next(o for o in bpy.data.objects if o.type == 'ARMATURE')
sc = bpy.context.scene
act = arm.animation_data.action
f0, f1 = int(act.frame_range[0]), int(act.frame_range[1])
BM = {re.sub(r'^mixamorig\d*:?', '', b.name): b.name for b in arm.pose.bones}
PB = lambda n: arm.pose.bones[BM[n]]
smooth = lambda t: (lambda x: x * x * (3 - 2 * x))(max(0.0, min(1.0, t)))
def seg_closest(p, a, b):
    ab = b - a; t = max(0.0, min(1.0, (p - a).dot(ab) / max(1e-9, ab.dot(ab)))); return a + ab * t
def rot_between(a, b): return a.rotation_difference(b)
def set_world(pb, M): pb.matrix = M; bpy.context.view_layer.update()
def to_world(hips, r, u, f): return Vector((hips.x - r, hips.y - f, hips.z + u))   # right = -X, forward = -Y on this import

orig = {}
for f in range(f0, f1 + 1):
    sc.frame_set(f); bpy.context.view_layer.update()
    orig[f] = {n: PB(n).matrix.copy() for n in ('Hips', 'Spine2', 'LeftArm', 'LeftForeArm', 'LeftHand', 'RightArm', 'RightForeArm', 'RightHand')}

def pos_for(which, t, f):
    hips = orig[f]['Hips'].translation
    wps = PROFILES[which]
    def key_pos(wt, w):
        ff = f0 + int(round(wt * (f1 - f0)))
        h = orig[ff]['Hips'].translation
        if w is None:
            return orig[ff][('Right' if which == 'R' else 'Left') + 'Hand'].translation - h + hips
        if w[0] == 'rel':
            rp = R_interp(wt)   # world offset from the gun hand: right = -X, forward = -Y
            return rp + Vector((-w[1], -w[3], w[2]))
        return to_world(hips, *w)
    for (t0, w0), (t1, w1) in zip(wps, wps[1:]):
        if t0 <= t <= t1:
            a, b = key_pos(t0, w0), key_pos(t1, w1)
            return a.lerp(b, smooth((t - t0) / max(1e-9, t1 - t0)))
    return key_pos(1, wps[-1][1])

def R_interp(wt):
    f = f0 + int(round(wt * (f1 - f0))); return pos_for('R', wt, f)

stats = dict(max_swing=0.0)
for f in range(f0, f1 + 1):
    sc.frame_set(f); bpy.context.view_layer.update()
    t = (f - f0) / max(1, (f1 - f0))
    o = orig[f]; hips = o['Hips'].translation; chest = o['Spine2'].translation
    Rt = pos_for('R', t, f); Lt = pos_for('L', t, f)
    for side, W1 in (('Right', Rt), ('Left', Lt)):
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
            return min(c1, (m - seg_closest(m, hips, chest + Vector((0, 0, .14)))).length + .02)
        pole, best, best_s = p0, 0.0, clearance(elbow(p0))
        if best_s < CLEAR['elbow']:
            side_v = d.cross(p0); done = False
            for step in range(1, 19):
                for sgn in (1, -1):
                    ang = sgn * step * math.pi / 18
                    pp = p0 * math.cos(ang) + side_v * math.sin(ang); s = clearance(elbow(pp))
                    if s > best_s + 1e-4:
                        best_s, best, pole = s, ang, pp
                        if s >= CLEAR['elbow']: done = True; break
                if done: break
        stats['max_swing'] = max(stats['max_swing'], abs(best))
        E1 = elbow(pole); W1s = S + d * dist
        qd = rot_between((E0 - S).normalized(), (E1 - S).normalized())
        set_world(ua, Matrix.Translation(S) @ qd.to_matrix().to_4x4() @ Matrix.Translation(-S) @ Mu)
        Ec, Wc = fa.matrix.translation.copy(), ha.matrix.translation.copy()
        qf = rot_between((Wc - Ec).normalized(), (W1s - Ec).normalized())
        set_world(fa, Matrix.Translation(Ec) @ qf.to_matrix().to_4x4() @ Matrix.Translation(-Ec) @ fa.matrix)
        set_world(ha, Matrix.Translation(ha.matrix.translation) @ Mh.to_3x3().to_4x4())
        for pbn in (ua, fa, ha): pbn.keyframe_insert('rotation_quaternion', frame=f)
print('AUTHOR', gun, 'frames', f0, f1, 'max elbow swing %.2f' % stats['max_swing'])
bpy.ops.export_scene.gltf(filepath=dst, export_format='GLB', export_animations=True, export_apply=False)
print('AUTHOR wrote', dst)
