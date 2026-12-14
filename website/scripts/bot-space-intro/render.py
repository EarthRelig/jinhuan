"""Render the original twenty-second BOT Space clip. Run from the website root
with Python, NumPy, SciPy, imageio-ffmpeg, Playwright and Chrome installed.
For titles use Noto Sans SC or Microsoft YaHei. Pass --preview for stills.
"""
import base64
from pathlib import Path
import subprocess
import sys
import imageio_ffmpeg
from playwright.sync_api import sync_playwright

src=Path(__file__).resolve().parent
root=src.parents[1]
temp=root/'.build'/'bot-intro'
temp.mkdir(parents=True,exist_ok=True)
target=root/'public'/'community-promos'/'bot-space-intro.mp4'
preview='--preview' in sys.argv
fps=24
with sync_playwright() as p:
    browser=p.chromium.launch(channel='chrome',headless=True,args=['--disable-gpu'])
    page=browser.new_page(viewport={'width':1280,'height':720})
    page.set_content('<!doctype html><meta charset="utf-8"><style>body{margin:0}</style><canvas width=3840 height=2160></canvas>')
    page.add_script_tag(path=str(src/'motion.js'))
    page.evaluate("""async sources => {
        await window.loadPlates(sources)
        window.renderBotFrame(2.8)
        await document.fonts.ready
    }""", {p.stem:'data:image/webp;base64,'+base64.b64encode(p.read_bytes()).decode('ascii')
           for p in (src/'plates').glob('*.webp')})
    def render(sec):
        data=page.evaluate("""t=>{window.renderBotFrame(t);return document.querySelector('canvas').toDataURL('image/jpeg',0.97).split(',')[1]}""",sec)
        return base64.b64decode(data)
    if preview:
        for n in [0.73,2.99,4.6,5.95,7.12,7.97,9.77,11.08,14.9,16.94,18.96,19.62]:
            (temp/('uhd-'+str(n)+'.jpg')).write_bytes(render(n))
        print(temp)
    else:
        subprocess.run([sys.executable,str(src/'score.py'),str(temp/'score.wav')],check=True)
        args=[imageio_ffmpeg.get_ffmpeg_exe(),'-loglevel','error','-y','-f','image2pipe','-vcodec','mjpeg','-r',str(fps),'-i','pipe:0',
              '-i',str(temp/'score.wav'),'-vf','scale=out_color_matrix=bt709:out_range=tv,format=yuv420p','-threads','7','-c:v','libx264','-profile:v','high',
              '-colorspace','bt709','-color_primaries','bt709','-color_trc','bt709','-bsf:v','h264_metadata=colour_primaries=1:transfer_characteristics=1:matrix_coefficients=1','-preset','medium','-crf','21','-maxrate','5800k','-bufsize','8M','-g','48','-c:a','aac','-b:a','144k',
              '-movflags','+faststart','-t','20',str(target)]
        with subprocess.Popen(args,stdin=subprocess.PIPE) as ffmpeg:
            try:
                for i in range(20*fps):
                    ffmpeg.stdin.write(render(i/fps))
                    if i%(fps*4)==0: print(i,'of',20*fps,flush=True)
            finally:
                ffmpeg.stdin.close()
            if ffmpeg.wait(): raise RuntimeError('Video encoding failed')
        print(target,target.stat().st_size)
    browser.close()
