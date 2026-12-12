"""Writes an authored copy of a Mixamo clip glb: takes <base clip glb> and replaces its Left/Right Arm, ForeArm and Hand
rotation channels with those from the Blender-exported <reworked.glb> (rework_reload_arms.py).
  python glb_to_player_clip.py <base.glb> <reworked.glb> <out.glb>"""
import json, struct, sys, re
import numpy as np
base, reworked, out = sys.argv[1:4]
def read(p):
    r = open(p, 'rb').read(); jl = struct.unpack('<I', r[12:16])[0]; j = json.loads(r[20:20 + jl])
    bl = struct.unpack('<I', r[20 + jl:24 + jl])[0]; return j, bytearray(r[28 + jl:28 + jl + bl])
bj, bb = read(base); rj, rb = read(reworked)
norm = lambda s: re.sub(r'^mixamorig\d*:?', '', s)
ARM = re.compile(r'^(Left|Right)(Arm|ForeArm|Hand)$')
def acc(j, b, i):
    a = j['accessors'][i]; v = j['bufferViews'][a['bufferView']]; n = {'SCALAR': 1, 'VEC4': 4, 'VEC3': 3}[a['type']]
    return np.frombuffer(b, dtype='<f4', count=a['count'] * n, offset=v.get('byteOffset', 0) + a.get('byteOffset', 0)).reshape(-1, n)
new = {}
ra = rj['animations'][0]
for ch in ra['channels']:
    nm = norm(rj['nodes'][ch['target']['node']]['name'])
    if ch['target']['path'] == 'rotation' and ARM.match(nm):
        s = ra['samplers'][ch['sampler']]; new[nm] = (acc(rj, rb, s['input'])[:, 0].copy(), acc(rj, rb, s['output']).copy())
def add(arr, typ):
    global bb
    while len(bb) % 4: bb.append(0)
    off = len(bb); d = arr.astype('<f4').tobytes(); bb += d
    bj['bufferViews'].append({'buffer': 0, 'byteOffset': off, 'byteLength': len(d)})
    a = {'bufferView': len(bj['bufferViews']) - 1, 'componentType': 5126, 'count': len(arr), 'type': typ}
    if typ == 'SCALAR': a['min'] = [float(arr.min())]; a['max'] = [float(arr.max())]
    bj['accessors'].append(a); return len(bj['accessors']) - 1
anim = bj['animations'][0]; done = 0
for ch in anim['channels']:
    nm = norm(bj['nodes'][ch['target']['node']]['name'])
    if ch['target']['path'] == 'rotation' and nm in new:
        t, q = new[nm]; s = anim['samplers'][ch['sampler']]
        s['input'] = add(t, 'SCALAR'); s['output'] = add(q, 'VEC4'); done += 1
bj['buffers'][0]['byteLength'] = len(bb)
jb = json.dumps(bj, separators=(',', ':')).encode()
while len(jb) % 4: jb += b' '
while len(bb) % 4: bb.append(0)
open(out, 'wb').write(b'glTF' + struct.pack('<II', 2, 12 + 8 + len(jb) + 8 + len(bb)) + struct.pack('<I', len(jb)) + b'JSON' + jb + struct.pack('<I', len(bb)) + b'BIN\x00' + bb)
print('replaced', done, 'arm channels ->', out)
