"""Shapes real props are made of: castings turned on a lathe, bent tube, bevelled plate, smooth pressings, cloth and text.

Used by build-furniture.py (the street), site_plant.py (the building site) and build-player-pack.py.
Needs `pip install bpy numpy embreex`. Metres, Y up, front towards +Z, standing on y = 0. Blender does the bevels, the
smoothing and the normals; everything ends up as plain arrays, with the shade between parts baked into the paint."""
import math, json, struct
import numpy as np
import bpy, bmesh
from mathutils import Matrix, Vector, noise

def srgb(h): c = np.array([(h >> s & 255) / 255 for s in (16, 8, 0)]); return np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4)
def turn(rx=0, ry=0, rz=0): return Matrix.Rotation(ry, 3, "Y") @ Matrix.Rotation(rx, 3, "X") @ Matrix.Rotation(rz, 3, "Z")

class Forge:
    """One prop. `mat` is any name: the game maps names to its materials. light = fewer sides on small round things and square edges on small boxes."""
    def __init__(s, seed=1, light=False): s.light = light; s.parts = []; s.rng = np.random.default_rng(seed); s.frames = [Matrix.Identity(4)]
    # A local frame: with f.at((x, y, z), ry=...):
    def at(s, p=(0, 0, 0), rx=0, ry=0, rz=0, k=1.):
        f = s
        class Frame:
            def __enter__(_): f.frames.append(f.frames[-1] @ (Matrix.Translation(p) @ turn(rx, ry, rz).to_4x4() @ (Matrix.Diagonal((*k, 1)) if isinstance(k, tuple) else Matrix.Scale(k, 4))))
            def __exit__(_, *a): f.frames.pop()
        return Frame()

    def take(s, bm, col, mat, sharp=38, uv=1., jitter=.05, face=None):
        """Finish one part: weld, orient, smooth up to `sharp` degrees, box-map in metres."""
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        if face and sum((q.normal * q.calc_area() for q in bm.faces), Vector()).dot(Vector(face)) < 0: bmesh.ops.reverse_faces(bm, faces=bm.faces)  # an open sheet: which side shows
        bm.transform(s.frames[-1])
        if s.frames[-1].determinant() < 0: bmesh.ops.reverse_faces(bm, faces=bm.faces)
        me = bpy.data.meshes.new("part"); bm.to_mesh(me); bm.free()
        me.shade_smooth(); me.set_sharp_from_angle(angle=math.radians(sharp)); me.calc_loop_triangles()
        L = len(me.loops); vi = np.empty(L, int); me.loops.foreach_get("vertex_index", vi); V = np.empty(len(me.vertices) * 3); me.vertices.foreach_get("co", V); P = V.reshape(-1, 3)[vi]
        N = np.empty(L * 3); me.corner_normals.foreach_get("vector", N); N = N.reshape(-1, 3); T = np.empty(len(me.loop_triangles) * 3, int); me.loop_triangles.foreach_get("loops", T); T = T.reshape(-1, 3)
        a = np.abs(N); UV = np.where((a[:, 1] > np.maximum(a[:, 0], a[:, 2]))[:, None], P[:, [0, 2]], np.where((a[:, 0] > a[:, 2])[:, None], P[:, [2, 1]], P[:, [0, 1]])) * uv
        C = srgb(col) if isinstance(col, int) else np.asarray(col, float); C = np.tile(C * s.rng.uniform(1 - jitter, 1 + jitter), (L, 1))
        s.parts.append([P, N, UV, C, T, mat]); bpy.data.meshes.remove(me); return s

    def box(s, c, size, col, mat="Enamel", r=.008, seg=None, rx=0, ry=0, rz=0, taper=1., **k):
        """`c` is its centre. `taper` narrows the top."""
        seg = seg or (2 if r > .009 else 1); bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1)
        for v in bm.verts:
            f = taper if v.co.y > 0 else 1.; v.co = Vector((v.co.x * size[0] * f, v.co.y * size[1], v.co.z * size[2] * f))
        r = min(r, min(size) * .45)
        if s.light: seg = 1; r = 0 if min(size) < .055 or r < .008 else r
        if r > 0: bmesh.ops.bevel(bm, geom=list(bm.edges), offset=r, segments=seg, profile=.6, affect="EDGES", clamp_overlap=True)
        bm.transform(Matrix.Translation(c) @ turn(rx, ry, rz).to_4x4()); return s.take(bm, col, mat, **k)

    def lathe(s, profile, col, mat="Enamel", seg=24, at=(0, 0, 0), axis="y", flute=None, ry=0, **k):
        """`profile` is [(radius, along)], bottom to top, closed at both ends. flute = (count, depth, from, to)."""
        bm = bmesh.new(); rings = []
        if s.light: seg = min(seg, max(8, int(max(p[0] for p in profile) * 44) + 6)) if not flute else seg
        for r, y in profile:
            ring = []
            for i in range(seg):
                a = i / seg * math.tau; q = r
                if flute and flute[2] <= y <= flute[3]: q = r * (1 - flute[1] * (.5 + .5 * math.cos(a * flute[0])))
                ring.append(bm.verts.new((q * math.sin(a), y, q * math.cos(a))))
            rings.append(ring)
        for A, B in zip(rings, rings[1:]):
            for i in range(seg): j = (i + 1) % seg; bm.faces.new((A[i], A[j], B[j], B[i]))
        bm.faces.new(rings[0][::-1]); bm.faces.new(rings[-1]); bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
        m = {"y": Matrix.Identity(3), "z": turn(math.pi / 2), "x": turn(0, 0, -math.pi / 2)}[axis] if isinstance(axis, str) else Vector((0, 1, 0)).rotation_difference(Vector(axis)).to_matrix()
        bm.transform(Matrix.Translation(at) @ turn(0, ry).to_4x4() @ m.to_4x4()); return s.take(bm, col, mat, **k)

    def tube(s, pts, r, col, mat="Enamel", seg=8, smooth=0, section=None, up=None, **k):
        """A bent bar through `pts`. `section` = its outline [(x, y)] instead of a circle; r may be a list. smooth = steps between points."""
        if s.light: seg = min(seg, 5 if max(np.atleast_1d(r)) < .013 else 6 if max(np.atleast_1d(r)) < .03 else 9); smooth = min(smooth, 2)
        pts = [Vector(p) for p in pts]; rs = list(r) if isinstance(r, (list, tuple)) else [r] * len(pts)
        if smooth:
            q, qr = [], []
            for i in range(len(pts) - 1):
                a, b, c, d = pts[max(i - 1, 0)], pts[i], pts[i + 1], pts[min(i + 2, len(pts) - 1)]
                for j in range(smooth):
                    t = j / smooth; q.append(.5 * ((2 * b) + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3)); qr.append(rs[i] + (rs[i + 1] - rs[i]) * t)
            pts, rs = q + [pts[-1]], qr + [rs[-1]]
        out = section or [(math.cos(i / seg * math.tau), math.sin(i / seg * math.tau)) for i in range(seg)]
        bm = bmesh.new(); rings = []; n = None
        for i, p in enumerate(pts):
            d = (pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]).normalized()
            if n is None: g = Vector(up) if up else (Vector((0, 1, 0)) if abs(d.y) < .9 else Vector((0, 0, 1))); n = g
            n = (n - d * n.dot(d)).normalized(); b = d.cross(n); rings.append([bm.verts.new(p + (b * x + n * y) * rs[i]) for x, y in out])
        for A, B in zip(rings, rings[1:]):
            for i in range(len(out)): j = (i + 1) % len(out); bm.faces.new((A[i], A[j], B[j], B[i]))
        bm.faces.new(rings[0][::-1]); bm.faces.new(rings[-1]); return s.take(bm, col, mat, **k)

    def plate(s, outline, depth, col, mat="Enamel", r=.004, seg=None, at=(0, 0, 0), rx=0, ry=0, rz=0, **k):
        """A flat outline [(x, y)] given `depth` (centred on z = 0) and rounded edges."""
        seg = seg or (2 if r > .009 else 1)
        if s.light: seg = 1; r = 0 if r < .006 else r
        bm = bmesh.new(); vs = [bm.verts.new((x, y, -depth / 2)) for x, y in outline]; f = bm.faces.new(vs)
        e = bmesh.ops.extrude_face_region(bm, geom=[f]); bmesh.ops.translate(bm, verts=[g for g in e["geom"] if isinstance(g, bmesh.types.BMVert)], vec=(0, 0, depth))
        if r > 0: rim = [g for g in bm.edges if all(abs(abs(v.co.z) - depth / 2) < 1e-6 for v in g.verts) and g.verts[0].co.z * g.verts[1].co.z > 0]; bmesh.ops.bevel(bm, geom=rim, offset=r, segments=seg, profile=.6, affect="EDGES", clamp_overlap=True)
        bm.transform(Matrix.Translation(at) @ turn(rx, ry, rz).to_4x4()); return s.take(bm, col, mat, **k)

    def skin(s, sections, col, mat="Enamel", close=True, caps=True, levels=0, crease=0, **k):
        """A surface through sections of equally many points. levels = Catmull-Clark smoothing."""
        bm = bmesh.new(); R = [[bm.verts.new(p) for p in sec] for sec in sections]; m = len(R[0])
        for A, B in zip(R, R[1:]):
            for i in range(m if close else m - 1): j = (i + 1) % m; bm.faces.new((A[i], A[j], B[j], B[i]))
        if caps and close: bm.faces.new(R[0][::-1]); bm.faces.new(R[-1])
        if levels: bm = s.smooth(bm, levels)
        return s.take(bm, col, mat, **k)

    def smooth(s, bm, levels, crease=()):
        me = bpy.data.meshes.new("cage"); bm.to_mesh(me); bm.free(); ob = bpy.data.objects.new("cage", me); bpy.context.collection.objects.link(ob)
        m = ob.modifiers.new("s", "SUBSURF"); m.levels = m.render_levels = levels
        if crease: a = me.attributes.new("crease_edge", "FLOAT", "EDGE"); a.data.foreach_set("value", crease)
        ev = ob.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh(); out = bmesh.new(); out.from_mesh(ev); bpy.data.objects.remove(ob); bpy.data.meshes.remove(me); return out

    def soft(s, c, size, col, mat="Enamel", puff=.35, levels=2, sag=0, folds=0, seed=0, **k):
        """A filled thing: a bag, a cushion, a pressed hood. `puff` 0 = nearly a box, 1 = an egg."""
        bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1); bmesh.ops.subdivide_edges(bm, edges=list(bm.edges), cuts=2, use_grid_fill=True)
        for v in bm.verts:
            p = v.co * 2; q = p.normalized() * 1.15; v.co = (p * (1 - puff) + q * puff) * .5
        bm = s.smooth(bm, levels)
        for v in bm.verts:
            p = v.co.copy(); e = noise.noise(p * 5 + Vector((seed * 7.1, seed, 0))) * .6 + noise.noise(p * 11 + Vector((seed, 0, seed * 3.3))) * .4
            v.co = Vector((p.x * size[0], p.y * size[1], p.z * size[2])) + v.normal * e * folds - Vector((0, sag * (p.x * p.x + p.z * p.z), 0))
        bm.transform(Matrix.Translation(c)); return s.take(bm, col, mat, sharp=70, **k)

    def bolts(s, n, ring, y, r=.011, h=.012, col=0x6e6a62, mat="Alloy", at=(0, 0, 0), axis="y", phase=0, seg=6):
        for i in range(n):
            a = (i + phase) / n * math.tau; u, v = ring * math.sin(a), ring * math.cos(a)
            p = {"y": (u, y, v), "z": (u, v, y), "x": (y, u, v)}[axis]; s.lathe([(r, 0), (r, h * .7), (r * .7, h)], col, mat, seg, tuple(np.add(p, at)), axis, sharp=25)
        return s

    def text(s, words, at, high, col, mat="Enamel", deep=.002, rx=0, ry=0):
        cu = bpy.data.curves.new("t", "FONT"); cu.body, cu.align_x, cu.align_y = words, "CENTER", "CENTER"; cu.size, cu.extrude, cu.resolution_u = high * 1.4, 0 if deep < .0025 else deep / 2, 1
        ob = bpy.data.objects.new("t", cu); bpy.context.collection.objects.link(ob); bpy.context.view_layer.update()
        me = ob.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh(); bm = bmesh.new(); bm.from_mesh(me); bpy.data.objects.remove(ob); bpy.data.curves.remove(cu)
        bm.transform(Matrix.Translation(at) @ turn(rx, ry).to_4x4()); return s.take(bm, col, mat, face=tuple(turn(rx, ry) @ Vector((0, 0, 1))) if deep < .0025 else None)

    # ── out ─────────────────────────────────────────────────────────────────
    def arrays(s): return s.parts
    def shade(s, rays=48, far=.7, floor=True, least=.3):
        """Darkens each corner by how closed in it is, counting the ground."""
        from embreex import rtcore_scene as rtcs
        from embreex.mesh_construction import TriangleMesh
        tri = [p[0][p[4]] for p in s.parts]
        if floor: tri.append(np.array([[[-9, 0, -9], [-9, 0, 9], [9, 0, 9]], [[-9, 0, -9], [9, 0, 9], [9, 0, -9]]], float))
        sc = rtcs.EmbreeScene(); TriangleMesh(sc, np.concatenate(tri).astype(np.float32)); rng = np.random.default_rng(3)
        for q in s.parts:
            key, inv = np.unique(np.round(np.c_[q[0], q[1]], 4), axis=0, return_inverse=True); inv = inv.ravel(); p, n = key[:, :3], key[:, 3:]
            t = np.cross(n, np.where(np.abs(n[:, 2:]) < .9, [[0, 0, 1.]], [[1., 0, 0]])); t /= np.maximum(np.linalg.norm(t, axis=1, keepdims=True), 1e-9); b = np.cross(n, t); open_ = np.zeros(len(p))
            for k in range(rays):
                u = (k + rng.random(len(p))) / rays; a = rng.random(len(p)) * math.tau; r = np.sqrt(u)[:, None]
                d = t * r * np.cos(a)[:, None] + b * r * np.sin(a)[:, None] + n * np.sqrt(1 - u)[:, None]
                open_ += np.clip(sc.run((p + n * .004).astype(np.float32), d.astype(np.float32), query="DISTANCE") / far, 0, 1) ** .55
            q[3] = q[3] * (least + (1 - least) * open_ / rays)[inv][:, None]
        return s
    def triangles(s): return sum(len(p[4]) for p in s.parts)

def write(path, props, extras=None):
    """One GLB: a node per prop, a mesh per material under it (<prop>_<material>)."""
    blob, views, acc, meshes, nodes, mats, roots = bytearray(), [], [], [], [], [], []
    def put(a, comp, typ, target, norm=False, mm=False):
        while len(blob) % 4: blob.append(0)
        views.append(dict(buffer=0, byteOffset=len(blob), byteLength=a.nbytes, target=target)); blob.extend(a.tobytes())
        d = dict(bufferView=len(views) - 1, componentType=comp, count=a.size if typ == "SCALAR" else len(a), type=typ)
        if norm: d["normalized"] = True
        if mm: d.update(min=a.min(0).tolist(), max=a.max(0).tolist())
        acc.append(d); return len(acc) - 1
    for name, f in props.items():
        kids = []; total = 0
        for mat in dict.fromkeys(p[5] for p in f.parts):
            group = [p for p in f.parts if p[5] == mat]; base = np.cumsum([0] + [len(p[0]) for p in group])
            P, N, U, C = (np.concatenate([p[i] for p in group]) for i in range(4)); I = np.concatenate([p[4] + b for p, b in zip(group, base)])
            key, first, inv = np.unique(np.round(np.c_[P, N, U, C], 4), axis=0, return_index=True, return_inverse=True); I = inv.ravel()[I]; P, N, U, C = P[first], N[first], U[first], C[first]; I = I[(I[:, 0] != I[:, 1]) & (I[:, 1] != I[:, 2]) & (I[:, 0] != I[:, 2])]; total += len(I)
            if mat not in mats: mats.append(mat)
            prim = dict(attributes=dict(POSITION=put(P.astype("<f4"), 5126, "VEC3", 34962, mm=True), NORMAL=put(N.astype("<f4"), 5126, "VEC3", 34962), TEXCOORD_0=put(U.astype("<f4"), 5126, "VEC2", 34962),
                        COLOR_0=put(np.round(np.c_[np.clip(C, 0, 1), np.ones(len(C))] * 65535).astype("<u2"), 5123, "VEC4", 34962, True)), indices=put(I.astype("<u4").ravel(), 5125, "SCALAR", 34963), mode=4, material=mats.index(mat))
            meshes.append(dict(name=f"{name}_{mat}", primitives=[prim])); nodes.append(dict(name=f"{name}_{mat}", mesh=len(meshes) - 1)); kids.append(len(nodes) - 1)
        nodes.append(dict(name=name, children=kids)); roots.append(len(nodes) - 1); print(f"{name:12s} {total:6d} triangles  {[p for p in dict.fromkeys(q[5] for q in f.parts)]}")
    doc = dict(asset=dict(version="2.0", generator="prop_forge.py"), scene=0, scenes=[dict(nodes=roots, **(dict(extras=extras) if extras else {}))], nodes=nodes, meshes=meshes, materials=[dict(name=m, pbrMetallicRoughness=dict(metallicFactor=0, roughnessFactor=.7)) for m in mats],
               accessors=acc, bufferViews=views, buffers=[dict(byteLength=len(blob))])
    js = json.dumps(doc, separators=(",", ":")).encode(); js += b" " * (-len(js) % 4); blob.extend(b"\0" * (-len(blob) % 4))
    with open(path, "wb") as f: f.write(struct.pack("<4sII", b"glTF", 2, 28 + len(js) + len(blob)) + struct.pack("<I4s", len(js), b"JSON") + js + struct.pack("<I4s", len(blob), b"BIN\0") + blob)
