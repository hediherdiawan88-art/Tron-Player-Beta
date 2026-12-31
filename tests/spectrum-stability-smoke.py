"""Real UI regression with locally generated non-musical sine test signal and synthetic text."""
import os,math,wave,struct,mimetypes,tempfile
from pathlib import Path
from playwright.sync_api import sync_playwright
root=(Path(__file__).resolve().parents[1]/'dist').resolve()
out=Path(tempfile.mkdtemp(prefix='tron-spectrum-'))
wav=out/'Uji spectrum.wav'
with wave.open(str(wav),'wb') as f:
 f.setnchannels(1);f.setsampwidth(2);f.setframerate(16000)
 f.writeframes(b''.join(struct.pack('<h',int((0 if i//16000==12 else 12000 if i//16000%4<2 else 1200)*math.sin(2*math.pi*440*i/16000))) for i in range(16000*18)))
lrc=out/'Uji spectrum.lrc';long='Ini adalah contoh teks pengujian yang sangat panjang untuk menguji kestabilan ukuran visualizer di bawah area lirik. '*5
lrc.write_text('[00:03.00]Pendek\n[00:06.00]'+long+'\n[00:09.00]Berikutnya\n[00:16.00]Selesai')
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.environ.get('TRON_TEST_CHROME','/usr/bin/chromium'),headless=True,args=['--no-sandbox','--disable-dev-shm-usage','--autoplay-policy=no-user-gesture-required'])
 c=b.new_context(viewport={'width':1353,'height':802})
 c.add_init_script("""window.__peakColors=new Set();window.__canvasFrames=0;const original=CanvasRenderingContext2D.prototype.fill;const clear=CanvasRenderingContext2D.prototype.clearRect;CanvasRenderingContext2D.prototype.fill=function(...args){if(this.canvas.closest('.graph-canvas')&&typeof this.fillStyle==='string'&&/^#[0-9a-f]{6}$/i.test(this.fillStyle))window.__peakColors.add(this.fillStyle);return original.apply(this,args)};CanvasRenderingContext2D.prototype.clearRect=function(...args){if(this.canvas.closest('.graph-canvas'))window.__canvasFrames++;return clear.apply(this,args)};""")
 def route(r):
  path=root/r.request.url.split('tronplayer.example/',1)[-1].split('?')[0]
  if not path.is_file():path=root/'index.html'
  r.fulfill(path=str(path),content_type=mimetypes.guess_type(path)[0] or 'application/octet-stream')
 c.route('https://tronplayer.example/**',route)
 page=c.new_page();errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
 page.goto('https://tronplayer.example/index.html',wait_until='domcontentloaded')
 page.get_by_role('status',name='Memuat Tron Player').wait_for(state='hidden',timeout=15000)
 page.locator('input[type=file]').first.set_input_files([str(wav),str(lrc)])
 page.wait_for_function("document.querySelector('audio').currentTime>0.1",timeout=15000)
 page.evaluate("document.querySelector('audio').pause()")
 def measure():
  return page.evaluate("""()=>{const box=s=>{const b=document.querySelector(s).getBoundingClientRect();return [b.y,b.height,b.bottom]};return {lane:box('.audio-caption-slot'),graph:box('.graph-canvas'),panel:box('.audio-graph'),footer:box('footer'),mainScroll:document.querySelector('main').scrollHeight,mainClient:document.querySelector('main').clientHeight}}""")
 for width,height in [(1353,802),(933,600),(880,560),(780,490),(1360,860)]:
  page.set_viewport_size({'width':width,'height':height})
  values=[]
  for at in [.2,3.3,6.4,8.2,14.2,16.5]:
   page.evaluate("(t)=>document.querySelector('audio').currentTime=t",at);page.wait_for_timeout(160)
   values.append(measure())
  base=values[0]
  for val in values:
   assert val['graph'][1]>=22 and val['graph'][2]<=val['footer'][0]+1,(width,height,val)
   assert val['mainScroll']<=val['mainClient']+3,(width,height,val)
   for key in ('lane','graph','panel'):
    assert all(abs(x-y)<1 for x,y in zip(val[key],base[key])),(width,height,key,val,base)
  print('FIXED',width,height,'graph=',base['graph'],'lane=',base['lane'],flush=True)
 page.set_viewport_size({'width':1353,'height':802})
 page.evaluate("document.querySelector('audio').currentTime=6.3")
 page.wait_for_timeout(250);page.screenshot(path=str(out/'long.png'))
 page.evaluate("document.querySelector('audio').currentTime=3.3;document.querySelector('audio').play();window.__peakColors.clear();window.__canvasFrames=0")
 page.wait_for_timeout(1900)
 vals=page.evaluate("({colors:[...window.__peakColors],frames:window.__canvasFrames})")
 colors=vals['colors'];assert vals['frames']>35 and len(colors)>8,(vals)
 assert any(int(x[3:5],16)>int(x[1:3],16) for x in colors),vals
 assert any(int(x[1:3],16)>int(x[3:5],16) for x in colors),vals
 page.screenshot(path=str(out/'peaks.png'))
 print('LIVE_PEAK_COLORS_AND_FRAME_COUNT',len(colors),vals['frames'],flush=True)
 assert not errors,errors
 print('SCREENSHOTS',out,flush=True)
 b.close()
