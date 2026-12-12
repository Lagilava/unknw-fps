"""Writes a copy of Pete.glb that carries one clip from the animation bank as a glTF animation,
so Blender imports it as a normal action on Pete's own rig (no bone-frame conversion by hand).
  python bank_to_glb.py <clip=reload> <out.glb>
Only rotation tracks are written; the game strips root translation anyway."""
import gzip, json, struct, sys, re
import numpy as np
clip_name = sys.argv[1] if len(sys.argv) > 1 else 'reload'
out = sys.argv[2] if len(sys.argv) > 2 else 'pete_reload_base.glb'
bank = json.load(gzip.open('assets/models/player/animation-bank.json.gz'))
clip = bank['clips'][clip_name]
raw = open('assets/Pete.glb', 'rb').read()
jl = struct.unpack('<I', raw[12:16])[0]
j = json.loads(raw[20:20 + jl])
bl = struct.unpack('<I', raw[20 + jl:24 + jl])[0]
binchunk = bytearray(raw[28 + jl:28 + jl + bl])
norm = lambda s: re.sub(r'^mixamorig\d*:?', '', s)
node_by = {norm(n['name']): i for i, n in enumerate(j['nodes'])}
samplers, channels = [], []
def add(arr, comp, typ):
    global binchunk
    while len(binchunk) % 4: binchunk.append(0)
    off = len(binchunk); data = arr.astype('<f4').tobytes(); binchunk += data
    j['bufferViews'].append({'buffer': 0, 'byteOffset': off, 'byteLength': len(data)})
    a = {'bufferView': len(j['bufferViews']) - 1, 'componentType': 5126, 'count': len(arr), 'type': typ}
    if typ == 'SCALAR': a['min'] = [float(arr.min())]; a['max'] = [float(arr.max())]
    j['accessors'].append(a); return len(j['accessors']) - 1
for t in clip['tracks']:
    bone, prop = t['name'].split('.')
    if prop != 'quaternion' or bone.replace('mixamorig', '') not in node_by: continue
    times = np.array(t['times'], dtype=np.float32); vals = np.array(t['values'], dtype=np.float32).reshape(-1, 4)
    samplers.append({'input': add(times, 1, 'SCALAR'), 'output': add(vals, 4, 'VEC4'), 'interpolation': 'LINEAR'})
    channels.append({'sampler': len(samplers) - 1, 'target': {'node': node_by[bone.replace('mixamorig', '')], 'path': 'rotation'}})
j['animations'] = [{'name': clip_name, 'samplers': samplers, 'channels': channels}]
j['buffers'][0]['byteLength'] = len(binchunk)
jb = json.dumps(j, separators=(',', ':')).encode()
while len(jb) % 4: jb += b' '
while len(binchunk) % 4: binchunk.append(0)
with open(out, 'wb') as f:
    f.write(b'glTF' + struct.pack('<II', 2, 12 + 8 + len(jb) + 8 + len(binchunk)))
    f.write(struct.pack('<I', len(jb)) + b'JSON' + jb)
    f.write(struct.pack('<I', len(binchunk)) + b'BIN\x00' + binchunk)
print('wrote', out, len(channels), 'rotation channels,', clip['duration'], 's')
