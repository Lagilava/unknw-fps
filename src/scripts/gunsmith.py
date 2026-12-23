"""Shared modelling and texture-baking kit for the UNKNW weapons (Blender 5.3).

Everything is written in game coordinates: X to the muzzle, Y up, Z to the
shooter's right. Parts are bevelled extrusions and lathes. finish() joins them,
unwraps one atlas, bakes colour / occlusion-roughness-metal / normal maps
(edge wear, grime and surface grain included), then splits the mesh again per
moving pivot, so a finished gun is one material and one draw call per pivot.
"""
import bpy, math, sys
from math import pi, cos, sin
from pathlib import Path
from mathutils import Matrix, Vector

OUT = Path(__file__).resolve().parents[2] / 'assets' / 'models' / 'weapons'
TO_BLENDER = Matrix(((1,0,0,0),(0,0,-1,0),(0,1,0,0),(0,0,0,1)))   # (x,y,z) -> (x,-z,y)
TEX = 512 if '--draft' in sys.argv else 1024
MATS = {}

def xyz(x, y, z): return Vector((x, -z, y))

# ── materials ──────────────────────────────────────────────────────────────
# colour, metal, roughness, edge wear, worn colour, grain scale, grain strength
SURFACES = {
    'steel':   ((.035,.037,.041), .85, .40, .60, (.36,.36,.37), 160, .10),
    'coat':    ((.060,.064,.070), .35, .52, .55, (.33,.33,.34), 220, .14),
    'polymer': ((.026,.027,.029), .00, .74, .28, (.10,.10,.105), 260, .45),
    'rubber':  ((.014,.014,.015), .00, .90, .10, (.05,.05,.05), 200, .35),
    'bright':  ((.23,.23,.24),    .95, .30, .30, (.65,.65,.66), 120, .05),
    'black':   ((.006,.006,.007), .20, .80, .00, (.02,.02,.02), 100, .00),
    'glass':   ((.010,.030,.045), .60, .07, .00, (.01,.03,.04), 10, .00),
    'brass':   ((.55,.33,.10),    .95, .30, .25, (.80,.55,.22), 90, .04),
    'red':     ((.23,.012,.010),  .00, .48, .20, (.50,.10,.07), 90, .08),
    'mark':    ((.52,.52,.50),    .00, .60, .00, (.5,.5,.5), 60, .00),
    'accent':  ((.78,.19,.018),   .00, .50, .25, (.3,.3,.3), 90, .05),
}

def surface(name, **over):
    """Material whose emission carries baked channels; `over` recolours a kit entry."""
    key = name + repr(sorted(over.items()))
    if key in MATS: return MATS[key]
    c, metal, rough, wear, worn, gscale, gstr = SURFACES[name]
    c = over.get('color', c); rough = over.get('rough', rough); wear = over.get('wear', wear)
    metal = over.get('metal', metal); worn = over.get('worn', worn)
    m = bpy.data.materials.new(name); m.use_nodes = True
    m.diffuse_color = (*c, 1)
    t = m.node_tree; N = t.nodes; L = t.links
    N.clear()
    def node(kind, **kw):
        n = N.new(kind)
        for k, v in kw.items(): setattr(n, k, v)
        return n
    def math_(op, a, b=None, clamp=False):
        n = node('ShaderNodeMath', operation=op, use_clamp=clamp)
        for i, v in enumerate((a, b)):
            if v is None: continue
            if isinstance(v, (int, float)): n.inputs[i].default_value = v
            else: L.new(v, n.inputs[i])
        return n.outputs[0]
    def ramp(v, lo, hi):
        n = node('ShaderNodeMapRange', interpolation_type='SMOOTHSTEP')
        L.new(v, n.inputs['Value']); n.inputs['From Min'].default_value = lo; n.inputs['From Max'].default_value = hi
        return n.outputs[0]
    def mix(f, a, b):
        n = node('ShaderNodeMix', data_type='RGBA')
        for s, v in ((n.inputs[0], f), (n.inputs[6], a), (n.inputs[7], b)):
            if isinstance(v, (int, float)): s.default_value = v
            elif isinstance(v, tuple): s.default_value = (*v, 1)
            else: L.new(v, s)
        return n.outputs[2]
    pos = node('ShaderNodeNewGeometry')
    def noise(scale, detail=4, stretch=None):
        n = node('ShaderNodeTexNoise'); n.inputs['Scale'].default_value = scale; n.inputs['Detail'].default_value = detail
        v = pos.outputs['Position']
        if stretch:
            mp = node('ShaderNodeMapping'); mp.inputs['Scale'].default_value = stretch
            L.new(v, mp.inputs['Vector']); v = mp.outputs[0]
        L.new(v, n.inputs['Vector']); return n.outputs[0]
    bev = node('ShaderNodeBevel', samples=8); bev.inputs['Radius'].default_value = .009
    dot = node('ShaderNodeVectorMath', operation='DOT_PRODUCT')
    L.new(bev.outputs[0], dot.inputs[0]); L.new(pos.outputs['True Normal'], dot.inputs[1])
    ao = node('ShaderNodeAmbientOcclusion', samples=16); ao.inputs['Distance'].default_value = .11
    occ = ramp(ao.outputs['AO'], .05, .95)
    broad, fine = noise(9, 5), noise(55, 6)
    # Bare metal shows on proud edges, broken up by noise and never down in a recess.
    edge = ramp(math_('SUBTRACT', 1.0, dot.outputs['Value']), .015, .16)
    worn_mask = math_('MULTIPLY', edge, ramp(math_('ADD', math_('MULTIPLY', broad, .6), math_('MULTIPLY', fine, .4)), .40, .62))
    worn_mask = math_('MULTIPLY', math_('MULTIPLY', worn_mask, occ), wear)
    # Long fine handling scratches along the gun.
    scratch = math_('MULTIPLY', ramp(noise(30, 2, (.12, 2.2, 2.2)), .70, .76), .22 * wear)
    worn_mask = math_('MAXIMUM', worn_mask, math_('MULTIPLY', scratch, occ))
    tone = mix(ramp(broad, .25, .75), tuple(v*.78 for v in c), tuple(min(1, v*1.22) for v in c))
    base = mix(worn_mask, tone, worn)
    base = mix(math_('MULTIPLY', math_('SUBTRACT', 1.0, occ), .62), base, tuple(v*.22 for v in c))
    r = math_('ADD', rough - .08, math_('MULTIPLY', fine, .16), True)
    r = math_('ADD', r, math_('MULTIPLY', math_('SUBTRACT', 1.0, occ), .22), True)
    r = math_('SUBTRACT', r, math_('MULTIPLY', worn_mask, .14), True)
    met = math_('MAXIMUM', metal, math_('MULTIPLY', worn_mask, .9 if name not in ('polymer','rubber','red') else 0.0))
    orm = node('ShaderNodeCombineColor')
    L.new(occ, orm.inputs[0]); L.new(r, orm.inputs[1]); L.new(met, orm.inputs[2])
    em_c = node('ShaderNodeEmission', name='bake_color'); L.new(base, em_c.inputs[0])
    em_o = node('ShaderNodeEmission', name='bake_orm'); L.new(orm.outputs[0], em_o.inputs[0])
    pbr = node('ShaderNodeBsdfPrincipled', name='bake_normal')
    if gstr:
        b = node('ShaderNodeBump'); b.inputs['Strength'].default_value = gstr; b.inputs['Distance'].default_value = .002
        L.new(noise(gscale, 2), b.inputs['Height']); L.new(b.outputs[0], pbr.inputs['Normal'])
    node('ShaderNodeOutputMaterial', name='out')
    node('ShaderNodeTexImage', name='target')
    MATS[key] = m
    return m

# ── geometry ───────────────────────────────────────────────────────────────
def link(name, mesh, mat, parent, smooth=38):
    mesh.materials.clear(); mesh.materials.append(mat if not isinstance(mat, str) else surface(mat))
    origin = parent['origin'] if parent else (0, 0, 0)
    mesh.transform(TO_BLENDER @ Matrix.Translation(-Vector(origin)))
    o = bpy.data.objects.new(name, mesh); bpy.context.collection.objects.link(o)
    o.parent = parent
    mesh.polygons.foreach_set('use_smooth', [True]*len(mesh.polygons))
    mesh.set_sharp_from_angle(angle=math.radians(smooth))
    return o

def fillet(pts, r, seg=3):
    """Round every corner of a polygon by up to r (per-point radius as a third value)."""
    out = []; n = len(pts)
    for i, p in enumerate(pts):
        rad = p[2] if len(p) > 2 else r
        a, b, c = Vector(pts[i-1][:2]), Vector(p[:2]), Vector(pts[(i+1) % n][:2])
        u, v = a-b, c-b
        if rad <= 0 or u.length < 1e-6 or v.length < 1e-6: out.append(tuple(b)); continue
        d = min(rad, u.length*.45, v.length*.45)
        s, e = b+u.normalized()*d, b+v.normalized()*d
        for k in range(seg+1):
            t = k/seg; q = s*(1-t)**2 + b*2*t*(1-t) + e*t*t; out.append(tuple(q))
    return out

def _extrude(outline, holes, depth, bevel, steps=1):
    cu = bpy.data.curves.new('outline', 'CURVE'); cu.dimensions = '2D'; cu.fill_mode = 'BOTH'
    for ring in [outline, *holes]:
        sp = cu.splines.new('POLY'); sp.points.add(len(ring)-1); sp.use_cyclic_u = True
        for p, q in zip(sp.points, ring): p.co = (q[0], q[1], 0, 1)
    bevel = min(bevel, depth*.49)
    cu.extrude = depth/2-bevel; cu.bevel_depth = bevel; cu.offset = -bevel; cu.bevel_resolution = steps-1
    o = bpy.data.objects.new('tmp', cu); bpy.context.collection.objects.link(o)
    me = bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    bpy.data.objects.remove(o); bpy.data.curves.remove(cu)
    import bmesh
    bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=.00005)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(me); bm.free()
    return me

def side(name, pts, depth, mat, parent=None, z=0, bevel=.006, r=.006, holes=(), steps=2, warp=None):
    """Extrude a side-view outline (x,y) across the gun."""
    me = _extrude(fillet(pts, r), [fillet(h, .006) if len(h) < 9 else h for h in holes], depth, bevel, steps)
    me.transform(Matrix.Translation((0, 0, z)))
    if warp:
        for v in me.vertices: v.co = warp(*v.co)
    return link(name, me, mat, parent)

def bar(name, section, x0, x1, mat, parent=None, bevel=.004, r=.004, holes=(), y=0, z=0, steps=1):
    """Extrude a (z,y) cross-section along the barrel."""
    me = _extrude(fillet(section, r), holes, abs(x1-x0), bevel, steps)
    me.transform(Matrix(((0,0,1,(x0+x1)/2),(0,1,0,y),(-1,0,0,z),(0,0,0,1))))
    return link(name, me, mat, parent)

def box(name, size, pos, mat, parent=None, bevel=.004, steps=1):
    w, h = size[0]/2, size[1]/2
    return side(name, [(-w+pos[0],-h+pos[1]),(w+pos[0],-h+pos[1]),(w+pos[0],h+pos[1]),(-w+pos[0],h+pos[1])],
                size[2], mat, parent, pos[2], bevel, 0, steps=steps)

def lathe(name, profile, pos, mat, parent=None, axis='x', seg=24, smooth=38):
    """Revolve [(distance along axis, radius)...]; a hollow muzzle just folds the profile back inside."""
    verts, faces = [], []
    for a, r in profile:
        for i in range(seg):
            t = 2*pi*i/seg; verts.append((a, max(r, 1e-4)*cos(t), max(r, 1e-4)*sin(t)))
    for j in range(len(profile)-1):
        for i in range(seg):
            k = (i+1) % seg; faces.append((j*seg+i, j*seg+k, (j+1)*seg+k, (j+1)*seg+i))
    for j in (0, len(profile)-1):
        if profile[j][1] > 1e-3: faces.append(tuple(range(j*seg, (j+1)*seg)))
    me = bpy.data.meshes.new(name); me.from_pydata(verts, [], faces)
    import bmesh
    bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=.0003)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(me); bm.free()
    turn = {'x': Matrix(), 'y': Matrix.Rotation(pi/2, 4, 'Z'), 'z': Matrix.Rotation(-pi/2, 4, 'Y')}[axis]
    me.transform(Matrix.Translation(pos) @ turn)
    return link(name, me, mat, parent, smooth)

def tube(name, r, x0, x1, y, mat, parent=None, z=0, seg=24, chamfer=.004, bore=0):
    p = [(x0, r-chamfer), (x0+chamfer, r), (x1-chamfer, r), (x1, r-chamfer)]
    if bore: p += [(x1, bore), (x1-.05, bore), (x1-.05, 0)]
    return lathe(name, p, (0, y, z), mat, parent, 'x', seg)

def screw(x, y, z, r=.0085, parent=None, mat='bright'):
    s = 1 if z > 0 else -1
    lathe('Screw head', [(-.004*s, r), (.002*s, r), (.0035*s, r*.8)], (x, y, z), mat, parent, 'z', 12)
    lathe('Hex socket', [(0, r*.45), (.0042*s, r*.45)], (x, y, z), 'black', parent, 'z', 6)

def text(body, x, y, z, size, mat='mark', parent=None):
    cu = bpy.data.curves.new('mark', 'FONT'); cu.body = body; cu.size = size; cu.resolution_u = 1; cu.extrude = .0004
    cu.align_x = 'CENTER'; cu.align_y = 'CENTER'
    o = bpy.data.objects.new('tmp', cu); bpy.context.collection.objects.link(o)
    me = bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    bpy.data.objects.remove(o)
    if z < 0: me.transform(Matrix.Rotation(pi, 4, 'Y'))
    me.transform(Matrix.Translation((x, y, z)))
    return link('Marking', me, mat, parent)

def slot(x0, x1, y, h):
    """Stadium outline for a lightening cut."""
    r = h/2; out = []
    for cx, a0 in ((x1-r, -pi/2), (x0+r, pi/2)):
        out += [(cx+r*cos(a0+pi*k/5), y+r*sin(a0+pi*k/5)) for k in range(6)]
    return out

def circle(x, y, r, n=14): return [(x+r*cos(2*pi*i/n), y+r*sin(2*pi*i/n)) for i in range(n)]

def pivot(name, pos):
    o = bpy.data.objects.new(name, None); bpy.context.collection.objects.link(o)
    o.location = xyz(*pos); o['origin'] = pos
    return o

# ── common furniture ───────────────────────────────────────────────────────
def rail(x0, x1, y, mat='steel', width=.052, parent=None):
    """Picatinny strip sitting on y."""
    bar('Rail bed', [(-width*.36,0),(width*.36,0),(width*.36,.008),(width/2,.014),(-width/2,.014),(-width*.36,.008)], x0, x1, mat, parent, .001, 0, y=y)
    n = max(2, round((x1-x0)/.030)); pitch = (x1-x0)/n; w = width/2
    for i in range(n):
        c = x0+(i+.5)*pitch
        bar('Rail lug', [(-w,.013),(w,.013),(w,.018),(w*.72,.026),(-w*.72,.026),(-w,.018)], c-pitch*.29, c+pitch*.29, mat, parent, .0012, 0, y=y)

def grip(x, y, mat='polymer', depth=.074, h=.265, rake=.075):
    """Swept pistol grip; (x,y) is the top centre."""
    def swell(px, py, pz):
        t = max(0, min(1, (y-py)/h)); return Vector((px, py, pz*(1-.13*sin(pi*min(1, t*1.9))*(t < .53)+.05*(t > .6))))
    side('Grip', [(x+.054,y+.01),(x+.040,y-.035,.02),(x+.034,y-.075,.02),(x+.012-rake*.5,y-h*.62,.05),(x+.018-rake,y-h+.012,.012),
                  (x+.004-rake,y-h,.01),(x-.098-rake*.72,y-h+.014,.014),(x-.084-rake*.5,y-h*.66,.05),(x-.050,y-.085,.05),(x-.070,y-.030,.022),(x-.066,y+.01)],
         depth, mat, None, 0, .020, .01, steps=4, warp=swell)
    for s in (-1, 1):
        for i in range(7):
            t = .40+i*.068; cx = x-.026-rake*t*.95; cy = y-h*t
            side('Grip stipple bar', [(cx-.022,cy-.005),(cx+.022,cy+.001),(cx+.022,cy+.008),(cx-.022,cy+.002)], .005, 'rubber', None, s*depth*.470, .0015, .002, steps=1)
    side('Grip cap', [(x+.020-rake,y-h+.010),(x+.012-rake,y-h-.008),(x-.092-rake*.72,y-h+.004),(x-.094-rake*.72,y-h+.020)], depth*.86, 'black', None, 0, .004, .004)

def trigger(x, y, w=.145, h=.085, mat='steel'):
    side('Trigger guard', [(x-w*.45,y+.01),(x+w*.55,y+.01),(x+w*.55,y-h*.50,.03),(x+w*.38,y-h,.03),(x-w*.38,y-h,.02),(x-w*.45,y-h*.8,.01)],
         .030, mat, None, 0, .004, .01, holes=[[(x-w*.36,y-.002),(x+w*.46,y-.002),(x+w*.46,y-h*.46),(x+w*.33,y-h+.012),(x-w*.32,y-h+.012),(x-w*.36,y-h*.75)]])
    side('Trigger', [(x-.012,y+.004),(x+.012,y+.004),(x+.006,y-.028,.02),(x+.013,y-.058,.006),(x+.002,y-.060,.004),(x-.010,y-.030,.02)], .014, 'bright', None, 0, .003, .004)

def bore(x, y, r, z=0):
    lathe('Bore', [(0, r), (.0006, r)], (x, y, z), 'black', None, 'x', 20)

def reflex(x, y, s=1, mat='coat'):
    """Hooded reflex sight with a real window; y = top of the rail."""
    box('Sight base', (.125*s,.024*s,.060*s), (x, y+.012*s, 0), mat, None, .004)
    bar('Sight hood', [(-.038*s,0),(.038*s,0),(.040*s,.062*s),(.028*s,.078*s),(-.028*s,.078*s),(-.040*s,.062*s)], x-.048*s, x+.052*s, mat, None, .003, .008*s,
        holes=[[(-.029*s,.011*s),(.029*s,.011*s),(.031*s,.058*s),(.022*s,.069*s),(-.022*s,.069*s),(-.031*s,.058*s)]], y=y+.020*s, steps=2)
    bar('Lens', [(-.030*s,.010*s),(.030*s,.010*s),(.031*s,.059*s),(.022*s,.070*s),(-.022*s,.070*s),(-.031*s,.059*s)], x+.030*s, x+.034*s, 'glass', None, .0005, .002, y=y+.020*s)
    lathe('Brightness dial', [(0,.013*s),(.010*s,.013*s),(.012*s,.011*s)], (x-.010*s, y+.052*s, .038*s), 'steel', None, 'z', 14)
    screw(x+.045*s, y+.012*s, .031*s, .008*s); screw(x-.045*s, y+.012*s, .031*s, .008*s)

def scope(x0, x1, y, r=.030, bell=.047, eye=.040, mount_y=.12, mat='coat'):
    L = x1-x0
    lathe('Scope body', [(0,eye*.80),(.003,eye*.96),(.012,eye),(L*.15,eye),(L*.17,eye*.93),(L*.24,r),(L*.70,r),(L*.80,bell*.93),(L*.82,bell),(L-.004,bell),(L,bell*.96),(L,bell*.86),(L-.030,bell*.82)], (x0,y,0), mat, None, 'x', 28)
    lathe('Eyepiece shade', [(0,eye*.82),(.001,eye*.82),(.012,eye*.74)], (x0-.0005,y,0), 'black', None, 'x', 24)
    lathe('Ocular lens', [(0,eye*.74),(.001,eye*.70)], (x0-.001,y,0), 'glass', None, 'x', 24)
    lathe('Objective lens', [(-.001,bell*.80),(.004,bell*.6),(.006,0)], (x1-.026,y,0), 'glass', None, 'x', 24)
    for i in range(12):
        t = 2*pi*i/12
        box('Zoom ring rib', (L*.055,.004,.005), (x0+L*.105, y+cos(t)*(eye+.001), sin(t)*(eye+.001)), 'rubber', None, .001)
    m = (x0+x1)/2-L*.03
    lathe('Turret saddle', [(-.036,r*1.03),(-.030,r*1.16),(.030,r*1.16),(.036,r*1.03)], (m,y,0), mat, None, 'x', 24)
    for ax, pos in (('y',(m,y+r,0)),('z',(m,y,r))):
        lathe('Turret', [(0,r*.62),(.012,r*.62),(.013,r*.74),(.034,r*.74),(.038,r*.66)], pos, 'steel', None, ax, 18)
        lathe('Turret index', [(.0145,r*.755),(.0175,r*.755)], pos, 'mark', None, ax, 18)
    for mx in (x0+L*.31, x0+L*.645):
        lathe('Scope ring', [(-.016,r),(-.016,r*1.22),(.016,r*1.22),(.016,r)], (mx,y,0), 'steel', None, 'x', 24)
        side('Ring foot', [(mx-.024,mount_y),(mx+.024,mount_y),(mx+.016,y-r*.9),(mx-.016,y-r*.9)], .046, 'steel', None, 0, .003, .003)
        for s in (-1, 1): screw(mx, y+.002, s*(r*1.22), .006)
        screw(mx, mount_y+.010, .023, .008)

def box_magazine(base, w, h, depth, curve=0., mat='polymer', lean=0., ribs=5):
    """Detachable magazine around its pivot; `curve` pushes the foot forward."""
    m = pivot('ReloadMagazine', base); bx, by, _ = base; top, bot = by+h*.60, by-h*.46
    n = 7; front, back = [], []
    for i in range(n+1):
        t = i/n; y = top+(bot-top)*t; off = curve*t*t+lean*t
        front.append((bx+w/2+off, y, .004)); back.append((bx-w/2+off, y, .004))
    side('Magazine body', front+back[::-1], depth, mat, m, 0, .007, .004)
    for s in (-1, 1):
        for i in range(ribs):
            t = .34+i*.60/ribs; y = top+(bot-top)*t; off = curve*t*t+lean*t
            side('Magazine rib', [(bx-w*.40+off,y-.007),(bx+w*.40+off,y-.007),(bx+w*.40+off,y+.007),(bx-w*.40+off,y+.007)], .005, mat, m, s*depth/2, .002, .003, steps=1)
    off = curve+lean
    side('Magazine floorplate', [(bx-w*.56+off,bot-.022),(bx+w*.60+off,bot-.022+curve*.10),(bx+w*.58+off,bot+.008+curve*.10),(bx-w*.54+off,bot+.008)], depth*1.14, 'rubber', m, 0, .005, .006)
    # Loaded rounds are visible when the magazine leaves the well.
    for k in (0, 1):
        lathe('Top round', [(-w*.40,.011),(w*.12,.011),(w*.18,.007),(w*.42,.002)], (bx, top+.004-k*.006, (k-.5)*.018), 'brass', m, 'x', 10)
    return m

def handguard(x0, x1, y, h, w, mat='coat', slots=5, slot_h=.022, c=.018, row=None):
    """Free-float tube of eight faces; side faces carry real through-slots."""
    t = .007; row = y if row is None else row
    pitch = (x1-x0-.04)/slots if slots else 0
    cuts = [slot(x0+.02+i*pitch+pitch*.12, x0+.02+(i+1)*pitch-pitch*.12, row, slot_h) for i in range(slots)]
    for s in (-1, 1):
        side('Handguard side', [(x0,y-h+c),(x1,y-h+c),(x1,y+h-c),(x0,y+h-c)], t, mat, None, s*(w-t/2), .0015, .004, holes=cuts, steps=1)
        for v in (-1, 1):
            bar('Handguard facet', [(s*w,v*(h-c)),(s*(w-c),v*h),(s*(w-c-.004),v*(h-t)),(s*(w-t),v*(h-c-.002))], x0, x1, mat, None, .001, 0, y=y)
    for v in (-1, 1): side('Handguard face', [(x0,y+v*h),(x1,y+v*h),(x1,y+v*(h-t)),(x0,y+v*(h-t))], 2*(w-c)+.002, mat, None, 0, .0015, 0, steps=1)

def brake(x0, x1, r, y, ports=3, mat='steel', hole=.014):
    lathe('Muzzle device', [(0,r*.86),(.006,r),(x1-x0-.006,r),(x1-x0,r*.9),(x1-x0,hole),(x1-x0-.03,hole)], (x0,y,0), mat)
    bore(x1-.028, y, hole)
    for i in range(ports):
        px = x0+(i+.75)*(x1-x0)/(ports+.6)
        for s in (-1, 1): box('Gas port', ((x1-x0)/(ports+.6)*.42, r*.95, .004), (px, y, s*r*.985), 'black', None, .001)
        box('Top port', ((x1-x0)/(ports+.6)*.42, .004, r*.8), (px, y+r*.985, 0), 'black', None, .001)

# ── animation ──────────────────────────────────────────────────────────────
def key(o, frame, position, scale=None):
    o.location = xyz(*position); o.keyframe_insert('location', frame=frame, group='Reload')
    if scale is not None: o.scale = (scale,)*3; o.keyframe_insert('scale', frame=frame, group='Reload')

def swap(m, base, style='down'):
    """Magazine leaves, is exchanged at the support palm, and seats again."""
    x, y, z = base
    if style == 'side':
        sx = -.02 if x > 0 else .26
        poses = [(1,x,y,z),(13,x,y,z),(39,x+sx*.65,y-.12,z-.10),(51,x+sx,y-.18,z-.20),(58,x+sx,y-.18,z-.20),(80,x,y,z),(100,x,y,z)]
    else:
        poses = [(1,x,y,z),(15,x,y,z),(39,x+.06,y-.25,z-.08),(51,x+.12,y-.30,z-.16),(59,x+.12,y-.30,z-.16),(80,x,y,z),(100,x,y,z)]
    poses.insert(-2, (71, x+.18*(poses[-3][1]-x), y+.34*(poses[-3][2]-y), z-.024))
    for f, px, py, pz in poses:
        key(m, f, (px, py, pz))
        m.rotation_euler.y = {39:.075,51:.14,58:.11,59:.11,71:.035,80:-.012}.get(f, 0); m.keyframe_insert('rotation_euler', frame=f)
    m.rotation_euler.y = 0; m.keyframe_insert('rotation_euler', frame=85)

def cycle(o, travel, first=74, peak=84, last=94):
    x, y, z = o['origin']
    for f, d in ((1,0),(first,0),(peak,travel),(last,0),(100,0)): key(o, f, (x+d, y, z))

# ── assembly ───────────────────────────────────────────────────────────────
def begin():
    bpy.ops.wm.read_factory_settings(use_empty=True); MATS.clear()
    s = bpy.context.scene; s.render.fps = 60; s.frame_start, s.frame_end = 1, 100
    bpy.context.preferences.filepaths.save_version = 0

def finish(kind):
    s = bpy.context.scene; s.frame_set(1)
    dest = OUT if '--out' not in sys.argv else Path(sys.argv[sys.argv.index('--out')+1])
    dest.mkdir(parents=True, exist_ok=True)
    bpy.ops.wm.save_as_mainfile(filepath=str(dest/f'{kind}-reload.blend'), compress=True, copy=True)
    pivots = [o for o in s.objects if o.type == 'EMPTY']
    parts = [o for o in s.objects if o.type == 'MESH']
    # Tag every face with its pivot, bake the whole gun as one mesh at rest.
    for p in pivots: p.scale = (1, 1, 1)
    bpy.context.view_layer.update()
    bpy.ops.object.select_all(action='DESELECT')
    for o in parts: o.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]; bpy.ops.object.convert(target='MESH')
    for o in parts:
        a = o.data.attributes.new('part', 'INT', 'FACE'); v = pivots.index(o.parent)+1 if o.parent else 0
        a.data.foreach_set('value', [v]*len(o.data.polygons))
        w = o.parent.matrix_world.copy() if o.parent else Matrix(); o.parent = None; o.matrix_world = Matrix(); o.data.transform(w)
    bpy.ops.object.select_all(action='DESELECT')
    for o in parts: o.select_set(True)
    gun = bpy.context.view_layer.objects.active = parts[0]
    bpy.ops.object.join()
    gun.name = 'Weapon'
    mod = gun.modifiers.new('n', 'WEIGHTED_NORMAL'); mod.keep_sharp = True; bpy.ops.object.modifier_apply(modifier='n')
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(60), island_margin=.0025, area_weight=.3)
    bpy.ops.object.mode_set(mode='OBJECT')
    s.render.engine = 'CYCLES'; s.cycles.device = 'CPU'; s.cycles.samples = 12; s.cycles.use_denoising = False
    s.world = bpy.data.worlds.new('w'); s.render.bake.margin = 5
    images = {}
    for ch in ('color', 'orm', 'normal'):
        img = images[ch] = bpy.data.images.new(f'{kind}-{ch}', TEX, TEX, alpha=False)
        img.colorspace_settings.name = 'sRGB' if ch == 'color' else 'Non-Color'
        for m in gun.data.materials:
            t = m.node_tree; t.nodes['target'].image = img; t.nodes.active = t.nodes['target']
            t.links.new(t.nodes['bake_'+ch].outputs[0], t.nodes['out'].inputs[0])
        bpy.ops.object.bake(type='NORMAL' if ch == 'normal' else 'EMIT')
        img.pack()
    fin = bpy.data.materials.new(kind.capitalize()+' finish'); fin.use_nodes = True
    N, L = fin.node_tree.nodes, fin.node_tree.links; b = N['Principled BSDF']
    def tex(ch): n = N.new('ShaderNodeTexImage'); n.image = images[ch]; return n.outputs[0]
    L.new(tex('color'), b.inputs['Base Color'])
    sep = N.new('ShaderNodeSeparateColor'); L.new(tex('orm'), sep.inputs[0]); L.new(sep.outputs[1], b.inputs['Roughness']); L.new(sep.outputs[2], b.inputs['Metallic'])
    nm = N.new('ShaderNodeNormalMap'); L.new(tex('normal'), nm.inputs['Color']); L.new(nm.outputs[0], b.inputs['Normal'])
    gun.data.materials.clear(); gun.data.materials.append(fin)
    gun.data.polygons.foreach_set('material_index', [0]*len(gun.data.polygons))
    # Split back into the static gun and one mesh per moving pivot.
    import bmesh
    import numpy as np
    part = np.zeros(len(gun.data.polygons), int); gun.data.attributes['part'].data.foreach_get('value', part)
    made = []
    for v in range(len(pivots)+1):
        if not (part == v).any(): continue
        o = gun.copy(); o.data = gun.data.copy(); s.collection.objects.link(o)
        bm = bmesh.new(); bm.from_mesh(o.data); bm.faces.ensure_lookup_table()
        bmesh.ops.delete(bm, geom=[bm.faces[i] for i in np.nonzero(part != v)[0]], context='FACES'); bm.to_mesh(o.data); bm.free()
        o.name = o.data.name = 'Receiver' if v == 0 else pivots[v-1].name+' mesh'
        if v:
            o.data.transform(pivots[v-1].matrix_world.inverted()); o.parent = pivots[v-1]
        made.append(o)
    bpy.data.objects.remove(gun)
    s.frame_set(1)
    bpy.ops.object.select_all(action='DESELECT')
    for o in made+pivots: o.select_set(True)
    bpy.ops.export_scene.gltf(filepath=str(dest/f'{kind}-reload.glb'), export_format='GLB', use_selection=True, export_animations=True,
                              export_apply=True, export_image_format='WEBP', export_image_quality=86, export_attributes=False, export_extras=False)
    print('BUILT', kind, sum(len(p.vertices)-2 for o in made for p in o.data.polygons), 'triangles')
