"""Real folds for the crew's clothes: the shirt and trousers are cut a little too big, dropped on the body in Blender's
cloth solver, and left to hang. Used by build-site-crew.py; nothing here is drawn by hand.

split(F, UV, n): the same faces cut finer. drape(...): where every point of the finer garment comes to rest."""
import numpy as np
import bpy


def split(V, F, UV, rounds):
    """Each triangle into four, `rounds` times. The first len(V) points stay where they are in the list."""
    for _ in range(rounds):
        edges = np.sort(np.concatenate([F[:, [0, 1]], F[:, [1, 2]], F[:, [2, 0]]]), 1)
        uniq, inv = np.unique(edges, axis=0, return_inverse=True); inv = inv.ravel() + len(V); n = len(F)
        a, b, c = inv[:n], inv[n:2 * n], inv[2 * n:]
        V = np.concatenate([V, (V[uniq[:, 0]] + V[uniq[:, 1]]) / 2])
        F, old, U = np.concatenate([np.stack([F[:, 0], a, c], 1), np.stack([a, F[:, 1], b], 1), np.stack([c, b, F[:, 2]], 1), np.stack([a, b, c], 1)]), F, UV
        u, v, w = U[:, 0], U[:, 1], U[:, 2]; uv, vw, wu = (u + v) / 2, (v + w) / 2, (w + u) / 2
        UV = np.concatenate([np.stack([u, uv, wu], 1), np.stack([uv, v, vw], 1), np.stack([wu, vw, w], 1), np.stack([uv, vw, wu], 1)])
    return V, F, UV


def drape(body, body_faces, cloth, cloth_faces, pinned, spare=.07, stiff=1.5, weight=.3, frames=45, gap=.004):
    """`body` holds still, `cloth` is cut `spare` too big and settles on it. `pinned`: 0 to 1 per point."""
    scene = bpy.data.scenes.new("drape"); view = scene.view_layers[0]
    def mesh(name, V, F):
        me = bpy.data.meshes.new(name); me.from_pydata(V.tolist(), [], F.tolist()); me.update()
        ob = bpy.data.objects.new(name, me); scene.collection.objects.link(ob); return ob
    solid = mesh("solid", body, body_faces); solid.modifiers.new("hit", "COLLISION"); solid.collision.thickness_outer = gap; solid.collision.cloth_friction = 12
    used, inv = np.unique(cloth_faces, return_inverse=True)
    ob = mesh("cloth", cloth[used], inv.reshape(-1, 3)); hold = ob.vertex_groups.new(name="hold")
    for i, p in enumerate(pinned[used]):
        if p > .01: hold.add([i], float(p), "REPLACE")
    mod = ob.modifiers.new("cloth", "CLOTH"); s = mod.settings; s.quality = 7; s.mass = weight; s.air_damping = 2
    s.tension_stiffness = s.compression_stiffness = 25; s.shear_stiffness = 8; s.bending_stiffness = stiff; s.bending_damping = 2
    s.tension_damping = s.compression_damping = s.shear_damping = 8
    s.shrink_min = -spare; s.vertex_group_mass = "hold"; s.pin_stiffness = 1
    c = mod.collision_settings; c.collision_quality = 3; c.distance_min = gap; c.use_self_collision = False
    mod.point_cache.frame_end = frames; scene.frame_end = frames
    with bpy.context.temp_override(scene=scene, view_layer=view):
        for f in range(1, frames + 1): scene.frame_set(f)
    done = ob.evaluated_get(view.depsgraph).data; out = cloth.copy(); co = np.empty(len(used) * 3); done.vertices.foreach_get("co", co); out[used] = co.reshape(-1, 3)
    bpy.data.scenes.remove(scene)
    return out
