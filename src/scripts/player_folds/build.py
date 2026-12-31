"""Folds the player's clothes: trousers, sleeves and vest are simulated as cloth in Blender while the joints bend, and
the folds are kept per point of the garment. The game blends them in as the same joints bend (src/modules/cloth_folds.ts).
Run it again when assets/Pete.glb changes. About 20 minutes; needs bpy, numpy, scipy, embreex and Pillow.

  node src/tests/static-server.cjs &
  mkdir -p /tmp/player-folds && node src/scripts/player_folds/export.cjs /tmp/player-folds/player.json
  python3 src/scripts/player_folds/build.py            (or: build.py bake, to only write the file again)

FOLDS_DIR is the scratch folder. It also gets a picture of every simulated shape, and before and after of each garment."""
import os,subprocess,sys
here=os.path.dirname(os.path.abspath(__file__))
def run(*a):return subprocess.Popen([sys.executable,os.path.join(here,a[0]),*a[1:]])
def wait(*jobs):
    if any([j.wait() for j in jobs]):sys.exit('a step failed, see above')
if 'bake' not in sys.argv[1:]:
    wait(*(run('pants.py','.0075',"{'stiff':60,'spare':.05,'quality':6}",w,'_f') for w in('rest','knee','hip')))
    wait(run('shirt.py','.009',"{'spare':.06}",'rest,elbow,arm','_f'),run('vest.py','.011','{}','rest,bend,twist','_f'))
wait(run('bake.py'))
