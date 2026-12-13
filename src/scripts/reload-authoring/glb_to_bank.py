"""Merges the arm rotation tracks of a Blender-exported glb (from rework_reload_arms.py) into the player animation
bank clip, replacing that clip's tracks for the same bones. Backs the bank up first.
  python glb_to_bank.py <reworked.glb> [clip=reload]"""
import gzip, json, struct, sys, re, shutil, os, numpy as np
src = sys.argv[1]; clip_name = sys.argv[2] if len(sys.argv) > 2 else 'reload'
BANK = 'assets/models/player/animation-bank.json.gz'
raw = open(src, 'rb').read()
jl = struct.unpack('<I', raw[12:16])[0]; j = json.loads(raw[20:20 + jl])
bl = struct.unpack('<I', raw[20 + jl:24 + jl])[0]; binc = raw[28 + jl:28 + jl + bl]
def acc(i):
    a = j['accessors'][i]; v = j['bufferViews'][a['bufferView']]
    n = {'SCALAR': 1, 'VEC3': 3, 'VEC4': 4}[a['type']]
    return np.frombuffer(binc, dtype='<f4', count=a['count'] * n, offset=v.get('byteOffset', 0) + a.get('byteOffset', 0)).reshape(-1, n)
ARM = re.compile(r'^(Left|Right)(Arm|ForeArm|Hand)$')
new = {}
anim = j['animations'][0]
for ch in anim['channels']:
    if ch['target']['path'] != 'rotation': continue
    name = re.sub(r'^mixamorig\d*:?', '', j['nodes'][ch['target']['node']]['name'])
    if not ARM.match(name): continue
    s = anim['samplers'][ch['sampler']]
    t = acc(s['input'])[:, 0]; q = acc(s['output'])
    new['mixamorig' + name + '.quaternion'] = {'name': 'mixamorig' + name + '.quaternion', 'type': 'quaternion',
        'times': [round(float(x), 6) for x in t], 'values': [round(float(x), 6) for x in q.reshape(-1)]}
bank = json.load(gzip.open(BANK))
if not os.path.exists(BANK + '.bak-' + clip_name): shutil.copy(BANK, BANK + '.bak-' + clip_name)
import copy
if clip_name not in bank['clips']: bank['clips'][clip_name] = copy.deepcopy(bank['clips']['reload'])
c = bank['clips'][clip_name]
c['tracks'] = [t for t in c['tracks'] if t['name'] not in new] + list(new.values())
json.dump(bank, gzip.open(BANK, 'wt', compresslevel=9), separators=(',', ':'))
print('replaced', len(new), 'arm tracks in', clip_name, '; backup', BANK + '.bak-' + clip_name)
