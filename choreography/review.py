from pathlib import Path
import bpy
out=Path('choreography').resolve()
s=bpy.context.scene
s.render.resolution_x=920;s.render.resolution_y=528;s.render.resolution_percentage=100
s.view_settings.view_transform='Standard'
s.render.fps=30
s.render.image_settings.media_type='VIDEO'
s.render.image_settings.file_format='FFMPEG'
s.render.ffmpeg.format='MPEG4';s.render.ffmpeg.codec='H264';s.render.ffmpeg.constant_rate_factor='HIGH'
s.render.filepath=str(out/'Sidearm-Review.mp4')
ed=s.sequence_editor_create()
start=1
for label in ['pistol','akimbo']:
    for view in ['threeQuarter','handsSide']:
        files=sorted((out/'frames').glob(label+view+'*.jpg'))
        assert len(files)>60
        if view=='threeQuarter':files=files[::2]
        strip=ed.strips.new_image(label+' '+view,str(files[0]),1,start)
        for f in files[1:]:strip.elements.append(f.name)
        strip.frame_final_duration=len(files)
        start+=len(files)
s.frame_start=1;s.frame_end=start-1
bpy.ops.render.render(animation=True)
